// ─────────────────────────────────────────────────────────────
// Starfarer weapons — procedural weapon sprites + the full wield stance.
//
// Ported from the weapon-stance prototype in full:
//   - weapon sprites (pistol / rifle / machete)
//   - holster placement (thigh sidearm, back long-gun + blade)
//   - in-hand WIELD stance: IK arms reach the grip (+ support hand on the rifle's
//     foregrip / machete guard), z-ordered against the body, idle + walk
//   - ACTION layer: gun fire + recoil + muzzle flash + ejected brass casings;
//     reload choreography (support hand fetches a mag, old mag drops); three
//     melee swings (slash / thrust / overhead) with a blade trail.
//
// Triggers: fireWeapon(), reloadWeapon(), attackMelee(i). drawWieldStance() reads
// the action state each frame.
// ─────────────────────────────────────────────────────────────

import {
  getCtx,
  getOrigin,
  getFacing,
  resolveJoints,
  solveArm,
  REST,
  IDLE_PARTS,
  drawRiggedPart,
  drawPack,
  drawHeadAssembled,
  drawWalkLegsHalf,
  packAnchor,
  PACK_TUNE,
  userPalette,
  recolor,
} from '../crew-rig.mjs';
import { Sfx } from './synth.js';

const GUN = {
  EDGE: '#1c1f26',
  BODY: '#3a404b',
  LIT: '#5a6272',
  GRIP: '#282d36',
  GRIPD: '#1f232b',
  DET: '#131519',
  GUARD: '#30353f',
};
const BLADE = {
  STEEL: '#aeb7c4',
  EDGE: '#e9eef6',
  SPINE: '#69707d',
  GUARD: '#33373f',
  GRIP: '#5a3f2a',
  GRIPD: '#362517',
};

const PISTOL = {
  grip: [-1, -1],
  muzzle: [5, 0],
  magwell: [-1, -4],
  gripAngle: -10,
  beam: { type: 'bolt' },
  runs: [
    { y: 1, x: -2, w: 7, c: GUN.EDGE },
    { y: 0, x: -2, w: 1, c: GUN.EDGE },
    { y: 0, x: -1, w: 1, c: GUN.LIT },
    { y: 0, x: 0, w: 5, c: GUN.BODY },
    { y: 0, x: 5, w: 1, c: GUN.DET },
    { y: -1, x: -2, w: 1, c: GUN.EDGE },
    { y: -1, x: -1, w: 2, c: GUN.BODY },
    { y: -2, x: -2, w: 1, c: GUN.EDGE },
    { y: -2, x: -1, w: 1, c: GUN.GRIP },
    { y: -2, x: 0, w: 1, c: GUN.GRIPD },
    { y: -3, x: -2, w: 1, c: GUN.EDGE },
    { y: -3, x: -1, w: 1, c: GUN.GRIP },
    { y: -4, x: -1, w: 1, c: GUN.EDGE, mag: true },
  ],
};

const RIFLE = {
  grip: [-0.5, -1],
  foreGrip: [4.5, 0.5],
  muzzle: [10, 0],
  magwell: [1.5, -3],
  gripAngle: -90,
  beam: { type: 'beam', dur: 0.32 },
  runs: [
    { y: 1, x: -3, w: 14, c: GUN.EDGE },
    { y: 0, x: -3, w: 1, c: GUN.GRIP },
    { y: 0, x: -2, w: 1, c: GUN.LIT },
    { y: 0, x: -1, w: 4, c: GUN.BODY },
    { y: 0, x: 3, w: 4, c: GUN.BODY },
    { y: 0, x: 7, w: 3, c: GUN.BODY },
    { y: 0, x: 10, w: 1, c: GUN.DET },
    { y: 2, x: 7, w: 1, c: GUN.BODY },
    { y: -1, x: -1, w: 2, c: GUN.GRIP },
    { y: -2, x: -1, w: 2, c: GUN.GRIPD },
    { y: -1, x: 1, w: 2, c: GUN.BODY, mag: true },
    { y: -2, x: 1, w: 2, c: GUN.GRIP, mag: true },
    { y: -3, x: 1, w: 2, c: GUN.GRIPD, mag: true },
  ],
};

const MACHETE = {
  melee: true,
  oneHand: true,
  grip: [0, 0],
  tip: [10, 0],
  gripAngle: 0,
  runs: [
    { y: 0, x: -3, w: 1, c: BLADE.GRIPD },
    { y: 0, x: -2, w: 2, c: BLADE.GRIP },
    { y: -1, x: -2, w: 2, c: BLADE.GRIPD },
    { y: 1, x: 0, w: 1, c: BLADE.GUARD },
    { y: 0, x: 0, w: 1, c: BLADE.GUARD },
    { y: -1, x: 0, w: 1, c: BLADE.GUARD },
    { y: 1, x: 1, w: 8, c: BLADE.SPINE },
    { y: 0, x: 1, w: 9, c: BLADE.STEEL },
    { y: -1, x: 1, w: 8, c: BLADE.EDGE },
    { y: 0, x: 10, w: 1, c: BLADE.EDGE },
    { y: 1, x: 9, w: 1, c: BLADE.STEEL },
  ],
};

const MANTIS = {
  grip: [0, 0],
  muzzle: [4, 0.5],
  gripAngle: 0,
  beam: { type: 'bolt' },
  ammoMax: 12,
  rof: 'semi',
  reloadStyle: 'vent',
  plasma: true,
  oneHand: true,
  runs: [
    // back handle (held in the fist)
    { y: 2, x: -1, w: 1, c: GUN.EDGE },
    { y: 2, x: 0, w: 1, c: GUN.LIT },
    { y: 1, x: -1, w: 1, c: GUN.EDGE },
    { y: 1, x: 0, w: 1, c: GUN.LIT },
    { y: 0, x: -1, w: 1, c: GUN.EDGE },
    { y: 0, x: 0, w: 1, c: GUN.GRIP },
    { y: -1, x: -1, w: 1, c: GUN.EDGE },
    { y: -1, x: 0, w: 1, c: GUN.GRIPD },
    // forward arms forming the open U
    { y: 2, x: 1, w: 5, c: GUN.BODY },
    { y: 2, x: 6, w: 1, c: GUN.LIT },
    { y: -1, x: 1, w: 5, c: GUN.BODY },
    { y: -1, x: 6, w: 1, c: GUN.LIT },
    // throat back wall joining the arms
    { y: 1, x: 1, w: 1, c: GUN.BODY },
    { y: 0, x: 1, w: 1, c: GUN.BODY },
    // plasma cradled in the mouth (coloured live by ammo heat + pulse)
    { y: 1, x: 2, w: 1, pl: 'core' },
    { y: 1, x: 3, w: 1, pl: 'hot' },
    { y: 1, x: 4, w: 1, pl: 'mid' },
    { y: 1, x: 5, w: 1, pl: 'glow' },
    { y: 0, x: 2, w: 1, pl: 'hot' },
    { y: 0, x: 3, w: 1, pl: 'mid' },
    { y: 0, x: 4, w: 1, pl: 'glow' },
    { y: 0, x: 5, w: 1, pl: 'glow' },
    { y: 1, x: 6, w: 1, pl: 'mid' },
  ],
};

export const WEAPONS = { pistol: PISTOL, rifle: RIFLE, machete: MACHETE, mantis: MANTIS };

export const WEAPON_LIST = [
  { id: 'none', label: 'None' },
  { id: 'pistol', label: 'Pistol' },
  { id: 'mantis', label: 'Mantis' },
  { id: 'rifle', label: 'Rifle' },
  { id: 'machete', label: 'Machete' },
];

export const MELEE_ATTACK_LIST = [
  { i: 0, label: 'Slash' },
  { i: 1, label: 'Thrust' },
  { i: 2, label: 'Overhead' },
];

export const TUNING = {
  pistol: {
    gunHandX: 10.25,
    gunHandY: 12.5,
    gunShoulderDX: -3.5,
    gunShoulderDY: -1,
    gunElbowDir: -1,
    armLen: 1.2,
    supHandX: 6,
    supHandY: 12.25,
    supShoulderDX: 0.75,
    supShoulderDY: 0,
    supElbowDir: -1,
    aimDeg: 0,
    gripOffX: 0,
    gripOffY: 0.5,
    weaponScale: 1,
    recoilBack: 2.75,
    recoilClimb: 24,
    recoilDur: 0.18,
  },
  rifle: {
    gunHandX: 2.25,
    gunHandY: 11.5,
    gunShoulderDX: -3.25,
    gunShoulderDY: -1,
    gunElbowDir: -1,
    armLen: 1,
    supHandX: 6.75,
    supHandY: 12.25,
    supShoulderDX: 3.75,
    supShoulderDY: -1.25,
    supElbowDir: -1,
    aimDeg: 0,
    gripOffX: 0,
    gripOffY: 0.25,
    weaponScale: 1,
    recoilBack: 2.5,
    recoilClimb: 8,
    recoilDur: 0.16,
  },
  machete: {
    gunHandX: 7,
    gunHandY: 9.25,
    gunShoulderDX: -3.25,
    gunShoulderDY: -2.25,
    gunElbowDir: -1,
    armLen: 1.25,
    supHandX: 6.75,
    supHandY: 8.5,
    supShoulderDX: 1.5,
    supShoulderDY: 0.25,
    supElbowDir: 1,
    readyAngle: 91,
    gripOffX: 0.5,
    gripOffY: 1.25,
    weaponScale: 0.8,
  },
  mantis: {
    gunHandX: 2.75,
    gunHandY: 11.75,
    gunShoulderDX: -0.75,
    gunShoulderDY: -1.25,
    gunElbowDir: -1,
    armLen: 1.15,
    supHandX: 6,
    supHandY: 12.25,
    supShoulderDX: 0.75,
    supShoulderDY: 0,
    supElbowDir: -1,
    aimDeg: 0,
    gripOffX: 1,
    gripOffY: -0.25,
    weaponScale: 0.7,
    recoilBack: 1.75,
    recoilClimb: 16,
    recoilDur: 0.16,
  },
};

// ── arm palette derived from the live rig palette ──
function shadeHex(hex, f) {
  const n = parseInt(hex.slice(1), 16);
  const r = Math.min(255, Math.round(((n >> 16) & 255) * f));
  const g = Math.min(255, Math.round(((n >> 8) & 255) * f));
  const b = Math.min(255, Math.round((n & 255) * f));
  return '#' + ((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1);
}
let SKIN, SLEEVE;
function refreshArmPalette() {
  // Outfit glove/gauntlet ramp: the rig remaps hand/forearm skin into a material ramp
  // (4 tones, dark->light) by luminance. Mirror that here so the wield arm's forearm +
  // hand pick up the suit/glove material instead of bare skin. Upper arm = sleeve (shirt
  // base) is already outfit-aware. No ramp (no outfit) -> shaded real skin.
  const ramp = userPalette.skin.ramp;
  if (ramp && ramp.length >= 4) {
    SKIN = { TOP: ramp[3], MID: ramp[2], BOT: ramp[1] };
  } else {
    const skin = userPalette.skin.base;
    SKIN = { TOP: shadeHex(skin, 1.1), MID: skin, BOT: shadeHex(skin, 0.82) };
  }
  const shirt = userPalette.shirt.base;
  SLEEVE = { TOP: shadeHex(shirt, 1.35), MID: shirt, BOT: shadeHex(shirt, 0.75) };
}

function worldPx(ctx, wx, wy, color, z) {
  ctx.fillStyle = color;
  ctx.fillRect(Math.floor(wx * z), Math.floor(-(wy + 1) * z), Math.ceil(z), Math.ceil(z));
}
function withRigTransform(fn) {
  const ctx = getCtx();
  const { x: OX, y: OY } = getOrigin();
  ctx.save();
  ctx.translate(Math.floor(OX), Math.floor(OY));
  ctx.scale(getFacing(), 1);
  fn(ctx);
  ctx.restore();
}

function drawLimb(ctx, ax, ay, bx, by, halfW, colorFn, z) {
  const dx = bx - ax,
    dy = by - ay;
  const len = Math.hypot(dx, dy) || 1e-6;
  const nx = -dy / len,
    ny = dx / len;
  const steps = Math.max(1, Math.ceil(len * 2.2));
  const cells = new Map();
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const cx = ax + dx * t,
      cy = ay + dy * t;
    const pal = colorFn(t);
    for (let w = halfW; w >= -halfW; w--) {
      const wx = Math.round(cx + nx * w);
      const wy = Math.round(cy + ny * w);
      const key = wx + ',' + wy;
      if (cells.has(key)) continue;
      const col = w === halfW ? pal.TOP : w === -halfW ? pal.BOT : pal.MID;
      cells.set(key, col);
    }
  }
  for (const [key, col] of cells) {
    const [wx, wy] = key.split(',').map(Number);
    worldPx(ctx, wx, wy, col, z);
  }
}
function drawArmLimbs(shoulder, elbow, hand, z) {
  withRigTransform((ctx) => {
    drawLimb(
      ctx,
      shoulder.x,
      shoulder.y,
      elbow.x,
      elbow.y,
      1,
      (t) => (t < 0.45 ? SLEEVE : SKIN),
      z,
    );
    drawLimb(ctx, elbow.x, elbow.y, hand.x, hand.y, 1, () => SKIN, z);
  });
}
function drawArmUpper(shoulder, elbow, z) {
  withRigTransform((ctx) => {
    drawLimb(
      ctx,
      shoulder.x,
      shoulder.y,
      elbow.x,
      elbow.y,
      1,
      (t) => (t < 0.45 ? SLEEVE : SKIN),
      z,
    );
  });
}
function drawArmForearm(elbow, hand, z) {
  withRigTransform((ctx) => {
    drawLimb(ctx, elbow.x, elbow.y, hand.x, hand.y, 1, () => SKIN, z);
  });
}
function drawHand(hand, z) {
  withRigTransform((ctx) => {
    for (let hx = 0; hx <= 1; hx++)
      for (let hy = 0; hy <= 1; hy++)
        worldPx(
          ctx,
          Math.round(hand.x) - 1 + hx,
          Math.round(hand.y) - 1 + hy,
          hy === 1 ? SKIN.TOP : SKIN.MID,
          z,
        );
  });
}
function drawWeaponArm(shoulder, elbow, hand, z) {
  drawArmLimbs(shoulder, elbow, hand, z);
  drawHand(hand, z);
}

function drawWeapon(weapon, gripWX, gripWY, aimDeg, scale, z, hideMag) {
  const a = (aimDeg * Math.PI) / 180;
  const ca = Math.cos(a),
    sa = Math.sin(a);
  const [gx, gy] = weapon.grip;
  withRigTransform((ctx) => {
    for (const run of weapon.runs) {
      if (hideMag && run.mag) continue;
      const col = run.pl ? activePlasma[run.pl] : run.c;
      for (let i = 0; i < run.w; i++) {
        const lx = (run.x + i - gx) * scale;
        const ly = (run.y - gy) * scale;
        const rx = lx * ca - ly * sa;
        const ry = lx * sa + ly * ca;
        worldPx(ctx, Math.round(gripWX + rx), Math.round(gripWY + ry), col, z);
      }
    }
  });
}

const TORSO_LEFT = {};
for (const r of IDLE_PARTS.torso.runs) if (r.x === -1.5) TORSO_LEFT[r.y] = r;
function drawShirtWaistFill(j, z) {
  withRigTransform((ctx) => {
    for (const ry in TORSO_LEFT) {
      const col = recolor(TORSO_LEFT[ry]); // recolor so the fill matches the shirt/outfit
      if (col === null) continue;
      worldPx(ctx, j.shoulderMid.x - 2.5, Math.round(j.shoulderMid.y + Number(ry)), col, z);
    }
  });
}

// ── holsters ──
export const HOLSTERS = {
  pistol: { slot: 'firearm', anchor: 'pack', dx: -5, dy: -0.5, angle: 80, scale: 0.65, side: 1 },
  rifle: { slot: 'firearm', anchor: 'pack', dx: -5.25, dy: -1.75, angle: 87, scale: 1, side: 1 },
  mantis: { slot: 'firearm', anchor: 'pack', dx: -5.75, dy: -2, angle: 86, scale: 0.75, side: 1 },
  machete: {
    slot: 'melee',
    anchor: 'pack',
    dx: -6.75,
    dy: 4.25,
    angle: 270,
    scale: 0.65,
    side: -1,
  },
};
// The carried loadout: one firearm + one melee, both on the pack. null = carry every
// defined holster (back-compat default when no loadout has been set).
let loadout = null;
export function setLoadout(firearm, melee) {
  loadout = { firearm: firearm || null, melee: melee || null };
}
function carriedNames() {
  if (!loadout) return Object.keys(HOLSTERS);
  return [loadout.firearm, loadout.melee].filter((n) => n && HOLSTERS[n]);
}
function holsterPhase(h) {
  const FAC = getFacing();
  return h.side * FAC > 0 ? 'backNear' : 'backFar';
}
function drawCarryStack(j, pose, z, weaponId, walking) {
  // ONE definition of the carried-gear depth order, shared by every weapon stance.
  // The backpack body is the DEEPEST back layer; holstered weapons are strapped ON it
  // (drawn in front of the pack, never buried behind it); then legs; then near-side
  // holstered weapons in front of the legs. Tune carried-gear depth here.
  drawPack(j, pose, 'body');
  drawHolsterPhase(j, z, 'backFar', weaponId);
  if (walking) drawWalkLegsHalf(j, pose, 'front', true);
  else drawRiggedPart(IDLE_PARTS.legs, j.hipMid.x, j.hipMid.y, pose);
  drawHolsterPhase(j, z, 'backNear', weaponId);
}
function drawHolsterPhase(j, z, phase, wielded) {
  for (const name of carriedNames()) {
    if (name === wielded) continue;
    const h = HOLSTERS[name];
    if (holsterPhase(h) !== phase) continue;
    let bx, by;
    if (h.anchor === 'hip') {
      bx = j.hipMid.x;
      by = j.hipMid.y;
    } else {
      const a = packAnchor(j);
      bx = a.x + PACK_TUNE.dx;
      by = a.y + PACK_TUNE.dy;
    }
    drawWeapon(WEAPONS[name], bx + h.dx, by + h.dy, h.angle, h.scale, z, false);
  }
}

/** Carry all weapons holstered (no weapon in hand). slot filters draw phase. */
export function drawHolsters(pose, z, only) {
  const j = resolveJoints(pose);
  // `only` (a weapon name) limits the view to a single holstered weapon for tuning.
  const names = only ? (HOLSTERS[only] ? [only] : []) : carriedNames();
  for (const name of names) {
    const h = HOLSTERS[name];
    let bx, by;
    if (h.anchor === 'hip') {
      bx = j.hipMid.x;
      by = j.hipMid.y;
    } else {
      const a = packAnchor(j);
      bx = a.x + PACK_TUNE.dx;
      by = a.y + PACK_TUNE.dy;
    }
    drawWeapon(WEAPONS[name], bx + h.dx, by + h.dy, h.angle, h.scale, z, false);
  }
}

// ═══════════════ ACTION LAYER ═══════════════
let activeWeapon = 'none';
let fireTime = -999;
let groundScroll = 0;
let lastStanceT = 0;
const WALK_DRIFT = 7;
const FLOOR_Y = 0;
const CASING_G = -55;
// energy palette + projectile/beam state (replaces brass casings)
const ENERGY = { core: '#ffffff', hot: '#bdf3ff', mid: '#86e6f3', glow: '#23607f' };
const bolts = [];
const MAX_BOLTS = 24;
const BOLT_SPEED = 70; // world units / sec
const BOLT_LIFE = 0.6;
let lastMuzzle = { x: 0, y: 0, aim: 0 };

let meleeAttack = -1;
let meleeStart = -999;
const meleeTrail = [];
const TRAIL_LIFE = 0.13;
const MELEE_ATTACKS = [
  {
    name: 'slash',
    dur: 0.5,
    keys: [
      { t: 0.0, dx: 0, dy: 0, ang: 0 },
      { t: 0.2, dx: -3.5, dy: 4, ang: 15 },
      { t: 0.42, dx: 4, dy: -2, ang: -15 },
      { t: 0.55, dx: 4, dy: -3.5, ang: -25 },
      { t: 1.0, dx: 0, dy: 0, ang: 0 },
    ],
  },
  {
    name: 'thrust',
    dur: 0.42,
    keys: [
      { t: 0.0, dx: 0, dy: 0, ang: 0 },
      { t: 0.24, dx: -2, dy: 0.5, ang: -30 },
      { t: 0.4, dx: 4.5, dy: -0.5, ang: -50 },
      { t: 0.52, dx: 4.5, dy: -0.5, ang: -50 },
      { t: 1.0, dx: 0, dy: 0, ang: 0 },
    ],
  },
  {
    name: 'overhead',
    dur: 0.56,
    keys: [
      { t: 0.0, dx: 0, dy: 0, ang: 0 },
      { t: 0.26, dx: -2, dy: 5, ang: 30 },
      { t: 0.48, dx: 4, dy: -3, ang: -30 },
      { t: 0.6, dx: 4, dy: -3.5, ang: -45 },
      { t: 1.0, dx: 0, dy: 0, ang: 0 },
    ],
  },
];

let reloading = false;
let reloadStart = -999;
let magDropped = false;
const RELEASE_T = 0.08;
const RELOAD = {
  pistol: {
    dur: 1.0,
    seatT: 0.72,
    keys: [
      { t: 0.0, dx: 0, dy: 0, mag: 0 },
      { t: 0.18, dx: -2, dy: -6, mag: 0 },
      { t: 0.3, dx: -2, dy: -6, mag: 1 },
      { t: 0.52, dx: 3.5, dy: -3, mag: 1 },
      { t: 0.64, dx: 3.5, dy: -1.25, mag: 1 },
      { t: 0.72, dx: 3.5, dy: -1.25, mag: 0 },
      { t: 1.0, dx: 0, dy: 0, mag: 0 },
    ],
  },
  rifle: {
    dur: 1.1,
    seatT: 0.74,
    keys: [
      { t: 0.0, dx: 0, dy: 0, mag: 0 },
      { t: 0.18, dx: -3, dy: -6, mag: 0 },
      { t: 0.32, dx: -3, dy: -6, mag: 1 },
      { t: 0.54, dx: -3, dy: -3, mag: 1 },
      { t: 0.66, dx: -3, dy: -1.6, mag: 1 },
      { t: 0.74, dx: -3, dy: -1.6, mag: 0 },
      { t: 1.0, dx: 0, dy: 0, mag: 0 },
    ],
  },
  mantis: { dur: 0.9, seatT: 0.5, style: 'vent' },
};

// energy charge cell (glowing) swapped in on reload, and a spent/dead cell ejected out
const CELL_PX = [
  { dx: -0.5, dy: 1.5, c: '#9aa6b2' }, // metal top contact
  { dx: 0.5, dy: 1.5, c: '#6b7480' },
  { dx: -0.5, dy: 0.5, c: '#bdf3ff' }, // glowing energy window
  { dx: 0.5, dy: 0.5, c: '#86e6f3' },
  { dx: -0.5, dy: -0.5, c: '#86e6f3' },
  { dx: 0.5, dy: -0.5, c: '#23607f' },
  { dx: -0.5, dy: -1.5, c: '#2b3039' }, // base casing
  { dx: 0.5, dy: -1.5, c: '#1b1f26' },
];
const SPENT_PX = [
  { dx: -0.5, dy: 1.5, c: '#6b7480' },
  { dx: 0.5, dy: 1.5, c: '#4a525c' },
  { dx: -0.5, dy: 0.5, c: '#3a4048' }, // dead window (drained)
  { dx: 0.5, dy: 0.5, c: '#2b3039' },
  { dx: -0.5, dy: -0.5, c: '#2b3039' },
  { dx: 0.5, dy: -0.5, c: '#1b1f26' },
  { dx: -0.5, dy: -1.5, c: '#1b1f26' },
  { dx: 0.5, dy: -1.5, c: '#161a20' },
];
const droppedMags = [];
const MAX_MAGS = 10;

// ── ammo + plasma heat (energy cells with a finite charge) ──
const ammoState = {};
function ammoMaxOf(id) {
  return WEAPONS[id] ? WEAPONS[id].ammoMax : undefined;
}
function getAmmo(id) {
  const m = ammoMaxOf(id);
  if (m == null) return Infinity;
  if (ammoState[id] == null) ammoState[id] = m;
  return ammoState[id];
}
export function weaponAmmo(id) {
  return { ammo: getAmmo(id), max: ammoMaxOf(id) };
}
const COOL_PLASMA = { core: '#dffaff', hot: '#bdf3ff', mid: '#86e6f3', glow: '#23607f' };
const WARM_PLASMA = { core: '#fff0d6', hot: '#ffd27a', mid: '#ff9e3d', glow: '#7a3d10' };
const HOT_PLASMA = { core: '#ffe0e0', hot: '#ff9b9b', mid: '#f04a4a', glow: '#6a1616' };
const VENT_PLASMA = { core: '#ffffff', hot: '#dffaff', mid: '#9fe9fa', glow: '#3fb6d4' };
const SPENT_PLASMA = { core: '#5a3636', hot: '#3e2626', mid: '#2a1c1c', glow: '#160d0d' };
let activePlasma = COOL_PLASMA;
function lerpHex(a, b, t) {
  const pa = parseInt(a.slice(1), 16),
    pb = parseInt(b.slice(1), 16);
  const ar = (pa >> 16) & 255,
    ag = (pa >> 8) & 255,
    ab = pa & 255;
  const br = (pb >> 16) & 255,
    bg = (pb >> 8) & 255,
    bb = pb & 255;
  const r = Math.round(ar + (br - ar) * t),
    g = Math.round(ag + (bg - ag) * t),
    bl = Math.round(ab + (bb - ab) * t);
  return '#' + ((1 << 24) | (r << 16) | (g << 8) | bl).toString(16).slice(1);
}
function lerpPlasma(A, B, t) {
  return {
    core: lerpHex(A.core, B.core, t),
    hot: lerpHex(A.hot, B.hot, t),
    mid: lerpHex(A.mid, B.mid, t),
    glow: lerpHex(A.glow, B.glow, t),
  };
}
// heat ramp by ammo: cool cyan (full) -> amber (mid) -> red (low) -> spent
function plasmaForAmmo(id, t) {
  const max = ammoMaxOf(id);
  if (max == null) return COOL_PLASMA;
  const a = getAmmo(id);
  if (a <= 0) return SPENT_PLASMA;
  const heat = Math.min(1, (max - a) / (max - 1));
  const base =
    heat < 0.5
      ? lerpPlasma(COOL_PLASMA, WARM_PLASMA, heat * 2)
      : lerpPlasma(WARM_PLASMA, HOT_PLASMA, (heat - 0.5) * 2);
  const pulse = 0.5 + 0.5 * Math.sin(t * 5.5);
  return {
    core: lerpHex(base.core, '#ffffff', 0.18 * pulse),
    hot: lerpHex(base.hot, '#ffffff', 0.12 * pulse),
    mid: base.mid,
    glow: base.glow,
  };
}
function drawPlasmaGlow(cx, cy, plasma, env, z) {
  const a = Math.max(0, Math.min(1, env));
  if (a <= 0.02) return;
  const rgba = (hex, al) => {
    const p = parseInt(hex.slice(1), 16);
    return `rgba(${(p >> 16) & 255},${(p >> 8) & 255},${p & 255},${(al * a).toFixed(3)})`;
  };
  withRigTransform((ctx) => {
    worldPx(ctx, Math.round(cx + 1), Math.round(cy), rgba(plasma.hot, 0.5), z);
    worldPx(ctx, Math.round(cx - 1), Math.round(cy), rgba(plasma.glow, 0.45), z);
    worldPx(ctx, Math.round(cx), Math.round(cy + 1), rgba(plasma.glow, 0.4), z);
    worldPx(ctx, Math.round(cx), Math.round(cy - 1), rgba(plasma.glow, 0.4), z);
    worldPx(ctx, Math.round(cx + 2), Math.round(cy), rgba(plasma.glow, 0.3), z);
  });
}

// ── triggers (called from UI) ──
export function fireWeapon() {
  const w = WEAPONS[activeWeapon];
  if (!w || w.melee || reloading) return;
  if (w.ammoMax != null) {
    if (getAmmo(activeWeapon) <= 0) return; // empty cell - vent to recharge
    ammoState[activeWeapon] = getAmmo(activeWeapon) - 1;
  }
  fireTime = Date.now() / 1000;
  if (w.beam && w.beam.type === 'beam') Sfx.beam(w.beam.dur);
  else Sfx.bolt();
  // Bolt weapons launch a forward-travelling energy bolt from the muzzle. Beam
  // weapons emit a sustained beam (drawn while firing) - nothing to spawn here.
  if (w.beam && w.beam.type === 'bolt') {
    const aR = (lastMuzzle.aim * Math.PI) / 180;
    bolts.push({
      spawnT: fireTime,
      ox: lastMuzzle.x,
      oy: lastMuzzle.y,
      vx: BOLT_SPEED * Math.cos(aR),
      vy: BOLT_SPEED * Math.sin(aR),
    });
    if (bolts.length > MAX_BOLTS) bolts.shift();
  }
}
export function reloadWeapon() {
  if (!WEAPONS[activeWeapon] || WEAPONS[activeWeapon].melee || reloading) return;
  reloading = true;
  reloadStart = Date.now() / 1000;
  magDropped = false;
  Sfx.reload();
}
export function attackMelee(i) {
  if (!WEAPONS[activeWeapon] || !WEAPONS[activeWeapon].melee) return;
  meleeAttack = i;
  meleeStart = Date.now() / 1000;
  Sfx.melee(i);
}

function reloadPose(t) {
  const rl = RELOAD[activeWeapon];
  if (!rl) return { dx: 0, dy: 0, mag: 0 };
  const p = (t - reloadStart) / rl.dur;
  if (p >= 1) {
    reloading = false;
    return { dx: 0, dy: 0, mag: 0 };
  }
  const k = rl.keys;
  let i = 0;
  while (i < k.length - 2 && p > k[i + 1].t) i++;
  const a = k[i],
    b = k[i + 1];
  const seg = b.t - a.t || 1;
  let f = (p - a.t) / seg;
  f = Math.max(0, Math.min(1, f));
  const e = f * f * (3 - 2 * f);
  return {
    dx: a.dx + (b.dx - a.dx) * e,
    dy: a.dy + (b.dy - a.dy) * e,
    mag: f < 0.5 ? a.mag : b.mag,
  };
}
function meleePose(t) {
  if (meleeAttack < 0) return { dx: 0, dy: 0, ang: 0 };
  const atk = MELEE_ATTACKS[meleeAttack];
  const p = (t - meleeStart) / atk.dur;
  if (p >= 1) {
    meleeAttack = -1;
    return { dx: 0, dy: 0, ang: 0 };
  }
  const k = atk.keys;
  let i = 0;
  while (i < k.length - 2 && p > k[i + 1].t) i++;
  const a = k[i],
    b = k[i + 1];
  const seg = b.t - a.t || 1;
  let f = (p - a.t) / seg;
  f = Math.max(0, Math.min(1, f));
  const e = f * f * (3 - 2 * f);
  return {
    dx: a.dx + (b.dx - a.dx) * e,
    dy: a.dy + (b.dy - a.dy) * e,
    ang: a.ang + (b.ang - a.ang) * e,
  };
}

function drawMuzzleGlow(mx, my, aimDeg, env, z) {
  const aR = (aimDeg * Math.PI) / 180,
    c = Math.cos(aR),
    s = Math.sin(aR);
  const a = Math.max(0, Math.min(1, env));
  const rg = (al) => `rgba(35,96,127,${(al * a).toFixed(3)})`;
  const rh = (al) => `rgba(189,243,255,${(al * a).toFixed(3)})`;
  withRigTransform((ctx) => {
    const px = (fx, fy, col) =>
      worldPx(ctx, Math.round(mx + (fx * c - fy * s)), Math.round(my + (fx * s + fy * c)), col, z);
    // hot core
    px(0, 0, ENERGY.core);
    px(1, 0, ENERGY.core);
    // inner bloom
    px(2, 0, rh(0.95));
    px(0, 1, rh(0.8));
    px(0, -1, rh(0.8));
    px(1, 1, rh(0.7));
    px(1, -1, rh(0.7));
    // outer halo (reach scales with env)
    if (a > 0.4) {
      px(3, 0, rg(0.85));
      px(2, 1, rg(0.6));
      px(2, -1, rg(0.6));
      px(-1, 0, rg(0.5));
      px(0, 2, rg(0.45));
      px(0, -2, rg(0.45));
    }
  });
}
function drawBolts(t, z) {
  while (bolts.length && t - bolts[0].spawnT > BOLT_LIFE) bolts.shift();
  withRigTransform((ctx) => {
    for (const b of bolts) {
      const tt = t - b.spawnT;
      if (tt < 0) continue;
      const bx = b.ox + b.vx * tt;
      const by = b.oy + b.vy * tt;
      const m = Math.hypot(b.vx, b.vy) || 1;
      const ux = b.vx / m,
        uy = b.vy / m;
      const nx = -uy,
        ny = ux;
      const pulse = 0.85 + 0.15 * Math.sin(tt * 60);
      // fading comet trail behind the head
      const trail = [
        { k: 0, c: ENERGY.core },
        { k: 1, c: ENERGY.hot },
        { k: 2, c: ENERGY.mid },
        { k: 3, c: `rgba(134,230,243,${(0.55 * pulse).toFixed(3)})` },
        { k: 4, c: 'rgba(35,96,127,0.40)' },
        { k: 5, c: 'rgba(35,96,127,0.22)' },
      ];
      for (const tr of trail)
        worldPx(ctx, Math.round(bx - ux * tr.k), Math.round(by - uy * tr.k), tr.c, z);
      // bright nose + lateral halo
      worldPx(ctx, Math.round(bx + ux), Math.round(by + uy), ENERGY.hot, z);
      const halo = `rgba(189,243,255,${(0.7 * pulse).toFixed(3)})`;
      worldPx(ctx, Math.round(bx + nx), Math.round(by + ny), halo, z);
      worldPx(ctx, Math.round(bx - nx), Math.round(by - ny), halo, z);
    }
  });
}
function drawBeam(mx, my, aimDeg, prog, z) {
  const aR = (aimDeg * Math.PI) / 180,
    c = Math.cos(aR),
    s = Math.sin(aR);
  const nx = -s,
    ny = c;
  const LEN = 64;
  const flick = 0.78 + 0.22 * Math.abs(Math.sin(prog * 40));
  withRigTransform((ctx) => {
    for (let d = 0; d <= LEN; d++) {
      const fall = Math.max(0, 1 - d / (LEN * 1.4)); // dim toward the far end
      const bx = mx + c * d,
        by = my + s * d;
      const ig = (0.55 * flick * fall).toFixed(3);
      const og = (0.28 * flick * fall).toFixed(3);
      if (d < LEN * 0.6) {
        worldPx(ctx, Math.round(bx + nx * 2), Math.round(by + ny * 2), `rgba(35,96,127,${og})`, z);
        worldPx(ctx, Math.round(bx - nx * 2), Math.round(by - ny * 2), `rgba(35,96,127,${og})`, z);
      }
      worldPx(ctx, Math.round(bx + nx), Math.round(by + ny), `rgba(134,230,243,${ig})`, z);
      worldPx(ctx, Math.round(bx - nx), Math.round(by - ny), `rgba(134,230,243,${ig})`, z);
      const core = d < LEN * 0.9 ? ENERGY.core : `rgba(255,255,255,${fall.toFixed(3)})`;
      worldPx(ctx, Math.round(bx), Math.round(by), core, z);
    }
    // muzzle bloom
    const bloom = `rgba(189,243,255,${(0.9 * flick).toFixed(3)})`;
    for (let d = -1; d <= 4; d++) {
      worldPx(ctx, Math.round(mx + c * d + nx), Math.round(my + s * d + ny), bloom, z);
      worldPx(ctx, Math.round(mx + c * d - nx), Math.round(my + s * d - ny), bloom, z);
    }
  });
}
function drawMeleeTrail(t, z) {
  if (meleeTrail.length < 2) return;
  withRigTransform((ctx) => {
    for (let i = 0; i < meleeTrail.length; i++) {
      const pnt = meleeTrail[i];
      const age = t - pnt.t;
      if (age > TRAIL_LIFE) continue;
      const a = 1 - age / TRAIL_LIFE;
      const col = `rgba(222,233,246,${(a * 0.6).toFixed(3)})`;
      worldPx(ctx, Math.round(pnt.x), Math.round(pnt.y), col, z);
      if (i < meleeTrail.length - 1) {
        const n = meleeTrail[i + 1];
        worldPx(ctx, Math.round((pnt.x + n.x) / 2), Math.round((pnt.y + n.y) / 2), col, z);
      }
    }
  });
}
function drawMagSprite(cx, cy, ang, z, spent = false) {
  const ca = Math.cos(ang),
    sa = Math.sin(ang);
  const pxset = spent ? SPENT_PX : CELL_PX;
  withRigTransform((ctx) => {
    for (const px of pxset)
      worldPx(
        ctx,
        Math.round(cx + (px.dx * ca - px.dy * sa)),
        Math.round(cy + (px.dx * sa + px.dy * ca)),
        px.c,
        z,
      );
    if (!spent) {
      // faint energy halo bleeding off the live cell
      worldPx(ctx, Math.round(cx), Math.round(cy + 2.5), 'rgba(134,230,243,0.45)', z);
      worldPx(ctx, Math.round(cx), Math.round(cy - 2.5), 'rgba(35,96,127,0.40)', z);
    }
  });
}
function drawVent(vx, vy, vp, z) {
  if (vp < 0 || vp >= 1) return;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const env = Math.sin(clamp(vp, 0, 1) * Math.PI); // overall intensity, peaks mid-vent
  const C = {
    white: [255, 255, 255],
    hot: [223, 250, 255],
    cyan: [134, 230, 243],
    mid: [92, 198, 214],
    glow: [35, 96, 127],
  };
  const seen = {};
  withRigTransform((ctx) => {
    const px = (x, y, col, a) => {
      if (a <= 0.05) return;
      const wx = Math.round(vx + x);
      const wy = Math.round(vy + y);
      const k = wx + ',' + wy;
      if (seen[k] && seen[k] >= a) return;
      seen[k] = a;
      const c = C[col];
      worldPx(ctx, wx, wy, `rgba(${c[0]},${c[1]},${c[2]},${Math.min(1, a).toFixed(3)})`, z);
    };
    // 1. core flash at the port (sharp, early)
    const flash = clamp(1 - vp / 0.3, 0, 1);
    if (flash > 0) {
      px(0, 0, 'white', 0.55 + 0.45 * flash);
      px(0, 1, 'white', 0.6 * flash);
      px(-1, 0, 'hot', 0.45 * flash);
      px(1, 0, 'hot', 0.45 * flash);
    }
    // 2. vent jets: a fan of 3 tapering plasma plumes (up-back / up / up-fwd)
    const jets = [
      [-0.6, 1.0, 3.2],
      [0.0, 1.0, 4.0],
      [0.65, 0.95, 3.0],
    ];
    for (const [dx, dy, baseLen] of jets) {
      const n = Math.hypot(dx, dy);
      const ux = dx / n,
        uy = dy / n;
      const len = baseLen * env;
      const steps = Math.max(1, Math.round(len * 2));
      const ppx = -uy,
        ppy = ux;
      for (let s = 1; s <= steps; s++) {
        const tt = s / steps;
        const bx = ux * len * tt,
          by = uy * len * tt;
        const col = tt < 0.28 ? 'white' : tt < 0.55 ? 'hot' : tt < 0.8 ? 'cyan' : 'mid';
        const al = (1 - tt * 0.85) * env;
        px(bx, by, col, al);
        if (tt < 0.5) {
          px(bx + ppx, by + ppy, tt < 0.4 ? 'cyan' : 'mid', al * 0.6);
          px(bx - ppx, by - ppy, tt < 0.4 ? 'cyan' : 'mid', al * 0.6);
        }
      }
    }
    // 3. ejected sparks: shoot along the fan, bright dot + short trail, arc + fall + cool
    const sparks = [
      [-0.7, 1.0, 3.0],
      [-0.2, 1.0, 4.2],
      [0.3, 1.0, 3.6],
      [0.7, 0.9, 2.8],
    ];
    sparks.forEach((spk, i) => {
      const [dx, dy, sp] = spk;
      const n = Math.hypot(dx, dy);
      const ux = dx / n,
        uy = dy / n;
      const life = clamp((vp - 0.1 - i * 0.06) / 0.55, 0, 1);
      if (life <= 0 || life >= 1) return;
      const d = sp * life;
      const grav = 2.8 * life * life;
      const x = ux * d,
        y = uy * d - grav + 0.6;
      const col = life < 0.35 ? 'white' : life < 0.65 ? 'cyan' : 'glow';
      const al = (1 - life) * 0.95;
      px(x, y, col, al);
      px(x - ux * 0.9, y - uy * 0.9 + grav * 0.4, 'mid', al * 0.45);
    });
    // 4. cooling wisps drift up + thin out (late)
    const wp = clamp((vp - 0.55) / 0.45, 0, 1);
    if (wp > 0) {
      const wal = (1 - wp) * 0.5;
      px(0, 3 + wp * 4, 'glow', wal);
      px(-1, 2 + wp * 4, 'glow', wal * 0.5);
      px(1, 4 + wp * 4, 'glow', wal * 0.5);
    }
  });
}
function drawMag(hx, hy, z) {
  drawMagSprite(hx, hy - 1.5, 0, z);
}
function spawnDroppedMag(ox, oy) {
  const vx = (Math.random() - 0.5) * 2;
  const vy = 0.5 + Math.random() * 1.5;
  const a = 0.5 * CASING_G,
    b = vy,
    cc = oy - FLOOR_Y;
  const tLand = (-b - Math.sqrt(b * b - 4 * a * cc)) / (2 * a);
  droppedMags.push({
    spawnT: Date.now() / 1000,
    ox,
    oy,
    vx,
    vy,
    tLand,
    xLand: ox + vx * tLand,
    spawnScroll: groundScroll,
    spinRate: (4 + Math.random() * 5) * (Math.random() < 0.5 ? -1 : 1),
    spinPhase: Math.random() * Math.PI * 2,
    restAng: Math.PI / 2 + (Math.random() - 0.5) * 0.5,
  });
  if (droppedMags.length > MAX_MAGS) droppedMags.shift();
}
function drawDroppedMags(t, z) {
  for (const m of droppedMags) {
    const tt = t - m.spawnT;
    if (tt < 0) continue;
    const shift = -(groundScroll - m.spawnScroll);
    let cx, cy, ang;
    if (tt < m.tLand) {
      cx = m.ox + m.vx * tt + shift;
      cy = m.oy + m.vy * tt + 0.5 * CASING_G * tt * tt;
      ang = m.spinPhase + m.spinRate * tt;
    } else {
      cx = m.xLand + shift;
      cy = FLOOR_Y + 0.5;
      ang = m.restAng;
    }
    drawMagSprite(cx, cy, ang, z, true);
  }
}

/**
 * Draw the character WIELDING a weapon — full stance + action layer.
 * Reads fire/reload/melee state set by the trigger functions.
 */
export function drawWieldStance(pose, weaponId, opts = {}) {
  const weapon = WEAPONS[weaponId];
  if (!weapon) return;
  activeWeapon = weaponId;
  const T = TUNING[weaponId];
  const walking = !!opts.walking;
  const t = Date.now() / 1000;
  refreshArmPalette();
  const dt = lastStanceT ? Math.min(t - lastStanceT, 0.1) : 0;
  lastStanceT = t;
  if (walking) groundScroll += WALK_DRIFT * dt;

  const j = resolveJoints(pose);
  const z = pose.zoom;
  const bob = walking ? j.shoulderMid.y - 13 : 0;
  const upper = REST.upperArm * T.armLen;
  const fore = REST.forearm * T.armLen;
  const gunBase = weapon.oneHand ? j.bShoulder : j.fShoulder;
  const gunSh = { x: gunBase.x + T.gunShoulderDX, y: gunBase.y + T.gunShoulderDY };
  const supSh = { x: j.bShoulder.x + T.supShoulderDX, y: j.bShoulder.y + T.supShoulderDY };

  if (weapon.melee) {
    const mp = meleePose(t);
    const gunArm = solveArm(
      gunSh.x,
      gunSh.y,
      T.gunHandX + mp.dx,
      T.gunHandY + bob + mp.dy,
      T.gunElbowDir,
      upper,
      fore,
    );
    const supArm = solveArm(
      supSh.x,
      supSh.y,
      T.supHandX - mp.dx * 0.5,
      T.supHandY + bob - mp.dy * 0.4,
      T.supElbowDir,
      upper,
      fore,
    );
    const gripWX = gunArm.hand.x + T.gripOffX;
    const gripWY = gunArm.hand.y + T.gripOffY;
    const faAng =
      (Math.atan2(gunArm.hand.y - gunArm.elbow.y, gunArm.hand.x - gunArm.elbow.x) * 180) / Math.PI;
    const weaponAngle = faAng + T.readyAngle + mp.ang;
    if (meleeAttack >= 0) {
      const waR = (weaponAngle * Math.PI) / 180;
      const wc = Math.cos(waR),
        ws = Math.sin(waR);
      const tdx = weapon.tip[0] - weapon.grip[0];
      const tdy = weapon.tip[1] - weapon.grip[1];
      meleeTrail.push({
        x: gripWX + (tdx * wc - tdy * ws) * T.weaponScale,
        y: gripWY + (tdx * ws + tdy * wc) * T.weaponScale,
        t,
      });
    }
    while (meleeTrail.length && t - meleeTrail[0].t > TRAIL_LIFE) meleeTrail.shift();

    drawCarryStack(j, pose, z, weaponId, walking);
    if (!weapon.oneHand) drawWeaponArm(supSh, supArm.elbow, supArm.hand, z);
    drawRiggedPart(IDLE_PARTS.torso, j.shoulderMid.x, j.shoulderMid.y, pose);
    drawShirtWaistFill(j, z);
    if (opts.afterTorso) opts.afterTorso(j);
    drawHeadAssembled(j.headPivot.x, j.headPivot.y, pose);
    drawPack(j, pose, 'strapBack');
    drawPack(j, pose, 'strap');
    // one-handed: idle front arm rests behind; the swing arm + blade draw frontmost
    if (weapon.oneHand) drawRiggedPart(IDLE_PARTS.fArm, j.fShoulder.x, j.fShoulder.y, pose);
    drawMeleeTrail(t, z);
    drawWeapon(weapon, gripWX, gripWY, weaponAngle, T.weaponScale, z, false);
    drawArmLimbs(gunSh, gunArm.elbow, gunArm.hand, z);
    drawHand(gunArm.hand, z);
    if (walking) drawWalkLegsHalf(j, pose, 'back', false);
    return;
  }

  // ── gun: recoil envelope, reload, flash, casings ──
  const since = t - fireTime;
  const RDUR = T.recoilDur || 0.18;
  let renv = 0;
  if (since >= 0 && since < RDUR) {
    const x = since / RDUR;
    renv = (1 - x) * (1 - x);
  }
  const aimBaseR = (T.aimDeg * Math.PI) / 180;
  const kick = T.recoilBack * renv;
  const kx = kick * Math.cos(aimBaseR),
    ky = kick * Math.sin(aimBaseR);
  const aimEff = T.aimDeg + T.recoilClimb * renv;
  const leadUp = weapon.foreGrip ? 0 : T.recoilClimb * 0.06 * renv;
  const shK = weapon.foreGrip ? 0 : 0.7;
  gunSh.x -= kx * shK;
  gunSh.y += (leadUp - ky) * shK;
  supSh.x -= kx * shK;
  supSh.y += (leadUp - ky) * shK;

  const venting = reloading && weapon.reloadStyle === 'vent';
  const rp = reloading && !venting ? reloadPose(t) : null;
  let ventP = -1;
  if (venting) {
    ventP = (t - reloadStart) / (RELOAD[weaponId].dur || 0.9);
    if (ventP >= 0.5 && weapon.ammoMax != null && getAmmo(weaponId) < weapon.ammoMax)
      ammoState[weaponId] = weapon.ammoMax;
    if (ventP >= 1) {
      reloading = false;
      ventP = -1;
    }
  }
  let vkx = 0,
    vky = 0;
  if (venting && ventP >= 0) {
    const ke = Math.sin(Math.max(0, Math.min(1, ventP)) * Math.PI);
    vkx = -1.5 * ke;
    vky = -3 * ke;
  }
  const gunArm = solveArm(
    gunSh.x,
    gunSh.y,
    T.gunHandX - kx + vkx,
    T.gunHandY + bob - ky + leadUp + vky,
    T.gunElbowDir,
    upper,
    fore,
  );
  const supArm = solveArm(
    supSh.x,
    supSh.y,
    rp ? T.supHandX + rp.dx : T.supHandX - kx,
    rp ? T.supHandY + bob + rp.dy : T.supHandY + bob - ky + leadUp,
    T.supElbowDir,
    upper,
    fore,
  );
  const aR = (aimEff * Math.PI) / 180,
    ac = Math.cos(aR),
    as = Math.sin(aR);
  const gripWX = gunArm.hand.x + T.gripOffX;
  const gripWY = gunArm.hand.y + T.gripOffY;

  if (
    reloading &&
    !venting &&
    !magDropped &&
    (t - reloadStart) / RELOAD[weaponId].dur >= RELEASE_T
  ) {
    const mw = weapon.magwell || weapon.grip;
    const mwx = mw[0] - weapon.grip[0],
      mwy = mw[1] - weapon.grip[1];
    spawnDroppedMag(gripWX + (mwx * ac - mwy * as), gripWY + (mwx * as + mwy * ac));
    magDropped = true;
  }
  const rlp = reloading && !venting ? (t - reloadStart) / RELOAD[weaponId].dur : -1;
  const hideMag = reloading && !venting && rlp >= RELEASE_T && rlp < RELOAD[weaponId].seatT;
  let plasmaFlare = 0;
  if (venting && ventP >= 0) plasmaFlare = ventP < 0.5 ? ventP * 2 : 1 - (ventP - 0.5) * 2;
  activePlasma = weapon.plasma
    ? venting && ventP >= 0
      ? lerpPlasma(plasmaForAmmo(weaponId, t), VENT_PLASMA, plasmaFlare)
      : plasmaForAmmo(weaponId, t)
    : COOL_PLASMA;

  drawCarryStack(j, pose, z, weaponId, walking);

  if (weapon.foreGrip) {
    const fdx = weapon.foreGrip[0] - weapon.grip[0];
    const fdy = weapon.foreGrip[1] - weapon.grip[1];
    let foreWX = gripWX + (fdx * ac - fdy * as);
    let foreWY = gripWY + (fdx * as + fdy * ac);
    if (rp) {
      foreWX += rp.dx;
      foreWY += rp.dy;
    }
    const supF = solveArm(supSh.x, supSh.y, foreWX, foreWY, T.supElbowDir, upper, fore);
    drawRiggedPart(IDLE_PARTS.torso, j.shoulderMid.x, j.shoulderMid.y, pose);
    drawShirtWaistFill(j, z);
    if (opts.afterTorso) opts.afterTorso(j);
    drawHeadAssembled(j.headPivot.x, j.headPivot.y, pose);
    drawPack(j, pose, 'strapBack');
    drawPack(j, pose, 'strap');
    drawArmLimbs(supSh, supF.elbow, supF.hand, z);
    drawArmLimbs(gunSh, gunArm.elbow, gunArm.hand, z);
    drawWeapon(weapon, gripWX, gripWY, aimEff, T.weaponScale, z, hideMag);
    drawHand(supF.hand, z);
    drawHand(gunArm.hand, z);
    if (rp && rp.mag) drawMag(supF.hand.x, supF.hand.y, z);
  } else if (weapon.oneHand) {
    // one-handed (e.g. Mantis): idle FRONT arm rests behind (over torso + straps); the
    // aiming arm + weapon draw frontmost, on top of the straps and the resting arm
    drawRiggedPart(IDLE_PARTS.torso, j.shoulderMid.x, j.shoulderMid.y, pose);
    drawShirtWaistFill(j, z);
    if (opts.afterTorso) opts.afterTorso(j);
    drawHeadAssembled(j.headPivot.x, j.headPivot.y, pose);
    drawPack(j, pose, 'strapBack');
    drawPack(j, pose, 'strap');
    drawRiggedPart(IDLE_PARTS.fArm, j.fShoulder.x, j.fShoulder.y, pose);
    drawWeapon(weapon, gripWX, gripWY, aimEff, T.weaponScale, z, hideMag);
    drawArmLimbs(gunSh, gunArm.elbow, gunArm.hand, z);
    drawHand(gunArm.hand, z);
  } else {
    if (rp) drawArmUpper(supSh, supArm.elbow, z);
    else drawWeaponArm(supSh, supArm.elbow, supArm.hand, z);
    drawRiggedPart(IDLE_PARTS.torso, j.shoulderMid.x, j.shoulderMid.y, pose);
    drawShirtWaistFill(j, z);
    if (opts.afterTorso) opts.afterTorso(j);
    drawHeadAssembled(j.headPivot.x, j.headPivot.y, pose);
    drawPack(j, pose, 'strapBack');
    drawPack(j, pose, 'strap');
    drawWeapon(weapon, gripWX, gripWY, aimEff, T.weaponScale, z, hideMag);
    drawArmLimbs(gunSh, gunArm.elbow, gunArm.hand, z);
    drawHand(gunArm.hand, z);
    if (rp) {
      drawArmForearm(supArm.elbow, supArm.hand, z);
      drawHand(supArm.hand, z);
      if (rp.mag) drawMag(supArm.hand.x, supArm.hand.y, z);
    }
  }

  // muzzle glow + bolt/beam + dropped mags (mags become charge cells in pass 2)
  const mdx = weapon.muzzle[0] - weapon.grip[0];
  const mdy = weapon.muzzle[1] - weapon.grip[1];
  const MUZ_FWD = 1.0;
  const muzWX = gripWX + (mdx * ac - mdy * as) + MUZ_FWD * ac;
  const muzWY = gripWY + (mdx * as + mdy * ac) + MUZ_FWD * as;
  lastMuzzle = { x: muzWX, y: muzWY, aim: aimEff };
  const beamCfg = weapon.beam;
  if (beamCfg && beamCfg.type === 'beam') {
    const bdur = beamCfg.dur || 0.3;
    if (since >= 0 && since < bdur) drawBeam(muzWX, muzWY, aimEff, since / bdur, z);
  }
  const GLOW_DUR = beamCfg && beamCfg.type === 'beam' ? beamCfg.dur || 0.3 : 0.07;
  if (since >= 0 && since < GLOW_DUR) drawMuzzleGlow(muzWX, muzWY, aimEff, 1 - since / GLOW_DUR, z);
  drawBolts(t, z);
  drawDroppedMags(t, z);
  if (weapon.plasma) {
    const cdx = 3.5 - weapon.grip[0],
      cdy = 0.5 - weapon.grip[1];
    const pcx = gripWX + (cdx * ac - cdy * as),
      pcy = gripWY + (cdx * as + cdy * ac);
    const ppulse = 0.5 + 0.5 * Math.sin(t * 5.5);
    drawPlasmaGlow(pcx, pcy, activePlasma, venting ? 0.9 : 0.35 + 0.3 * ppulse, z);
    if (venting && ventP >= 0) drawVent(muzWX, muzWY, ventP, z);
  }
  // venting puff from the magwell while the spent cell is out (charge-cell swap)
  if (reloading && rlp > RELEASE_T && rlp < RELOAD[weaponId].seatT) {
    const mw2 = weapon.magwell || weapon.grip;
    const mwx2 = mw2[0] - weapon.grip[0],
      mwy2 = mw2[1] - weapon.grip[1];
    const vntX = gripWX + (mwx2 * ac - mwy2 * as) + -as * 2;
    const vntY = gripWY + (mwx2 * as + mwy2 * ac) + ac * 2;
    const vp = (rlp - RELEASE_T) / (RELOAD[weaponId].seatT - RELEASE_T);
    drawVent(vntX, vntY, vp, z);
  }

  if (walking) drawWalkLegsHalf(j, pose, 'back', false);
}
