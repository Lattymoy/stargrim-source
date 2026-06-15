// ─────────────────────────────────────────────────────────────
// CockpitScene — the player HUB (the docked cockpit), key 'cockpit'.
//
// Renders the amber cockpit HUD (the bar + the location visor, reused from the
// prototype) over a starfield, with two working actions:
//   ORBIT → the in-system orbital view (VesselScene, key 'flight')
//   LAND  → the surface of the current body (SurfaceScene, key 'surface')
// wired to the same transitions VesselScene/SurfaceScene already use.
//
// The cargo / ship / log / map / menu bays on the bar RENDER but are inert for
// now — the panels (cargo-panel / ship-panel / log-panel) land later, with real
// function. This is the hub shell + the land/orbit loop only.
//
// The current body is resolved from game.location's systemSeed (a default home
// system until the cosmos spine drives it): generateSystem → computeOrbits →
// the first body whose type maps to a surface biome (planet/moon, never the
// star/gas-giant), the same rule SurfaceScene + VesselScene use.
//
// See src/game/Scene.js, src/space/vesselScene.js (the LAND/ORBIT it mirrors),
// the prototype HUD (prototypes/cockpit-hud.js), [[Cockpit HUD]].
// ─────────────────────────────────────────────────────────────

import { Scene } from '../game/Scene.js';
import { generateSystem } from './systemGenerator.js';
import { computeOrbits } from './orbitalMechanics.js';
import { CELESTIAL_TO_BIOME } from './biomePalettes.js';
import { drawText, GLYPH_H } from '../ui/pixelText.js';
import {
  renderCockpitHud,
  renderVisorHud,
  DEFAULT_CFG,
  PALETTE,
} from '../../prototypes/cockpit-hud.js';

// a default home system until the cosmos spine drives the hub's location
const DEFAULT_SEED = 0x5eed;

// the first body that has a walkable surface (planet/moon → a biome), or null
function landableBody(objs) {
  return (
    objs.find((o) => {
      const key = o.type === 'moon' ? 'moon' : o.planetType;
      return key && CELESTIAL_TO_BIOME[key];
    }) || null
  );
}

function roundRect(ctx, x, y, w, h, r) {
  r = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

export class CockpitScene extends Scene {
  constructor() {
    super('cockpit');
    this._t = 0;
    this._dpr = 1;
    this._stars = null;
    this._press = null;
    this._baseLoc = null;
    this._seed = DEFAULT_SEED;
    this._bodyId = null;
    this._sysName = '';
    this._bodyName = '';
  }

  enter(game) {
    this._baseLoc = game && game.location ? { ...game.location } : {};
    const seed = (this._baseLoc.systemSeed != null ? this._baseLoc.systemSeed : DEFAULT_SEED) >>> 0;
    this._seed = seed;
    const objs = computeOrbits(generateSystem(seed), 0);
    const body = landableBody(objs);
    this._bodyId = body ? body.id : null;
    this._bodyName = body ? (body.name || body.type).toUpperCase() : 'NO LANDFALL';
    this._sysName = 'SYSTEM ' + seed.toString(16).toUpperCase();
  }

  setSceneDpr(dpr) {
    this._dpr = dpr || 1;
  }

  update(dt) {
    this._t += dt / 1000; // dt is ms
  }

  // the two action buttons, in buffer space (used by render + hit-test)
  _buttons(W, H) {
    const bw = Math.min(Math.round(W * 0.34), 150);
    const bh = Math.max(26, Math.round(H * 0.07));
    const gap = Math.max(10, Math.round(W * 0.04));
    const cy = Math.round(H * 0.46);
    const totalW = bw * 2 + gap;
    const x0 = Math.round((W - totalW) / 2);
    return {
      orbit: { x: x0, y: cy, w: bw, h: bh },
      land: { x: x0 + bw + gap, y: cy, w: bw, h: bh, disabled: this._bodyId == null },
    };
  }

  _drawButton(ctx, r, label, labelScale) {
    const P = PALETTE;
    const rad = 7;
    const dim = r.disabled ? 0.4 : 1;
    roundRect(ctx, r.x, r.y, r.w, r.h, rad);
    const g = ctx.createLinearGradient(0, r.y, 0, r.y + r.h);
    g.addColorStop(0, P.panelTop);
    g.addColorStop(1, P.panelBot);
    ctx.globalAlpha = dim;
    ctx.fillStyle = g;
    ctx.fill();
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    if (!r.disabled) {
      roundRect(ctx, r.x, r.y, r.w, r.h, rad);
      ctx.strokeStyle = P.accent;
      ctx.globalAlpha = 0.16;
      ctx.lineWidth = 5;
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
    roundRect(ctx, r.x, r.y, r.w, r.h, rad);
    ctx.strokeStyle = r.disabled ? P.edgeDim : P.edge;
    ctx.lineWidth = 1.5;
    ctx.globalAlpha = dim;
    ctx.stroke();
    const cap = GLYPH_H * labelScale;
    drawText(ctx, label, Math.round(r.x + r.w / 2), Math.round(r.y + r.h / 2 - cap / 2), {
      scale: labelScale,
      color: r.disabled ? P.label : P.labelActive,
      align: 'center',
      baseline: 'top',
      tracking: 2,
    });
    ctx.globalAlpha = 1;
  }

  render(ctx, W, H) {
    const mode = W < 560 ? 'mobile' : 'desktop';
    const cfg = DEFAULT_CFG[mode];

    // starfield backdrop
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#080a12');
    g.addColorStop(1, '#04050a');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    if (!this._stars) {
      this._stars = [];
      for (let i = 0; i < 80; i++)
        this._stars.push({ x: Math.random(), y: Math.random(), a: 0.2 + Math.random() * 0.5 });
    }
    for (const s of this._stars) {
      ctx.fillStyle = 'rgba(200,210,235,' + s.a.toFixed(2) + ')';
      ctx.fillRect(Math.round(s.x * W), Math.round(s.y * H), 1, 1);
    }

    // LAND / ORBIT actions
    const labelScale = (cfg.labelScale || 1) + 1;
    const b = this._buttons(W, H);
    this._drawButton(ctx, b.orbit, 'ORBIT', labelScale);
    this._drawButton(ctx, b.land, 'LAND', labelScale);

    // cockpit bar + location visor (the bays render but are inert for now)
    renderCockpitHud(ctx, W, H, cfg, { active: '', context: 'other', t: this._t });
    renderVisorHud(ctx, W, H, cfg, { icon: 'system', name: this._sysName, sub: this._bodyName });
  }

  _hit(r, bx, by) {
    return bx >= r.x && bx <= r.x + r.w && by >= r.y && by <= r.y + r.h;
  }

  pointerDown(id, cx, cy) {
    const bx = cx * this._dpr;
    const by = cy * this._dpr;
    const b = this._buttons(this.W, this.H);
    let btn = null;
    if (this._hit(b.orbit, bx, by)) btn = 'orbit';
    else if (!b.land.disabled && this._hit(b.land, bx, by)) btn = 'land';
    this._press = { btn, x: cx, y: cy, moved: 0 };
  }

  pointerMove(id, cx, cy) {
    if (!this._press) return;
    this._press.moved += Math.abs(cx - this._press.x) + Math.abs(cy - this._press.y);
    this._press.x = cx;
    this._press.y = cy;
  }

  pointerUp() {
    const p = this._press;
    this._press = null;
    if (!p || !p.btn || p.moved > 8) return;
    const base = this._baseLoc || {};
    if (p.btn === 'orbit') {
      this.requestTransition({
        to: 'flight',
        location: { ...base, systemSeed: this._seed },
        effect: 'fade',
      });
    } else if (p.btn === 'land' && this._bodyId != null) {
      this.requestTransition({
        to: 'surface',
        location: { ...base, systemSeed: this._seed, bodyId: this._bodyId },
        effect: 'fade',
      });
    }
  }
}
