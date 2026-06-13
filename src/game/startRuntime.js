// ─────────────────────────────────────────────────────────────
// startRuntime — the single entry that boots the raw-canvas runtime
// with all gameplay scenes registered (map / flight).
//
// One source of truth so both the standalone host (prototypes/shell.html)
// and the live Phaser Title -> runtime handoff (src/main.js) start the
// game identically. Returns { runtime, game } and exposes them on window
// (__runtime / __game) for probes/debugging.
//
// See src/game/Runtime.js, [[Shell Arc]] Phase 4.
// ─────────────────────────────────────────────────────────────

import { Runtime } from './Runtime.js';
import { createGameState } from './gameState.js';
import { StargazeScene } from './stargazeScene.js';
import { MapScene } from '../space/map/mapScene.js';
// The in-system view is FlightScene — the ORIGINAL forward-perspective scene
// (Vessel Integration, final 2026-06-12): the 2D ship sprite replaced by the 3D
// mothership (renderVesselInto), with an orbit + zoom camera around the vessel.
// SystemScene + the top-down VesselScene experiments are retired (kept in-tree).
import { FlightScene } from '../space/flightScene.js';
import { SchematicScene } from '../space/map/schematicScene.js';

/**
 * Boot the runtime on the given canvas with all scenes registered.
 * @param {HTMLCanvasElement} canvas
 * @param {object} [opts]  { start?: keyof scene map (default 'map'), game? }
 * @returns {{ runtime: Runtime, game: object }}
 */
export function startRuntime(canvas, opts = {}) {
  const game = opts.game || createGameState();

  const runtime = new Runtime(canvas, game);
  runtime.register(new StargazeScene());
  runtime.register(new MapScene());
  runtime.register(new FlightScene()); // key 'flight' — the live vessel view
  // NOTE: the 'surface' scene is unregistered — the on-foot surface was deleted;
  // the morph traversal surface (this arc) re-registers it. LAND no-ops until then.
  runtime.register(new SchematicScene());
  runtime.goto(opts.start || 'map');
  runtime.start();

  // expose for probes/debugging
  window['__runtime'] = runtime;
  window['__game'] = game;

  return { runtime, game };
}
