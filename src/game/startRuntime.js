// ─────────────────────────────────────────────────────────────
// startRuntime — the single entry that boots the raw-canvas runtime
// with all gameplay scenes registered (map / flight).
//
// One source of truth so both the standalone host (prototypes/shell.html)
// and the live entry (index.html, which imports this directly) start the
// game identically. Returns { runtime, game } and exposes them on window
// (__runtime / __game) for probes/debugging.
//
// Phaser was removed 2026-07-19 — the raw-canvas runtime is the only shell.
// See src/game/Runtime.js, [[Shell Arc]] Phase 4.
// ─────────────────────────────────────────────────────────────

import { Runtime } from './Runtime.js';
import { createGameState, setLocation } from './gameState.js';
import { loadFromStorage, saveToStorage, clearSave } from './saveGame.js';
import { markDiscovered } from './gameState.js';
import { clearCrewPortraits } from '../ui/crewPortrait.js';
import { gameClock } from '../space/gameClock.js';
import { cavernDebugSeed, createCavernDebugGame } from './cavernDebug.js';
import { selectDesign, DESIGNS } from '../vessel/vessel.js';
import { StargazeScene } from './stargazeScene.js';
import { MapScene } from '../space/map/mapScene.js';
// The in-system view is FlightScene — the ORIGINAL forward-perspective scene
// IN-SYSTEM VIEW = the top-down VesselScene (Mac's call, reverted from the
// forward-perspective FlightScene): a top-down 2D orbital camera, vessel orbits
// the star, select a body to auto-navigate + auto-orbit, manual control is just
// view zoom + rotation. Mounts under the legacy 'flight' key so the map handoff
// ({to:'flight'}) and surface return path keep working unchanged. FlightScene +
// SystemScene stay in-tree, retired.
import { VesselScene } from '../space/vesselScene.js';
import { SurfaceScene } from '../space/surfaceSceneVisual.js';
import { CavernScene } from '../dungeon/cavernScene.js';
import { layoutFromSeed } from '../dungeon/cavernLayout.js';
import { biomeForRolls } from '../dungeon/cavernBiomes.js';
import { queryUniverse } from '../space/map/universeGen.js';
import { createGateState, pickHomeGate } from '../space/neutronGates.js';
import { getSystem } from '../space/systemRegistry.js';
import { generateGalaxy } from '../space/map/galaxyGen.js';
import {
  universeLocation,
  withGalaxy,
  withSystem,
  DEFAULT_UNIVERSE_SEED,
} from '../space/map/cosmosSpine.js';

/**
 * Boot the runtime on the given canvas with all scenes registered.
 * @param {HTMLCanvasElement} canvas
 * @param {object} [opts]  { start?: keyof scene map (default 'flight'), game? }
 * @returns {{ runtime: Runtime, game: object }}
 */
export function startRuntime(canvas, opts = {}) {
  const debugCavernSeed =
    !opts.game && typeof window !== 'undefined' && window.location
      ? cavernDebugSeed(window.location.search)
      : null;
  // CONTINUE IF A SAVE EXISTS (Persistence Arc S1). Precedence: an explicitly passed game
  // (tests, tools) beats the save; the save beats a fresh roll; the cavern-debug URL is a
  // dev entry and deliberately ignores the save so a debug session cannot eat a real run.
  // DEV HOOK (Persistence Arc S3, Mac: "dev hook for now"): ?newgame wipes the save and
  // boots fresh -- clearSave's ledgered caller, using the same URL-param pattern the
  // cavern-debug entry established. A menu is a future look call.
  if (typeof window !== 'undefined' && new URLSearchParams(window.location.search).has('newgame')) {
    clearSave();
    // portraits are cached by starfarer id, and a fresh game can reissue an id
    // that the cache still holds a face for -- so the wipe clears them too
    clearCrewPortraits();
  }
  const game =
    opts.game ||
    (debugCavernSeed !== null
      ? createCavernDebugGame(debugCavernSeed)
      : loadFromStorage() || createGameState());
  gameClock.setElapsed((game && game.clock) || 0); // the ledgered restore hook, finally wired (S2)

  // ── THE FOG KNOWS HOME (Grade Arc S5) ── the system you stand in is always
  // discovered; without this a fresh game's own sky reads as fog. Idempotent,
  // so a loaded save re-marking its current system costs nothing.
  if (game && game.location && game.location.systemSeed != null) {
    markDiscovered(game, game.location.galaxySeed + '/' + game.location.systemSeed);
  }

  // Player hull: one of the three designs, picked from the save's root seed --
  // random per new game, stable for a given save. Sets the shared vessel
  // geometry + exhaust the scenes render. "For the time being" = a plain pick;
  // a start-of-game chooser comes later.
  // A mechanic choice, if the player has made one, outranks the seeded pick.
  const chosen = game.ship && game.ship.design;
  selectDesign(
    DESIGNS.includes(chosen)
      ? chosen
      : DESIGNS[(Math.imul(game.rootSeed >>> 0, 2654435761) >>> 0) % DESIGNS.length],
  );

  const runtime = new Runtime(canvas, game);
  // autosave when the tab hides or closes: the cheapest moment that still catches a quit
  if (typeof window !== 'undefined')
    window.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') saveToStorage(game);
    });
  runtime.register(new StargazeScene());
  runtime.register(new MapScene());
  runtime.register(new VesselScene()); // key 'flight' — the top-down in-system view
  runtime.register(new SurfaceScene()); // key 'surface' — the ground you land on (Surface Integration Arc)
  runtime.register(new CavernScene());
  if (game.location && game.location.systemSeed == null) {
    const uSeed =
      game.location.universeSeed != null ? game.location.universeSeed : DEFAULT_UNIVERSE_SEED;
    setLocation(game, randomOuterRimStart(uSeed));
  }
  seatHomeGate(game);
  applyDebugFlags(game);
  const q =
    typeof window !== 'undefined' && window.location
      ? new URLSearchParams(window.location.search)
      : null;
  const atCore = q && q.get('atcore') === '1';
  const startAt = q && q.get('start');
  const KNOWN = ['map', 'flight', 'surface'];
  const debugCavern = debugCavernSeed !== null && !opts.start && !startAt;
  const underground =
    !debugCavern && !opts.start && !startAt && game.caverns && game.caverns.inside;
  if (underground) {
    const inside = game.caverns.inside;
    const lay = layoutFromSeed(inside.seed);
    game.cavern = {
      instances: lay.instances,
      connectors: lay.connectors,
      seed: inside.seed,
      biome: biomeForRolls(lay.biomeRoll, lay.variantRoll),
      entryKind: inside.entryKind || 'entrance',
    };
    game.cavernEnds = inside.ends || null;
  }
  runtime.goto(
    debugCavern
      ? 'cavern'
      : underground
        ? 'cavern'
        : opts.start || (startAt && KNOWN.includes(startAt) ? startAt : atCore ? 'map' : 'flight'),
  );
  runtime.start();

  // the dev handles, same spirit as ?newgame: audits and playtests probe the LIVE tree and
  // drive real scene paths through these. Audit #5's browser end-to-end runs on them.
  window['__runtime'] = runtime;
  window['__game'] = game;

  return { runtime, game };
}

function applyDebugFlags(game) {
  if (typeof window === 'undefined' || !window.location) return;
  const q = new URLSearchParams(window.location.search);

  const cores = parseInt(q.get('cores') || '', 10);
  if (Number.isFinite(cores) && cores >= 0 && game.ship && Array.isArray(game.ship.cargo)) {
    const slot = game.ship.cargo.find((c) => c && c.id === 'warpcore');
    if (slot) slot.qty = cores;
    else if (cores > 0) game.ship.cargo.push({ id: 'warpcore', qty: cores });
  }

  if (q.get('start') === 'surface' && game.location && game.location.systemSeed != null) {
    const sys = getSystem(game.location.systemSeed >>> 0);
    const planet = sys && sys.planets && sys.planets.length ? sys.planets[0] : null;
    if (planet) game.location = { ...game.location, bodyId: planet.id };
  }

  if (q.get('atcore') === '1' && game.location && game.location.galaxySeed != null) {
    const nodes = generateGalaxy(game.location.galaxySeed >>> 0, null).nodes;
    if (nodes.length) {
      setLocation(game, withSystem(game.location, nodes[0].systemSeed >>> 0));
    }
  }
}

function seatHomeGate(game) {
  if (!game.gates) game.gates = createGateState();
  if (game.gates.home) return;
  const loc = game.location;
  if (!loc || loc.galaxySeed == null || loc.systemSeed == null) return;
  const nodes = generateGalaxy(loc.galaxySeed >>> 0, null).nodes;
  const seed = pickHomeGate(nodes, loc.systemSeed >>> 0);
  if (seed != null) game.gates.home = { galaxySeed: loc.galaxySeed >>> 0, systemSeed: seed };
  game.gates.origin = { ...loc };
}

function randomOuterRimStart(universeSeed) {
  const cx = (Math.random() * 2 - 1) * 40;
  const cy = (Math.random() * 2 - 1) * 40;
  let gals = queryUniverse(universeSeed, cx - 4, cy - 4, cx + 4, cy + 4, 1);
  if (!gals.length) gals = queryUniverse(universeSeed, -8, -8, 8, 8, 1);
  if (!gals.length) return universeLocation(universeSeed);
  const gal = gals[Math.floor(Math.random() * gals.length)];
  const nodes = generateGalaxy(gal.galaxySeed >>> 0, null).nodes;
  if (!nodes.length) return universeLocation(universeSeed);
  const ranked = nodes
    .map((node) => ({ seed: node.systemSeed >>> 0, r: Math.hypot(node.x, node.y) }))
    .sort((a, b) => b.r - a.r);
  if (!ranked.length) return universeLocation(universeSeed);
  const rim = ranked.slice(0, Math.max(1, Math.ceil(ranked.length * 0.25)));
  const pick = rim[Math.floor(Math.random() * rim.length)];
  return withSystem(
    withGalaxy(universeLocation(universeSeed), gal.galaxySeed >>> 0, gal.x, gal.y),
    pick.seed,
  );
}
