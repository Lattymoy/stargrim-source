// ─────────────────────────────────────────────────────────────
// SchematicScene — the system schematic (side-on star + planets) as a
// runtime Scene (Shell Arc Phase 4, the map's "star tier"). Thin driver
// over the existing schematic renderer (schematicRender.js), which already
// does all layout/draw/hit-test; this forwards the Scene lifecycle/input.
//
//   - drives from game.location.systemSeed (the system being viewed)
//   - horizontal drag-to-pan with momentum + tap-to-select (eases the body
//     to centre), matching the system-schematic prototype
//   - VIEW affordance / back-to-map + TRAVEL are wired by the host (3c-style)
//
// Supersedes the legacy starMap.js for map NAVIGATION (starMap.js stays — the
// class editor still uses renderStarMap as a tuning preview). See schematicRender.js, [[Shell Arc]].
// ─────────────────────────────────────────────────────────────

import { Scene } from '../../game/Scene.js';
import { withBody } from './cosmosSpine.js';
import {
  getSchematicBundle,
  drawSchematic,
  fitView,
  hitTest,
  focusPanX,
  clampPanX,
} from './schematicRender.js';

const TAP_SLOP = 6;

export class SchematicScene extends Scene {
  constructor() {
    super('schematic');
    this.fullRes = true; // the schematic fills the whole viewport
    this._dpr = 1;
    this._reset();
  }

  _reset() {
    this.seed = 0;
    this.bundle = null;
    this.panPx = 0;
    this.panVel = 0;
    this.panTarget = null;
    this.zoom = 2.2;
    this.selectedId = null;
    this._view = null;
    this._W = 0;
    this._H = 0;
    this._drag = false;
    this._lastX = 0;
    this._moved = 0;
  }

  enter(game) {
    this._reset();
    this.seed =
      game && game.location && game.location.systemSeed != null
        ? game.location.systemSeed >>> 0
        : 0;
    this._location = game && game.location ? { ...game.location } : null;
    this.bundle = getSchematicBundle(this.seed);
    this._buildControls();
  }

  exit() {
    this._teardownControls();
  }

  // ── DOM controls: BACK (to the galaxy map) + TRAVEL (fly to this system).
  _buildControls() {
    if (typeof document === 'undefined' || this._controls) return;
    if (!document.getElementById('schematic-scene-style')) {
      const st = document.createElement('style');
      st.id = 'schematic-scene-style';
      st.textContent = `
        #schematic-controls{position:absolute;left:0;right:0;bottom:max(20px,env(safe-area-inset-bottom));z-index:6;display:flex;justify-content:space-between;padding:0 16px;pointer-events:none;}
        #schematic-controls button{font:600 14px monospace;letter-spacing:1px;padding:11px 22px;min-height:46px;border-radius:8px;pointer-events:auto;}
        #schematic-back{background:#232834ee;color:#cfe3ff;border:1px solid #3a4255;}
        #schematic-travel{background:#1d3c63ee;color:#dff1ff;border:1px solid #3a6ea5;}`;
      document.head.appendChild(st);
    }
    const wrap = document.createElement('div');
    wrap.id = 'schematic-controls';
    const back = document.createElement('button');
    back.id = 'schematic-back';
    back.textContent = '‹ MAP';
    back.addEventListener('click', (e) => {
      e.stopPropagation();
      this.requestTransition({ to: 'map', location: this._location || undefined, effect: 'fade' });
    });
    const travel = document.createElement('button');
    travel.id = 'schematic-travel';
    travel.textContent = 'TRAVEL';
    travel.addEventListener('click', (e) => {
      e.stopPropagation();
      // carry the selected body so the flight view auto-navigates + auto-orbits
      // it on arrival (no free flight). No selection = arrive orbiting the star.
      let loc = this._location || undefined;
      if (loc && this.selectedId) loc = withBody(loc, this.selectedId);
      this.requestTransition({
        to: 'flight',
        location: loc,
        effect: 'warp',
      });
    });
    wrap.appendChild(back);
    wrap.appendChild(travel);
    document.body.appendChild(wrap);
    this._controls = wrap;
  }

  _teardownControls() {
    if (this._controls && this._controls.parentNode)
      this._controls.parentNode.removeChild(this._controls);
    this._controls = null;
  }

  setSceneDpr(dpr) {
    this._dpr = dpr || 1;
  }

  // (re)derive the fit-zoom + clamp pan from the current system + buffer size
  _measure(W, H) {
    this._W = W;
    this._H = H;
    if (!this.bundle) return;
    const bh = Math.max(1, this.bundle.layout.bounds.h);
    this.zoom = Math.max(1.4, Math.min(3.0, (H - 12) / bh));
    this.panPx = clampPanX(this.panPx, this.bundle.layout.bounds, W, this.zoom);
  }

  update() {
    // pan momentum / focus easing — advanced in render() where we have W/H.
  }

  render(ctx, W, H, game) {
    if (!this.bundle) return;
    if (W !== this._W || H !== this._H) this._measure(W, H);
    const bounds = this.bundle.layout.bounds;
    // ease toward a focus target, else coast with friction, clamping at edges
    if (this.panTarget !== null) {
      const d = this.panTarget - this.panPx;
      this.panPx += d * 0.18;
      if (Math.abs(d) < 0.4) {
        this.panPx = this.panTarget;
        this.panTarget = null;
      }
    } else if (Math.abs(this.panVel) > 0.05 && !this._drag) {
      this.panPx += this.panVel;
      this.panVel *= 0.92;
      const c = clampPanX(this.panPx, bounds, W, this.zoom);
      if (c !== this.panPx) {
        this.panPx = c;
        this.panVel = 0;
      }
    }
    const view = fitView(bounds, W, H, {
      zoom: this.zoom,
      align: 'left',
      pad: 8,
      panPxX: this.panPx,
    });
    this._view = view;
    drawSchematic(ctx, this.bundle, view, W, H, { selectedId: this.selectedId });
    void game;
  }

  // ── input: drag-to-pan (momentum) + tap-to-select. Client px scaled to buffer
  // px by the scene dpr (the runtime canvas fills the viewport).
  pointerDown(id, x, y) {
    this._drag = true;
    this._lastX = x;
    this._lastY = y;
    this._moved = 0;
    this.panVel = 0;
    this.panTarget = null;
  }
  pointerMove(id, x) {
    if (!this._drag || !this.bundle) return;
    const dpr = this._dpr || 1;
    const dx = (x - this._lastX) * dpr;
    this._moved += Math.abs(x - this._lastX);
    this.panPx = clampPanX(this.panPx + dx, this.bundle.layout.bounds, this._W, this.zoom);
    this.panVel = dx;
    this._lastX = x;
  }
  pointerUp(id, x, y) {
    if (!this._drag) return;
    this._drag = false;
    const cx = x != null ? x : this._lastX;
    const cy = y != null ? y : this._lastY || 0;
    if (this._moved < TAP_SLOP && this._view && this.bundle) {
      const dpr = this._dpr || 1;
      const hit = hitTest(this.bundle.layout, this._view, cx * dpr, cy * dpr);
      this.selectedId = hit ? hit.id : null;
      if (hit) {
        this.panTarget = focusPanX(this.bundle.layout.bounds, hit.x, this._W, this.zoom, {
          focusFrac: 0.5,
        });
      }
    }
  }

  // expose selected body for the host (TRAVEL target, etc.)
  selectedBody() {
    return this.selectedId;
  }
}
