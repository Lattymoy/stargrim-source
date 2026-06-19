// ─────────────────────────────────────────────────────────────
// Descend panel — the descend menu IS the top bar expanding.
//
// The visor (cockpitHud.renderVisorHud) is the top of one continuous box:
// rounded brackets + rim + readout. This body grows DOWNWARD from where the
// visor's bracket arms end, with the selected system's schematic inside. No
// header, no top edge — the visor is the top, the rails just hand off from its
// brackets to a lit bottom edge. The interior is transparent (the scene shows
// through) and the schematic is drawn backdrop-free into a centred holo field.
//
// Ported from prototypes/cockpit-hud.html (drawSchematicPanel); the panel tuning
// Mac locked in the Tuner is frozen as SCHEM_PANEL below. The controller eases
// `progress` 0→1 and hands us the (cached) system bundle.
// ─────────────────────────────────────────────────────────────

import { PALETTE } from './cockpitHud.js';
import { GLYPH_H } from './pixelText.js';
import {
  fitView,
  drawSchematic,
  drawSchematicNebula,
  THEME,
} from '../space/map/schematicRender.js';

// Frozen panel tuning (the Tuner's schemCfg, locked).
export const SCHEM_PANEL = {
  topInset: 0,
  botGap: 10,
  zoom: 1.6,
  pad: 8,
  holoW: 1.0,
  holoH: 1.0,
  scrim: 0.8,
};

function smooth(t) {
  return t * t * (3 - 2 * t);
}
function clamp01(v) {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

// Rounded-BOTTOM rect — the body's top connects up to the visor (square); the
// descending bottom edge is rounded.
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
 * Draw the descend panel — the visor's body expanding down with the schematic.
 * @param {object} cf   the (scaled) HUD cfg profile
 * @param {object} opts { progress: 0..1, bundle: schematic bundle | null }
 */
export function renderDescendPanel(ctx, W, H, cf, opts = {}) {
  const prog = opts.progress || 0;
  if (prog <= 0.001) return;
  const bundle = opts.bundle;
  const P = PALETTE;
  const eased = smooth(clamp01(prog));
  const glow = cf.glow != null ? cf.glow : 1;
  const aw = Math.max(1, cf.accentW || 1.5);
  const ls = cf.labelScale || 1;
  const rad = 9;
  const barEdge = Math.round(H - cf.barH);

  // visor geometry — this body extends the visor's frame downward
  const pad = Math.max(8, Math.round(cf.visorTop || 14));
  const vcap = GLYPH_H * ls;
  const fl = Math.max(18, Math.round(vcap * 2.0)); // visor bracket-arm length

  const x0 = pad; // align to the visor frame
  const w = W - pad * 2;
  const topY = pad + fl + Math.round(SCHEM_PANEL.topInset); // where the visor's arms end
  const botFull = barEdge - Math.round(SCHEM_PANEL.botGap);
  const panelBot = Math.round(topY + (botFull - topY) * eased); // bottom eases down

  const padX = Math.round(w * 0.05);
  const cvX0 = x0 + padX;
  const cvW = w - padX * 2;
  const cvY0 = topY + Math.max(8, Math.round(vcap * 0.6));
  const cvY1 = botFull - 10;
  const cvH = cvY1 - cvY0;

  ctx.save();
  // clip + slide content down with the panel + fade in, over a dark scrim that
  // sinks the world view behind so the amber holo doesn't clash with it.
  ctx.save();
  roundBottomRect(ctx, x0, topY, w, panelBot - topY, rad);
  ctx.clip();
  if (SCHEM_PANEL.scrim > 0) {
    ctx.globalAlpha = eased * SCHEM_PANEL.scrim;
    ctx.fillStyle = THEME.void;
    ctx.fillRect(x0, topY, w, panelBot - topY);
  }
  ctx.translate(0, panelBot - botFull);
  ctx.globalAlpha = eased;

  // content: the system schematic in a sized "holo field"
  const holoW = Math.round(cvW * SCHEM_PANEL.holoW);
  const holoH = Math.round(cvH * SCHEM_PANEL.holoH);
  const holoX = Math.round(cvX0 + (cvW - holoW) / 2);
  const holoY = Math.round(cvY0 + (cvH - holoH) / 2);
  if (bundle && bundle.layout && holoW > 20 && holoH > 20) {
    // drag-to-pan: clamp so the system can't be dragged off the field, and expose
    // the field rect (screen px) for the controller's pointer hit-testing.
    const pan = opts.pan;
    if (pan) {
      const pb = bundle.layout.bounds;
      const cW = pb.w * SCHEM_PANEL.zoom;
      const cH = pb.h * SCHEM_PANEL.zoom;
      const padN = SCHEM_PANEL.pad;
      const eX = holoW - padN - cW; // x-bound where the content's right edge meets the field
      const eY = (holoH - cH) / 2; // y half-slack
      pan.x = Math.max(Math.min(-padN, eX), Math.min(Math.max(-padN, eX), pan.x || 0));
      pan.y = Math.max(Math.min(-eY, eY), Math.min(Math.max(-eY, eY), pan.y || 0));
      pan.field = { x: holoX, y: holoY, w: holoW, h: holoH };
    }
    ctx.save();
    ctx.beginPath();
    ctx.rect(holoX, holoY, holoW, holoH);
    ctx.clip();
    ctx.translate(holoX, holoY);
    // shared nebula behind the schematic (the panel draws the schematic backdrop-free
    // over THEME.void, so the nebula is composited here in the holo field)
    if (!opts.isCore) drawSchematicNebula(ctx, holoW, holoH, bundle.sys.seed);
    const view = fitView(bundle.layout.bounds, holoW, holoH, {
      zoom: SCHEM_PANEL.zoom,
      align: 'left',
      pad: SCHEM_PANEL.pad,
      panPxX: pan ? pan.x : 0,
      panPxY: pan ? pan.y : 0,
    });
    drawSchematic(ctx, bundle, view, holoW, holoH, {
      selectedId: null,
      backdrop: false,
      bandFill: true,
      isCore: opts.isCore,
    });
    ctx.restore();
    // faint frame so the holo field reads as a defined area
    ctx.globalAlpha = eased;
    ctx.strokeStyle = P.edgeDim;
    ctx.lineWidth = 1;
    ctx.strokeRect(holoX + 0.5, holoY + 0.5, holoW - 1, holoH - 1);
  }
  ctx.restore(); // content clip/translate/alpha

  // frame: side rails (continuing the visor's bracket arms straight down) + a lit
  // bottom edge. NO top edge — the visor is the top of this box.
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  const botEdge = () => {
    ctx.beginPath();
    ctx.moveTo(x0, panelBot - rad);
    ctx.arcTo(x0, panelBot, x0 + rad, panelBot, rad);
    ctx.lineTo(x0 + w - rad, panelBot);
    ctx.arcTo(x0 + w, panelBot, x0 + w, panelBot - rad, rad);
  };
  if (glow > 0) {
    ctx.strokeStyle = P.accent;
    ctx.globalAlpha = eased * 0.14 * glow;
    ctx.lineWidth = 7;
    botEdge();
    ctx.stroke();
    ctx.globalAlpha = eased * 0.24 * glow;
    ctx.lineWidth = 3;
    botEdge();
    ctx.stroke();
  }
  ctx.globalAlpha = eased;
  ctx.strokeStyle = P.edge;
  ctx.lineWidth = aw;
  botEdge();
  ctx.stroke();

  // side rails connecting the visor's bracket arms down to the bottom edge
  ctx.globalAlpha = eased;
  ctx.strokeStyle = P.edgeDim;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(x0 + 0.5, topY);
  ctx.lineTo(x0 + 0.5, panelBot - rad);
  ctx.moveTo(x0 + w - 0.5, topY);
  ctx.lineTo(x0 + w - 0.5, panelBot - rad);
  ctx.stroke();

  ctx.globalAlpha = 1;
  ctx.restore();
}
