// ── SETTLEMENT WORLD (Settlement Arc integration, S2) -- the main-thread host.
//
// Born-extracted: this module never imports surfaceWorld and surfaceWorld
// only calls the two functions below. It owns the current surface's baked
// settlement layout and the hand-off to the kernel's carve choke point.
//
// GATING: SETTLEMENTS_ENABLED is a module-local switch, deliberately NOT a
// RENDER_FEATURES flag yet -- the registry's laws (default true, must move a
// parity scenario) both belong to S5, when rendering exists and the golden
// rebaselines on Mac's eye. While false: no bake runs, no carve is ever set,
// the terrain reads byte-identical, parity is safe.
//
// LIFECYCLE: createSurface calls clearSettlements() unconditionally (the
// explicit clear the S1 kernel contract requires -- configure does not clear,
// because the raster worker re-runs configure every frame), then
// initSettlements(). A generation counter drops any bake that lands after the
// surface changed under it, mirroring the terrain bake worker's law; a
// watchdog abandons a worker that never answers.

import { setSurfaceCarve } from './terrainKernel.js';

export const SETTLEMENTS_ENABLED = false; // -> RENDER_FEATURES at S5 with a golden rebaseline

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
  if (!SETTLEMENTS_ENABLED) return;
  const dry =
    !amounts ||
    amounts.craterAmt + amounts.barrenAmt + amounts.iceAmt + amounts.lavaAmt + amounts.tempAmt <= 0;
  if (dry) return;
  const myGen = gen;
  if (typeof Worker === 'undefined') {
    // headless: same body, main thread, dynamically imported so the game
    // bundle never carries the bake while the switch is off
    import('./settlementBake.js').then((m) => {
      if (myGen !== gen) return; // the surface changed under the bake
      applyBake(m.bakeSettlementLayout(seed, amounts, opts), null); // headless: no sprites
    });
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
