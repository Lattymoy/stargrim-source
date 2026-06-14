/**
 * Cockpit HUD — the player's main bottom bar (present outside surfaces).
 *
 * Shape: Frame B — a raised-center console. The center button is the
 * context-sensitive primary action (LAND when orbiting a planet / WARP when
 * orbiting a star / MENU otherwise). Wings hold the function bays (underline
 * tabs). Labels render in the live Techno pixel font (src/ui/pixelText.js).
 *
 * Visual: "luminous amber console" — a warm material panel, a glowing lit top
 * edge with a parallel structural line, a hero center medallion with a soft
 * glow + bracket frame, lit active states, and amber detail nodes. Everything
 * amber, layered for depth. The `glow` cfg field tunes the bloom.
 *
 * Pure renderer: draws the bar anchored to the bottom of a WxH viewport. Per-
 * device cfg profiles (DEFAULT_CFG) keep desktop/mobile independently tunable.
 * Tuned in prototypes/cockpit-hud.html; promote to src/ui/ when wired.
 */

import { drawText, measureText, GLYPH_H } from '../src/ui/pixelText.js';

export const PALETTE = {
  panelTop: '#1c1409',
  panelBot: '#0c0904',
  sheen: 'rgba(255,210,140,0.10)',
  edge: '#ffc463', // crisp lit top line
  edgeDim: 'rgba(170,116,52,0.5)', // parallel structural line
  accent: '#f7b34d', // base amber (bloom, washes)
  accentBright: '#ffd584', // brightest amber (medallion, active)
  node: 'rgba(255,206,128,0.95)',
  divider: 'rgba(150,108,58,0.26)',
  label: 'rgba(244,222,186,0.78)',
  labelActive: '#fff4dc',
};

export const DEFAULT_CFG = {
  desktop: {
    barH: 48,
    centerRise: 8,
    centerWidthFrac: 0.2,
    rampFrac: 0.05,
    accentW: 0.5,
    labelScale: 1,
    padX: 0,
    menuScale: 1,
    glow: 1,
  },
  mobile: {
    barH: 48,
    centerRise: 7,
    centerWidthFrac: 0.29,
    rampFrac: 0.065,
    accentW: 0.5,
    labelScale: 1,
    padX: 0,
    menuScale: 0.95,
    glow: 1,
  },
};

export const LAYOUT = { left: ['MAP', 'CARGO'], center: 'MENU', right: ['SHIP', 'LOG'] };

// Center button = context action. Falls back to MENU ("stubbed for other").
export const CENTER_BY_CONTEXT = {
  orbit_planet: { label: 'LAND', icon: 'land' },
  orbit_star: { label: 'WARP', icon: 'warp' },
  other: { label: 'MENU', icon: 'menu' },
};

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

function topPath(ctx, pts) {
  ctx.beginPath();
  ctx.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
}

function shiftY(pts, dy) {
  return pts.map((p) => [p[0], p[1] + dy]);
}

function strokePoly(ctx, pts, color, w) {
  ctx.strokeStyle = color;
  ctx.lineWidth = w;
  topPath(ctx, pts);
  ctx.stroke();
}

function node(ctx, x, y, r, color) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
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

// Warm material panel.
function fillPanel(ctx, top, W, H, P) {
  topPath(ctx, top);
  ctx.lineTo(W, H);
  ctx.lineTo(0, H);
  ctx.closePath();
  const minY = Math.min.apply(null, top.map((p) => p[1]));
  const g = ctx.createLinearGradient(0, minY, 0, H);
  g.addColorStop(0, P.panelTop);
  g.addColorStop(1, P.panelBot);
  ctx.fillStyle = g;
  ctx.fill();
}

// Luminous lit top edge: bloom halo + crisp line + dim structural line + sheen.
function drawEdge(ctx, top, cfg, P, glow) {
  const bh = cfg.barH;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  strokePoly(ctx, shiftY(top, Math.max(2, Math.round(bh * 0.08))), P.edgeDim, 1);
  if (glow > 0) {
    ctx.save();
    ctx.strokeStyle = P.accent;
    ctx.globalAlpha = 0.1 * glow;
    strokePoly(ctx, top, P.accent, Math.max(4, bh * 0.18));
    ctx.globalAlpha = 0.2 * glow;
    strokePoly(ctx, top, P.accent, Math.max(2, bh * 0.08));
    ctx.restore();
  }
  strokePoly(ctx, top, P.edge, Math.max(0.5, cfg.accentW));
  strokePoly(ctx, shiftY(top, Math.max(1.5, bh * 0.05)), P.sheen, 1);
}

// Corner + shoulder detail nodes.
function drawAccents(ctx, top, W, P, cfg) {
  const r = Math.max(1.2, cfg.barH * 0.04);
  const wingTop = top[0][1];
  node(ctx, 1.5, wingTop, r, P.node);
  node(ctx, W - 1.5, wingTop, r, P.node);
  node(ctx, top[2][0], top[2][1], r, P.node);
  node(ctx, top[3][0], top[3][1], r, P.node);
}

// Wing bays: underline tabs with a lit active state.
function drawWing(ctx, cfg, P, state, x0, x1, wingTop, bot, labels, glow) {
  const n = labels.length;
  const w = (x1 - x0) / n;
  const labTop = wingTop + Math.max(5, Math.round(cfg.barH * 0.16));
  const midY = (labTop + bot) / 2;
  const cap = GLYPH_H * cfg.labelScale;
  for (let i = 0; i < n; i++) {
    const bx0 = x0 + w * i;
    const cx = x0 + w * (i + 0.5);
    const active = state.active === labels[i];
    if (active) {
      const g = ctx.createLinearGradient(0, labTop, 0, bot);
      g.addColorStop(0, 'rgba(247,179,77,0)');
      g.addColorStop(1, 'rgba(247,179,77,' + (0.2 * Math.max(0.4, glow)).toFixed(3) + ')');
      ctx.fillStyle = g;
      ctx.fillRect(bx0 + 1, labTop, w - 2, bot - labTop);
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
      node(ctx, Math.round(bx0) + 0.5, wingTop, Math.max(1.1, cfg.barH * 0.032), P.node);
    }
    drawText(ctx, labels[i], Math.round(cx), Math.round(midY - cap / 2), {
      scale: cfg.labelScale,
      color: active ? P.labelActive : P.label,
      align: 'center',
      baseline: 'top',
      tracking: 1,
    });
    if (active) {
      const uy = bot - 2;
      const hw = w * 0.28;
      if (glow > 0) {
        ctx.save();
        ctx.strokeStyle = P.accent;
        ctx.globalAlpha = 0.5 * glow;
        ctx.lineWidth = Math.max(2, cfg.barH * 0.08);
        ctx.beginPath();
        ctx.moveTo(cx - hw, uy);
        ctx.lineTo(cx + hw, uy);
        ctx.stroke();
        ctx.restore();
      }
      ctx.strokeStyle = P.accentBright;
      ctx.lineWidth = Math.max(1, cfg.barH * 0.03);
      ctx.beginPath();
      ctx.moveTo(cx - hw, uy);
      ctx.lineTo(cx + hw, uy);
      ctx.stroke();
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

// Hero center medallion — glow + bracket frame + icon/label. menuScale scales
// the whole unit about the bar bottom, independent of frame and wings.
function drawCenter(ctx, cfg, P, x0, x1, centerTop, bot, center, glow) {
  const ms = cfg.menuScale != null ? cfg.menuScale : 1;
  const cxm = (x0 + x1) / 2;
  const padTop = Math.max(5, Math.round(cfg.barH * 0.16));

  ctx.save();
  ctx.translate(cxm, bot);
  ctx.scale(ms, ms);
  ctx.translate(-cxm, -bot);

  const bx = x0 + 3;
  const by = centerTop + padTop;
  const bw = x1 - x0 - 6;
  const bhh = bot - by;
  const midY = by + bhh / 2;

  if (glow > 0) {
    const rg = ctx.createRadialGradient(cxm, midY, 1, cxm, midY, bw * 0.72);
    rg.addColorStop(0, 'rgba(247,179,77,' + (0.24 * glow).toFixed(3) + ')');
    rg.addColorStop(1, 'rgba(247,179,77,0)');
    ctx.fillStyle = rg;
    ctx.fillRect(bx - bw * 0.35, by - padTop, bw * 1.7, bhh + padTop * 2);
  }

  ctx.fillStyle = 'rgba(247,179,77,0.1)';
  rr(ctx, bx, by, bw, bhh, 4);
  ctx.fill();
  corners(ctx, bx, by, bw, bhh, Math.max(4, cfg.barH * 0.2), P.accentBright, Math.max(1, cfg.accentW));
  node(ctx, cxm, by - Math.max(3, cfg.barH * 0.1), Math.max(1, cfg.barH * 0.03), P.node);

  const iconW = 5 * cfg.labelScale;
  const gap = 4 * cfg.labelScale;
  const m = measureText(center.label, { scale: cfg.labelScale, tracking: 1 });
  const groupW = iconW + gap + m.w;
  const gx = Math.round(cxm - groupW / 2);
  const cap = GLYPH_H * cfg.labelScale;
  const iy = Math.round(midY - cap / 2);
  const bar = Math.max(1, Math.round(cfg.labelScale * 0.9));
  drawCenterIcon(ctx, center.icon, gx, iy, iconW, cap, P.accentBright, bar);
  drawText(ctx, center.label, gx + iconW + gap, iy, {
    scale: cfg.labelScale,
    color: P.accentBright,
    align: 'left',
    baseline: 'top',
    tracking: 1,
  });

  ctx.restore();
}

/**
 * Draw the cockpit HUD anchored to the bottom of a WxH viewport.
 * @param {object} cfg  one device profile from DEFAULT_CFG (or a tuned clone)
 * @param {object} state  { active: <label>, context: 'orbit_planet'|'orbit_star'|'other' }
 */
export function renderCockpitHud(ctx, W, H, cfg, state) {
  const P = PALETTE;
  const glow = cfg.glow != null ? cfg.glow : 1;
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

  fillPanel(ctx, top, W, H, P);
  drawEdge(ctx, top, cfg, P, glow);
  drawAccents(ctx, top, W, P, cfg);
  drawWing(ctx, cfg, P, state, cfg.padX, lWingEnd, wingTopY, bot, LAYOUT.left, glow);
  drawWing(ctx, cfg, P, state, rWingStart, W - cfg.padX, wingTopY, bot, LAYOUT.right, glow);

  const ctxKey = state.context && CENTER_BY_CONTEXT[state.context] ? state.context : 'other';
  drawCenter(ctx, cfg, P, cStart, cEnd, centerTopY, bot, CENTER_BY_CONTEXT[ctxKey], glow);
}
