// ─────────────────────────────────────────────────────────────
// Surface scene HUD (amber)
//
// The surface scene's own HUD, in the same amber language as the cockpit HUD
// (it reuses cockpitHud's PALETTE and the Techno pixel font). Built one
// component at a time, tuned in the SURFACE tab of prototypes/cockpit-hud.html:
//   1. TOP BAR        body NAME / TYPE / HAZARD, tappable (opens the settings menu).
//   2. JOYSTICK       a transparent floating stick visual (input already exists).
//   3. ACTION BUTTON  a bottom-right combat / idle circle: a charge ring + the
//                     equipped weapon's icon (weaponIcons.js) in combat.
//   4. SETTINGS MENU  the top bar expanding downward (mirrors the descend panel).
//
// All four are live in src/space/surfaceScene.js (see [[Surface HUD]]). Pure
// render helpers: the caller supplies the data and the per-frame config; nothing
// here owns state.
// ─────────────────────────────────────────────────────────────

import { PALETTE } from './cockpitHud.js';
import { drawText, measureText, GLYPH_H } from './pixelText.js';
import { drawWeaponIcon } from './weaponIcons.js';
import { getItem } from '../inventory/items.js';

// Tunable geometry, independent desktop / mobile profiles (mirrors the cockpit
// HUD's DEFAULT_CFG shape so the Surface tab tunes it the same way).
export const SURFACE_HUD_CFG = {
  desktop: {
    topPad: 16,
    labelScale: 2,
    accentW: 1.5,
    glow: 1.6,
    pipW: 7,
    pipH: 7,
    pipGap: 3,
    stickR: 60,
    stickRingW: 2,
    stickKnobR: 22,
    stickBaseA: 0.05,
    stickKnobA: 0.06,
    stickGlow: 1.4,
    btnR: 34,
    btnRingW: 5,
    btnBaseA: 0.85,
    btnGlow: 1.2,
  },
  mobile: {
    topPad: 10,
    labelScale: 1,
    accentW: 1.5,
    glow: 1.6,
    pipW: 5,
    pipH: 5,
    pipGap: 2,
    stickR: 50,
    stickRingW: 2,
    stickKnobR: 18,
    stickBaseA: 0.05,
    stickKnobA: 0.06,
    stickGlow: 1.4,
    btnR: 30,
    btnRingW: 4,
    btnBaseA: 0.85,
    btnGlow: 1.2,
  },
};

// ── hazard model ──
// A deterministic 0..4 rating from the world biome plus whether the system is a
// hostile (neutron) one. Shown as a word plus that many filled amber pips.
const HAZARD_LABELS = ['SAFE', 'LOW', 'MODERATE', 'HIGH', 'EXTREME'];
const HAZARD_PIPS = 4;
const BIOME_HAZARD = {
  VERDANT: 0, // temperate
  BARREN: 1,
  LUNAR: 1, // moon
  ICE: 2,
  SCORCHED: 3,
  GAS: 3, // gas giant: a dive through a hostile atmosphere (placeholder rating; you never disembark)
};

/**
 * Derive a hazard rating from a biome key and the system's hostility.
 * @param {string} biome
 * @param {boolean} [hostile] neutron / irradiated system bumps it one step
 * @returns {{ level: number, label: string }}
 */
export function deriveHazard(biome, hostile) {
  let level = BIOME_HAZARD[biome] != null ? BIOME_HAZARD[biome] : 1;
  if (hostile) level += 1;
  level = Math.max(0, Math.min(HAZARD_PIPS, level));
  return { level, label: HAZARD_LABELS[level] };
}

// Corner bracket (an L opening by (sx, sy)) - matches cockpitHud's cornerTick.
function cornerTick(ctx, x, y, len, sx, sy) {
  const r = Math.min(9, Math.abs(len) * 0.5);
  ctx.beginPath();
  ctx.moveTo(x, y + sy * len);
  ctx.lineTo(x, y + sy * r);
  ctx.arcTo(x, y, x + sx * r, y, r);
  ctx.lineTo(x + sx * len, y);
  ctx.stroke();
}

/**
 * Top bar: a top frame (corner brackets + rim with an amber bloom) over a
 * centered readout laid out as TYPE | NAME | hazard-pips LABEL. Tappable: returns
 * the hit rect { x, y, w, h } so the scene can route a tap to the settings menu.
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {number} W
 * @param {number} H
 * @param {object} cfg one profile of SURFACE_HUD_CFG
 * @param {{ name?: string, type?: string, readout?: { level: number, label: string }, hazard?: { level: number, label: string } }} info
 *   `readout` is the generic right-hand meter (pips + label); `hazard` is the surface's
 *   legacy name for the same slot and is still accepted.
 * @returns {{ x: number, y: number, w: number, h: number }}
 */
export function renderSurfaceTopBar(ctx, W, H, cfg, info) {
  const P = PALETTE;
  const ts = cfg.labelScale || 1;
  const cap = GLYPH_H * ts;
  const pad = Math.max(8, Math.round(cfg.topPad || 14));
  const aw = Math.max(1, cfg.accentW || 1.5);
  const trk = 2;
  const fl = Math.max(18, Math.round(cap * 2.0));
  const iy = pad + Math.round(cap * 0.55);
  const ry = iy + cap / 2;
  const glow = cfg.glow != null ? cfg.glow : 1;

  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  // Top frame: faint rim + rounded corner brackets, soft amber bloom behind.
  const brackets = (lw, color, alpha) => {
    ctx.strokeStyle = color;
    ctx.globalAlpha = alpha;
    ctx.lineWidth = lw;
    cornerTick(ctx, pad, pad, fl, 1, 1);
    cornerTick(ctx, W - pad, pad, fl, -1, 1);
  };
  if (glow > 0) {
    brackets(7, P.accent, 0.12 * glow);
    brackets(3, P.accent, 0.22 * glow);
  }
  ctx.strokeStyle = P.edgeDim;
  ctx.globalAlpha = 0.6;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(pad + fl, pad);
  ctx.lineTo(W - pad - fl, pad);
  ctx.stroke();
  ctx.globalAlpha = 1;
  brackets(aw, P.accent, 1);
  ctx.globalAlpha = 1;

  // Readout: NAME + TYPE anchored at the left bracket, hazard (pips + label)
  // anchored at the right bracket. This fills the bar edge to edge and fits any
  // width, where a single centered line overflows a narrow mobile canvas.
  const name = (info && info.name) || 'UNKNOWN';
  const type = ((info && info.type) || '').toUpperCase();
  // The right group is a generic READOUT -- pips + label -- not a hazard meter. The surface
  // fills it with hazard; the cavern fills it with its own state, and used to pass
  // `hazard: null`, which rendered a meaningless SAFE/0-pip meter underground. One field,
  // named for what it IS, so a second caller does not have to lie about hazard to use it.
  const hz = (info && (info.readout || info.hazard)) || { level: 0, label: HAZARD_LABELS[0] };
  const pipW = cfg.pipW || 6;
  const pipH = cfg.pipH || 6;
  const pipGap = cfg.pipGap || 3;
  const inset = pad + fl + Math.round(cap * 0.6);
  const py = Math.round(ry - pipH / 2);

  // left group: NAME (bright) · TYPE (amber)
  let lx = inset;
  drawText(ctx, name, lx, iy, {
    scale: ts,
    color: P.labelActive,
    align: 'left',
    baseline: 'top',
    tracking: trk,
  });
  lx += measureText(name, { scale: ts, tracking: trk }).w;
  if (type) {
    const gDiv = Math.round(cap * 0.9);
    const dvx = lx + Math.round(gDiv / 2);
    ctx.strokeStyle = P.divider;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(dvx + 0.5, ry - cap * 0.42);
    ctx.lineTo(dvx + 0.5, ry + cap * 0.42);
    ctx.stroke();
    lx += gDiv;
    drawText(ctx, type, lx, iy, {
      scale: ts,
      color: P.accent,
      align: 'left',
      baseline: 'top',
      tracking: trk,
    });
  }

  // right group: readout pips + LABEL, right-aligned to the right bracket inset
  const wLbl = measureText(hz.label, { scale: ts, tracking: trk }).w;
  const wPips = HAZARD_PIPS * pipW + (HAZARD_PIPS - 1) * pipGap;
  const gGap = Math.round(cap * 0.5);
  const rightInset = W - pad - fl - Math.round(cap * 0.6);
  let rx = rightInset - (wPips + gGap + wLbl);
  for (let i = 0; i < HAZARD_PIPS; i++) {
    const px = rx + i * (pipW + pipGap);
    const on = i < hz.level;
    ctx.globalAlpha = on ? 1 : 0.26;
    ctx.fillStyle = on ? P.accentBright : P.accent;
    ctx.fillRect(px, py, pipW, pipH);
  }
  ctx.globalAlpha = 1;
  rx += wPips + gGap;
  drawText(ctx, hz.label, rx, iy, {
    scale: ts,
    color: P.accent,
    align: 'left',
    baseline: 'top',
    tracking: trk,
  });

  // tappable region: the framed top strip
  const top = pad - 4;
  return { x: pad, y: top, w: W - 2 * pad, h: ry + cap - top };
}

/**
 * Floating joystick visual: a transparent amber well (ring) centered at the
 * touch origin (ox, oy) with a knob offset by the joy vector (jx, jy in
 * [-1, 1], clamped to the well). In game this is drawn only while a finger
 * drives; the input itself already lives in surfaceScene. The caller supplies
 * the origin and the live joy vector.
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {object} cfg one profile of SURFACE_HUD_CFG
 * @param {number} ox well center x
 * @param {number} oy well center y
 * @param {number} jx joy x in [-1, 1]
 * @param {number} jy joy y in [-1, 1]
 */
export function renderFloatingStick(ctx, cfg, ox, oy, jx, jy) {
  const P = PALETTE;
  const R = cfg.stickR || 52;
  const ringW = cfg.stickRingW || 2;
  const knobR = cfg.stickKnobR || 20;
  const baseA = cfg.stickBaseA != null ? cfg.stickBaseA : 0.22;
  const knobA = cfg.stickKnobA != null ? cfg.stickKnobA : 0.5;
  const glow = cfg.stickGlow != null ? cfg.stickGlow : 1;

  // clamp the knob inside the well
  const mag = Math.hypot(jx, jy);
  let kx = jx;
  let ky = jy;
  if (mag > 1) {
    kx /= mag;
    ky /= mag;
  }
  const knobX = ox + kx * R;
  const knobY = oy + ky * R;

  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  // well bloom
  if (glow > 0) {
    ctx.globalAlpha = 0.03 * glow;
    ctx.fillStyle = P.accent;
    ctx.beginPath();
    ctx.arc(ox, oy, R + ringW * 3, 0, Math.PI * 2);
    ctx.fill();
  }
  // well ring
  ctx.globalAlpha = baseA;
  ctx.strokeStyle = P.accent;
  ctx.lineWidth = ringW;
  ctx.beginPath();
  ctx.arc(ox, oy, R, 0, Math.PI * 2);
  ctx.stroke();
  // center pip
  ctx.globalAlpha = baseA * 1.3;
  ctx.fillStyle = P.accent;
  ctx.beginPath();
  ctx.arc(ox, oy, 2, 0, Math.PI * 2);
  ctx.fill();
  // connector center -> knob
  ctx.globalAlpha = baseA;
  ctx.strokeStyle = P.accentBright;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(ox, oy);
  ctx.lineTo(knobX, knobY);
  ctx.stroke();
  // knob bloom
  if (glow > 0) {
    ctx.globalAlpha = 0.05 * glow;
    ctx.fillStyle = P.accentBright;
    ctx.beginPath();
    ctx.arc(knobX, knobY, knobR + 3, 0, Math.PI * 2);
    ctx.fill();
  }
  // knob fill + ring
  ctx.globalAlpha = knobA;
  ctx.fillStyle = P.accentBright;
  ctx.beginPath();
  ctx.arc(knobX, knobY, knobR, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = Math.min(1, knobA + 0.1);
  ctx.strokeStyle = P.edge;
  ctx.lineWidth = ringW;
  ctx.beginPath();
  ctx.arc(knobX, knobY, knobR, 0, Math.PI * 2);
  ctx.stroke();
  ctx.globalAlpha = 1;
}

// Mount/dismount glyph for the action button's idle state: a single hollow arrow
// outline -- down to climb into the morph (on foot), up to climb out (in it).
function drawMorphIcon(ctx, onFoot, cx, cy, s, P) {
  const X = (x) => cx + x * s;
  const Y = (y) => cy + y * s;
  const sw = 0.085; // half shaft width
  const hw = 0.2; // half head width
  const tip = 0.32; // centre -> tip / shaft back
  const hb = 0.04; // head base (barbs meet the shaft)
  // one connected outline, tip-down for mount and tip-up for dismount
  const d = onFoot ? 1 : -1;
  const pts = [
    [-sw, -tip * d],
    [sw, -tip * d],
    [sw, hb * d],
    [hw, hb * d],
    [0, tip * d],
    [-hw, hb * d],
    [-sw, hb * d],
  ];
  ctx.save();
  ctx.lineJoin = 'miter';
  ctx.lineWidth = 0.062 * s;
  ctx.strokeStyle = P.accent;
  ctx.beginPath();
  ctx.moveTo(X(pts[0][0]), Y(pts[0][1]));
  for (let i = 1; i < pts.length; i++) ctx.lineTo(X(pts[i][0]), Y(pts[i][1]));
  ctx.closePath();
  ctx.stroke();
  ctx.restore();
}

/**
 * Action button (bottom-right). Dual purpose:
 *  - in combat: a charge meter that fills as the player lands hits; a fire core
 *    sits in the middle and the rim glows when the charge is full (ready).
 *  - out of combat: the morph toggle (a mount/dismount arrow, no charge ring).
 * The fill level and mode are caller-supplied; wiring hits -> charge and taps ->
 * fire / open-inventory lives with the combat + inventory systems.
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {object} cfg one profile of SURFACE_HUD_CFG
 * @param {number} cx button center x
 * @param {number} cy button center y
 * @param {{ mode?: 'combat' | 'idle', charge?: number, weapon?: string, onFoot?: boolean,
 *           extract?: string|null }} opts  `extract` is the extraction state line:
 *        when set, the button shows the place-machine chevron and this text under it.
 */
export function renderActionButton(ctx, cfg, cx, cy, opts) {
  const P = PALETTE;
  const R = cfg.btnR || 30;
  const ringW = cfg.btnRingW || 4;
  const baseA = cfg.btnBaseA != null ? cfg.btnBaseA : 0.85;
  const glow = cfg.btnGlow != null ? cfg.btnGlow : 1;
  const mode = (opts && opts.mode) || 'idle';
  const charge = Math.max(0, Math.min(1, (opts && opts.charge) || 0));
  const ready = mode === 'combat' && charge >= 1;

  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  // bloom (stronger when ready)
  if (glow > 0) {
    ctx.globalAlpha = (ready ? 0.3 : 0.12) * glow;
    ctx.fillStyle = ready ? P.accentBright : P.accent;
    ctx.beginPath();
    ctx.arc(cx, cy, R + ringW + 5, 0, Math.PI * 2);
    ctx.fill();
  }

  // button body (faint dark disc) + rim
  ctx.globalAlpha = 0.5;
  ctx.fillStyle = P.panelTop;
  ctx.beginPath();
  ctx.arc(cx, cy, R, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = baseA * 0.8;
  ctx.strokeStyle = P.accent;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(cx, cy, R, 0, Math.PI * 2);
  ctx.stroke();

  if (mode === 'combat') {
    const tr = R + ringW * 0.5 + 2; // charge track radius
    // faint full track
    ctx.globalAlpha = 0.22;
    ctx.strokeStyle = P.accent;
    ctx.lineWidth = ringW;
    ctx.beginPath();
    ctx.arc(cx, cy, tr, 0, Math.PI * 2);
    ctx.stroke();
    // charge fill, from top clockwise
    if (charge > 0) {
      const a0 = -Math.PI / 2;
      ctx.globalAlpha = 1;
      ctx.strokeStyle = ready ? P.accentBright : P.accent;
      ctx.lineWidth = ringW;
      ctx.beginPath();
      ctx.arc(cx, cy, tr, a0, a0 + charge * Math.PI * 2);
      ctx.stroke();
    }
    // center: weapon icon if one is equipped, else a plain fire core
    const drew =
      opts && opts.weapon ? drawWeaponIcon(ctx, opts.weapon, cx, cy, R * 1.55, P) : false;
    if (!drew) {
      ctx.globalAlpha = ready ? 1 : 0.9;
      ctx.fillStyle = ready ? P.accentBright : P.accent;
      ctx.beginPath();
      ctx.arc(cx, cy, R * 0.4, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (opts && opts.extract) {
    // EXTRACTION: a downward chevron over a flat line -- the "put this here" mark,
    // and a shape that rhymes with the descent it triggers. Not a pickaxe: the
    // player is placing a machine, not swinging a tool.
    ctx.globalAlpha = 1;
    ctx.strokeStyle = P.accentBright || P.accent;
    ctx.lineWidth = Math.max(2, R * 0.11);
    const r = R * 0.5;
    ctx.beginPath();
    ctx.moveTo(cx - r, cy - r * 0.5);
    ctx.lineTo(cx, cy + r * 0.25);
    ctx.lineTo(cx + r, cy - r * 0.5);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(cx - r, cy + r * 0.72);
    ctx.lineTo(cx + r, cy + r * 0.72);
    ctx.stroke();
  } else {
    // idle: the morph mount/dismount arrow (down = climb in, up = climb out)
    ctx.globalAlpha = 1;
    drawMorphIcon(ctx, opts && opts.onFoot, cx, cy, R * 1.25, P);
  }
  // the state line under the button. A gesture hidden on a control that already
  // does something else would never be found, so DRAG TO RECALL is stated
  // whenever it is available.
  if (opts && opts.extract) {
    ctx.globalAlpha = 0.75;
    drawText(ctx, opts.extract, cx, cy + R + 7, {
      scale: cfg.labelScale || 1,
      color: P.accent,
      align: 'center',
      baseline: 'top',
      tracking: 1,
    });
  }
  ctx.globalAlpha = 1;
}

// ── Settings menu: the top bar expanding downward (mirrors the descend panel) ──
// Shares the top-bar frame — the bracket arms continue down as side rails to a
// lit rounded bottom edge; the body grows from the arms over a dark scrim with
// the rows sliding down + fading in. No top edge: the top bar is the top.

const MENU_ITEMS = [
  { id: 'inventory', label: 'INVENTORY' },
  { id: 'settings', label: 'SETTINGS' },
  { id: 'exit', label: 'EXIT GAME', deferred: true },
];

const MENU_VOID = '#0a0806';

function menuSmooth(t) {
  return t * t * (3 - 2 * t);
}
function menuClamp01(v) {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}
// Square top, rounded bottom corners (the panel hangs off the top bar).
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

// Small amber row icons: a 2x2 inventory grid, a settings gear, an exit arrow.
function drawMenuIcon(ctx, id, cx, cy, s, P) {
  const r = s / 2;
  ctx.save();
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  if (id === 'inventory') {
    const q = s * 0.4;
    const g = s * 0.14;
    ctx.fillStyle = P.accent;
    for (const dx of [-1, 1])
      for (const dy of [-1, 1]) {
        const x = cx + (dx < 0 ? -q - g / 2 : g / 2);
        const y = cy + (dy < 0 ? -q - g / 2 : g / 2);
        ctx.fillRect(x, y, q, q);
      }
  } else if (id === 'settings') {
    ctx.strokeStyle = P.accent;
    ctx.lineWidth = Math.max(1.5, s * 0.13);
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.52, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = P.accent;
    const teeth = 8;
    for (let i = 0; i < teeth; i++) {
      const a = (i / teeth) * Math.PI * 2;
      const tx = cx + Math.cos(a) * r * 0.8;
      const ty = cy + Math.sin(a) * r * 0.8;
      ctx.save();
      ctx.translate(tx, ty);
      ctx.rotate(a);
      ctx.fillRect(-s * 0.085, -s * 0.085, s * 0.17, s * 0.17);
      ctx.restore();
    }
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.19, 0, Math.PI * 2);
    ctx.fill();
  } else if (id === 'exit') {
    ctx.strokeStyle = P.accent;
    ctx.lineWidth = Math.max(1.5, s * 0.13);
    const dl = cx - r * 0.65;
    const dt = cy - r * 0.72;
    const db = cy + r * 0.72;
    const dm = cx - r * 0.05;
    ctx.beginPath();
    ctx.moveTo(dm, dt);
    ctx.lineTo(dl, dt);
    ctx.lineTo(dl, db);
    ctx.lineTo(dm, db);
    ctx.stroke();
    const ax1 = cx + r * 0.8;
    ctx.beginPath();
    ctx.moveTo(cx - r * 0.2, cy);
    ctx.lineTo(ax1, cy);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(ax1 - r * 0.34, cy - r * 0.32);
    ctx.lineTo(ax1, cy);
    ctx.lineTo(ax1 - r * 0.34, cy + r * 0.32);
    ctx.stroke();
  }
  ctx.restore();
}

// Small amber item icons for the inventory rows: a gem for Glint, a hex core for
// a Warp Core, a filled square otherwise.
function drawItemIcon(ctx, id, cx, cy, s, P) {
  const r = s / 2;
  ctx.save();
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  if (id === 'glint') {
    ctx.fillStyle = P.accent;
    ctx.beginPath();
    ctx.moveTo(cx, cy - r * 0.9);
    ctx.lineTo(cx + r * 0.34, cy);
    ctx.lineTo(cx, cy + r * 0.9);
    ctx.lineTo(cx - r * 0.34, cy);
    ctx.closePath();
    ctx.fill();
    ctx.globalAlpha = 0.55;
    ctx.beginPath();
    ctx.moveTo(cx - r * 0.9, cy);
    ctx.lineTo(cx, cy - r * 0.3);
    ctx.lineTo(cx + r * 0.9, cy);
    ctx.lineTo(cx, cy + r * 0.3);
    ctx.closePath();
    ctx.fill();
  } else if (id === 'warpcore') {
    ctx.strokeStyle = P.accent;
    ctx.lineWidth = Math.max(1.5, s * 0.12);
    ctx.beginPath();
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 - Math.PI / 2;
      const px = cx + Math.cos(a) * r * 0.82;
      const py = cy + Math.sin(a) * r * 0.82;
      if (i) ctx.lineTo(px, py);
      else ctx.moveTo(px, py);
    }
    ctx.closePath();
    ctx.stroke();
    ctx.fillStyle = P.accent;
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.3, 0, Math.PI * 2);
    ctx.fill();
  } else {
    ctx.fillStyle = P.accent;
    const q = s * 0.66;
    ctx.fillRect(cx - q / 2, cy - q / 2, q, q);
  }
  ctx.restore();
}

/**
 * Settings menu — the top bar expanding downward (mirrors renderDescendPanel):
 * a full-width body growing from the visor's bracket arms over a scrim, side
 * rails + a lit rounded bottom edge, with INVENTORY / SETTINGS / EXIT GAME rows
 * sliding down + fading in. Returns the per-item hit rects for tap routing.
 *
 * @param {object} cfg one profile of SURFACE_HUD_CFG
 * @param {{ progress?: number, active?: string }} [opts] expand 0..1 + pressed id
 */
export function renderSettingsMenu(ctx, W, H, cfg, opts = {}) {
  const prog = opts.progress != null ? opts.progress : 1;
  if (prog <= 0.001) return null;
  const P = PALETTE;
  const ts = cfg.labelScale || 1;
  const cap = GLYPH_H * ts;
  const pad = Math.max(8, Math.round(cfg.topPad || 14));
  const aw = Math.max(1, cfg.accentW || 1.5);
  const glow = cfg.glow != null ? cfg.glow : 1;
  const trk = 2;
  const active = opts.active || null;
  const eased = menuSmooth(menuClamp01(prog));
  const rad = 9;

  // align to the top-bar frame; grow from where the bracket arms end
  const fl = Math.max(18, Math.round(cap * 2.0));
  const x0 = pad;
  const w = W - pad * 2;
  const topY = pad + fl;

  // an inner content FIELD inset within the panel (the descend's holo field), so
  // the rows sit in a bordered box, not edge-to-edge on a flat black fill
  const fieldMargin = Math.round(cap * 0.7);
  const fieldMarginX = Math.round(cap * 1.0);
  // dropdown (panel) inner height — frozen so it does NOT shrink with the field
  const dropH =
    fieldMargin * 2 +
    Math.max(28, Math.round(cap * 2.7)) * MENU_ITEMS.length +
    Math.round(cap * 0.45) * 2;
  const botFull = topY + dropH;
  // inner content field — shorter rows, centred vertically in the dropdown
  const rowH = Math.max(22, Math.round(cap * 2.1));
  const fieldPadY = Math.round(cap * 0.4);
  const fieldH = rowH * MENU_ITEMS.length + fieldPadY * 2;
  const fieldX = x0 + fieldMarginX;
  const fieldW = w - fieldMarginX * 2;
  const fieldY = topY + Math.round((dropH - fieldH) / 2);
  const panelBot = Math.round(topY + (botFull - topY) * eased);

  ctx.save();
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  ctx.save();
  roundBottomRect(ctx, x0, topY, w, panelBot - topY, rad);
  ctx.clip();
  ctx.translate(0, panelBot - botFull);

  // the dark stays INSIDE the bordered field; the margin shows the scene through
  // the frame, so the panel doesn't read as a solid black slab
  const fg = ctx.createLinearGradient(0, fieldY, 0, fieldY + fieldH);
  fg.addColorStop(0, P.panelTop);
  fg.addColorStop(1, P.panelBot);
  ctx.globalAlpha = eased * 0.72;
  ctx.fillStyle = MENU_VOID;
  ctx.fillRect(fieldX, fieldY, fieldW, fieldH);
  ctx.globalAlpha = eased * 0.6;
  ctx.fillStyle = fg;
  ctx.fillRect(fieldX, fieldY, fieldW, fieldH);
  ctx.globalAlpha = eased;
  ctx.strokeStyle = P.edgeDim;
  ctx.lineWidth = 1;
  ctx.strokeRect(fieldX + 0.5, fieldY + 0.5, fieldW - 1, fieldH - 1);

  // rows inside the field
  const ico = Math.round(cap * 1.25);
  const padX = Math.round(cap * 1.0);
  const gapIco = Math.round(cap * 0.9);
  const items = [];
  const dy = panelBot - botFull;
  let y0 = fieldY + fieldPadY;
  for (let i = 0; i < MENU_ITEMS.length; i++) {
    const it = MENU_ITEMS[i];
    if (active === it.id) {
      ctx.fillStyle = P.accent;
      ctx.globalAlpha = eased * 0.16;
      ctx.fillRect(fieldX + 1, y0, fieldW - 2, rowH);
      ctx.globalAlpha = eased;
    }
    const icx = fieldX + padX + ico / 2;
    const icy = Math.round(y0 + rowH / 2);
    drawMenuIcon(ctx, it.id, icx, icy, ico, P);
    drawText(ctx, it.label, fieldX + padX + ico + gapIco, icy - Math.round((GLYPH_H * ts) / 2), {
      scale: ts,
      color: P.labelActive,
      align: 'left',
      baseline: 'top',
      tracking: trk,
    });
    if (i < MENU_ITEMS.length - 1) {
      ctx.strokeStyle = P.divider;
      ctx.globalAlpha = eased * 0.4;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(fieldX + padX, y0 + rowH + 0.5);
      ctx.lineTo(fieldX + fieldW - padX, y0 + rowH + 0.5);
      ctx.stroke();
      ctx.globalAlpha = eased;
    }
    items.push({ id: it.id, deferred: !!it.deferred, x: fieldX, y: y0 + dy, w: fieldW, h: rowH });
    y0 += rowH;
  }
  ctx.restore();

  // frame: lit rounded bottom edge + side rails continuing the bracket arms down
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
  ctx.strokeStyle = P.edgeDim;
  ctx.lineWidth = 1;
  ctx.globalAlpha = eased;
  ctx.beginPath();
  ctx.moveTo(x0 + 0.5, topY);
  ctx.lineTo(x0 + 0.5, panelBot - rad);
  ctx.moveTo(x0 + w - 0.5, topY);
  ctx.lineTo(x0 + w - 0.5, panelBot - rad);
  ctx.stroke();
  ctx.globalAlpha = 1;
  ctx.restore();
  return { x: x0, y: topY, w, h: panelBot - topY, items };
}

/**
 * Graphics settings dropdown. Quality is explicit and persistent: tapping a row
 * cycles its value, while tapping outside closes the panel. The caller owns state.
 *
 * @param {{ progress?: number, resolution?: string, distant?: string }} opts
 */
export function renderGraphicsSettings(ctx, W, H, cfg, opts = {}) {
  const prog = opts.progress != null ? opts.progress : 1;
  if (prog <= 0.001) return null;
  const P = PALETTE;
  const ts = cfg.labelScale || 1;
  const cap = GLYPH_H * ts;
  const pad = Math.max(8, Math.round(cfg.topPad || 14));
  const aw = Math.max(1, cfg.accentW || 1.5);
  const glow = cfg.glow != null ? cfg.glow : 1;
  const trk = 2;
  const eased = menuSmooth(menuClamp01(prog));
  const rad = 9;
  const fl = Math.max(18, Math.round(cap * 2.0));
  const x0 = pad;
  const w = W - pad * 2;
  const topY = pad + fl;
  const rows = [
    { id: 'resolution', label: 'SURFACE RESOLUTION', value: opts.resolution || 'NATIVE' },
    { id: 'distant', label: 'DISTANT TERRAIN', value: opts.distant || 'CRISP' },
  ];
  const rowH = Math.max(28, Math.round(cap * 2.7));
  const fieldPadY = Math.round(cap * 0.5);
  const fieldMargin = Math.round(cap * 0.7);
  const fieldMarginX = Math.round(cap * 1.0);
  const noteH = Math.max(18, Math.round(cap * 1.5));
  const fieldH = rowH * rows.length + fieldPadY * 2 + noteH;
  const dropH = fieldMargin * 2 + fieldH;
  const botFull = topY + dropH;
  const fieldX = x0 + fieldMarginX;
  const fieldW = w - fieldMarginX * 2;
  const fieldY = topY + fieldMargin;
  const panelBot = Math.round(topY + (botFull - topY) * eased);
  // The content is translated upward while the panel opens. Hit rectangles must ride
  // the same translation or a visible row and its tappable row occupy different places.
  const dy = panelBot - botFull;
  const items = [];

  ctx.save();
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.save();
  roundBottomRect(ctx, x0, topY, w, panelBot - topY, rad);
  ctx.clip();
  ctx.translate(0, panelBot - botFull);
  const fg = ctx.createLinearGradient(0, fieldY, 0, fieldY + fieldH);
  fg.addColorStop(0, P.panelTop);
  fg.addColorStop(1, P.panelBot);
  ctx.globalAlpha = eased * 0.72;
  ctx.fillStyle = MENU_VOID;
  ctx.fillRect(fieldX, fieldY, fieldW, fieldH);
  ctx.globalAlpha = eased * 0.6;
  ctx.fillStyle = fg;
  ctx.fillRect(fieldX, fieldY, fieldW, fieldH);
  ctx.globalAlpha = eased;
  ctx.strokeStyle = P.edgeDim;
  ctx.lineWidth = 1;
  ctx.strokeRect(fieldX + 0.5, fieldY + 0.5, fieldW - 1, fieldH - 1);

  const padX = Math.round(cap * 1.0);
  let y0 = fieldY + fieldPadY;
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    const cy = Math.round(y0 + rowH / 2);
    const ty = cy - Math.round(cap / 2);
    drawText(ctx, row.label, fieldX + padX, ty, {
      scale: ts,
      color: P.labelActive,
      align: 'left',
      baseline: 'top',
      tracking: trk,
    });
    drawText(ctx, row.value, fieldX + fieldW - padX, ty, {
      scale: ts,
      color: P.accentBright,
      align: 'right',
      baseline: 'top',
      tracking: trk,
    });
    ctx.strokeStyle = P.divider;
    ctx.globalAlpha = eased * 0.4;
    ctx.beginPath();
    ctx.moveTo(fieldX + padX, y0 + rowH + 0.5);
    ctx.lineTo(fieldX + fieldW - padX, y0 + rowH + 0.5);
    ctx.stroke();
    ctx.globalAlpha = eased;
    items.push({ id: row.id, x: fieldX, y: y0 + dy, w: fieldW, h: rowH });
    y0 += rowH;
  }
  drawText(ctx, 'TAP A ROW TO CHANGE', fieldX + fieldW / 2, y0 + Math.round(noteH * 0.35), {
    scale: ts,
    color: P.edgeDim,
    align: 'center',
    baseline: 'top',
    tracking: 1,
  });
  ctx.restore();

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
  return { x: x0, y: topY, w, h: panelBot - topY, items };
}

/**
 * Inventory dropdown — the on-person stash in the SAME top-bar dropdown as the
 * settings menu (renderSettingsMenu): a full-width body growing down from the
 * visor bracket arms over a translucent inset field, side rails + a lit rounded
 * bottom edge, item rows (icon + name + xCount) sliding down + fading in. Read
 * only; the caller dismisses it on a tap. No hit rects to return.
 *
 * @param {object} cfg one profile of SURFACE_HUD_CFG
 * @param {{ progress?: number, items?: Array<{ id: string, qty: number }> }} [opts]
 */
export function renderInventoryDropdown(ctx, W, H, cfg, opts = {}) {
  const prog = opts.progress != null ? opts.progress : 1;
  if (prog <= 0.001) return null;
  const stash = opts.items || [];
  const P = PALETTE;
  const ts = cfg.labelScale || 1;
  const cap = GLYPH_H * ts;
  const pad = Math.max(8, Math.round(cfg.topPad || 14));
  const aw = Math.max(1, cfg.accentW || 1.5);
  const glow = cfg.glow != null ? cfg.glow : 1;
  const trk = 2;
  const eased = menuSmooth(menuClamp01(prog));
  const rad = 9;

  // align to the top-bar frame; grow from where the bracket arms end (mirrors the menu)
  const fl = Math.max(18, Math.round(cap * 2.0));
  const x0 = pad;
  const w = W - pad * 2;
  const topY = pad + fl;

  // one row per stash item; a single EMPTY row when nothing is carried
  const rowCount = stash.length || 1;
  const fieldMargin = Math.round(cap * 0.7);
  const fieldMarginX = Math.round(cap * 1.0);
  const rowH = Math.max(22, Math.round(cap * 2.1));
  const fieldPadY = Math.round(cap * 0.4);
  const fieldH = rowH * rowCount + fieldPadY * 2;
  const dropH = fieldMargin * 2 + fieldH;
  const botFull = topY + dropH;
  const fieldX = x0 + fieldMarginX;
  const fieldW = w - fieldMarginX * 2;
  const fieldY = topY + fieldMargin;
  const panelBot = Math.round(topY + (botFull - topY) * eased);

  ctx.save();
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  ctx.save();
  roundBottomRect(ctx, x0, topY, w, panelBot - topY, rad);
  ctx.clip();
  ctx.translate(0, panelBot - botFull);

  // translucent inset field (the margin shows the scene, so it does not read as a slab)
  const fg = ctx.createLinearGradient(0, fieldY, 0, fieldY + fieldH);
  fg.addColorStop(0, P.panelTop);
  fg.addColorStop(1, P.panelBot);
  ctx.globalAlpha = eased * 0.72;
  ctx.fillStyle = MENU_VOID;
  ctx.fillRect(fieldX, fieldY, fieldW, fieldH);
  ctx.globalAlpha = eased * 0.6;
  ctx.fillStyle = fg;
  ctx.fillRect(fieldX, fieldY, fieldW, fieldH);
  ctx.globalAlpha = eased;
  ctx.strokeStyle = P.edgeDim;
  ctx.lineWidth = 1;
  ctx.strokeRect(fieldX + 0.5, fieldY + 0.5, fieldW - 1, fieldH - 1);

  const ico = Math.round(cap * 1.25);
  const padX = Math.round(cap * 1.0);
  const gapIco = Math.round(cap * 0.9);
  let y0 = fieldY + fieldPadY;
  for (let i = 0; i < rowCount; i++) {
    const item = stash[i]; // undefined when the stash is empty
    const icy = Math.round(y0 + rowH / 2);
    const ty = icy - Math.round(cap / 2);
    if (!item) {
      drawText(ctx, 'EMPTY', fieldX + padX, ty, {
        scale: ts,
        color: P.edgeDim,
        align: 'left',
        baseline: 'top',
        tracking: trk,
      });
    } else {
      const it = getItem(item.id);
      drawItemIcon(ctx, item.id, fieldX + padX + ico / 2, icy, ico, P);
      drawText(ctx, (it && it.name) || item.id, fieldX + padX + ico + gapIco, ty, {
        scale: ts,
        color: P.labelActive,
        align: 'left',
        baseline: 'top',
        tracking: trk,
      });
      drawText(ctx, 'x' + item.qty, fieldX + fieldW - padX, ty, {
        scale: ts,
        color: P.accent,
        align: 'right',
        baseline: 'top',
        tracking: trk,
      });
    }
    if (i < rowCount - 1) {
      ctx.strokeStyle = P.divider;
      ctx.globalAlpha = eased * 0.4;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(fieldX + padX, y0 + rowH + 0.5);
      ctx.lineTo(fieldX + fieldW - padX, y0 + rowH + 0.5);
      ctx.stroke();
      ctx.globalAlpha = eased;
    }
    y0 += rowH;
  }
  ctx.restore();

  // frame: lit rounded bottom edge + side rails continuing the bracket arms down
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
  ctx.strokeStyle = P.edgeDim;
  ctx.lineWidth = 1;
  ctx.globalAlpha = eased;
  ctx.beginPath();
  ctx.moveTo(x0 + 0.5, topY);
  ctx.lineTo(x0 + 0.5, panelBot - rad);
  ctx.moveTo(x0 + w - 0.5, topY);
  ctx.lineTo(x0 + w - 0.5, panelBot - rad);
  ctx.stroke();
  ctx.globalAlpha = 1;
  ctx.restore();
  return { x: x0, y: topY, w, h: panelBot - topY };
}

// ── Exit confirm: a centered modal asking to confirm TAKE OFF (leave the surface, return to orbit).
//    Mirrors the amber HUD. Returns the CONFIRM / CANCEL hit rects in buffer space for the scene's
//    tap routing (same coordinate space as the settings-menu rects). ──
/**
 * The surface's confirm modal. Generalised 2026-07-23 from the TAKE OFF-only version: the
 * panel, the scrim, the slide, the two buttons and the returned hit rects were already
 * generic and only the two strings were not, so the wreck-claim confirmation reuses it rather
 * than shipping a second near-identical renderer to drift out of step with this one.
 *
 * `opts.title` defaults to the original TAKE OFF wording; `opts.subtitle` is the consequence
 * line, fitted to the panel (see below).
 */
export function renderExitConfirm(ctx, W, H, cfg, opts = {}) {
  const prog = opts.progress != null ? opts.progress : 1;
  if (prog <= 0.001) return null;
  const P = PALETTE;
  const e = Math.min(1, Math.max(0, prog));
  const eased = e * e * (3 - 2 * e);
  const ts = cfg.labelScale || 1;

  ctx.save();
  // scrim over the whole frame
  ctx.globalAlpha = eased * 0.6;
  ctx.fillStyle = '#05060a';
  ctx.fillRect(0, 0, W, H);

  // centered panel (slides up a touch as it fades in)
  const pw = Math.min(300, Math.round(W * 0.8));
  const ph = Math.round(pw * 0.54);
  const px = Math.round((W - pw) / 2);
  const pad = Math.round(pw * 0.07);
  const slide = Math.round((1 - eased) * 10);
  const py = Math.round((H - ph) / 2) + slide;

  const grad = ctx.createLinearGradient(0, py, 0, py + ph);
  grad.addColorStop(0, P.panelTop);
  grad.addColorStop(1, P.panelBot);
  ctx.globalAlpha = eased * 0.97;
  ctx.fillStyle = '#0a0806';
  ctx.fillRect(px, py, pw, ph);
  ctx.globalAlpha = eased * 0.92;
  ctx.fillStyle = grad;
  ctx.fillRect(px, py, pw, ph);
  ctx.globalAlpha = eased;
  ctx.strokeStyle = P.edge;
  ctx.lineWidth = 1.5;
  ctx.strokeRect(px + 0.5, py + 0.5, pw - 1, ph - 1);
  ctx.globalAlpha = eased * 0.5;
  ctx.strokeStyle = P.edgeDim;
  ctx.lineWidth = 1;
  ctx.strokeRect(px + 3.5, py + 3.5, pw - 7, ph - 7);

  // title + subtitle
  ctx.globalAlpha = eased;
  const titleScale = ts + 1;
  const title = opts.title || 'TAKE OFF';
  const subtitle = opts.subtitle || 'RETURN TO ORBIT';
  drawText(ctx, title, px + pw / 2, py + Math.round(ph * 0.2), {
    scale: titleScale,
    tracking: 2,
    color: P.accentBright,
    align: 'center',
  });
  // THE SUBTITLE IS FITTED, NOT ASSUMED. It was a fixed string when only TAKE OFF used this;
  // the wreck confirmation puts a MORPH NAME in it, and those come from a generated pool --
  // 'MK-88 JUGGERNAUT' renders 250px at labelScale 2 against 258px of inner panel. Eight
  // pixels is not a margin, it is a coincidence waiting on the next name. Step the scale down
  // until it fits. 'RETURN TO ORBIT' measures 178px and is untouched by this.
  const innerW = pw - pad * 2;
  let subScale = ts;
  while (subScale > 1 && measureText(subtitle, { scale: subScale, tracking: 1 }).w > innerW)
    subScale -= 1;
  drawText(ctx, subtitle, px + pw / 2, py + Math.round(ph * 0.2) + GLYPH_H * titleScale + 8, {
    scale: subScale,
    tracking: 1,
    color: P.label,
    align: 'center',
  });

  // buttons: CANCEL (dim) | CONFIRM (amber)
  const bh = Math.max(44, Math.round(ph * 0.26));
  const bw = Math.round((pw - pad * 3) / 2);
  const byB = py + ph - pad - bh;
  const cancel = { x: px + pad, y: byB, w: bw, h: bh };
  const confirm = { x: px + pad * 2 + bw, y: byB, w: bw, h: bh };

  ctx.globalAlpha = eased * 0.85;
  ctx.fillStyle = '#0c0904';
  ctx.fillRect(cancel.x, cancel.y, cancel.w, cancel.h);
  ctx.globalAlpha = eased;
  ctx.strokeStyle = P.edgeDim;
  ctx.lineWidth = 1.5;
  ctx.strokeRect(cancel.x + 0.5, cancel.y + 0.5, cancel.w - 1, cancel.h - 1);
  drawText(ctx, 'CANCEL', cancel.x + cancel.w / 2, cancel.y + cancel.h / 2 - (GLYPH_H * ts) / 2, {
    scale: ts,
    tracking: 1,
    color: P.label,
    align: 'center',
  });

  ctx.globalAlpha = eased * 0.2;
  ctx.fillStyle = P.accent;
  ctx.fillRect(confirm.x, confirm.y, confirm.w, confirm.h);
  ctx.globalAlpha = eased;
  ctx.strokeStyle = P.accentBright;
  ctx.lineWidth = 1.5;
  ctx.strokeRect(confirm.x + 0.5, confirm.y + 0.5, confirm.w - 1, confirm.h - 1);
  drawText(
    ctx,
    'CONFIRM',
    confirm.x + confirm.w / 2,
    confirm.y + confirm.h / 2 - (GLYPH_H * ts) / 2,
    { scale: ts, tracking: 1, color: P.accentBright, align: 'center' },
  );

  ctx.restore();
  return { confirm, cancel };
}
