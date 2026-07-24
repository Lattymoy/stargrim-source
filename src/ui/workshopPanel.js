// ── THE WORKSHOP VIEW ────────────────────────────────────────────────────────────────────
// The second module feature panel (Grade Arc S6), in the hangar view's mould:
// opened by tapping the WORKSHOP module in the SHIP panel's CREW view, drawn
// over the module grid in the same console chrome, every action gated on a
// crew member being STATIONED there (Mac's hangar law, applied to its
// sibling: an empty room is a room, not a service).
//
// Two jobs, one screen. REFINE rows: the five materials in tier order, held
// raw + refined counts, a tap converting ratio-raw into one refined --
// tier-locked rows read as locked. THE FORGE: the player's persistent weapon
// plus, its next cost in refined stock, the workshop-grade ceiling, one tap
// to climb.
import { PALETTE } from './cockpitHud.js';
import { consoleLayout } from './consolePanel.js';
import { drawText, GLYPH_H } from './pixelText.js';
import { countStack } from '../inventory/stacks.js';
import {
  RAW_IDS,
  REFINED_ID,
  canRefineTier,
  refineRatioOf,
  forgeCost,
} from '../inventory/refining.js';
import { getItem } from '../inventory/items.js';
import { MATERIAL_TIER, PLUS_MAX, WORKSHOP_PLUS_CEILING } from '../grade/ladder.js';
import { workshopGradeOf } from '../inventory/refining.js';

/**
 * @param {object} state { progress, t, game, crewed }
 * @returns {object|null} hit rects { back, rows: [{x,y,w,h}], forge } in canvas px
 */
export function renderWorkshopPanel(ctx, W, H, cfg, state = {}) {
  const L = consoleLayout(W, H, cfg);
  if (!L) return null;
  const P = PALETTE;
  const game = state.game;
  const hold = (game && game.ship && game.ship.cargo) || [];
  const grade = workshopGradeOf(game) || 'E';
  const ratio = refineRatioOf(game);

  const x = L.x + 10,
    y = L.y + 34,
    w = L.w - 20;

  drawText(ctx, 'WORKSHOP [' + grade + ']', x, y, {
    scale: 2,
    color: P.accentBright,
    baseline: 'top',
    tracking: 1,
  });
  const back = { x: L.x + L.w - 64, y: L.y + 8, w: 56, h: GLYPH_H * 2 + 8 };
  ctx.strokeStyle = P.edge;
  ctx.strokeRect(back.x + 0.5, back.y + 0.5, back.w - 1, back.h - 1);
  drawText(ctx, 'BACK', back.x + back.w / 2, back.y + 6, {
    scale: 1,
    align: 'center',
    color: P.label,
    baseline: 'top',
    tracking: 1,
  });

  if (!state.crewed) {
    drawText(ctx, 'NO HAND STATIONED -- THE ROOM IS DARK', x, y + GLYPH_H * 3, {
      scale: 1,
      color: P.label,
      baseline: 'top',
      tracking: 1,
    });
    return { back, rows: [], forge: null };
  }

  // ── the refine rows ──
  let ry = y + GLYPH_H * 3 + 6;
  const rows = [];
  const rowH = GLYPH_H * 2 + 8;
  for (const rawId of RAW_IDS) {
    const unlocked = canRefineTier(game, rawId);
    const raw = countStack(hold, rawId);
    const ref = countStack(hold, REFINED_ID[rawId]);
    const name = (getItem(rawId) || { name: rawId }).name;
    drawText(ctx, 'T' + MATERIAL_TIER[rawId] + ' ' + name.toUpperCase(), x, ry + 5, {
      scale: 1,
      color: unlocked ? P.accent : 'rgba(150,108,58,0.4)',
      baseline: 'top',
      tracking: 1,
    });
    drawText(ctx, raw + ' RAW / ' + ref + ' REF', x + 150, ry + 5, {
      scale: 1,
      color: P.label,
      baseline: 'top',
      tracking: 1,
    });
    const btn = { x: x + w - 92, y: ry, w: 92, h: rowH - 4 };
    const can = unlocked && raw >= ratio;
    ctx.fillStyle = can ? 'rgba(60,42,12,0.5)' : 'rgba(20,14,5,0.85)';
    ctx.fillRect(btn.x, btn.y, btn.w, btn.h);
    ctx.strokeStyle = can ? P.edge : 'rgba(150,108,58,0.28)';
    ctx.strokeRect(btn.x + 0.5, btn.y + 0.5, btn.w - 1, btn.h - 1);
    drawText(ctx, unlocked ? ratio + ':1' : 'LOCKED', btn.x + btn.w / 2, btn.y + 6, {
      scale: 1,
      align: 'center',
      color: can ? P.accentBright : P.label,
      baseline: 'top',
      tracking: 1,
    });
    rows.push(unlocked ? btn : null);
    ry += rowH;
  }

  // ── the forge ──
  ry += 8;
  const plus = (game && game.weaponPlus) | 0;
  const ceil = WORKSHOP_PLUS_CEILING[grade] || 0;
  const cost = forgeCost(game);
  drawText(ctx, 'FORGE  +' + plus + ' / +' + ceil + ' (CAP +' + PLUS_MAX + ')', x, ry, {
    scale: 1,
    color: P.accent,
    baseline: 'top',
    tracking: 1,
  });
  let forge = null;
  if (cost && plus < ceil) {
    const have = countStack(hold, cost.itemId);
    const cn = (getItem(cost.itemId) || { name: cost.itemId }).name;
    drawText(
      ctx,
      'NEXT: ' + cost.refined + 'x ' + cn.toUpperCase() + ' (' + have + ' HELD)',
      x,
      ry + GLYPH_H + 4,
      {
        scale: 1,
        color: P.label,
        baseline: 'top',
        tracking: 1,
      },
    );
    forge = { x: x + w - 92, y: ry, w: 92, h: rowH - 4 };
    const can = have >= cost.refined;
    ctx.fillStyle = can ? 'rgba(60,42,12,0.5)' : 'rgba(20,14,5,0.85)';
    ctx.fillRect(forge.x, forge.y, forge.w, forge.h);
    ctx.strokeStyle = can ? P.edge : 'rgba(150,108,58,0.28)';
    ctx.strokeRect(forge.x + 0.5, forge.y + 0.5, forge.w - 1, forge.h - 1);
    drawText(ctx, 'FORGE', forge.x + forge.w / 2, forge.y + 6, {
      scale: 1,
      align: 'center',
      color: can ? P.accentBright : P.label,
      baseline: 'top',
      tracking: 1,
    });
  } else {
    drawText(
      ctx,
      plus >= PLUS_MAX ? 'THE BLADE IS FULL' : 'THE ROOM CANNOT TAKE IT FURTHER',
      x,
      ry + GLYPH_H + 4,
      {
        scale: 1,
        color: P.label,
        baseline: 'top',
        tracking: 1,
      },
    );
  }

  return { back, rows, forge };
}
