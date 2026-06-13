// ─────────────────────────────────────────────────────────────
// startRuntime — the single entry that boots the raw-canvas runtime
// with all gameplay scenes registered (map / flight / surface).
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
// The in-system view is SystemScene (Vessel Integration take 3, 2026-06-12):
// a 3D-ish scene — the true-3D mothership orbits a body on the flat orbital
// plane, selecting a body flies it there seamlessly and locks into the new
// orbit, free-rotate + slight-zoom camera. NOT the top-down map (take 1) and
// NOT the FlightScene chase-cam (take 2); both retired. transit.js kept.
import { SystemScene } from '../space/systemScene.js';
import { SurfaceScene } from '../space/surfaceScene.js';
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
  runtime.register(new SystemScene()); // key 'flight' — the 3D in-system view
  runtime.register(new SurfaceScene());
  runtime.register(new SchematicScene());
  runtime.goto(opts.start || 'map');
  runtime.start();

  // expose for probes/debugging
  window['__runtime'] = runtime;
  window['__game'] = game;

  return { runtime, game };
}
