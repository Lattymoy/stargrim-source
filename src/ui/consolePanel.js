/**
 * Console panel — the shared luminous amber shell used by the ship, cargo and
 * log panels (and any future full-screen menu opening from the cockpit HUD).
 *
 * It draws the chrome only: a panel that grows up from the bar's top edge with a
 * warm material fill, a header (title + right label + lit divider), a lit top
 * edge + corner brackets + side rails, and the clip/translate/fade so content
 * rises and fades in with the panel. The CONTENT is the caller's job, drawn in
 * the content space between beginConsolePanel() and endConsolePanel():
 *
 *   const L = consoleLayout(W, H, cfg, progress);
 *   beginConsolePanel(ctx, L, { title: 'CARGO', rightLabel: '12 / 48' });
 *   //  ... draw content using L.cvX0 / L.cvW / L.cvY0 / L.cvY1 / L.cvH ...
 *   endConsolePanel(ctx, L);
 *
 * The content viewport (cvX0/cvW/cvY0/cvY1/cvH) is progress-independent (the
 * grow is applied by a translate), so hit-tests can read it via
 * consoleLayout(W, H, cfg, 1).
 */

import { PALETTE } from './cockpitHud.js';
import { drawText, GLYPH_H } from './pixelText.js';

export function clamp01(v) {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}
export function smooth(t) {
  return t * t * (3 - 2 * t);
}
export function amber(a) {
  return 'rgba(247,179,77,' + a.toFixed(3) + ')';
}
export function amberB(a) {
  return 'rgba(255,213,132,' + a.toFixed(3) + ')';
}

export function roundTopRect(ctx, x, y, w, h, r) {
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

// L-shaped corner bracket (one corner). sx/sy are the inward directions.
export function bracket(ctx, x, y, len, sx, sy, color, lw) {
  ctx.strokeStyle = color;
  ctx.lineWidth = lw;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(x, y + sy * len);
  ctx.lineTo(x, y);
  ctx.lineTo(x + sx * len, y);
  ctx.stroke();
}

/**
 * Compute the console shell geometry for a grow progress (0..1). Content fields
 * (cvX0/cvW/cvY0/cvY1/cvH) are progress-independent; only panelTop/eased move.
 */
export function consoleLayout(W, H, cfg, progress, opts = {}) {
  const eased = smooth(clamp01(progress != null ? progress : 1));
  const ls = cfg.labelScale || 1;
  const glow = cfg.glow != null ? cfg.glow : 1;
  const aw = Math.max(1, cfg.accentW || 1.5);
  const barEdge = Math.round(H - cfg.barH);
  const x0 = Math.round(W * 0.03);
  const w = W - x0 * 2;
  const rad = 9;
  const panelTopFull = Math.round(H * 0.06);
  const fromTop = !!opts.fromTop;
  // open direction. default: rises from the bottom bar (top edge climbs to panelTopFull, bottom
  // pinned at barEdge). fromTop: unfurls downward from the top (top edge pinned at panelTopFull,
  // bottom edge clipBot descends to barEdge) -- matches the surface's top-down settings menu.
  const panelTop = fromTop ? panelTopFull : Math.round(barEdge - (barEdge - panelTopFull) * eased);
  const clipBot = fromTop ? Math.round(panelTopFull + (barEdge - panelTopFull) * eased) : barEdge;
  const contentShift = fromTop ? 0 : panelTop - panelTopFull;
  const titleScale = ls + 1;
  const cap = GLYPH_H * titleScale;
  const topPad = Math.max(10, Math.round(cap * 0.7));
  const divGap = Math.max(8, Math.round(cap * 0.5));
  const headerH = topPad + cap + divGap;
  const padX = Math.round(w * 0.05);
  const cvX0 = x0 + padX;
  const cvW = w - padX * 2;
  const cvY0 = panelTopFull + headerH + Math.max(10, Math.round(H * 0.012));
  const cvY1 = barEdge - Math.max(10, Math.round(H * 0.012));
  const cvH = cvY1 - cvY0;
  return {
    eased,
    ls,
    glow,
    aw,
    barEdge,
    clipBot,
    contentShift,
    fromTop,
    x0,
    w,
    rad,
    panelTopFull,
    panelTop,
    titleScale,
    cap,
    topPad,
    divGap,
    headerH,
    cvX0,
    cvW,
    cvY0,
    cvY1,
    cvH,
  };
}

/**
 * Open the console: panel fill, then clip + translate + fade, then the header.
 * Afterwards the caller draws content in the (clipped, translated, faded) space
 * using L.cvX0 / L.cvW / L.cvY0 / L.cvY1. Pairs with endConsolePanel().
 */
export function beginConsolePanel(ctx, L, opts = {}) {
  const P = PALETTE;
  const {
    x0,
    w,
    rad,
    panelTop,
    clipBot,
    contentShift,
    panelTopFull,
    eased,
    glow,
    cap,
    titleScale,
    ls,
    topPad,
    divGap,
  } = L;

  ctx.save();
  // warm material fill
  roundTopRect(ctx, x0, panelTop, w, clipBot - panelTop + 2, rad);
  const pgrad = ctx.createLinearGradient(0, panelTop, 0, clipBot);
  pgrad.addColorStop(0, P.panelTop);
  pgrad.addColorStop(1, P.panelBot);
  ctx.fillStyle = pgrad;
  ctx.fill();

  // clip to the panel, shift content (rise) or pin it (fromTop), fade in
  ctx.save();
  roundTopRect(ctx, x0, panelTop, w, clipBot - panelTop + 2, rad);
  ctx.clip();
  ctx.translate(0, contentShift);
  ctx.globalAlpha = eased;

  // header: title + right label + lit divider
  const hx = x0 + Math.round(w * 0.045);
  const hxR = x0 + w - Math.round(w * 0.045);
  const hy = panelTopFull + topPad;
  drawText(ctx, opts.title || '', hx, hy, {
    scale: titleScale,
    color: P.labelActive,
    align: 'left',
    baseline: 'top',
    tracking: 2,
  });
  if (opts.rightLabel) {
    drawText(ctx, opts.rightLabel, hxR, hy + Math.round(cap * 0.18), {
      scale: ls,
      color: P.accent,
      align: 'right',
      baseline: 'top',
      tracking: 2,
    });
  }
  const divY = hy + cap + divGap;
  if (glow > 0) {
    ctx.strokeStyle = P.accent;
    ctx.globalAlpha = eased * 0.32 * glow;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(hx, divY);
    ctx.lineTo(hxR, divY);
    ctx.stroke();
    ctx.globalAlpha = eased;
  }
  ctx.strokeStyle = P.edgeDim;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(hx, divY);
  ctx.lineTo(hxR, divY);
  ctx.stroke();
}

/**
 * Close the console: end the content clip/translate/fade, then draw the lit top
 * edge, side rails and corner brackets over the panel. Pairs with
 * beginConsolePanel(); the caller must balance its own content save/restore.
 */
export function endConsolePanel(ctx, L) {
  const P = PALETTE;
  const { x0, w, rad, panelTop, clipBot, eased, glow, aw, cap } = L;

  ctx.restore(); // end content clip + translate + alpha

  const edgePath = () => {
    ctx.beginPath();
    ctx.moveTo(x0, panelTop + rad);
    ctx.arcTo(x0, panelTop, x0 + rad, panelTop, rad);
    ctx.lineTo(x0 + w - rad, panelTop);
    ctx.arcTo(x0 + w, panelTop, x0 + w, panelTop + rad, rad);
  };
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  if (glow > 0) {
    ctx.strokeStyle = P.accent;
    ctx.globalAlpha = eased * 0.14 * glow;
    ctx.lineWidth = 7;
    edgePath();
    ctx.stroke();
    ctx.globalAlpha = eased * 0.24 * glow;
    ctx.lineWidth = 3;
    edgePath();
    ctx.stroke();
  }
  ctx.globalAlpha = eased;
  ctx.strokeStyle = P.edge;
  ctx.lineWidth = aw;
  edgePath();
  ctx.stroke();

  const rail = ctx.createLinearGradient(0, panelTop, 0, clipBot);
  rail.addColorStop(0, P.edgeDim);
  rail.addColorStop(1, 'rgba(170,116,52,0)');
  ctx.strokeStyle = rail;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(x0 + 0.5, panelTop + rad);
  ctx.lineTo(x0 + 0.5, clipBot);
  ctx.moveTo(x0 + w - 0.5, panelTop + rad);
  ctx.lineTo(x0 + w - 0.5, clipBot);
  ctx.stroke();

  const bl = Math.max(10, Math.round(cap * 0.7));
  bracket(ctx, x0 + rad - 2, panelTop + rad - 2, bl, 1, 1, P.accentBright, aw);
  bracket(ctx, x0 + w - rad + 2, panelTop + rad - 2, bl, -1, 1, P.accentBright, aw);
  ctx.globalAlpha = 1;

  ctx.restore(); // outer
}
