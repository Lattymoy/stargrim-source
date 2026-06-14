/**
 * Cockpit HUD — the player's main bottom bar (present outside surfaces).
 *
 * Shape: Frame B — a raised-center console (center plateau holds the always-on
 * MENU anchor; wings hold the function bays). Buttons: underline-tab style.
 * Palette: amber avionics. Labels render in the live Techno pixel font
 * (src/ui/pixelText.js) so the HUD is consistent with the rest of the UI.
 *
 * Pure renderer: draws the bar anchored to the bottom of a WxH canvas viewport.
 * Geometry/style come from `cfg` (a per-device profile — see DEFAULT_CFG), so
 * desktop and mobile are independently tunable to parity. The caller draws the
 * scene behind it. No state beyond what's passed in.
 *
 * Tuned in prototypes/cockpit-hud.html. Promote to src/ui/ when wired to the
 * runtime scenes (map / flight / schematic).
 */

import { drawText, measureText, GLYPH_H } from '../src/ui/pixelText.js';

// Amber avionics — locked scheme. Warm console that reads as a cockpit and
// pops against the cool space view behind it.
export const PALETTE = {
  panel: '#17100a',
  panelEdge: 'rgba(205,150,82,0.55)', // bronze top hairline
  accent: '#f7b34d', // amber — active state, primary, lit top edge
  accentSoft: 'rgba(247,179,77,0.95)',
  accentGlow: 'rgba(247,179,77,0.16)', // primary-bay tint
  label: 'rgba(245,224,190,0.92)', // warm cream label
  labelActive: '#fff1d8',
  divider: 'rgba(190,140,80,0.24)',
};

// Per-device profiles. The tuner edits the active one; both are exported so the
// runtime can pick by viewport. Fractions are of the viewport width W.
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
  },
};

// Button layout (placeholder set — functions firm up later). Center is the
// always-on menu anchor; wings carry the rest.
export const LAYOUT = { left: ['MAP', 'CARGO'], center: 'MENU', right: ['SHIP', 'LOG'] };

// The center button is the context-sensitive primary action — driven by what
// the ship is currently orbiting. Falls back to MENU when neither applies
// (the "stubbed for other functions" state).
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

function topPath(ctx, top) {
  ctx.beginPath();
  ctx.moveTo(top[0][0], top[0][1]);
  for (let i = 1; i < top.length; i++) ctx.lineTo(top[i][0], top[i][1]);
}

// Underline-tab bays across [x0,x1]: thin dividers, label centered in the live
// font, active bay gets the amber underline.
function drawBays(ctx, cfg, P, state, x0, x1, top, bot, labels) {
  const n = labels.length;
  const w = (x1 - x0) / n;
  const midY = (top + bot) / 2;
  for (let i = 0; i < n; i++) {
    const cx = x0 + w * (i + 0.5);
    if (i > 0) {
      ctx.strokeStyle = P.divider;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(Math.round(x0 + w * i) + 0.5, top + 2);
      ctx.lineTo(Math.round(x0 + w * i) + 0.5, bot - 2);
      ctx.stroke();
    }
    const active = state.active === labels[i];
    const cap = GLYPH_H * cfg.labelScale;
    drawText(ctx, labels[i], Math.round(cx), Math.round(midY - cap / 2), {
      scale: cfg.labelScale,
      color: active ? P.labelActive : P.label,
      align: 'center',
      baseline: 'top',
      tracking: 1,
    });
    if (active) {
      ctx.strokeStyle = P.accent;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(cx - w * 0.3, bot - 2);
      ctx.lineTo(cx + w * 0.3, bot - 2);
      ctx.stroke();
    }
  }
}

// Context icon for the center button, drawn within an iconW x cap box.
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

// Center primary: the context-sensitive action — amber-tinted bay + an icon and
// label (LAND / WARP / MENU). menuScale scales the whole button (box + icon +
// label) as one unit about the bar's bottom edge — independent of the frame
// silhouette and the wing bays.
function drawCenter(ctx, cfg, P, state, x0, x1, top, bot, label, iconType) {
  const w = x1 - x0;
  const midY = (top + bot) / 2;
  const ms = cfg.menuScale != null ? cfg.menuScale : 1;
  const cxm = (x0 + x1) / 2;

  ctx.save();
  ctx.translate(cxm, bot);
  ctx.scale(ms, ms);
  ctx.translate(-cxm, -bot);

  const bx = x0 + 3;
  const by = top;
  const bw = w - 6;
  const bh = bot - top;
  rr(ctx, bx, by, bw, bh, 4);
  ctx.fillStyle = P.accentGlow;
  ctx.fill();
  rr(ctx, bx, by, bw, bh, 4);
  ctx.strokeStyle = P.accentSoft;
  ctx.lineWidth = 1;
  ctx.stroke();

  const iconW = 5 * cfg.labelScale;
  const gap = 4 * cfg.labelScale;
  const m = measureText(label, { scale: cfg.labelScale, tracking: 1 });
  const groupW = iconW + gap + m.w;
  const gx = Math.round((x0 + x1) / 2 - groupW / 2);
  const cap = GLYPH_H * cfg.labelScale;

  const iy = Math.round(midY - cap / 2);
  const bar = Math.max(1, Math.round(cfg.labelScale * 0.9));
  drawCenterIcon(ctx, iconType, gx, iy, iconW, cap, P.accent, bar);

  drawText(ctx, label, gx + iconW + gap, iy, {
    scale: cfg.labelScale,
    color: P.accent,
    align: 'left',
    baseline: 'top',
    tracking: 1,
  });

  ctx.restore();
}

/**
 * Draw the cockpit HUD anchored to the bottom of a WxH viewport.
 * @param {object} cfg  one device profile from DEFAULT_CFG (or a tuned clone)
 * @param {object} state  { active: <label string> }
 */
export function renderCockpitHud(ctx, W, H, cfg, state) {
  const P = PALETTE;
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

  topPath(ctx, top);
  ctx.lineTo(W, H);
  ctx.lineTo(0, H);
  ctx.closePath();
  ctx.fillStyle = P.panel;
  ctx.fill();

  ctx.lineJoin = 'round';
  topPath(ctx, top);
  ctx.strokeStyle = P.panelEdge;
  ctx.lineWidth = 1.2;
  ctx.stroke();
  if (cfg.accentW > 0) {
    topPath(ctx, top);
    ctx.strokeStyle = P.accentSoft;
    ctx.lineWidth = cfg.accentW;
    ctx.stroke();
  }

  const bot = H - 6;
  drawBays(ctx, cfg, P, state, cfg.padX, lWingEnd, wingTopY + 8, bot, LAYOUT.left);
  drawBays(ctx, cfg, P, state, rWingStart, W - cfg.padX, wingTopY + 8, bot, LAYOUT.right);
  const ctxKey = state.context && CENTER_BY_CONTEXT[state.context] ? state.context : 'other';
  const center = CENTER_BY_CONTEXT[ctxKey];
  drawCenter(ctx, cfg, P, state, cStart, cEnd, centerTopY + 8, bot, center.label, center.icon);
}
