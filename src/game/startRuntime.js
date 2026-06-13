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
// FlightScene is UNBOOTED (Vessel Integration Arc, 2026-06-12): the free-flight
// pixel-sprite layer is retired from the boot, preserved in the tree. The
// 'flight' registry key now mounts VesselScene (the vessel orbits the star;
// selecting a body auto-navigates + auto-orbits; WARP leaves the system), so
// the map's {to:'flight'} handoff and the surface return path keep working.
// import { FlightScene } from '../space/flightScene.js';
import { VesselScene } from '../space/vesselScene.js';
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
  runtime.register(new VesselScene()); // key 'flight' — the vessel-orbit scene
  runtime.register(new SurfaceScene());
  runtime.register(new SchematicScene());
  runtime.goto(opts.start || 'map');
  runtime.start();

  // expose for probes/debugging
  window['__runtime'] = runtime;
  window['__game'] = game;

  return { runtime, game };
}
