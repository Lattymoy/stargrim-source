/**
 * Cargo panel — the grid inventory that opens from the cockpit HUD's CARGO bay.
 *
 * Same luminous amber console as the ship panel (shared PALETTE): a full-screen
 * panel that grows up out of the bar's top edge, a header (CARGO + capacity),
 * and a SPATIAL GRID inventory (src/inventory) that PANS VERTICALLY. Items hold
 * w×h footprints on the grid; empty cells read as open stowage space.
 *
 * Amber-monochrome: item cells differ by KIND intensity tier (weapons brightest,
 * gear mid, materials dim), never by hue. The console chrome mirrors
 * ship-panel.js so the two read identically — a future refactor could share it.
 */

import { PALETTE } from './cockpit-hud.js';
import { footprint } from '../src/inventory/grid.js';
import { drawText, measureText, GLYPH_H } from '../src/ui/pixelText.js';

// kind → amber intensity (same hue, different presence)
const KIND_TIER = {
  weapon: 1,
  melee: 1,
  suit: 0.82,
  backpack: 0.82,
  ammo: 0.6,
  consumable: 0.6,
  material: 0.46,
};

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

// One item placement as an amber inventory cell (footprint w×h): warm interior,
// border, lit top accent, the item NAME at the largest scale that fits, and a
// stack badge when count > 1.
function drawItemCell(ctx, p, cx, cy, cs, glow, maxLabel) {
  const it = p.item;
  const f = footprint(it, p.rot);
  const tier = KIND_TIER[it.kind] != null ? KIND_TIER[it.kind] : 0.7;
  const x = cx(p.x);
  const y = cy(p.y);
  const w = cs * f.w;
  const h = cs * f.h;

  // interior wash
  const ig = ctx.createLinearGradient(0, y, 0, y + h);
  ig.addColorStop(0, amber(0.11 * tier + 0.02));
  ig.addColorStop(1, amber(0.03));
  ctx.fillStyle = ig;
  ctx.fillRect(x + 1.5, y + 1.5, w - 3, h - 3);

  // border
  ctx.strokeStyle = amber(0.36 + 0.3 * tier);
  ctx.lineWidth = 1;
  ctx.strokeRect(x + 1.5, y + 1.5, w - 3, h - 3);

  // lit top accent (glow + crisp)
  if (glow > 0) {
    ctx.strokeStyle = amber(0.3 * tier * glow);
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(x + 2.5, y + 3);
    ctx.lineTo(x + w - 2.5, y + 3);
    ctx.stroke();
  }
  ctx.strokeStyle = amberB(0.5 + 0.4 * tier);
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(x + 2.5, y + 2.5);
  ctx.lineTo(x + w - 2.5, y + 2.5);
  ctx.stroke();

  // name — largest scale (<= maxLabel) that fits the footprint
  const name = it.name.toUpperCase();
  let sc = 0;
  for (let s = maxLabel; s >= 1; s--) {
    if (measureText(name, { scale: s, tracking: 1 }).w <= w - 8 && GLYPH_H * s <= h - 8) {
      sc = s;
      break;
    }
  }
  if (sc > 0) {
    const lcap = GLYPH_H * sc;
    drawText(ctx, name, Math.round(x + w / 2), Math.round(y + h / 2 - lcap / 2), {
      scale: sc,
      color: tier >= 1 ? PALETTE.labelActive : PALETTE.label,
      align: 'center',
      baseline: 'top',
      tracking: 1,
    });
  }

  // stack badge — bottom-right if there's a name, else centered
  if (p.count > 1) {
    const cstr = '' + p.count;
    if (sc > 0) {
      drawText(ctx, cstr, Math.round(x + w - 4), Math.round(y + h - 4 - GLYPH_H), {
        scale: 1,
        color: PALETTE.accentBright,
        align: 'right',
        baseline: 'top',
        tracking: 1,
      });
    } else {
      const cw = measureText(cstr, { scale: 1, tracking: 1 }).w;
      drawText(ctx, cstr, Math.round(x + w / 2 - cw / 2), Math.round(y + h / 2 - GLYPH_H / 2), {
        scale: 1,
        color: PALETTE.accentBright,
        align: 'left',
        baseline: 'top',
        tracking: 1,
      });
    }
  }
}

/**
 * Render the cargo panel growing up from the bar's top edge to fill the screen.
 * The spatial inventory grid fills the viewport width and PANS VERTICALLY
 * (opts.view.y, clamped in place). Items occupy w×h footprints.
 * @param {object} cfg   a cockpit-HUD device profile (barH, glow, accentW, labelScale)
 * @param {object} grid  a src/inventory grid { w, h, placements: Map }
 * @param {object} opts  { progress: 0..1, title, view:{y} }
 */
export function renderCargoPanel(ctx, W, H, cfg, grid, opts = {}) {
  const prog = clamp01(opts.progress != null ? opts.progress : 1);
  if (prog <= 0.001) return;
  const P = PALETTE;
  const glow = cfg.glow != null ? cfg.glow : 1;
  const eased = smooth(prog);
  const ls = cfg.labelScale || 1;
  const aw = Math.max(1, cfg.accentW || 1.5);
  const view = opts.view || (opts.view = { y: 0 });

  // full-screen panel geometry (mirror ship-panel)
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

  // content viewport
  const padX = Math.round(w * 0.05);
  const cvX0 = x0 + padX;
  const cvW = w - padX * 2;
  const cvY0 = panelTopFull + headerH + Math.max(10, Math.round(H * 0.012));
  const cvY1 = barEdge - Math.max(10, Math.round(H * 0.012));
  const cvH = cvY1 - cvY0;

  // cells fill the width up to a cap (centered); the grid scrolls vertically
  const cs = Math.max(34, Math.min(cvW / grid.w, 58));
  const gridPxW = grid.w * cs;
  const gridPxH = grid.h * cs;
  const maxScroll = Math.max(0, gridPxH - cvH);
  view.y = Math.max(0, Math.min(maxScroll, view.y || 0));
  const baseX = cvX0 + Math.round((cvW - gridPxW) / 2);
  const baseY = cvY0 - view.y;
  const cx = (c) => baseX + c * cs;
  const cy = (r) => baseY + r * cs;
  const maxLabel = cs >= 34 ? ls + 1 : 1;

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

  // ── header: CARGO + capacity + lit divider ──
  const hx = x0 + Math.round(w * 0.045);
  const hxR = x0 + w - Math.round(w * 0.045);
  const hy = panelTopFull + topPad;
  drawText(ctx, opts.title || 'CARGO', hx, hy, {
    scale: titleScale,
    color: P.labelActive,
    align: 'left',
    baseline: 'top',
    tracking: 2,
  });
  let used = 0;
  grid.placements.forEach((p) => {
    const f = footprint(p.item, p.rot);
    used += f.w * f.h;
  });
  const total = grid.w * grid.h;
  drawText(ctx, used + ' / ' + total, hxR, hy + Math.round(cap * 0.18), {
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

  // ── grid inventory, clipped to the content viewport, vertically pannable ──
  ctx.save();
  ctx.beginPath();
  ctx.rect(cvX0 - 2, cvY0, cvW + 4, cvH);
  ctx.clip();

  // faint full grid
  ctx.strokeStyle = amber(0.08);
  ctx.lineWidth = 1;
  ctx.beginPath();
  const gTop = baseY;
  const gBot = baseY + gridPxH;
  for (let c = 0; c <= grid.w; c++) {
    const X = baseX + c * cs;
    ctx.moveTo(X, gTop);
    ctx.lineTo(X, gBot);
  }
  for (let r = 0; r <= grid.h; r++) {
    const Y = gTop + r * cs;
    ctx.moveTo(baseX, Y);
    ctx.lineTo(baseX + grid.w * cs, Y);
  }
  ctx.stroke();

  // items
  grid.placements.forEach((p) => drawItemCell(ctx, p, cx, cy, cs, glow, maxLabel));

  // top / bottom edge fades hint the vertical scroll
  const fadeH = Math.round(cvH * 0.07);
  if (view.y > 1) {
    const tf = ctx.createLinearGradient(0, cvY0, 0, cvY0 + fadeH);
    tf.addColorStop(0, P.panelTop);
    tf.addColorStop(1, 'rgba(28,20,9,0)');
    ctx.fillStyle = tf;
    ctx.fillRect(cvX0 - 2, cvY0, cvW + 4, fadeH);
  }
  if (view.y < maxScroll - 1) {
    const bf = ctx.createLinearGradient(0, cvY1 - fadeH, 0, cvY1);
    bf.addColorStop(0, 'rgba(28,20,9,0)');
    bf.addColorStop(1, P.panelTop);
    ctx.fillStyle = bf;
    ctx.fillRect(cvX0 - 2, cvY1 - fadeH, cvW + 4, fadeH);
  }
  ctx.restore(); // viewport clip

  ctx.restore(); // panel clip + translate + alpha

  // ── lit top edge + corner brackets + side rails (mirror ship-panel) ──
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
