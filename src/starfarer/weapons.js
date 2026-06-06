// ─────────────────────────────────────────────────────────────
// Starfarer weapons — procedural weapon sprites carried on the rig.
//
// Ported from the weapon-stance (holster) prototype. Each weapon is a
// { runs, grip, muzzle, gripAngle } sprite drawn at a world grip position,
// rotated about its grip anchor. HOLSTERS positions the non-active weapons on
// the body (sidearm on the thigh, long gun + blade on the back) anchored to rig
// joints so they ride with the pose.
//
// The full in-hand firing/aiming stance (IK arm reach + recoil + support hand)
// is the prototype's own system and is not ported here yet — this brings the
// weapon sprites onto the character.
// ─────────────────────────────────────────────────────────────

import {
  getCtx,
  getOrigin,
  getFacing,
  resolveJoints,
  packAnchor,
  PACK_TUNE,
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
  { id: 'pistol', label: 'Pistol' },
  { id: 'rifle', label: 'Rifle' },
  { id: 'machete', label: 'Machete' },
];

// Holster placement: sidearm on the thigh (front), long gun + blade on the back.
// Anchored to rig joints so they ride with the pose. side drives near/far layering.
const HOLSTERS = {
  pistol: { slot: 'thigh', anchor: 'hip', dx: -3.5, dy: 1.5, angle: -81, scale: 0.65, side: 1 },
  rifle: { slot: 'back', anchor: 'pack', dx: -5.25, dy: -1.75, angle: 87, scale: 1, side: 1 },
  machete: { slot: 'back', anchor: 'pack', dx: -6.75, dy: 4.25, angle: 270, scale: 0.65, side: -1 },
};

// Draw a weapon sprite at a world grip position, rotated by aimDeg about its grip.
function drawWeapon(weapon, gripWX, gripWY, aimDeg, scale, z, hideMag) {
  const ctx = getCtx();
  const { x: OX, y: OY } = getOrigin();
  const FAC = getFacing();
  const a = (aimDeg * Math.PI) / 180;
  const ca = Math.cos(a),
    sa = Math.sin(a);
  const [gx, gy] = weapon.grip;
  ctx.save();
  ctx.translate(Math.floor(OX), Math.floor(OY));
  ctx.scale(FAC, 1);
  for (const run of weapon.runs) {
    if (hideMag && run.mag) continue;
    for (let i = 0; i < run.w; i++) {
      const lx = (run.x + i - gx) * scale;
      const ly = (run.y - gy) * scale;
      const rx = lx * ca - ly * sa;
      const ry = lx * sa + ly * ca;
      const wx = Math.round(gripWX + rx);
      const wy = Math.round(gripWY + ry);
      ctx.fillStyle = run.c;
      ctx.fillRect(Math.floor(wx * z), Math.floor(-(wy + 1) * z), Math.ceil(z), Math.ceil(z));
    }
  }
  ctx.restore();
}

/**
 * Draw the holstered weapons onto the rig. Filter by slot so back weapons can be
 * drawn BEFORE the rig (read as strapped behind the body) and the thigh sidearm
 * AFTER. slot: 'back' | 'thigh' | undefined (all).
 */
export function drawHolsters(pose, z, slot) {
  const j = resolveJoints(pose);
  for (const name in HOLSTERS) {
    const h = HOLSTERS[name];
    if (slot && h.slot !== slot) continue;
    let bx, by;
    if (h.anchor === 'hip') {
      bx = j.hipMid.x;
      by = j.hipMid.y;
    } else if (h.anchor === 'pack') {
      const a = packAnchor(j);
      bx = a.x + PACK_TUNE.dx;
      by = a.y + PACK_TUNE.dy;
    } else {
      bx = j.shoulderMid.x;
      by = j.shoulderMid.y;
    }
    drawWeapon(WEAPONS[name], bx + h.dx, by + h.dy, h.angle, h.scale, z, false);
  }
}
