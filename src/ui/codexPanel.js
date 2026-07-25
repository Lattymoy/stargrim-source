// ─────────────────────────────────────────────────────────────
// THE CODEX PANEL (Codex Arc S1, Mac's brief).
//
// Three sections in one drop-down, more to come: TUTORIALS (deferred),
// MATERIALS (live), DISCOVERIES (deferred). Tapping a header expands that
// section and collapses the others -- an accordion, so the panel never
// scrolls two open lists at once on a phone-sized console.
//
// MATERIALS lists the currency and every resource with its tile and the count
// held; DOUBLE-TAP opens the full entry, including where the thing is found.
// The entries derive from the live tables (codexEntries.js), never a retyped
// lore list.
//
// A DEFERRED section still gets a header and still opens -- it says plainly
// that it is not built yet, rather than being invisible or dead to the touch.
// ─────────────────────────────────────────────────────────────
import { PALETTE } from './cockpitHud.js';
import { consoleLayout } from './consolePanel.js';
import { drawText, measureText, GLYPH_H } from './pixelText.js';
import { countStack } from '../inventory/stacks.js';
import { getItem } from '../inventory/items.js';
import { codexMaterialIds, codexEntry } from '../inventory/codexEntries.js';

export const CODEX_SECTIONS = Object.freeze([
  Object.freeze({ id: 'TUTORIALS', label: 'TUTORIALS', deferred: true }),
  Object.freeze({ id: 'MATERIALS', label: 'MATERIALS', deferred: false }),
  Object.freeze({ id: 'DISCOVERIES', label: 'DISCOVERIES', deferred: true }),
]);

const ROW_H = GLYPH_H * 2 + 6;
const TILE = GLYPH_H * 2;

// the kind's weight in the amber ladder, same idiom the cargo slots use
const KIND_TIER = { glint: 1, warpcore: 0.85, material: 0.6 };

function amber(a) {
  return `rgba(214,158,74,${a})`;
}

/**
 * @param {object} state { progress, t, game, open, entry }
 * @returns {object|null} hit rects { headers: [{id,x,y,w,h}], rows: [{id,x,y,w,h}] }
 */
export function renderCodexPanel(ctx, W, H, cfg, state = {}) {
  const L = consoleLayout(W, H, cfg, state.progress != null ? state.progress : 1);
  if (!L) return null;
  const P = PALETTE;
  const hold = (state.game && state.game.ship && state.game.ship.cargo) || [];
  const x = L.x0 + 8,
    w = L.w - 16;
  let y = L.cvY0 + 8;

  drawText(ctx, 'CODEX', x, y, {
    scale: 2,
    color: P.accentBright,
    baseline: 'top',
    tracking: 1,
  });
  y += GLYPH_H * 2 + 8;

  const headers = [];
  const rows = [];
  for (const sec of CODEX_SECTIONS) {
    const open = state.open === sec.id;
    const hr = { id: sec.id, x, y, w, h: ROW_H };
    headers.push(hr);
    ctx.fillStyle = open ? 'rgba(60,42,12,0.5)' : 'rgba(20,14,5,0.8)';
    ctx.fillRect(x, y, w, ROW_H);
    ctx.strokeStyle = amber(open ? 0.62 : 0.28);
    ctx.lineWidth = 1;
    ctx.strokeRect(x + 0.5, y + 0.5, w - 1, ROW_H - 1);
    drawText(ctx, (open ? '- ' : '+ ') + sec.label, x + 6, y + 5, {
      scale: 1,
      color: sec.deferred ? amber(0.45) : P.accentBright,
      baseline: 'top',
      tracking: 1,
    });
    y += ROW_H + 2;

    if (!open) continue;
    if (sec.deferred) {
      drawText(ctx, 'NOT YET WRITTEN', x + 12, y + 4, {
        scale: 1,
        color: amber(0.4),
        baseline: 'top',
        tracking: 1,
      });
      y += ROW_H;
      continue;
    }

    // ── MATERIALS ──
    for (const id of codexMaterialIds()) {
      const it = getItem(id);
      if (!it) continue;
      if (y + ROW_H > L.cvY1 - 4) break; // the console clips; do not paint past it
      const held = countStack(hold, id);
      const tier = KIND_TIER[it.kind] != null ? KIND_TIER[it.kind] : 0.6;
      rows.push({ id, x: x + 8, y, w: w - 8, h: ROW_H });
      // the tile stands in for an icon until art exists -- keyed to the item's
      // kind so glint, cores and materials read apart at a glance
      ctx.fillStyle = amber(0.1 * tier + 0.05);
      ctx.fillRect(x + 10, y + 2, TILE, TILE);
      ctx.strokeStyle = amber(0.3 + 0.4 * tier);
      ctx.strokeRect(x + 10.5, y + 2.5, TILE - 1, TILE - 1);
      drawText(ctx, it.name.toUpperCase(), x + 14 + TILE, y + 5, {
        scale: 1,
        color: held > 0 ? P.accentBright : amber(0.42),
        baseline: 'top',
        tracking: 1,
      });
      const c = String(held);
      const cw = measureText(c, { scale: 1, tracking: 1 }).w;
      drawText(ctx, c, x + w - cw - 8, y + 5, {
        scale: 1,
        color: held > 0 ? P.accent : amber(0.3),
        baseline: 'top',
        tracking: 1,
      });
      y += ROW_H + 1;
    }
  }

  if (state.entry) drawCodexEntry(ctx, L, state.entry);
  return { headers, rows };
}

// the full entry card: what the thing is, where it comes from, what it is for
function drawCodexEntry(ctx, L, entry) {
  const w = Math.min(210, L.w - 20),
    h = 30 + entry.lines.length * (GLYPH_H + 4);
  const x = Math.round(L.x0 + (L.w - w) / 2),
    y = Math.round(L.cvY0 + 24);
  ctx.fillStyle = 'rgba(8,5,2,0.94)';
  ctx.fillRect(x, y, w, h);
  ctx.strokeStyle = amber(0.7);
  ctx.lineWidth = 1;
  ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
  drawText(ctx, entry.name.toUpperCase(), x + 8, y + 7, {
    scale: 2,
    color: PALETTE.accentBright,
    baseline: 'top',
    tracking: 1,
  });
  let ly = y + 7 + GLYPH_H * 2 + 6;
  for (const line of entry.lines) {
    drawText(ctx, line, x + 8, ly, {
      scale: 1,
      color: amber(0.72),
      baseline: 'top',
      tracking: 1,
    });
    ly += GLYPH_H + 4;
  }
}

/** The codex's own entry lookup, so the controller need not import two modules. */
export { codexEntry };
