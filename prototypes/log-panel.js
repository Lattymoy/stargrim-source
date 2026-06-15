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
import {
  clamp01,
  amber,
  amberB,
  consoleLayout,
  beginConsolePanel,
  endConsolePanel,
} from './console-panel.js';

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
  const prog = opts.progress != null ? opts.progress : 1;
  if (clamp01(prog) <= 0.001) return;
  const P = PALETTE;
  const view = opts.view || (opts.view = { y: 0 });
  const sections = log.sections || [];
  const L = consoleLayout(W, H, cfg, prog);
  const ls = L.ls;
  const glow = L.glow;

  // centred readable column
  const logW = Math.min(L.cvW, 560);
  const lx = L.cvX0 + Math.round((L.cvW - logW) / 2);
  const secGapTop = Math.round(GLYPH_H * ls * 0.95);
  const secHeaderH = GLYPH_H * ls + Math.round(GLYPH_H * 0.85);
  const bottomPad = Math.round(GLYPH_H * ls);

  // measure total height for scroll clamp + discovery count
  let total = 0;
  let discCount = 0;
  for (const sec of sections) {
    total += secGapTop + secHeaderH;
    for (const r of sec.rows) total += rowHeight(sec.type, ls);
    if (sec.type === 'entries') discCount += sec.rows.length;
  }
  total += bottomPad;
  const maxScroll = Math.max(0, total - L.cvH);
  view.y = Math.max(0, Math.min(maxScroll, view.y || 0));

  beginConsolePanel(ctx, L, { title: opts.title || 'LOG', rightLabel: discCount + ' LOGGED' });

  // ── scrolling section column, clipped to the content viewport ──
  ctx.save();
  ctx.beginPath();
  ctx.rect(L.cvX0 - 2, L.cvY0, L.cvW + 4, L.cvH);
  ctx.clip();
  let y = L.cvY0 - view.y;
  for (const sec of sections) {
    y += secGapTop;
    if (y + secHeaderH >= L.cvY0 && y <= L.cvY1)
      drawSectionHeader(ctx, sec.title, lx, logW, y, ls, P, glow);
    y += secHeaderH;
    for (const r of sec.rows) {
      const h = rowHeight(sec.type, ls);
      if (y + h >= L.cvY0 && y <= L.cvY1) {
        if (sec.type === 'factions') drawFactionRow(ctx, r, lx, logW, y, h, ls, P, glow);
        else if (sec.type === 'locked') drawLockedRow(ctx, r, lx, logW, y, h, ls, P);
        else drawDiscoveryRow(ctx, r, lx, logW, y, h, ls, P, glow);
      }
      y += h;
    }
  }
  // edge fades
  const fadeH = Math.round(L.cvH * 0.07);
  if (view.y > 1) {
    const tf = ctx.createLinearGradient(0, L.cvY0, 0, L.cvY0 + fadeH);
    tf.addColorStop(0, P.panelTop);
    tf.addColorStop(1, 'rgba(28,20,9,0)');
    ctx.fillStyle = tf;
    ctx.fillRect(L.cvX0 - 2, L.cvY0, L.cvW + 4, fadeH);
  }
  if (view.y < maxScroll - 1) {
    const bf = ctx.createLinearGradient(0, L.cvY1 - fadeH, 0, L.cvY1);
    bf.addColorStop(0, 'rgba(28,20,9,0)');
    bf.addColorStop(1, P.panelTop);
    ctx.fillStyle = bf;
    ctx.fillRect(L.cvX0 - 2, L.cvY1 - fadeH, L.cvW + 4, fadeH);
  }
  ctx.restore(); // content clip

  endConsolePanel(ctx, L);
}
