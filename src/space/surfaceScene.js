// ─────────────────────────────────────────────────────────────
// SurfaceScene — the ground you land on (Surface Integration Arc, phase 2a).
//
// This is the flight->surface half of the loop made real in memory: FlightScene's
// LAND fires requestTransition({to:'surface'}) carrying game.location (systemSeed +
// bodyId); the runtime swaps to this scene, which REBUILDS the body from that spine
// address — exactly the seed-derived discipline in gameState.js (nothing about the
// surface is persisted; it is regenerated from location every landing).
//
// Resolution mirrors FlightScene.loadSystem: getSystem(systemSeed) -> computeOrbits
// -> find the body by id -> its biome (moon type, else planetType) via
// CELESTIAL_TO_BIOME -> bodyVariant(systemSeed, bodyId, biome) into BIOME_VARIANTS.
// That variant's palette is what the terrain will paint with.
//
// SCOPE (2a — integration spine): close the round-trip and prove the resolution on
// screen (the landed body's biome + variant). The faithful top-down terrain render
// ported from prototypes/surface-view.html (noise -> elevation fields -> renderTerrain
// + the landed morph) lands in the NEXT commit on top of this — the surface view is a
// top-down terrain fill (no sky), so that render IS the port and gets its own pass.
// TAKE OFF returns to flight.
//
// Built on the FlightScene pattern: a Scene subclass with DOM controls created on
// enter / removed on exit; the runtime owns the canvas, loop, and input.
// See src/game/Scene.js, src/game/Runtime.js, src/space/flightScene.js,
// src/space/biomePalettes.js, [[Surface Integration Arc]].
// ─────────────────────────────────────────────────────────────

import { Scene } from '../game/Scene.js';
import { getSystem } from './systemRegistry.js';
import { computeOrbits } from './orbitalMechanics.js';
import { CELESTIAL_TO_BIOME, BIOME_VARIANTS, bodyVariant } from './biomePalettes.js';
import { createSurface, renderSurface } from './surfaceWorld.js';

export class SurfaceScene extends Scene {
  constructor() {
    super('surface');
    this._resolved = null; // { systemSeed, bodyId, body, biome, variantIdx, variant }
    this._controls = null;
    this._t = 0; // scene clock (seconds) — terrain/morph animation hangs off this next
  }

  // Rebuild the landed body from game.location (the spine address). Pure + deterministic:
  // the same location always yields the same biome/variant, so nothing needs persisting.
  _resolveBody(game) {
    const loc = (game && game.location) || {};
    const systemSeed = (loc.systemSeed != null ? loc.systemSeed : 0) >>> 0;
    const bodyId = loc.bodyId != null ? loc.bodyId : null;
    let body = null;
    if (bodyId != null) {
      const system = getSystem(systemSeed);
      const bodies = computeOrbits(system, 0);
      body = bodies.find((b) => b.id === bodyId) || null;
    }
    // moon is a body type, not a planetType; everything else keys off planetType.
    const celestialKey = body ? (body.type === 'moon' ? 'moon' : body.planetType) : null;
    const biome = celestialKey ? CELESTIAL_TO_BIOME[celestialKey] : null;
    const variantIdx = biome ? bodyVariant(systemSeed, bodyId, biome) : 0;
    const variant = biome && BIOME_VARIANTS[biome] ? BIOME_VARIANTS[biome][variantIdx] : null;
    return { systemSeed, bodyId, body, biome, variantIdx, variant };
  }

  // ── Scene lifecycle ──
  enter(game, ctx, W, H) {
    this._game = game;
    this._t = 0;
    this._resolved = this._resolveBody(game);
    if (this._resolved.biome) createSurface(this._resolved.biome, this._resolved.variant);
    this._buildControls();
    void ctx;
    void W;
    void H;
  }

  exit() {
    this._teardownControls();
  }

  update(dt) {
    this._t += (dt > 50 ? 50 : dt) / 1000;
  }

  render(ctx, W, H, game) {
    const r = this._resolved || this._resolveBody(game);
    if (r.biome) {
      // faithful voxel terrain (height + render layers in surfaceWorld). Camera is the
      // module's establishing default until the traversal slice adds drive controls.
      renderSurface(ctx, W, H, { time: this._t * 1000 });
    } else {
      ctx.fillStyle = '#0a0a0e';
      ctx.fillRect(0, 0, W, H);
      const cx = Math.round(W / 2);
      const cy = Math.round(H / 2);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#c08080';
      ctx.font = '600 13px monospace';
      ctx.fillText('no body in location — land from flight', cx, cy - 8);
      ctx.textAlign = 'left';
      ctx.textBaseline = 'alphabetic';
    }
  }

  // TAKE OFF → back to flight (the surface->flight half; flight re-derives the system).
  _requestTakeoff() {
    this.requestTransition({ to: 'flight', effect: 'fade' });
  }

  // ── DOM controls: built on enter, removed on exit (keeps the canvas + other scenes
  // clean), mirroring FlightScene._buildControls. 2b adds the on-canvas drive controls.
  _buildControls() {
    if (typeof document === 'undefined' || this._controls) return;
    if (!document.getElementById('surface-scene-style')) {
      const st = document.createElement('style');
      st.id = 'surface-scene-style';
      st.textContent = `
        #surface-controls{position:absolute;top:34px;right:6px;z-index:6;display:flex;flex-direction:column;align-items:flex-end;gap:6px;}
        #surface-controls button{font:600 13px monospace;padding:8px 10px;min-height:40px;min-width:88px;background:#182234ee;color:#cfe3ff;border:1px solid #2a3a52;border-radius:5px;text-align:center;}`;
      document.head.appendChild(st);
    }
    const wrap = document.createElement('div');
    wrap.id = 'surface-controls';
    const b = document.createElement('button');
    b.textContent = 'TAKE OFF';
    b.addEventListener('click', (e) => {
      e.stopPropagation();
      this._requestTakeoff();
    });
    wrap.appendChild(b);
    document.body.appendChild(wrap);
    this._controls = wrap;
  }

  _teardownControls() {
    if (this._controls && this._controls.parentNode) {
      this._controls.parentNode.removeChild(this._controls);
    }
    this._controls = null;
  }
}
