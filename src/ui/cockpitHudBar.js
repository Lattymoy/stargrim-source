// ─────────────────────────────────────────────────────────────
// Cockpit HUD bar — the persistent bottom console only.
//
// The original cockpitHud.js remains the source for the shared palette, device
// profiles, center-action contexts, visor, and destination popup. This module
// owns the bottom bar so the side bays can use authored amber pixel icons rather
// than coupling their rendered text to interaction IDs.
// ─────────────────────────────────────────────────────────────

import { drawText, measureText, GLYPH_H } from './pixelText.js';
import { PALETTE, CENTER_BY_CONTEXT } from './cockpitHud.js';
import { COCKPIT_LAYOUT } from './cockpitBayIcons.js';

export const LAYOUT = COCKPIT_LAYOUT;

function rr(ctx, x, y, w, h, r) {
  r = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function topPath(ctx, pts, maxR) {
  ctx.beginPath();
  ctx.moveTo(pts[0][0], pts[0][1]);
  if (!maxR || pts.length < 3) {
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
    return;
  }
  for (let i = 1; i < pts.length - 1; i++) {
    const a = pts[i - 1];
    const b = pts[i];
    const c = pts[i + 1];
    const r = Math.min(
      maxR,
      Math.hypot(b[0] - a[0], b[1] - a[1]) / 2,
      Math.hypot(c[0] - b[0], c[1] - b[1]) / 2,
    );
    ctx.arcTo(b[0], b[1], c[0], c[1], r);
  }
  ctx.lineTo(pts[pts.length - 1][0], pts[pts.length - 1][1]);
}

function shiftY(pts, dy) {
  return pts.map((p) => [p[0], p[1] + dy]);
}

function strokePoly(ctx, pts, color, w, maxR) {
  ctx.strokeStyle = color;
  ctx.lineWidth = w;
  topPath(ctx, pts, maxR);
  ctx.stroke();
}

function corners(ctx, x, y, w, h, len, color, lw) {
  ctx.strokeStyle = color;
  ctx.lineWidth = lw;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const L = Math.min(len, w * 0.4, h * 0.45);
  ctx.beginPath();
  ctx.moveTo(x, y + L);
  ctx.lineTo(x, y);
  ctx.lineTo(x + L, y);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(x + w - L, y);
  ctx.lineTo(x + w, y);
  ctx.lineTo(x + w, y + L);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(x, y + h - L);
  ctx.lineTo(x, y + h);
  ctx.lineTo(x + L, y + h);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(x + w - L, y + h);
  ctx.lineTo(x + w, y + h);
  ctx.lineTo(x + w, y + h - L);
  ctx.stroke();
}

function fillPanel(ctx, top, W, H, P, maxR) {
  topPath(ctx, top, maxR);
  ctx.lineTo(W, H);
  ctx.lineTo(0, H);
  ctx.closePath();
  const minY = Math.min.apply(
    null,
    top.map((p) => p[1]),
  );
  const g = ctx.createLinearGradient(0, minY, 0, H);
  g.addColorStop(0, P.panelTop);
  g.addColorStop(1, P.panelBot);
  ctx.fillStyle = g;
  ctx.fill();
}

function drawEdge(ctx, top, cfg, P, glow, maxR) {
  const bh = cfg.barH;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  strokePoly(ctx, shiftY(top, Math.max(2, Math.round(bh * 0.08))), P.edgeDim, 1, maxR);
  if (glow > 0) {
    ctx.save();
    ctx.globalAlpha = 0.1 * glow;
    strokePoly(ctx, top, P.accent, Math.max(4, bh * 0.18), maxR);
    ctx.globalAlpha = 0.2 * glow;
    strokePoly(ctx, top, P.accent, Math.max(2, bh * 0.08), maxR);
    ctx.restore();
  }
  strokePoly(ctx, top, P.edge, Math.max(0.5, cfg.accentW), maxR);
  strokePoly(ctx, shiftY(top, Math.max(1.5, bh * 0.05)), P.sheen, 1, maxR);
}

function drawWing(ctx, cfg, P, state, x0, x1, wingTop, bot, bays, glow, gp) {
  const n = bays.length;
  const w = (x1 - x0) / n;
  // the pre-icon vertical rhythm: labels sit off the wing top, centred in the band
  const labTop = wingTop + Math.max(5, Math.round(cfg.barH * 0.16));
  const midY = (labTop + bot) / 2;
  gp = gp || 1;

  for (let i = 0; i < n; i++) {
    const bay = bays[i];
    const bx0 = x0 + w * i;
    const cx = x0 + w * (i + 0.5);
    const active = state.active === bay.id;

    if (active) {
      const wa = 0.22 * Math.max(0.4, glow) * gp;
      const g = ctx.createLinearGradient(0, labTop, 0, bot);
      g.addColorStop(0, 'rgba(247,179,77,0)');
      g.addColorStop(0.55, 'rgba(247,179,77,' + (wa * 0.4).toFixed(3) + ')');
      g.addColorStop(1, 'rgba(247,179,77,' + wa.toFixed(3) + ')');
      ctx.fillStyle = g;
      ctx.fillRect(bx0 + 1, labTop, w - 2, bot - labTop);
      ctx.save();
      ctx.strokeStyle = P.accent;
      ctx.globalAlpha = 0.32 * gp;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(bx0 + w * 0.22, wingTop + 2.5);
      ctx.lineTo(bx0 + w * 0.78, wingTop + 2.5);
      ctx.stroke();
      ctx.restore();
    }

    if (i > 0) {
      strokePoly(
        ctx,
        [
          [Math.round(bx0) + 0.5, wingTop + 3],
          [Math.round(bx0) + 0.5, bot - 3],
        ],
        P.divider,
        1,
      );
    }

    // NAMES, not icons (Mac 2026-07-23: "lets just go back to naming" after three icon
    // passes). The pre-icon style verbatim: centred pixel text, active brightens. The bay
    // MODEL (ids, deferred contracts, the MENU dispatch) is untouched -- only the paint.
    const cap = GLYPH_H * cfg.labelScale;
    drawText(ctx, bay.id, Math.round(cx), Math.round(midY - cap / 2), {
      scale: cfg.labelScale,
      color: active ? P.labelActive : P.label,
      align: 'center',
      baseline: 'top',
      tracking: 1,
    });

    if (active) {
      const uy = bot - 2;
      const hw = Math.min(w * 0.28, cfg.barH * 0.55);
      const ur = Math.max(2, Math.round(cfg.barH * 0.09));
      const underline = () => {
        ctx.beginPath();
        ctx.moveTo(cx - hw, uy - ur);
        ctx.arcTo(cx - hw, uy, cx - hw + ur, uy, ur);
        ctx.lineTo(cx + hw - ur, uy);
        ctx.arcTo(cx + hw, uy, cx + hw, uy - ur, ur);
      };
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      if (glow > 0) {
        ctx.save();
        ctx.strokeStyle = P.accent;
        ctx.globalAlpha = 0.3 * glow * gp;
        ctx.lineWidth = Math.max(2, cfg.barH * 0.07);
        underline();
        ctx.stroke();
        ctx.restore();
      }
      ctx.strokeStyle = P.accentBright;
      ctx.lineWidth = Math.max(1, cfg.barH * 0.028);
      underline();
      ctx.stroke();
      ctx.lineCap = 'butt';
    }
  }
}

function drawCenterIcon(ctx, type, gx, iy, w, cap, color, bar) {
  ctx.fillStyle = color;
  ctx.strokeStyle = color;
  ctx.lineWidth = bar;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const cx = gx + w / 2;
  if (type === 'land') {
    ctx.beginPath();
    ctx.moveTo(gx, iy + cap * 0.32);
    ctx.lineTo(cx, iy + cap * 0.78);
    ctx.lineTo(gx + w, iy + cap * 0.32);
    ctx.stroke();
  } else if (type === 'retract') {
    ctx.beginPath();
    ctx.moveTo(gx, iy + cap * 0.68);
    ctx.lineTo(cx, iy + cap * 0.22);
    ctx.lineTo(gx + w, iy + cap * 0.68);
    ctx.stroke();
  } else if (type === 'warp') {
    for (let j = 0; j < 2; j++) {
      const bx = gx + j * (w * 0.42);
      ctx.beginPath();
      ctx.moveTo(bx, iy + cap * 0.2);
      ctx.lineTo(bx + w * 0.5, iy + cap * 0.5);
      ctx.lineTo(bx, iy + cap * 0.8);
      ctx.stroke();
    }
  } else {
    const stepY = Math.round(cap / 2);
    for (let k = 0; k < 3; k++) ctx.fillRect(gx, iy + k * stepY, w, bar);
  }
}

function drawCenter(ctx, cfg, P, x0, x1, centerTop, bot, center, glow, gp) {
  const ms = cfg.menuScale != null ? cfg.menuScale : 1;
  const cxm = (x0 + x1) / 2;
  const padTop = Math.max(5, Math.round(cfg.barH * 0.16));
  gp = gp || 1;

  ctx.save();
  ctx.translate(cxm, bot);
  ctx.scale(ms, ms);
  ctx.translate(-cxm, -bot);

  const bx = x0 + 3;
  const by = centerTop + padTop;
  const bw = x1 - x0 - 6;
  const bhh = bot - by;
  const midY = by + bhh / 2;
  const rad = 4;

  if (glow > 0) {
    const hg = ctx.createRadialGradient(cxm, midY, 1, cxm, midY, bw * 0.85);
    hg.addColorStop(0, 'rgba(247,179,77,' + (0.22 * glow * gp).toFixed(3) + ')');
    hg.addColorStop(0.6, 'rgba(247,179,77,' + (0.08 * glow * gp).toFixed(3) + ')');
    hg.addColorStop(1, 'rgba(247,179,77,0)');
    ctx.fillStyle = hg;
    ctx.fillRect(bx - bw * 0.5, by - padTop * 1.4, bw * 2, bhh + padTop * 2.4);
  }

  ctx.save();
  rr(ctx, bx, by, bw, bhh, rad);
  ctx.clip();
  const bg = ctx.createLinearGradient(0, by, 0, by + bhh);
  bg.addColorStop(0, 'rgba(247,179,77,0.05)');
  bg.addColorStop(1, 'rgba(247,179,77,0.17)');
  ctx.fillStyle = bg;
  ctx.fillRect(bx, by, bw, bhh);
  if (glow > 0) {
    const cg = ctx.createRadialGradient(cxm, midY, 1, cxm, midY, bw * 0.45);
    cg.addColorStop(0, 'rgba(255,213,132,' + (0.32 * glow * gp).toFixed(3) + ')');
    cg.addColorStop(1, 'rgba(255,213,132,0)');
    ctx.fillStyle = cg;
    ctx.fillRect(bx, by, bw, bhh);
  }
  ctx.restore();

  ctx.strokeStyle = 'rgba(176,120,54,0.5)';
  ctx.lineWidth = 1;
  rr(ctx, bx + 0.5, by + 0.5, bw - 1, bhh - 1, rad);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255,224,170,0.45)';
  ctx.beginPath();
  ctx.moveTo(bx + rad + 2, by + 2.5);
  ctx.lineTo(bx + bw - rad - 2, by + 2.5);
  ctx.stroke();

  corners(
    ctx,
    bx,
    by,
    bw,
    bhh,
    Math.max(4, cfg.barH * 0.2),
    P.accentBright,
    Math.max(1, cfg.accentW),
  );
  ctx.fillStyle = P.accentBright;
  const dotR = Math.max(1, cfg.accentW * 0.9);
  [
    [bx, by],
    [bx + bw, by],
    [bx, by + bhh],
    [bx + bw, by + bhh],
  ].forEach((c) => {
    ctx.beginPath();
    ctx.arc(c[0], c[1], dotR, 0, Math.PI * 2);
    ctx.fill();
  });

  const iconW = 5 * cfg.labelScale;
  const gap = 4 * cfg.labelScale;
  const m = measureText(center.label, { scale: cfg.labelScale, tracking: 1 });
  const groupW = iconW + gap + m.w;
  const gx = Math.round(cxm - groupW / 2);
  const cap = GLYPH_H * cfg.labelScale;
  const iy = Math.round(midY - cap / 2);
  const bar = Math.max(1, Math.round(cfg.labelScale * 0.9));
  drawCenterIcon(ctx, center.icon, gx, iy, iconW, cap, P.labelActive, bar);
  drawText(ctx, center.label, gx + iconW + gap, iy, {
    scale: cfg.labelScale,
    color: P.labelActive,
    align: 'left',
    baseline: 'top',
    tracking: 1,
  });

  ctx.restore();
}

/**
 * Draw the cockpit HUD bar anchored to the bottom of a WxH viewport.
 * `state.active` is a stable bay ID: FACTIONS | CARGO | SHIP | DISCOVERIES.
 */
export function renderCockpitHud(ctx, W, H, cfg, state = {}) {
  const P = PALETTE;
  const glow = cfg.glow != null ? cfg.glow : 1;
  const t = state.t || 0;
  const gp = 1 + 0.15 * Math.sin((t * Math.PI * 2) / 3.0);
  const wingTopY = Math.round(H - cfg.barH);
  const centerTopY = Math.round(wingTopY - cfg.centerRise);
  const cw = W * cfg.centerWidthFrac;
  const cStart = Math.round(W / 2 - cw / 2);
  const cEnd = Math.round(W / 2 + cw / 2);
  const ramp = Math.round(W * cfg.rampFrac);
  const lWingEnd = cStart - ramp;
  const rWingStart = cEnd + ramp;

  const top = [
    [0, wingTopY],
    [lWingEnd, wingTopY],
    [cStart, centerTopY],
    [cEnd, centerTopY],
    [rWingStart, wingTopY],
    [W, wingTopY],
  ];
  const bot = H - 6;

  const edgeR = Math.max(3, Math.round(ramp * 0.5));
  fillPanel(ctx, top, W, H, P, edgeR);
  drawEdge(ctx, top, cfg, P, glow, edgeR);
  drawWing(ctx, cfg, P, state, cfg.padX, lWingEnd, wingTopY, bot, LAYOUT.left, glow, gp);
  drawWing(ctx, cfg, P, state, rWingStart, W - cfg.padX, wingTopY, bot, LAYOUT.right, glow, gp);

  strokePoly(
    ctx,
    [
      [lWingEnd + 0.5, wingTopY + 3],
      [lWingEnd + 0.5, bot - 3],
    ],
    P.divider,
    1,
  );
  strokePoly(
    ctx,
    [
      [rWingStart + 0.5, wingTopY + 3],
      [rWingStart + 0.5, bot - 3],
    ],
    P.divider,
    1,
  );

  const ctxKey = state.context && CENTER_BY_CONTEXT[state.context] ? state.context : 'other';
  drawCenter(ctx, cfg, P, cStart, cEnd, centerTopY, bot, CENTER_BY_CONTEXT[ctxKey], glow, gp);
}
