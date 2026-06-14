/**
 * Ship panel — the expandable menu that opens from the cockpit HUD's SHIP bay.
 *
 * It renders the MODULAR managed ship (prototypes/vessel.js — decoupled from the
 * flying mothership) as an amber schematic inside a luminous console panel that
 * grows up out of the bar's top edge. No engine / exhaust is drawn: just the
 * structured modules + a glowing hull outline. Everything in the cockpit HUD's
 * amber theme (shared PALETTE) so the panel reads as the same console expanding.
 *
 * Amber-monochrome: modules differ by intensity tier (systems brightest, support
 * mid, structural dim), never by hue. Pure renderer; tuned alongside the HUD.
 */

import { PALETTE } from './cockpit-hud.js';
import { MODULES, occupancy, hasCell } from './vessel.js';
import { drawText, measureText, GLYPH_H } from '../src/ui/pixelText.js';

// per-lane amber intensity (same hue, different presence)
const TIER = { systems: 1, support: 0.74, structural: 0.46 };

function clamp01(v) {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}
function smooth(t) {
  return t * t * (3 - 2 * t);
}
function amber(a) {
  return 'rgba(247,179,77,' + a.toFixed(3) + ')';
}
function amberB(a) {
  return 'rgba(255,213,132,' + a.toFixed(3) + ')';
}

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

// L-shaped corner bracket (one corner). sx/sy are the inward directions.
function bracket(ctx, x, y, len, sx, sy, color, lw) {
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

// One module as an amber schematic room. Lifts render as a rung shaft.
function drawModule(ctx, m, cx, cy, cs, glow, labelScale) {
  const def = MODULES[m.type];
  const tier = TIER[def.lane] != null ? TIER[def.lane] : 0.7;
  const x = cx(m.col),
    y = cy(m.row),
    w = cs * m.w,
    h = cs * m.h;

  if (m.type === 'lift') {
    // shaft: faint fill, side rails + rungs, all dim amber
    ctx.fillStyle = 'rgba(247,179,77,0.05)';
    ctx.fillRect(x, y, w, h);
    ctx.strokeStyle = amber(0.42);
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x + w * 0.3, y + 2);
    ctx.lineTo(x + w * 0.3, y + h - 2);
    ctx.moveTo(x + w * 0.7, y + 2);
    ctx.lineTo(x + w * 0.7, y + h - 2);
    for (let yy = y + cs * 0.4; yy < y + h - 2; yy += cs * 0.4) {
      ctx.moveTo(x + w * 0.3, yy);
      ctx.lineTo(x + w * 0.7, yy);
    }
    ctx.stroke();
    return;
  }

  // interior — a faint warm wash so rooms sit above the panel ground
  const ig = ctx.createLinearGradient(0, y, 0, y + h);
  ig.addColorStop(0, 'rgba(247,179,77,' + (0.07 * tier).toFixed(3) + ')');
  ig.addColorStop(1, 'rgba(247,179,77,0.02)');
  ctx.fillStyle = ig;
  ctx.fillRect(x, y, w, h);

  // internal cell grid (very faint)
  ctx.strokeStyle = amber(0.1 * tier);
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let c = 1; c < m.w; c++) {
    ctx.moveTo(x + c * cs, y + 3);
    ctx.lineTo(x + c * cs, y + h - 3);
  }
  for (let r = 1; r < m.h; r++) {
    ctx.moveTo(x + 3, y + r * cs);
    ctx.lineTo(x + w - 3, y + r * cs);
  }
  ctx.stroke();

  // room border
  ctx.strokeStyle = amber(0.34 + 0.28 * tier);
  ctx.lineWidth = 1;
  ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);

  // lit top accent (per-room glow line, scaled by tier)
  if (glow > 0) {
    ctx.strokeStyle = amber(0.28 * tier * glow);
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(x + 1, y + 1.5);
    ctx.lineTo(x + w - 1, y + 1.5);
    ctx.stroke();
  }
  ctx.strokeStyle = amberB(0.55 + 0.4 * tier);
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(x + 1, y + 1);
  ctx.lineTo(x + w - 1, y + 1);
  ctx.stroke();

  // label (pixel font) at the ship-wide uniform scale, if it fits the room
  if (m.w >= 2) {
    const lw = measureText(def.name, { scale: labelScale, tracking: 1 }).w;
    if (lw <= w - 6) {
      const lcap = GLYPH_H * labelScale;
      drawText(ctx, def.name, Math.round(x + w / 2), Math.round(y + h / 2 - lcap / 2), {
        scale: labelScale,
        color: tier >= 1 ? PALETTE.labelActive : PALETTE.label,
        align: 'center',
        baseline: 'top',
        tracking: 1,
      });
    }
  }
}

// Glowing amber hull outline traced around the emergent silhouette.
function drawHull(ctx, ship, occ, cx, cy, glow) {
  const trace = () => {
    ctx.beginPath();
    for (const m of ship)
      for (let c = m.col; c < m.col + m.w; c++)
        for (let r = m.row; r < m.row + m.h; r++) {
          if (!hasCell(occ, c, r - 1)) {
            ctx.moveTo(cx(c), cy(r));
            ctx.lineTo(cx(c + 1), cy(r));
          }
          if (!hasCell(occ, c, r + 1)) {
            ctx.moveTo(cx(c), cy(r + 1));
            ctx.lineTo(cx(c + 1), cy(r + 1));
          }
          if (!hasCell(occ, c - 1, r)) {
            ctx.moveTo(cx(c), cy(r));
            ctx.lineTo(cx(c), cy(r + 1));
          }
          if (!hasCell(occ, c + 1, r)) {
            ctx.moveTo(cx(c + 1), cy(r));
            ctx.lineTo(cx(c + 1), cy(r + 1));
          }
        }
  };
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  if (glow > 0) {
    ctx.strokeStyle = PALETTE.accent;
    ctx.globalAlpha = 0.16 * glow;
    ctx.lineWidth = 6;
    trace();
    ctx.stroke();
    ctx.globalAlpha = 0.28 * glow;
    ctx.lineWidth = 3;
    trace();
    ctx.stroke();
    ctx.globalAlpha = 1;
  }
  ctx.strokeStyle = PALETTE.edge;
  ctx.lineWidth = 2;
  trace();
  ctx.stroke();
}

/**
 * Render the ship panel growing up from the bar's top edge to fill the screen.
 * The schematic is drawn at a fixed readable cell size and can be PANNED (clamped)
 * so a larger assembly scrolls within the viewport. opts.view {x,y} is clamped
 * in place each frame.
 * @param {object} cfg    a cockpit-HUD device profile (uses barH, glow, accentW, labelScale)
 * @param {Array}  ship   modules [{type,col,row,w,h}] (prototypes/vessel.js model)
 * @param {object} opts   { progress: 0..1, title, view:{x,y} }
 */
export function renderShipPanel(ctx, W, H, cfg, ship, opts = {}) {
  const prog = clamp01(opts.progress != null ? opts.progress : 1);
  if (prog <= 0.001) return;
  const P = PALETTE;
  const glow = cfg.glow != null ? cfg.glow : 1;
  const eased = smooth(prog);
  const ls = cfg.labelScale || 1;
  const aw = Math.max(1, cfg.accentW || 1.5);
  const view = opts.view || (opts.view = { x: 0, y: 0 });

  // ship bounding box
  let minC = Infinity,
    minR = Infinity,
    maxC = -Infinity,
    maxR = -Infinity;
  for (const m of ship) {
    minC = Math.min(minC, m.col);
    minR = Math.min(minR, m.row);
    maxC = Math.max(maxC, m.col + m.w);
    maxR = Math.max(maxR, m.row + m.h);
  }
  const cols = Math.max(1, maxC - minC);
  const rows = Math.max(1, maxR - minR);

  // full-screen panel geometry
  const barEdge = Math.round(H - cfg.barH);
  const x0 = Math.round(W * 0.03);
  const w = W - x0 * 2;
  const rad = 9;
  const panelTopFull = Math.round(H * 0.06);
  const panelH = barEdge - panelTopFull;
  const panelTop = Math.round(barEdge - panelH * eased);

  // header metrics
  const titleScale = ls + 1;
  const cap = GLYPH_H * titleScale;
  const topPad = Math.max(10, Math.round(cap * 0.7));
  const divGap = Math.max(8, Math.round(cap * 0.5));
  const headerH = topPad + cap + divGap;

  // content viewport (full layout coords — translated with the rise below)
  const padX = Math.round(w * 0.05);
  const cvX0 = x0 + padX;
  const cvW = w - padX * 2;
  const cvY0 = panelTopFull + headerH + Math.max(10, Math.round(H * 0.012));
  const cvY1 = barEdge - Math.max(10, Math.round(H * 0.012));
  const cvH = cvY1 - cvY0;

  // fixed, readable cell size
  const cs = Math.max(28, Math.min(cvW / 9, 52));
  const shipPxW = cols * cs;
  const shipPxH = rows * cs;

  // clamp pan: centred base, pan within the overflow (+ a margin)
  const mg = cs * 0.5;
  const limX = shipPxW > cvW ? (shipPxW - cvW) / 2 + mg : 0;
  const limY = shipPxH > cvH ? (shipPxH - cvH) / 2 + mg : 0;
  view.x = Math.max(-limX, Math.min(limX, view.x || 0));
  view.y = Math.max(-limY, Math.min(limY, view.y || 0));

  const baseX = cvX0 + (cvW - shipPxW) / 2 + view.x;
  const baseY = cvY0 + (cvH - shipPxH) / 2 + view.y;
  const cx = (c) => baseX + (c - minC) * cs;
  const cy = (r) => baseY + (r - minR) * cs;

  // one label scale for the whole ship: the largest that fits every room
  let labelScale = 1;
  for (const sc of [2, 1]) {
    const fits = ship.every((m) => {
      if (m.w < 2 || m.type === 'lift' || MODULES[m.type].lane === 'structural') return true;
      return measureText(MODULES[m.type].name, { scale: sc, tracking: 1 }).w <= m.w * cs - 6;
    });
    if (fits) {
      labelScale = sc;
      break;
    }
  }

  ctx.save();

  // ── console panel: warm material fill ──
  roundTopRect(ctx, x0, panelTop, w, barEdge - panelTop + 2, rad);
  const pgrad = ctx.createLinearGradient(0, panelTop, 0, barEdge);
  pgrad.addColorStop(0, P.panelTop);
  pgrad.addColorStop(1, P.panelBot);
  ctx.fillStyle = pgrad;
  ctx.fill();

  // clip to the panel, shift with the rise, fade in
  ctx.save();
  roundTopRect(ctx, x0, panelTop, w, barEdge - panelTop + 2, rad);
  ctx.clip();
  ctx.translate(0, panelTop - panelTopFull);
  ctx.globalAlpha = eased;

  // ── header: title + module count + lit divider ──
  const hx = x0 + Math.round(w * 0.045);
  const hxR = x0 + w - Math.round(w * 0.045);
  const hy = panelTopFull + topPad;
  drawText(ctx, opts.title || 'SHIP', hx, hy, {
    scale: titleScale,
    color: P.labelActive,
    align: 'left',
    baseline: 'top',
    tracking: 2,
  });
  const count = ship.filter((m) => MODULES[m.type].lane !== 'structural').length + ' MODULES';
  drawText(ctx, count, hxR, hy + Math.round(cap * 0.18), {
    scale: ls,
    color: P.accent,
    align: 'right',
    baseline: 'top',
    tracking: 2,
  });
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

  // ── schematic, clipped to the content viewport, pannable ──
  ctx.save();
  ctx.beginPath();
  ctx.rect(x0 + 2, cvY0, w - 4, cvH);
  ctx.clip();

  // faint amber build grid behind the ship
  ctx.strokeStyle = amber(0.06);
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let c = 0; c <= cols; c++) {
    ctx.moveTo(cx(minC + c), cy(minR));
    ctx.lineTo(cx(minC + c), cy(maxR));
  }
  for (let r = 0; r <= rows; r++) {
    ctx.moveTo(cx(minC), cy(minR + r));
    ctx.lineTo(cx(maxC), cy(minR + r));
  }
  ctx.stroke();

  const occ = occupancy(ship);
  for (const m of ship) drawModule(ctx, m, cx, cy, cs, glow, labelScale);
  drawHull(ctx, ship, occ, cx, cy, glow);

  // edge fades hint that the ship pans beyond the viewport
  const fadeW = Math.round(cvW * 0.08);
  if (limX > 0.5) {
    const lf = ctx.createLinearGradient(x0 + 2, 0, x0 + 2 + fadeW, 0);
    lf.addColorStop(0, P.panelTop);
    lf.addColorStop(1, 'rgba(28,20,9,0)');
    ctx.fillStyle = lf;
    ctx.fillRect(x0 + 2, cvY0, fadeW, cvH);
    const rf = ctx.createLinearGradient(x0 + w - 2 - fadeW, 0, x0 + w - 2, 0);
    rf.addColorStop(0, 'rgba(28,20,9,0)');
    rf.addColorStop(1, P.panelTop);
    ctx.fillStyle = rf;
    ctx.fillRect(x0 + w - 2 - fadeW, cvY0, fadeW, cvH);
  }
  ctx.restore(); // content viewport clip

  ctx.restore(); // panel clip + translate + alpha

  // ── lit top edge + corner brackets (crisp, over the clip) ──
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
  // side rails fading down into the bar
  const rail = ctx.createLinearGradient(0, panelTop, 0, barEdge);
  rail.addColorStop(0, P.edgeDim);
  rail.addColorStop(1, 'rgba(170,116,52,0)');
  ctx.strokeStyle = rail;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(x0 + 0.5, panelTop + rad);
  ctx.lineTo(x0 + 0.5, barEdge);
  ctx.moveTo(x0 + w - 0.5, panelTop + rad);
  ctx.lineTo(x0 + w - 0.5, barEdge);
  ctx.stroke();
  // top corner brackets (bright)
  const bl = Math.max(10, Math.round(cap * 0.7));
  bracket(ctx, x0 + rad - 2, panelTop + rad - 2, bl, 1, 1, P.accentBright, aw);
  bracket(ctx, x0 + w - rad + 2, panelTop + rad - 2, bl, -1, 1, P.accentBright, aw);
  ctx.globalAlpha = 1;

  ctx.restore();
}
