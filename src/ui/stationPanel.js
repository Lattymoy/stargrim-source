// ─────────────────────────────────────────────────────────────
// STATION PANEL — the render half.
//
// A station is a PANEL, not a scene ([[Station Arc]]). Docking expands the top
// bar in place: no transition, no loading seam, no second renderer, and no
// ShipInteriorScene.
//
// Frame recipe is descendPanel's, because they are siblings: NO top edge (the
// visor is the top of one continuous box), side rails in edgeDim, a rounded
// bottom stroked three times for the glow, content clipped to the body and
// translated with it over a void scrim so it slides down as the panel eases open.
//
//   BAYS across the top   the station's functions. You never enter a building;
//                         selecting the bay IS the interaction.
//   FIELD                 whatever the open bay is showing.
//   PORTRAIT STRIP        the crew, horizontally scrolling, docked at the foot.
//                         Geometry and slot painting come from shipPanel's own
//                         drawPortraitStrip / drawPortraitSlot so it reads as the
//                         same component, not a lookalike.
//
// Pure render: every piece of state (which bay, which starfarer, scroll offset,
// open progress) is passed in. The controller owns it.
// ─────────────────────────────────────────────────────────────
import { drawText, measureText, GLYPH_H } from './pixelText.js';
import { THEME } from '../space/map/schematicRender.js';

const RAD = 9; // bottom corner radius, matching descendPanel
const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const smooth = (t) => t * t * (3 - 2 * t);

/** The station's functions. MECHANIC is the only one with defined behaviour. */
export const STATION_BAYS = [
  { id: 'hire', name: 'HIRE', sub: 'STATION ROSTER' },
  { id: 'crew', name: 'CREW', sub: 'ABOARD' },
  { id: 'mech', name: 'MECHANIC', sub: 'HULL + COLOUR LANGUAGE' },
  { id: 'shop', name: 'SHOP', sub: 'NOT DEVELOPED' },
];

/**
 * Lay the panel out for a given viewport. Returned geometry is what the
 * controller hit-tests against, so layout lives here and is computed once.
 */
export function layoutStationPanel(W, H, progress) {
  const pad = 12;
  const topY = Math.round(H * 0.055);
  const botFull = Math.round(H * 0.9);
  const eased = smooth(clamp01(progress));
  const L = {
    x0: pad,
    w: W - pad * 2,
    topY,
    botFull,
    bot: Math.round(topY + (botFull - topY) * eased),
    bayH: 30,
    stripH: 74,
    eased,
  };
  L.fieldY = L.topY + L.bayH + 6;
  L.stripY = L.botFull - L.stripH - 8;
  L.fieldH = L.stripY - L.fieldY - 10;
  return L;
}

function roundBottomRect(ctx, x, y, w, h, r) {
  r = Math.min(r, w / 2, Math.max(0, h));
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x + w, y);
  ctx.lineTo(x + w, y + h - r);
  ctx.arcTo(x + w, y + h, x + w - r, y + h, r);
  ctx.lineTo(x + r, y + h);
  ctx.arcTo(x, y + h, x, y + h - r, r);
  ctx.closePath();
}

/**
 * Draw the station panel.
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {number} W viewport width
 * @param {number} H viewport height
 * @param {object} cf cockpit palette (cockpitHud PALETTE)
 * @param {object} o  { progress, sel, layout, drawField, drawStrip }
 *   drawField / drawStrip are supplied by the controller so this module stays
 *   free of roster, wage and vessel concerns — it owns the FRAME, not the
 *   contents.
 */
export function renderStationPanel(ctx, W, H, cf, o = {}) {
  const P = cf;
  const L = o.layout || layoutStationPanel(W, H, o.progress || 0);
  const eased = L.eased;
  if (eased <= 0.001) return L;

  // ── body: content clipped to the easing box, sliding down with it ──
  ctx.save();
  roundBottomRect(ctx, L.x0, L.topY, L.w, L.bot - L.topY, RAD);
  ctx.clip();
  ctx.globalAlpha = eased * 0.8;
  ctx.fillStyle = THEME.void;
  ctx.fillRect(L.x0, L.topY, L.w, L.bot - L.topY);
  ctx.globalAlpha = eased;
  ctx.translate(0, L.bot - L.botFull);
  drawBays(ctx, L, P, o.sel);
  if (typeof o.drawField === 'function') o.drawField(ctx, L, P);
  if (typeof o.drawStrip === 'function') o.drawStrip(ctx, L, P);
  ctx.restore();

  // ── frame: no top edge; lit rounded bottom + side rails ──
  ctx.save();
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  const botEdge = () => {
    ctx.beginPath();
    ctx.moveTo(L.x0, L.bot - RAD);
    ctx.arcTo(L.x0, L.bot, L.x0 + RAD, L.bot, RAD);
    ctx.lineTo(L.x0 + L.w - RAD, L.bot);
    ctx.arcTo(L.x0 + L.w, L.bot, L.x0 + L.w, L.bot - RAD, RAD);
  };
  ctx.strokeStyle = P.accent;
  ctx.globalAlpha = eased * 0.14;
  ctx.lineWidth = 7;
  botEdge();
  ctx.stroke();
  ctx.globalAlpha = eased * 0.24;
  ctx.lineWidth = 3;
  botEdge();
  ctx.stroke();
  ctx.globalAlpha = eased;
  ctx.strokeStyle = P.edge;
  ctx.lineWidth = 1.5;
  botEdge();
  ctx.stroke();

  ctx.strokeStyle = P.edgeDim;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(L.x0 + 0.5, L.topY);
  ctx.lineTo(L.x0 + 0.5, L.bot - RAD);
  ctx.moveTo(L.x0 + L.w - 0.5, L.topY);
  ctx.lineTo(L.x0 + L.w - 0.5, L.bot - RAD);
  ctx.stroke();
  ctx.restore();
  return L;
}

/** Bays as tabs on a rule, with a lit underline on the open one. */
function drawBays(ctx, L, P, sel) {
  const n = STATION_BAYS.length;
  const bw = L.w / n;
  L.bays = [];
  for (let i = 0; i < n; i++) {
    const b = STATION_BAYS[i];
    const bx = L.x0 + i * bw;
    const on = sel === b.id;
    L.bays.push({ id: b.id, x: bx, y: L.topY, w: bw, h: L.bayH });
    if (on) {
      ctx.fillStyle = 'rgba(60,42,12,0.42)';
      ctx.fillRect(bx, L.topY, bw, L.bayH);
    }
    if (i > 0) {
      ctx.strokeStyle = P.divider;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(Math.round(bx) + 0.5, L.topY + 5);
      ctx.lineTo(Math.round(bx) + 0.5, L.topY + L.bayH - 5);
      ctx.stroke();
    }
    drawText(ctx, b.name, bx + bw / 2, L.topY + (L.bayH - GLYPH_H) / 2, {
      scale: 1,
      color: on ? P.labelActive : P.label,
      align: 'center',
      baseline: 'top',
      tracking: 1,
    });
    if (on) {
      ctx.strokeStyle = P.edge;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(bx + 3, L.topY + L.bayH - 0.75);
      ctx.lineTo(bx + bw - 3, L.topY + L.bayH - 0.75);
      ctx.stroke();
    }
  }
  ctx.strokeStyle = P.divider;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(L.x0, L.topY + L.bayH + 0.5);
  ctx.lineTo(L.x0 + L.w, L.topY + L.bayH + 0.5);
  ctx.stroke();
}

/**
 * One portrait slot, painted exactly as shipPanel.drawPortraitSlot paints it:
 * COVER scale so the crop fills the slot, biased 0.3 down the overflow to keep
 * the head, dimmed unless selected. Shared here so the station strip and the
 * ship dock cannot drift apart.
 */
export function drawStationPortraitSlot(ctx, x, y, w, h, img, bright, amber) {
  ctx.fillStyle = bright ? 'rgba(60,42,12,0.5)' : 'rgba(20,14,5,0.85)';
  ctx.fillRect(x, y, w, h);
  ctx.strokeStyle = amber(bright ? 0.72 : 0.32);
  ctx.lineWidth = bright ? 1.5 : 1;
  ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
  if (!img || !img.width) return;
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();
  ctx.globalAlpha = bright ? 0.9 : 0.6;
  ctx.imageSmoothingEnabled = false;
  const sc = Math.max(w / img.width, h / img.height);
  ctx.drawImage(
    img,
    x + (w - img.width * sc) / 2,
    y + (h - img.height * sc) * 0.3,
    img.width * sc,
    img.height * sc,
  );
  ctx.restore();
}

/** Strip geometry, so the controller and the renderer agree on slot positions. */
export function stationStripMetrics(L) {
  const padY = 7;
  const labelH = GLYPH_H + 3;
  const iconH = L.stripH - padY * 2 - labelH;
  const iconW = Math.round(iconH * 0.82);
  return { padY, labelH, iconH, iconW, gap: 10, padX: 12, pitch: iconW + 10 };
}

export { measureText };
