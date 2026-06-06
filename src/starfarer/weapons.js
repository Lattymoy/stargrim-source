// ─────────────────────────────────────────────────────────────
// Starfarer weapons — procedural weapon sprites + the full in-hand wield stance.
//
// Ported from the weapon-stance (holster) prototype:
//   - weapon sprites (pistol / rifle / machete): { runs, grip, muzzle, gripAngle }
//   - holster placement on the body (thigh sidearm, back long-gun + blade)
//   - the in-hand WIELD stance: IK arms reach the grip (+ support hand on the
//     rifle's foregrip), the weapon is drawn in hand, the other two ride holstered,
//     all z-ordered against the body. Supports idle + walk.
//
// The ready (held) pose only — recoil / muzzle flash / casings / reload from the
// prototype's firing path are not carried over.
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
} from '../crew-rig.mjs';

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
  gripAngle: -10,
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
  gripAngle: -90,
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

const WEAPONS = { pistol: PISTOL, rifle: RIFLE, machete: MACHETE };

export const WEAPON_LIST = [
  { id: 'none', label: 'None' },
  { id: 'pistol', label: 'Pistol' },
  { id: 'rifle', label: 'Rifle' },
  { id: 'machete', label: 'Machete' },
];

// Per-weapon stance tuning (hand targets, shoulder offsets, IK reach, grip offset).
const TUNING = {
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
};

// ── arm palette (derived from the live rig palette so arms match skin + sleeve) ──
function shadeHex(hex, f) {
  const n = parseInt(hex.slice(1), 16);
  const r = Math.min(255, Math.round(((n >> 16) & 255) * f));
  const g = Math.min(255, Math.round(((n >> 8) & 255) * f));
  const b = Math.min(255, Math.round((n & 255) * f));
  return '#' + ((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1);
}
let SKIN, SLEEVE;
function refreshArmPalette() {
  const skin = userPalette.skin.base;
  SKIN = { TOP: shadeHex(skin, 1.1), MID: skin, BOT: shadeHex(skin, 0.82) };
  const shirt = userPalette.shirt.base;
  SLEEVE = { TOP: shadeHex(shirt, 1.35), MID: shirt, BOT: shadeHex(shirt, 0.75) };
}

// ── low-level world pixel (caller has translated to ORIGIN + scaled FACING) ──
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

// thick pixel line from A to B with lit/mid/shadow tones; colorFn(t) picks palette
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

// weapon sprite at a world grip position, rotated by aimDeg about its grip anchor
function drawWeapon(weapon, gripWX, gripWY, aimDeg, scale, z) {
  const a = (aimDeg * Math.PI) / 180;
  const ca = Math.cos(a),
    sa = Math.sin(a);
  const [gx, gy] = weapon.grip;
  withRigTransform((ctx) => {
    for (const run of weapon.runs) {
      for (let i = 0; i < run.w; i++) {
        const lx = (run.x + i - gx) * scale;
        const ly = (run.y - gy) * scale;
        const rx = lx * ca - ly * sa;
        const ry = lx * sa + ly * ca;
        worldPx(ctx, Math.round(gripWX + rx), Math.round(gripWY + ry), run.c, z);
      }
    }
  });
}

// shirt waist fill (mirror the torso's left edge column so it's as wide as the pants)
const TORSO_LEFT = {};
for (const r of IDLE_PARTS.torso.runs) if (r.x === -1.5) TORSO_LEFT[r.y] = r.c;
function drawShirtWaistFill(j, z) {
  withRigTransform((ctx) => {
    for (const ry in TORSO_LEFT) {
      worldPx(
        ctx,
        j.shoulderMid.x - 2.5,
        Math.round(j.shoulderMid.y + Number(ry)),
        TORSO_LEFT[ry],
        z,
      );
    }
  });
}

// ── holsters: the NON-wielded weapons ride on the body ──
const HOLSTERS = {
  pistol: { slot: 'thigh', anchor: 'hip', dx: -3.5, dy: 1.5, angle: -81, scale: 0.65, side: 1 },
  rifle: { slot: 'back', anchor: 'pack', dx: -5.25, dy: -1.75, angle: 87, scale: 1, side: 1 },
  machete: { slot: 'back', anchor: 'pack', dx: -6.75, dy: 4.25, angle: 270, scale: 0.65, side: -1 },
};
function holsterPhase(h) {
  const FAC = getFacing();
  if (h.slot === 'thigh') return h.side * FAC > 0 ? 'thigh' : null;
  return h.side * FAC > 0 ? 'backNear' : 'backFar';
}
function drawHolsterPhase(j, z, phase, wielded) {
  for (const name in HOLSTERS) {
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
    drawWeapon(WEAPONS[name], bx + h.dx, by + h.dy, h.angle, h.scale, z);
  }
}

/** Carry all weapons holstered on the body (no weapon in hand). slot filters draw phase. */
export function drawHolsters(pose, z, slot) {
  const j = resolveJoints(pose);
  for (const name in HOLSTERS) {
    const h = HOLSTERS[name];
    if (slot && h.slot !== slot) continue;
    let bx, by;
    if (h.anchor === 'hip') {
      bx = j.hipMid.x;
      by = j.hipMid.y;
    } else {
      const a = packAnchor(j);
      bx = a.x + PACK_TUNE.dx;
      by = a.y + PACK_TUNE.dy;
    }
    drawWeapon(WEAPONS[name], bx + h.dx, by + h.dy, h.angle, h.scale, z);
  }
}

/**
 * Draw the character WIELDING a weapon (ready pose): IK arms reach the grip, the
 * weapon is in hand, the other two ride holstered, z-ordered against the body.
 * Replaces drawRiggedIdle/Walk for the held pose.
 */
export function drawWieldStance(pose, weaponId, opts = {}) {
  const weapon = WEAPONS[weaponId];
  if (!weapon) return;
  const T = TUNING[weaponId];
  const walking = !!opts.walking;
  refreshArmPalette();
  const j = resolveJoints(pose);
  const z = pose.zoom;
  const bob = walking ? j.shoulderMid.y - 13 : 0;

  const gunSh = { x: j.fShoulder.x + T.gunShoulderDX, y: j.fShoulder.y + T.gunShoulderDY };
  const supSh = { x: j.bShoulder.x + T.supShoulderDX, y: j.bShoulder.y + T.supShoulderDY };
  const upper = REST.upperArm * T.armLen;
  const fore = REST.forearm * T.armLen;

  if (weapon.melee) {
    const gunArm = solveArm(
      gunSh.x,
      gunSh.y,
      T.gunHandX,
      T.gunHandY + bob,
      T.gunElbowDir,
      upper,
      fore,
    );
    const supArm = solveArm(
      supSh.x,
      supSh.y,
      T.supHandX,
      T.supHandY + bob,
      T.supElbowDir,
      upper,
      fore,
    );
    const gripWX = gunArm.hand.x + T.gripOffX;
    const gripWY = gunArm.hand.y + T.gripOffY;
    const faAng =
      (Math.atan2(gunArm.hand.y - gunArm.elbow.y, gunArm.hand.x - gunArm.elbow.x) * 180) / Math.PI;
    const weaponAngle = faAng + T.readyAngle;

    drawHolsterPhase(j, z, 'backFar', weaponId);
    drawPack(j, pose, 'body');
    drawHolsterPhase(j, z, 'thigh', weaponId);
    if (walking) drawWalkLegsHalf(j, pose, 'front', true);
    else drawRiggedPart(IDLE_PARTS.legs, j.hipMid.x, j.hipMid.y, pose);
    drawHolsterPhase(j, z, 'backNear', weaponId);
    drawWeaponArm(supSh, supArm.elbow, supArm.hand, z);
    drawRiggedPart(IDLE_PARTS.torso, j.shoulderMid.x, j.shoulderMid.y, pose);
    drawShirtWaistFill(j, z);
    drawHeadAssembled(j.headPivot.x, j.headPivot.y, pose);
    drawPack(j, pose, 'strapBack');
    drawPack(j, pose, 'strap');
    drawArmLimbs(gunSh, gunArm.elbow, gunArm.hand, z);
    drawWeapon(weapon, gripWX, gripWY, weaponAngle, T.weaponScale, z);
    drawHand(gunArm.hand, z);
    if (walking) drawWalkLegsHalf(j, pose, 'back', false);
    return;
  }

  const aimEff = T.aimDeg;
  const aR = (aimEff * Math.PI) / 180,
    ac = Math.cos(aR),
    as = Math.sin(aR);
  const gunArm = solveArm(
    gunSh.x,
    gunSh.y,
    T.gunHandX,
    T.gunHandY + bob,
    T.gunElbowDir,
    upper,
    fore,
  );
  const supArm = solveArm(
    supSh.x,
    supSh.y,
    T.supHandX,
    T.supHandY + bob,
    T.supElbowDir,
    upper,
    fore,
  );
  const gripWX = gunArm.hand.x + T.gripOffX;
  const gripWY = gunArm.hand.y + T.gripOffY;

  drawHolsterPhase(j, z, 'backFar', weaponId);
  drawPack(j, pose, 'body');
  drawHolsterPhase(j, z, 'thigh', weaponId);
  if (walking) drawWalkLegsHalf(j, pose, 'front', true);
  else drawRiggedPart(IDLE_PARTS.legs, j.hipMid.x, j.hipMid.y, pose);
  drawHolsterPhase(j, z, 'backNear', weaponId);

  if (weapon.foreGrip) {
    const fdx = weapon.foreGrip[0] - weapon.grip[0];
    const fdy = weapon.foreGrip[1] - weapon.grip[1];
    const foreWX = gripWX + (fdx * ac - fdy * as);
    const foreWY = gripWY + (fdx * as + fdy * ac);
    const supF = solveArm(supSh.x, supSh.y, foreWX, foreWY, T.supElbowDir, upper, fore);
    drawRiggedPart(IDLE_PARTS.torso, j.shoulderMid.x, j.shoulderMid.y, pose);
    drawShirtWaistFill(j, z);
    drawHeadAssembled(j.headPivot.x, j.headPivot.y, pose);
    drawPack(j, pose, 'strapBack');
    drawPack(j, pose, 'strap');
    drawArmLimbs(supSh, supF.elbow, supF.hand, z);
    drawArmLimbs(gunSh, gunArm.elbow, gunArm.hand, z);
    drawWeapon(weapon, gripWX, gripWY, aimEff, T.weaponScale, z);
    drawHand(supF.hand, z);
    drawHand(gunArm.hand, z);
  } else {
    drawWeaponArm(supSh, supArm.elbow, supArm.hand, z);
    drawRiggedPart(IDLE_PARTS.torso, j.shoulderMid.x, j.shoulderMid.y, pose);
    drawShirtWaistFill(j, z);
    drawHeadAssembled(j.headPivot.x, j.headPivot.y, pose);
    drawPack(j, pose, 'strapBack');
    drawPack(j, pose, 'strap');
    drawArmLimbs(gunSh, gunArm.elbow, gunArm.hand, z);
    drawWeapon(weapon, gripWX, gripWY, aimEff, T.weaponScale, z);
    drawHand(gunArm.hand, z);
  }

  if (walking) drawWalkLegsHalf(j, pose, 'back', false);
}
