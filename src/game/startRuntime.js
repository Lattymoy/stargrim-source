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
  // ?cavern=SEED boots the presentation-repair state: the same game the live
  // runtime uses, preloaded with that one cavern (src/game/cavernDebug.js). An
  // explicit opts.game still wins -- a host that hands us a state owns it.
  const cavernDbg =
    typeof window !== 'undefined' && window.location
      ? cavernDebugSeed(window.location.search)
      : null;
  const game =
    opts.game || (cavernDbg != null ? createCavernDebugGame(cavernDbg) : createGameState());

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
  runtime.register(new StargazeScene());
  runtime.register(new MapScene());
  runtime.register(new VesselScene()); // key 'flight' — the top-down in-system view
  runtime.register(new SurfaceScene()); // key 'surface' — the ground you land on (Surface Integration Arc)
  // key 'cavern' — under that ground (Cavern Integration Arc, Phase 0). It builds only when
  // game.cavern carries a layout to bake, and no-ops otherwise; Phase C is what will put one
  // there, when a cavern's seed derives from the pair of surface mouths it connects.
  runtime.register(new CavernScene());
  // The cockpit HUD is now a PERSISTENT OVERLAY (src/ui/cockpitHudController),
  // drawn over the scenes that opt in — not a standalone scene. Boot into the
  // system view (the HUD rides it); the bar's MAP takes you out to the galaxy.
  // The boot location is just the universe seed (no galaxy / system). Drop the player into
  // a real, coherent place -- a random galaxy, an outer-rim system -- so the flight view has a
  // true location and warping out orbits the system they are actually in (otherwise the map
  // cannot resolve it and falls back to the galactic core).
  if (game.location && game.location.systemSeed == null) {
    const uSeed =
      game.location.universeSeed != null ? game.location.universeSeed : DEFAULT_UNIVERSE_SEED;
    setLocation(game, randomOuterRimStart(uSeed));
  }
  // NEUTRON GATES: the starting galaxy carries exactly ONE gate -- HOME -- seated
  // now that the start system is known (the pick is relative to it). Every other
  // rolled neutron in the game is overlaid away; see src/space/neutronGates.js.
  seatHomeGate(game);
  applyDebugFlags(game);
  // ?atcore=1 boots straight to the map, already orbiting the core, so the jump
  // is one tap away rather than a traversal you have to pay for
  const q =
    typeof window !== 'undefined' && window.location
      ? new URLSearchParams(window.location.search)
      : null;
  const atCore = q && q.get('atcore') === '1';
  const startAt = q && q.get('start');
  const KNOWN = ['map', 'flight', 'surface'];
  // A SESSION THAT ENDED UNDERGROUND RESUMES UNDERGROUND (Cavern Integration Arc, Phase D).
  // game.caverns.inside holds the mouth CELL and the cavern's seed -- everything else about
  // the place rebuilds from those two, which is why nothing about its contents is saved. An
  // explicit ?start= or opts.start still wins: a debug flag should not be overruled by where
  // the player happened to be.
  const underground = !opts.start && !startAt && game.caverns && game.caverns.inside;
  if (underground) {
    const inside = game.caverns.inside;
    const lay = layoutFromSeed(inside.seed);
    game.cavern = {
      instances: lay.instances,
      connectors: lay.connectors,
      seed: inside.seed,
      biome: biomeForRolls(lay.biomeRoll, lay.variantRoll),
    };
  }
  // the ?cavern= debug boot drops straight into its preloaded cavern; explicit
  // ?start= / opts.start still outrank it, same as they outrank underground-resume
  const debugCavern = cavernDbg != null && !opts.start && !startAt && !underground;
  runtime.goto(
    underground || debugCavern
      ? 'cavern'
      : opts.start || (startAt && KNOWN.includes(startAt) ? startAt : atCore ? 'map' : 'flight'),
  );
  runtime.start();

  // expose for probes/debugging
  window['__runtime'] = runtime;
  window['__game'] = game;

  return { runtime, game };
}

// ── DEBUG FLAGS ──────────────────────────────────────────────────────────
// Query-string only, and only ever ADD reach — nothing here changes a normal
// boot. Following the house convention (surfaceWorld's ?worker / ?fieldcache).
//
//   ?start=KEY set the boot scene (map / flight / surface) — feeling a SURFACE
//              flag otherwise means flying somewhere and landing first
//   ?cores=N   set the Warp Core stash (lateral travel costs one a hop)
//   ?atcore=1  boot ORBITING this galaxy's core black hole, so the jump is one
//              tap on the centre button — otherwise reaching a core means
//              traversing there and paying a core a hop to do it
//
// Example: ?atcore=1&cores=99
function applyDebugFlags(game) {
  if (typeof window === 'undefined' || !window.location) return;
  const q = new URLSearchParams(window.location.search);

  const cores = parseInt(q.get('cores') || '', 10);
  if (Number.isFinite(cores) && cores >= 0 && game.ship && Array.isArray(game.ship.cargo)) {
    const slot = game.ship.cargo.find((c) => c && c.id === 'warpcore');
    if (slot) slot.qty = cores;
    else if (cores > 0) game.ship.cargo.push({ id: 'warpcore', qty: cores });
  }

  // ?start=surface needs somewhere to STAND. A cold boot has no bodyId, so
  // _resolveBody finds nothing and the surface renders black — which it did.
  // Seed the first planet of the current system so the flag lands you on ground
  // rather than in the void.
  if (q.get('start') === 'surface' && game.location && game.location.systemSeed != null) {
    const sys = getSystem(game.location.systemSeed >>> 0);
    const planet = sys && sys.planets && sys.planets.length ? sys.planets[0] : null;
    if (planet) game.location = { ...game.location, bodyId: planet.id };
  }

  if (q.get('atcore') === '1' && game.location && game.location.galaxySeed != null) {
    // the core is node 0 of every galaxy (galaxyGen tags it core:true), so this
    // is the same system isCoreSystem() recognises
    const nodes = generateGalaxy(game.location.galaxySeed >>> 0, null).nodes;
    if (nodes.length) {
      setLocation(game, withSystem(game.location, nodes[0].systemSeed >>> 0));
    }
  }
}

// Seat the ONE home gate in the starting galaxy, relative to the start system.
// Idempotent: an existing home gate (a loaded save) is never re-seated.
function seatHomeGate(game) {
  if (!game.gates) game.gates = createGateState();
  if (game.gates.home) return;
  const loc = game.location;
  if (!loc || loc.galaxySeed == null || loc.systemSeed == null) return;
  const nodes = generateGalaxy(loc.galaxySeed >>> 0, null).nodes;
  const seed = pickHomeGate(nodes, loc.systemSeed >>> 0);
  if (seed != null) game.gates.home = { galaxySeed: loc.galaxySeed >>> 0, systemSeed: seed };
  game.gates.origin = { ...loc }; // the system a field gate returns you to
}

// Pick a coherent random start: a random galaxy within the map's universe search band, then
// a random outer-rim system within it (a node far from centre, so never the galactic core).
function randomOuterRimStart(universeSeed) {
  const cx = (Math.random() * 2 - 1) * 40;
  const cy = (Math.random() * 2 - 1) * 40;
  let gals = queryUniverse(universeSeed, cx - 4, cy - 4, cx + 4, cy + 4, 1);
  if (!gals.length) gals = queryUniverse(universeSeed, -8, -8, 8, 8, 1);
  if (!gals.length) return universeLocation(universeSeed); // no galaxies found (should not happen)
  const gal = gals[Math.floor(Math.random() * gals.length)];
  const nodes = generateGalaxy(gal.galaxySeed >>> 0, null).nodes;
  if (!nodes.length) return universeLocation(universeSeed);
  const ranked = nodes
    // (the old `starClass !== 'neutron_star'` filter is gone: since 2026-07-19 a
    //  neutron is never generated terrain, so it never matched. What it protected
    //  is now guaranteed at the source — pickHomeGate excludes the start system,
    //  so the one gate in this galaxy can never be seated where you spawn.)
    .map((n) => ({ seed: n.systemSeed >>> 0, r: Math.hypot(n.x, n.y) }))
    .sort((a, b) => b.r - a.r);
  if (!ranked.length) return universeLocation(universeSeed);
  const rim = ranked.slice(0, Math.max(1, Math.ceil(ranked.length * 0.25)));
  const pick = rim[Math.floor(Math.random() * rim.length)];
  return withSystem(
    withGalaxy(universeLocation(universeSeed), gal.galaxySeed >>> 0, gal.x, gal.y),
    pick.seed,
  );
}
