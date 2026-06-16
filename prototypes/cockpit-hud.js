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
    barH: 38,
    centerRise: 7,
    centerWidthFrac: 0.2,
    rampFrac: 0.04,
    accentW: 1.5,
    labelScale: 2,
    padX: 0,
    menuScale: 1,
    glow: 1.6,
    popupH: 30,
    popupWidthFrac: 0.42,
    visorTop: 16,
  },
  mobile: {
    barH: 28,
    centerRise: 4,
    centerWidthFrac: 0.24,
    rampFrac: 0.04,
    accentW: 1.5,
    labelScale: 1,
    padX: 0,
    menuScale: 1,
    glow: 1.6,
    popupH: 24,
    popupWidthFrac: 0.66,
    visorTop: 10,
  },
};

export const LAYOUT = { left: ['MAP', 'CARGO'], center: 'MENU', right: ['SHIP', 'LOG'] };

// Center button = context action. Falls back to MENU ("stubbed for other").
export const CENTER_BY_CONTEXT = {
  orbit_planet: { label: 'DESCEND', icon: 'land' },
  orbit_star: { label: 'WARP', icon: 'warp' },
  view_system: { label: 'DESCEND', icon: 'land' },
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

// Rounded TOP, flush square bottom — for a tab that seats on the bar's base.
function roundTopRect(ctx, x, y, w, h, r) {
  r = Math.min(r, w / 2, h);
  ctx.beginPath();
  ctx.moveTo(x, y + h);
  ctx.lineTo(x, y + r);
  ctx.arcTo(x, y, x + r, y, r);
  ctx.lineTo(x + w - r, y);
  ctx.arcTo(x + w, y, x + w, y + r, r);
  ctx.lineTo(x + w, y + h);
  ctx.closePath();
}

function topPath(ctx, pts, maxR) {
  ctx.beginPath();
  ctx.moveTo(pts[0][0], pts[0][1]);
  if (!maxR || pts.length < 3) {
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
    return;
  }
  // round each interior corner; radius clamped to half the shorter adjacent segment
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

// Warm material panel.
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

// Luminous lit top edge: bloom halo + crisp line + dim structural line + sheen.
function drawEdge(ctx, top, cfg, P, glow, maxR) {
  const bh = cfg.barH;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  strokePoly(ctx, shiftY(top, Math.max(2, Math.round(bh * 0.08))), P.edgeDim, 1, maxR);
  if (glow > 0) {
    ctx.save();
    ctx.strokeStyle = P.accent;
    ctx.globalAlpha = 0.1 * glow;
    strokePoly(ctx, top, P.accent, Math.max(4, bh * 0.18), maxR);
    ctx.globalAlpha = 0.2 * glow;
    strokePoly(ctx, top, P.accent, Math.max(2, bh * 0.08), maxR);
    ctx.restore();
  }
  strokePoly(ctx, top, P.edge, Math.max(0.5, cfg.accentW), maxR);
  strokePoly(ctx, shiftY(top, Math.max(1.5, bh * 0.05)), P.sheen, 1, maxR);
}

// Wing bays: underline tabs with a lit active state.
function drawWing(ctx, cfg, P, state, x0, x1, wingTop, bot, labels, glow, gp) {
  const n = labels.length;
  const w = (x1 - x0) / n;
  const labTop = wingTop + Math.max(5, Math.round(cfg.barH * 0.16));
  const midY = (labTop + bot) / 2;
  const cap = GLYPH_H * cfg.labelScale;
  gp = gp || 1;
  for (let i = 0; i < n; i++) {
    const bx0 = x0 + w * i;
    const cx = x0 + w * (i + 0.5);
    const active = state.active === labels[i];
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
      const ur = Math.max(2, Math.round(cfg.barH * 0.09)); // rounded-corner radius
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

// Hero center medallion — layered halo + core glow, a dimensional gradient bay,
// a refined inner frame + top sheen, corner brackets with bolt dots, and the
// icon/label. menuScale scales the whole unit; gp breathes the glow subtly.
function drawCenter(ctx, cfg, P, x0, x1, centerTop, bot, center, glow, gp) {
  const ms = cfg.menuScale != null ? cfg.menuScale : 1;
  const cxm = (x0 + x1) / 2;
  const padTop = Math.max(4, Math.round(cfg.barH * 0.1));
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
  const rad = Math.max(6, Math.round(bhh * 0.32));

  // Outer halo (pulsing).
  if (glow > 0) {
    const hg = ctx.createRadialGradient(cxm, midY, 1, cxm, midY, bw * 0.85);
    hg.addColorStop(0, 'rgba(247,179,77,' + (0.22 * glow * gp).toFixed(3) + ')');
    hg.addColorStop(0.6, 'rgba(247,179,77,' + (0.08 * glow * gp).toFixed(3) + ')');
    hg.addColorStop(1, 'rgba(247,179,77,0)');
    ctx.fillStyle = hg;
    ctx.fillRect(bx - bw * 0.5, by - padTop * 1.4, bw * 2, bhh + padTop * 2.4);
  }

  // ===== Detailed console key — machined recess, backlit face, chamfers,
  // brushed grain, specular sheen, scanlines, status pips, engraved label. =====
  const keyR = rad;

  // (1) Machined recess the key seats into: a dark groove with a lit top lip.
  ctx.save();
  roundTopRect(ctx, bx - 2, by - 2, bw + 4, bhh + 2, keyR + 2);
  ctx.fillStyle = '#150c03';
  ctx.fill();
  ctx.clip();
  const lip = ctx.createLinearGradient(0, by - 2, 0, by + 4);
  lip.addColorStop(0, 'rgba(255,226,172,0.75)');
  lip.addColorStop(1, 'rgba(255,226,172,0)');
  ctx.fillStyle = lip;
  ctx.fillRect(bx - 2, by - 2, bw + 4, 6);
  ctx.restore();

  // (2) Key face — backlit, hotspot above centre.
  ctx.save();
  roundTopRect(ctx, bx, by, bw, bhh, keyR);
  ctx.clip();
  const hotY = by + bhh * 0.4;
  const baseG = ctx.createRadialGradient(cxm, hotY, 2, cxm, hotY, bw * 0.72);
  baseG.addColorStop(0, '#ffe9b6');
  baseG.addColorStop(0.45, P.accentBright);
  baseG.addColorStop(0.75, P.accent);
  baseG.addColorStop(1, '#a4651f');
  ctx.fillStyle = baseG;
  ctx.fillRect(bx, by, bw, bhh);

  // (3) Brushed vertical grain (subtle material texture).
  ctx.globalAlpha = 0.05;
  for (let gxs = Math.round(bx) + 1; gxs < bx + bw; gxs += 2) {
    ctx.fillStyle = gxs % 4 < 2 ? '#fff1d4' : '#6e451a';
    ctx.fillRect(gxs, by, 1, bhh);
  }
  ctx.globalAlpha = 1;

  // (4) Top chamfer highlight.
  const topHi = ctx.createLinearGradient(0, by, 0, by + bhh * 0.3);
  topHi.addColorStop(0, 'rgba(255,247,228,0.85)');
  topHi.addColorStop(1, 'rgba(255,247,228,0)');
  ctx.fillStyle = topHi;
  ctx.fillRect(bx, by, bw, bhh * 0.3);

  // (5) Bottom chamfer shadow (seats the key).
  const botSh = ctx.createLinearGradient(0, by + bhh, 0, by + bhh * 0.55);
  botSh.addColorStop(0, 'rgba(34,20,4,0.65)');
  botSh.addColorStop(1, 'rgba(34,20,4,0)');
  ctx.fillStyle = botSh;
  ctx.fillRect(bx, by + bhh * 0.55, bw, bhh * 0.45);

  // (6) Side chamfers — lit left, shadowed right.
  const lSh = ctx.createLinearGradient(bx, 0, bx + bw * 0.15, 0);
  lSh.addColorStop(0, 'rgba(255,240,210,0.4)');
  lSh.addColorStop(1, 'rgba(255,240,210,0)');
  ctx.fillStyle = lSh;
  ctx.fillRect(bx, by, bw * 0.15, bhh);
  const rSh = ctx.createLinearGradient(bx + bw, 0, bx + bw * 0.85, 0);
  rSh.addColorStop(0, 'rgba(40,24,5,0.42)');
  rSh.addColorStop(1, 'rgba(40,24,5,0)');
  ctx.fillStyle = rSh;
  ctx.fillRect(bx + bw * 0.85, by, bw * 0.15, bhh);

  // (7) Specular sheen — a glossy diagonal streak across the upper face.
  ctx.globalAlpha = 0.22;
  ctx.fillStyle = '#fffaf0';
  ctx.beginPath();
  ctx.moveTo(bx, by + bhh * 0.1);
  ctx.lineTo(bx + bw * 0.55, by);
  ctx.lineTo(bx + bw * 0.4, by + bhh * 0.52);
  ctx.lineTo(bx, by + bhh * 0.44);
  ctx.closePath();
  ctx.fill();
  ctx.globalAlpha = 1;

  // (8) Holographic scanlines (very subtle).
  ctx.globalAlpha = 0.045;
  ctx.fillStyle = '#1c1004';
  for (let sy = Math.round(by) + 1; sy < by + bhh; sy += 2) ctx.fillRect(bx, sy, bw, 1);
  ctx.globalAlpha = 1;
  ctx.restore(); // end key-face clip

  // (9) Status pips — tiny indicator LEDs flanking the label.
  const pipR = Math.max(1, Math.round(cfg.labelScale * 0.55));
  const pipY = by + bhh - Math.max(3, Math.round(bhh * 0.17));
  [bx + bw * 0.15, bx + bw * 0.85].forEach((px) => {
    const pg = ctx.createRadialGradient(px, pipY, 0, px, pipY, pipR * 3.2);
    pg.addColorStop(0, 'rgba(255,243,210,' + (0.85 * gp).toFixed(2) + ')');
    pg.addColorStop(1, 'rgba(255,243,210,0)');
    ctx.fillStyle = pg;
    ctx.beginPath();
    ctx.arc(px, pipY, pipR * 3.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fff4da';
    ctx.beginPath();
    ctx.arc(px, pipY, pipR, 0, Math.PI * 2);
    ctx.fill();
  });

  // (10) Engraved label + icon — dark, with a lit lower edge (cut-in look).
  const ink = '#241606';
  const emboss = 'rgba(255,238,200,0.5)';
  const iconW = 5 * cfg.labelScale;
  const gap = 4 * cfg.labelScale;
  const m = measureText(center.label, { scale: cfg.labelScale, tracking: 1 });
  const groupW = iconW + gap + m.w;
  const gx = Math.round(cxm - groupW / 2);
  const cap = GLYPH_H * cfg.labelScale;
  const iy = Math.round(midY - cap / 2) - 1;
  const bar = Math.max(1, Math.round(cfg.labelScale * 0.9));
  drawCenterIcon(ctx, center.icon, gx, iy + 1, iconW, cap, emboss, bar);
  drawText(ctx, center.label, gx + iconW + gap, iy + 1, {
    scale: cfg.labelScale,
    color: emboss,
    align: 'left',
    baseline: 'top',
    tracking: 1,
  });
  drawCenterIcon(ctx, center.icon, gx, iy, iconW, cap, ink, bar);
  drawText(ctx, center.label, gx + iconW + gap, iy, {
    scale: cfg.labelScale,
    color: ink,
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
  const t = (state && state.t) || 0;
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

  // Dividers separating the inner bays (CARGO / SHIP) from the center button.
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

function clamp01(v) {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function smooth(t) {
  return t * t * (3 - 2 * t);
}

/**
 * Slim destination readout that slides up from the bar's top edge and back.
 * Clipped to the bar's top silhouette so it grows out of the console contour.
 * Scale-agnostic: the caller supplies the destination name + distance string
 * (system: planet + AU, galaxy: system + ly, universe: galaxy + Mly, ...).
 * @param {object} popup  { progress: 0..1, name, distance }
 */
export function renderDestinationPopup(ctx, W, H, cfg, popup) {
  const prog = clamp01(popup && popup.progress != null ? popup.progress : 0);
  if (prog <= 0.001) return;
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

  const panelH = cfg.popupH || 24;
  const w = Math.round(W * (cfg.popupWidthFrac || 0.5));
  const x0 = Math.round((W - w) / 2);
  const eased = smooth(prog);
  const panelTop = wingTopY - panelH * eased;
  const bottomY = wingTopY + 2;
  const rad = Math.min(8, panelH * 0.45);

  ctx.save();

  // Clip to ABOVE the bar's top silhouette so the popup hugs the edge exactly.
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(W, 0);
  ctx.lineTo(W, wingTopY);
  for (let i = top.length - 1; i >= 0; i--) ctx.lineTo(top[i][0], top[i][1]);
  ctx.closePath();
  ctx.clip();

  // Material panel (rounded top; bottom runs past the silhouette, clip trims it).
  ctx.beginPath();
  ctx.moveTo(x0, bottomY);
  ctx.lineTo(x0, panelTop + rad);
  ctx.arcTo(x0, panelTop, x0 + rad, panelTop, rad);
  ctx.lineTo(x0 + w - rad, panelTop);
  ctx.arcTo(x0 + w, panelTop, x0 + w, panelTop + rad, rad);
  ctx.lineTo(x0 + w, bottomY);
  ctx.closePath();
  const g = ctx.createLinearGradient(0, panelTop, 0, wingTopY);
  g.addColorStop(0, P.panelTop);
  g.addColorStop(1, P.panelBot);
  ctx.fillStyle = g;
  ctx.fill();

  // Lit top edge (bloom + crisp) along the rounded top.
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  const edgePath = () => {
    ctx.beginPath();
    ctx.moveTo(x0, panelTop + rad);
    ctx.arcTo(x0, panelTop, x0 + rad, panelTop, rad);
    ctx.lineTo(x0 + w - rad, panelTop);
    ctx.arcTo(x0 + w, panelTop, x0 + w, panelTop + rad, rad);
  };
  if (glow > 0) {
    ctx.strokeStyle = P.accent;
    ctx.globalAlpha = 0.12 * glow * eased;
    ctx.lineWidth = Math.max(4, panelH * 0.22);
    edgePath();
    ctx.stroke();
    ctx.globalAlpha = 0.22 * glow * eased;
    ctx.lineWidth = Math.max(2, panelH * 0.1);
    edgePath();
    ctx.stroke();
    ctx.globalAlpha = 1;
  }
  ctx.strokeStyle = P.edge;
  ctx.lineWidth = Math.max(0.75, cfg.accentW);
  edgePath();
  ctx.stroke();

  // Content: waypoint diamond + destination name + remaining distance.
  const name = (popup && popup.name) || '';
  const dist = (popup && popup.distance) || '';
  const ts = cfg.labelScale || 1;
  const cap = GLYPH_H * ts;
  const gapIcon = 5 * ts;
  const gapMid = 9 * ts;
  const icoW = cap;
  const nameW = measureText(name, { scale: ts, tracking: 1 }).w;
  const distW = dist ? measureText(dist, { scale: ts, tracking: 1 }).w : 0;
  const groupW = icoW + gapIcon + nameW + (dist ? gapMid + distW : 0);
  const gx = Math.round(W / 2 - groupW / 2);
  const cy = panelTop + panelH / 2;
  const iy = Math.round(cy - cap / 2);

  ctx.globalAlpha = eased;
  // waypoint diamond marker
  ctx.strokeStyle = P.accentBright;
  ctx.lineWidth = Math.max(1, ts);
  const dcx = gx + icoW / 2;
  const dr = cap * 0.38;
  ctx.beginPath();
  ctx.moveTo(dcx, cy - dr);
  ctx.lineTo(dcx + dr, cy);
  ctx.lineTo(dcx, cy + dr);
  ctx.lineTo(dcx - dr, cy);
  ctx.closePath();
  ctx.stroke();
  // destination name (bright) + remaining distance (amber)
  drawText(ctx, name, gx + icoW + gapIcon, iy, {
    scale: ts,
    color: P.labelActive,
    align: 'left',
    baseline: 'top',
    tracking: 1,
  });
  if (dist) {
    drawText(ctx, dist, gx + icoW + gapIcon + nameW + gapMid, iy, {
      scale: ts,
      color: P.accent,
      align: 'left',
      baseline: 'top',
      tracking: 1,
    });
  }
  ctx.globalAlpha = 1;
  ctx.restore();
}

function cornerTick(ctx, x, y, len, sx, sy) {
  const r = Math.min(len * 0.7, 8);
  ctx.beginPath();
  ctx.moveTo(x, y + sy * len);
  ctx.lineTo(x, y + sy * r);
  ctx.arcTo(x, y, x + sx * r, y, r);
  ctx.lineTo(x + sx * len, y);
  ctx.stroke();
}

/**
 * Top "visor" HUD — current occupied location for the active scale (NMS-style).
 * A top frame (corner brackets + rim) with a compact single-line readout laid
 * out beneath it: marker · TYPE · NAME · | · FACTION. Faction is system-only
 * (stub); galaxy shows the occupied galaxy; universe the occupied sector (stub).
 * Caller supplies { type, name, sub } where sub is the faction/null.
 */
export function renderVisorHud(ctx, W, H, cfg, loc) {
  if (!loc || !loc.name) return;
  const P = PALETTE;
  const ts = cfg.labelScale || 1;
  const cap = GLYPH_H * ts;
  const pad = Math.max(8, Math.round(cfg.visorTop || 14));
  const aw = Math.max(1, cfg.accentW);
  const trk = 2;
  const fl = Math.max(18, Math.round(cap * 2.0));
  const iy = pad + Math.round(cap * 0.55);
  const ry = iy + cap / 2;
  const glow = cfg.glow != null ? cfg.glow : 1;

  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  // Top frame: faint rim + rounded corner brackets, with a soft amber bloom
  // behind the brackets.
  const brackets = (lw, color, alpha) => {
    ctx.strokeStyle = color;
    ctx.globalAlpha = alpha;
    ctx.lineWidth = lw;
    cornerTick(ctx, pad, pad, fl, 1, 1);
    cornerTick(ctx, W - pad, pad, fl, -1, 1);
  };
  if (glow > 0) {
    brackets(7, P.accent, 0.12 * glow);
    brackets(3, P.accent, 0.22 * glow);
  }
  ctx.strokeStyle = P.edgeDim;
  ctx.globalAlpha = 0.6;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(pad + fl, pad);
  ctx.lineTo(W - pad - fl, pad);
  ctx.stroke();
  ctx.globalAlpha = 1;
  brackets(aw, P.accent, 1);
  ctx.globalAlpha = 1;

  // Compact single-line readout, centered under the rim.
  const nameStr = loc.name;
  const facStr = loc.sub || '';
  const wName = measureText(nameStr, { scale: ts, tracking: trk }).w;
  const wFac = facStr ? measureText(facStr, { scale: ts, tracking: trk }).w : 0;
  const isz = Math.round(cap * 1.6);
  const gIcon = Math.round(cap * 0.75);
  const gDiv = facStr ? Math.round(cap * 1.1) : 0;
  const total = isz + gIcon + wName + (facStr ? gDiv + wFac : 0);
  let x = Math.round(W / 2 - total / 2);

  // scale icon (solar system / galaxy / sector)
  drawScaleIcon(ctx, loc.icon || 'system', x + isz / 2, ry, isz, P, aw);
  x += isz + gIcon;

  // NAME (bright)
  drawText(ctx, nameStr, x, iy, {
    scale: ts,
    color: P.labelActive,
    align: 'left',
    baseline: 'top',
    tracking: trk,
  });
  x += wName;

  // divider + FACTION (amber)
  if (facStr) {
    const dvx = x + Math.round(gDiv / 2);
    ctx.strokeStyle = P.divider;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(dvx + 0.5, ry - cap * 0.45);
    ctx.lineTo(dvx + 0.5, ry + cap * 0.45);
    ctx.stroke();
    x += gDiv;
    drawText(ctx, facStr, x, iy, {
      scale: ts,
      color: P.accent,
      align: 'left',
      baseline: 'top',
      tracking: trk,
    });
    x += wFac;
  }
}

/**
 * Three detailed amber scale icons, drawn centered at (cx, cy) within a box of
 * size s: a solar system (tilted orbits + sun + planets), a spiral galaxy
 * (core + two arms + faint halo), and a sector (hex cell + inner hex + nodes).
 */
function drawScaleIcon(ctx, kind, cx, cy, s, P, aw) {
  ctx.save();
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.strokeStyle = P.accent;
  ctx.fillStyle = P.accentBright;
  ctx.lineWidth = Math.max(1, aw * 0.85);
  const r = s / 2;
  const dot = (px, py, rad) => {
    ctx.beginPath();
    ctx.arc(px, py, Math.max(1, rad), 0, Math.PI * 2);
    ctx.fill();
  };

  if (kind === 'galaxy') {
    const turns = 1.7;
    const steps = 26;
    const flat = 0.62;
    const rot = -0.4;
    for (let a = 0; a < 2; a++) {
      const phase = rot + a * Math.PI;
      ctx.beginPath();
      for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        const th = t * turns * Math.PI * 2;
        const rr = r * 0.12 + t * r * 0.88;
        const px = cx + rr * Math.cos(th + phase);
        const py = cy + rr * Math.sin(th + phase) * flat;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.stroke();
    }
    dot(cx, cy, r * 0.16);
    dot(cx + r * 0.58, cy + r * 0.26, r * 0.07);
    dot(cx - r * 0.52, cy - r * 0.3, r * 0.06);
  } else if (kind === 'sector') {
    const hex = (rad) => {
      ctx.beginPath();
      for (let i = 0; i < 6; i++) {
        const a = (Math.PI / 3) * i - Math.PI / 6;
        const px = cx + rad * Math.cos(a);
        const py = cy + rad * Math.sin(a);
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.stroke();
    };
    hex(r * 0.92);
    ctx.globalAlpha = 0.5;
    hex(r * 0.44);
    ctx.globalAlpha = 1;
    dot(cx, cy, r * 0.13);
    for (let i = 0; i < 6; i += 2) {
      const a = (Math.PI / 3) * i - Math.PI / 6;
      dot(cx + r * 0.92 * Math.cos(a), cy + r * 0.92 * Math.sin(a), r * 0.1);
    }
  } else {
    const tilt = -0.4;
    const flat = 0.5;
    const pt = (rx, ry, ang) => {
      const ex = rx * Math.cos(ang);
      const ey = ry * Math.sin(ang);
      return [
        cx + ex * Math.cos(tilt) - ey * Math.sin(tilt),
        cy + ex * Math.sin(tilt) + ey * Math.cos(tilt),
      ];
    };
    ctx.beginPath();
    ctx.ellipse(cx, cy, r * 0.9, r * 0.9 * flat, tilt, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(cx, cy, r * 0.52, r * 0.52 * flat, tilt, 0, Math.PI * 2);
    ctx.stroke();
    dot(cx, cy, r * 0.17);
    const p1 = pt(r * 0.52, r * 0.52 * flat, 0.6);
    const p2 = pt(r * 0.9, r * 0.9 * flat, Math.PI + 0.8);
    dot(p1[0], p1[1], r * 0.1);
    dot(p2[0], p2[1], r * 0.12);
  }
  ctx.restore();
}
