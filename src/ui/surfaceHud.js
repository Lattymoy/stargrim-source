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
 * @param {{ name?: string, type?: string, hazard?: { level: number, label: string } }} info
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
  const hz = (info && info.hazard) || { level: 0, label: HAZARD_LABELS[0] };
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

  // right group: hazard pips + LABEL, right-aligned to the right bracket inset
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

// ── morph-toggle glyph: a crafted exit/enter sign in the weapon-icon silhouette
//    style. A ball-and-segment figure striding through a detailed hatch frame
//    (posts, lintel, chunky threshold, depth bevel, corner bolts). EXIT = figure
//    out of the hatch; ENTER = figure into it. ──
function gSeg(c, A, B, w) {
  const ax = A[0],
    ay = A[1],
    bx = B[0],
    by = B[1];
  const dx = bx - ax,
    dy = by - ay,
    L = Math.hypot(dx, dy) || 1,
    px = (-dy / L) * (w / 2),
    py = (dx / L) * (w / 2);
  c.beginPath();
  c.moveTo(ax + px, ay + py);
  c.lineTo(bx + px, by + py);
  c.lineTo(bx - px, by - py);
  c.lineTo(ax - px, ay - py);
  c.closePath();
  c.fill();
}
function gBall(c, A, r) {
  c.beginPath();
  c.arc(A[0], A[1], r, 0, Math.PI * 2);
  c.fill();
}
function gRunner(c, cx, cy, R, main) {
  c.save();
  c.translate(cx, cy);
  c.scale(R, R);
  c.fillStyle = main;
  const J = {
    pel: [0, 0.02],
    nk: [0.05, -0.42],
    hd: [0.09, -0.62],
    fSh: [0.05, -0.4],
    fEl: [0.27, -0.24],
    fHa: [0.33, -0.04],
    rSh: [0.02, -0.4],
    rEl: [-0.16, -0.27],
    rHa: [-0.27, -0.42],
    fHip: [0.02, 0.02],
    fKn: [0.2, 0.24],
    fFt: [0.13, 0.47],
    rHip: [-0.02, 0.02],
    rKn: [-0.15, 0.2],
    rFt: [-0.3, 0.36],
  };
  const wL = 0.11,
    wT = 0.15,
    jr = 0.065;
  gSeg(c, J.rSh, J.rEl, wL);
  gSeg(c, J.rEl, J.rHa, wL * 0.85);
  gBall(c, J.rEl, jr);
  gBall(c, J.rHa, jr * 0.8);
  gSeg(c, J.rHip, J.rKn, wL * 1.1);
  gSeg(c, J.rKn, J.rFt, wL);
  gBall(c, J.rKn, jr);
  gBall(c, J.rFt, jr * 0.85);
  gSeg(c, J.pel, J.nk, wT);
  gBall(c, J.nk, jr * 1.1);
  gBall(c, J.pel, jr * 1.2);
  gBall(c, J.hd, 0.15);
  gSeg(c, J.fSh, J.fEl, wL);
  gSeg(c, J.fEl, J.fHa, wL * 0.85);
  gBall(c, J.fEl, jr);
  gBall(c, J.fHa, jr * 0.8);
  gSeg(c, J.fHip, J.fKn, wL * 1.1);
  gSeg(c, J.fKn, J.fFt, wL);
  gBall(c, J.fKn, jr);
  gBall(c, J.fFt, jr * 0.85);
  c.restore();
}
function gHatch(c, dcx, cy, R, main, bevel, ink, bolt) {
  const dh = R * 0.82,
    hw = R * 0.42,
    fr = R * 0.13,
    top = cy - dh,
    bot = cy + dh,
    L = dcx - hw,
    Rt = dcx + hw;
  c.fillStyle = main;
  c.fillRect(L - fr, top - fr, fr, 2 * dh + 2 * fr);
  c.fillRect(Rt, top - fr, fr, 2 * dh + 2 * fr);
  c.fillRect(L - fr, top - fr, 2 * hw + 2 * fr, fr);
  c.fillRect(L - fr, bot, 2 * hw + 2 * fr, fr * 1.25);
  c.fillStyle = ink;
  c.fillRect(L, top, 2 * hw, 2 * dh);
  c.fillStyle = bevel;
  c.fillRect(L, top, R * 0.05, 2 * dh);
  c.fillStyle = bolt;
  const bs = fr * 0.62;
  const corners = [
    [L - fr * 0.78, top - fr * 0.78],
    [Rt + fr * 0.16, top - fr * 0.78],
    [L - fr * 0.78, bot + fr * 0.2],
    [Rt + fr * 0.16, bot + fr * 0.2],
  ];
  for (const [bx, by] of corners) c.fillRect(bx, by, bs, bs);
}
function drawToggleGlyph(c, into, cx, cy, Rbtn, P) {
  const g = Rbtn * 0.66; // fit the crafted glyph inside the button ring
  const main = P.accentBright,
    bevel = P.accent,
    ink = '#160f04',
    bolt = '#ffe7b0';
  const side = into ? 1 : -1;
  gHatch(c, cx + side * g * 0.6, cy, g, main, bevel, ink, bolt);
  gRunner(c, cx + (into ? -g * 0.22 : g * 0.18), cy + g * 0.06, g * 0.74, main);
}

/**
 * Action button (bottom-right). Dual purpose:
 *  - in combat: a charge meter that fills as the player lands hits; a fire core
 *    sits in the middle and the rim glows when the charge is full (ready).
 *  - out of combat: the morph toggle (a figure / vehicle glyph, no charge ring).
 * The fill level and mode are caller-supplied; wiring hits -> charge and taps ->
 * fire / open-inventory lives with the combat + inventory systems.
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {object} cfg one profile of SURFACE_HUD_CFG
 * @param {number} cx button center x
 * @param {number} cy button center y
 * @param {{ mode?: 'combat' | 'idle', charge?: number, weapon?: string, onFoot?: boolean }} opts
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
  } else {
    // out of combat: the morph toggle, a crafted exit/enter sign (a figure passing
    // through a hatch). On foot you ENTER the morph; in the morph you EXIT.
    ctx.globalAlpha = baseA;
    drawToggleGlyph(ctx, !!(opts && opts.onFoot), cx, cy, R, P);
  }
  ctx.globalAlpha = 1;
}

// ── Settings menu: the top bar expanding downward (mirrors the descend panel) ──
// Shares the top-bar frame — the bracket arms continue down as side rails to a
// lit rounded bottom edge; the body grows from the arms over a dark scrim with
// the rows sliding down + fading in. No top edge: the top bar is the top.

const MENU_ITEMS = [
  { id: 'inventory', label: 'INVENTORY' },
  { id: 'settings', label: 'SETTINGS', deferred: true },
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
