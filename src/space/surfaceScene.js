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
import {
  createSurface,
  renderSurface,
  updateMorph,
  morphInput,
  setPlayerWeapon,
  requestSmash,
} from './surfaceWorld.js';

export class SurfaceScene extends Scene {
  constructor() {
    super('surface');
    this._resolved = null; // { systemSeed, bodyId, body, biome, variantIdx, variant }
    this._controls = null;
    this._t = 0; // scene clock (seconds) — terrain/morph animation hangs off this next
    // floating joystick: drag anywhere on the canvas to drive (ported from the prototype)
    this._joy = { x: 0, y: 0 };
    this._touchId = null; // the ONE pointer bound to the joystick (first finger down)
    this._jx0 = 0;
    this._jy0 = 0;
    // every active pointer, keyed by id → { x0, y0, t0, x, y }, for per-finger
    // flick detection: a SECOND finger can flick-to-morph while the first drives
    // (the prototype's `swipes` multi-touch model). Single-touch tracking lost
    // this — you couldn't swipe-to-transform while moving.
    this._swipes = new Map();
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
    this._touchId = null;
    this._swipes.clear();
    this._joy.x = 0;
    this._joy.y = 0;
    this._resolved = this._resolveBody(game);
    if (this._resolved.biome) createSurface(this._resolved.biome, this._resolved.variant);
    this._buildControls();
    void ctx;
    void W;
    void H;
  }

  exit() {
    this._teardownControls();
    this._touchId = null;
    this._swipes.clear();
    this._joy.x = 0;
    this._joy.y = 0;
  }

  update(dt) {
    const dts = (dt > 50 ? 50 : dt) / 1000;
    this._t += dts;
    if (this._resolved && this._resolved.biome) updateMorph(dts, this._joy);
  }

  // ── floating joystick: first finger/cursor owns the stick; drag vector (radius 46 client
  //    px, magnitude-clamped, deadzone 0.12) -> joy in [-1,1]. Verbatim from the prototype. ──
  pointerDown(id, x, y) {
    // record EVERY pointer for flick detection; bind the joystick only to the
    // first finger down (others stay free to flick-to-morph while it drives).
    this._swipes.set(id, { x0: x, y0: y, t0: Date.now(), x, y });
    if (this._touchId === null) {
      this._touchId = id;
      this._jx0 = x;
      this._jy0 = y;
    }
  }

  pointerMove(id, x, y) {
    const sw = this._swipes.get(id);
    if (sw) {
      sw.x = x;
      sw.y = y;
    }
    if (id !== this._touchId) return; // only the bound finger drives the joystick
    const r = 46;
    let nx = (x - this._jx0) / r,
      ny = (y - this._jy0) / r;
    const m = Math.hypot(nx, ny);
    if (m > 1) {
      nx /= m;
      ny /= m;
    }
    const DZ = 0.12;
    if (m < DZ) {
      this._joy.x = 0;
      this._joy.y = 0;
    } else {
      const k = Math.min(1, (m - DZ) / (1 - DZ)) / m;
      this._joy.x = nx * m * k;
      this._joy.y = ny * m * k;
    }
  }

  pointerUp(id) {
    // flick-check the RELEASED pointer (proto flickCheck): a quick flick morphs —
    // < 300ms, > 55px, dominantly vertical. Down toggles the ground forms; up
    // (the ship) is filtered inside morphInput. Each finger is checked on its own
    // release, so a second-finger swipe morphs even while the first drives.
    const sw = this._swipes.get(id);
    if (sw) {
      const dtl = Date.now() - sw.t0;
      const dy = sw.y - sw.y0;
      const dx = sw.x - sw.x0;
      if (dtl < 300 && Math.abs(dy) > 55 && Math.abs(dy) > 1.8 * Math.abs(dx))
        morphInput(dy < 0 ? 'up' : 'down');
      this._swipes.delete(id);
    }
    if (id === this._touchId) {
      // the driving finger lifted: drop the joystick. If another finger is still
      // down, hand driving to it so motion continues without a stutter.
      this._touchId = null;
      this._joy.x = 0;
      this._joy.y = 0;
      const next = this._swipes.keys().next();
      if (!next.done) {
        const ns = this._swipes.get(next.value);
        this._touchId = next.value;
        this._jx0 = ns.x; // re-anchor to the takeover finger so the stick doesn't jolt
        this._jy0 = ns.y;
      }
    }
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
    // weapon toggle: greatsword <-> heavy bolt (the equipped weapon shows on the walker; the
    // combo fires it when stopped in a fight)
    this._weapon = 'greatsword';
    const wb = document.createElement('button');
    wb.textContent = '⚔ GREATSWORD';
    wb.addEventListener('click', (e) => {
      e.stopPropagation();
      this._weapon = this._weapon === 'greatsword' ? 'heavybolt' : 'greatsword';
      setPlayerWeapon(this._weapon);
      wb.textContent = this._weapon === 'greatsword' ? '⚔ GREATSWORD' : '◎ HEAVY BOLT';
    });
    wrap.appendChild(wb);
    // SMASH: the coup-de-grace — fires when the smash meter (shown on-canvas) is full
    const sb = document.createElement('button');
    sb.textContent = '✸ SMASH';
    sb.addEventListener('click', (e) => {
      e.stopPropagation();
      requestSmash();
    });
    wrap.appendChild(sb);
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
