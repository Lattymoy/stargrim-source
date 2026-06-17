// ─────────────────────────────────────────────────────────────
// Surface scene HUD (amber)
//
// The surface scene's own HUD, in the same amber language as the cockpit HUD
// (it reuses cockpitHud's PALETTE and the Techno pixel font). Built one
// component at a time, tuned in the Surface tab of prototypes/cockpit-hud.html:
//   1. TOP BAR  - body NAME / TYPE / HAZARD, tappable (opens a settings dropdown).
//   2. JOYSTICK - a transparent floating stick visual (input already exists).
//   3. CHARGE   - a bottom-right charge-up attack circle.
//
// This file currently holds component 1. Pure render helpers: the caller supplies
// the data and the per-frame config; nothing here owns state.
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
  temperate: 0,
  barren: 1,
  rocky: 1,
  ice: 2,
  scorched: 3,
  lava: 3,
  gas: 4,
  gas_giant: 4,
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
  ctx.beginPath();
  ctx.moveTo(x, y + sy * len);
  ctx.lineTo(x, y);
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

/**
 * Action button (bottom-right). Dual purpose:
 *  - in combat: a charge meter that fills as the player lands hits; a fire core
 *    sits in the middle and the rim glows when the charge is full (ready).
 *  - out of combat: the inventory button (a grid glyph, no charge ring).
 * The fill level and mode are caller-supplied; wiring hits -> charge and taps ->
 * fire / open-inventory lives with the combat + inventory systems.
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {object} cfg one profile of SURFACE_HUD_CFG
 * @param {number} cx button center x
 * @param {number} cy button center y
 * @param {{ mode?: 'combat' | 'idle', charge?: number, weapon?: string }} opts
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
    // inventory glyph: 2x2 grid
    const q = R * 0.32;
    const off = (q + R * 0.12) / 2;
    ctx.globalAlpha = baseA;
    ctx.fillStyle = P.accentBright;
    for (const sx of [-1, 1]) {
      for (const sy of [-1, 1]) {
        ctx.fillRect(cx + sx * off - q / 2, cy + sy * off - q / 2, q, q);
      }
    }
  }
  ctx.globalAlpha = 1;
}
