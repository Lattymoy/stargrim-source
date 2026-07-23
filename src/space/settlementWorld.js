// ── SETTLEMENT WORLD (Settlement Arc integration, S2) -- the main-thread host.
//
// Born-extracted: this module never imports surfaceWorld and surfaceWorld
// only calls the two functions below. It owns the current surface's baked
// settlement layout and the hand-off to the kernel's carve choke point.
//
// GATING (S5, 2026-07-23): RENDER_FEATURES.settlements -- the registry flag,
// default true, consulted here (the bake) and in settlementRender (the draw).
// The coverage prover toggles it per scenario boot; off means no bake, no
// carve, byte-identical terrain.
//
// LIFECYCLE: createSurface calls clearSettlements() unconditionally (the
// explicit clear the S1 kernel contract requires -- configure does not clear,
// because the raster worker re-runs configure every frame), then
// initSettlements(). A generation counter drops any bake that lands after the
// surface changed under it, mirroring the terrain bake worker's law; a
// watchdog abandons a worker that never answers.

import { setSurfaceCarve } from './terrainKernel.js';
import { RENDER_FEATURES } from './renderFeatures.js';
import { bakeSettlementLayout } from './settlementBake.js';
import { bakeBuildingAtlas } from './settlementSprites.js';

let layout = null;
let sprites = null; // { bitmap, rects, pix } from the worker's S4 atlas, or null
let worker = null;
let gen = 0;
let bakeStartedAt = 0;
let watchdog = null;
const WATCHDOG_MS = 15000;

/** The current surface's baked settlement layout, or null (off, not landed
 *  yet, or a world with none). Render modules read this. */
export function settlementLayout() {
  return layout;
}

/** The S4 building atlas ({ bitmap, rects, pix }) or null (no worker path,
 *  no buildings, or the layout has not landed). The render slice reads this. */
export function settlementSprites() {
  return sprites;
}

/** Drop the current layout and clear the kernel carve. Surface teardown. */
export function clearSettlements() {
  gen++;
  layout = null;
  if (sprites && sprites.bitmap && sprites.bitmap.close) sprites.bitmap.close();
  sprites = null;
  setSurfaceCarve(null);
  if (watchdog !== null) {
    clearTimeout(watchdog);
    watchdog = null;
  }
}

function applyBake(l, sp) {
  layout = l;
  sprites = sp || null;
  setSurfaceCarve(l.carve);
  // S3 WIRING TASK, flagged loudly: chunks the field cache baked BEFORE this
  // landed are pre-carve -- the ring must be invalidated here when the render
  // wiring goes in, or cached and live terrain will disagree along roads.
}

// ── SETTLEMENT PRESENCE (Mac, 2026-07-23) -- which worlds have them at all.
// Keyed by terrain FEATURE (recoverable from the amounts): temperate worlds
// almost always carry road systems and cities, moons and barren worlds
// sometimes, ice worlds rarely, scorched worlds NEVER (which also resolves
// audit F6 -- the lava-severance question dissolves because no network is
// ever asked for), and gas giants are structurally dry already. The roll is
// deterministic per surface: the same hash family as the seed itself, so a
// world's answer never changes between visits.
export const SETTLEMENT_CHANCE = {
  temperate: 0.85,
  craters: 0.45, // moons
  peaks: 0.45, // barren
  ice: 0.12,
  lava: 0, // scorched: none, by design
};

function featureOfAmounts(a) {
  if (a.tempAmt > 0) return 'temperate';
  if (a.craterAmt > 0) return 'craters';
  if (a.barrenAmt > 0) return 'peaks';
  if (a.iceAmt > 0) return 'ice';
  return 'lava';
}

/** Deterministic [0,1) presence roll from the settlement seed. */
export function settlementPresenceRoll(seed) {
  let h = (seed ^ 0x9e3779b9) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x45d9f3b) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x45d9f3b) >>> 0;
  h = (h ^ (h >>> 16)) >>> 0;
  return h / 4294967296;
}

/** Deterministic settlement seed from what determines the surface itself. */
export function settlementSeed(feature, variantKey) {
  const s = String(feature) + ':' + String(variantKey || '');
  let h = 2166136261 >>> 0;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = (h * 16777619) >>> 0;
  }
  return h;
}

/**
 * Kick the surface's settlement bake. Gated; a gas world (all amounts zero)
 * or a disabled build is a no-op. Async via the bake worker where Workers
 * exist; a synchronous dynamic-import fallback otherwise (headless, tests),
 * so the pipeline has one behaviour with two transports.
 */
export function initSettlements(seed, amounts, opts) {
  clearSettlements();
  if (!RENDER_FEATURES.settlements) return; // the S5 registry gate
  const dry =
    !amounts ||
    amounts.craterAmt + amounts.barrenAmt + amounts.iceAmt + amounts.lavaAmt + amounts.tempAmt <= 0;
  if (dry) return;
  // the presence policy: a world that rolls past its biome's chance has no
  // settlements this game, deterministically, forever
  if (settlementPresenceRoll(seed) >= SETTLEMENT_CHANCE[featureOfAmounts(amounts)]) return;
  const myGen = gen;
  // SYNCHRONOUS path: the parity harness sets window.__settleSync so a
  // capture never races the async landing (the field cache survives async
  // because it is byte-neutral; the carve is not). Headless runs -- no
  // Worker -- take the same path, minus sprites where OffscreenCanvas is
  // absent (bakeBuildingAtlas returns null there).
  if (typeof Worker === 'undefined' || (typeof window !== 'undefined' && window['__settleSync'])) {
    const layout = bakeSettlementLayout(seed, amounts, opts);
    applyBake(layout, bakeBuildingAtlas(layout));
    return;
  }
  if (worker === null) {
    try {
      worker = new Worker(new URL('./settlementBakeWorker.js', import.meta.url), {
        type: 'module',
      });
      worker.onmessage = (e) => {
        if (watchdog !== null) {
          clearTimeout(watchdog);
          watchdog = null;
        }
        if (e.data.id !== gen) return; // stale bake: the surface moved on
        applyBake(e.data.layout, e.data.sprites);
      };
      worker.onerror = () => {
        worker = null; // this session gets no settlements rather than a stall
      };
    } catch {
      worker = null;
      return;
    }
  }
  bakeStartedAt = Date.now();
  watchdog = setTimeout(() => {
    // a worker that never answers is abandoned, mirroring the terrain bake's
    // watchdog law -- the failure would otherwise be invisible
    if (Date.now() - bakeStartedAt >= WATCHDOG_MS) worker = null;
    watchdog = null;
  }, WATCHDOG_MS);
  worker.postMessage({ id: myGen, seed, amounts, opts: opts || null });
}
