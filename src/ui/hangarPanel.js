// ── THE HANGAR VIEW ──────────────────────────────────────────────────────────────────────
// The first module with its own FEATURE panel (Mac 2026-07-23: "a true design of our first
// module, the hangar"). Six morph slots -- five locked at the start of a run -- and every
// action gated on a crew member being STATIONED at the hangar: an empty bay is a room, not
// a service. Opened by tapping the hangar module in the SHIP panel's CREW view; drawn over
// the module grid in the same console chrome (consoleLayout + the shared amber PALETTE), so
// it reads as the console focusing on one room rather than a second screen appearing.
//
// This is also where `equip()` finally gets its caller -- the roster function shipped
// 2026-07-23 with zero call sites, recorded in [[Vessel Management]] as "no interface to
// swap morphs". Equipping here takes effect on the NEXT surface entry, through the same
// hydratePlayerMorph wire every landing already runs; the panel lives in the cockpit, where
// there is no body to re-clothe mid-frame.
import { PALETTE } from './cockpitHud.js';
import { consoleLayout } from './consolePanel.js';
import { drawText, GLYPH_H } from './pixelText.js';
import { HANGAR_SLOT_MAX } from '../game/morphRoster.js';

const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);

/**
 * @param {object} state { progress, t, roster, cap, crewed }
 * @returns {object|null} hit rects { back, slots: [{x,y,w,h}] } in canvas px, or null unseen
 */
export function renderHangarPanel(ctx, W, H, cfg, state = {}) {
  const prog = clamp01(state.progress != null ? state.progress : 1);
  if (prog <= 0.001) return null;
  const P = PALETTE;
  const L = consoleLayout(W, H, cfg, prog);
  const { cvX0, cvW, cvY0, cvH } = L;
  const ts = cfg.labelScale || 1;
  const roster = state.roster || { slots: [], equipped: -1 };
  const cap = state.cap != null ? state.cap : 1;
  const crewed = !!state.crewed;

  ctx.save();
  ctx.globalAlpha = prog;
  // the room's own backdrop over the grid: the console focusing, not a new screen
  ctx.fillStyle = 'rgba(8, 7, 4, 0.94)';
  ctx.fillRect(cvX0, cvY0, cvW, cvH);
  ctx.strokeStyle = P.accent;
  ctx.lineWidth = 1;
  ctx.strokeRect(cvX0 + 0.5, cvY0 + 0.5, cvW - 1, cvH - 1);

  const pad = Math.round(cvW * 0.05);
  let y = cvY0 + pad;
  drawText(ctx, 'HANGAR', cvX0 + pad, y, {
    scale: ts + 1,
    tracking: 2,
    color: P.accentBright,
  });
  // BACK, top-right, mirrored on the title row
  const backW = 34 * ts + pad;
  const back = { x: cvX0 + cvW - backW - pad, y: y - 4, w: backW, h: GLYPH_H * (ts + 1) + 8 };
  drawText(ctx, 'BACK', back.x + pad / 2, y, { scale: ts, tracking: 1, color: P.label });
  y += GLYPH_H * (ts + 1) + 6;

  // THE CREW GATE, said out loud. Grey silence would read as a bug; the line names the rule.
  drawText(
    ctx,
    crewed ? 'BAY CREW ON STATION' : 'CREW REQUIRED - STATION A CREW MEMBER HERE',
    cvX0 + pad,
    y,
    { scale: 1, tracking: 1, color: crewed ? P.ok || '#7fd8a0' : P.warn || '#e0a04a' },
  );
  y += GLYPH_H + Math.round(pad * 0.8);

  // ── the six slots ──
  const rowH = Math.max(18, Math.floor((cvY0 + cvH - pad - y) / HANGAR_SLOT_MAX) - 2);
  const slots = [];
  for (let i = 0; i < HANGAR_SLOT_MAX; i++) {
    const r = { x: cvX0 + pad, y, w: cvW - pad * 2, h: rowH };
    slots.push(r);
    const filled = i < roster.slots.length;
    const unlocked = i < cap;
    const isEq = i === roster.equipped;
    // the row chrome: equipped bright, filled solid, open faint, locked barely there
    ctx.globalAlpha = prog * (unlocked ? 1 : 0.42);
    ctx.fillStyle = isEq ? 'rgba(230, 168, 60, 0.16)' : 'rgba(230, 168, 60, 0.05)';
    ctx.fillRect(r.x, r.y, r.w, r.h);
    ctx.strokeStyle = isEq ? P.accentBright : P.accent;
    ctx.strokeRect(r.x + 0.5, r.y + 0.5, r.w - 1, r.h - 1);
    const midY = r.y + Math.round((r.h - GLYPH_H * ts) / 2);
    if (filled) {
      const name = (roster.slots[i] && (roster.slots[i].name || 'MORPHER')) + '';
      drawText(ctx, name, r.x + 8, midY, {
        scale: ts,
        tracking: 1,
        color: crewed ? P.text || '#e8dcc0' : P.label,
      });
      if (isEq)
        drawText(ctx, 'EQUIPPED', r.x + r.w - 8, midY, {
          scale: 1,
          tracking: 1,
          color: P.accentBright,
          align: 'right',
        });
    } else {
      drawText(ctx, unlocked ? 'OPEN' : 'LOCKED', r.x + 8, midY, {
        scale: ts,
        tracking: 1,
        color: unlocked ? P.label : P.dim || '#5a5244',
      });
    }
    ctx.globalAlpha = prog;
    y += rowH + 2;
  }
  ctx.restore();
  return { back, slots };
}
