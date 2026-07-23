// ─────────────────────────────────────────────────────────────
// Surface action-button visual states.
//
// The base button body and combat charge ring stay in surfaceHud. This layer
// draws the CURRENT contextual action over that body, then replaces it with a
// live vertical morph rail while the player holds and drags the same button.
// Canvas only, using the existing amber HUD palette.
// ─────────────────────────────────────────────────────────────

import { PALETTE } from './cockpitHud.js';

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

function coverCore(ctx, cx, cy, R, P) {
  ctx.globalAlpha = 0.94;
  ctx.fillStyle = P.panelTop;
  ctx.beginPath();
  ctx.arc(cx, cy, R * 0.62, 0, Math.PI * 2);
  ctx.fill();
}

function chevron(ctx, cx, cy, w, h, dir, color, alpha = 1, lineWidth = 2) {
  ctx.globalAlpha = alpha;
  ctx.strokeStyle = color;
  ctx.lineWidth = lineWidth;
  ctx.beginPath();
  ctx.moveTo(cx - w / 2, cy - (dir * h) / 2);
  ctx.lineTo(cx, cy + (dir * h) / 2);
  ctx.lineTo(cx + w / 2, cy - (dir * h) / 2);
  ctx.stroke();
}

function drawTakeoff(ctx, cx, cy, R, P) {
  const s = R * 0.72;
  ctx.strokeStyle = P.accent;
  ctx.fillStyle = P.accent;
  ctx.lineWidth = Math.max(1.5, R * 0.06);

  // Atmosphere rim.
  ctx.globalAlpha = 0.48;
  ctx.beginPath();
  ctx.arc(cx, cy + s * 0.55, s * 0.72, Math.PI * 1.12, Math.PI * 1.88);
  ctx.stroke();

  // Ascending starship: pointed nose, narrow body, swept wings.
  ctx.globalAlpha = 1;
  ctx.beginPath();
  ctx.moveTo(cx, cy - s * 0.72);
  ctx.lineTo(cx + s * 0.18, cy - s * 0.08);
  ctx.lineTo(cx + s * 0.48, cy + s * 0.22);
  ctx.lineTo(cx + s * 0.12, cy + s * 0.12);
  ctx.lineTo(cx, cy + s * 0.42);
  ctx.lineTo(cx - s * 0.12, cy + s * 0.12);
  ctx.lineTo(cx - s * 0.48, cy + s * 0.22);
  ctx.lineTo(cx - s * 0.18, cy - s * 0.08);
  ctx.closePath();
  ctx.stroke();

  // Exhaust clears the atmosphere line so the intention reads as leaving.
  ctx.globalAlpha = 0.8;
  ctx.beginPath();
  ctx.moveTo(cx - s * 0.09, cy + s * 0.42);
  ctx.lineTo(cx, cy + s * 0.68);
  ctx.lineTo(cx + s * 0.09, cy + s * 0.42);
  ctx.stroke();
}

function drawExtractor(ctx, cx, cy, R, P, recall) {
  const s = R * 0.72;
  ctx.strokeStyle = P.accent;
  ctx.fillStyle = P.accent;
  ctx.lineWidth = Math.max(1.5, R * 0.06);
  ctx.globalAlpha = 1;

  // Compact three-leg extractor silhouette.
  ctx.strokeRect(cx - s * 0.24, cy - s * 0.34, s * 0.48, s * 0.38);
  ctx.beginPath();
  ctx.moveTo(cx - s * 0.14, cy + s * 0.04);
  ctx.lineTo(cx - s * 0.4, cy + s * 0.55);
  ctx.moveTo(cx, cy + s * 0.04);
  ctx.lineTo(cx, cy + s * 0.58);
  ctx.moveTo(cx + s * 0.14, cy + s * 0.04);
  ctx.lineTo(cx + s * 0.4, cy + s * 0.55);
  ctx.stroke();

  if (recall) {
    chevron(ctx, cx, cy - s * 0.55, s * 0.38, s * 0.22, -1, P.accentBright, 1, 2);
  } else {
    ctx.globalAlpha = 0.8;
    ctx.beginPath();
    ctx.moveTo(cx - s * 0.34, cy + s * 0.64);
    ctx.lineTo(cx + s * 0.34, cy + s * 0.64);
    ctx.stroke();
  }
}

function drawNextWave(ctx, cx, cy, R, P) {
  const s = R * 0.72;
  ctx.strokeStyle = P.accent;
  ctx.lineWidth = Math.max(1.5, R * 0.06);
  ctx.globalAlpha = 0.65;
  for (let i = 0; i < 3; i++) {
    ctx.beginPath();
    ctx.arc(cx - s * 0.2, cy, s * (0.18 + i * 0.16), -Math.PI / 3, Math.PI / 3);
    ctx.stroke();
  }
  chevron(ctx, cx + s * 0.3, cy, s * 0.34, s * 0.42, 1, P.accentBright, 1, 2);
}

function drawMorphAffordance(ctx, cx, cy, R, P) {
  // Small external chevrons advertise that the button can be held and dragged
  // without replacing the center glyph that communicates the tap action.
  const y = R + 8;
  chevron(ctx, cx, cy - y, R * 0.42, R * 0.18, -1, P.accent, 0.72, 1.5);
  chevron(ctx, cx, cy + y, R * 0.42, R * 0.18, 1, P.accent, 0.72, 1.5);
}

function drawMorphRail(ctx, cx, cy, R, P, gesture) {
  const drag = clamp((gesture && gesture.drag) || 0, -1, 1);
  const committed = !!(gesture && gesture.committed);
  const rail = R * 0.68;
  const knobY = cy + drag * rail;
  const activeUp = drag < -0.12;
  const activeDown = drag > 0.12;

  coverCore(ctx, cx, cy, R, P);

  // The button itself brightens while held.
  ctx.globalAlpha = committed ? 0.45 : 0.24;
  ctx.strokeStyle = P.accentBright;
  ctx.lineWidth = committed ? 4 : 2.5;
  ctx.beginPath();
  ctx.arc(cx, cy, R + 3, 0, Math.PI * 2);
  ctx.stroke();

  // Three form stops on one vertical transform spine.
  ctx.globalAlpha = 0.65;
  ctx.strokeStyle = P.accent;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(cx, cy - rail);
  ctx.lineTo(cx, cy + rail);
  ctx.stroke();
  for (const y of [cy - rail, cy, cy + rail]) {
    ctx.beginPath();
    ctx.arc(cx, y, R * 0.09, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Live selector follows the finger's vertical displacement.
  ctx.globalAlpha = 1;
  ctx.fillStyle = committed ? P.accentBright : P.accent;
  ctx.beginPath();
  ctx.arc(cx, knobY, R * 0.18, 0, Math.PI * 2);
  ctx.fill();
  chevron(
    ctx,
    cx,
    cy - rail - R * 0.28,
    R * 0.42,
    R * 0.2,
    -1,
    activeUp ? P.accentBright : P.accent,
    activeUp ? 1 : 0.42,
    activeUp ? 2.5 : 1.5,
  );
  chevron(
    ctx,
    cx,
    cy + rail + R * 0.28,
    R * 0.42,
    R * 0.2,
    1,
    activeDown ? P.accentBright : P.accent,
    activeDown ? 1 : 0.42,
    activeDown ? 2.5 : 1.5,
  );
}

/**
 * Draw the live contextual state over renderActionButton's shared body.
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {object} cfg one profile of SURFACE_HUD_CFG
 * @param {number} cx button center x
 * @param {number} cy button center y
 * @param {{ mode?: string, canMorph?: boolean, gesture?: { active?: boolean, drag?: number, committed?: boolean } }} opts
 */
export function renderSurfaceActionVisual(ctx, cfg, cx, cy, opts = {}) {
  const P = PALETTE;
  const R = cfg.btnR || 30;
  const mode = opts.mode || 'dismount';
  const gesture = opts.gesture;

  ctx.save();
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  if (gesture && gesture.active) {
    drawMorphRail(ctx, cx, cy, R, P, gesture);
    ctx.restore();
    return;
  }

  if (mode === 'takeoff') {
    coverCore(ctx, cx, cy, R, P);
    drawTakeoff(ctx, cx, cy, R, P);
    // ('extract' retired, Mac 2026-07-23: arming is the walker's walk-in now;
    //  drawExtractor survives on the recall face)
  } else if (mode === 'recall') {
    coverCore(ctx, cx, cy, R, P);
    drawExtractor(ctx, cx, cy, R, P, true);
  } else if (mode === 'next') {
    coverCore(ctx, cx, cy, R, P);
    drawNextWave(ctx, cx, cy, R, P);
  }

  if (opts.canMorph) drawMorphAffordance(ctx, cx, cy, R, P);
  ctx.restore();
}
