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
// IN-SYSTEM VIEW = the top-down VesselScene (Mac's call, reverted from the
// forward-perspective FlightScene): a top-down 2D orbital camera, vessel orbits
// the star, select a body to auto-navigate + auto-orbit, manual control is just
// view zoom + rotation. Mounts under the legacy 'flight' key so the map handoff
// ({to:'flight'}) and surface return path keep working unchanged. FlightScene +
// SystemScene stay in-tree, retired.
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
  runtime.register(new VesselScene()); // key 'flight' — the top-down in-system view
  runtime.register(new SurfaceScene()); // key 'surface' — the ground you land on (Surface Integration Arc)
  runtime.register(new SchematicScene());
  // The cockpit HUD is now a PERSISTENT OVERLAY (src/ui/cockpitHudController),
  // drawn over the scenes that opt in — not a standalone scene. Boot into the
  // system view (the HUD rides it); the bar's MAP takes you out to the galaxy.
  runtime.goto(opts.start || 'flight');
  runtime.start();

  // expose for probes/debugging
  window['__runtime'] = runtime;
  window['__game'] = game;

  return { runtime, game };
}
