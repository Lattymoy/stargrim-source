/**
 * Log panel — the ship's record that opens from the cockpit HUD's LOG bay.
 *
 * Same luminous amber console as the cargo/ship panels (shared PALETTE): a
 * full-screen panel growing up from the bar edge, a header (LOG + count), then a
 * single VERTICALLY-SCROLLING column of sections:
 *   • DISCOVERIES — logged entries (title + detail + tag),
 *   • FACTIONS    — relation rows with a standing label + bar,
 *   • PLANNED     — stubbed/locked future features.
 * All content is STUBBED — UI scaffolding for systems not built yet.
 *
 * Chrome mirrors ship-panel.js / cargo-panel.js so the consoles read identically
 * (a shared console module could later unify the three).
 */

import { PALETTE } from './cockpit-hud.js';
import { drawText, measureText, GLYPH_H } from '../src/ui/pixelText.js';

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

function diamond(ctx, cx, cy, r, color, lw) {
  ctx.strokeStyle = color;
  ctx.lineWidth = lw;
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(cx, cy - r);
  ctx.lineTo(cx + r, cy);
  ctx.lineTo(cx, cy + r);
  ctx.lineTo(cx - r, cy);
  ctx.closePath();
  ctx.stroke();
}
function padlock(ctx, x, y, s, color, lw) {
  // shackle (arc) + body (rect)
  ctx.strokeStyle = color;
  ctx.lineWidth = lw;
  ctx.lineCap = 'round';
  const bw = s * 0.78;
  const bx = x + (s - bw) / 2;
  const by = y + s * 0.42;
  const bh = s * 0.5;
  ctx.beginPath();
  ctx.arc(x + s / 2, by, s * 0.24, Math.PI, 0);
  ctx.stroke();
  ctx.strokeRect(bx, by, bw, bh);
}

// ── row drawers ─────────────────────────────────────────────────────────────
function drawSectionHeader(ctx, title, lx, lw, y, ls, P, glow) {
  const cap = GLYPH_H * ls;
  drawText(ctx, title, lx, y, {
    scale: ls,
    color: P.accentBright,
    align: 'left',
    baseline: 'top',
    tracking: 3,
  });
  const tw = measureText(title, { scale: ls, tracking: 3 }).w;
  const dx = lx + tw + 10;
  const dy = y + Math.round(cap / 2);
  if (dx < lx + lw) {
    if (glow > 0) {
      ctx.strokeStyle = P.accent;
      ctx.globalAlpha = 0.3 * glow;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(dx, dy);
      ctx.lineTo(lx + lw, dy);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
    ctx.strokeStyle = P.edgeDim;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(dx, dy);
    ctx.lineTo(lx + lw, dy);
    ctx.stroke();
  }
}

function rowDivider(ctx, lx, lw, y, P) {
  ctx.strokeStyle = amber(0.1);
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(lx, y);
  ctx.lineTo(lx + lw, y);
  ctx.stroke();
}

function drawDiscoveryRow(ctx, row, lx, lw, y, h, ls, P, glow) {
  const cap = GLYPH_H * ls;
  const pad = Math.round(GLYPH_H * 0.8);
  const mr = Math.round(cap * 0.32);
  const tx = lx + mr * 2 + 8;
  diamond(ctx, lx + mr + 1, y + pad + cap / 2, mr, P.accentBright, Math.max(1, ls));
  // tag (right)
  let tagW = 0;
  if (row.tag) {
    tagW = measureText(row.tag, { scale: 1, tracking: 1 }).w + 8;
    const tagX = lx + lw - tagW + 8;
    drawText(ctx, row.tag, lx + lw, y + pad, {
      scale: 1,
      color: P.accentBright,
      align: 'right',
      baseline: 'top',
      tracking: 2,
    });
  }
  drawText(ctx, row.title, tx, y + pad, {
    scale: ls,
    color: P.labelActive,
    align: 'left',
    baseline: 'top',
    tracking: 1,
  });
  if (row.sub) {
    drawText(ctx, row.sub, tx, y + pad + cap + 3, {
      scale: 1,
      color: P.label,
      align: 'left',
      baseline: 'top',
      tracking: 1,
    });
  }
  rowDivider(ctx, lx, lw, y + h, P);
}

function drawFactionRow(ctx, row, lx, lw, y, h, ls, P, glow) {
  const cap = GLYPH_H * ls;
  const pad = Math.round(GLYPH_H * 0.8);
  const v = clamp01(row.value != null ? row.value : 0.5);
  drawText(ctx, row.name, lx, y + pad, {
    scale: ls,
    color: P.labelActive,
    align: 'left',
    baseline: 'top',
    tracking: 1,
  });
  const standCol = v >= 0.66 ? P.labelActive : v >= 0.33 ? P.accent : P.label;
  drawText(ctx, row.standing || '', lx + lw, y + pad + (cap - GLYPH_H), {
    scale: 1,
    color: standCol,
    align: 'right',
    baseline: 'top',
    tracking: 2,
  });
  // standing bar
  const bh = Math.max(5, Math.round(GLYPH_H * 0.8));
  const by = y + pad + cap + Math.round(GLYPH_H * 0.5);
  ctx.fillStyle = amber(0.1);
  ctx.fillRect(lx, by, lw, bh);
  if (glow > 0) {
    ctx.fillStyle = amber(0.16 * glow);
    ctx.fillRect(lx, by, lw * v, bh);
  }
  ctx.fillStyle = amber(0.42 + 0.34 * v);
  ctx.fillRect(lx, by, lw * v, bh);
  ctx.fillStyle = amberB(0.7);
  ctx.fillRect(lx, by, lw * v, 1);
  // neutral tick
  ctx.strokeStyle = amber(0.3);
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(lx + lw * 0.5, by);
  ctx.lineTo(lx + lw * 0.5, by + bh);
  ctx.stroke();
  rowDivider(ctx, lx, lw, y + h, P);
}

function drawLockedRow(ctx, row, lx, lw, y, h, ls, P) {
  const cap = GLYPH_H * ls;
  const pad = Math.round(GLYPH_H * 0.8);
  const gs = Math.round(cap * 0.9);
  const tx = lx + gs + 10;
  padlock(ctx, lx, y + pad, gs, amber(0.45), Math.max(1, ls));
  drawText(ctx, row.title, tx, y + pad, {
    scale: ls,
    color: amber(0.55),
    align: 'left',
    baseline: 'top',
    tracking: 1,
  });
  drawText(ctx, 'SOON', lx + lw, y + pad, {
    scale: 1,
    color: P.edgeDim,
    align: 'right',
    baseline: 'top',
    tracking: 2,
  });
  if (row.note) {
    drawText(ctx, row.note, tx, y + pad + cap + 3, {
      scale: 1,
      color: amber(0.34),
      align: 'left',
      baseline: 'top',
      tracking: 1,
    });
  }
  rowDivider(ctx, lx, lw, y + h, P);
}

function rowHeight(type, ls) {
  const cap = GLYPH_H * ls;
  const pad = Math.round(GLYPH_H * 0.8);
  if (type === 'factions') {
    return pad + cap + Math.round(GLYPH_H * 0.5) + Math.max(5, Math.round(GLYPH_H * 0.8)) + pad;
  }
  // entries + locked: title + sub line
  return pad + cap + 3 + GLYPH_H + pad;
}

/**
 * Render the log panel growing up from the bar's top edge to fill the screen.
 * Sections stack into one VERTICALLY-SCROLLING column (opts.view.y, clamped).
 * @param {object} cfg   a cockpit-HUD device profile (barH, glow, accentW, labelScale)
 * @param {object} log   { sections:[{ title, type:'entries'|'factions'|'locked', rows:[] }] }
 * @param {object} opts  { progress: 0..1, title, view:{y} }
 */
export function renderLogPanel(ctx, W, H, cfg, log, opts = {}) {
  const prog = clamp01(opts.progress != null ? opts.progress : 1);
  if (prog <= 0.001) return;
  const P = PALETTE;
  const glow = cfg.glow != null ? cfg.glow : 1;
  const eased = smooth(prog);
  const ls = cfg.labelScale || 1;
  const aw = Math.max(1, cfg.accentW || 1.5);
  const view = opts.view || (opts.view = { y: 0 });
  const sections = log.sections || [];

  // full-screen panel geometry (mirror ship/cargo)
  const barEdge = Math.round(H - cfg.barH);
  const x0 = Math.round(W * 0.03);
  const w = W - x0 * 2;
  const rad = 9;
  const panelTopFull = Math.round(H * 0.06);
  const panelTop = Math.round(barEdge - (barEdge - panelTopFull) * eased);

  // header metrics
  const titleScale = ls + 1;
  const cap = GLYPH_H * titleScale;
  const topPad = Math.max(10, Math.round(cap * 0.7));
  const divGap = Math.max(8, Math.round(cap * 0.5));
  const headerH = topPad + cap + divGap;

  // content area + centred readable column
  const padX = Math.round(w * 0.05);
  const cvX0 = x0 + padX;
  const cvW = w - padX * 2;
  const cvY0 = panelTopFull + headerH + Math.max(10, Math.round(H * 0.012));
  const cvY1 = barEdge - Math.max(10, Math.round(H * 0.012));
  const cvH = cvY1 - cvY0;
  const logW = Math.min(cvW, 560);
  const lx = cvX0 + Math.round((cvW - logW) / 2);

  // section/row layout metrics
  const secGapTop = Math.round(GLYPH_H * ls * 0.95);
  const secHeaderH = GLYPH_H * ls + Math.round(GLYPH_H * 0.85);
  const bottomPad = Math.round(GLYPH_H * ls);

  // measure total height for scroll clamp
  let total = 0;
  let discCount = 0;
  for (const sec of sections) {
    total += secGapTop + secHeaderH;
    for (const r of sec.rows) total += rowHeight(sec.type, ls);
    if (sec.type === 'entries') discCount += sec.rows.length;
  }
  total += bottomPad;
  const maxScroll = Math.max(0, total - cvH);
  view.y = Math.max(0, Math.min(maxScroll, view.y || 0));

  ctx.save();

  // ── console panel: warm material fill ──
  roundTopRect(ctx, x0, panelTop, w, barEdge - panelTop + 2, rad);
  const pgrad = ctx.createLinearGradient(0, panelTop, 0, barEdge);
  pgrad.addColorStop(0, P.panelTop);
  pgrad.addColorStop(1, P.panelBot);
  ctx.fillStyle = pgrad;
  ctx.fill();

  ctx.save();
  roundTopRect(ctx, x0, panelTop, w, barEdge - panelTop + 2, rad);
  ctx.clip();
  ctx.translate(0, panelTop - panelTopFull);
  ctx.globalAlpha = eased;

  // ── header: LOG + count + lit divider ──
  const hx = x0 + Math.round(w * 0.045);
  const hxR = x0 + w - Math.round(w * 0.045);
  const hy = panelTopFull + topPad;
  drawText(ctx, opts.title || 'LOG', hx, hy, {
    scale: titleScale,
    color: P.labelActive,
    align: 'left',
    baseline: 'top',
    tracking: 2,
  });
  drawText(ctx, discCount + ' LOGGED', hxR, hy + Math.round(cap * 0.18), {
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

  // ── scrolling section column, clipped to the content viewport ──
  ctx.save();
  ctx.beginPath();
  ctx.rect(cvX0 - 2, cvY0, cvW + 4, cvH);
  ctx.clip();
  let y = cvY0 - view.y;
  for (const sec of sections) {
    y += secGapTop;
    if (y + secHeaderH >= cvY0 && y <= cvY1)
      drawSectionHeader(ctx, sec.title, lx, logW, y, ls, P, glow);
    y += secHeaderH;
    for (const r of sec.rows) {
      const h = rowHeight(sec.type, ls);
      if (y + h >= cvY0 && y <= cvY1) {
        if (sec.type === 'factions') drawFactionRow(ctx, r, lx, logW, y, h, ls, P, glow);
        else if (sec.type === 'locked') drawLockedRow(ctx, r, lx, logW, y, h, ls, P);
        else drawDiscoveryRow(ctx, r, lx, logW, y, h, ls, P, glow);
      }
      y += h;
    }
  }
  // edge fades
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
  ctx.restore(); // content clip

  ctx.restore(); // panel clip + translate + alpha

  // ── lit top edge + corner brackets + side rails ──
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
  const bl = Math.max(10, Math.round(cap * 0.7));
  bracket(ctx, x0 + rad - 2, panelTop + rad - 2, bl, 1, 1, P.accentBright, aw);
  bracket(ctx, x0 + w - rad + 2, panelTop + rad - 2, bl, -1, 1, P.accentBright, aw);
  ctx.globalAlpha = 1;

  ctx.restore();
}
