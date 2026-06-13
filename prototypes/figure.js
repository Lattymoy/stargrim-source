// ── THE FIGURE: the on-foot pilot as an omnidirectional VOXEL model ───────
// Recreates the standing soldier reference 1:1 in our voxel pixel-art system
// (the same box/face geometry + renderRoverSprite rasterizer the rover and
// the walker ride). A true 3D model that renders at ANY heading, sun-shaded
// and band-quantized by the shared renderer, so it turns with the camera.
//
// Reference (uploads/15170.png, top-left pose): a tactical human, ~7 heads
// tall, standing at ease -- helmeted head, broad shoulders, arms hanging at
// the sides with a faint gap then meeting near the hip, waist taper, boots
// shoulder-width apart.
//
// ── ANIMATION (mirrors the bot's gait, buildWalker) ──────────────────────
// The limbs are ORIENTED SEGMENTS between joints. pose: { phase, mov, t }.
//   - LEGS run 180 deg out of phase on a RECTIFIED gait: during stance the
//     foot sweeps straight back at world speed (no skating); during swing it
//     returns forward on a sin() lift arc. A two-bone law-of-cosines solve
//     (ikYZ) places the knee so the legs genuinely bend.
//   - ARMS swing CONTRALATERALLY (right arm with the left leg) as a shoulder
//     pendulum, elbow IK-solved with a back-bend.
//   - BODY: vertical bob (peaks mid-swing, dips at each plant), lateral sway
//     over the planted foot, hips/shoulders counter-rotate, the head rides
//     its own nod. At mov=0 every channel is zero -> the clean idle stance.
//
// Frame: z up (0 = ground, ~16 = crown), x = left/right, y = depth and the
// FORWARD travel axis (+y is the way the model walks/faces).

import { renderRoverSprite } from './rover.js';

// ── palette: the silhouette identity is DARK; tonal separation only exists
// so the 3D form reads when the figure turns. flatBlack collapses it. ──
export function figurePalette(opt = {}) {
  if (opt.flatBlack) {
    const k = [14, 15, 19];
    return { skin: k, suit: k, suitD: k, gear: k, boot: k, helm: k, visor: k };
  }
  return {
    suit: [40, 43, 51],
    suitD: [28, 30, 37],
    gear: [33, 35, 43],
    boot: [22, 23, 29],
    helm: [30, 32, 39],
    visor: [52, 56, 66],
    skin: [46, 44, 48],
  };
}

// ── gait: the two foot targets (ankle points) for a pose. Pure -- the test
// asserts no-skate from this, and surface-view can hang dust off the planted
// foot. legX lateral, Shalf half-stride (y), SFRAC stance fraction. ──
export function figureGait(opt = {}) {
  const T = opt.tall || 1;
  const legT = opt.legT || 1;
  const hipW = opt.hipW || 1;
  const ph = opt.phase || 0;
  const mov = Math.max(0, Math.min(1, opt.mov || 0));
  const legX = 0.92 * hipW;
  const Shalf = 1.55 * mov;
  const SFRAC = 0.6;
  const TAU = Math.PI * 2;
  const feet = [];
  for (const s of [1, -1]) {
    const phl = ph + (s > 0 ? 0 : Math.PI);
    const fn = (((phl % TAU) + TAU) % TAU) / TAU;
    let footY, lift, planted;
    if (fn < SFRAC) {
      const u = fn / SFRAC;
      footY = Shalf * (1 - 2 * u);
      lift = 0;
      planted = true;
    } else {
      const u = (fn - SFRAC) / (1 - SFRAC);
      footY = Shalf * (2 * u - 1);
      lift = Math.pow(Math.sin(u * Math.PI), 0.8) * 1.25 * mov;
      planted = false;
    }
    feet.push({ pos: [s * legX, footY, 0.72 * T + lift], planted, lift });
  }
  return { feet, legT, T }; // feet[0] = right (s=+1), feet[1] = left
}

// two-bone IK in the SAGITTAL (y,z) plane (the figure strides in y). H -> F,
// bones l1/l2, bend = +1 knee-forward (+y) / -1 elbow-back (-y). Returns the
// mid joint; x is the midpoint of H,F (limbs stay in their own vertical slab).
function ikYZ(H, F, l1, l2, bend) {
  const dy = F[1] - H[1],
    dz = F[2] - H[2];
  let d = Math.hypot(dy, dz);
  const dMax = l1 + l2 - 0.02,
    dMin = Math.abs(l1 - l2) + 0.02;
  if (d > dMax) d = dMax;
  else if (d < dMin) d = dMin;
  const base = Math.atan2(dz, dy);
  let cosA = (l1 * l1 + d * d - l2 * l2) / (2 * l1 * d);
  if (cosA > 1) cosA = 1;
  else if (cosA < -1) cosA = -1;
  const ang = base + bend * Math.acos(cosA);
  return [(H[0] + F[0]) / 2, H[1] + Math.cos(ang) * l1, H[2] + Math.sin(ang) * l1];
}

// ── shared voxel geometry helpers (faces-first so both the kinematic
// builder and the posed/ragdoll builder draw with one vocabulary) ──
function pf(faces, p, b, n) {
  faces.push({ p, b, n, w: null });
}
// axis-aligned box with optional yaw-about-z + translate.
function boxF(faces, x0, x1, y0, y1, z0, z1, yaw, ox, oy, oz, top, side, bot) {
  bot = bot || side;
  const cy = Math.cos(yaw || 0),
    sy = Math.sin(yaw || 0);
  const tf = (x, y, zz) => [
    x * cy - y * sy + (ox || 0),
    x * sy + y * cy + (oy || 0),
    zz + (oz || 0),
  ];
  const rn = (n) => [n[0] * cy - n[1] * sy, n[0] * sy + n[1] * cy, n[2]];
  const c = [
    tf(x0, y0, z0),
    tf(x1, y0, z0),
    tf(x1, y1, z0),
    tf(x0, y1, z0),
    tf(x0, y0, z1),
    tf(x1, y0, z1),
    tf(x1, y1, z1),
    tf(x0, y1, z1),
  ];
  pf(faces, [c[4], c[5], c[6], c[7]], top, rn([0, 0, 1]));
  pf(faces, [c[3], c[2], c[1], c[0]], bot, rn([0, 0, -1]));
  pf(faces, [c[1], c[2], c[6], c[5]], side, rn([1, 0, 0]));
  pf(faces, [c[0], c[4], c[7], c[3]], side, rn([-1, 0, 0]));
  pf(faces, [c[3], c[7], c[6], c[2]], side, rn([0, 1, 0]));
  pf(faces, [c[0], c[1], c[5], c[4]], side, rn([0, -1, 0]));
}
// z-tapered box (slanted sides -> a real angled taper).
function taperF(faces, hwT, hwB, yt0, yt1, yb0, yb1, z0, z1, yaw, ox, oy, oz, top, side, bot) {
  bot = bot || side;
  const cy = Math.cos(yaw || 0),
    sy = Math.sin(yaw || 0);
  const tf = (x, y, zz) => [
    x * cy - y * sy + (ox || 0),
    x * sy + y * cy + (oy || 0),
    zz + (oz || 0),
  ];
  const rn = (n) => {
    const v = [n[0] * cy - n[1] * sy, n[0] * sy + n[1] * cy, n[2]];
    const l = Math.hypot(v[0], v[1], v[2]) || 1e-4;
    return [v[0] / l, v[1] / l, v[2] / l];
  };
  const c = [
    tf(-hwB, yb0, z0),
    tf(hwB, yb0, z0),
    tf(hwB, yb1, z0),
    tf(-hwB, yb1, z0),
    tf(-hwT, yt0, z1),
    tf(hwT, yt0, z1),
    tf(hwT, yt1, z1),
    tf(-hwT, yt1, z1),
  ];
  const dz = z1 - z0;
  pf(faces, [c[4], c[5], c[6], c[7]], top, rn([0, 0, 1]));
  pf(faces, [c[3], c[2], c[1], c[0]], bot, rn([0, 0, -1]));
  pf(faces, [c[1], c[2], c[6], c[5]], side, rn([dz, 0, hwB - hwT]));
  pf(faces, [c[0], c[4], c[7], c[3]], side, rn([-dz, 0, hwB - hwT]));
  pf(faces, [c[3], c[7], c[6], c[2]], side, rn([0, dz, yb1 - yt1]));
  pf(faces, [c[0], c[1], c[5], c[4]], side, rn([0, -dz, yt0 - yb0]));
}
// oriented cuboid between two 3D points a->b (half-width hw, half-thick ht).
function segF(faces, a, b, hw, ht, colT, colS) {
  let fx = b[0] - a[0],
    fy = b[1] - a[1],
    fz = b[2] - a[2];
  const fl = Math.hypot(fx, fy, fz) || 1e-4;
  fx /= fl;
  fy /= fl;
  fz /= fl;
  const vert = Math.abs(fz) > 0.92;
  let ux = vert ? 1 : 0,
    uy = 0,
    uz = vert ? 0 : 1;
  let sx = fy * uz - fz * uy,
    sy = fz * ux - fx * uz,
    sz = fx * uy - fy * ux;
  const sl = Math.hypot(sx, sy, sz) || 1e-4;
  sx /= sl;
  sy /= sl;
  sz /= sl;
  ux = sy * fz - sz * fy;
  uy = sz * fx - sx * fz;
  uz = sx * fy - sy * fx;
  const corner = (e, ws, wu) => [
    e[0] + sx * ws + ux * wu,
    e[1] + sy * ws + uy * wu,
    e[2] + sz * ws + uz * wu,
  ];
  const c = [
    corner(a, -hw, -ht),
    corner(a, hw, -ht),
    corner(a, hw, ht),
    corner(a, -hw, ht),
    corner(b, -hw, -ht),
    corner(b, hw, -ht),
    corner(b, hw, ht),
    corner(b, -hw, ht),
  ];
  pf(faces, [c[1], c[2], c[6], c[5]], colS, [sx, sy, sz]);
  pf(faces, [c[3], c[7], c[4], c[0]], colS, [-sx, -sy, -sz]);
  pf(faces, [c[2], c[3], c[7], c[6]], colT, [ux, uy, uz]);
  pf(faces, [c[0], c[1], c[5], c[4]], colS, [-ux, -uy, -uz]);
  pf(faces, [c[4], c[5], c[6], c[7]], colT, [fx, fy, fz]);
  pf(faces, [c[3], c[2], c[1], c[0]], colS, [-fx, -fy, -fz]);
}

// ── the model. Returns a face list for renderRoverSprite. ──
// opt: proportion dials (tall/shoulderW/chestD/armT/legT/hipW/headS, all 1)
// plus the pose: phase (rad), mov (0..1 gait weight), t (seconds, idle life).
export function buildFigure(P, opt = {}) {
  const faces = [];
  const D = {
    tall: 1,
    shoulderW: 1,
    chestD: 1,
    armT: 1,
    legT: 1,
    hipW: 1,
    headS: 1,
    ...opt,
  };
  const T = D.tall;
  const z = (v) => v * T;

  const pushFace = (p, b, n) => pf(faces, p, b, n);
  const boxT = (x0, x1, y0, y1, z0, z1, yaw, ox, oy, oz, top, side, bot) =>
    boxF(faces, x0, x1, y0, y1, z0, z1, yaw, ox, oy, oz, top, side, bot);
  const taperT = (hwT, hwB, yt0, yt1, yb0, yb1, z0, z1, yaw, ox, oy, oz, top, side, bot) =>
    taperF(faces, hwT, hwB, yt0, yt1, yb0, yb1, z0, z1, yaw, ox, oy, oz, top, side, bot);
  const seg = (a, b, hw, ht, colT, colS) => segF(faces, a, b, hw, ht, colT, colS);

  // ── pose dynamics ──
  const ph = opt.phase || 0;
  const mov = Math.max(0, Math.min(1, opt.mov || 0));
  const idT = opt.t || 0;
  const rdy = 1 - mov;
  const breath = Math.sin(idT * 1.6) * 0.12 * rdy; // gentle idle life
  const sinp = Math.sin(ph);
  // bob: dips at each plant (ph = 0, PI), peaks mid-swing; both legs feed it
  const bob = Math.pow(Math.abs(sinp), 1.5) * 0.42 * mov + breath;
  const sway = sinp * 0.5 * mov + Math.sin(idT * 0.8) * 0.16 * rdy; // weight over the planted foot
  const hipYaw = sinp * 0.1 * mov + Math.sin(idT * 0.7) * 0.025 * rdy;
  const shYaw = -sinp * 0.14 * mov + Math.sin(idT * 0.9) * 0.04 * rdy; // counter-rotate (zero at t=0)
  const headYaw = -sinp * 0.04 * mov + Math.sin(idT * 0.5) * 0.06 * rdy;
  const headNod = Math.sin(ph * 2 + 0.7) * 0.13 * mov;
  const ub = bob; // upper-body vertical offset

  // ── LEGS: rectified gait, IK knees. ──
  const legX = 0.92 * D.hipW;
  const l1 = 3.42 * D.legT,
    l2 = 3.42 * D.legT; // thigh / shin
  const gait = figureGait(opt);
  for (let gi = 0; gi < 2; gi++) {
    const s = gi === 0 ? 1 : -1;
    const ft = gait.feet[gi];
    const lift = ft.lift;
    const hipD = [s * legX + sway, 0, z(7.2) + bob];
    const footD = [ft.pos[0], ft.pos[1], ft.pos[2]];
    const knee = ikYZ(hipD, footD, l1, l2, +1); // knee bends forward
    seg(hipD, knee, 0.62 * D.legT, 0.66 * D.legT, P.suit, P.suit); // thigh
    seg(knee, footD, 0.55 * D.legT, 0.6 * D.legT, P.suit, P.suit); // shin
    // boot: a block around the ankle, toe forward (+y); rides up with lift
    boxT(
      s * legX - 0.5,
      s * legX + 0.5,
      footD[1] - 0.72,
      footD[1] + 1.18,
      footD[2] - z(0.72),
      footD[2] + z(0.32),
      0,
      0,
      0,
      0,
      P.boot,
      P.boot,
      P.boot,
    );
  }

  // ── PELVIS / HIPS ── (yaws with the hips, rides sway+bob)
  boxT(
    -1.55 * D.hipW,
    1.55 * D.hipW,
    -0.9,
    0.96,
    z(7.0),
    z(8.5),
    hipYaw,
    sway,
    0,
    ub,
    P.suit,
    P.suitD,
    P.suit,
  );

  // ── TORSO: broad chest, an ANGLED abdomen that narrows down into a
  // pinched waist, then the hips flare back out -- the V-taper reads in the
  // front silhouette (Mac's call). Depth narrows too so the side eases in. ──
  const chestD = 1.05 * D.chestD;
  // waist: the pinch (narrowest band), short
  boxT(-1.3, 1.3, -0.78, 0.82, z(8.2), z(9.0), hipYaw * 0.5, sway, 0, ub, P.suit, P.suitD, P.suit); // waist
  // abdomen: tapered loft from the chest width DOWN to the waist -> the angle
  taperT(
    1.66,
    1.32,
    -0.92,
    chestD,
    -0.8,
    0.84,
    z(8.9),
    z(11.6),
    shYaw * 0.55,
    sway,
    0,
    ub,
    P.gear,
    P.suit,
    P.suit,
  ); // lower torso -> waist
  boxT(-1.72, 1.72, -0.94, chestD, z(11.4), z(13.1), shYaw, sway, 0, ub, P.gear, P.suit, P.suit); // upper chest

  // ── SHOULDER YOKE: deltoid cap (= arm outer, no shelf) + traps. ──
  boxT(-2.16, 2.16, -0.86, 0.9, z(12.6), z(13.25), shYaw, sway, 0, ub, P.suit, P.suit, P.suit);
  boxT(-1.42, 1.42, -0.82, 0.86, z(13.2), z(13.78), shYaw, sway, 0, ub, P.suit, P.suit, P.suit);

  // ── ARMS: contralateral pendulum swing, elbow IK. Shoulder anchors ride
  // the chest yaw (rotate the anchor about the spine) + sway + bob. ──
  const shoX = 1.72 * D.shoulderW;
  const au1 = 2.55 * D.armT,
    au2 = 2.35 * D.armT; // upper / forearm
  const cyS = Math.cos(shYaw),
    syS = Math.sin(shYaw);
  for (const s of [-1, 1]) {
    // arm swings with the OPPOSITE leg: right arm uses left-leg phase
    const armPh = ph + (s > 0 ? Math.PI : 0);
    const theta = 0.4 * Math.sin(armPh) * mov; // +theta = hand forward (+y)
    const sxx = s * shoX,
      syy = 0;
    const shoulderD = [sxx * cyS - syy * syS + sway, sxx * syS + syy * cyS, z(13.0) + ub];
    const reach = au1 + au2 - 0.1;
    const handD = [
      shoulderD[0],
      shoulderD[1] + Math.sin(theta) * reach,
      shoulderD[2] - Math.cos(theta) * reach,
    ];
    const elbow = ikYZ(shoulderD, handD, au1, au2, -1); // elbow bends back
    seg(shoulderD, elbow, 0.62 * D.armT, 0.64 * D.armT, P.suit, P.suit); // upper arm
    seg(elbow, handD, 0.56 * D.armT, 0.58 * D.armT, P.suit, P.suit); // forearm
    // glove at the hand
    seg(
      handD,
      [handD[0], handD[1] + Math.sin(theta) * 0.9, handD[2] - Math.cos(theta) * 0.9],
      0.58 * D.armT,
      0.6 * D.armT,
      P.boot,
      P.boot,
    );
  }

  // ── NECK ── (rides the chest yaw)
  boxT(-0.4, 0.4, -0.46, 0.5, z(13.55), z(14.05), shYaw, sway, 0, ub, P.suitD, P.suitD, P.suitD);

  // ── HEAD + HELMET ── (chest yaw + a touch of head yaw/nod)
  const hs = 0.86 * D.headS;
  const hyaw = shYaw + headYaw;
  const hz = ub + headNod * 0.4;
  boxT(
    -0.64 * hs,
    0.64 * hs,
    -0.64,
    0.72,
    z(13.95),
    z(15.1),
    hyaw,
    sway,
    0,
    hz,
    P.skin,
    P.skin,
    P.skin,
  ); // head
  boxT(
    -0.72 * hs,
    0.72 * hs,
    -0.5,
    0.56,
    z(14.4),
    z(14.7),
    hyaw,
    sway,
    0,
    hz,
    P.visor,
    P.visor,
    P.visor,
  ); // visor
  boxT(
    -0.76 * hs,
    0.76 * hs,
    -0.74,
    0.8,
    z(15.0),
    z(16.05),
    hyaw,
    sway,
    0,
    hz,
    P.helm,
    P.helm,
    P.helm,
  ); // shell
  boxT(
    -0.62 * hs,
    0.62 * hs,
    -0.56,
    1.0,
    z(14.9),
    z(15.2),
    hyaw,
    sway,
    0,
    hz,
    P.helm,
    P.helm,
    P.helm,
  ); // brim

  return faces;
}

// height of the model in world units (for anchor math / scale matching)
export const FIGURE_H = 16.05;

// ── POSED builder: draw the soldier from an explicit JOINTS object (3D
// points) instead of the gait. Everything is an oriented segment, so the
// torso/head/limbs TILT and FLOP -- this is what the ragdoll renders.
// J = { pelvis, chest, neck, head, hipL,hipR, kneeL,kneeR, footL,footR,
//       shoulderL,shoulderR, elbowL,elbowR, handL,handR } (all [x,y,z]).
export function buildFigurePosed(P, J, dims = {}) {
  const faces = [];
  const aT = dims.armT || 1,
    lT = dims.legT || 1,
    hsz = dims.headS || 1;
  const norm = (v) => {
    const l = Math.hypot(v[0], v[1], v[2]) || 1e-4;
    return [v[0] / l, v[1] / l, v[2] / l];
  };
  const add = (a, b, s) => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];

  // ── LEGS + boots ──
  for (const sd of ['L', 'R']) {
    const hip = J['hip' + sd],
      knee = J['knee' + sd],
      foot = J['foot' + sd];
    segF(faces, hip, knee, 0.62 * lT, 0.66 * lT, P.suit, P.suit); // thigh
    segF(faces, knee, foot, 0.55 * lT, 0.6 * lT, P.suit, P.suit); // shin
    // boot: a stubby block whose toe juts FORWARD-perp to the shin (in y/z)
    const sh = [foot[0] - knee[0], foot[1] - knee[1], foot[2] - knee[2]];
    let perp = norm([0, sh[2], -sh[1]]); // perp in the sagittal plane
    if (perp[1] < 0) perp = [0, -perp[1], -perp[2]]; // point the toe forward (+y)
    const toe = add(foot, perp, 1.25);
    const heel = add(foot, perp, -0.35);
    segF(faces, heel, toe, 0.5, 0.42 * lT, P.boot, P.boot); // boot
  }

  // ── PELVIS bar (hips), TORSO taper (waist -> chest), SHOULDER bar ──
  segF(faces, J.hipL, J.hipR, 0.9, 0.86, P.suit, P.suitD); // pelvis
  const mid = [
    (J.pelvis[0] + J.chest[0]) / 2,
    (J.pelvis[1] + J.chest[1]) / 2,
    (J.pelvis[2] + J.chest[2]) / 2,
  ];
  segF(faces, J.pelvis, mid, 0.85, 1.34, P.suit, P.suit); // waist (narrow)
  segF(faces, mid, J.chest, 1.02, 1.7, P.gear, P.suit); // chest (broad)
  segF(faces, J.shoulderL, J.shoulderR, 0.86, 0.9, P.suit, P.suit); // deltoid bar

  // ── NECK + HEAD + HELMET ──
  segF(faces, J.chest, J.neck, 0.42, 0.42, P.suitD, P.suitD); // neck
  const up = norm([J.head[0] - J.neck[0], J.head[1] - J.neck[1], J.head[2] - J.neck[2]]);
  const crown = add(J.head, up, 0.5 * hsz);
  segF(faces, J.neck, crown, 0.64 * hsz, 0.66 * hsz, P.skin, P.skin); // head
  const brimF = add(J.head, [0, 1, 0], 0.5);
  segF(faces, add(J.head, up, -0.1), add(J.head, up, 0.18), 0.74 * hsz, 0.5, P.visor, P.visor); // visor brow
  segF(
    faces,
    add(J.head, up, 0.2 * hsz),
    add(crown, up, 0.18 * hsz),
    0.76 * hsz,
    0.78 * hsz,
    P.helm,
    P.helm,
  ); // helmet
  void brimF;

  // ── ARMS ──
  for (const sd of ['L', 'R']) {
    const sh = J['shoulder' + sd],
      el = J['elbow' + sd],
      ha = J['hand' + sd];
    segF(faces, sh, el, 0.62 * aT, 0.64 * aT, P.suit, P.suit); // upper arm
    segF(faces, el, ha, 0.56 * aT, 0.58 * aT, P.suit, P.suit); // forearm
    const hd = norm([ha[0] - el[0], ha[1] - el[1], ha[2] - el[2]]);
    segF(faces, ha, add(ha, hd, 0.9), 0.58 * aT, 0.6 * aT, P.boot, P.boot); // glove
  }

  return faces;
}

// ── convenience: build + render into a buffer at a heading. ──
export function renderFigure(buf, P, o) {
  const faces = buildFigure(P, {
    ...(o.dims || {}),
    phase: o.phase,
    mov: o.mov,
    t: o.t,
  });
  renderRoverSprite(buf, faces, P, {
    heading: o.heading || 0,
    scale: o.scale || 2,
    sun: o.sun ?? 55,
    anchorY: o.anchorY,
    bands: o.bands || 4,
  });
  return buf;
}
