// ─────────────────────────────────────────────────────────────
// FlightScene — PLACEHOLDER (Shell Arc Phase 1).
//
// The real flight scene is Phase 2 (porting space-flight-prototype). For
// Phase 1 this is a minimal scene that proves the in-memory loop: the map
// hands us a CosmosLocation via the warp transition, we show which real
// system we arrived at (from game.location), and a tap returns to the map.
// No flight sim yet — just enough to verify SceneManager mounting, the
// shared buffer, input, and the transition round-trip end to end.
//
// See src/game/Scene.js, src/space/map/mapScene.js, [[Shell Arc]].
// ─────────────────────────────────────────────────────────────

import { Scene } from '../game/Scene.js';
import { getSystem } from './systemRegistry.js';
import { drawText } from '../ui/pixelText.js';

export class FlightScene extends Scene {
  constructor() {
    super('flight');
    this.fullRes = false; // uses the virtual buffer (like the real flight will)
    this.system = null;
    this._t = 0;
  }

  enter(game) {
    this._t = 0;
    // rebuild the system from the location's systemSeed (seed-derived, not stored)
    const s =
      game.location && game.location.systemSeed != null ? game.location.systemSeed >>> 0 : null;
    this.system = s != null ? getSystem(s) : null;
  }

  update(dt) {
    this._t += dt;
  }

  render(ctx, W, H, game) {
    ctx.fillStyle = '#05070c';
    ctx.fillRect(0, 0, W, H);
    const loc = game.location || {};
    const name = this.system ? this.system.name || '(system)' : '(no system)';
    drawText(ctx, 'FLIGHT (placeholder — Phase 2 ports the real prototype)', 8, 10, {
      scale: 1,
      color: '#5a708a',
    });
    drawText(ctx, `ARRIVED: ${name}`, 8, 30, { scale: 2, color: '#9cc8f0' });
    const g = loc.galaxySeed != null ? (loc.galaxySeed >>> 0).toString(36).toUpperCase() : '?';
    const sy = loc.systemSeed != null ? (loc.systemSeed >>> 0).toString(36).toUpperCase() : '?';
    drawText(ctx, `galaxy ${g}  system ${sy}`, 8, 52, { scale: 1, color: '#7df2c0' });
    drawText(ctx, 'TAP to return to the map', 8, H - 16, { scale: 1, color: '#5a708a' });
  }

  pointerUp() {
    // back to the map (in-memory), keeping the galaxy we're in on game.location
    this.requestTransition({ to: 'map', effect: 'fade' });
  }
}
