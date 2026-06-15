// ─────────────────────────────────────────────────────────────
// CockpitHud — the PERSISTENT in-game HUD overlay.
//
// The runtime draws this on top of the active scene and routes pointer input to
// it FIRST, for any scene that opts in (scene.hud === true). It rides every
// cosmos-level scene — the system view, the galaxy map, the universe map — so
// the cockpit bar + the location visor are always present.
//
// It's a thin presenter: each frame it asks the active scene for hudState() and
// renders the bar + visor + the one contextual action (e.g. LAND in a system).
// Taps on the bar bays or the action call scene.hudAction(id); taps that miss
// the HUD are NOT consumed, so they fall through to the scene (body select, pan).
//
// hudState() → { level:'system'|'galaxy'|'sector', name, sub,
//                active?: ''|'MAP'|'CARGO'|'SHIP'|'LOG'|'MENU',
//                primary?: { id, label, enabled? } | null }
// hudAction(id) where id is the primary action id, or 'bay:<map|cargo|ship|log|menu>'.
//
// See src/ui/cockpitHud.js (the renderer), src/game/Runtime.js (the host).
// ─────────────────────────────────────────────────────────────

import { renderCockpitHud, renderVisorHud, DEFAULT_CFG, PALETTE } from './cockpitHud.js';
import { drawText, GLYPH_H } from './pixelText.js';

const ICON_FOR = { system: 'system', galaxy: 'galaxy', sector: 'sector', universe: 'sector' };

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

export class CockpitHud {
  constructor() {
    this._t = 0;
    this._W = 0;
    this._H = 0;
    this._press = null;
    this._action = null; // the current primary-action rect (or null)
  }

  _cfg(W) {
    return DEFAULT_CFG[W < 560 ? 'mobile' : 'desktop'];
  }

  // the contextual primary-action button, bottom-centre above the bar (or null)
  _actionRect(W, H, st) {
    if (!st || !st.primary) return null;
    const cfg = this._cfg(W);
    const bw = Math.min(Math.round(W * 0.4), 180);
    const bh = Math.max(26, Math.round(H * 0.07));
    const y = Math.round(H - cfg.barH - bh - Math.round(H * 0.03));
    return {
      x: Math.round((W - bw) / 2),
      y,
      w: bw,
      h: bh,
      id: st.primary.id,
      label: st.primary.label,
      enabled: st.primary.enabled !== false,
    };
  }

  _drawButton(ctx, r) {
    const P = PALETTE;
    const rad = 7;
    const dim = r.enabled ? 1 : 0.4;
    roundRect(ctx, r.x, r.y, r.w, r.h, rad);
    const g = ctx.createLinearGradient(0, r.y, 0, r.y + r.h);
    g.addColorStop(0, P.panelTop);
    g.addColorStop(1, P.panelBot);
    ctx.globalAlpha = dim;
    ctx.fillStyle = g;
    ctx.fill();
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    if (r.enabled) {
      roundRect(ctx, r.x, r.y, r.w, r.h, rad);
      ctx.strokeStyle = P.accent;
      ctx.globalAlpha = 0.16;
      ctx.lineWidth = 5;
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
    roundRect(ctx, r.x, r.y, r.w, r.h, rad);
    ctx.strokeStyle = r.enabled ? P.edge : P.edgeDim;
    ctx.lineWidth = 1.5;
    ctx.globalAlpha = dim;
    ctx.stroke();
    const sc = (this._cfg(this._W).labelScale || 1) + 1;
    const cap = GLYPH_H * sc;
    drawText(ctx, r.label, Math.round(r.x + r.w / 2), Math.round(r.y + r.h / 2 - cap / 2), {
      scale: sc,
      color: r.enabled ? P.labelActive : P.label,
      align: 'center',
      baseline: 'top',
      tracking: 2,
    });
    ctx.globalAlpha = 1;
  }

  render(ctx, W, H, scene) {
    this._t += 0.016;
    this._W = W;
    this._H = H;
    const st = (scene.hudState && scene.hudState()) || { level: 'system', name: '', sub: '' };
    const cfg = this._cfg(W);

    const a = this._actionRect(W, H, st);
    this._action = a;
    if (a) this._drawButton(ctx, a);

    renderCockpitHud(ctx, W, H, cfg, {
      active: st.active || '',
      context: st.level === 'system' ? 'other' : st.level,
      t: this._t,
    });
    renderVisorHud(ctx, W, H, cfg, {
      icon: ICON_FOR[st.level] || 'system',
      name: st.name || '',
      sub: st.sub || '',
    });
  }

  // bar bay under a buffer-space point → 'MAP'|'CARGO'|'MENU'|'SHIP'|'LOG'|'BAR'|null
  _bayAt(bx, by) {
    const W = this._W;
    const H = this._H;
    const c = this._cfg(W);
    const wingTopY = Math.round(H - c.barH);
    const cw = W * c.centerWidthFrac;
    const cStart = Math.round(W / 2 - cw / 2);
    const cEnd = Math.round(W / 2 + cw / 2);
    const ramp = Math.round(W * c.rampFrac);
    const lWingEnd = cStart - ramp;
    const rWingStart = cEnd + ramp;
    const centerTopY = Math.round(wingTopY - c.centerRise);
    const padX = c.padX;
    if (bx >= cStart && bx <= cEnd && by >= centerTopY) return 'MENU';
    if (by < wingTopY) return null;
    if (bx >= padX && bx <= lWingEnd) {
      const w = (lWingEnd - padX) / 2;
      return bx < padX + w ? 'MAP' : 'CARGO';
    }
    if (bx >= rWingStart && bx <= W - padX) {
      const w = (W - padX - rWingStart) / 2;
      return bx < rWingStart + w ? 'SHIP' : 'LOG';
    }
    return 'BAR';
  }

  _inside(r, bx, by) {
    return r && bx >= r.x && bx <= r.x + r.w && by >= r.y && by <= r.y + r.h;
  }

  // returns true if the HUD claimed this press (so the runtime won't forward it)
  pointerDown(scene, bx, by) {
    const a = this._action;
    if (a && a.enabled && this._inside(a, bx, by)) {
      this._press = { kind: 'action', id: a.id, x: bx, y: by, moved: 0 };
      return true;
    }
    const bay = this._bayAt(bx, by);
    if (bay) {
      this._press = { kind: 'bay', id: bay, x: bx, y: by, moved: 0 };
      return true; // the bar swallows the tap even on dead zones, so it never pans the scene
    }
    return false;
  }

  pointerMove(scene, bx, by) {
    if (!this._press) return;
    this._press.moved += Math.abs(bx - this._press.x) + Math.abs(by - this._press.y);
    this._press.x = bx;
    this._press.y = by;
  }

  pointerUp(scene) {
    const p = this._press;
    this._press = null;
    if (!p || p.moved > 8 || !scene || !scene.hudAction) return;
    if (p.kind === 'action') scene.hudAction(p.id);
    else if (p.kind === 'bay' && p.id !== 'BAR') scene.hudAction('bay:' + p.id.toLowerCase());
  }
}
