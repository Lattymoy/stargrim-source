// ═══════════════════════════════════════════════════════════════
// crew-rig.mjs
//
// The Project Pace crew-rig — character renderer, walk cycle,
// pose solver, head sprite system, palette/customization.
// Extracted from crew-rig-prototype.html so both that prototype
// and movement-prototype.html (and any future prototype) share
// a single source of truth for the rig.
//
// PUBLIC API:
//   init({canvas, originX?, originY?})  — wire the canvas. Must be
//                                          called once before any draw
//                                          fn. originX/Y default to
//                                          canvas.width/2 and
//                                          canvas.height - 40.
//   setState({facing?, mode?, af?})     — update the rig's three
//                                          live driver variables.
//                                          Called per-frame by the
//                                          consumer's tick loop.
//   createDefaultPose()                 — fresh deep-cloned pose for
//                                          the consumer to mutate.
//                                          Per-prototype, never shared.
//
//   drawRiggedIdle(pose)                — render the character (idle
//                                          mode pose).
//   drawRiggedWalk(pose)                — render walk (uses af +
//                                          walkSpeed for cycle phase).
//   drawWeaponHold(pose), drawMeleeSwing(pose)  — extracted frame anims.
//   drawHead(j, pose), drawHeadAssembled(x, y, pose) — head only.
//   drawReferenceFrame(frame, pose)     — flat reference frame.
//   drawGround(), drawGridOverlay(pose) — overlays.
//   drawJointLabels(j, pose)            — debug joint labels.
//   drawRiggedPart(part, x, y, pose), drawWalkFramePart(...) — primitives.
//   resolveJoints(pose), interpWalkKeyframes(...)  — pose solvers.
//   getCurrentFrame()                   — frame selector for flat mode.
//   recolor(run), dot(...), bone(...)   — utility renderers.
//
//   Data exports:  IDLE_PARTS, ALL_FRAMES, WALK_KEYFRAMES,
//                  WEAPON_HOLD_FRAMES, MELEE_SWING_FRAMES, REST,
//                  JOINTS, JOINT_BY_NAME, DEFAULT_PALETTE,
//                  userPalette, savePalette.
//
// MODULE STATE (mutable via setState; readable via accessors):
//   facing: -1 | +1
//   mode:   'static' | 'walk' | 'idle' | 'weapon-hold' | 'melee' | 'aim' | 'shoot'
//   af:     animation accumulator (seconds, scaled by pose.walkSpeed in walk mode)
//
// IMPLEMENTATION NOTE: the rig was originally inlined in
// crew-rig-prototype.html with these as bare let/const at module
// scope. This file is a near-verbatim extraction; the const
// canvas/ctx/ORIGIN_X/ORIGIN_Y declarations were removed (now
// populated by init), and let facing/mode/af were lifted to the
// top of this file. Per-pixel rendering is byte-identical.
// ═══════════════════════════════════════════════════════════════

// ─── Module-internal state ────────────────────────────────────
let canvas = null;
let ctx = null;
let ORIGIN_X = 0;
let ORIGIN_Y = 0;
let facing = 1;
let mode = 'static';
let af = 0;

// ─── Public init / state ──────────────────────────────────────
export function init(opts) {
  canvas = opts.canvas;
  ctx = canvas.getContext('2d');
  ctx.imageSmoothingEnabled = false;
  ORIGIN_X = opts.originX != null ? opts.originX : canvas.width / 2;
  ORIGIN_Y = opts.originY != null ? opts.originY : canvas.height - 40;
}

export function setState(s) {
  if (s.facing !== undefined) facing = s.facing;
  if (s.mode !== undefined) mode = s.mode;
  if (s.af !== undefined) af = s.af;
}

export function getOrigin() {
  return { x: ORIGIN_X, y: ORIGIN_Y };
}
export function getCanvas() {
  return canvas;
}
export function getCtx() {
  return ctx;
}
export function getMode() {
  return mode;
}
export function getFacing() {
  return facing;
}
export function getAf() {
  return af;
}

// ═══════════════════════════════════════════════════════════════
// RIG BODY — extracted from crew-rig-prototype.html lines 328-4884.
// Lines marked "// REMOVED" originally declared module-internal
// state (canvas, ctx, ORIGIN_X/Y, facing, mode, af) and have been
// lifted to the module header above. UI-state declarations
// (renderMode, gridOverlay, lastFrameTime) were also removed —
// those belong in the prototype, not the rig.
// ═══════════════════════════════════════════════════════════════

// ─────────────────────────────────────────────────────────
// IK math — ported verbatim from project-fist
//   src/engine/fighter/parts/constants.js
//
// 2026-05-16: limb lengths reset to match the reference sprite
// sheet proportions. Native sprite is ~17 px tall — each world
// unit = 1 native pixel.
//   Arm: shoulder to wrist ~4 (L1=2 upper, L2=2 forearm)
//   Leg: hip to ankle  ~6 (L1=3 thigh, L2=3 shin)
// ─────────────────────────────────────────────────────────
const L1_ARM = 2;
const L2_ARM = 2;
const L1_LEG = 3;
const L2_LEG = 3;
const ARM_STRETCH = 1.3;

// solveElbow — ported from constants.js.
// Given shoulder (sx,sy), hand (hx,hy), bend dir (+1 or -1),
// returns elbow {x,y}.
function solveElbow(sx, sy, hx, hy, dir, L1, L2) {
  const dx = hx - sx;
  const dy = hy - sy;
  const d = Math.sqrt(dx * dx + dy * dy);
  if (d >= L1 + L2 - 0.5) {
    return { x: sx + (dx * L1) / d, y: sy + (dy * L1) / d };
  }
  if (d < 0.5) return { x: sx, y: sy + L1 * dir };
  const cosA = (L1 * L1 + d * d - L2 * L2) / (2 * L1 * d);
  const a = Math.acos(Math.max(-1, Math.min(1, cosA)));
  const la = Math.atan2(dy, dx);
  return {
    x: sx + Math.cos(la + dir * a) * L1,
    y: sy + Math.sin(la + dir * a) * L1,
  };
}

// solveArm — ported from constants.js. Stretch-clamps the hand
// when the target is past natural reach (relevant when crew aims
// a weapon at a far point — the arm extends but stops at reach).
function solveArm(sx, sy, tx, ty, dir, L1, L2, stretch = ARM_STRETCH) {
  const dx = tx - sx;
  const dy = ty - sy;
  const d = Math.sqrt(dx * dx + dy * dy);
  if (d < 0.5) {
    return { elbow: { x: sx, y: sy + L1 * dir }, hand: { x: tx, y: ty } };
  }
  const reach = (L1 + L2) * stretch;
  let hx = tx,
    hy = ty,
    dh = d;
  if (d > reach) {
    hx = sx + (dx * reach) / d;
    hy = sy + (dy * reach) / d;
    dh = reach;
  }
  const cosA = (L1 * L1 + dh * dh - L2 * L2) / (2 * L1 * dh);
  const a = Math.acos(Math.max(-1, Math.min(1, cosA)));
  const la = Math.atan2(hy - sy, hx - sx);
  return {
    elbow: { x: sx + Math.cos(la + dir * a) * L1, y: sy + Math.sin(la + dir * a) * L1 },
    hand: { x: hx, y: hy },
  };
}

// ═════════════════════════════════════════════════════════
// WALK_KEYFRAMES — ported VERBATIM from Project Fist's
// src/engine/fighter/parts/walkGeo.js. 4 keyframes interpolated
// with smoothstep give the lead/rear leg timing — feet visibly
// follow each other through the cycle instead of mirroring
// like two pendulums.
//
//   lStep / rStep : normalised foot X offset (-1..+1)
//   lLift / rLift : normalised foot lift (0..1)
//
// Caller scales by stride / liftPeak / facing.
// ═════════════════════════════════════════════════════════
const WALK_KEYFRAMES = [
  { lStep: 0.65, rStep: -0.4, lLift: 1.0, rLift: 0.0 }, // K0
  { lStep: -0.15, rStep: -1.0, lLift: 0.0, rLift: 0.0 }, // K1
  { lStep: -0.8, rStep: 0.0, lLift: 0.0, rLift: 0.8 }, // K2
  { lStep: -1.0, rStep: 0.25, lLift: 0.0, rLift: 0.0 }, // K3
];

// Interpolate WALK_KEYFRAMES at phase (radians). Smoothstep ease
// gives C1-continuous transitions (velocity = 0 at each keyframe).
function interpWalkKeyframes(phase, stride, effLift, fc) {
  const t = (((phase / (Math.PI * 2)) % 1) + 1) % 1;
  const N = WALK_KEYFRAMES.length;
  const segLen = 1 / N;
  const idx = Math.floor(t / segLen) % N;
  const u = (t - idx * segLen) / segLen;
  const ease = u * u * (3 - 2 * u);
  const k0 = WALK_KEYFRAMES[idx];
  const k1 = WALK_KEYFRAMES[(idx + 1) % N];
  const lerp = (a, b, x) => a + (b - a) * x;
  return {
    lStep: lerp(k0.lStep, k1.lStep, ease) * stride * fc,
    rStep: lerp(k0.rStep, k1.rStep, ease) * stride * fc,
    lLift: lerp(k0.lLift, k1.lLift, ease) * effLift,
    rLift: lerp(k0.rLift, k1.rLift, ease) * effLift,
  };
}

// ─────────────────────────────────────────────────────────
// Skeleton spec — reference-matched proportions.
//
// 2026-05-16: Mac locked in 1-to-1 reference match (uploads
// 14751.png + 14763.png). Body is 17 world units tall total,
// each unit ≈ 1 native pixel. Joint anchor Y-coords below were
// derived from analysis of the idle pose in the reference sheet.
//
// Vertical map (foot at y=0):
//   y 0–2   boots
//   y 2–7   pants
//   y 0-2    boots
//   y 2-5    pants
//   y 5-13   shirt + arms (back arm extends to top of pants)
//   y 13-14  shoulder / neck
//   y 14-21  head (chin to top-of-hair)
//
// 2026-05-17: idle re-extracted from 14770.jpg (Mac's clean
// reference) at F=30. 9×22 native with ALL detail layers:
// hand knuckles, armpit shadow, back arm sleeve+hand, pants
// light/shadow tones.
// ─────────────────────────────────────────────────────────
const REST = {
  hipMidY: 5,
  shoulderMidY: 13,
  neckY: 13.5,
  headPivotY: 14, // chin
  headRadius: 2,

  frontShoulderX: 1.5,
  backShoulderX: -1.5,
  frontShoulderY: 0,
  backShoulderY: 0,
  frontHipX: 1,
  backHipX: -1,

  upperArm: L1_ARM,
  forearm: L2_ARM,
  thigh: L1_LEG,
  shin: L2_LEG,
};

// ─────────────────────────────────────────────────────────
// Pose state. All coords in world space; facing flip is applied
// at render time only. f* = front, b* = back.
// ─────────────────────────────────────────────────────────
const pose = {
  zoom: 8,

  bodyAngle: 0,

  // Idle baseline: front hand in front of hip at gun-holding height,
  // back hand tucked at hip. Will be refined to match reference idle
  // frame 1 once body geometry is in.
  fHandX: 2,
  fHandY: 7,
  bHandX: -1,
  bHandY: 7,

  // Feet planted at ground (y=0). Slight stagger to read as standing.
  fFootX: 1.5,
  fFootY: 0,
  bFootX: -1.5,
  bFootY: 0,

  // Walk — ported from Project Fist's walkGeo.js tuning,
  // tuned for Pace's small side-view character.
  walkSpeed: 2.8, // cadence — brisk walk pace
  walkStride: 0.5, // foot X amplitude (subtle shuffle)
  walkLiftPeak: 1.0, // peak foot lift (rounded to integer)
  walkKneePush: 0, // knee X push (IK natural; slider exposed)
  walkHipSway: 1.0, // hip bob peak (rounded to integer)
  walkArmSwing: 1.0, // reserved (arms ride hipBob only)

  // Idle breath — same as before, amps small at new scale.
  idleSpeed: 1.2,
  idleBobAmp: 0.2,
  idleShoulderAmp: 0.15,
};

// REMOVED (now module-internal): let facing = 1;
// REMOVED (now module-internal): let mode = 'static';  // 'static' | 'walk' | 'idle' | 'aim' | 'shoot'
// REMOVED (now module-internal): let renderMode = 'rigged';  // 'rigged' | 'flat' | 'debug'
// REMOVED (now module-internal): let gridOverlay = false;    // grid coords overlay (for pixel-precise feedback)
// REMOVED (now module-internal): let af = 0;           // running animation phase counter
// REMOVED (now module-internal): let lastFrameTime = 0;
const defaultPose = JSON.parse(JSON.stringify(pose));

// ─────────────────────────────────────────────────────────
// Joint resolver — pure 2D, no projection. Returns world coords.
// Facing flip handled at draw time.
//
// Architecture:
//   1. Compute walk-phase values (foot positions, lifts, hip bob)
//   2. Compute spine column with body lean
//   3. Apply hip bob uniformly to every upper-body joint
//   4. Solve arms (slider hand targets)

// WEAPON_HOLD_FRAMES — 7-frame transition from idle into a
// one-hand or two-hand weapon ready stance. Extracted from
// reference-sheets/weapon-grip-and-melee.png via the
// tools/extract_animation_frames.py tool. Each frame is the
// FULL 7x22 character grid; the renderer composites idle legs
// at y=0..5 and the assembled head, so only the UPPER BODY
// (arms + torso) of these frames is what visibly changes.
// ─────────────────────────────────────────────────────────
const WEAPON_HOLD_FRAMES = [
  // === 01_idle ===
  {
    anchorX: 3.5,
    size: [7, 22],
    body: [
      { y: 21, x: 0, w: 1, c: '#1a1b21' },
      { y: 21, x: 1, w: 1, c: '#402514' },
      { y: 21, x: 2, w: 1, c: '#523018' },
      { y: 21, x: 3, w: 1, c: '#6d4023' },
      { y: 21, x: 4, w: 1, c: '#714124' },
      { y: 21, x: 5, w: 1, c: '#985a32' },
      { y: 21, x: 6, w: 1, c: '#412615' },
      { y: 20, x: 0, w: 1, c: '#2d1b0e' },
      { y: 20, x: 1, w: 1, c: '#3d2411' },
      { y: 20, x: 2, w: 1, c: '#5e361c' },
      { y: 20, x: 3, w: 1, c: '#734223' },
      { y: 20, x: 4, w: 1, c: '#7a4625' },
      { y: 20, x: 5, w: 1, c: '#7a4624' },
      { y: 20, x: 6, w: 1, c: '#5d371d' },
      { y: 19, x: 0, w: 1, c: '#2f1c0c' },
      { y: 19, x: 1, w: 1, c: '#402512' },
      { y: 19, x: 2, w: 1, c: '#64391d' },
      { y: 19, x: 3, w: 1, c: '#62381d' },
      { y: 19, x: 4, w: 1, c: '#643a1f' },
      { y: 19, x: 5, w: 1, c: '#794424' },
      { y: 19, x: 6, w: 1, c: '#5c361c' },
      { y: 18, x: 1, w: 1, c: '#3a2311' },
      { y: 18, x: 2, w: 1, c: '#4e2e17' },
      { y: 18, x: 3, w: 1, c: '#533119' },
      { y: 18, x: 4, w: 1, c: '#4f2f18' },
      { y: 18, x: 5, w: 1, c: '#4e2e17' },
      { y: 18, x: 6, w: 1, c: '#2e1d0e' },
      { y: 17, x: 0, w: 1, c: '#c8936b' },
      { y: 17, x: 1, w: 1, c: '#dda373' },
      { y: 17, x: 2, w: 1, c: '#ebaa79' },
      { y: 17, x: 3, w: 1, c: '#f4ae77' },
      { y: 17, x: 4, w: 1, c: '#f1a36c' },
      { y: 17, x: 5, w: 1, c: '#f4a56b' },
      { y: 17, x: 6, w: 1, c: '#f6ae78' },
      { y: 16, x: 0, w: 1, c: '#f6a872' },
      { y: 16, x: 1, w: 1, c: '#db9d6e' },
      { y: 16, x: 2, w: 1, c: '#e9ae80' },
      { y: 16, x: 3, w: 1, c: '#f3d1ba' },
      { y: 16, x: 4, w: 1, c: '#fafdfd' },
      { y: 16, x: 6, w: 1, c: '#f7a66c' },
      { y: 15, x: 0, w: 1, c: '#f5ad76' },
      { y: 15, x: 1, w: 1, c: '#dda272' },
      { y: 15, x: 2, w: 1, c: '#eaad7d' },
      { y: 15, x: 3, w: 1, c: '#f4c9a4' },
      { y: 15, x: 4, w: 1, c: '#f5f5f5' },
      { y: 15, x: 6, w: 1, c: '#f5b180' },
      { y: 14, x: 0, w: 1, c: '#7d5845' },
      { y: 14, x: 1, w: 1, c: '#e3a777' },
      { y: 14, x: 2, w: 1, c: '#f1ae77' },
      { y: 14, x: 3, w: 1, c: '#f7ba8f' },
      { y: 14, x: 4, w: 1, c: '#f4c9a7' },
      { y: 14, x: 5, w: 1, c: '#9e6343' },
      { y: 14, x: 6, w: 1, c: '#f7a970' },
      { y: 13, x: 0, w: 1, c: '#191a1f' },
      { y: 13, x: 1, w: 1, c: '#edb382' },
      { y: 13, x: 2, w: 1, c: '#f7ac6d' },
      { y: 13, x: 3, w: 1, c: '#f7b177' },
      { y: 13, x: 4, w: 1, c: '#f8af75' },
      { y: 13, x: 5, w: 1, c: '#f3a56b' },
      { y: 13, x: 6, w: 1, c: '#f7a76d' },
      { y: 12, x: 0, w: 1, c: '#18191e' },
      { y: 12, x: 1, w: 1, c: '#263255' },
      { y: 12, x: 2, w: 1, c: '#252e4a' },
      { y: 12, x: 3, w: 1, c: '#2b2d41' },
      { y: 12, x: 4, w: 1, c: '#2f2f3e' },
      { y: 12, x: 5, w: 1, c: '#232c47' },
      { y: 12, x: 6, w: 1, c: '#1a1b21' },
      { y: 11, x: 0, w: 1, c: '#232d4d' },
      { y: 11, x: 1, w: 1, c: '#242e4e' },
      { y: 11, x: 2, w: 1, c: '#252f50' },
      { y: 11, x: 3, w: 1, c: '#232e4e' },
      { y: 11, x: 4, w: 1, c: '#232f4d' },
      { y: 11, x: 5, w: 1, c: '#242f4f' },
      { y: 11, x: 6, w: 1, c: '#1c2233' },
      { y: 10, x: 0, w: 1, c: '#232f4e' },
      { y: 10, x: 1, w: 1, c: '#222c48' },
      { y: 10, x: 2, w: 1, c: '#242e4b' },
      { y: 10, x: 3, w: 1, c: '#252f4f' },
      { y: 10, x: 4, w: 1, c: '#25304e' },
      { y: 10, x: 5, w: 1, c: '#242f4e' },
      { y: 10, x: 6, w: 1, c: '#1c2233' },
      { y: 9, x: 0, w: 1, c: '#242f4d' },
      { y: 9, x: 1, w: 1, c: '#232e45' },
      { y: 9, x: 2, w: 1, c: '#243151' },
      { y: 9, x: 3, w: 1, c: '#23304e' },
      { y: 9, x: 4, w: 1, c: '#232d4b' },
      { y: 9, x: 5, w: 1, c: '#242e4c' },
      { y: 9, x: 6, w: 1, c: '#1c2234' },
      { y: 8, x: 0, w: 1, c: '#efae80' },
      { y: 8, x: 1, w: 1, c: '#463933' },
      { y: 8, x: 2, w: 1, c: '#232d4a' },
      { y: 8, x: 3, w: 1, c: '#232e4c' },
      { y: 8, x: 4, w: 1, c: '#232e4c' },
      { y: 8, x: 5, w: 1, c: '#242e4d' },
      { y: 8, x: 6, w: 1, c: '#a5724f' },
      { y: 7, x: 0, w: 1, c: '#f4a56e' },
      { y: 7, x: 1, w: 1, c: '#453527' },
      { y: 7, x: 2, w: 1, c: '#222f4c' },
      { y: 7, x: 3, w: 1, c: '#242e4e' },
      { y: 7, x: 4, w: 1, c: '#232d4b' },
      { y: 7, x: 5, w: 1, c: '#20273e' },
      { y: 7, x: 6, w: 1, c: '#aa724e' },
      { y: 6, x: 0, w: 1, c: '#f5a269' },
      { y: 6, x: 1, w: 1, c: '#eb9f69' },
      { y: 6, x: 2, w: 1, c: '#181d28' },
      { y: 6, x: 3, w: 1, c: '#212535' },
      { y: 6, x: 4, w: 1, c: '#232d4c' },
      { y: 6, x: 5, w: 1, c: '#232b41' },
      { y: 6, x: 6, w: 1, c: '#ae7650' },
      { y: 5, x: 0, w: 1, c: '#f7a66c' },
      { y: 5, x: 1, w: 1, c: '#f6a56b' },
      { y: 5, x: 2, w: 1, c: '#453024' },
      { y: 5, x: 3, w: 1, c: '#51331f' },
      { y: 5, x: 4, w: 1, c: '#4e3426' },
      { y: 5, x: 5, w: 1, c: '#38241c' },
      { y: 5, x: 6, w: 1, c: '#ae724c' },
      { y: 4, x: 0, w: 1, c: '#df9863' },
      { y: 4, x: 1, w: 1, c: '#e5925c' },
      { y: 4, x: 2, w: 1, c: '#532d18' },
      { y: 4, x: 3, w: 1, c: '#59341a' },
      { y: 4, x: 4, w: 1, c: '#59351c' },
      { y: 4, x: 5, w: 1, c: '#462a17' },
      { y: 4, x: 6, w: 1, c: '#996846' },
      { y: 3, x: 0, w: 1, c: '#442815' },
      { y: 3, x: 1, w: 1, c: '#693d1f' },
      { y: 3, x: 2, w: 1, c: '#663b1f' },
      { y: 3, x: 3, w: 1, c: '#5e361c' },
      { y: 3, x: 4, w: 1, c: '#5a351d' },
      { y: 3, x: 5, w: 1, c: '#5a351d' },
      { y: 3, x: 6, w: 1, c: '#191a1f' },
      { y: 2, x: 0, w: 1, c: '#693c1e' },
      { y: 2, x: 1, w: 1, c: '#66391e' },
      { y: 2, x: 2, w: 1, c: '#63381e' },
      { y: 2, x: 3, w: 1, c: '#5f371d' },
      { y: 2, x: 4, w: 1, c: '#5e371d' },
      { y: 2, x: 5, w: 1, c: '#61391e' },
      { y: 2, x: 6, w: 1, c: '#191a20' },
      { y: 1, x: 0, w: 1, c: '#693c1e' },
      { y: 1, x: 1, w: 1, c: '#673b1f' },
      { y: 1, x: 2, w: 1, c: '#4c2e1b' },
      { y: 1, x: 3, w: 1, c: '#4e2f1c' },
      { y: 1, x: 4, w: 1, c: '#53321c' },
      { y: 1, x: 5, w: 1, c: '#61391d' },
      { y: 1, x: 6, w: 1, c: '#18191f' },
      { y: 0, x: 0, w: 1, c: '#6b3c1f' },
      { y: 0, x: 1, w: 1, c: '#6a3b1e' },
      { y: 0, x: 2, w: 1, c: '#222125' },
      { y: 0, x: 3, w: 1, c: '#412c20' },
      { y: 0, x: 4, w: 1, c: '#55321d' },
      { y: 0, x: 5, w: 1, c: '#6b3c1f' },
      { y: 0, x: 6, w: 1, c: '#181a1f' },
    ],
  },
  // === 02_prepare ===
  {
    anchorX: 3.5,
    size: [7, 22],
    body: [
      { y: 21, x: 0, w: 1, c: '#1a1a20' },
      { y: 21, x: 1, w: 1, c: '#341e0f' },
      { y: 21, x: 2, w: 1, c: '#4f2d16' },
      { y: 21, x: 3, w: 1, c: '#63381d' },
      { y: 21, x: 4, w: 1, c: '#754122' },
      { y: 21, x: 5, w: 1, c: '#94562d' },
      { y: 21, x: 6, w: 1, c: '#38271c' },
      { y: 20, x: 0, w: 1, c: '#2c1b0d' },
      { y: 20, x: 1, w: 1, c: '#38220f' },
      { y: 20, x: 2, w: 1, c: '#63391e' },
      { y: 20, x: 3, w: 1, c: '#673a1f' },
      { y: 20, x: 4, w: 1, c: '#774423' },
      { y: 20, x: 5, w: 1, c: '#794523' },
      { y: 20, x: 6, w: 1, c: '#5c361d' },
      { y: 19, x: 0, w: 1, c: '#2b1a0d' },
      { y: 19, x: 1, w: 1, c: '#372110' },
      { y: 19, x: 2, w: 1, c: '#6c3d1f' },
      { y: 19, x: 3, w: 1, c: '#653b1e' },
      { y: 19, x: 4, w: 1, c: '#62391f' },
      { y: 19, x: 5, w: 1, c: '#774424' },
      { y: 19, x: 6, w: 1, c: '#5c371d' },
      { y: 18, x: 1, w: 1, c: '#3a2212' },
      { y: 18, x: 2, w: 1, c: '#492915' },
      { y: 18, x: 3, w: 1, c: '#4b2c17' },
      { y: 18, x: 4, w: 1, c: '#4d2e17' },
      { y: 18, x: 5, w: 1, c: '#422715' },
      { y: 18, x: 6, w: 1, c: '#2a1a0f' },
      { y: 17, x: 0, w: 1, c: '#c38a62' },
      { y: 17, x: 1, w: 1, c: '#db9e71' },
      { y: 17, x: 2, w: 1, c: '#ebae7e' },
      { y: 17, x: 3, w: 1, c: '#edaa73' },
      { y: 17, x: 4, w: 1, c: '#f5a86f' },
      { y: 17, x: 5, w: 1, c: '#f8b079' },
      { y: 17, x: 6, w: 1, c: '#f4b07b' },
      { y: 16, x: 0, w: 1, c: '#f5a972' },
      { y: 16, x: 1, w: 1, c: '#d89b6c' },
      { y: 16, x: 2, w: 1, c: '#efb081' },
      { y: 16, x: 3, w: 1, c: '#f1b891' },
      { y: 16, x: 4, w: 1, c: '#faf9f8' },
      { y: 16, x: 6, w: 1, c: '#f5b27f' },
      { y: 15, x: 0, w: 1, c: '#f3a970' },
      { y: 15, x: 1, w: 1, c: '#d99f6f' },
      { y: 15, x: 2, w: 1, c: '#efb586' },
      { y: 15, x: 3, w: 1, c: '#f1b589' },
      { y: 15, x: 4, w: 1, c: '#f6f5f5' },
      { y: 15, x: 6, w: 1, c: '#f4ab73' },
      { y: 14, x: 0, w: 1, c: '#745242' },
      { y: 14, x: 1, w: 1, c: '#e0a16f' },
      { y: 14, x: 2, w: 1, c: '#f3ad77' },
      { y: 14, x: 3, w: 1, c: '#f7ab77' },
      { y: 14, x: 4, w: 1, c: '#f9d8bc' },
      { y: 14, x: 5, w: 1, c: '#aa6f47' },
      { y: 14, x: 6, w: 1, c: '#f2aa70' },
      { y: 13, x: 0, w: 1, c: '#1c1c21' },
      { y: 13, x: 1, w: 1, c: '#f1c293' },
      { y: 13, x: 2, w: 1, c: '#f8ad70' },
      { y: 13, x: 3, w: 1, c: '#f7b27c' },
      { y: 13, x: 4, w: 1, c: '#f7ac71' },
      { y: 13, x: 5, w: 1, c: '#f6ac73' },
      { y: 13, x: 6, w: 1, c: '#f4b280' },
      { y: 12, x: 0, w: 1, c: '#1e2332' },
      { y: 12, x: 1, w: 1, c: '#283352' },
      { y: 12, x: 2, w: 1, c: '#212944' },
      { y: 12, x: 3, w: 1, c: '#222a46' },
      { y: 12, x: 4, w: 1, c: '#2a2d43' },
      { y: 12, x: 5, w: 1, c: '#1c2235' },
      { y: 12, x: 6, w: 1, c: '#17191f' },
      { y: 11, x: 0, w: 1, c: '#99725a' },
      { y: 11, x: 1, w: 1, c: '#595157' },
      { y: 11, x: 2, w: 1, c: '#212f50' },
      { y: 11, x: 3, w: 1, c: '#dd9b6f' },
      { y: 11, x: 4, w: 1, c: '#212c49' },
      { y: 11, x: 5, w: 1, c: '#202844' },
      { y: 11, x: 6, w: 1, c: '#1a1e2b' },
      { y: 10, x: 0, w: 1, c: '#f0a66b' },
      { y: 10, x: 1, w: 1, c: '#e89c65' },
      { y: 10, x: 2, w: 1, c: '#f5ab71' },
      { y: 10, x: 3, w: 1, c: '#f5aa70' },
      { y: 10, x: 4, w: 1, c: '#f1a870' },
      { y: 10, x: 5, w: 1, c: '#232d4d' },
      { y: 10, x: 6, w: 1, c: '#1c2132' },
      { y: 9, x: 0, w: 1, c: '#e79b63' },
      { y: 9, x: 1, w: 1, c: '#e79b66' },
      { y: 9, x: 2, w: 1, c: '#eca46d' },
      { y: 9, x: 3, w: 1, c: '#f6ab74' },
      { y: 9, x: 4, w: 1, c: '#81615d' },
      { y: 9, x: 5, w: 1, c: '#1b2843' },
      { y: 9, x: 6, w: 1, c: '#1c2130' },
      { y: 8, x: 0, w: 1, c: '#1f283e' },
      { y: 8, x: 1, w: 1, c: '#1e273d' },
      { y: 8, x: 2, w: 1, c: '#212c47' },
      { y: 8, x: 3, w: 1, c: '#212b45' },
      { y: 8, x: 4, w: 1, c: '#1e2843' },
      { y: 8, x: 5, w: 1, c: '#785b51' },
      { y: 8, x: 6, w: 1, c: '#ca8e64' },
      { y: 7, x: 0, w: 1, c: '#1d243a' },
      { y: 7, x: 1, w: 1, c: '#1e263b' },
      { y: 7, x: 2, w: 1, c: '#1f2943' },
      { y: 7, x: 3, w: 1, c: '#202943' },
      { y: 7, x: 4, w: 1, c: '#202a46' },
      { y: 7, x: 5, w: 1, c: '#7c5c50' },
      { y: 7, x: 6, w: 1, c: '#c6875a' },
      { y: 6, x: 0, w: 1, c: '#472d20' },
      { y: 6, x: 1, w: 1, c: '#422c21' },
      { y: 6, x: 2, w: 1, c: '#191b25' },
      { y: 6, x: 3, w: 1, c: '#1f283f' },
      { y: 6, x: 4, w: 1, c: '#242b43' },
      { y: 6, x: 5, w: 1, c: '#523523' },
      { y: 6, x: 6, w: 1, c: '#c4895e' },
      { y: 5, x: 0, w: 1, c: '#59351f' },
      { y: 5, x: 1, w: 1, c: '#5f3821' },
      { y: 5, x: 2, w: 1, c: '#4b2e1b' },
      { y: 5, x: 3, w: 1, c: '#4a3020' },
      { y: 5, x: 4, w: 1, c: '#482e22' },
      { y: 5, x: 5, w: 1, c: '#452a17' },
      { y: 5, x: 6, w: 1, c: '#bf8259' },
      { y: 4, x: 0, w: 1, c: '#61381c' },
      { y: 4, x: 1, w: 1, c: '#64391d' },
      { y: 4, x: 2, w: 1, c: '#4f2e19' },
      { y: 4, x: 3, w: 1, c: '#53311b' },
      { y: 4, x: 4, w: 1, c: '#53321c' },
      { y: 4, x: 5, w: 1, c: '#462a15' },
      { y: 4, x: 6, w: 1, c: '#a77753' },
      { y: 3, x: 0, w: 1, c: '#65391e' },
      { y: 3, x: 1, w: 1, c: '#63381d' },
      { y: 3, x: 2, w: 1, c: '#60361d' },
      { y: 3, x: 3, w: 1, c: '#54321b' },
      { y: 3, x: 4, w: 1, c: '#56331c' },
      { y: 3, x: 5, w: 1, c: '#56331b' },
      { y: 3, x: 6, w: 1, c: '#1c1d22' },
      { y: 2, x: 0, w: 1, c: '#663b1f' },
      { y: 2, x: 1, w: 1, c: '#653a1d' },
      { y: 2, x: 2, w: 1, c: '#63381c' },
      { y: 2, x: 3, w: 1, c: '#512f1b' },
      { y: 2, x: 4, w: 1, c: '#52301a' },
      { y: 2, x: 5, w: 1, c: '#54311b' },
      { y: 2, x: 6, w: 1, c: '#181a20' },
      { y: 1, x: 0, w: 1, c: '#5f371e' },
      { y: 1, x: 1, w: 1, c: '#61381d' },
      { y: 1, x: 2, w: 1, c: '#432818' },
      { y: 1, x: 3, w: 1, c: '#492c1a' },
      { y: 1, x: 4, w: 1, c: '#4c2e1a' },
      { y: 1, x: 5, w: 1, c: '#59341b' },
      { y: 1, x: 6, w: 1, c: '#191b21' },
      { y: 0, x: 0, w: 1, c: '#5f371d' },
      { y: 0, x: 1, w: 1, c: '#4f2f19' },
      { y: 0, x: 2, w: 1, c: '#1c1e24' },
      { y: 0, x: 3, w: 1, c: '#252225' },
      { y: 0, x: 4, w: 1, c: '#4a2c1a' },
      { y: 0, x: 5, w: 1, c: '#62361c' },
      { y: 0, x: 6, w: 1, c: '#181a21' },
    ],
  },
  // === 03_reach ===
  {
    anchorX: 3.5,
    size: [7, 22],
    body: [
      { y: 21, x: 0, w: 1, c: '#1a1c21' },
      { y: 21, x: 1, w: 1, c: '#392210' },
      { y: 21, x: 2, w: 1, c: '#4e2d18' },
      { y: 21, x: 3, w: 1, c: '#774424' },
      { y: 21, x: 4, w: 1, c: '#734121' },
      { y: 21, x: 5, w: 1, c: '#90512b' },
      { y: 21, x: 6, w: 1, c: '#33241b' },
      { y: 20, x: 0, w: 1, c: '#2d1c0f' },
      { y: 20, x: 1, w: 1, c: '#382210' },
      { y: 20, x: 2, w: 1, c: '#60381e' },
      { y: 20, x: 3, w: 1, c: '#734122' },
      { y: 20, x: 4, w: 1, c: '#774523' },
      { y: 20, x: 5, w: 1, c: '#774422' },
      { y: 20, x: 6, w: 1, c: '#5d361e' },
      { y: 19, x: 0, w: 1, c: '#2e1d0e' },
      { y: 19, x: 1, w: 1, c: '#3a2211' },
      { y: 19, x: 2, w: 1, c: '#6c3f21' },
      { y: 19, x: 3, w: 1, c: '#64391e' },
      { y: 19, x: 4, w: 1, c: '#623a1f' },
      { y: 19, x: 5, w: 1, c: '#734223' },
      { y: 19, x: 6, w: 1, c: '#5c361d' },
      { y: 18, x: 0, w: 1, c: '#1c130a' },
      { y: 18, x: 1, w: 1, c: '#372111' },
      { y: 18, x: 2, w: 1, c: '#4a2b17' },
      { y: 18, x: 3, w: 1, c: '#4e2d18' },
      { y: 18, x: 4, w: 1, c: '#4e2f18' },
      { y: 18, x: 5, w: 1, c: '#4b2b17' },
      { y: 18, x: 6, w: 1, c: '#311e0e' },
      { y: 17, x: 0, w: 1, c: '#c18860' },
      { y: 17, x: 1, w: 1, c: '#daa377' },
      { y: 17, x: 2, w: 1, c: '#f1b785' },
      { y: 17, x: 3, w: 1, c: '#f2ab75' },
      { y: 17, x: 4, w: 1, c: '#f6a970' },
      { y: 17, x: 5, w: 1, c: '#f4aa71' },
      { y: 17, x: 6, w: 1, c: '#fab279' },
      { y: 16, x: 0, w: 1, c: '#f5ab78' },
      { y: 16, x: 1, w: 1, c: '#d99d6e' },
      { y: 16, x: 2, w: 1, c: '#eeaf7d' },
      { y: 16, x: 3, w: 1, c: '#f7d6ba' },
      { y: 16, x: 4, w: 1, c: '#faf6f4' },
      { y: 16, x: 6, w: 1, c: '#f7a970' },
      { y: 15, x: 0, w: 1, c: '#f3a56d' },
      { y: 15, x: 1, w: 1, c: '#d79b6b' },
      { y: 15, x: 2, w: 1, c: '#efb484' },
      { y: 15, x: 3, w: 1, c: '#f6cfb2' },
      { y: 15, x: 4, w: 1, c: '#fcfbfb' },
      { y: 15, x: 6, w: 1, c: '#f5ae78' },
      { y: 14, x: 0, w: 1, c: '#6d5244' },
      { y: 14, x: 1, w: 1, c: '#e4a878' },
      { y: 14, x: 2, w: 1, c: '#f4ae78' },
      { y: 14, x: 3, w: 1, c: '#f7be8f' },
      { y: 14, x: 4, w: 1, c: '#f8cdaa' },
      { y: 14, x: 5, w: 1, c: '#a06946' },
      { y: 14, x: 6, w: 1, c: '#f5a568' },
      { y: 13, x: 0, w: 1, c: '#1b1c23' },
      { y: 13, x: 1, w: 1, c: '#f2b984' },
      { y: 13, x: 2, w: 1, c: '#f8ae70' },
      { y: 13, x: 3, w: 1, c: '#f8ac71' },
      { y: 13, x: 4, w: 1, c: '#f7ab6f' },
      { y: 13, x: 5, w: 1, c: '#f4a466' },
      { y: 13, x: 6, w: 1, c: '#f8ac74' },
      { y: 12, x: 0, w: 1, c: '#1d2336' },
      { y: 12, x: 1, w: 1, c: '#232d4e' },
      { y: 12, x: 2, w: 1, c: '#212b45' },
      { y: 12, x: 3, w: 1, c: '#252b43' },
      { y: 12, x: 4, w: 1, c: '#262b44' },
      { y: 12, x: 5, w: 1, c: '#1e2431' },
      { y: 12, x: 6, w: 1, c: '#1a1b21' },
      { y: 11, x: 0, w: 1, c: '#232d4c' },
      { y: 11, x: 1, w: 1, c: '#222c4a' },
      { y: 11, x: 2, w: 1, c: '#222d4b' },
      { y: 11, x: 3, w: 1, c: '#222c4a' },
      { y: 11, x: 4, w: 1, c: '#242e4c' },
      { y: 11, x: 5, w: 1, c: '#222c48' },
      { y: 11, x: 6, w: 1, c: '#d38f5f' },
      { y: 10, x: 0, w: 1, c: '#212a43' },
      { y: 10, x: 1, w: 1, c: '#202943' },
      { y: 10, x: 2, w: 1, c: '#212a48' },
      { y: 10, x: 3, w: 1, c: '#212c4a' },
      { y: 10, x: 4, w: 1, c: '#222c4a' },
      { y: 10, x: 5, w: 1, c: '#263048' },
      { y: 10, x: 6, w: 1, c: '#d49260' },
      { y: 9, x: 0, w: 1, c: '#202639' },
      { y: 9, x: 1, w: 1, c: '#212a45' },
      { y: 9, x: 2, w: 1, c: '#222c49' },
      { y: 9, x: 3, w: 1, c: '#222a49' },
      { y: 9, x: 4, w: 1, c: '#212b49' },
      { y: 9, x: 5, w: 1, c: '#171c29' },
      { y: 9, x: 6, w: 1, c: '#191b20' },
      { y: 8, x: 0, w: 1, c: '#20273a' },
      { y: 8, x: 1, w: 1, c: '#222a44' },
      { y: 8, x: 2, w: 1, c: '#212a44' },
      { y: 8, x: 3, w: 1, c: '#222a44' },
      { y: 8, x: 4, w: 1, c: '#212a46' },
      { y: 8, x: 5, w: 1, c: '#313139' },
      { y: 8, x: 6, w: 1, c: '#191a1f' },
      { y: 7, x: 0, w: 1, c: '#21283d' },
      { y: 7, x: 1, w: 1, c: '#20273c' },
      { y: 7, x: 2, w: 1, c: '#222a43' },
      { y: 7, x: 3, w: 1, c: '#232a43' },
      { y: 7, x: 4, w: 1, c: '#21273d' },
      { y: 7, x: 5, w: 1, c: '#232937' },
      { y: 7, x: 6, w: 1, c: '#191b20' },
      { y: 6, x: 0, w: 1, c: '#482f24' },
      { y: 6, x: 1, w: 1, c: '#202738' },
      { y: 6, x: 2, w: 1, c: '#192035' },
      { y: 6, x: 3, w: 1, c: '#402e28' },
      { y: 6, x: 4, w: 1, c: '#4c2f1f' },
      { y: 6, x: 5, w: 1, c: '#4d2f20' },
      { y: 6, x: 6, w: 1, c: '#19191e' },
      { y: 5, x: 0, w: 1, c: '#603921' },
      { y: 5, x: 1, w: 1, c: '#5e3821' },
      { y: 5, x: 2, w: 1, c: '#56341f' },
      { y: 5, x: 3, w: 1, c: '#482e21' },
      { y: 5, x: 4, w: 1, c: '#50301c' },
      { y: 5, x: 5, w: 1, c: '#51311b' },
      { y: 5, x: 6, w: 1, c: '#1a1b1f' },
      { y: 4, x: 0, w: 1, c: '#64391e' },
      { y: 4, x: 1, w: 1, c: '#65391d' },
      { y: 4, x: 2, w: 1, c: '#663a1d' },
      { y: 4, x: 3, w: 1, c: '#50301b' },
      { y: 4, x: 4, w: 1, c: '#4d2d1a' },
      { y: 4, x: 5, w: 1, c: '#4d2e1a' },
      { y: 4, x: 6, w: 1, c: '#1d1e23' },
      { y: 3, x: 0, w: 1, c: '#683b1e' },
      { y: 3, x: 1, w: 1, c: '#673a1e' },
      { y: 3, x: 2, w: 1, c: '#62371f' },
      { y: 3, x: 3, w: 1, c: '#4d2e19' },
      { y: 3, x: 4, w: 1, c: '#502f1a' },
      { y: 3, x: 5, w: 1, c: '#502f1a' },
      { y: 3, x: 6, w: 1, c: '#171921' },
      { y: 2, x: 0, w: 1, c: '#673a1e' },
      { y: 2, x: 1, w: 1, c: '#693b1d' },
      { y: 2, x: 2, w: 1, c: '#653c22' },
      { y: 2, x: 3, w: 1, c: '#4b2c19' },
      { y: 2, x: 4, w: 1, c: '#4c2e1a' },
      { y: 2, x: 5, w: 1, c: '#502f1b' },
      { y: 2, x: 6, w: 1, c: '#302520' },
      { y: 1, x: 0, w: 1, c: '#643a1d' },
      { y: 1, x: 1, w: 1, c: '#59331a' },
      { y: 1, x: 2, w: 1, c: '#13171f' },
      { y: 1, x: 3, w: 1, c: '#492c18' },
      { y: 1, x: 4, w: 1, c: '#4b2d1a' },
      { y: 1, x: 5, w: 1, c: '#4d2e19' },
      { y: 1, x: 6, w: 1, c: '#52311c' },
      { y: 0, x: 0, w: 1, c: '#5e351b' },
      { y: 0, x: 1, w: 1, c: '#502f1c' },
      { y: 0, x: 2, w: 1, c: '#1a1c22' },
      { y: 0, x: 3, w: 1, c: '#1d1d22' },
      { y: 0, x: 4, w: 1, c: '#4e2d18' },
      { y: 0, x: 5, w: 1, c: '#4e2e1a' },
      { y: 0, x: 6, w: 1, c: '#5f361d' },
    ],
  },
  // === 04_grip_1h ===
  {
    anchorX: 3.5,
    size: [7, 22],
    body: [
      { y: 21, x: 0, w: 1, c: '#1a1b21' },
      { y: 21, x: 1, w: 1, c: '#3c2310' },
      { y: 21, x: 2, w: 1, c: '#4f2e17' },
      { y: 21, x: 3, w: 1, c: '#58341b' },
      { y: 21, x: 4, w: 1, c: '#714022' },
      { y: 21, x: 5, w: 1, c: '#92532c' },
      { y: 21, x: 6, w: 1, c: '#492914' },
      { y: 20, x: 0, w: 1, c: '#2e1c0e' },
      { y: 20, x: 1, w: 1, c: '#3b2311' },
      { y: 20, x: 2, w: 1, c: '#61391e' },
      { y: 20, x: 3, w: 1, c: '#62391e' },
      { y: 20, x: 4, w: 1, c: '#784422' },
      { y: 20, x: 5, w: 1, c: '#754322' },
      { y: 20, x: 6, w: 1, c: '#5d361b' },
      { y: 19, x: 0, w: 1, c: '#2e1c0d' },
      { y: 19, x: 1, w: 1, c: '#3a2210' },
      { y: 19, x: 2, w: 1, c: '#6b3c1f' },
      { y: 19, x: 3, w: 1, c: '#61381d' },
      { y: 19, x: 4, w: 1, c: '#61381c' },
      { y: 19, x: 5, w: 1, c: '#774323' },
      { y: 19, x: 6, w: 1, c: '#5c351a' },
      { y: 18, x: 0, w: 1, c: '#201409' },
      { y: 18, x: 1, w: 1, c: '#3a2211' },
      { y: 18, x: 2, w: 1, c: '#4b2c17' },
      { y: 18, x: 3, w: 1, c: '#502e17' },
      { y: 18, x: 4, w: 1, c: '#523018' },
      { y: 18, x: 5, w: 1, c: '#452815' },
      { y: 18, x: 6, w: 1, c: '#241509' },
      { y: 17, x: 0, w: 1, c: '#bc885d' },
      { y: 17, x: 1, w: 1, c: '#daa173' },
      { y: 17, x: 2, w: 1, c: '#f6b886' },
      { y: 17, x: 3, w: 1, c: '#eeaf78' },
      { y: 17, x: 4, w: 1, c: '#f6a86f' },
      { y: 17, x: 5, w: 1, c: '#f4aa71' },
      { y: 17, x: 6, w: 1, c: '#f3ad75' },
      { y: 16, x: 0, w: 1, c: '#f4ab75' },
      { y: 16, x: 1, w: 1, c: '#da9f70' },
      { y: 16, x: 2, w: 1, c: '#efae7d' },
      { y: 16, x: 3, w: 1, c: '#f0b282' },
      { y: 16, x: 4, w: 1, c: '#f9f8f7' },
      { y: 16, x: 6, w: 1, c: '#f5af79' },
      { y: 15, x: 0, w: 1, c: '#f3a46b' },
      { y: 15, x: 1, w: 1, c: '#da9e6f' },
      { y: 15, x: 2, w: 1, c: '#f0b583' },
      { y: 15, x: 3, w: 1, c: '#f1b78a' },
      { y: 15, x: 4, w: 1, c: '#f7f6f6' },
      { y: 15, x: 6, w: 1, c: '#f6aa70' },
      { y: 14, x: 0, w: 1, c: '#6b4f3f' },
      { y: 14, x: 1, w: 1, c: '#e5ab7d' },
      { y: 14, x: 2, w: 1, c: '#f4ae76' },
      { y: 14, x: 3, w: 1, c: '#f5a56d' },
      { y: 14, x: 4, w: 1, c: '#f8c296' },
      { y: 14, x: 5, w: 1, c: '#a86c45' },
      { y: 14, x: 6, w: 1, c: '#f9b47d' },
      { y: 13, x: 0, w: 1, c: '#1a1b20' },
      { y: 13, x: 1, w: 1, c: '#efb580' },
      { y: 13, x: 2, w: 1, c: '#f7b377' },
      { y: 13, x: 3, w: 1, c: '#f8ae78' },
      { y: 13, x: 4, w: 1, c: '#f8b781' },
      { y: 13, x: 5, w: 1, c: '#f8b37a' },
      { y: 13, x: 6, w: 1, c: '#f6a96f' },
      { y: 12, x: 0, w: 1, c: '#212635' },
      { y: 12, x: 1, w: 1, c: '#222f4d' },
      { y: 12, x: 2, w: 1, c: '#232b42' },
      { y: 12, x: 3, w: 1, c: '#212940' },
      { y: 12, x: 4, w: 1, c: '#2c2e44' },
      { y: 12, x: 5, w: 1, c: '#1b1d23' },
      { y: 12, x: 6, w: 1, c: '#181920' },
      { y: 11, x: 0, w: 1, c: '#232d49' },
      { y: 11, x: 1, w: 1, c: '#263255' },
      { y: 11, x: 2, w: 1, c: '#253254' },
      { y: 11, x: 3, w: 1, c: '#263250' },
      { y: 11, x: 4, w: 1, c: '#262f4a' },
      { y: 11, x: 5, w: 1, c: '#21273e' },
      { y: 11, x: 6, w: 1, c: '#1a1a1d' },
      { y: 10, x: 0, w: 1, c: '#232e4a' },
      { y: 10, x: 1, w: 1, c: '#263152' },
      { y: 10, x: 2, w: 1, c: '#273455' },
      { y: 10, x: 3, w: 1, c: '#7f6d66' },
      { y: 10, x: 4, w: 1, c: '#f2ad75' },
      { y: 10, x: 5, w: 1, c: '#f3a46a' },
      { y: 10, x: 6, w: 1, c: '#f4a56b' },
      { y: 9, x: 0, w: 1, c: '#20283d' },
      { y: 9, x: 1, w: 1, c: '#212840' },
      { y: 9, x: 2, w: 1, c: '#1f2840' },
      { y: 9, x: 3, w: 1, c: '#c88b64' },
      { y: 9, x: 4, w: 1, c: '#eea26c' },
      { y: 9, x: 5, w: 1, c: '#f3a56b' },
      { y: 9, x: 6, w: 1, c: '#f3a56b' },
      { y: 8, x: 0, w: 1, c: '#21283f' },
      { y: 8, x: 1, w: 1, c: '#20283e' },
      { y: 8, x: 2, w: 1, c: '#20283f' },
      { y: 8, x: 3, w: 1, c: '#20273e' },
      { y: 8, x: 4, w: 1, c: '#222b43' },
      { y: 8, x: 5, w: 1, c: '#1f2025' },
      { y: 8, x: 6, w: 1, c: '#18191e' },
      { y: 7, x: 0, w: 1, c: '#1f263c' },
      { y: 7, x: 1, w: 1, c: '#20273b' },
      { y: 7, x: 2, w: 1, c: '#212942' },
      { y: 7, x: 3, w: 1, c: '#212942' },
      { y: 7, x: 4, w: 1, c: '#212940' },
      { y: 7, x: 5, w: 1, c: '#1c1c20' },
      { y: 7, x: 6, w: 1, c: '#1a1b1f' },
      { y: 6, x: 0, w: 1, c: '#21293f' },
      { y: 6, x: 1, w: 1, c: '#20283c' },
      { y: 6, x: 2, w: 1, c: '#1c202e' },
      { y: 6, x: 3, w: 1, c: '#2c2b3d' },
      { y: 6, x: 4, w: 1, c: '#4d2f22' },
      { y: 6, x: 5, w: 1, c: '#262322' },
      { y: 6, x: 6, w: 1, c: '#19191e' },
      { y: 5, x: 0, w: 1, c: '#61381e' },
      { y: 5, x: 1, w: 1, c: '#5f361d' },
      { y: 5, x: 2, w: 1, c: '#53331e' },
      { y: 5, x: 3, w: 1, c: '#4d2e1d' },
      { y: 5, x: 4, w: 1, c: '#502f1a' },
      { y: 5, x: 5, w: 1, c: '#4e3121' },
      { y: 5, x: 6, w: 1, c: '#191b20' },
      { y: 4, x: 0, w: 1, c: '#64381d' },
      { y: 4, x: 1, w: 1, c: '#65391c' },
      { y: 4, x: 2, w: 1, c: '#633a1d' },
      { y: 4, x: 3, w: 1, c: '#50301a' },
      { y: 4, x: 4, w: 1, c: '#4e2e19' },
      { y: 4, x: 5, w: 1, c: '#4f2e1a' },
      { y: 4, x: 6, w: 1, c: '#1b1d22' },
      { y: 3, x: 0, w: 1, c: '#683b1d' },
      { y: 3, x: 1, w: 1, c: '#64381c' },
      { y: 3, x: 2, w: 1, c: '#4b2b18' },
      { y: 3, x: 3, w: 1, c: '#4f2f1a' },
      { y: 3, x: 4, w: 1, c: '#53311a' },
      { y: 3, x: 5, w: 1, c: '#53321b' },
      { y: 3, x: 6, w: 1, c: '#17181d' },
      { y: 2, x: 0, w: 1, c: '#64391d' },
      { y: 2, x: 1, w: 1, c: '#61381c' },
      { y: 2, x: 2, w: 1, c: '#4d2f1a' },
      { y: 2, x: 3, w: 1, c: '#4f2f19' },
      { y: 2, x: 4, w: 1, c: '#502f1a' },
      { y: 2, x: 5, w: 1, c: '#502f19' },
      { y: 2, x: 6, w: 1, c: '#241f1e' },
      { y: 1, x: 0, w: 1, c: '#633a1c' },
      { y: 1, x: 1, w: 1, c: '#56331c' },
      { y: 1, x: 2, w: 1, c: '#1e1e24' },
      { y: 1, x: 3, w: 1, c: '#482a19' },
      { y: 1, x: 4, w: 1, c: '#472b18' },
      { y: 1, x: 5, w: 1, c: '#51301a' },
      { y: 1, x: 6, w: 1, c: '#35261f' },
      { y: 0, x: 0, w: 1, c: '#56321b' },
      { y: 0, x: 1, w: 1, c: '#16191f' },
      { y: 0, x: 2, w: 1, c: '#191a20' },
      { y: 0, x: 3, w: 1, c: '#3a271b' },
      { y: 0, x: 4, w: 1, c: '#4a2d19' },
      { y: 0, x: 5, w: 1, c: '#5d361d' },
      { y: 0, x: 6, w: 1, c: '#31241d' },
    ],
  },
  // === 05_grip_2h ===
  {
    anchorX: 3.5,
    size: [7, 22],
    body: [
      { y: 21, x: 0, w: 1, c: '#1a1b20' },
      { y: 21, x: 1, w: 1, c: '#362011' },
      { y: 21, x: 2, w: 1, c: '#4b2c17' },
      { y: 21, x: 3, w: 1, c: '#663b1f' },
      { y: 21, x: 4, w: 1, c: '#774424' },
      { y: 21, x: 5, w: 1, c: '#8e512b' },
      { y: 21, x: 6, w: 1, c: '#171a1f' },
      { y: 20, x: 0, w: 1, c: '#2f1c0f' },
      { y: 20, x: 1, w: 1, c: '#392311' },
      { y: 20, x: 2, w: 1, c: '#6b3d21' },
      { y: 20, x: 3, w: 1, c: '#693c20' },
      { y: 20, x: 4, w: 1, c: '#764322' },
      { y: 20, x: 5, w: 1, c: '#764322' },
      { y: 20, x: 6, w: 1, c: '#5e361e' },
      { y: 19, x: 0, w: 1, c: '#311d0e' },
      { y: 19, x: 1, w: 1, c: '#3a2211' },
      { y: 19, x: 2, w: 1, c: '#6a3d20' },
      { y: 19, x: 3, w: 1, c: '#61381d' },
      { y: 19, x: 4, w: 1, c: '#5f371e' },
      { y: 19, x: 5, w: 1, c: '#734322' },
      { y: 19, x: 6, w: 1, c: '#61391e' },
      { y: 18, x: 0, w: 1, c: '#1f150a' },
      { y: 18, x: 1, w: 1, c: '#3e2513' },
      { y: 18, x: 2, w: 1, c: '#472915' },
      { y: 18, x: 3, w: 1, c: '#4f2d17' },
      { y: 18, x: 4, w: 1, c: '#502f18' },
      { y: 18, x: 5, w: 1, c: '#472915' },
      { y: 18, x: 6, w: 1, c: '#2c1b0d' },
      { y: 17, x: 0, w: 1, c: '#ca9367' },
      { y: 17, x: 1, w: 1, c: '#daa276' },
      { y: 17, x: 2, w: 1, c: '#eab181' },
      { y: 17, x: 3, w: 1, c: '#efac78' },
      { y: 17, x: 4, w: 1, c: '#f5aa71' },
      { y: 17, x: 5, w: 1, c: '#f3a66d' },
      { y: 17, x: 6, w: 1, c: '#fab47b' },
      { y: 16, x: 0, w: 1, c: '#f7b07e' },
      { y: 16, x: 1, w: 1, c: '#daa071' },
      { y: 16, x: 2, w: 1, c: '#edab78' },
      { y: 16, x: 3, w: 1, c: '#f1ba8f' },
      { y: 16, x: 4, w: 1, c: '#fcfafa' },
      { y: 16, x: 6, w: 1, c: '#f7ab71' },
      { y: 15, x: 0, w: 1, c: '#f5a76c' },
      { y: 15, x: 1, w: 1, c: '#d99f70' },
      { y: 15, x: 2, w: 1, c: '#efb588' },
      { y: 15, x: 3, w: 1, c: '#efbf9d' },
      { y: 15, x: 4, w: 1, c: '#f9f9f9' },
      { y: 15, x: 6, w: 1, c: '#f5a76b' },
      { y: 14, x: 0, w: 1, c: '#6f5143' },
      { y: 14, x: 1, w: 1, c: '#e4a677' },
      { y: 14, x: 2, w: 1, c: '#f3aa72' },
      { y: 14, x: 3, w: 1, c: '#f5ab74' },
      { y: 14, x: 4, w: 1, c: '#f7cba3' },
      { y: 14, x: 5, w: 1, c: '#bb7a50' },
      { y: 14, x: 6, w: 1, c: '#f5b078' },
      { y: 13, x: 0, w: 1, c: '#1d1f26' },
      { y: 13, x: 1, w: 1, c: '#efbe97' },
      { y: 13, x: 2, w: 1, c: '#f8aa6e' },
      { y: 13, x: 3, w: 1, c: '#f7af76' },
      { y: 13, x: 4, w: 1, c: '#f8b986' },
      { y: 13, x: 5, w: 1, c: '#f8ae75' },
      { y: 13, x: 6, w: 1, c: '#f2a56a' },
      { y: 12, x: 0, w: 1, c: '#1b2135' },
      { y: 12, x: 1, w: 1, c: '#222e4c' },
      { y: 12, x: 2, w: 1, c: '#202842' },
      { y: 12, x: 3, w: 1, c: '#21283f' },
      { y: 12, x: 4, w: 1, c: '#1e263c' },
      { y: 12, x: 5, w: 1, c: '#181a21' },
      { y: 12, x: 6, w: 1, c: '#1b1b21' },
      { y: 11, x: 0, w: 1, c: '#263255' },
      { y: 11, x: 1, w: 1, c: '#b58063' },
      { y: 11, x: 2, w: 1, c: '#f3ad7a' },
      { y: 11, x: 3, w: 1, c: '#36324b' },
      { y: 11, x: 4, w: 1, c: '#1f2843' },
      { y: 11, x: 5, w: 1, c: '#f4a76e' },
      { y: 11, x: 6, w: 1, c: '#f0a56c' },
      { y: 10, x: 0, w: 1, c: '#2a3555' },
      { y: 10, x: 1, w: 1, c: '#f2aa71' },
      { y: 10, x: 2, w: 1, c: '#f1a66f' },
      { y: 10, x: 3, w: 1, c: '#f1a46c' },
      { y: 10, x: 4, w: 1, c: '#efa66e' },
      { y: 10, x: 5, w: 1, c: '#f6af76' },
      { y: 10, x: 6, w: 1, c: '#f4ae76' },
      { y: 9, x: 0, w: 1, c: '#1f283b' },
      { y: 9, x: 1, w: 1, c: '#534650' },
      { y: 9, x: 2, w: 1, c: '#f4a770' },
      { y: 9, x: 3, w: 1, c: '#f2a56d' },
      { y: 9, x: 4, w: 1, c: '#f2a56e' },
      { y: 9, x: 5, w: 1, c: '#e9a16c' },
      { y: 9, x: 6, w: 1, c: '#eea36e' },
      { y: 8, x: 0, w: 1, c: '#21293f' },
      { y: 8, x: 1, w: 1, c: '#212940' },
      { y: 8, x: 2, w: 1, c: '#202840' },
      { y: 8, x: 3, w: 1, c: '#20273f' },
      { y: 8, x: 4, w: 1, c: '#232c41' },
      { y: 8, x: 5, w: 1, c: '#191a1e' },
      { y: 8, x: 6, w: 1, c: '#1a1a1c' },
      { y: 7, x: 0, w: 1, c: '#20273d' },
      { y: 7, x: 1, w: 1, c: '#20273e' },
      { y: 7, x: 2, w: 1, c: '#1f273e' },
      { y: 7, x: 3, w: 1, c: '#1f263c' },
      { y: 7, x: 4, w: 1, c: '#1e253a' },
      { y: 7, x: 5, w: 1, c: '#191a1f' },
      { y: 7, x: 6, w: 1, c: '#1a1b20' },
      { y: 6, x: 0, w: 1, c: '#22283e' },
      { y: 6, x: 1, w: 1, c: '#21273c' },
      { y: 6, x: 2, w: 1, c: '#1b2035' },
      { y: 6, x: 3, w: 1, c: '#402b22' },
      { y: 6, x: 4, w: 1, c: '#462c1e' },
      { y: 6, x: 5, w: 1, c: '#181a1d' },
      { y: 6, x: 6, w: 1, c: '#181a1f' },
      { y: 5, x: 0, w: 1, c: '#63381e' },
      { y: 5, x: 1, w: 1, c: '#5f361d' },
      { y: 5, x: 2, w: 1, c: '#4e2f1b' },
      { y: 5, x: 3, w: 1, c: '#472c1c' },
      { y: 5, x: 4, w: 1, c: '#4e2e1a' },
      { y: 5, x: 5, w: 1, c: '#452a1c' },
      { y: 5, x: 6, w: 1, c: '#17181d' },
      { y: 4, x: 0, w: 1, c: '#65391e' },
      { y: 4, x: 1, w: 1, c: '#66391c' },
      { y: 4, x: 2, w: 1, c: '#63391d' },
      { y: 4, x: 3, w: 1, c: '#4d2e19' },
      { y: 4, x: 4, w: 1, c: '#4b2d19' },
      { y: 4, x: 5, w: 1, c: '#492c1a' },
      { y: 4, x: 6, w: 1, c: '#181a1f' },
      { y: 3, x: 0, w: 1, c: '#6b3d1e' },
      { y: 3, x: 1, w: 1, c: '#683b1e' },
      { y: 3, x: 2, w: 1, c: '#65381e' },
      { y: 3, x: 3, w: 1, c: '#4c2e1b' },
      { y: 3, x: 4, w: 1, c: '#4e2f1a' },
      { y: 3, x: 5, w: 1, c: '#4d2d19' },
      { y: 3, x: 6, w: 1, c: '#18181e' },
      { y: 2, x: 0, w: 1, c: '#693c1e' },
      { y: 2, x: 1, w: 1, c: '#66391d' },
      { y: 2, x: 2, w: 1, c: '#332723' },
      { y: 2, x: 3, w: 1, c: '#472a19' },
      { y: 2, x: 4, w: 1, c: '#492c19' },
      { y: 2, x: 5, w: 1, c: '#52301a' },
      { y: 2, x: 6, w: 1, c: '#282020' },
      { y: 1, x: 0, w: 1, c: '#5f361d' },
      { y: 1, x: 1, w: 1, c: '#5d351b' },
      { y: 1, x: 2, w: 1, c: '#191b20' },
      { y: 1, x: 3, w: 1, c: '#502f19' },
      { y: 1, x: 4, w: 1, c: '#4b2d1a' },
      { y: 1, x: 5, w: 1, c: '#4c2e1a' },
      { y: 1, x: 6, w: 1, c: '#4f2d1a' },
      { y: 0, x: 0, w: 1, c: '#60371c' },
      { y: 0, x: 1, w: 1, c: '#51301b' },
      { y: 0, x: 2, w: 1, c: '#1b1c23' },
      { y: 0, x: 3, w: 1, c: '#1d1e24' },
      { y: 0, x: 4, w: 1, c: '#4e2e1a' },
      { y: 0, x: 5, w: 1, c: '#4d2e1a' },
      { y: 0, x: 6, w: 1, c: '#64381d' },
    ],
  },
  // === 06_settle_1h ===
  {
    anchorX: 3.5,
    size: [7, 22],
    body: [
      { y: 21, x: 0, w: 1, c: '#191b20' },
      { y: 21, x: 1, w: 1, c: '#38200f' },
      { y: 21, x: 2, w: 1, c: '#502f18' },
      { y: 21, x: 3, w: 1, c: '#5e351a' },
      { y: 21, x: 4, w: 1, c: '#774323' },
      { y: 21, x: 5, w: 1, c: '#97552c' },
      { y: 21, x: 6, w: 1, c: '#1d1d22' },
      { y: 20, x: 0, w: 1, c: '#2d1c0f' },
      { y: 20, x: 1, w: 1, c: '#392210' },
      { y: 20, x: 2, w: 1, c: '#6d3e21' },
      { y: 20, x: 3, w: 1, c: '#653a1e' },
      { y: 20, x: 4, w: 1, c: '#744222' },
      { y: 20, x: 5, w: 1, c: '#774422' },
      { y: 20, x: 6, w: 1, c: '#5b351c' },
      { y: 19, x: 0, w: 1, c: '#311e0f' },
      { y: 19, x: 1, w: 1, c: '#3b2310' },
      { y: 19, x: 2, w: 1, c: '#62381f' },
      { y: 19, x: 3, w: 1, c: '#63381e' },
      { y: 19, x: 4, w: 1, c: '#63391e' },
      { y: 19, x: 5, w: 1, c: '#774423' },
      { y: 19, x: 6, w: 1, c: '#5d351b' },
      { y: 18, x: 1, w: 1, c: '#3a2211' },
      { y: 18, x: 2, w: 1, c: '#522e18' },
      { y: 18, x: 3, w: 1, c: '#4c2d18' },
      { y: 18, x: 4, w: 1, c: '#533019' },
      { y: 18, x: 5, w: 1, c: '#4c2c17' },
      { y: 18, x: 6, w: 1, c: '#2d1b0d' },
      { y: 17, x: 0, w: 1, c: '#cb956e' },
      { y: 17, x: 1, w: 1, c: '#d49c72' },
      { y: 17, x: 2, w: 1, c: '#eaab7c' },
      { y: 17, x: 3, w: 1, c: '#f4b07c' },
      { y: 17, x: 4, w: 1, c: '#f7ac75' },
      { y: 17, x: 5, w: 1, c: '#f4a971' },
      { y: 17, x: 6, w: 1, c: '#fcb87f' },
      { y: 16, x: 0, w: 1, c: '#f0a06a' },
      { y: 16, x: 1, w: 1, c: '#d89e71' },
      { y: 16, x: 2, w: 1, c: '#efb486' },
      { y: 16, x: 3, w: 1, c: '#f0b88d' },
      { y: 16, x: 4, w: 1, c: '#fcf5f1' },
      { y: 16, x: 6, w: 1, c: '#f9aa70' },
      { y: 15, x: 0, w: 1, c: '#f4ad77' },
      { y: 15, x: 1, w: 1, c: '#d99f6f' },
      { y: 15, x: 2, w: 1, c: '#ecad7a' },
      { y: 15, x: 3, w: 1, c: '#efb68a' },
      { y: 15, x: 4, w: 1, c: '#fefefe' },
      { y: 15, x: 6, w: 1, c: '#f7b27d' },
      { y: 14, x: 0, w: 1, c: '#7e5c47' },
      { y: 14, x: 1, w: 1, c: '#e3a777' },
      { y: 14, x: 2, w: 1, c: '#f6b17c' },
      { y: 14, x: 3, w: 1, c: '#f8b37f' },
      { y: 14, x: 4, w: 1, c: '#f9c9a2' },
      { y: 14, x: 5, w: 1, c: '#a06943' },
      { y: 14, x: 6, w: 1, c: '#f9b177' },
      { y: 13, x: 0, w: 1, c: '#191a1f' },
      { y: 13, x: 1, w: 1, c: '#f0b179' },
      { y: 13, x: 2, w: 1, c: '#faae6c' },
      { y: 13, x: 3, w: 1, c: '#f9b279' },
      { y: 13, x: 4, w: 1, c: '#f8b780' },
      { y: 13, x: 5, w: 1, c: '#f6aa6c' },
      { y: 13, x: 6, w: 1, c: '#f6a970' },
      { y: 12, x: 0, w: 1, c: '#232c4a' },
      { y: 12, x: 1, w: 1, c: '#222e4e' },
      { y: 12, x: 2, w: 1, c: '#232a43' },
      { y: 12, x: 3, w: 1, c: '#222940' },
      { y: 12, x: 4, w: 1, c: '#222a42' },
      { y: 12, x: 5, w: 1, c: '#1a1c23' },
      { y: 12, x: 6, w: 1, c: '#1a1b21' },
      { y: 11, x: 0, w: 1, c: '#242f4f' },
      { y: 11, x: 1, w: 1, c: '#263456' },
      { y: 11, x: 2, w: 1, c: '#273456' },
      { y: 11, x: 3, w: 1, c: '#2a375c' },
      { y: 11, x: 4, w: 1, c: '#253354' },
      { y: 11, x: 5, w: 1, c: '#18233d' },
      { y: 11, x: 6, w: 1, c: '#1d2028' },
      { y: 10, x: 0, w: 1, c: '#263354' },
      { y: 10, x: 1, w: 1, c: '#263356' },
      { y: 10, x: 2, w: 1, c: '#283356' },
      { y: 10, x: 3, w: 1, c: '#eea56b' },
      { y: 10, x: 4, w: 1, c: '#f0a971' },
      { y: 10, x: 5, w: 1, c: '#f2a269' },
      { y: 10, x: 6, w: 1, c: '#f3a369' },
      { y: 9, x: 0, w: 1, c: '#212942' },
      { y: 9, x: 1, w: 1, c: '#212942' },
      { y: 9, x: 2, w: 1, c: '#20273e' },
      { y: 9, x: 3, w: 1, c: '#eca365' },
      { y: 9, x: 4, w: 1, c: '#f2a56b' },
      { y: 9, x: 5, w: 1, c: '#f5a46c' },
      { y: 9, x: 6, w: 1, c: '#f5a067' },
      { y: 8, x: 0, w: 1, c: '#212941' },
      { y: 8, x: 1, w: 1, c: '#212942' },
      { y: 8, x: 2, w: 1, c: '#212941' },
      { y: 8, x: 3, w: 1, c: '#202942' },
      { y: 8, x: 4, w: 1, c: '#212b45' },
      { y: 8, x: 5, w: 1, c: '#bd8054' },
      { y: 7, x: 0, w: 1, c: '#202841' },
      { y: 7, x: 1, w: 1, c: '#1f283f' },
      { y: 7, x: 2, w: 1, c: '#212841' },
      { y: 7, x: 3, w: 1, c: '#212841' },
      { y: 7, x: 4, w: 1, c: '#1d2133' },
      { y: 7, x: 5, w: 1, c: '#c18559' },
      { y: 7, x: 6, w: 1, c: '#1e1e24' },
      { y: 6, x: 0, w: 1, c: '#222a42' },
      { y: 6, x: 1, w: 1, c: '#1e283d' },
      { y: 6, x: 2, w: 1, c: '#1e2238' },
      { y: 6, x: 3, w: 1, c: '#402e2c' },
      { y: 6, x: 4, w: 1, c: '#44291c' },
      { y: 6, x: 5, w: 1, c: '#c3875a' },
      { y: 6, x: 6, w: 1, c: '#c7895b' },
      { y: 5, x: 0, w: 1, c: '#623a20' },
      { y: 5, x: 1, w: 1, c: '#5f3820' },
      { y: 5, x: 2, w: 1, c: '#4d3220' },
      { y: 5, x: 3, w: 1, c: '#472d1e' },
      { y: 5, x: 4, w: 1, c: '#50301c' },
      { y: 5, x: 5, w: 1, c: '#724528' },
      { y: 5, x: 6, w: 1, c: '#be8058' },
      { y: 4, x: 0, w: 1, c: '#663b1f' },
      { y: 4, x: 1, w: 1, c: '#643a1e' },
      { y: 4, x: 2, w: 1, c: '#5f371e' },
      { y: 4, x: 3, w: 1, c: '#50301a' },
      { y: 4, x: 4, w: 1, c: '#4e2f1b' },
      { y: 4, x: 5, w: 1, c: '#452818' },
      { y: 4, x: 6, w: 1, c: '#a67551' },
      { y: 3, x: 0, w: 1, c: '#683c1e' },
      { y: 3, x: 1, w: 1, c: '#663a1e' },
      { y: 3, x: 2, w: 1, c: '#4d2c19' },
      { y: 3, x: 3, w: 1, c: '#50301c' },
      { y: 3, x: 4, w: 1, c: '#50301b' },
      { y: 3, x: 5, w: 1, c: '#54321d' },
      { y: 3, x: 6, w: 1, c: '#191b20' },
      { y: 2, x: 0, w: 1, c: '#683b1e' },
      { y: 2, x: 1, w: 1, c: '#6c3e1e' },
      { y: 2, x: 2, w: 1, c: '#422b20' },
      { y: 2, x: 3, w: 1, c: '#4e2e1b' },
      { y: 2, x: 4, w: 1, c: '#50301b' },
      { y: 2, x: 5, w: 1, c: '#54311b' },
      { y: 2, x: 6, w: 1, c: '#1a1b21' },
      { y: 1, x: 0, w: 1, c: '#653a1e' },
      { y: 1, x: 1, w: 1, c: '#583219' },
      { y: 1, x: 2, w: 1, c: '#171a1f' },
      { y: 1, x: 3, w: 1, c: '#472b18' },
      { y: 1, x: 4, w: 1, c: '#4c2d1a' },
      { y: 1, x: 5, w: 1, c: '#52301b' },
      { y: 1, x: 6, w: 1, c: '#18191e' },
      { y: 0, x: 0, w: 1, c: '#4d2e18' },
      { y: 0, x: 1, w: 1, c: '#312623' },
      { y: 0, x: 2, w: 1, c: '#1a1b22' },
      { y: 0, x: 3, w: 1, c: '#34261d' },
      { y: 0, x: 4, w: 1, c: '#482b19' },
      { y: 0, x: 5, w: 1, c: '#5d341c' },
      { y: 0, x: 6, w: 1, c: '#1c1c21' },
    ],
  },
  // === 07_settle_2h ===
  {
    anchorX: 3.5,
    size: [7, 22],
    body: [
      { y: 21, x: 0, w: 1, c: '#1a1b20' },
      { y: 21, x: 1, w: 1, c: '#362111' },
      { y: 21, x: 2, w: 1, c: '#4c2d16' },
      { y: 21, x: 3, w: 1, c: '#593219' },
      { y: 21, x: 4, w: 1, c: '#724022' },
      { y: 21, x: 5, w: 1, c: '#96572e' },
      { y: 21, x: 6, w: 1, c: '#241e1e' },
      { y: 20, x: 0, w: 1, c: '#2e1b0d' },
      { y: 20, x: 1, w: 1, c: '#3c2311' },
      { y: 20, x: 2, w: 1, c: '#64391d' },
      { y: 20, x: 3, w: 1, c: '#65391c' },
      { y: 20, x: 4, w: 1, c: '#744223' },
      { y: 20, x: 5, w: 1, c: '#784423' },
      { y: 20, x: 6, w: 1, c: '#5c361d' },
      { y: 19, x: 0, w: 1, c: '#2e1a0d' },
      { y: 19, x: 1, w: 1, c: '#3b2311' },
      { y: 19, x: 2, w: 1, c: '#63381d' },
      { y: 19, x: 3, w: 1, c: '#60361d' },
      { y: 19, x: 4, w: 1, c: '#5f371c' },
      { y: 19, x: 5, w: 1, c: '#764323' },
      { y: 19, x: 6, w: 1, c: '#5e381e' },
      { y: 18, x: 0, w: 1, c: '#1f150a' },
      { y: 18, x: 1, w: 1, c: '#3d2412' },
      { y: 18, x: 2, w: 1, c: '#4b2c18' },
      { y: 18, x: 3, w: 1, c: '#4e2d17' },
      { y: 18, x: 4, w: 1, c: '#4d2d16' },
      { y: 18, x: 5, w: 1, c: '#442814' },
      { y: 18, x: 6, w: 1, c: '#281a0e' },
      { y: 17, x: 0, w: 1, c: '#c69068' },
      { y: 17, x: 1, w: 1, c: '#dca376' },
      { y: 17, x: 2, w: 1, c: '#ecad7d' },
      { y: 17, x: 3, w: 1, c: '#f1af79' },
      { y: 17, x: 4, w: 1, c: '#f2a76e' },
      { y: 17, x: 5, w: 1, c: '#f0a56c' },
      { y: 17, x: 6, w: 1, c: '#f8b37e' },
      { y: 16, x: 0, w: 1, c: '#f6ab74' },
      { y: 16, x: 1, w: 1, c: '#da9d6c' },
      { y: 16, x: 2, w: 1, c: '#edaf7f' },
      { y: 16, x: 3, w: 1, c: '#efc09c' },
      { y: 16, x: 4, w: 1, c: '#fdfefe' },
      { y: 16, x: 6, w: 1, c: '#f4ab76' },
      { y: 15, x: 0, w: 1, c: '#f6ab71' },
      { y: 15, x: 1, w: 1, c: '#dfa577' },
      { y: 15, x: 2, w: 1, c: '#f0b88b' },
      { y: 15, x: 3, w: 1, c: '#eeb487' },
      { y: 15, x: 4, w: 1, c: '#f8f5f6' },
      { y: 15, x: 6, w: 1, c: '#f3ac75' },
      { y: 14, x: 0, w: 1, c: '#7e5743' },
      { y: 14, x: 1, w: 1, c: '#e2a473' },
      { y: 14, x: 2, w: 1, c: '#f5ac75' },
      { y: 14, x: 3, w: 1, c: '#f8ac76' },
      { y: 14, x: 4, w: 1, c: '#f7c79e' },
      { y: 14, x: 5, w: 1, c: '#aa6c47' },
      { y: 14, x: 6, w: 1, c: '#f5b47f' },
      { y: 13, x: 0, w: 1, c: '#1f2127' },
      { y: 13, x: 1, w: 1, c: '#f2bf8d' },
      { y: 13, x: 2, w: 1, c: '#f8ab6e' },
      { y: 13, x: 3, w: 1, c: '#f8b178' },
      { y: 13, x: 4, w: 1, c: '#f9b57e' },
      { y: 13, x: 5, w: 1, c: '#f6a86e' },
      { y: 13, x: 6, w: 1, c: '#f6a66c' },
      { y: 12, x: 0, w: 1, c: '#1f273f' },
      { y: 12, x: 1, w: 1, c: '#23304d' },
      { y: 12, x: 2, w: 1, c: '#212a43' },
      { y: 12, x: 3, w: 1, c: '#202940' },
      { y: 12, x: 4, w: 1, c: '#22283b' },
      { y: 12, x: 5, w: 1, c: '#20222a' },
      { y: 12, x: 6, w: 1, c: '#f0a76c' },
      { y: 11, x: 0, w: 1, c: '#273457' },
      { y: 11, x: 1, w: 1, c: '#ba9071' },
      { y: 11, x: 2, w: 1, c: '#f2a96d' },
      { y: 11, x: 3, w: 1, c: '#f3a871' },
      { y: 11, x: 4, w: 1, c: '#f3a26b' },
      { y: 11, x: 5, w: 1, c: '#f4ad77' },
      { y: 11, x: 6, w: 1, c: '#f4b079' },
      { y: 10, x: 0, w: 1, c: '#263356' },
      { y: 10, x: 1, w: 1, c: '#f2ab75' },
      { y: 10, x: 2, w: 1, c: '#f2aa74' },
      { y: 10, x: 3, w: 1, c: '#f4a36b' },
      { y: 10, x: 4, w: 1, c: '#f5a56d' },
      { y: 10, x: 5, w: 1, c: '#f6b079' },
      { y: 10, x: 6, w: 1, c: '#f4ad76' },
      { y: 9, x: 0, w: 1, c: '#1d263e' },
      { y: 9, x: 1, w: 1, c: '#252b47' },
      { y: 9, x: 2, w: 1, c: '#f6ab6a' },
      { y: 9, x: 3, w: 1, c: '#f6a971' },
      { y: 9, x: 4, w: 1, c: '#f6a56c' },
      { y: 9, x: 5, w: 1, c: '#f5a062' },
      { y: 9, x: 6, w: 1, c: '#dc9561' },
      { y: 8, x: 0, w: 1, c: '#202942' },
      { y: 8, x: 1, w: 1, c: '#212941' },
      { y: 8, x: 2, w: 1, c: '#212943' },
      { y: 8, x: 3, w: 1, c: '#202841' },
      { y: 8, x: 4, w: 1, c: '#212942' },
      { y: 8, x: 5, w: 1, c: '#1c1d24' },
      { y: 8, x: 6, w: 1, c: '#1a1a20' },
      { y: 7, x: 0, w: 1, c: '#202840' },
      { y: 7, x: 1, w: 1, c: '#21293f' },
      { y: 7, x: 2, w: 1, c: '#222a45' },
      { y: 7, x: 3, w: 1, c: '#212943' },
      { y: 7, x: 4, w: 1, c: '#212941' },
      { y: 7, x: 5, w: 1, c: '#17181e' },
      { y: 7, x: 6, w: 1, c: '#18191e' },
      { y: 6, x: 0, w: 1, c: '#21283b' },
      { y: 6, x: 1, w: 1, c: '#232a3f' },
      { y: 6, x: 2, w: 1, c: '#202437' },
      { y: 6, x: 3, w: 1, c: '#432c23' },
      { y: 6, x: 4, w: 1, c: '#452b20' },
      { y: 6, x: 5, w: 1, c: '#1a1a1f' },
      { y: 6, x: 6, w: 1, c: '#18191e' },
      { y: 5, x: 0, w: 1, c: '#60371e' },
      { y: 5, x: 1, w: 1, c: '#5b351e' },
      { y: 5, x: 2, w: 1, c: '#4f301d' },
      { y: 5, x: 3, w: 1, c: '#482c1b' },
      { y: 5, x: 4, w: 1, c: '#4b2d19' },
      { y: 5, x: 5, w: 1, c: '#432a1a' },
      { y: 5, x: 6, w: 1, c: '#18191f' },
      { y: 4, x: 0, w: 1, c: '#63381d' },
      { y: 4, x: 1, w: 1, c: '#663a1d' },
      { y: 4, x: 2, w: 1, c: '#65381c' },
      { y: 4, x: 3, w: 1, c: '#4b2c19' },
      { y: 4, x: 4, w: 1, c: '#4b2d19' },
      { y: 4, x: 5, w: 1, c: '#4b2d1a' },
      { y: 4, x: 6, w: 1, c: '#191a20' },
      { y: 3, x: 0, w: 1, c: '#663a1e' },
      { y: 3, x: 1, w: 1, c: '#63381d' },
      { y: 3, x: 2, w: 1, c: '#5c351c' },
      { y: 3, x: 3, w: 1, c: '#4f2f1a' },
      { y: 3, x: 4, w: 1, c: '#4f2f1a' },
      { y: 3, x: 5, w: 1, c: '#4c2d1a' },
      { y: 3, x: 6, w: 1, c: '#191a20' },
      { y: 2, x: 0, w: 1, c: '#673a1d' },
      { y: 2, x: 1, w: 1, c: '#66391d' },
      { y: 2, x: 2, w: 1, c: '#211e1f' },
      { y: 2, x: 3, w: 1, c: '#4c2d19' },
      { y: 2, x: 4, w: 1, c: '#4d2e1a' },
      { y: 2, x: 5, w: 1, c: '#51301b' },
      { y: 2, x: 6, w: 1, c: '#1a1c21' },
      { y: 1, x: 0, w: 1, c: '#5f361c' },
      { y: 1, x: 1, w: 1, c: '#59331b' },
      { y: 1, x: 2, w: 1, c: '#1b1e25' },
      { y: 1, x: 3, w: 1, c: '#462b1a' },
      { y: 1, x: 4, w: 1, c: '#482b1a' },
      { y: 1, x: 5, w: 1, c: '#4e2f1a' },
      { y: 1, x: 6, w: 1, c: '#482d1e' },
      { y: 0, x: 0, w: 1, c: '#5d351b' },
      { y: 0, x: 1, w: 1, c: '#4e2a16' },
      { y: 0, x: 2, w: 1, c: '#1a1b22' },
      { y: 0, x: 3, w: 1, c: '#181a21' },
      { y: 0, x: 4, w: 1, c: '#4b2c19' },
      { y: 0, x: 5, w: 1, c: '#51301a' },
      { y: 0, x: 6, w: 1, c: '#51321e' },
    ],
  },
];

// ─────────────────────────────────────────────────────────
// MELEE_SWING_FRAMES — 8-frame no-weapon overhead swing.
// idle → wind-up → raise → swing-down → follow-through →
// recover → return → idle. Same hybrid composition: idle
// legs + extracted frame upper body + assembled head.
// ─────────────────────────────────────────────────────────
const MELEE_SWING_FRAMES = [
  // === 01_idle ===
  {
    anchorX: 3.5,
    size: [7, 22],
    body: [
      { y: 21, x: 0, w: 1, c: '#1a1a20' },
      { y: 21, x: 1, w: 1, c: '#1a1a21' },
      { y: 21, x: 2, w: 1, c: '#1a1a20' },
      { y: 21, x: 3, w: 1, c: '#1a1a1f' },
      { y: 21, x: 4, w: 1, c: '#1a1b20' },
      { y: 21, x: 5, w: 1, c: '#1a1b20' },
      { y: 21, x: 6, w: 1, c: '#1a1a20' },
      { y: 20, x: 0, w: 1, c: '#191b20' },
      { y: 20, x: 1, w: 1, c: '#1a1b20' },
      { y: 20, x: 2, w: 1, c: '#191a20' },
      { y: 20, x: 3, w: 1, c: '#1a1b20' },
      { y: 20, x: 4, w: 1, c: '#191b20' },
      { y: 20, x: 5, w: 1, c: '#191a20' },
      { y: 20, x: 6, w: 1, c: '#191a1f' },
      { y: 19, x: 0, w: 1, c: '#191a1f' },
      { y: 19, x: 1, w: 1, c: '#191a1f' },
      { y: 19, x: 2, w: 1, c: '#191b20' },
      { y: 19, x: 3, w: 1, c: '#1a1b20' },
      { y: 19, x: 4, w: 1, c: '#1a1b21' },
      { y: 19, x: 5, w: 1, c: '#1a1b20' },
      { y: 19, x: 6, w: 1, c: '#1a1b20' },
      { y: 18, x: 0, w: 1, c: '#191b20' },
      { y: 18, x: 1, w: 1, c: '#1b1c21' },
      { y: 18, x: 2, w: 1, c: '#3c2412' },
      { y: 18, x: 3, w: 1, c: '#52311a' },
      { y: 18, x: 4, w: 1, c: '#754526' },
      { y: 18, x: 5, w: 1, c: '#935530' },
      { y: 18, x: 6, w: 1, c: '#50321c' },
      { y: 17, x: 0, w: 1, c: '#1a1a20' },
      { y: 17, x: 1, w: 1, c: '#2d1b0e' },
      { y: 17, x: 2, w: 1, c: '#392210' },
      { y: 17, x: 3, w: 1, c: '#643a1e' },
      { y: 17, x: 4, w: 1, c: '#764424' },
      { y: 17, x: 5, w: 1, c: '#794524' },
      { y: 17, x: 6, w: 1, c: '#5f391f' },
      { y: 16, x: 0, w: 1, c: '#191a1f' },
      { y: 16, x: 1, w: 1, c: '#2e1c0d' },
      { y: 16, x: 2, w: 1, c: '#36200f' },
      { y: 16, x: 3, w: 1, c: '#60371c' },
      { y: 16, x: 4, w: 1, c: '#663b1e' },
      { y: 16, x: 5, w: 1, c: '#7c4624' },
      { y: 16, x: 6, w: 1, c: '#5f381d' },
      { y: 15, x: 0, w: 1, c: '#191a20' },
      { y: 15, x: 2, w: 1, c: '#422914' },
      { y: 15, x: 3, w: 1, c: '#533219' },
      { y: 15, x: 4, w: 1, c: '#4b2d18' },
      { y: 15, x: 5, w: 1, c: '#422714' },
      { y: 15, x: 6, w: 1, c: '#311e0d' },
      { y: 14, x: 0, w: 1, c: '#1c1d23' },
      { y: 14, x: 1, w: 1, c: '#cf9267' },
      { y: 14, x: 2, w: 1, c: '#da9d6e' },
      { y: 14, x: 3, w: 1, c: '#efb081' },
      { y: 14, x: 4, w: 1, c: '#f7bf97' },
      { y: 14, x: 5, w: 1, c: '#d7925d' },
      { y: 14, x: 6, w: 1, c: '#f6ab72' },
      { y: 13, x: 0, w: 1, c: '#1c1d22' },
      { y: 13, x: 1, w: 1, c: '#f6ad75' },
      { y: 13, x: 2, w: 1, c: '#dba06f' },
      { y: 13, x: 3, w: 1, c: '#ecaa78' },
      { y: 13, x: 4, w: 1, c: '#f8f8f8' },
      { y: 13, x: 6, w: 1, c: '#f3b27d' },
      { y: 12, x: 0, w: 1, c: '#191a1f' },
      { y: 12, x: 1, w: 1, c: '#1b1d21' },
      { y: 12, x: 2, w: 1, c: '#f4b07c' },
      { y: 12, x: 3, w: 1, c: '#f5ac77' },
      { y: 12, x: 4, w: 1, c: '#f6b27d' },
      { y: 12, x: 5, w: 1, c: '#fba667' },
      { y: 12, x: 6, w: 1, c: '#f6b17a' },
      { y: 11, x: 0, w: 1, c: '#191a20' },
      { y: 11, x: 1, w: 1, c: '#1c1c23' },
      { y: 11, x: 2, w: 1, c: '#25314f' },
      { y: 11, x: 3, w: 1, c: '#242b44' },
      { y: 11, x: 4, w: 1, c: '#272a3e' },
      { y: 11, x: 5, w: 1, c: '#1e253c' },
      { y: 11, x: 6, w: 1, c: '#191b20' },
      { y: 10, x: 0, w: 1, c: '#253155' },
      { y: 10, x: 1, w: 1, c: '#253050' },
      { y: 10, x: 2, w: 1, c: '#25304f' },
      { y: 10, x: 3, w: 1, c: '#252e4c' },
      { y: 10, x: 4, w: 1, c: '#242e4c' },
      { y: 10, x: 5, w: 1, c: '#253052' },
      { y: 10, x: 6, w: 1, c: '#1d2538' },
      { y: 9, x: 0, w: 1, c: '#242f50' },
      { y: 9, x: 1, w: 1, c: '#242f50' },
      { y: 9, x: 2, w: 1, c: '#222c48' },
      { y: 9, x: 3, w: 1, c: '#242f4e' },
      { y: 9, x: 4, w: 1, c: '#242f4f' },
      { y: 9, x: 5, w: 1, c: '#242f4f' },
      { y: 9, x: 6, w: 1, c: '#1d2437' },
      { y: 8, x: 0, w: 1, c: '#263051' },
      { y: 8, x: 1, w: 1, c: '#24304e' },
      { y: 8, x: 2, w: 1, c: '#242d47' },
      { y: 8, x: 3, w: 1, c: '#253150' },
      { y: 8, x: 4, w: 1, c: '#242f4d' },
      { y: 8, x: 5, w: 1, c: '#252f4e' },
      { y: 8, x: 6, w: 1, c: '#1d2336' },
      { y: 7, x: 0, w: 1, c: '#f2b280' },
      { y: 7, x: 1, w: 1, c: '#f2af7e' },
      { y: 7, x: 2, w: 1, c: '#4b3d34' },
      { y: 7, x: 3, w: 1, c: '#242e4b' },
      { y: 7, x: 4, w: 1, c: '#252f4d' },
      { y: 7, x: 5, w: 1, c: '#242e4c' },
      { y: 7, x: 6, w: 1, c: '#ae7955' },
      { y: 6, x: 0, w: 1, c: '#f2b382' },
      { y: 6, x: 1, w: 1, c: '#f4a670' },
      { y: 6, x: 2, w: 1, c: '#3a2e27' },
      { y: 6, x: 3, w: 1, c: '#232b48' },
      { y: 6, x: 4, w: 1, c: '#242e4c' },
      { y: 6, x: 5, w: 1, c: '#252e48' },
      { y: 6, x: 6, w: 1, c: '#a97550' },
      { y: 5, x: 0, w: 1, c: '#f0ae7b' },
      { y: 5, x: 1, w: 1, c: '#f5a46c' },
      { y: 5, x: 2, w: 1, c: '#f2a26a' },
      { y: 5, x: 3, w: 1, c: '#26262c' },
      { y: 5, x: 4, w: 1, c: '#28304b' },
      { y: 5, x: 5, w: 1, c: '#252636' },
      { y: 5, x: 6, w: 1, c: '#a6704c' },
      { y: 4, x: 0, w: 1, c: '#e2a77b' },
      { y: 4, x: 1, w: 1, c: '#f6a369' },
      { y: 4, x: 2, w: 1, c: '#ee9c68' },
      { y: 4, x: 3, w: 1, c: '#4c2a15' },
      { y: 4, x: 4, w: 1, c: '#57331b' },
      { y: 4, x: 5, w: 1, c: '#3e2312' },
      { y: 4, x: 6, w: 1, c: '#a67049' },
      { y: 3, x: 0, w: 1, c: '#18191f' },
      { y: 3, x: 1, w: 1, c: '#643a20' },
      { y: 3, x: 2, w: 1, c: '#63381c' },
      { y: 3, x: 3, w: 1, c: '#60361d' },
      { y: 3, x: 4, w: 1, c: '#5b341b' },
      { y: 3, x: 5, w: 1, c: '#5e361c' },
      { y: 3, x: 6, w: 1, c: '#181a1f' },
      { y: 2, x: 0, w: 1, c: '#1a1a21' },
      { y: 2, x: 1, w: 1, c: '#663b1f' },
      { y: 2, x: 2, w: 1, c: '#653a1e' },
      { y: 2, x: 3, w: 1, c: '#4c2d1a' },
      { y: 2, x: 4, w: 1, c: '#53311c' },
      { y: 2, x: 5, w: 1, c: '#5a351c' },
      { y: 2, x: 6, w: 1, c: '#181a1f' },
      { y: 1, x: 0, w: 1, c: '#191b20' },
      { y: 1, x: 1, w: 1, c: '#6b3d20' },
      { y: 1, x: 2, w: 1, c: '#6a3e1f' },
      { y: 1, x: 3, w: 1, c: '#191a1e' },
      { y: 1, x: 4, w: 1, c: '#50301c' },
      { y: 1, x: 5, w: 1, c: '#693c1f' },
      { y: 1, x: 6, w: 1, c: '#181a1e' },
      { y: 0, x: 0, w: 1, c: '#1a1b21' },
      { y: 0, x: 1, w: 1, c: '#402513' },
      { y: 0, x: 2, w: 1, c: '#412714' },
      { y: 0, x: 3, w: 1, c: '#1a1b21' },
      { y: 0, x: 4, w: 1, c: '#23160a' },
      { y: 0, x: 5, w: 1, c: '#341e0f' },
      { y: 0, x: 6, w: 1, c: '#1a1b21' },
    ],
  },
  // === 02_wind_up ===
  {
    anchorX: 3.5,
    size: [7, 22],
    body: [
      { y: 21, x: 0, w: 1, c: '#1a1a1f' },
      { y: 21, x: 1, w: 1, c: '#191b21' },
      { y: 21, x: 2, w: 1, c: '#191b20' },
      { y: 21, x: 3, w: 1, c: '#1a1b20' },
      { y: 21, x: 4, w: 1, c: '#1a1c21' },
      { y: 21, x: 5, w: 1, c: '#1a1b21' },
      { y: 21, x: 6, w: 1, c: '#1a1b21' },
      { y: 20, x: 0, w: 1, c: '#191b1f' },
      { y: 20, x: 1, w: 1, c: '#1a1b21' },
      { y: 20, x: 2, w: 1, c: '#191b20' },
      { y: 20, x: 3, w: 1, c: '#191b20' },
      { y: 20, x: 4, w: 1, c: '#1a1b20' },
      { y: 20, x: 5, w: 1, c: '#191a20' },
      { y: 20, x: 6, w: 1, c: '#191b20' },
      { y: 19, x: 0, w: 1, c: '#1a1b20' },
      { y: 19, x: 1, w: 1, c: '#1a1b20' },
      { y: 19, x: 2, w: 1, c: '#191a21' },
      { y: 19, x: 3, w: 1, c: '#191b20' },
      { y: 19, x: 4, w: 1, c: '#191b1f' },
      { y: 19, x: 5, w: 1, c: '#191a1f' },
      { y: 19, x: 6, w: 1, c: '#191a20' },
      { y: 18, x: 0, w: 1, c: '#191a20' },
      { y: 18, x: 1, w: 1, c: '#1a1b21' },
      { y: 18, x: 2, w: 1, c: '#1a1c21' },
      { y: 18, x: 3, w: 1, c: '#191a1f' },
      { y: 18, x: 4, w: 1, c: '#191a20' },
      { y: 18, x: 5, w: 1, c: '#191a20' },
      { y: 18, x: 6, w: 1, c: '#1a1a1f' },
      { y: 17, x: 0, w: 1, c: '#1b1c21' },
      { y: 17, x: 1, w: 1, c: '#392211' },
      { y: 17, x: 2, w: 1, c: '#482c15' },
      { y: 17, x: 3, w: 1, c: '#6a3d1f' },
      { y: 17, x: 4, w: 1, c: '#734121' },
      { y: 17, x: 5, w: 1, c: '#8f502a' },
      { y: 17, x: 6, w: 1, c: '#3f2416' },
      { y: 16, x: 0, w: 1, c: '#301d0d' },
      { y: 16, x: 1, w: 1, c: '#3a2310' },
      { y: 16, x: 2, w: 1, c: '#5d361d' },
      { y: 16, x: 3, w: 1, c: '#6c3e21' },
      { y: 16, x: 4, w: 1, c: '#784424' },
      { y: 16, x: 5, w: 1, c: '#784423' },
      { y: 16, x: 6, w: 1, c: '#60361c' },
      { y: 15, x: 0, w: 1, c: '#2f1c0d' },
      { y: 15, x: 1, w: 1, c: '#382210' },
      { y: 15, x: 2, w: 1, c: '#62381d' },
      { y: 15, x: 3, w: 1, c: '#62381d' },
      { y: 15, x: 4, w: 1, c: '#62381d' },
      { y: 15, x: 5, w: 1, c: '#764323' },
      { y: 15, x: 6, w: 1, c: '#64381c' },
      { y: 14, x: 0, w: 1, c: '#26170d' },
      { y: 14, x: 1, w: 1, c: '#422815' },
      { y: 14, x: 2, w: 1, c: '#683e1f' },
      { y: 14, x: 3, w: 1, c: '#5e3b23' },
      { y: 14, x: 4, w: 1, c: '#593520' },
      { y: 14, x: 5, w: 1, c: '#56331c' },
      { y: 14, x: 6, w: 1, c: '#3d2211' },
      { y: 13, x: 0, w: 1, c: '#e09e71' },
      { y: 13, x: 1, w: 1, c: '#dba275' },
      { y: 13, x: 2, w: 1, c: '#eba977' },
      { y: 13, x: 3, w: 1, c: '#f2b683' },
      { y: 13, x: 4, w: 1, c: '#fbe0ca' },
      { y: 13, x: 5, w: 1, c: '#8f5e3e' },
      { y: 13, x: 6, w: 1, c: '#f9ae77' },
      { y: 12, x: 0, w: 1, c: '#f6ab72' },
      { y: 12, x: 1, w: 1, c: '#d9a174' },
      { y: 12, x: 2, w: 1, c: '#eeb586' },
      { y: 12, x: 3, w: 1, c: '#f0ba8d' },
      { y: 12, x: 4, w: 1, c: '#fbfafa' },
      { y: 12, x: 6, w: 1, c: '#f7b179' },
      { y: 11, x: 0, w: 1, c: '#18191e' },
      { y: 11, x: 1, w: 1, c: '#f0b17f' },
      { y: 11, x: 2, w: 1, c: '#f6ab73' },
      { y: 11, x: 3, w: 1, c: '#f6ae75' },
      { y: 11, x: 4, w: 1, c: '#f7b17b' },
      { y: 11, x: 5, w: 1, c: '#f5aa6e' },
      { y: 11, x: 6, w: 1, c: '#f8ae72' },
      { y: 10, x: 0, w: 1, c: '#191a22' },
      { y: 10, x: 1, w: 1, c: '#24304d' },
      { y: 10, x: 2, w: 1, c: '#20283b' },
      { y: 10, x: 3, w: 1, c: '#202638' },
      { y: 10, x: 4, w: 1, c: '#26293b' },
      { y: 10, x: 5, w: 1, c: '#191d25' },
      { y: 10, x: 6, w: 1, c: '#1e1f25' },
      { y: 9, x: 0, w: 1, c: '#212c4b' },
      { y: 9, x: 1, w: 1, c: '#212c4c' },
      { y: 9, x: 2, w: 1, c: '#232d4c' },
      { y: 9, x: 3, w: 1, c: '#222d4b' },
      { y: 9, x: 4, w: 1, c: '#222d4c' },
      { y: 9, x: 5, w: 1, c: '#a77758' },
      { y: 9, x: 6, w: 1, c: '#dc9562' },
      { y: 8, x: 0, w: 1, c: '#212c49' },
      { y: 8, x: 1, w: 1, c: '#202a46' },
      { y: 8, x: 2, w: 1, c: '#232d4d' },
      { y: 8, x: 3, w: 1, c: '#212c4a' },
      { y: 8, x: 4, w: 1, c: '#232f51' },
      { y: 8, x: 5, w: 1, c: '#da9462' },
      { y: 8, x: 6, w: 1, c: '#db9460' },
      { y: 7, x: 0, w: 1, c: '#ecaa76' },
      { y: 7, x: 1, w: 1, c: '#eaa571' },
      { y: 7, x: 2, w: 1, c: '#554c52' },
      { y: 7, x: 3, w: 1, c: '#212b47' },
      { y: 7, x: 4, w: 1, c: '#222b48' },
      { y: 7, x: 5, w: 1, c: '#1b1d24' },
      { y: 7, x: 6, w: 1, c: '#17191e' },
      { y: 6, x: 0, w: 1, c: '#eda56e' },
      { y: 6, x: 1, w: 1, c: '#f3a772' },
      { y: 6, x: 2, w: 1, c: '#212c47' },
      { y: 6, x: 3, w: 1, c: '#202a49' },
      { y: 6, x: 4, w: 1, c: '#212a48' },
      { y: 6, x: 5, w: 1, c: '#18181e' },
      { y: 6, x: 6, w: 1, c: '#1a1a1f' },
      { y: 5, x: 0, w: 1, c: '#1c1e2a' },
      { y: 5, x: 1, w: 1, c: '#212b4a' },
      { y: 5, x: 2, w: 1, c: '#202a46' },
      { y: 5, x: 3, w: 1, c: '#202843' },
      { y: 5, x: 4, w: 1, c: '#222635' },
      { y: 5, x: 5, w: 1, c: '#3c281c' },
      { y: 5, x: 6, w: 1, c: '#181a1e' },
      { y: 4, x: 0, w: 1, c: '#23252b' },
      { y: 4, x: 1, w: 1, c: '#33292a' },
      { y: 4, x: 2, w: 1, c: '#1f2a48' },
      { y: 4, x: 3, w: 1, c: '#f3a76d' },
      { y: 4, x: 4, w: 1, c: '#f3a972' },
      { y: 4, x: 5, w: 1, c: '#4f2f18' },
      { y: 4, x: 6, w: 1, c: '#53311b' },
      { y: 3, x: 0, w: 1, c: '#5d361d' },
      { y: 3, x: 1, w: 1, c: '#61371d' },
      { y: 3, x: 2, w: 1, c: '#683d20' },
      { y: 3, x: 3, w: 1, c: '#f4ac73' },
      { y: 3, x: 4, w: 1, c: '#f4a86f' },
      { y: 3, x: 5, w: 1, c: '#4d2d17' },
      { y: 3, x: 6, w: 1, c: '#51311b' },
      { y: 2, x: 0, w: 1, c: '#62381d' },
      { y: 2, x: 1, w: 1, c: '#62391d' },
      { y: 2, x: 2, w: 1, c: '#442b1d' },
      { y: 2, x: 3, w: 1, c: '#1b1b20' },
      { y: 2, x: 4, w: 1, c: '#201d1a' },
      { y: 2, x: 5, w: 1, c: '#4b2d1a' },
      { y: 2, x: 6, w: 1, c: '#4f301a' },
      { y: 1, x: 0, w: 1, c: '#60361d' },
      { y: 1, x: 1, w: 1, c: '#61381e' },
      { y: 1, x: 2, w: 1, c: '#1c1d22' },
      { y: 1, x: 3, w: 1, c: '#1a1b21' },
      { y: 1, x: 4, w: 1, c: '#1a1a20' },
      { y: 1, x: 5, w: 1, c: '#2c221c' },
      { y: 1, x: 6, w: 1, c: '#4a2e1b' },
      { y: 0, x: 0, w: 1, c: '#5a341b' },
      { y: 0, x: 1, w: 1, c: '#1c1b21' },
      { y: 0, x: 2, w: 1, c: '#191a1f' },
      { y: 0, x: 3, w: 1, c: '#191a1f' },
      { y: 0, x: 4, w: 1, c: '#191a1f' },
      { y: 0, x: 5, w: 1, c: '#1c1c1f' },
      { y: 0, x: 6, w: 1, c: '#29190b' },
    ],
  },
  // === 03_raise ===
  {
    anchorX: 3.5,
    size: [7, 22],
    body: [
      { y: 21, x: 0, w: 1, c: '#1a1b21' },
      { y: 21, x: 1, w: 1, c: '#191b21' },
      { y: 21, x: 2, w: 1, c: '#1a1a21' },
      { y: 21, x: 3, w: 1, c: '#1a1a20' },
      { y: 21, x: 4, w: 1, c: '#191a20' },
      { y: 21, x: 5, w: 1, c: '#191b20' },
      { y: 21, x: 6, w: 1, c: '#1a1b21' },
      { y: 20, x: 0, w: 1, c: '#191a20' },
      { y: 20, x: 1, w: 1, c: '#1a1a21' },
      { y: 20, x: 2, w: 1, c: '#191b20' },
      { y: 20, x: 3, w: 1, c: '#1a1b21' },
      { y: 20, x: 4, w: 1, c: '#191a20' },
      { y: 20, x: 5, w: 1, c: '#1a1b21' },
      { y: 20, x: 6, w: 1, c: '#18191f' },
      { y: 19, x: 0, w: 1, c: '#191a21' },
      { y: 19, x: 1, w: 1, c: '#191b21' },
      { y: 19, x: 2, w: 1, c: '#1a1a20' },
      { y: 19, x: 3, w: 1, c: '#191a1e' },
      { y: 19, x: 4, w: 1, c: '#1a1c21' },
      { y: 19, x: 5, w: 1, c: '#191a1f' },
      { y: 19, x: 6, w: 1, c: '#18191e' },
      { y: 18, x: 0, w: 1, c: '#352213' },
      { y: 18, x: 1, w: 1, c: '#362110' },
      { y: 18, x: 2, w: 1, c: '#4e2e16' },
      { y: 18, x: 3, w: 1, c: '#7b4725' },
      { y: 18, x: 4, w: 1, c: '#894f2a' },
      { y: 18, x: 5, w: 1, c: '#724023' },
      { y: 18, x: 6, w: 1, c: '#5f361e' },
      { y: 17, x: 0, w: 1, c: '#2f1d0c' },
      { y: 17, x: 1, w: 1, c: '#35200f' },
      { y: 17, x: 2, w: 1, c: '#663b1e' },
      { y: 17, x: 3, w: 1, c: '#6b3e21' },
      { y: 17, x: 4, w: 1, c: '#673b1f' },
      { y: 17, x: 5, w: 1, c: '#794524' },
      { y: 17, x: 6, w: 1, c: '#61381f' },
      { y: 16, x: 0, w: 1, c: '#2d1b0d' },
      { y: 16, x: 1, w: 1, c: '#3c2310' },
      { y: 16, x: 2, w: 1, c: '#683d20' },
      { y: 16, x: 3, w: 1, c: '#56311c' },
      { y: 16, x: 4, w: 1, c: '#502e17' },
      { y: 16, x: 5, w: 1, c: '#4d2e16' },
      { y: 16, x: 6, w: 1, c: '#2c1b0e' },
      { y: 15, x: 0, w: 1, c: '#27170c' },
      { y: 15, x: 1, w: 1, c: '#b88159' },
      { y: 15, x: 2, w: 1, c: '#f4b481' },
      { y: 15, x: 3, w: 1, c: '#f2ab72' },
      { y: 15, x: 4, w: 1, c: '#f3aa73' },
      { y: 15, x: 5, w: 1, c: '#f7ae77' },
      { y: 15, x: 6, w: 1, c: '#f5a96d' },
      { y: 14, x: 0, w: 1, c: '#eea26e' },
      { y: 14, x: 1, w: 1, c: '#d59769' },
      { y: 14, x: 2, w: 1, c: '#f3b17e' },
      { y: 14, x: 3, w: 1, c: '#f4b380' },
      { y: 14, x: 4, w: 1, c: '#fdfcfc' },
      { y: 14, x: 6, w: 1, c: '#f6ac74' },
      { y: 13, x: 0, w: 1, c: '#f7b37f' },
      { y: 13, x: 1, w: 1, c: '#e5a677' },
      { y: 13, x: 2, w: 1, c: '#ebab79' },
      { y: 13, x: 3, w: 1, c: '#f3ad75' },
      { y: 13, x: 4, w: 1, c: '#faf6f3' },
      { y: 13, x: 6, w: 1, c: '#f6ac70' },
      { y: 12, x: 0, w: 1, c: '#1a1c21' },
      { y: 12, x: 1, w: 1, c: '#f9bc89' },
      { y: 12, x: 2, w: 1, c: '#eea976' },
      { y: 12, x: 3, w: 1, c: '#f8a868' },
      { y: 12, x: 4, w: 1, c: '#fbb57d' },
      { y: 12, x: 5, w: 1, c: '#a2795d' },
      { y: 12, x: 6, w: 1, c: '#151e38' },
      { y: 11, x: 0, w: 1, c: '#191c28' },
      { y: 11, x: 1, w: 1, c: '#202a48' },
      { y: 11, x: 2, w: 1, c: '#212b47' },
      { y: 11, x: 3, w: 1, c: '#222b44' },
      { y: 11, x: 4, w: 1, c: '#222b47' },
      { y: 11, x: 5, w: 1, c: '#22293c' },
      { y: 11, x: 6, w: 1, c: '#1e2437' },
      { y: 10, x: 0, w: 1, c: '#1f2942' },
      { y: 10, x: 1, w: 1, c: '#212a44' },
      { y: 10, x: 2, w: 1, c: '#222b47' },
      { y: 10, x: 3, w: 1, c: '#232b46' },
      { y: 10, x: 4, w: 1, c: '#232c47' },
      { y: 10, x: 5, w: 1, c: '#242e4a' },
      { y: 10, x: 6, w: 1, c: '#1a1e2d' },
      { y: 9, x: 0, w: 1, c: '#1f2840' },
      { y: 9, x: 1, w: 1, c: '#202840' },
      { y: 9, x: 2, w: 1, c: '#222b47' },
      { y: 9, x: 3, w: 1, c: '#232c48' },
      { y: 9, x: 4, w: 1, c: '#242c49' },
      { y: 9, x: 5, w: 1, c: '#242f4e' },
      { y: 9, x: 6, w: 1, c: '#191a1f' },
      { y: 8, x: 0, w: 1, c: '#20283f' },
      { y: 8, x: 1, w: 1, c: '#21283e' },
      { y: 8, x: 2, w: 1, c: '#222b46' },
      { y: 8, x: 3, w: 1, c: '#222b48' },
      { y: 8, x: 4, w: 1, c: '#232c46' },
      { y: 8, x: 5, w: 1, c: '#232c48' },
      { y: 8, x: 6, w: 1, c: '#191a20' },
      { y: 7, x: 0, w: 1, c: '#1f2740' },
      { y: 7, x: 1, w: 1, c: '#202941' },
      { y: 7, x: 2, w: 1, c: '#222b46' },
      { y: 7, x: 3, w: 1, c: '#222b46' },
      { y: 7, x: 4, w: 1, c: '#232b45' },
      { y: 7, x: 5, w: 1, c: '#222b47' },
      { y: 7, x: 6, w: 1, c: '#191a20' },
      { y: 6, x: 0, w: 1, c: '#1f273c' },
      { y: 6, x: 1, w: 1, c: '#21283e' },
      { y: 6, x: 2, w: 1, c: '#20263c' },
      { y: 6, x: 3, w: 1, c: '#232c43' },
      { y: 6, x: 4, w: 1, c: '#232d47' },
      { y: 6, x: 5, w: 1, c: '#222b44' },
      { y: 6, x: 6, w: 1, c: '#191a20' },
      { y: 5, x: 0, w: 1, c: '#472d1d' },
      { y: 5, x: 1, w: 1, c: '#60381d' },
      { y: 5, x: 2, w: 1, c: '#4d2d1a' },
      { y: 5, x: 3, w: 1, c: '#2d2831' },
      { y: 5, x: 4, w: 1, c: '#4e2f1b' },
      { y: 5, x: 5, w: 1, c: '#4f2f1a' },
      { y: 5, x: 6, w: 1, c: '#18191f' },
      { y: 4, x: 0, w: 1, c: '#663a1d' },
      { y: 4, x: 1, w: 1, c: '#683c1e' },
      { y: 4, x: 2, w: 1, c: '#673b1d' },
      { y: 4, x: 3, w: 1, c: '#61371d' },
      { y: 4, x: 4, w: 1, c: '#4e2e19' },
      { y: 4, x: 5, w: 1, c: '#4c2c18' },
      { y: 4, x: 6, w: 1, c: '#21191a' },
      { y: 3, x: 0, w: 1, c: '#693c1e' },
      { y: 3, x: 1, w: 1, c: '#673a1e' },
      { y: 3, x: 2, w: 1, c: '#60381e' },
      { y: 3, x: 3, w: 1, c: '#452a17' },
      { y: 3, x: 4, w: 1, c: '#4c2d19' },
      { y: 3, x: 5, w: 1, c: '#503019' },
      { y: 3, x: 6, w: 1, c: '#4e2f1c' },
      { y: 2, x: 0, w: 1, c: '#653a1f' },
      { y: 2, x: 1, w: 1, c: '#683b1e' },
      { y: 2, x: 2, w: 1, c: '#1e1f24' },
      { y: 2, x: 3, w: 1, c: '#1d1f27' },
      { y: 2, x: 4, w: 1, c: '#4d2f1a' },
      { y: 2, x: 5, w: 1, c: '#4c2d19' },
      { y: 2, x: 6, w: 1, c: '#4a2c19' },
      { y: 1, x: 0, w: 1, c: '#5e381d' },
      { y: 1, x: 1, w: 1, c: '#452f20' },
      { y: 1, x: 2, w: 1, c: '#18191f' },
      { y: 1, x: 3, w: 1, c: '#18191e' },
      { y: 1, x: 4, w: 1, c: '#4e2e19' },
      { y: 1, x: 5, w: 1, c: '#51301a' },
      { y: 1, x: 6, w: 1, c: '#56321b' },
      { y: 0, x: 0, w: 1, c: '#372518' },
      { y: 0, x: 1, w: 1, c: '#1a1b20' },
      { y: 0, x: 2, w: 1, c: '#1a1b21' },
      { y: 0, x: 3, w: 1, c: '#1a1b21' },
      { y: 0, x: 4, w: 1, c: '#27170b' },
      { y: 0, x: 5, w: 1, c: '#28190c' },
      { y: 0, x: 6, w: 1, c: '#3b2210' },
    ],
  },
  // === 04_swing_down ===
  {
    anchorX: 3.5,
    size: [7, 22],
    body: [
      { y: 21, x: 0, w: 1, c: '#1a1a20' },
      { y: 21, x: 1, w: 1, c: '#191a20' },
      { y: 21, x: 2, w: 1, c: '#1a1b21' },
      { y: 21, x: 3, w: 1, c: '#1a1a1f' },
      { y: 21, x: 4, w: 1, c: '#191a20' },
      { y: 21, x: 5, w: 1, c: '#1a1a20' },
      { y: 21, x: 6, w: 1, c: '#1a1b20' },
      { y: 20, x: 0, w: 1, c: '#181a1f' },
      { y: 20, x: 1, w: 1, c: '#191b1f' },
      { y: 20, x: 2, w: 1, c: '#191b1f' },
      { y: 20, x: 3, w: 1, c: '#1a1b20' },
      { y: 20, x: 4, w: 1, c: '#1a1b20' },
      { y: 20, x: 5, w: 1, c: '#191a20' },
      { y: 20, x: 6, w: 1, c: '#1a1a20' },
      { y: 19, x: 0, w: 1, c: '#181b1f' },
      { y: 19, x: 1, w: 1, c: '#191a1f' },
      { y: 19, x: 2, w: 1, c: '#191a1f' },
      { y: 19, x: 3, w: 1, c: '#1a1b20' },
      { y: 19, x: 4, w: 1, c: '#1a1a20' },
      { y: 19, x: 5, w: 1, c: '#1a1a20' },
      { y: 19, x: 6, w: 1, c: '#191a20' },
      { y: 18, x: 0, w: 1, c: '#191a1f' },
      { y: 18, x: 1, w: 1, c: '#18191f' },
      { y: 18, x: 2, w: 1, c: '#18191f' },
      { y: 18, x: 3, w: 1, c: '#1a1a20' },
      { y: 18, x: 4, w: 1, c: '#18191f' },
      { y: 18, x: 5, w: 1, c: '#191a21' },
      { y: 18, x: 6, w: 1, c: '#191a1f' },
      { y: 17, x: 0, w: 1, c: '#181920' },
      { y: 17, x: 1, w: 1, c: '#1a1b1f' },
      { y: 17, x: 2, w: 1, c: '#191b20' },
      { y: 17, x: 3, w: 1, c: '#1b1b1f' },
      { y: 17, x: 4, w: 1, c: '#3a2414' },
      { y: 17, x: 5, w: 1, c: '#3d2612' },
      { y: 17, x: 6, w: 1, c: '#171920' },
      { y: 16, x: 0, w: 1, c: '#191b20' },
      { y: 16, x: 1, w: 1, c: '#1a1b21' },
      { y: 16, x: 2, w: 1, c: '#2f1c0e' },
      { y: 16, x: 3, w: 1, c: '#342111' },
      { y: 16, x: 4, w: 1, c: '#3d2512' },
      { y: 16, x: 5, w: 1, c: '#58351a' },
      { y: 16, x: 6, w: 1, c: '#503018' },
      { y: 15, x: 0, w: 1, c: '#1a1b21' },
      { y: 15, x: 1, w: 1, c: '#261d16' },
      { y: 15, x: 2, w: 1, c: '#2e1d0c' },
      { y: 15, x: 3, w: 1, c: '#382211' },
      { y: 15, x: 4, w: 1, c: '#3b2311' },
      { y: 15, x: 5, w: 1, c: '#64391d' },
      { y: 15, x: 6, w: 1, c: '#653a1e' },
      { y: 14, x: 0, w: 1, c: '#1a1a1e' },
      { y: 14, x: 1, w: 1, c: '#1c160d' },
      { y: 14, x: 2, w: 1, c: '#23170b' },
      { y: 14, x: 3, w: 1, c: '#402713' },
      { y: 14, x: 4, w: 1, c: '#432713' },
      { y: 14, x: 5, w: 1, c: '#522f17' },
      { y: 14, x: 6, w: 1, c: '#4f2d17' },
      { y: 13, x: 0, w: 1, c: '#0f161c' },
      { y: 13, x: 1, w: 1, c: '#cd9166' },
      { y: 13, x: 2, w: 1, c: '#d39769' },
      { y: 13, x: 3, w: 1, c: '#db9c6d' },
      { y: 13, x: 4, w: 1, c: '#f4ae79' },
      { y: 13, x: 5, w: 1, c: '#f6ac72' },
      { y: 13, x: 6, w: 1, c: '#f5ad73' },
      { y: 12, x: 0, w: 1, c: '#f6aa6d' },
      { y: 12, x: 1, w: 1, c: '#f9af76' },
      { y: 12, x: 2, w: 1, c: '#d99f71' },
      { y: 12, x: 3, w: 1, c: '#db9e6e' },
      { y: 12, x: 4, w: 1, c: '#eeac7a' },
      { y: 12, x: 5, w: 1, c: '#f3be8f' },
      { y: 12, x: 6, w: 1, c: '#fbf9f7' },
      { y: 11, x: 0, w: 1, c: '#191a20' },
      { y: 11, x: 1, w: 1, c: '#e5a274' },
      { y: 11, x: 2, w: 1, c: '#f6b37e' },
      { y: 11, x: 3, w: 1, c: '#f0b485' },
      { y: 11, x: 4, w: 1, c: '#f0b88a' },
      { y: 11, x: 5, w: 1, c: '#fefaf8' },
      { y: 11, x: 6, w: 1, c: '#fcf9fa' },
      { y: 10, x: 0, w: 1, c: '#25304f' },
      { y: 10, x: 1, w: 1, c: '#23304c' },
      { y: 10, x: 2, w: 1, c: '#1e2c45' },
      { y: 10, x: 3, w: 1, c: '#766364' },
      { y: 10, x: 4, w: 1, c: '#fbba7f' },
      { y: 10, x: 5, w: 1, c: '#f9b179' },
      { y: 10, x: 6, w: 1, c: '#f7aa73' },
      { y: 9, x: 0, w: 1, c: '#243052' },
      { y: 9, x: 1, w: 1, c: '#243153' },
      { y: 9, x: 2, w: 1, c: '#222c49' },
      { y: 9, x: 3, w: 1, c: '#222c48' },
      { y: 9, x: 4, w: 1, c: '#222b47' },
      { y: 9, x: 5, w: 1, c: '#1f2433' },
      { y: 9, x: 6, w: 1, c: '#1a1c21' },
      { y: 8, x: 0, w: 1, c: '#253154' },
      { y: 8, x: 1, w: 1, c: '#263151' },
      { y: 8, x: 2, w: 1, c: '#222a46' },
      { y: 8, x: 3, w: 1, c: '#212a47' },
      { y: 8, x: 4, w: 1, c: '#232c49' },
      { y: 8, x: 5, w: 1, c: '#20283d' },
      { y: 8, x: 6, w: 1, c: '#191a20' },
      { y: 7, x: 0, w: 1, c: '#f3a773' },
      { y: 7, x: 1, w: 1, c: '#f8b37b' },
      { y: 7, x: 2, w: 1, c: '#232d4c' },
      { y: 7, x: 3, w: 1, c: '#232b47' },
      { y: 7, x: 4, w: 1, c: '#232c4a' },
      { y: 7, x: 5, w: 1, c: '#191b22' },
      { y: 7, x: 6, w: 1, c: '#181a20' },
      { y: 6, x: 0, w: 1, c: '#f0a56e' },
      { y: 6, x: 1, w: 1, c: '#efa56c' },
      { y: 6, x: 2, w: 1, c: '#f0a46d' },
      { y: 6, x: 3, w: 1, c: '#252940' },
      { y: 6, x: 4, w: 1, c: '#d18e64' },
      { y: 6, x: 5, w: 1, c: '#18191f' },
      { y: 6, x: 6, w: 1, c: '#18191f' },
      { y: 5, x: 0, w: 1, c: '#f1ab74' },
      { y: 5, x: 1, w: 1, c: '#f0a56e' },
      { y: 5, x: 2, w: 1, c: '#f0a974' },
      { y: 5, x: 3, w: 1, c: '#c88c64' },
      { y: 5, x: 4, w: 1, c: '#71513b' },
      { y: 5, x: 5, w: 1, c: '#17181d' },
      { y: 5, x: 6, w: 1, c: '#18191f' },
      { y: 4, x: 0, w: 1, c: '#f4b074' },
      { y: 4, x: 1, w: 1, c: '#f2a66b' },
      { y: 4, x: 2, w: 1, c: '#f6ab74' },
      { y: 4, x: 3, w: 1, c: '#f6ac72' },
      { y: 4, x: 4, w: 1, c: '#f8b47a' },
      { y: 4, x: 5, w: 1, c: '#1b1e22' },
      { y: 4, x: 6, w: 1, c: '#1a1b20' },
      { y: 3, x: 0, w: 1, c: '#51301e' },
      { y: 3, x: 1, w: 1, c: '#61331c' },
      { y: 3, x: 2, w: 1, c: '#ea985e' },
      { y: 3, x: 3, w: 1, c: '#754728' },
      { y: 3, x: 4, w: 1, c: '#58341f' },
      { y: 3, x: 5, w: 1, c: '#1c1d21' },
      { y: 3, x: 6, w: 1, c: '#1a1b21' },
      { y: 2, x: 0, w: 1, c: '#191b20' },
      { y: 2, x: 1, w: 1, c: '#3e2819' },
      { y: 2, x: 2, w: 1, c: '#4c2d1a' },
      { y: 2, x: 3, w: 1, c: '#52311b' },
      { y: 2, x: 4, w: 1, c: '#51301c' },
      { y: 2, x: 5, w: 1, c: '#4f2f1a' },
      { y: 2, x: 6, w: 1, c: '#1a1b20' },
      { y: 1, x: 0, w: 1, c: '#1b1d22' },
      { y: 1, x: 1, w: 1, c: '#1c1e23' },
      { y: 1, x: 2, w: 1, c: '#52311b' },
      { y: 1, x: 3, w: 1, c: '#53311b' },
      { y: 1, x: 4, w: 1, c: '#55321b' },
      { y: 1, x: 5, w: 1, c: '#61381e' },
      { y: 1, x: 6, w: 1, c: '#191b21' },
      { y: 0, x: 0, w: 1, c: '#191a20' },
      { y: 0, x: 1, w: 1, c: '#1a1b1f' },
      { y: 0, x: 2, w: 1, c: '#281a0e' },
      { y: 0, x: 3, w: 1, c: '#28190d' },
      { y: 0, x: 4, w: 1, c: '#29190d' },
      { y: 0, x: 5, w: 1, c: '#3d2413' },
      { y: 0, x: 6, w: 1, c: '#1a1c21' },
    ],
  },
  // === 05_follow_through ===
  {
    anchorX: 3.5,
    size: [7, 22],
    body: [
      { y: 21, x: 0, w: 1, c: '#1a1b20' },
      { y: 21, x: 1, w: 1, c: '#191a20' },
      { y: 21, x: 2, w: 1, c: '#191a20' },
      { y: 21, x: 3, w: 1, c: '#1a1b20' },
      { y: 21, x: 4, w: 1, c: '#1a1b20' },
      { y: 21, x: 5, w: 1, c: '#1a1a20' },
      { y: 21, x: 6, w: 1, c: '#1a1b20' },
      { y: 20, x: 0, w: 1, c: '#1a1b20' },
      { y: 20, x: 1, w: 1, c: '#191b20' },
      { y: 20, x: 2, w: 1, c: '#191b20' },
      { y: 20, x: 3, w: 1, c: '#191a20' },
      { y: 20, x: 4, w: 1, c: '#191a1f' },
      { y: 20, x: 5, w: 1, c: '#1a1b1f' },
      { y: 20, x: 6, w: 1, c: '#191a1f' },
      { y: 19, x: 0, w: 1, c: '#1a1b21' },
      { y: 19, x: 1, w: 1, c: '#1a1b20' },
      { y: 19, x: 2, w: 1, c: '#191a21' },
      { y: 19, x: 3, w: 1, c: '#191a1f' },
      { y: 19, x: 4, w: 1, c: '#1a1b21' },
      { y: 19, x: 5, w: 1, c: '#1a1b21' },
      { y: 19, x: 6, w: 1, c: '#1a1b1f' },
      { y: 18, x: 0, w: 1, c: '#37200f' },
      { y: 18, x: 1, w: 1, c: '#3c2311' },
      { y: 18, x: 2, w: 1, c: '#553219' },
      { y: 18, x: 3, w: 1, c: '#734324' },
      { y: 18, x: 4, w: 1, c: '#935631' },
      { y: 18, x: 5, w: 1, c: '#985831' },
      { y: 18, x: 6, w: 1, c: '#1a1b20' },
      { y: 17, x: 0, w: 1, c: '#38210f' },
      { y: 17, x: 1, w: 1, c: '#35200e' },
      { y: 17, x: 2, w: 1, c: '#663b1e' },
      { y: 17, x: 3, w: 1, c: '#7b4624' },
      { y: 17, x: 4, w: 1, c: '#794322' },
      { y: 17, x: 5, w: 1, c: '#784425' },
      { y: 17, x: 6, w: 1, c: '#58341d' },
      { y: 16, x: 0, w: 1, c: '#392210' },
      { y: 16, x: 1, w: 1, c: '#361f10' },
      { y: 16, x: 2, w: 1, c: '#61361c' },
      { y: 16, x: 3, w: 1, c: '#64391d' },
      { y: 16, x: 4, w: 1, c: '#7e4724' },
      { y: 16, x: 5, w: 1, c: '#7f4926' },
      { y: 16, x: 6, w: 1, c: '#623a1e' },
      { y: 15, x: 0, w: 1, c: '#351f0f' },
      { y: 15, x: 1, w: 1, c: '#412611' },
      { y: 15, x: 2, w: 1, c: '#583319' },
      { y: 15, x: 3, w: 1, c: '#512e16' },
      { y: 15, x: 4, w: 1, c: '#472814' },
      { y: 15, x: 5, w: 1, c: '#462915' },
      { y: 15, x: 6, w: 1, c: '#331f0f' },
      { y: 14, x: 0, w: 1, c: '#dda376' },
      { y: 14, x: 1, w: 1, c: '#db9f6e' },
      { y: 14, x: 2, w: 1, c: '#eeaa78' },
      { y: 14, x: 3, w: 1, c: '#f6a46a' },
      { y: 14, x: 4, w: 1, c: '#f8ae76' },
      { y: 14, x: 5, w: 1, c: '#f7b079' },
      { y: 14, x: 6, w: 1, c: '#f6b07c' },
      { y: 13, x: 0, w: 1, c: '#d99a6a' },
      { y: 13, x: 1, w: 1, c: '#daa272' },
      { y: 13, x: 2, w: 1, c: '#edae7f' },
      { y: 13, x: 3, w: 1, c: '#fcfbfa' },
      { y: 13, x: 6, w: 1, c: '#f5b17d' },
      { y: 12, x: 0, w: 1, c: '#f1b688' },
      { y: 12, x: 1, w: 1, c: '#f8b079' },
      { y: 12, x: 2, w: 1, c: '#f5ab74' },
      { y: 12, x: 3, w: 1, c: '#f7b381' },
      { y: 12, x: 4, w: 1, c: '#fbb37b' },
      { y: 12, x: 5, w: 1, c: '#f9b776' },
      { y: 12, x: 6, w: 1, c: '#f9b57f' },
      { y: 11, x: 0, w: 1, c: '#202941' },
      { y: 11, x: 1, w: 1, c: '#1c2434' },
      { y: 11, x: 2, w: 1, c: '#21283c' },
      { y: 11, x: 3, w: 1, c: '#262c3c' },
      { y: 11, x: 4, w: 1, c: '#181a1e' },
      { y: 10, x: 0, w: 1, c: '#232e4c' },
      { y: 10, x: 1, w: 1, c: '#232d4b' },
      { y: 10, x: 2, w: 1, c: '#0c2345' },
      { y: 10, x: 3, w: 1, c: '#eba570' },
      { y: 10, x: 4, w: 1, c: '#f1a872' },
      { y: 10, x: 5, w: 1, c: '#f0a56b' },
      { y: 10, x: 6, w: 1, c: '#f4ab73' },
      { y: 9, x: 0, w: 1, c: '#242e4b' },
      { y: 9, x: 1, w: 1, c: '#242e4b' },
      { y: 9, x: 2, w: 1, c: '#d3936c' },
      { y: 9, x: 3, w: 1, c: '#eea46c' },
      { y: 9, x: 4, w: 1, c: '#f2a369' },
      { y: 9, x: 5, w: 1, c: '#f3a268' },
      { y: 9, x: 6, w: 1, c: '#f7b179' },
      { y: 8, x: 0, w: 1, c: '#20273c' },
      { y: 8, x: 1, w: 1, c: '#21283c' },
      { y: 8, x: 2, w: 1, c: '#1e2539' },
      { y: 8, x: 3, w: 1, c: '#191b25' },
      { y: 8, x: 4, w: 1, c: '#1c1d23' },
      { y: 8, x: 5, w: 1, c: '#1b1c22' },
      { y: 8, x: 6, w: 1, c: '#191a20' },
      { y: 7, x: 0, w: 1, c: '#20273b' },
      { y: 7, x: 1, w: 1, c: '#21273b' },
      { y: 7, x: 2, w: 1, c: '#202943' },
      { y: 7, x: 3, w: 1, c: '#1b1c22' },
      { y: 7, x: 4, w: 1, c: '#1a1a20' },
      { y: 7, x: 5, w: 1, c: '#1a1a1f' },
      { y: 7, x: 6, w: 1, c: '#1a1b1f' },
      { y: 6, x: 0, w: 1, c: '#21283c' },
      { y: 6, x: 1, w: 1, c: '#22273b' },
      { y: 6, x: 2, w: 1, c: '#20273c' },
      { y: 6, x: 3, w: 1, c: '#1a1b21' },
      { y: 6, x: 4, w: 1, c: '#1a1b21' },
      { y: 6, x: 5, w: 1, c: '#191b20' },
      { y: 6, x: 6, w: 1, c: '#191a20' },
      { y: 5, x: 0, w: 1, c: '#232a41' },
      { y: 5, x: 1, w: 1, c: '#423027' },
      { y: 5, x: 2, w: 1, c: '#4f301c' },
      { y: 5, x: 3, w: 1, c: '#1b1b21' },
      { y: 5, x: 4, w: 1, c: '#191a20' },
      { y: 5, x: 5, w: 1, c: '#191b1f' },
      { y: 5, x: 6, w: 1, c: '#191b20' },
      { y: 4, x: 0, w: 1, c: '#5d351b' },
      { y: 4, x: 1, w: 1, c: '#512f1a' },
      { y: 4, x: 2, w: 1, c: '#4e2e1a' },
      { y: 4, x: 3, w: 1, c: '#31241e' },
      { y: 4, x: 4, w: 1, c: '#1a1b21' },
      { y: 4, x: 5, w: 1, c: '#191b20' },
      { y: 4, x: 6, w: 1, c: '#191a20' },
      { y: 3, x: 0, w: 1, c: '#4a2d1a' },
      { y: 3, x: 1, w: 1, c: '#4f2f1b' },
      { y: 3, x: 2, w: 1, c: '#4f2f1a' },
      { y: 3, x: 3, w: 1, c: '#4e2e1a' },
      { y: 3, x: 4, w: 1, c: '#1b1c20' },
      { y: 3, x: 5, w: 1, c: '#191a1f' },
      { y: 3, x: 6, w: 1, c: '#191a20' },
      { y: 2, x: 0, w: 1, c: '#1b1c22' },
      { y: 2, x: 1, w: 1, c: '#4d2e1c' },
      { y: 2, x: 2, w: 1, c: '#4e2e1a' },
      { y: 2, x: 3, w: 1, c: '#50301b' },
      { y: 2, x: 4, w: 1, c: '#40291d' },
      { y: 2, x: 5, w: 1, c: '#1a1b1f' },
      { y: 2, x: 6, w: 1, c: '#191920' },
      { y: 1, x: 0, w: 1, c: '#181a1f' },
      { y: 1, x: 1, w: 1, c: '#4c2f1b' },
      { y: 1, x: 2, w: 1, c: '#4e2f1c' },
      { y: 1, x: 3, w: 1, c: '#59351d' },
      { y: 1, x: 4, w: 1, c: '#452e23' },
      { y: 1, x: 5, w: 1, c: '#191b20' },
      { y: 1, x: 6, w: 1, c: '#191a1f' },
      { y: 0, x: 0, w: 1, c: '#191a20' },
      { y: 0, x: 1, w: 1, c: '#2b1c11' },
      { y: 0, x: 2, w: 1, c: '#29180b' },
      { y: 0, x: 3, w: 1, c: '#2e1c0e' },
      { y: 0, x: 4, w: 1, c: '#321f15' },
      { y: 0, x: 5, w: 1, c: '#191b21' },
      { y: 0, x: 6, w: 1, c: '#191a1f' },
    ],
  },
  // === 06_recover ===
  {
    anchorX: 3.5,
    size: [7, 22],
    body: [
      { y: 21, x: 0, w: 1, c: '#191a20' },
      { y: 21, x: 1, w: 1, c: '#1a1b20' },
      { y: 21, x: 2, w: 1, c: '#1a1b21' },
      { y: 21, x: 3, w: 1, c: '#1a1a21' },
      { y: 21, x: 4, w: 1, c: '#1a1b21' },
      { y: 21, x: 5, w: 1, c: '#191b21' },
      { y: 21, x: 6, w: 1, c: '#1a1a20' },
      { y: 20, x: 0, w: 1, c: '#191a1f' },
      { y: 20, x: 1, w: 1, c: '#191a1f' },
      { y: 20, x: 2, w: 1, c: '#191b20' },
      { y: 20, x: 3, w: 1, c: '#1a1b1f' },
      { y: 20, x: 4, w: 1, c: '#1a1b21' },
      { y: 20, x: 5, w: 1, c: '#191a1f' },
      { y: 20, x: 6, w: 1, c: '#1a1b1f' },
      { y: 19, x: 0, w: 1, c: '#19191f' },
      { y: 19, x: 1, w: 1, c: '#191a20' },
      { y: 19, x: 2, w: 1, c: '#191a20' },
      { y: 19, x: 3, w: 1, c: '#191a1f' },
      { y: 19, x: 4, w: 1, c: '#1a1b20' },
      { y: 19, x: 5, w: 1, c: '#1a1b21' },
      { y: 19, x: 6, w: 1, c: '#1a1b20' },
      { y: 18, x: 0, w: 1, c: '#1a1b21' },
      { y: 18, x: 1, w: 1, c: '#3b2413' },
      { y: 18, x: 2, w: 1, c: '#512f1a' },
      { y: 18, x: 3, w: 1, c: '#56331a' },
      { y: 18, x: 4, w: 1, c: '#7a4726' },
      { y: 18, x: 5, w: 1, c: '#985a33' },
      { y: 18, x: 6, w: 1, c: '#442a19' },
      { y: 17, x: 0, w: 1, c: '#2d1c0e' },
      { y: 17, x: 1, w: 1, c: '#3c2311' },
      { y: 17, x: 2, w: 1, c: '#61371e' },
      { y: 17, x: 3, w: 1, c: '#61381d' },
      { y: 17, x: 4, w: 1, c: '#754325' },
      { y: 17, x: 5, w: 1, c: '#7c4827' },
      { y: 17, x: 6, w: 1, c: '#5a351c' },
      { y: 16, x: 0, w: 1, c: '#291b0d' },
      { y: 16, x: 1, w: 1, c: '#382110' },
      { y: 16, x: 2, w: 1, c: '#62381d' },
      { y: 16, x: 3, w: 1, c: '#64391d' },
      { y: 16, x: 4, w: 1, c: '#64391c' },
      { y: 16, x: 5, w: 1, c: '#7a4523' },
      { y: 16, x: 6, w: 1, c: '#62391e' },
      { y: 15, x: 1, w: 1, c: '#392513' },
      { y: 15, x: 2, w: 1, c: '#523118' },
      { y: 15, x: 3, w: 1, c: '#4e3019' },
      { y: 15, x: 4, w: 1, c: '#472b17' },
      { y: 15, x: 5, w: 1, c: '#452a14' },
      { y: 15, x: 6, w: 1, c: '#2d1d0e' },
      { y: 14, x: 0, w: 1, c: '#ce9062' },
      { y: 14, x: 1, w: 1, c: '#dba273' },
      { y: 14, x: 2, w: 1, c: '#efaf7e' },
      { y: 14, x: 3, w: 1, c: '#f2ae7a' },
      { y: 14, x: 4, w: 1, c: '#f9c192' },
      { y: 14, x: 5, w: 1, c: '#eea067' },
      { y: 14, x: 6, w: 1, c: '#f3a86d' },
      { y: 13, x: 0, w: 1, c: '#f6af7b' },
      { y: 13, x: 1, w: 1, c: '#dc9f6e' },
      { y: 13, x: 2, w: 1, c: '#edae7c' },
      { y: 13, x: 3, w: 1, c: '#ecac7c' },
      { y: 13, x: 4, w: 1, c: '#fefefe' },
      { y: 13, x: 6, w: 1, c: '#f6b27e' },
      { y: 12, x: 0, w: 1, c: '#17191c' },
      { y: 12, x: 1, w: 1, c: '#f2b584' },
      { y: 12, x: 2, w: 1, c: '#f7ac73' },
      { y: 12, x: 3, w: 1, c: '#f7ab72' },
      { y: 12, x: 4, w: 1, c: '#f8ab72' },
      { y: 12, x: 5, w: 1, c: '#fba769' },
      { y: 12, x: 6, w: 1, c: '#f6ad75' },
      { y: 11, x: 0, w: 1, c: '#1e2437' },
      { y: 11, x: 1, w: 1, c: '#273355' },
      { y: 11, x: 2, w: 1, c: '#202940' },
      { y: 11, x: 3, w: 1, c: '#1d263b' },
      { y: 11, x: 4, w: 1, c: '#282d44' },
      { y: 11, x: 5, w: 1, c: '#202539' },
      { y: 10, x: 0, w: 1, c: '#212b47' },
      { y: 10, x: 1, w: 1, c: '#152244' },
      { y: 10, x: 2, w: 1, c: '#232d4a' },
      { y: 10, x: 3, w: 1, c: '#242d4b' },
      { y: 10, x: 4, w: 1, c: '#242d49' },
      { y: 10, x: 5, w: 1, c: '#242d4c' },
      { y: 10, x: 6, w: 1, c: '#1a1c21' },
      { y: 9, x: 0, w: 1, c: '#e79c65' },
      { y: 9, x: 1, w: 1, c: '#f5ab71' },
      { y: 9, x: 2, w: 1, c: '#f3a770' },
      { y: 9, x: 3, w: 1, c: '#222a45' },
      { y: 9, x: 4, w: 1, c: '#232b47' },
      { y: 9, x: 5, w: 1, c: '#242d49' },
      { y: 9, x: 6, w: 1, c: '#1b1f2c' },
      { y: 8, x: 0, w: 1, c: '#e79964' },
      { y: 8, x: 1, w: 1, c: '#f4a770' },
      { y: 8, x: 2, w: 1, c: '#6c5d61' },
      { y: 8, x: 3, w: 1, c: '#232d4c' },
      { y: 8, x: 4, w: 1, c: '#222c47' },
      { y: 8, x: 5, w: 1, c: '#222a47' },
      { y: 8, x: 6, w: 1, c: '#18171e' },
      { y: 7, x: 0, w: 1, c: '#1f263b' },
      { y: 7, x: 1, w: 1, c: '#1f263a' },
      { y: 7, x: 2, w: 1, c: '#212943' },
      { y: 7, x: 3, w: 1, c: '#212943' },
      { y: 7, x: 4, w: 1, c: '#222a46' },
      { y: 7, x: 5, w: 1, c: '#202d4a' },
      { y: 7, x: 6, w: 1, c: '#d3986a' },
      { y: 6, x: 0, w: 1, c: '#1e253a' },
      { y: 6, x: 1, w: 1, c: '#1f263b' },
      { y: 6, x: 2, w: 1, c: '#212944' },
      { y: 6, x: 3, w: 1, c: '#222941' },
      { y: 6, x: 4, w: 1, c: '#232a44' },
      { y: 6, x: 5, w: 1, c: '#182339' },
      { y: 6, x: 6, w: 1, c: '#d08d5d' },
      { y: 5, x: 0, w: 1, c: '#412e20' },
      { y: 5, x: 1, w: 1, c: '#493122' },
      { y: 5, x: 2, w: 1, c: '#39302c' },
      { y: 5, x: 3, w: 1, c: '#222639' },
      { y: 5, x: 4, w: 1, c: '#4c2e1b' },
      { y: 5, x: 5, w: 1, c: '#51301c' },
      { y: 5, x: 6, w: 1, c: '#191a1e' },
      { y: 4, x: 0, w: 1, c: '#673b1e' },
      { y: 4, x: 1, w: 1, c: '#673b1e' },
      { y: 4, x: 2, w: 1, c: '#663a1e' },
      { y: 4, x: 3, w: 1, c: '#56331c' },
      { y: 4, x: 4, w: 1, c: '#4a2d1a' },
      { y: 4, x: 5, w: 1, c: '#4f2f1a' },
      { y: 4, x: 6, w: 1, c: '#1c1c21' },
      { y: 3, x: 0, w: 1, c: '#663a1d' },
      { y: 3, x: 1, w: 1, c: '#65391d' },
      { y: 3, x: 2, w: 1, c: '#673b20' },
      { y: 3, x: 3, w: 1, c: '#51311b' },
      { y: 3, x: 4, w: 1, c: '#4e2f1b' },
      { y: 3, x: 5, w: 1, c: '#4e2f1a' },
      { y: 3, x: 6, w: 1, c: '#4e2f1b' },
      { y: 2, x: 0, w: 1, c: '#653a1d' },
      { y: 2, x: 1, w: 1, c: '#6a3d1e' },
      { y: 2, x: 2, w: 1, c: '#1e1f25' },
      { y: 2, x: 3, w: 1, c: '#1c1f24' },
      { y: 2, x: 4, w: 1, c: '#472b1a' },
      { y: 2, x: 5, w: 1, c: '#4b2d1a' },
      { y: 2, x: 6, w: 1, c: '#4f2e1b' },
      { y: 1, x: 0, w: 1, c: '#59341b' },
      { y: 1, x: 1, w: 1, c: '#462c1a' },
      { y: 1, x: 2, w: 1, c: '#191a20' },
      { y: 1, x: 3, w: 1, c: '#1a1b21' },
      { y: 1, x: 4, w: 1, c: '#36261e' },
      { y: 1, x: 5, w: 1, c: '#4c2f1b' },
      { y: 1, x: 6, w: 1, c: '#53321c' },
      { y: 0, x: 0, w: 1, c: '#4d2c17' },
      { y: 0, x: 1, w: 1, c: '#1a1b21' },
      { y: 0, x: 2, w: 1, c: '#191a1f' },
      { y: 0, x: 3, w: 1, c: '#181a1f' },
      { y: 0, x: 4, w: 1, c: '#191b1f' },
      { y: 0, x: 5, w: 1, c: '#25170b' },
      { y: 0, x: 6, w: 1, c: '#29190c' },
    ],
  },
  // === 07_return ===
  {
    anchorX: 3.5,
    size: [7, 22],
    body: [
      { y: 21, x: 0, w: 1, c: '#191a1f' },
      { y: 21, x: 1, w: 1, c: '#1a1a20' },
      { y: 21, x: 2, w: 1, c: '#1a1a1f' },
      { y: 21, x: 3, w: 1, c: '#1a1a20' },
      { y: 21, x: 4, w: 1, c: '#191a20' },
      { y: 21, x: 5, w: 1, c: '#1a1a20' },
      { y: 21, x: 6, w: 1, c: '#191a21' },
      { y: 20, x: 0, w: 1, c: '#191a20' },
      { y: 20, x: 1, w: 1, c: '#191b20' },
      { y: 20, x: 2, w: 1, c: '#1a1a20' },
      { y: 20, x: 3, w: 1, c: '#191b20' },
      { y: 20, x: 4, w: 1, c: '#1a1b21' },
      { y: 20, x: 5, w: 1, c: '#191a20' },
      { y: 20, x: 6, w: 1, c: '#191b20' },
      { y: 19, x: 0, w: 1, c: '#191a20' },
      { y: 19, x: 1, w: 1, c: '#191b20' },
      { y: 19, x: 2, w: 1, c: '#191a21' },
      { y: 19, x: 3, w: 1, c: '#191b21' },
      { y: 19, x: 4, w: 1, c: '#1a1b20' },
      { y: 19, x: 5, w: 1, c: '#1a1b20' },
      { y: 19, x: 6, w: 1, c: '#181920' },
      { y: 18, x: 0, w: 1, c: '#1a1a20' },
      { y: 18, x: 1, w: 1, c: '#1b1b21' },
      { y: 18, x: 2, w: 1, c: '#352010' },
      { y: 18, x: 3, w: 1, c: '#54321a' },
      { y: 18, x: 4, w: 1, c: '#7a4726' },
      { y: 18, x: 5, w: 1, c: '#8e512d' },
      { y: 18, x: 6, w: 1, c: '#4d2e1a' },
      { y: 17, x: 0, w: 1, c: '#1a1b20' },
      { y: 17, x: 1, w: 1, c: '#2e1c0d' },
      { y: 17, x: 2, w: 1, c: '#382110' },
      { y: 17, x: 3, w: 1, c: '#63391d' },
      { y: 17, x: 4, w: 1, c: '#754223' },
      { y: 17, x: 5, w: 1, c: '#7a4524' },
      { y: 17, x: 6, w: 1, c: '#643a1e' },
      { y: 16, x: 0, w: 1, c: '#1a1b20' },
      { y: 16, x: 1, w: 1, c: '#2d1d0d' },
      { y: 16, x: 2, w: 1, c: '#392211' },
      { y: 16, x: 3, w: 1, c: '#673b1f' },
      { y: 16, x: 4, w: 1, c: '#673c1e' },
      { y: 16, x: 5, w: 1, c: '#7a4524' },
      { y: 16, x: 6, w: 1, c: '#5b351c' },
      { y: 15, x: 0, w: 1, c: '#1b1c21' },
      { y: 15, x: 2, w: 1, c: '#3a2411' },
      { y: 15, x: 3, w: 1, c: '#58371b' },
      { y: 15, x: 4, w: 1, c: '#4c2e19' },
      { y: 15, x: 5, w: 1, c: '#462b18' },
      { y: 15, x: 6, w: 1, c: '#2e1e10' },
      { y: 14, x: 0, w: 1, c: '#1b1c21' },
      { y: 14, x: 1, w: 1, c: '#d4996e' },
      { y: 14, x: 2, w: 1, c: '#d99c6e' },
      { y: 14, x: 3, w: 1, c: '#edaa78' },
      { y: 14, x: 4, w: 1, c: '#f8c096' },
      { y: 14, x: 5, w: 1, c: '#db9965' },
      { y: 14, x: 6, w: 1, c: '#f1a973' },
      { y: 13, x: 0, w: 1, c: '#1b1c22' },
      { y: 13, x: 1, w: 1, c: '#f5aa71' },
      { y: 13, x: 2, w: 1, c: '#d99e6f' },
      { y: 13, x: 3, w: 1, c: '#f0b78b' },
      { y: 13, x: 4, w: 1, c: '#fbfafa' },
      { y: 13, x: 6, w: 1, c: '#f2aa74' },
      { y: 12, x: 0, w: 1, c: '#191a1f' },
      { y: 12, x: 1, w: 1, c: '#191d20' },
      { y: 12, x: 2, w: 1, c: '#f6b37c' },
      { y: 12, x: 3, w: 1, c: '#f8ad75' },
      { y: 12, x: 4, w: 1, c: '#f9ac74' },
      { y: 12, x: 5, w: 1, c: '#fbaa6c' },
      { y: 12, x: 6, w: 1, c: '#f6b17a' },
      { y: 11, x: 0, w: 1, c: '#191a20' },
      { y: 11, x: 1, w: 1, c: '#19191f' },
      { y: 11, x: 2, w: 1, c: '#242f4d' },
      { y: 11, x: 3, w: 1, c: '#212942' },
      { y: 11, x: 4, w: 1, c: '#292c42' },
      { y: 11, x: 5, w: 1, c: '#222b43' },
      { y: 11, x: 6, w: 1, c: '#17181d' },
      { y: 10, x: 0, w: 1, c: '#243050' },
      { y: 10, x: 1, w: 1, c: '#23304f' },
      { y: 10, x: 2, w: 1, c: '#253152' },
      { y: 10, x: 3, w: 1, c: '#252f50' },
      { y: 10, x: 4, w: 1, c: '#242f4f' },
      { y: 10, x: 5, w: 1, c: '#25304e' },
      { y: 10, x: 6, w: 1, c: '#1d2437' },
      { y: 9, x: 0, w: 1, c: '#243051' },
      { y: 9, x: 1, w: 1, c: '#242f50' },
      { y: 9, x: 2, w: 1, c: '#222c47' },
      { y: 9, x: 3, w: 1, c: '#242e4b' },
      { y: 9, x: 4, w: 1, c: '#232e4c' },
      { y: 9, x: 5, w: 1, c: '#263151' },
      { y: 9, x: 6, w: 1, c: '#1e2337' },
      { y: 8, x: 0, w: 1, c: '#252f4d' },
      { y: 8, x: 1, w: 1, c: '#252e4d' },
      { y: 8, x: 2, w: 1, c: '#242e44' },
      { y: 8, x: 3, w: 1, c: '#253151' },
      { y: 8, x: 4, w: 1, c: '#242f4d' },
      { y: 8, x: 5, w: 1, c: '#242d4b' },
      { y: 8, x: 6, w: 1, c: '#1f2436' },
      { y: 7, x: 0, w: 1, c: '#f0ae7b' },
      { y: 7, x: 1, w: 1, c: '#f1af7e' },
      { y: 7, x: 2, w: 1, c: '#503d32' },
      { y: 7, x: 3, w: 1, c: '#252f4e' },
      { y: 7, x: 4, w: 1, c: '#232e4c' },
      { y: 7, x: 5, w: 1, c: '#242e4b' },
      { y: 7, x: 6, w: 1, c: '#af7853' },
      { y: 6, x: 0, w: 1, c: '#f0b07f' },
      { y: 6, x: 1, w: 1, c: '#f3a46b' },
      { y: 6, x: 2, w: 1, c: '#3d2f28' },
      { y: 6, x: 3, w: 1, c: '#232b46' },
      { y: 6, x: 4, w: 1, c: '#242e4c' },
      { y: 6, x: 5, w: 1, c: '#252d42' },
      { y: 6, x: 6, w: 1, c: '#ad7550' },
      { y: 5, x: 0, w: 1, c: '#efaf7c' },
      { y: 5, x: 1, w: 1, c: '#f5a269' },
      { y: 5, x: 2, w: 1, c: '#f5a26b' },
      { y: 5, x: 3, w: 1, c: '#232426' },
      { y: 5, x: 4, w: 1, c: '#29304a' },
      { y: 5, x: 5, w: 1, c: '#262c39' },
      { y: 5, x: 6, w: 1, c: '#a8724d' },
      { y: 4, x: 0, w: 1, c: '#e7a776' },
      { y: 4, x: 1, w: 1, c: '#f9a96d' },
      { y: 4, x: 2, w: 1, c: '#f1a068' },
      { y: 4, x: 3, w: 1, c: '#442715' },
      { y: 4, x: 4, w: 1, c: '#56331d' },
      { y: 4, x: 5, w: 1, c: '#442915' },
      { y: 4, x: 6, w: 1, c: '#a7714d' },
      { y: 3, x: 0, w: 1, c: '#1c1c21' },
      { y: 3, x: 1, w: 1, c: '#62391f' },
      { y: 3, x: 2, w: 1, c: '#64391e' },
      { y: 3, x: 3, w: 1, c: '#62391e' },
      { y: 3, x: 4, w: 1, c: '#5b351c' },
      { y: 3, x: 5, w: 1, c: '#5c371c' },
      { y: 3, x: 6, w: 1, c: '#18191f' },
      { y: 2, x: 0, w: 1, c: '#1a1a1f' },
      { y: 2, x: 1, w: 1, c: '#663c20' },
      { y: 2, x: 2, w: 1, c: '#6b3e20' },
      { y: 2, x: 3, w: 1, c: '#4e2e19' },
      { y: 2, x: 4, w: 1, c: '#4f2e1b' },
      { y: 2, x: 5, w: 1, c: '#56321b' },
      { y: 2, x: 6, w: 1, c: '#191920' },
      { y: 1, x: 0, w: 1, c: '#1a1b20' },
      { y: 1, x: 1, w: 1, c: '#673c20' },
      { y: 1, x: 2, w: 1, c: '#663b20' },
      { y: 1, x: 3, w: 1, c: '#1d1d21' },
      { y: 1, x: 4, w: 1, c: '#53321d' },
      { y: 1, x: 5, w: 1, c: '#653a1f' },
      { y: 1, x: 6, w: 1, c: '#19191f' },
      { y: 0, x: 0, w: 1, c: '#1a1b20' },
      { y: 0, x: 1, w: 1, c: '#412713' },
      { y: 0, x: 2, w: 1, c: '#402511' },
      { y: 0, x: 3, w: 1, c: '#1a1a20' },
      { y: 0, x: 4, w: 1, c: '#23160b' },
      { y: 0, x: 5, w: 1, c: '#351f10' },
      { y: 0, x: 6, w: 1, c: '#1a1b20' },
    ],
  },
  // === 08_idle ===
  {
    anchorX: 3.5,
    size: [7, 22],
    body: [
      { y: 21, x: 0, w: 1, c: '#191a1f' },
      { y: 21, x: 1, w: 1, c: '#191a20' },
      { y: 21, x: 2, w: 1, c: '#191a20' },
      { y: 21, x: 3, w: 1, c: '#191a1f' },
      { y: 21, x: 4, w: 1, c: '#1a1b20' },
      { y: 21, x: 5, w: 1, c: '#191a20' },
      { y: 21, x: 6, w: 1, c: '#191a1f' },
      { y: 20, x: 0, w: 1, c: '#181a1e' },
      { y: 20, x: 1, w: 1, c: '#191b20' },
      { y: 20, x: 2, w: 1, c: '#1a1b20' },
      { y: 20, x: 3, w: 1, c: '#191a20' },
      { y: 20, x: 4, w: 1, c: '#191b20' },
      { y: 20, x: 5, w: 1, c: '#191a20' },
      { y: 20, x: 6, w: 1, c: '#181920' },
      { y: 19, x: 0, w: 1, c: '#18191f' },
      { y: 19, x: 1, w: 1, c: '#191a20' },
      { y: 19, x: 2, w: 1, c: '#1a1b20' },
      { y: 19, x: 3, w: 1, c: '#191a20' },
      { y: 19, x: 4, w: 1, c: '#181a1f' },
      { y: 19, x: 5, w: 1, c: '#191920' },
      { y: 19, x: 6, w: 1, c: '#181a20' },
      { y: 18, x: 0, w: 1, c: '#1a1a20' },
      { y: 18, x: 1, w: 1, c: '#1b1c20' },
      { y: 18, x: 2, w: 1, c: '#362211' },
      { y: 18, x: 3, w: 1, c: '#50301a' },
      { y: 18, x: 4, w: 1, c: '#774526' },
      { y: 18, x: 5, w: 1, c: '#8f542e' },
      { y: 18, x: 6, w: 1, c: '#472b18' },
      { y: 17, x: 0, w: 1, c: '#191b1f' },
      { y: 17, x: 1, w: 1, c: '#2c1c0e' },
      { y: 17, x: 2, w: 1, c: '#392211' },
      { y: 17, x: 3, w: 1, c: '#653a1e' },
      { y: 17, x: 4, w: 1, c: '#774424' },
      { y: 17, x: 5, w: 1, c: '#774524' },
      { y: 17, x: 6, w: 1, c: '#59341c' },
      { y: 16, x: 0, w: 1, c: '#1a1b1f' },
      { y: 16, x: 1, w: 1, c: '#2c1c0e' },
      { y: 16, x: 2, w: 1, c: '#382110' },
      { y: 16, x: 3, w: 1, c: '#61381d' },
      { y: 16, x: 4, w: 1, c: '#61381d' },
      { y: 16, x: 5, w: 1, c: '#714123' },
      { y: 16, x: 6, w: 1, c: '#54321b' },
      { y: 15, x: 0, w: 1, c: '#1a1c21' },
      { y: 15, x: 1, w: 1, c: '#1e160c' },
      { y: 15, x: 2, w: 1, c: '#322010' },
      { y: 15, x: 3, w: 1, c: '#51331b' },
      { y: 15, x: 4, w: 1, c: '#52331a' },
      { y: 15, x: 5, w: 1, c: '#462a16' },
      { y: 15, x: 6, w: 1, c: '#332211' },
      { y: 14, x: 0, w: 1, c: '#1c1f24' },
      { y: 14, x: 1, w: 1, c: '#d29569' },
      { y: 14, x: 2, w: 1, c: '#d89a6b' },
      { y: 14, x: 3, w: 1, c: '#f0b281' },
      { y: 14, x: 4, w: 1, c: '#f9c193' },
      { y: 14, x: 5, w: 1, c: '#dd9f6a' },
      { y: 14, x: 6, w: 1, c: '#f4b07e' },
      { y: 13, x: 1, w: 1, c: '#f4aa73' },
      { y: 13, x: 2, w: 1, c: '#dba174' },
      { y: 13, x: 3, w: 1, c: '#f0b485' },
      { y: 13, x: 4, w: 1, c: '#faf9f9' },
      { y: 13, x: 6, w: 1, c: '#f3a66f' },
      { y: 12, x: 0, w: 1, c: '#18191e' },
      { y: 12, x: 1, w: 1, c: '#1e2124' },
      { y: 12, x: 2, w: 1, c: '#f6b279' },
      { y: 12, x: 3, w: 1, c: '#f7ac74' },
      { y: 12, x: 4, w: 1, c: '#f8ae76' },
      { y: 12, x: 5, w: 1, c: '#faa669' },
      { y: 12, x: 6, w: 1, c: '#f8b47f' },
      { y: 11, x: 0, w: 1, c: '#1b1b21' },
      { y: 11, x: 1, w: 1, c: '#1a1b21' },
      { y: 11, x: 2, w: 1, c: '#222d4a' },
      { y: 11, x: 3, w: 1, c: '#222a42' },
      { y: 11, x: 4, w: 1, c: '#2b3048' },
      { y: 11, x: 5, w: 1, c: '#232d48' },
      { y: 11, x: 6, w: 1, c: '#18191d' },
      { y: 10, x: 0, w: 1, c: '#253151' },
      { y: 10, x: 1, w: 1, c: '#243051' },
      { y: 10, x: 2, w: 1, c: '#243152' },
      { y: 10, x: 3, w: 1, c: '#252f4e' },
      { y: 10, x: 4, w: 1, c: '#242f4f' },
      { y: 10, x: 5, w: 1, c: '#25304f' },
      { y: 10, x: 6, w: 1, c: '#1e2537' },
      { y: 9, x: 0, w: 1, c: '#242f50' },
      { y: 9, x: 1, w: 1, c: '#232f4f' },
      { y: 9, x: 2, w: 1, c: '#222c49' },
      { y: 9, x: 3, w: 1, c: '#242f4e' },
      { y: 9, x: 4, w: 1, c: '#242f4d' },
      { y: 9, x: 5, w: 1, c: '#242f4f' },
      { y: 9, x: 6, w: 1, c: '#1f2539' },
      { y: 8, x: 0, w: 1, c: '#253153' },
      { y: 8, x: 1, w: 1, c: '#252f4f' },
      { y: 8, x: 2, w: 1, c: '#242e42' },
      { y: 8, x: 3, w: 1, c: '#24304e' },
      { y: 8, x: 4, w: 1, c: '#232e4e' },
      { y: 8, x: 5, w: 1, c: '#242f4f' },
      { y: 8, x: 6, w: 1, c: '#1e2436' },
      { y: 7, x: 0, w: 1, c: '#efab78' },
      { y: 7, x: 1, w: 1, c: '#f2af7d' },
      { y: 7, x: 2, w: 1, c: '#523e33' },
      { y: 7, x: 3, w: 1, c: '#242e4c' },
      { y: 7, x: 4, w: 1, c: '#232d4b' },
      { y: 7, x: 5, w: 1, c: '#252e4d' },
      { y: 7, x: 6, w: 1, c: '#af7754' },
      { y: 6, x: 0, w: 1, c: '#f2af7c' },
      { y: 6, x: 1, w: 1, c: '#f4a56d' },
      { y: 6, x: 2, w: 1, c: '#45352c' },
      { y: 6, x: 3, w: 1, c: '#252e4d' },
      { y: 6, x: 4, w: 1, c: '#242e4e' },
      { y: 6, x: 5, w: 1, c: '#232a40' },
      { y: 6, x: 6, w: 1, c: '#a56f4c' },
      { y: 5, x: 0, w: 1, c: '#f1ae7a' },
      { y: 5, x: 1, w: 1, c: '#f8a76e' },
      { y: 5, x: 2, w: 1, c: '#f6a269' },
      { y: 5, x: 3, w: 1, c: '#181d21' },
      { y: 5, x: 4, w: 1, c: '#272f48' },
      { y: 5, x: 5, w: 1, c: '#2a2e3c' },
      { y: 5, x: 6, w: 1, c: '#ad744e' },
      { y: 4, x: 0, w: 1, c: '#edac79' },
      { y: 4, x: 1, w: 1, c: '#efa168' },
      { y: 4, x: 2, w: 1, c: '#f4a56e' },
      { y: 4, x: 3, w: 1, c: '#502e17' },
      { y: 4, x: 4, w: 1, c: '#59341d' },
      { y: 4, x: 5, w: 1, c: '#402513' },
      { y: 4, x: 6, w: 1, c: '#aa724f' },
      { y: 3, x: 0, w: 1, c: '#1c1c21' },
      { y: 3, x: 1, w: 1, c: '#6b3e20' },
      { y: 3, x: 2, w: 1, c: '#643a1f' },
      { y: 3, x: 3, w: 1, c: '#65391e' },
      { y: 3, x: 4, w: 1, c: '#5d371c' },
      { y: 3, x: 5, w: 1, c: '#5c371d' },
      { y: 3, x: 6, w: 1, c: '#191a1f' },
      { y: 2, x: 0, w: 1, c: '#1a1a1f' },
      { y: 2, x: 1, w: 1, c: '#673d20' },
      { y: 2, x: 2, w: 1, c: '#6c3f21' },
      { y: 2, x: 3, w: 1, c: '#50301c' },
      { y: 2, x: 4, w: 1, c: '#53321d' },
      { y: 2, x: 5, w: 1, c: '#5e371d' },
      { y: 2, x: 6, w: 1, c: '#191a20' },
      { y: 1, x: 0, w: 1, c: '#1b1c20' },
      { y: 1, x: 1, w: 1, c: '#6a3e21' },
      { y: 1, x: 2, w: 1, c: '#653b1f' },
      { y: 1, x: 3, w: 1, c: '#1f2127' },
      { y: 1, x: 4, w: 1, c: '#59361f' },
      { y: 1, x: 5, w: 1, c: '#683c21' },
      { y: 1, x: 6, w: 1, c: '#19191f' },
      { y: 0, x: 0, w: 1, c: '#1b1c20' },
      { y: 0, x: 1, w: 1, c: '#3f2614' },
      { y: 0, x: 2, w: 1, c: '#412612' },
      { y: 0, x: 3, w: 1, c: '#1b1c21' },
      { y: 0, x: 4, w: 1, c: '#27180b' },
      { y: 0, x: 5, w: 1, c: '#3c2311' },
      { y: 0, x: 6, w: 1, c: '#191b20' },
    ],
  },
];

// ─────────────────────────────────────────────────────────
// Procedural walk via per-frame reference parts.
//
// The 8 reference walk frames are decomposed into legs/torso/
// head parts (WALK_FRAME_PARTS) — each part is the ARTIST'S
// pixels for that frame's pose. No rotation, no segment
// stretching: full sprite fidelity, because every pixel drawn
// is reference art.
//
// What stays procedural: the cycle is phase-driven (speed
// scales via walkSpeed), the engine SELECTS the frame, and the
// body gets a computed vertical bob layered on top. Frame
// selection + procedural offset = procedural assembly of
// hand-authored parts.
// ─────────────────────────────────────────────────────────
function drawWalkFramePart(part, anchorX, p, offY) {
  const z = p.zoom;
  ctx.save();
  ctx.translate(Math.floor(ORIGIN_X), Math.floor(ORIGIN_Y));
  ctx.scale(facing, 1);
  for (const run of part) {
    const out = recolor(run);
    if (out === null) continue;
    const lx = run.x - anchorX;
    const ly = run.y + offY;
    const sx = Math.floor(lx * z);
    const sy = Math.floor(-(ly + 1) * z);
    ctx.fillStyle = out;
    ctx.fillRect(sx, sy, Math.ceil(run.w * z), Math.ceil(z));
  }
  ctx.restore();
}

// ─────────────────────────────────────────────────────────
// JOINTS — formal registry for animation tooling.
//
// Every joint that resolveJoints() returns is declared here with
// its name, parent (kinematic chain), and REST position. This is
// the SSOT for any tool that wants to:
//   - draw a debug overlay (drawJointLabels uses this)
//   - export skeleton metadata
//   - apply animation pose deltas
//   - validate that resolveJoints() returns every declared joint
//
// restPos is in world-units (matches REST.* constants). null
// restPos means the joint is computed from IK (elbow/knee/hand/
// foot follow their target). ikTarget links handles to their
// driving target joint for IK animation.
// ─────────────────────────────────────────────────────────
const JOINTS = [
  // Trunk
  { name: 'hipMid', parent: null, restPos: [0, 5] },
  { name: 'shoulderMid', parent: 'hipMid', restPos: [0, 13] },
  { name: 'neck', parent: 'shoulderMid', restPos: [0, 13.5] },
  { name: 'headPivot', parent: 'neck', restPos: [0, 14] },
  // Shoulders / hips (cross-anchors)
  { name: 'fShoulder', parent: 'shoulderMid', restPos: [1.5, 13] },
  { name: 'bShoulder', parent: 'shoulderMid', restPos: [-1.5, 13] },
  { name: 'fHip', parent: 'hipMid', restPos: [1, 5] },
  { name: 'bHip', parent: 'hipMid', restPos: [-1, 5] },
  // IK-driven joints
  { name: 'fElbow', parent: 'fShoulder', restPos: null },
  { name: 'bElbow', parent: 'bShoulder', restPos: null },
  { name: 'fHand', parent: 'fElbow', restPos: null },
  { name: 'bHand', parent: 'bElbow', restPos: null },
  { name: 'fKnee', parent: 'fHip', restPos: null },
  { name: 'bKnee', parent: 'bHip', restPos: null },
  { name: 'fFoot', parent: 'fKnee', restPos: [1.5, 0] },
  { name: 'bFoot', parent: 'bKnee', restPos: [-1.5, 0] },
  // IK targets (driven by pose sliders)
  { name: 'fTarget', parent: null, restPos: null, ikTarget: 'fHand' },
  { name: 'bTarget', parent: null, restPos: null, ikTarget: 'bHand' },
];

// Indexed lookup: JOINT_BY_NAME[name] → registry entry
const JOINT_BY_NAME = JOINTS.reduce((acc, j) => {
  acc[j.name] = j;
  return acc;
}, {});

// Debug-mode label rendering. Front joints label to the RIGHT of
// the dot, back joints label to the LEFT (right-aligned). Trunk
// joints (no f/b prefix) go right. IK targets go below. This
// keeps the front/back pairs from stacking on top of each other
// in static pose where they share screen-X.
function drawJointLabels(j, p) {
  ctx.save();
  ctx.font = '8px ui-monospace, Menlo, monospace';
  ctx.textBaseline = 'middle';
  for (const jr of JOINTS) {
    const pos = j[jr.name];
    if (!pos) continue;
    // Skip IK targets that sit exactly on their driving hand
    if (jr.ikTarget) {
      const hand = j[jr.ikTarget];
      if (hand && Math.abs(hand.x - pos.x) < 0.05 && Math.abs(hand.y - pos.y) < 0.05) continue;
    }
    const sx = ORIGIN_X + pos.x * p.zoom * facing;
    const sy = ORIGIN_Y - pos.y * p.zoom;

    // Label offset by joint kind:
    //   trunk (no prefix) → left-aligned (clears f/b dots which sit
    //                       on either side of trunk midline)
    //   front (f*)        → right + 2 down
    //   back  (b*)        → left, right-aligned, 2 up
    //   IK targets        → same side as front/back, but 10 below
    let labelDx = 6,
      labelDy = 0,
      align = 'left';
    const isBack = jr.name.charAt(0) === 'b' && jr.name.length > 1;
    const isFront = jr.name.charAt(0) === 'f' && jr.name.length > 1;
    const isTrunk = !isBack && !isFront && !jr.ikTarget;
    if (isBack) {
      labelDx = -6;
      labelDy = -2;
      align = 'right';
    } else if (isFront) {
      labelDy = 2;
    } else if (isTrunk) {
      // Spread the 4 trunk joints out vertically so they don't pile up
      // (hipMid is well-separated; shoulderMid / neck / headPivot are
      // within 1 unit of each other so they need distinct dy offsets).
      if (jr.name === 'hipMid') {
        labelDx = -6;
        labelDy = 0;
        align = 'right';
      }
      if (jr.name === 'shoulderMid') {
        labelDx = -6;
        labelDy = 4;
        align = 'right';
      }
      if (jr.name === 'neck') {
        labelDx = -6;
        labelDy = -4;
        align = 'right';
      }
      if (jr.name === 'headPivot') {
        labelDx = 6;
        labelDy = -2;
        align = 'left';
      }
    }
    if (jr.ikTarget) labelDy = isBack ? -10 : 10;

    // Tier color
    let color = '#cccccc';
    if (['hipMid', 'shoulderMid', 'neck', 'headPivot'].includes(jr.name)) color = '#88bbff';
    else if (jr.name.includes('Shoulder') || jr.name.includes('Elbow') || jr.name.includes('Hand'))
      color = '#ff99bb';
    else if (jr.name.includes('Hip') || jr.name.includes('Knee') || jr.name.includes('Foot'))
      color = '#88ddaa';
    else if (jr.ikTarget) color = '#ff6666';

    const text = jr.name;
    const w = ctx.measureText(text).width;
    const padX = 3;
    const bgX = align === 'right' ? sx + labelDx - w - padX : sx + labelDx - padX;
    ctx.fillStyle = 'rgba(8, 10, 14, 0.88)';
    ctx.fillRect(bgX, sy + labelDy - 5, w + padX * 2, 10);

    ctx.textAlign = align;
    ctx.fillStyle = color;
    ctx.fillText(text, sx + labelDx, sy + labelDy);
  }
  ctx.restore();
}

function resolveJoints(p) {
  // ─── 1. Walk values ──────────────────────────────────────
  // Defaults pass through slider feet for static mode.
  let fFootX = p.fFootX;
  let fFootY = p.fFootY;
  let bFootX = p.bFootX;
  let bFootY = p.bFootY;
  let fLift = 0;
  let bLift = 0;
  let hipBob = 0;
  let walkLeanRad = 0; // unused — kept for trivial backward compatibility

  if (mode === 'walk') {
    // Ported from Project Fist's walkGeo.js walk branch.
    // phase = af * walkSpeed * 2.2 (FL baseline cadence).
    //
    // 1. interpWalkKeyframes → per-foot stride + lift channels.
    // 2. Foot Y rises with lift (world Y up; ground = 0).
    // 3. hipBob — body rises at cross-over, drops at extreme
    //    stride. ROUNDED to integer so body + legs both move by
    //    whole-pixel steps and stay aligned (matches FL's
    //    Math.round(getBodyOffset(...)) discipline — sub-pixel
    //    bob otherwise creates a 1-pixel gap between body and
    //    legs because drawRiggedPart's floor(-(y+1)*z) crosses
    //    pixel thresholds at different fractional Y than the
    //    procedural leg's per-row iteration).
    // 4. Knees solved via solveElbow IK + knee-forward push at
    //    the bottom of resolveJoints.
    const phase = af * p.walkSpeed * 2.2;
    const stride = p.walkStride != null ? p.walkStride : 1.56;
    const liftPeak = p.walkLiftPeak != null ? p.walkLiftPeak : 1.8;
    const r = interpWalkKeyframes(phase, stride, liftPeak, facing);
    fFootX = p.fFootX + r.lStep;
    bFootX = p.bFootX + r.rStep;
    // Lifts rounded to integer for clean pixel boot positions.
    fLift = Math.round(r.lLift);
    bLift = Math.round(r.rLift);
    fFootY = fLift;
    bFootY = bLift;
    // Vertical hip bob — rounded to integer (Math.round
    // discipline, see FL's getBodyOffset). Default
    // walkHipSway = 1.0 gives binary 0/1 bob.
    const hipSway = p.walkHipSway != null ? p.walkHipSway : 1.0;
    hipBob = Math.round((1 - Math.abs(Math.cos(phase))) * hipSway);
  } else if (mode === 'idle') {
    // ─── Idle breath (piece 4) ─────────────────────────────
    // Slow phase, single channel. Body rises and falls on the
    // breath cycle (inhale up / exhale down). Shoulders add a
    // bit of extra lift on inhale — chest expansion proxy. Hands
    // ride the shoulder via IK, so they breathe automatically
    // without their own driver. Feet stay planted (slider Y).
    //
    // Half-rectified sine: rest baseline + |sin| envelope. The
    // body never dips BELOW rest — breathing is a rise from
    // rest and return, not an oscillation around it. Reads more
    // naturally than a centered sin.
    // ──────────────────────────────────────────────────────────
    const phase = af * p.idleSpeed;
    hipBob = Math.abs(Math.sin(phase)) * p.idleBobAmp;
    // Shoulder lift is applied as an additional Y offset on the
    // shoulder joints AFTER hip bob. Computed here, applied at
    // shoulder-split below via a captured local.
  }

  // ─── 2. Spine column with body lean ──────────────────────
  // Slider lean plus stride-modulated forward lean from walk
  // kinematics. walkLeanRad is 0 outside of walk mode.
  const lean = p.bodyAngle + walkLeanRad;
  const sinL = Math.sin(lean);
  const cosL = Math.cos(lean);

  // Body Y offset = hip bob applied uniformly to every joint
  // anchored to the hip (everything except feet).
  const bobY = hipBob;

  const hipMid = {
    x: sinL * REST.hipMidY,
    y: cosL * REST.hipMidY + bobY,
  };
  const shoulderMid = {
    x: sinL * REST.shoulderMidY,
    y: cosL * REST.shoulderMidY + bobY,
  };
  const neck = {
    x: sinL * REST.neckY,
    y: cosL * REST.neckY + bobY,
  };
  const headPivot = {
    x: sinL * REST.headPivotY,
    y: cosL * REST.headPivotY + bobY,
  };

  // ─── 3. Shoulder + hip split (bob already in parents) ─────
  // Idle adds an extra shoulder lift on inhale (on top of bob).
  // Walk leaves it at 0.
  let shoulderLift = 0;
  let fShoulderTwist = 0;
  let bShoulderTwist = 0;
  if (mode === 'idle') {
    const phase = af * p.idleSpeed;
    shoulderLift = Math.abs(Math.sin(phase)) * p.idleShoulderAmp;
  }
  // walk mode: NO shoulder twist. The arm parts (fArm/bArm) are
  // single-piece sprites anchored at the shoulder X; twisting
  // the shoulder X without also moving the torso silhouette
  // creates a visible gap between the body and the arm. Body
  // and arm stay rigidly attached at shoulderMid.x + REST
  // offsets, and the entire upper body (incl. arms) rides
  // hipBob — that's the walk-cadence motion that reads on a
  // sprite arm, without needing per-joint arm IK rendering.
  const fShoulder = {
    x: shoulderMid.x + REST.frontShoulderX + fShoulderTwist,
    y: shoulderMid.y + REST.frontShoulderY + shoulderLift,
  };
  const bShoulder = {
    x: shoulderMid.x + REST.backShoulderX + bShoulderTwist,
    y: shoulderMid.y + REST.backShoulderY + shoulderLift,
  };
  const fHip = { x: hipMid.x + REST.frontHipX, y: hipMid.y };
  const bHip = { x: hipMid.x + REST.backHipX, y: hipMid.y };

  // ─── 4. Arms — solveArm (targets can roam past reach) ────
  // World Y is up, so dir = -1 puts the elbow below the
  // shoulder-hand line — natural rest pose.
  //
  // Walk arm swing (piece 3): in walk mode the hand X target gets
  // a phase-driven offset around the slider-defined baseline.
  // Anti-phase to same-side leg — front arm peaks BACK when front
  // leg peaks FORWARD. Diagonal coupling: front arm in-phase with
  // back leg, back arm in-phase with front leg. Reads as a natural
  // contralateral swing.
  //
  //   front leg X drives off  sin(phase)            (peaks fwd at π/2)
  //   front arm X drives off  sin(phase + π) ≡ -sin → peaks BACK at π/2
  //   back leg X drives off  -sin(phase)            (peaks back at π/2)
  //   back arm X drives off   sin(phase)            (peaks FWD at π/2)
  //
  // Y is unmodulated for now — the shoulder bob from hip bob
  // propagates upward naturally, giving subtle vertical motion to
  // the hand via the IK without explicit Y swing.
  let fHandX = p.fHandX;
  let bHandX = p.bHandX;
  let fHandY = p.fHandY;
  let bHandY = p.bHandY;
  // walk mode: NO hand-X swing. The arms render as single-piece
  // sprites (IDLE_PARTS.fArm/bArm) anchored at the shoulder —
  // they don't pose to per-joint elbow/hand positions, so an
  // IK-driven hand swing would compute hand coords that the
  // renderer never reads. The arms' walking motion comes from
  // the hipBob propagating up the spine into shoulderMid.y,
  // which the arm sprite anchor inherits and rides cleanly.
  const fArm = solveArm(fShoulder.x, fShoulder.y, fHandX, fHandY, -1, REST.upperArm, REST.forearm);
  const bArm = solveArm(bShoulder.x, bShoulder.y, bHandX, bHandY, -1, REST.upperArm, REST.forearm);

  // ─── 5. Legs — knees at hip↔foot midpoint ────────────────
  // IK perpendicular bend (solveElbow) was puttng the knee
  // visibly OFF the hip-foot chord — at stride peaks the
  // bend pushed the knee 'forward' enough that it read as
  // poking out of the leg silhouette. Mac flagged it.
  //
  // For Pace's small character + pant-covered legs, a flat
  // midpoint reads cleaner: knee.x = midpoint(hip.x, foot.x),
  // knee.y = midpoint(hip.y, foot.y). The per-row pant
  // interp then draws an almost-straight leg with a subtle
  // X kink at the pivot — bend without poke. KNEE_FWD_PUSH
  // (slider walkKneePush) still adds a lift-driven X nudge
  // on top so the swing leg can lean forward if the slider
  // is dialed up; default = 0 so the bend stays tame.
  const KNEE_FWD_PUSH = p.walkKneePush != null ? p.walkKneePush : 0;
  const fKnee = {
    x: (fHip.x + fFootX) * 0.5 + fLift * KNEE_FWD_PUSH * facing,
    y: (fHip.y + fFootY) * 0.5,
  };
  const bKnee = {
    x: (bHip.x + bFootX) * 0.5 + bLift * KNEE_FWD_PUSH * facing,
    y: (bHip.y + bFootY) * 0.5,
  };

  return {
    headPivot,
    neck,
    shoulderMid,
    fShoulder,
    bShoulder,
    fElbow: fArm.elbow,
    bElbow: bArm.elbow,
    fHand: fArm.hand,
    bHand: bArm.hand,
    hipMid,
    fHip,
    bHip,
    fKnee,
    bKnee,
    fFoot: { x: fFootX, y: fFootY },
    bFoot: { x: bFootX, y: bFootY },
    fTarget: { x: p.fHandX, y: p.fHandY },
    bTarget: { x: p.bHandX, y: p.bHandY },
  };
}

// ─────────────────────────────────────────────────────────
// Rendering — pure 2D side-view. Facing applied as X-scale.
// ─────────────────────────────────────────────────────────
// REMOVED (now module-internal): const canvas = document.getElementById('stage');
// REMOVED (now module-internal): const ctx = canvas.getContext('2d');
// REMOVED (now module-internal): ctx.imageSmoothingEnabled = false;

// REMOVED (now module-internal): const ORIGIN_X = canvas.width / 2;
// REMOVED (now module-internal): const ORIGIN_Y = canvas.height - 40;

// World coord → screen pixel. +Y world is up, so screen Y inverts.
// Facing flip is applied here so all draw helpers stay in
// unflipped world coords throughout.
function worldToScreen(wx, wy, p) {
  return {
    x: ORIGIN_X + wx * p.zoom * facing,
    y: ORIGIN_Y - wy * p.zoom,
  };
}

function dot(wx, wy, p, color, r = 3) {
  const s = worldToScreen(wx, wy, p);
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(s.x, s.y, r, 0, Math.PI * 2);
  ctx.fill();
}

function bone(ax, ay, bx, by, p, color = '#888', w = 2) {
  const a = worldToScreen(ax, ay, p);
  const b = worldToScreen(bx, by, p);
  ctx.strokeStyle = color;
  ctx.lineWidth = w;
  ctx.beginPath();
  ctx.moveTo(a.x, a.y);
  ctx.lineTo(b.x, b.y);
  ctx.stroke();
}

function drawGround() {
  ctx.strokeStyle = '#2a2a32';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(0, ORIGIN_Y);
  ctx.lineTo(canvas.width, ORIGIN_Y);
  ctx.stroke();

  ctx.strokeStyle = '#1c1c24';
  ctx.beginPath();
  ctx.moveTo(ORIGIN_X, 0);
  ctx.lineTo(ORIGIN_X, canvas.height);
  ctx.stroke();

  ctx.fillStyle = '#3a3a44';
  ctx.font = '10px ui-monospace';
  const fLabel = facing === 1 ? 'facing right →' : '← facing left';
  ctx.fillText(fLabel, 10, canvas.height - 8);
}

// ─────────────────────────────────────────────────────────
// Piece 5 — head pixel-art renderer (reference-matched)
//
// 2026-05-16: Mac locked in 1-to-1 reference match. NO-EYES rule
// from earlier in this session is REVERSED. Reference shows
// visible eye (white sclera + dark pupil) on the front side of
// the face.
//
// Palette derived from K-means analysis of the reference sprites
// (see docs/bible/05-Art/Locked Specs.md and scripts/extract_palette.py).
//
// Layout (5 wide × 5 tall, headPivot at chin):
//   ly 4-5  hair top tuft         3 wide (lx -1 to +1)
//   ly 3-4  hair main             5 wide (lx -2 to +2)
//   ly 2-3  forehead              5 wide: hair back / skin front
//   ly 1-2  face / eye row        5 wide with eye-white + eye-dark
//   ly 0-1  chin / jaw            3 wide skin
//
// Solid colors, no alpha. Each pixel is a deliberate color from
// the reference palette.
// ─────────────────────────────────────────────────────────
const PALETTE = {
  hair: 0x69391d,
  hairLight: 0x845c3e,
  skin: 0xe5ae80,
  skinShadow: 0xc39169,
  shirt: 0x202c47,
  shirtShadow: 0x1a2233,
  pants: 0x462f20,
  boots: 0x2f2016,
  gun: 0x676465,
  gunHi: 0x918f8d,
  gunShadow: 0x504c4e,
  eyeWhite: 0xe5d8b8,
  eyeDark: 0x24180f,
};

// ═════════════════════════════════════════════════════════
// PROCEDURAL CUSTOMIZATION — piece 9
//
// Per-pixel HSL preservation. Each run's original HSL is stored
// at init; recolor() applies the user's chosen base by:
//   - additive delta on hue   (H_out = H_orig + (H_user - H_default))
//   - additive delta on sat   (S_out = S_orig + (S_user - S_default))
//   - multiplicative on lum   (L_out = L_user * L_orig / L_default)
// With default palette all deltas are zero → exact reproduction.
// With user palette shifted, the artist's per-pixel hue/sat
// variation is preserved while the whole figure shifts smoothly.
//
// Classification is ZONE-AWARE (sprite-Y per the file's vertical
// map): y 0-2 boots, y 2-5 pants, y 5-13 shirt+arms,
// y 14-21 head. Head zone has finer sub-zones for face vs hair.
//
// Six axes: skin, hair (color+style), eye, shirt (color+texture),
// pants (color+texture), shoes (color+texture). Persisted to
// localStorage. Reset / Randomize buttons in the UI.
// ═════════════════════════════════════════════════════════

const DEFAULT_PALETTE = {
  skin: { base: '#e5ae80' },
  hair: { base: '#69391d', style: 'default' },
  eye: { base: '#24180f' },
  shirt: { base: '#202c47', texture: 'solid' },
  pants: { base: '#462f20', texture: 'solid' },
  shoes: { base: '#2f2016', texture: 'solid' },
  pack: { base: '#4a4334' },
};

const userPalette = (() => {
  try {
    const saved = localStorage.getItem('crew-rig-palette-v1');
    if (saved) return JSON.parse(saved);
  } catch (e) {}
  return JSON.parse(JSON.stringify(DEFAULT_PALETTE));
})();
function savePalette() {
  try {
    localStorage.setItem('crew-rig-palette-v1', JSON.stringify(userPalette));
  } catch (e) {}
}

// Runtime palette swap. Mutates the live `userPalette` in place (per axis), so
// ESM importers that hold the binding (e.g. surfaceScene) and the next draw
// pick up the new look without a reload. Lets one running app render several
// starfarers — each with their own appearance — by swapping between draws.
export function setPalette(p) {
  if (!p) return userPalette;
  for (const k of ['skin', 'hair', 'eye', 'shirt', 'pants', 'shoes', 'pack']) {
    if (p[k]) userPalette[k] = { ...userPalette[k], ...p[k] };
  }
  return userPalette;
}

// ─── Color math ──────────────────────────────────────────
function hexToRgb(hex) {
  const h = hex.replace('#', '');
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}
function rgbToHex(r, g, b) {
  const c = (n) =>
    Math.max(0, Math.min(255, Math.round(n)))
      .toString(16)
      .padStart(2, '0');
  return '#' + c(r) + c(g) + c(b);
}
function rgbToHsl(r, g, b) {
  r /= 255;
  g /= 255;
  b /= 255;
  const max = Math.max(r, g, b),
    min = Math.min(r, g, b);
  let h = 0,
    s = 0,
    l = (max + min) / 2;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    if (max === r) h = (g - b) / d + (g < b ? 6 : 0);
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h /= 6;
  }
  return [h, s, l];
}
function hslToRgb(h, s, l) {
  let r, g, b;
  if (s === 0) {
    r = g = b = l;
  } else {
    const hue2rgb = (p, q, t) => {
      if (t < 0) t += 1;
      if (t > 1) t -= 1;
      if (t < 1 / 6) return p + (q - p) * 6 * t;
      if (t < 1 / 2) return q;
      if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
      return p;
    };
    const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
    const p = 2 * l - q;
    r = hue2rgb(p, q, h + 1 / 3);
    g = hue2rgb(p, q, h);
    b = hue2rgb(p, q, h - 1 / 3);
  }
  return [r * 255, g * 255, b * 255];
}
function shiftLightness(hex, dl) {
  const [r, g, b] = hexToRgb(hex);
  let [h, s, l] = rgbToHsl(r, g, b);
  l = Math.max(0, Math.min(1, l + dl));
  const [nr, ng, nb] = hslToRgb(h, s, l);
  return rgbToHex(nr, ng, nb);
}

// Default base HSL per category — used to compute deltas.
const DEFAULT_BASE_HSL = (() => {
  const out = {};
  const map = { s: 'skin', h: 'hair', t: 'shirt', p: 'pants', b: 'shoes', e: 'eye' };
  for (const code in map) {
    const [r, g, b] = hexToRgb(DEFAULT_PALETTE[map[code]].base);
    out[code] = rgbToHsl(r, g, b);
  }
  return out;
})();

// Apply HSL deltas: hue+sat additive, lightness proportional.
function applyPaletteShift(cat, origH, origS, origL, userBaseHex) {
  const [ur, ug, ub] = hexToRgb(userBaseHex);
  const [uh, us, ul] = rgbToHsl(ur, ug, ub);
  const [dh, ds, dl] = DEFAULT_BASE_HSL[cat] || [0, 0, 0.5];

  // Hue: additive shortest-path delta (handles wrap)
  let dhDelta = uh - dh;
  if (dhDelta > 0.5) dhDelta -= 1;
  if (dhDelta < -0.5) dhDelta += 1;
  let outH = origH + dhDelta;
  outH = ((outH % 1) + 1) % 1;

  // Saturation: additive
  let outS = Math.max(0, Math.min(1, origS + (us - ds)));

  // Lightness: proportional. Falls back to additive if defaultL
  // is near zero (avoids division blow-up).
  let outL;
  if (dl > 0.02) {
    outL = ul * (origL / dl);
    // Soft-fold any over-1 lightness back into range
    if (outL > 1) outL = 1 - (outL - 1) * 0.5;
  } else {
    outL = ul + (origL - dl);
  }
  outL = Math.max(0, Math.min(1, outL));

  const [nr, ng, nb] = hslToRgb(outH, outS, outL);
  return rgbToHex(nr, ng, nb);
}

// ─── Classifier seeds ────────────────────────────────────
const SKIN_SEEDS_RGB = [
  [229, 174, 128],
  [251, 178, 121],
  [195, 145, 105],
  [249, 176, 118],
  [252, 194, 148],
  [248, 173, 122],
  [241, 176, 134],
  [208, 128, 90],
];
const EYE_WHITE_SEEDS_RGB = [
  [229, 216, 184],
  [244, 246, 241],
  [253, 249, 248],
  [255, 246, 229],
];

function rgbDist(a, b) {
  const rmean = (a[0] + b[0]) / 2;
  const dr = a[0] - b[0],
    dg = a[1] - b[1],
    db = a[2] - b[2];
  return Math.sqrt((2 + rmean / 256) * dr * dr + 4 * dg * dg + (2 + (255 - rmean) / 256) * db * db);
}
function nearestDist(rgb, seeds) {
  let best = Infinity;
  for (let i = 0; i < seeds.length; i++) {
    const d = rgbDist(rgb, seeds[i]);
    if (d < best) best = d;
  }
  return best;
}

// Part-aware classifier — uses the run's part assignment when
// available (IDLE_PARTS, WALK_FRAME_PARTS) since the artist
// organized pixels into anatomical parts. Falls back to frame-Y
// zones for ALL_FRAMES which has no part info.
//
// Part assignments are authoritative for IDLE_PARTS / WALK:
//   legs  → boots (sy<2) + pants
//   head  → eye/sclera/skin/hair sub-zones by Y + seed match
//   torso / bArm / fArm → shirt + skin (arms) + belt (warm-brown
//                          low pixel) + accent (gun, sat<0.08)
//
// For ALL_FRAMES, the boundary at sy=5 was extended to sy=5.5 so
// the artist's waistband row gets pants (was bleeding into shirt).
// Belt detection by hue handles dark warm pixels at sy 5.5-6.5.
function classifyCat(frameH, sy, sx, rgb, hue, sat, l, partHint) {
  // ─── Part-aware fast path ───────────────────────────────
  if (partHint === 'legs') {
    if (sy < 2.0) return 'b';
    return 'p';
  }
  if (partHint === 'head') {
    if (nearestDist(rgb, EYE_WHITE_SEEDS_RGB) < 30) return 'w';
    if (l < 0.1 && sat < 0.6 && sy >= 14.5 && sy <= 16.5) return 'e';
    if (nearestDist(rgb, SKIN_SEEDS_RGB) < 130) return 's';
    return 'h';
  }
  if (partHint === 'torso' || partHint === 'bArm' || partHint === 'fArm') {
    if (nearestDist(rgb, SKIN_SEEDS_RGB) < 80) return 's';
    if (sat < 0.08) return 'a';
    // Shirt is navy in the source art (hue ~0.55-0.70). Anything
    // NOT in the navy hue band is a transition detail — either belt
    // (low sy) or arm-tuck / muscle shadow / skin shadow (higher sy).
    // We detect navy positively rather than warm-brown negatively,
    // which catches mid-tone warm shadows the old narrow-l rule
    // missed (e.g. #875530 at l=0.36, #7f6451 at l=0.41).
    const isNavyHue = hue >= 0.5 && hue <= 0.75;
    if (!isNavyHue && l < 0.55) {
      return sy <= 6.5 ? 'p' : 's';
    }
    return 't';
  }

  // ─── Fallback for ALL_FRAMES (no part info) ─────────────
  if (sy < 2.0) return 'b';
  // Extended pants zone (sy<5.5) — catches the waistband row
  if (sy < 5.5) {
    if (nearestDist(rgb, SKIN_SEEDS_RGB) < 40) return 's';
    return 'p';
  }
  // Belt transition: warm-brown pixels at sy 5.5-6.5 → pants
  if (sy <= 6.5 && hue > 0.02 && hue < 0.13 && sat > 0.3 && l < 0.3) return 'p';

  const topD = frameH - 1 - sy;
  if (topD <= 7) {
    if (nearestDist(rgb, EYE_WHITE_SEEDS_RGB) < 30) return 'w';
    if (topD >= 4) {
      if (l < 0.1 && sat < 0.6) return 'e';
      if (nearestDist(rgb, SKIN_SEEDS_RGB) < 130) return 's';
      return 'h';
    }
    if (nearestDist(rgb, SKIN_SEEDS_RGB) < 60) return 's';
    return 'h';
  }
  if (nearestDist(rgb, SKIN_SEEDS_RGB) < 80) return 's';
  if (sat < 0.08) return 'a';
  // Same inversion as part-aware torso: shirt is navy; everything
  // else in the middle zone is shadow/belt/transition.
  const isNavyHue = hue >= 0.5 && hue <= 0.75;
  if (!isNavyHue && l < 0.55) {
    return sy <= 6.5 ? 'p' : 's';
  }
  return 't';
}

// ─── Init pass ────────────────────────────────────────────
// Each run gets _h/_s/_l (original HSL), _sx/_sy (sprite coords),
// _fh (frame height), _c (category code), _part (part name when
// available — primary classification cue for part-organized data).
// Also computes _headCenter / _headTop on each walk/all frame so
// hair extras (long drape) can attach in flat mode.
function classifyAllRuns() {
  function processRun(run, sx, sy, fh, partHint) {
    const rgb = hexToRgb(run.c);
    const hsl = rgbToHsl(rgb[0], rgb[1], rgb[2]);
    run._h = hsl[0];
    run._s = hsl[1];
    run._l = hsl[2];
    run._sy = sy;
    run._sx = sx;
    run._fh = fh;
    run._part = partHint || null;
    run._c = classifyCat(fh, sy, sx, rgb, hsl[0], hsl[1], hsl[2], partHint);
  }
  // IDLE_PARTS — 22-tall reference; pivotSprite gives sprite anchor
  if (typeof IDLE_PARTS !== 'undefined') {
    const IDLE_H = 22;
    for (const name in IDLE_PARTS) {
      const part = IDLE_PARTS[name];
      if (!part || !part.runs) continue;
      const px = (part.pivotSprite && part.pivotSprite[0]) || 0;
      const py = (part.pivotSprite && part.pivotSprite[1]) || 0;
      for (const run of part.runs) processRun(run, px + run.x, py + run.y, IDLE_H, name);
    }
  }
  // ALL_FRAMES — no part info, frame size carries height
  if (typeof ALL_FRAMES !== 'undefined') {
    for (const anim in ALL_FRAMES) {
      const frames = ALL_FRAMES[anim];
      if (!frames || !frames.length) continue;
      for (const frame of frames) {
        const ax = frame.anchorX || 0;
        const fh = (frame.size && frame.size[1]) || 22;
        for (const run of frame.runs) processRun(run, run.x - ax, run.y, fh, null);
        computeHeadAnchor(frame, frame.runs);
      }
    }
  }
}

// For ALL_FRAMES + WALK_FRAME_PARTS — find where the head sits in
// sprite-local space so hair extras (long drape)
// can attach properly even in flat / walk mode.
// Computes:
//   _headCenter: average sx of TOPMOST hair pixels (above-the-head anchor)
//   _headTop:    highest sy of any hair pixel
//   _headBottom: lowest sy of any hair pixel (== head-pivot equivalent
//                used by HAIR_EXTRAS — extras' y values are relative
//                to this, matching the rigged-mode headPivot anchor)
function computeHeadAnchor(frame, runs, anchorXOffset) {
  const xOff = anchorXOffset != null ? anchorXOffset : frame.anchorX || 0;
  let topSy = -Infinity;
  let bottomSy = Infinity;
  let topPixSxSum = 0,
    topPixSxCount = 0;
  for (const r of runs) {
    if (r._c !== 'h') continue;
    const sx = r._sx != null ? r._sx : r.x - xOff;
    const sy = r._sy != null ? r._sy : r.y;
    if (sy > topSy) {
      topSy = sy;
      topPixSxSum = sx;
      topPixSxCount = 1;
    } else if (sy === topSy) {
      topPixSxSum += sx;
      topPixSxCount++;
    }
    if (sy < bottomSy) bottomSy = sy;
  }
  if (topPixSxCount === 0) {
    frame._headCenter = null;
    frame._headTop = null;
    frame._headBottom = null;
  } else {
    frame._headCenter = topPixSxSum / topPixSxCount;
    frame._headTop = topSy;
    frame._headBottom = bottomSy;
  }
}

// ─── Texture engine ───────────────────────────────────────
function applyTexture(color, texture, sx, sy) {
  if (!texture || texture === 'solid') return color;
  const ix = Math.floor(sx);
  const iy = Math.floor(sy);
  if (texture === 'stripes') {
    return iy % 2 === 0 ? shiftLightness(color, -0.12) : color;
  }
  if (texture === 'speckle') {
    const hash = ((ix * 73856093) ^ (iy * 19349663)) & 0xff;
    if (hash < 64) return shiftLightness(color, -0.16);
    if (hash > 230) return shiftLightness(color, 0.08);
    return color;
  }
  if (texture === 'plaid') {
    return (ix & 1) ^ (iy & 1) ? shiftLightness(color, -0.1) : color;
  }
  return color;
}

// ─── Hair-style mask + scalp fill ─────────────────────────
// The artist (me) didn't draw scalp pixels beneath the hair — hair
// sits directly where the skull would be. So when a style drops a
// hair pixel we have to synthesize a scalp-skin pixel in its place,
// otherwise we get gaping holes. scalpSkinColor() does that with
// subtle position-based shading (top brighter, sides darker) so the
// bald head reads as a real 3D skull, not a flat patch.
function scalpSkinColor(sx, sy, fh, originalRunL) {
  const topD = fh - 1 - sy;
  // Use the original hair pixel's lightness as a subtle hint so
  // shading variation tracks the artist's silhouette, but anchor
  // the overall range to a skin-appropriate band (0.40 - 0.66).
  let scalpL;
  if (topD <= 1)
    scalpL = 0.62; // top of skull — highlight
  else if (topD <= 4)
    scalpL = 0.52; // mid scalp
  else scalpL = 0.44; // side / shadow
  // Nudge slightly by original lightness to keep texture
  if (originalRunL != null) scalpL += (originalRunL - 0.2) * 0.15;
  scalpL = Math.max(0.35, Math.min(0.72, scalpL));
  return applyPaletteShift('s', 0.07, 0.42, scalpL, userPalette.skin.base);
}

// Returns either the recolored hair color, a scalp-skin color, or
// null. Null is used by 'long' for extras that opt out per-pixel;
// for the four mask styles we ALWAYS return a color (either hair
// or scalp) so the body never gets see-through patches.
function applyHairStyle(color, sx, sy, fh, origL) {
  const style = userPalette.hair.style;
  if (style === 'default') return color;
  const topD = fh - 1 - sy;

  if (style === 'bald') {
    return scalpSkinColor(sx, sy, fh, origL);
  }
  if (style === 'buzzcut') {
    // Keep top 4 rows of hair (the close-crop cap).
    if (topD <= 3) return shiftLightness(color, -0.06);
    return scalpSkinColor(sx, sy, fh, origL);
  }
  if (style === 'long') {
    // Keep all default hair pixels; extras add the drape below.
    return color;
  }
  return color;
}

// ─── Hair extras — additional pixels appended at draw time ──
// Coords are relative to the HEAD TOP (highest hair pixel). Positive
// y = above the hair; negative y = down the side/back. This works
// consistently for rigged idle (head top = headPivot.y + 7), walk
// mode (frame._headTop + bob), and flat mode (frame._headTop).
// Each: { x: head-local-x, y: head-top-relative-y, l: lightness 0-1 }.
const HAIR_EXTRAS = {
  long: [
    // Drape down the back-side of the head & neck
    { x: -3.5, y: -8, l: 0.2 },
    { x: -3.5, y: -9, l: 0.18 },
    { x: -3.5, y: -10, l: 0.16 },
    { x: -3.5, y: -11, l: 0.15 },
    { x: -3.5, y: -12, l: 0.14 },
    // Smaller drape on the front-side
    { x: 4.5, y: -8, l: 0.2 },
    { x: 4.5, y: -9, l: 0.18 },
    { x: 4.5, y: -10, l: 0.17 },
  ],
};

// Draw extras at the head's position. In rigged mode the caller
// passes the resolved headPivot world coords. In flat/walk mode
// the caller passes the frame's head center sprite coords.
function drawHairExtras(headX, headY, p) {
  const style = userPalette.hair.style;
  const extras = HAIR_EXTRAS[style];
  if (!extras || extras.length === 0) return;
  const z = p.zoom;
  ctx.save();
  ctx.translate(Math.floor(ORIGIN_X), Math.floor(ORIGIN_Y));
  ctx.scale(facing, 1);
  for (const ex of extras) {
    const lx = headX + ex.x;
    const ly = headY + ex.y;
    const col = applyPaletteShift('h', 0.07, 0.6, ex.l, userPalette.hair.base);
    const sx = Math.floor(lx * z);
    const sy = Math.floor(-(ly + 1) * z);
    ctx.fillStyle = col;
    ctx.fillRect(sx, sy, Math.ceil(z), Math.ceil(z));
  }
  ctx.restore();
}

// ─── Core recolor ─────────────────────────────────────────
function recolor(run) {
  const cat = run._c;
  if (!cat) return run.c;
  // No-eyes option (suit helmet): render eye pixels as a flat face tone so no eye
  // shows (luminance-shifting would keep the dark pupil). Guarded; default unchanged.
  if ((cat === 'e' || cat === 'w') && userPalette.eye && userPalette.eye.hidden) {
    return userPalette.skin.base;
  }
  if (cat === 'w') return run.c; // sclera stays at reference
  if (cat === 'a') return run.c; // accent (gun/metal) stays at reference

  let target;
  switch (cat) {
    case 'e':
      target = userPalette.eye.base;
      break;
    case 's':
      // Suit option: remap skin into a clean material ramp by luminance — but ONLY
      // off the head (hands/forearms -> gloves). Head skin stays real so the face
      // reads normally when the helmet element is removed. Guarded; default unchanged.
      // (head/face runs are authored and carry _noMask; gate on that so the face
      // stays real skin while hands/forearms become gloves)
      if (userPalette.skin.ramp && !run._noMask) {
        const rmp = userPalette.skin.ramp;
        const t = Math.max(0, Math.min(1, (run._l - 0.45) / 0.34));
        return rmp[Math.round(t * (rmp.length - 1))];
      }
      target = userPalette.skin.base;
      break;
    case 'h':
      target = userPalette.hair.base;
      break;
    case 't':
      target = userPalette.shirt.base;
      break;
    case 'p':
      target = userPalette.pants.base;
      break;
    case 'b':
      target = userPalette.shoes.base;
      break;
    default:
      return run.c;
  }

  const shifted = applyPaletteShift(cat, run._h, run._s, run._l, target);

  if (cat === 'h') {
    // Skip the legacy mask for authored head runs — those are
    // already pre-filtered to the active style.
    if (run._noMask) return shifted;
    return applyHairStyle(shifted, run._sx, run._sy, run._fh, run._l);
  }
  if (cat === 't') return applyTexture(shifted, userPalette.shirt.texture, run._sx, run._sy);
  if (cat === 'p') return applyTexture(shifted, userPalette.pants.texture, run._sx, run._sy);
  if (cat === 'b') return applyTexture(shifted, userPalette.shoes.texture, run._sx, run._sy);
  return shifted;
}

// ═════════════════════════════════════════════════════════
// AUTHORED HEAD ASSEMBLY (round 3)
//
// The RIGGED sprite gets actual pixel-art hair styles, not
// classifier masks. HEAD_BASE_FACE + HEAD_BASE_SCALP form the
// bald skull (face skin + eye + synthesized scalp at every
// position the original art had hair). Each style in
// HAIR_STYLES is an authored pixel pattern drawn on top.
//
// At init, buildHeadPartsByStyle() assembles a pre-classified
// run array per style. drawHeadAssembled() picks the active
// style and draws it through the standard recolor() pipeline,
// so user palette shifts (skin / hair colors) apply normally.
//
// Scope: rigged idle / aim / shoot. Walk and flat reference
// continue with mask-based filtering + scalp synthesis from
// the previous round.
// ═════════════════════════════════════════════════════════
const HEAD_BASE_FACE = [
  { y: 0, x: -1.5, w: 1, c: '#f5c390', k: 's' },
  { y: 0, x: -0.5, w: 1, c: '#f7b47d', k: 's' },
  { y: 0, x: 0.5, w: 1, c: '#f8b37c', k: 's' },
  { y: 0, x: 1.5, w: 1, c: '#f9b07d', k: 's' },
  { y: 0, x: 2.5, w: 1, c: '#fcb17a', k: 's' },
  { y: 1, x: -2.5, w: 1, c: '#f1b086', k: 's' },
  { y: 1, x: 0.5, w: 1, c: '#fff6e5', k: 'w' },
  { y: 1, x: 1.5, w: 1, c: '#190600', k: 'e' },
  { y: 1, x: 2.5, w: 1, c: '#f6ba7b', k: 's' },
  { y: 2, x: -2.5, w: 1, c: '#f9b177', k: 's' },
  { y: 2, x: 0.5, w: 1, c: '#fcf8f5', k: 'w' },
  { y: 2, x: 1.5, w: 1, c: '#060807', k: 'e' },
  { y: 2, x: 2.5, w: 1, c: '#feb887', k: 's' },
  { y: 3, x: 0.5, w: 1, c: '#fbae76', k: 's' },
  { y: 3, x: 1.5, w: 1, c: '#f8b173', k: 's' },
  { y: 3, x: 2.5, w: 1, c: '#f9b27a', k: 's' },
];
// HEAD_BASE_SKULL — the underlying head shape. Stands on its own
// as a complete silhouette: solid skull dome at y=4-7, brow-level
// back fill on the left at y=3, and skin fill between cheek and
// eye at y=1-2. Classified as 's' so it recolors with the user's
// skin palette. Light from upper-right (right side brighter,
// left side darker).
const HEAD_BASE_SCALP = [
  // ─── Back of head brow band (no behind-the-ear bump) ──
  { y: 3, x: -2.5, w: 1, c: '#d89259', k: 's' },
  { y: 3, x: -1.5, w: 1, c: '#e5a36d', k: 's' },
  { y: 3, x: -0.5, w: 1, c: '#f0b585', k: 's' },

  // ─── Cheek-to-eye fill — skin between cheek and eye ────
  { y: 1, x: -1.5, w: 1, c: '#e5a36d', k: 's' },
  { y: 1, x: -0.5, w: 1, c: '#f0b585', k: 's' },
  { y: 2, x: -1.5, w: 1, c: '#e5a36d', k: 's' },
  { y: 2, x: -0.5, w: 1, c: '#f0b585', k: 's' },

  // ─── Skull dome — solid silhouette across full top ─────
  // y=4 (forehead/temple band)
  { y: 4, x: -2.5, w: 1, c: '#c98146', k: 's' },
  { y: 4, x: -1.5, w: 1, c: '#d89259', k: 's' },
  { y: 4, x: -0.5, w: 1, c: '#e5a36d', k: 's' },
  { y: 4, x: 0.5, w: 1, c: '#f0b585', k: 's' },
  { y: 4, x: 1.5, w: 1, c: '#f6c49b', k: 's' },
  { y: 4, x: 2.5, w: 1, c: '#e5a36d', k: 's' },
  // y=5 (upper skull)
  { y: 5, x: -2.5, w: 1, c: '#d89259', k: 's' },
  { y: 5, x: -1.5, w: 1, c: '#e5a36d', k: 's' },
  { y: 5, x: -0.5, w: 1, c: '#f0b585', k: 's' },
  { y: 5, x: 0.5, w: 1, c: '#f6c49b', k: 's' },
  { y: 5, x: 1.5, w: 1, c: '#f6c49b', k: 's' },
  { y: 5, x: 2.5, w: 1, c: '#f0b585', k: 's' },
  // y=6 (top sides)
  { y: 6, x: -2.5, w: 1, c: '#e5a36d', k: 's' },
  { y: 6, x: -1.5, w: 1, c: '#f0b585', k: 's' },
  { y: 6, x: -0.5, w: 1, c: '#f6c49b', k: 's' },
  { y: 6, x: 0.5, w: 1, c: '#f6c49b', k: 's' },
  { y: 6, x: 1.5, w: 1, c: '#f6c49b', k: 's' },
  { y: 6, x: 2.5, w: 1, c: '#f0b585', k: 's' },
];
// Hair palette tier reference (HSL-preserved through user palette):
//   #14140a (darkest)  #281a09 (dark)    #3a2410 (edge)
//   #4f3018 (mid)      #623820 (body)    #7a4628 (highlight)
//   #985832 (peak)
// Each style is authored as final pixel art for this character.
const HAIR_STYLES = {
  // DEFAULT — tousled short with sweeping fringe + left-side back.
  // Volume on top, gentle asymmetry. The character's natural look.
  default: [
    // y=6 — top (was y=8 flick + y=7 crown; both removed to match
    // the shorter scalp). This is now the topmost hair row.
    { y: 6, x: -2.5, w: 1, c: '#281a09' },
    { y: 6, x: -1.5, w: 1, c: '#3a2410' },
    { y: 6, x: -0.5, w: 1, c: '#4f3018' },
    { y: 6, x: 0.5, w: 1, c: '#623820' },
    { y: 6, x: 1.5, w: 1, c: '#7a4628' },
    { y: 6, x: 2.5, w: 1, c: '#623820' },
    { y: 6, x: 3.5, w: 1, c: '#3a2410' },
    // y=5 — max width
    { y: 5, x: -3.5, w: 1, c: '#281a09' },
    { y: 5, x: -2.5, w: 1, c: '#3a2410' },
    { y: 5, x: -1.5, w: 1, c: '#4f3018' },
    { y: 5, x: -0.5, w: 1, c: '#623820' },
    { y: 5, x: 0.5, w: 1, c: '#623820' },
    { y: 5, x: 1.5, w: 1, c: '#7a4628' },
    { y: 5, x: 2.5, w: 1, c: '#623820' },
    { y: 5, x: 3.5, w: 1, c: '#4f3018' },
    // y=4 — temple/brow band
    { y: 4, x: -3.5, w: 1, c: '#14140a' },
    { y: 4, x: -2.5, w: 1, c: '#281a09' },
    { y: 4, x: -1.5, w: 1, c: '#3a2410' },
    { y: 4, x: -0.5, w: 1, c: '#4f3018' },
    { y: 4, x: 0.5, w: 1, c: '#623820' },
    { y: 4, x: 1.5, w: 1, c: '#7a4628' },
    // y=3 — back hairline + front fringe over brow
    { y: 3, x: -3.5, w: 1, c: '#281a09' },
    { y: 3, x: -2.5, w: 1, c: '#281a09' },
    { y: 3, x: -1.5, w: 1, c: '#3a2410' },
    { y: 3, x: 0.5, w: 1, c: '#281a09' },
    // y=2 — sideburn shadow
    { y: 2, x: -2.5, w: 1, c: '#3a2410' },
  ],

  // BUZZCUT — clean military crop, squared hairline at brow.
  // Tight 4-row cap, scalp visible at sideburn positions.
  buzzcut: [
    // y=6 — top of skull (was y=7 crown + y=6 top; y=7 removed
    // to match the shorter scalp).
    { y: 6, x: -2.5, w: 1, c: '#281a09' },
    { y: 6, x: -1.5, w: 1, c: '#3a2410' },
    { y: 6, x: -0.5, w: 1, c: '#623820' },
    { y: 6, x: 0.5, w: 1, c: '#7a4628' },
    { y: 6, x: 1.5, w: 1, c: '#7a4628' },
    { y: 6, x: 2.5, w: 1, c: '#623820' },
    // y=5 — mid skull
    { y: 5, x: -2.5, w: 1, c: '#281a09' },
    { y: 5, x: -1.5, w: 1, c: '#3a2410' },
    { y: 5, x: -0.5, w: 1, c: '#623820' },
    { y: 5, x: 0.5, w: 1, c: '#623820' },
    { y: 5, x: 1.5, w: 1, c: '#7a4628' },
    { y: 5, x: 2.5, w: 1, c: '#623820' },
    // y=4 — squared hairline at brow
    { y: 4, x: -2.5, w: 1, c: '#14140a' },
    { y: 4, x: -1.5, w: 1, c: '#3a2410' },
    { y: 4, x: -0.5, w: 1, c: '#4f3018' },
    { y: 4, x: 0.5, w: 1, c: '#4f3018' },
    { y: 4, x: 1.5, w: 1, c: '#4f3018' },
    { y: 4, x: 2.5, w: 1, c: '#281a09' },
  ],

  // LONG — full top + cascade down both sides past the shoulders.
  // Distinctly LONGER silhouette than default. Drape on both
  // back (sx=-3.5) and front (sx=+3.5/+4.5) sides.
  long: [
    // y=6 — top (was y=8 volume + y=7 crown; both removed to
    // match the shorter scalp).
    { y: 6, x: -2.5, w: 1, c: '#3a2410' },
    { y: 6, x: -1.5, w: 1, c: '#4f3018' },
    { y: 6, x: -0.5, w: 1, c: '#623820' },
    { y: 6, x: 0.5, w: 1, c: '#7a4628' },
    { y: 6, x: 1.5, w: 1, c: '#7a4628' },
    { y: 6, x: 2.5, w: 1, c: '#623820' },
    { y: 6, x: 3.5, w: 1, c: '#3a2410' },
    // y=5 — max width
    { y: 5, x: -3.5, w: 1, c: '#281a09' },
    { y: 5, x: -2.5, w: 1, c: '#3a2410' },
    { y: 5, x: -1.5, w: 1, c: '#4f3018' },
    { y: 5, x: -0.5, w: 1, c: '#623820' },
    { y: 5, x: 0.5, w: 1, c: '#7a4628' },
    { y: 5, x: 1.5, w: 1, c: '#7a4628' },
    { y: 5, x: 2.5, w: 1, c: '#623820' },
    { y: 5, x: 3.5, w: 1, c: '#4f3018' },
    // y=4 — temple/brow
    { y: 4, x: -3.5, w: 1, c: '#281a09' },
    { y: 4, x: -2.5, w: 1, c: '#3a2410' },
    { y: 4, x: -1.5, w: 1, c: '#4f3018' },
    { y: 4, x: -0.5, w: 1, c: '#623820' },
    { y: 4, x: 0.5, w: 1, c: '#7a4628' },
    { y: 4, x: 1.5, w: 1, c: '#4f3018' },
    // y=3 — back + front fringe
    { y: 3, x: -3.5, w: 1, c: '#281a09' },
    { y: 3, x: -2.5, w: 1, c: '#3a2410' },
    { y: 3, x: -1.5, w: 1, c: '#4f3018' },
    { y: 3, x: 0.5, w: 1, c: '#281a09' },
    // y=2 — sideburn / down the back side
    { y: 2, x: -3.5, w: 1, c: '#281a09' },
    { y: 2, x: -2.5, w: 1, c: '#3a2410' },
    // y=1 — continuing down the back
    { y: 1, x: -3.5, w: 1, c: '#3a2410' },
    // y=0 — chin level back
    { y: 0, x: -3.5, w: 1, c: '#281a09' },
    // y=-1..-3 — back drape past shoulder
    { y: -1, x: -3.5, w: 1, c: '#281a09' },
    { y: -2, x: -3.5, w: 1, c: '#14140a' },
    { y: -3, x: -3.5, w: 1, c: '#14140a' },
    // Front-side drape (front lock falling beside face)
    { y: 2, x: 3.5, w: 1, c: '#3a2410' },
    { y: 1, x: 3.5, w: 1, c: '#4f3018' },
    { y: 0, x: 3.5, w: 1, c: '#3a2410' },
    { y: -1, x: 3.5, w: 1, c: '#281a09' },
    { y: -2, x: 3.5, w: 1, c: '#14140a' },
  ],

  // BALD — no hair. Synthesized scalp from HEAD_BASE_SCALP shows.
  bald: [],
};

// PONYTAIL — hair slicked back off the face, gathered at the back of the crown into
// a tail that hangs down the back (back of head = -x). Lit from the front (+x): the
// front of the crown is the lightest, the back + tail sit in shadow.
HAIR_STYLES.ponytail = [
  // ── crown, swept back along the skull ──
  { y: 6, x: -2.5, w: 1, c: '#281a09' },
  { y: 6, x: -1.5, w: 1, c: '#3a2410' },
  { y: 6, x: -0.5, w: 1, c: '#4f3018' },
  { y: 6, x: 0.5, w: 1, c: '#623820' },
  { y: 6, x: 1.5, w: 1, c: '#7a4628' },
  { y: 6, x: 2.5, w: 1, c: '#6e3f22' },
  { y: 5, x: -2.5, w: 1, c: '#281a09' },
  { y: 5, x: -1.5, w: 1, c: '#3a2410' },
  { y: 5, x: -0.5, w: 1, c: '#4f3018' },
  { y: 5, x: 0.5, w: 1, c: '#623820' },
  { y: 5, x: 1.5, w: 1, c: '#7a4628' },
  { y: 5, x: 2.5, w: 1, c: '#623820' },
  { y: 5, x: 3.5, w: 1, c: '#4f3018' },
  // temple band, hair tight to the skull, swept back (forehead left clear)
  { y: 4, x: -2.5, w: 1, c: '#281a09' },
  { y: 4, x: -1.5, w: 1, c: '#3a2410' },
  { y: 4, x: -0.5, w: 1, c: '#4f3018' },
  { y: 4, x: 1.5, w: 1, c: '#7a4628' },
  { y: 3, x: -2.5, w: 1, c: '#281a09' }, // back hairline
  // ── gather knot at the back of the crown ──
  { y: 5, x: -3.5, w: 1, c: '#1c1208' },
  { y: 4, x: -3.5, w: 1, c: '#281a09' },
  // ── tail: 2-wide, sweeping down the back, lit strand on the inner edge, tapering ──
  { y: 3, x: -3.5, w: 1, c: '#3a2410' },
  { y: 3, x: -4.5, w: 1, c: '#1c1208' },
  { y: 2, x: -3.5, w: 1, c: '#4f3018' },
  { y: 2, x: -4.5, w: 1, c: '#281a09' },
  { y: 1, x: -3.5, w: 1, c: '#3a2410' },
  { y: 1, x: -4.5, w: 1, c: '#281a09' },
  { y: 0, x: -4.5, w: 1, c: '#281a09' },
  { y: -1, x: -4.5, w: 1, c: '#281a09' },
  { y: -2, x: -3.5, w: 1, c: '#1c1208' }, // tapered tip curls in
];

// Pre-classify a run with explicit category override (skips the
// zone classifier — these runs are authored with known intent).
function classifyAuthored(run, cat) {
  const rgb = hexToRgb(run.c);
  const hsl = rgbToHsl(rgb[0], rgb[1], rgb[2]);
  run._h = hsl[0];
  run._s = hsl[1];
  run._l = hsl[2];
  run._sx = 3.5 + run.x; // head pivot sx
  run._sy = 14 + run.y; // head pivot sy
  run._fh = 22;
  run._c = cat;
  run._noMask = true; // tell recolor to skip applyHairStyle
}

// Build a pre-classified head part for each style.
// HEAD_PARTS_BY_STYLE[style] = { runs: [...], pivotSprite: [3.5, 14] }
const HEAD_PARTS_BY_STYLE = {};
function buildHeadPartsByStyle() {
  // Pre-classify FACE pixels (kind 's' / 'e' / 'w' → cat 's' / 'e' / 'w')
  const faceRuns = HEAD_BASE_FACE.map((r) => {
    const o = { y: r.y, x: r.x, w: r.w, c: r.c };
    classifyAuthored(o, r.k);
    return o;
  });
  // Pre-classify SCALP pixels (all 's')
  const scalpRuns = HEAD_BASE_SCALP.map((r) => {
    const o = { y: r.y, x: r.x, w: r.w, c: r.c };
    classifyAuthored(o, 's');
    return o;
  });
  // For each style, build runs = face + scalp + hair (all pre-classified)
  for (const style in HAIR_STYLES) {
    const hairRuns = HAIR_STYLES[style].map((r) => {
      const o = { y: r.y, x: r.x, w: r.w, c: r.c };
      classifyAuthored(o, 'h');
      return o;
    });
    // Draw order: scalp first (occluded by face + hair where they overlap),
    // then face (occluded by hair only at sideburn positions for default),
    // then hair (always on top).
    HEAD_PARTS_BY_STYLE[style] = {
      runs: [...scalpRuns, ...faceRuns, ...hairRuns],
      pivotSprite: [3.5, 14],
    };
  }
}

// drawHeadAssembled — replace drawRiggedPart(IDLE_PARTS.head, ...)
// in rigged-idle mode. Picks the active style's head part and
// routes through the standard drawRiggedPart so recolor + facing
// + zoom + translate behavior all stay identical.
function drawHeadAssembled(jointX, jointY, p) {
  const style = (userPalette.hair && userPalette.hair.style) || 'default';
  const part = HEAD_PARTS_BY_STYLE[style] || HEAD_PARTS_BY_STYLE.default;
  drawRiggedPart(part, jointX, jointY, p);
}

function rgb(hex) {
  return '#' + hex.toString(16).padStart(6, '0');
}

function drawHead(j, p) {
  const z = p.zoom;
  const pl = PALETTE;

  // Translate to headPivot, flip X for left-facing.
  const cx = ORIGIN_X + j.headPivot.x * z * facing;
  const cy = ORIGIN_Y - j.headPivot.y * z;
  ctx.save();
  ctx.translate(Math.floor(cx), Math.floor(cy));
  ctx.scale(facing, 1);

  function px(lx, ly, w, h, color) {
    const sx = Math.floor(lx * z);
    const sy = Math.floor(-(ly + h) * z);
    const sw = Math.ceil(w * z);
    const sh = Math.ceil(h * z);
    ctx.fillStyle = rgb(color);
    ctx.fillRect(sx, sy, sw, sh);
  }

  // ─── Hair top tuft ───
  // Narrow 3-wide top to suggest tousled crown.
  px(-1, 4, 3, 1, pl.hair);

  // ─── Hair main ───
  // Full 5-wide hair mass with the lighter tone on top reading as sheen.
  px(-2, 3, 5, 1, pl.hair);

  // ─── Forehead / hairline ───
  // Back of head still has hair (lx -2 to -1); front has skin showing.
  px(-2, 2, 2, 1, pl.hair); // back hair
  px(0, 2, 3, 1, pl.skin); // forehead skin (front 3 cols)

  // ─── Face / eye row ───
  // Back column = hair-side (dark side of head visible),
  // mid = skin-shadow + skin,
  // front 2 cols = eye-white + eye-dark pupil.
  px(-2, 1, 1, 1, pl.hair); // hair side at face level
  px(-1, 1, 1, 1, pl.skinShadow); // back of cheek
  px(0, 1, 1, 1, pl.skin); // mid face
  px(1, 1, 1, 1, pl.eyeWhite); // eye sclera
  px(2, 1, 1, 1, pl.eyeDark); // eye pupil (front)

  // ─── Chin / jaw ───
  // Narrower 3-wide bottom row.
  px(-1, 0, 1, 1, pl.skinShadow); // back of jaw
  px(0, 0, 1, 1, pl.skin); // mid chin
  px(1, 0, 1, 1, pl.skin); // chin front

  ctx.restore();
}

// ─────────────────────────────────────────────────────────
// Reference frame data — all 20 anim frames
//
// Extracted by scripts/extract_all_frames.py from:
//   /mnt/user-data/uploads/14751.png (sheet, F=10)  — idle/aim/shoot
//   /mnt/user-data/uploads/14763.png (walk-only, F=13) — walk
//
// Each frame stored as size + anchorX + array of horizontal runs.
// y=0 is the BOTTOM row (feet), y increases upward. x is in
// sprite-left coords; render code subtracts anchorX so the
// character's ground-contact point is at world (0, 0).
//
// Colors are EXACT reference RGB values (~969 unique across all
// frames, due to source compression noise). Palette quantization
// is deferred to piece-9 modular variation.
// ─────────────────────────────────────────────────────────
const ALL_FRAMES = {
  idle: [
    // idle frame 1 — extracted from 14770.jpg (Mac's reference).
    // F=30 center sampling. ALL elements captured per Mac:
    //   - hand detail (knuckle pixels)
    //   - armpit/torso shadow next to lead arm
    //   - rear arm sleeve + slight hand
    //   - pants light/shadow tones
    // Native: 9×22, 139 runs, 127 unique colors.
    {
      size: [9, 22],
      anchorX: 3.5,
      runs: [
        { y: 0, x: 0, w: 1, c: '#25160f' },
        { y: 0, x: 1, w: 1, c: '#25170e' },
        { y: 0, x: 2, w: 1, c: '#231508' },
        { y: 0, x: 3, w: 1, c: '#271509' },
        { y: 0, x: 4, w: 1, c: '#24130b' },
        { y: 0, x: 5, w: 1, c: '#20130a' },
        { y: 0, x: 6, w: 1, c: '#1f1509' },
        { y: 0, x: 7, w: 1, c: '#211813' },
        { y: 1, x: 0, w: 1, c: '#1e140a' },
        { y: 1, x: 1, w: 1, c: '#3f2210' },
        { y: 1, x: 2, w: 1, c: '#3f2317' },
        { y: 1, x: 3, w: 1, c: '#392315' },
        { y: 1, x: 4, w: 1, c: '#211104' },
        { y: 1, x: 5, w: 1, c: '#342113' },
        { y: 2, x: 1, w: 1, c: '#64402a' },
        { y: 2, x: 2, w: 1, c: '#633e24' },
        { y: 2, x: 4, w: 1, c: '#4d2b21' },
        { y: 2, x: 5, w: 1, c: '#643e27' },
        { y: 3, x: 1, w: 1, c: '#673f1b' },
        { y: 3, x: 2, w: 1, c: '#6b3e1f' },
        { y: 3, x: 3, w: 1, c: '#442a19' },
        { y: 3, x: 4, w: 1, c: '#51311c' },
        { y: 3, x: 5, w: 1, c: '#5c371c' },
        { y: 4, x: 1, w: 1, c: '#653e21' },
        { y: 4, x: 2, w: 1, c: '#683c21' },
        { y: 4, x: 3, w: 1, c: '#64381d' },
        { y: 4, x: 4, w: 1, c: '#593622' },
        { y: 4, x: 5, w: 1, c: '#5d381d' },
        { y: 5, x: 1, w: 1, c: '#492a16' },
        { y: 5, x: 2, w: 1, c: '#683e18' },
        { y: 5, x: 3, w: 1, c: '#613e22' },
        { y: 5, x: 4, w: 1, c: '#53341f' },
        { y: 5, x: 5, w: 1, c: '#59351d' },
        { y: 6, x: 0, w: 1, c: '#efb786' },
        { y: 6, x: 1, w: 1, c: '#f9ae75' },
        { y: 6, x: 2, w: 1, c: '#f4ac71' },
        { y: 6, x: 3, w: 1, c: '#45220f' },
        { y: 6, x: 4, w: 1, c: '#5c321a' },
        { y: 6, x: 5, w: 1, c: '#422610' },
        { y: 6, x: 6, w: 1, c: '#ad7b5a' },
        { y: 6, x: 7, w: 1, c: '#3f2f20' },
        { y: 7, x: 0, w: 1, c: '#ebb787' },
        { y: 7, x: 1, w: 1, c: '#f9ae77' },
        { y: 7, x: 2, w: 1, c: '#f8af7c' },
        { y: 7, x: 4, w: 1, c: '#202f4c' },
        { y: 7, x: 5, w: 1, c: '#1f2a46' },
        { y: 7, x: 6, w: 1, c: '#ab7956' },
        { y: 7, x: 7, w: 1, c: '#5f3f30' },
        { y: 8, x: 0, w: 1, c: '#ebbb8a' },
        { y: 8, x: 1, w: 1, c: '#faaf76' },
        { y: 8, x: 2, w: 1, c: '#473126' },
        { y: 8, x: 3, w: 1, c: '#202f4c' },
        { y: 8, x: 4, w: 1, c: '#202e53' },
        { y: 8, x: 5, w: 1, c: '#1e2d4e' },
        { y: 8, x: 6, w: 1, c: '#a76f4c' },
        { y: 9, x: 0, w: 1, c: '#eeb484' },
        { y: 9, x: 1, w: 1, c: '#f5b079' },
        { y: 9, x: 2, w: 1, c: '#493a33' },
        { y: 9, x: 3, w: 1, c: '#212e58' },
        { y: 9, x: 4, w: 1, c: '#202e53' },
        { y: 9, x: 5, w: 1, c: '#212f54' },
        { y: 9, x: 6, w: 1, c: '#a97867' },
        { y: 10, x: 0, w: 1, c: '#232f49' },
        { y: 10, x: 1, w: 1, c: '#242d4c' },
        { y: 10, x: 2, w: 1, c: '#192e41' },
        { y: 10, x: 3, w: 1, c: '#223053' },
        { y: 10, x: 4, w: 1, c: '#212f54' },
        { y: 10, x: 5, w: 1, c: '#202e53' },
        { y: 11, x: 0, w: 1, c: '#252c48' },
        { y: 11, x: 1, w: 1, c: '#212f56' },
        { y: 11, x: 2, w: 1, c: '#1d2b4e' },
        { y: 11, x: 3, w: 1, c: '#1f2d50' },
        { y: 11, x: 4, w: 1, c: '#202e51' },
        { y: 11, x: 5, w: 1, c: '#222e54' },
        { y: 12, x: 1, w: 1, c: '#202e51' },
        { y: 12, x: 2, w: 1, c: '#212f54' },
        { y: 12, x: 3, w: 1, c: '#242d54' },
        { y: 12, x: 4, w: 1, c: '#252d52' },
        { y: 12, x: 5, w: 1, c: '#243154' },
        { y: 13, x: 1, w: 1, c: '#232b42' },
        { y: 13, x: 2, w: 1, c: '#242f4b' },
        { y: 13, x: 3, w: 1, c: '#252847' },
        { y: 13, x: 4, w: 1, c: '#35323d' },
        { y: 13, x: 5, w: 1, c: '#202b41' },
        { y: 14, x: 1, w: 1, c: '#472813' },
        { y: 14, x: 2, w: 1, c: '#f5c390' },
        { y: 14, x: 3, w: 1, c: '#f7b47d' },
        { y: 14, x: 4, w: 1, c: '#f8b37c' },
        { y: 14, x: 5, w: 1, c: '#f9b07d' },
        { y: 14, x: 6, w: 1, c: '#fcb17a' },
        { y: 15, x: 0, w: 1, c: '#472c17' },
        { y: 15, x: 1, w: 1, c: '#f1b086' },
        { y: 15, x: 2, w: 1, c: '#481b04' },
        { y: 15, x: 3, w: 1, c: '#3d1806' },
        { y: 15, x: 4, w: 1, c: '#fff6e5' },
        { y: 15, x: 5, w: 1, c: '#190600' },
        { y: 15, x: 6, w: 1, c: '#f6ba7b' },
        { y: 16, x: 0, w: 1, c: '#492a16' },
        { y: 16, x: 1, w: 1, c: '#f9b177' },
        { y: 16, x: 2, w: 1, c: '#492004' },
        { y: 16, x: 3, w: 1, c: '#3a1a0d' },
        { y: 16, x: 4, w: 1, c: '#fcf8f5' },
        { y: 16, x: 5, w: 1, c: '#060807' },
        { y: 16, x: 6, w: 1, c: '#feb887' },
        { y: 17, x: 0, w: 1, c: '#49291a' },
        { y: 17, x: 1, w: 1, c: '#4d2816' },
        { y: 17, x: 2, w: 1, c: '#6f3d1a' },
        { y: 17, x: 3, w: 1, c: '#75360d' },
        { y: 17, x: 4, w: 1, c: '#fbae76' },
        { y: 17, x: 5, w: 1, c: '#f8b173' },
        { y: 17, x: 6, w: 1, c: '#f9b27a' },
        { y: 18, x: 0, w: 1, c: '#773a1d' },
        { y: 18, x: 1, w: 1, c: '#743b1d' },
        { y: 18, x: 2, w: 1, c: '#6f381a' },
        { y: 18, x: 3, w: 1, c: '#723a17' },
        { y: 18, x: 4, w: 1, c: '#743c1b' },
        { y: 18, x: 5, w: 2, c: '#723b1d' },
        { y: 18, x: 7, w: 1, c: '#743c17' },
        { y: 18, x: 8, w: 1, c: '#3d2719' },
        { y: 19, x: 0, w: 1, c: '#502d19' },
        { y: 19, x: 1, w: 1, c: '#733c1d' },
        { y: 19, x: 2, w: 2, c: '#723b1c' },
        { y: 19, x: 4, w: 2, c: '#733a1c' },
        { y: 19, x: 6, w: 1, c: '#753a1c' },
        { y: 19, x: 7, w: 1, c: '#78391a' },
        { y: 19, x: 8, w: 1, c: '#3d271a' },
        { y: 20, x: 1, w: 1, c: '#71391e' },
        { y: 20, x: 2, w: 1, c: '#763c16' },
        { y: 20, x: 3, w: 1, c: '#743b1d' },
        { y: 20, x: 4, w: 1, c: '#733a1c' },
        { y: 20, x: 5, w: 1, c: '#733a1d' },
        { y: 20, x: 6, w: 1, c: '#733b1a' },
        { y: 20, x: 7, w: 1, c: '#713c1c' },
        { y: 20, x: 8, w: 1, c: '#3e2c22' },
        { y: 21, x: 2, w: 1, c: '#683a22' },
        { y: 21, x: 3, w: 1, c: '#743c19' },
        { y: 21, x: 4, w: 1, c: '#743b1d' },
        { y: 21, x: 5, w: 1, c: '#733a1c' },
        { y: 21, x: 6, w: 1, c: '#733b1a' },
      ],
    },
    // idle frame 2: 12×18, 106 runs
    {
      size: [12, 18],
      anchorX: 4.5,
      runs: [
        { y: 0, x: 1, w: 1, c: '#1c120b' },
        { y: 0, x: 2, w: 1, c: '#1d130c' },
        { y: 0, x: 3, w: 1, c: '#1c120c' },
        { y: 0, x: 6, w: 1, c: '#1c130c' },
        { y: 0, x: 7, w: 1, c: '#1e150c' },
        { y: 0, x: 8, w: 1, c: '#1b120b' },
        { y: 1, x: 0, w: 1, c: '#1e140d' },
        { y: 1, x: 1, w: 1, c: '#3a2416' },
        { y: 1, x: 2, w: 1, c: '#372315' },
        { y: 1, x: 7, w: 1, c: '#2a1b11' },
        { y: 1, x: 8, w: 1, c: '#3a2515' },
        { y: 1, x: 9, w: 1, c: '#2e231c' },
        { y: 2, x: 1, w: 1, c: '#3d2617' },
        { y: 2, x: 2, w: 1, c: '#644126' },
        { y: 2, x: 6, w: 1, c: '#322319' },
        { y: 2, x: 7, w: 1, c: '#50341e' },
        { y: 3, x: 2, w: 1, c: '#664125' },
        { y: 3, x: 3, w: 1, c: '#5e3d23' },
        { y: 3, x: 6, w: 1, c: '#2e1f14' },
        { y: 3, x: 7, w: 1, c: '#633f24' },
        { y: 4, x: 2, w: 1, c: '#6b4326' },
        { y: 4, x: 3, w: 1, c: '#5f3e22' },
        { y: 4, x: 4, w: 1, c: '#4d301b' },
        { y: 4, x: 5, w: 1, c: '#382417' },
        { y: 4, x: 7, w: 1, c: '#613f24' },
        { y: 5, x: 2, w: 1, c: '#3a2717' },
        { y: 5, x: 3, w: 1, c: '#603d23' },
        { y: 5, x: 4, w: 1, c: '#f6af72' },
        { y: 5, x: 5, w: 1, c: '#f8b47c' },
        { y: 5, x: 7, w: 1, c: '#f2b881' },
        { y: 5, x: 8, w: 1, c: '#4b2c1d' },
        { y: 6, x: 2, w: 1, c: '#1e2a45' },
        { y: 6, x: 3, w: 1, c: '#f2ab6f' },
        { y: 6, x: 4, w: 1, c: '#f8b074' },
        { y: 6, x: 5, w: 1, c: '#f8b275' },
        { y: 6, x: 11, w: 1, c: '#4e4e4d' },
        { y: 7, x: 2, w: 1, c: '#243159' },
        { y: 7, x: 3, w: 1, c: '#f7b37b' },
        { y: 7, x: 4, w: 1, c: '#162f5d' },
        { y: 7, x: 5, w: 1, c: '#182a4a' },
        { y: 7, x: 7, w: 1, c: '#777777' },
        { y: 7, x: 8, w: 1, c: '#757575' },
        { y: 7, x: 9, w: 1, c: '#706f6f' },
        { y: 7, x: 10, w: 1, c: '#717171' },
        { y: 8, x: 1, w: 1, c: '#1d2539' },
        { y: 8, x: 2, w: 1, c: '#1e2e51' },
        { y: 8, x: 3, w: 1, c: '#1a2b4b' },
        { y: 8, x: 4, w: 1, c: '#1c2b4e' },
        { y: 8, x: 5, w: 1, c: '#1e2e51' },
        { y: 8, x: 6, w: 1, c: '#1e2d53' },
        { y: 8, x: 7, w: 1, c: '#111e3a' },
        { y: 9, x: 1, w: 1, c: '#202a3e' },
        { y: 9, x: 2, w: 1, c: '#1e2e50' },
        { y: 9, x: 3, w: 1, c: '#202e4f' },
        { y: 9, x: 4, w: 1, c: '#202e53' },
        { y: 9, x: 5, w: 1, c: '#1e2e4f' },
        { y: 9, x: 6, w: 1, c: '#1f2d4f' },
        { y: 9, x: 7, w: 1, c: '#1e2e52' },
        { y: 10, x: 2, w: 1, c: '#203054' },
        { y: 10, x: 3, w: 1, c: '#1f2e50' },
        { y: 10, x: 4, w: 1, c: '#252e49' },
        { y: 10, x: 6, w: 1, c: '#1c2c52' },
        { y: 11, x: 2, w: 1, c: '#442614' },
        { y: 11, x: 3, w: 1, c: '#935c36' },
        { y: 11, x: 4, w: 1, c: '#f7b980' },
        { y: 11, x: 5, w: 1, c: '#f7b378' },
        { y: 11, x: 6, w: 1, c: '#f5ab6f' },
        { y: 11, x: 7, w: 1, c: '#f3a874' },
        { y: 12, x: 2, w: 1, c: '#4d2d1c' },
        { y: 12, x: 3, w: 1, c: '#905b39' },
        { y: 12, x: 4, w: 1, c: '#f3ae7b' },
        { y: 12, x: 5, w: 1, c: '#f8be84' },
        { y: 12, x: 6, w: 1, c: '#eea978' },
        { y: 12, x: 7, w: 1, c: '#f3aa70' },
        { y: 13, x: 1, w: 1, c: '#3b2617' },
        { y: 13, x: 2, w: 1, c: '#f0b079' },
        { y: 13, x: 3, w: 1, c: '#b1784e' },
        { y: 13, x: 4, w: 1, c: '#331205' },
        { y: 13, x: 5, w: 1, c: '#fbfbfa' },
        { y: 13, x: 7, w: 1, c: '#f7ba80' },
        { y: 14, x: 1, w: 1, c: '#3e2517' },
        { y: 14, x: 2, w: 1, c: '#452513' },
        { y: 14, x: 3, w: 1, c: '#512c15' },
        { y: 14, x: 4, w: 1, c: '#633114' },
        { y: 14, x: 5, w: 1, c: '#f7ac6d' },
        { y: 14, x: 6, w: 1, c: '#f9bb80' },
        { y: 14, x: 7, w: 1, c: '#fac28a' },
        { y: 15, x: 1, w: 1, c: '#57351f' },
        { y: 15, x: 2, w: 1, c: '#703b1c' },
        { y: 15, x: 3, w: 1, c: '#733b1b' },
        { y: 15, x: 4, w: 1, c: '#6f391b' },
        { y: 15, x: 5, w: 1, c: '#6f381a' },
        { y: 15, x: 6, w: 1, c: '#72391a' },
        { y: 15, x: 7, w: 1, c: '#6e371a' },
        { y: 15, x: 8, w: 1, c: '#6a3519' },
        { y: 16, x: 2, w: 1, c: '#653a21' },
        { y: 16, x: 3, w: 1, c: '#71391c' },
        { y: 16, x: 4, w: 1, c: '#6f381b' },
        { y: 16, x: 5, w: 1, c: '#70381b' },
        { y: 16, x: 6, w: 1, c: '#71391a' },
        { y: 16, x: 7, w: 1, c: '#6c381a' },
        { y: 16, x: 8, w: 1, c: '#71391c' },
        { y: 17, x: 4, w: 1, c: '#71391a' },
        { y: 17, x: 5, w: 1, c: '#70391b' },
        { y: 17, x: 6, w: 1, c: '#703a1b' },
        { y: 17, x: 7, w: 1, c: '#753c1d' },
      ],
    },
    // idle frame 3: 12×18, 108 runs
    {
      size: [12, 18],
      anchorX: 3.857143,
      runs: [
        { y: 0, x: 0, w: 1, c: '#1d120a' },
        { y: 0, x: 1, w: 1, c: '#1c120b' },
        { y: 0, x: 2, w: 1, c: '#1d130b' },
        { y: 0, x: 3, w: 1, c: '#1c120b' },
        { y: 0, x: 6, w: 1, c: '#1f150c' },
        { y: 0, x: 7, w: 1, c: '#1c130b' },
        { y: 0, x: 8, w: 1, c: '#1c120b' },
        { y: 1, x: 0, w: 1, c: '#1c120b' },
        { y: 1, x: 1, w: 1, c: '#3a2517' },
        { y: 1, x: 2, w: 1, c: '#372314' },
        { y: 1, x: 7, w: 1, c: '#3f2817' },
        { y: 1, x: 8, w: 1, c: '#3b2616' },
        { y: 2, x: 1, w: 1, c: '#392517' },
        { y: 2, x: 2, w: 1, c: '#694527' },
        { y: 2, x: 3, w: 1, c: '#37291f' },
        { y: 2, x: 6, w: 1, c: '#342113' },
        { y: 2, x: 7, w: 1, c: '#5c3d23' },
        { y: 3, x: 2, w: 1, c: '#683f21' },
        { y: 3, x: 3, w: 1, c: '#613f22' },
        { y: 3, x: 6, w: 1, c: '#322011' },
        { y: 3, x: 7, w: 1, c: '#623f24' },
        { y: 4, x: 2, w: 1, c: '#674022' },
        { y: 4, x: 3, w: 1, c: '#603e24' },
        { y: 4, x: 4, w: 1, c: '#402919' },
        { y: 4, x: 5, w: 1, c: '#3d2819' },
        { y: 4, x: 7, w: 1, c: '#603e24' },
        { y: 5, x: 2, w: 1, c: '#442b18' },
        { y: 5, x: 3, w: 1, c: '#5c3a22' },
        { y: 5, x: 4, w: 1, c: '#f5b177' },
        { y: 5, x: 5, w: 1, c: '#f6b27b' },
        { y: 5, x: 7, w: 1, c: '#fac68c' },
        { y: 5, x: 8, w: 1, c: '#523323' },
        { y: 6, x: 2, w: 1, c: '#1b2b47' },
        { y: 6, x: 3, w: 1, c: '#f0b582' },
        { y: 6, x: 4, w: 1, c: '#f9b57b' },
        { y: 6, x: 5, w: 1, c: '#f9b176' },
        { y: 6, x: 11, w: 1, c: '#4b494a' },
        { y: 7, x: 1, w: 1, c: '#1d2332' },
        { y: 7, x: 2, w: 1, c: '#1f2d4e' },
        { y: 7, x: 3, w: 1, c: '#f6ae73' },
        { y: 7, x: 4, w: 1, c: '#15285b' },
        { y: 7, x: 5, w: 1, c: '#192e51' },
        { y: 7, x: 7, w: 1, c: '#757575' },
        { y: 7, x: 8, w: 1, c: '#787778' },
        { y: 7, x: 9, w: 1, c: '#717070' },
        { y: 7, x: 10, w: 1, c: '#7c7b7b' },
        { y: 8, x: 1, w: 1, c: '#1c2b52' },
        { y: 8, x: 2, w: 1, c: '#1f2f55' },
        { y: 8, x: 3, w: 1, c: '#1b2a4c' },
        { y: 8, x: 4, w: 1, c: '#1c2a4a' },
        { y: 8, x: 5, w: 1, c: '#202e50' },
        { y: 8, x: 6, w: 1, c: '#202f53' },
        { y: 8, x: 7, w: 1, c: '#142340' },
        { y: 9, x: 1, w: 1, c: '#1c2c4d' },
        { y: 9, x: 2, w: 1, c: '#1e2c4e' },
        { y: 9, x: 3, w: 1, c: '#1f2e50' },
        { y: 9, x: 4, w: 1, c: '#202e50' },
        { y: 9, x: 5, w: 2, c: '#1e2c4c' },
        { y: 9, x: 7, w: 1, c: '#203259' },
        { y: 10, x: 2, w: 1, c: '#203158' },
        { y: 10, x: 3, w: 1, c: '#1e2c4c' },
        { y: 10, x: 4, w: 1, c: '#1f2c4b' },
        { y: 10, x: 5, w: 1, c: '#2c2d41' },
        { y: 10, x: 6, w: 1, c: '#1c2a4b' },
        { y: 11, x: 2, w: 1, c: '#472714' },
        { y: 11, x: 3, w: 1, c: '#c3864a' },
        { y: 11, x: 4, w: 1, c: '#f6b379' },
        { y: 11, x: 5, w: 1, c: '#f6b376' },
        { y: 11, x: 6, w: 1, c: '#f6b37d' },
        { y: 11, x: 7, w: 1, c: '#f1a46a' },
        { y: 12, x: 2, w: 1, c: '#472514' },
        { y: 12, x: 3, w: 1, c: '#b0784c' },
        { y: 12, x: 4, w: 1, c: '#f9b982' },
        { y: 12, x: 5, w: 1, c: '#f8b984' },
        { y: 12, x: 6, w: 1, c: '#f4ad7c' },
        { y: 12, x: 7, w: 1, c: '#fdb77d' },
        { y: 13, x: 1, w: 1, c: '#492813' },
        { y: 13, x: 2, w: 1, c: '#fccc90' },
        { y: 13, x: 3, w: 1, c: '#77472b' },
        { y: 13, x: 4, w: 1, c: '#3b1f11' },
        { y: 13, x: 5, w: 1, c: '#ffffff' },
        { y: 13, x: 7, w: 1, c: '#f9b97c' },
        { y: 14, x: 1, w: 1, c: '#492a16' },
        { y: 14, x: 2, w: 1, c: '#482814' },
        { y: 14, x: 3, w: 1, c: '#5f3319' },
        { y: 14, x: 4, w: 1, c: '#592a11' },
        { y: 14, x: 5, w: 1, c: '#f4aa6b' },
        { y: 14, x: 6, w: 1, c: '#f9bb7f' },
        { y: 14, x: 7, w: 1, c: '#fbc68a' },
        { y: 15, x: 1, w: 1, c: '#713c20' },
        { y: 15, x: 2, w: 1, c: '#713c1c' },
        { y: 15, x: 3, w: 1, c: '#703a1c' },
        { y: 15, x: 4, w: 1, c: '#6e381b' },
        { y: 15, x: 5, w: 1, c: '#713a1a' },
        { y: 15, x: 6, w: 1, c: '#6d371a' },
        { y: 15, x: 7, w: 1, c: '#6d371c' },
        { y: 15, x: 8, w: 1, c: '#6a381d' },
        { y: 16, x: 2, w: 1, c: '#5d331c' },
        { y: 16, x: 3, w: 1, c: '#733a1c' },
        { y: 16, x: 4, w: 1, c: '#6f391b' },
        { y: 16, x: 5, w: 1, c: '#703a1b' },
        { y: 16, x: 6, w: 1, c: '#6f3a1a' },
        { y: 16, x: 7, w: 1, c: '#6c381c' },
        { y: 16, x: 8, w: 1, c: '#6d381d' },
        { y: 17, x: 4, w: 1, c: '#6f391b' },
        { y: 17, x: 5, w: 1, c: '#6c371b' },
        { y: 17, x: 6, w: 1, c: '#6e391c' },
        { y: 17, x: 7, w: 1, c: '#773c1c' },
      ],
    },
    // idle frame 4: 10×18, 105 runs
    {
      size: [10, 18],
      anchorX: 3.857143,
      runs: [
        { y: 0, x: 0, w: 1, c: '#1c120a' },
        { y: 0, x: 1, w: 1, c: '#1a110a' },
        { y: 0, x: 2, w: 1, c: '#1d140c' },
        { y: 0, x: 3, w: 1, c: '#1c120a' },
        { y: 0, x: 6, w: 1, c: '#1f140c' },
        { y: 0, x: 7, w: 1, c: '#1b120b' },
        { y: 0, x: 8, w: 1, c: '#1c120b' },
        { y: 1, x: 0, w: 1, c: '#1d130b' },
        { y: 1, x: 1, w: 1, c: '#412918' },
        { y: 1, x: 2, w: 1, c: '#382315' },
        { y: 1, x: 7, w: 1, c: '#3e2717' },
        { y: 1, x: 8, w: 1, c: '#3b2616' },
        { y: 2, x: 1, w: 1, c: '#342315' },
        { y: 2, x: 2, w: 1, c: '#654124' },
        { y: 2, x: 6, w: 1, c: '#352114' },
        { y: 2, x: 7, w: 1, c: '#573721' },
        { y: 3, x: 2, w: 1, c: '#674125' },
        { y: 3, x: 3, w: 1, c: '#603e24' },
        { y: 3, x: 5, w: 1, c: '#322217' },
        { y: 3, x: 6, w: 1, c: '#674226' },
        { y: 3, x: 7, w: 1, c: '#643f23' },
        { y: 4, x: 2, w: 1, c: '#5d3b23' },
        { y: 4, x: 3, w: 1, c: '#623f23' },
        { y: 4, x: 4, w: 1, c: '#352015' },
        { y: 4, x: 5, w: 1, c: '#322419' },
        { y: 4, x: 7, w: 1, c: '#543923' },
        { y: 5, x: 2, w: 1, c: '#462d1a' },
        { y: 5, x: 3, w: 1, c: '#5c3a23' },
        { y: 5, x: 4, w: 1, c: '#f5af75' },
        { y: 5, x: 5, w: 1, c: '#f1b17c' },
        { y: 5, x: 7, w: 1, c: '#bd7f48' },
        { y: 5, x: 8, w: 1, c: '#422b20' },
        { y: 6, x: 2, w: 1, c: '#182846' },
        { y: 6, x: 3, w: 1, c: '#f2af7d' },
        { y: 6, x: 4, w: 1, c: '#fab076' },
        { y: 6, x: 5, w: 1, c: '#f8b67e' },
        { y: 7, x: 1, w: 1, c: '#17202f' },
        { y: 7, x: 2, w: 1, c: '#202f51' },
        { y: 7, x: 3, w: 1, c: '#f8b47d' },
        { y: 7, x: 4, w: 1, c: '#213251' },
        { y: 7, x: 5, w: 1, c: '#192a48' },
        { y: 7, x: 7, w: 1, c: '#747575' },
        { y: 7, x: 8, w: 1, c: '#747372' },
        { y: 7, x: 9, w: 1, c: '#716e6e' },
        { y: 8, x: 1, w: 1, c: '#17243d' },
        { y: 8, x: 2, w: 1, c: '#22335a' },
        { y: 8, x: 3, w: 1, c: '#1d2b4b' },
        { y: 8, x: 4, w: 1, c: '#1f2e52' },
        { y: 8, x: 5, w: 1, c: '#1f2e4f' },
        { y: 8, x: 6, w: 1, c: '#1f2f50' },
        { y: 8, x: 7, w: 1, c: '#191e2a' },
        { y: 9, x: 1, w: 1, c: '#192741' },
        { y: 9, x: 2, w: 1, c: '#202e50' },
        { y: 9, x: 3, w: 1, c: '#213051' },
        { y: 9, x: 4, w: 1, c: '#1f2d4f' },
        { y: 9, x: 5, w: 1, c: '#1f2d50' },
        { y: 9, x: 6, w: 1, c: '#213052' },
        { y: 9, x: 7, w: 1, c: '#222737' },
        { y: 10, x: 2, w: 1, c: '#1f2f52' },
        { y: 10, x: 3, w: 1, c: '#1f2d4f' },
        { y: 10, x: 5, w: 1, c: '#252f49' },
        { y: 10, x: 6, w: 1, c: '#1d2d4b' },
        { y: 11, x: 2, w: 1, c: '#472411' },
        { y: 11, x: 3, w: 1, c: '#f9bd77' },
        { y: 11, x: 4, w: 1, c: '#f6b278' },
        { y: 11, x: 5, w: 1, c: '#f6b37b' },
        { y: 11, x: 6, w: 1, c: '#f6b27b' },
        { y: 11, x: 7, w: 1, c: '#7e5940' },
        { y: 12, x: 2, w: 1, c: '#512617' },
        { y: 12, x: 3, w: 1, c: '#f6b274' },
        { y: 12, x: 4, w: 1, c: '#fbc592' },
        { y: 12, x: 5, w: 1, c: '#e7a677' },
        { y: 12, x: 6, w: 1, c: '#e19f74' },
        { y: 12, x: 7, w: 1, c: '#746151' },
        { y: 13, x: 1, w: 1, c: '#482714' },
        { y: 13, x: 2, w: 1, c: '#f8bb81' },
        { y: 13, x: 3, w: 1, c: '#3c1e0f' },
        { y: 13, x: 4, w: 1, c: '#f4f2f2' },
        { y: 13, x: 5, w: 1, c: '#656265' },
        { y: 13, x: 7, w: 1, c: '#71604b' },
        { y: 14, x: 1, w: 1, c: '#4b2814' },
        { y: 14, x: 2, w: 1, c: '#442513' },
        { y: 14, x: 3, w: 1, c: '#6d381b' },
        { y: 14, x: 4, w: 1, c: '#d49362' },
        { y: 14, x: 5, w: 1, c: '#fabb83' },
        { y: 14, x: 6, w: 1, c: '#f9bf88' },
        { y: 14, x: 7, w: 1, c: '#7c5d42' },
        { y: 15, x: 1, w: 1, c: '#6b371e' },
        { y: 15, x: 2, w: 1, c: '#6e391a' },
        { y: 15, x: 3, w: 1, c: '#6f381c' },
        { y: 15, x: 4, w: 1, c: '#733b1c' },
        { y: 15, x: 5, w: 1, c: '#723a1b' },
        { y: 15, x: 6, w: 1, c: '#723a1c' },
        { y: 15, x: 7, w: 1, c: '#713a1c' },
        { y: 15, x: 8, w: 1, c: '#47291c' },
        { y: 16, x: 2, w: 1, c: '#71391c' },
        { y: 16, x: 3, w: 1, c: '#6f391b' },
        { y: 16, x: 4, w: 1, c: '#70391b' },
        { y: 16, x: 5, w: 1, c: '#723b1b' },
        { y: 16, x: 6, w: 2, c: '#6f391b' },
        { y: 16, x: 8, w: 1, c: '#4b2d1f' },
        { y: 17, x: 4, w: 1, c: '#6f381a' },
        { y: 17, x: 5, w: 1, c: '#6f391b' },
        { y: 17, x: 6, w: 1, c: '#6f3a1c' },
        { y: 17, x: 7, w: 1, c: '#422c1d' },
      ],
    },
  ],
  aim: [
    // aim frame 1: 17×17, 115 runs
    {
      size: [17, 17],
      anchorX: 5.6,
      runs: [
        { y: 0, x: 0, w: 1, c: '#1d130b' },
        { y: 0, x: 1, w: 1, c: '#1c120b' },
        { y: 0, x: 8, w: 1, c: '#20150d' },
        { y: 0, x: 9, w: 1, c: '#1a120a' },
        { y: 0, x: 10, w: 1, c: '#1f150c' },
        { y: 1, x: 0, w: 1, c: '#1b120b' },
        { y: 1, x: 1, w: 1, c: '#3c2516' },
        { y: 1, x: 2, w: 1, c: '#20160d' },
        { y: 1, x: 9, w: 1, c: '#3c2816' },
        { y: 1, x: 10, w: 1, c: '#3d2514' },
        { y: 2, x: 1, w: 1, c: '#684125' },
        { y: 2, x: 2, w: 1, c: '#5f3c21' },
        { y: 2, x: 3, w: 1, c: '#2e1e13' },
        { y: 2, x: 8, w: 1, c: '#311f12' },
        { y: 2, x: 9, w: 1, c: '#5a3c24' },
        { y: 3, x: 2, w: 1, c: '#623e23' },
        { y: 3, x: 3, w: 1, c: '#654025' },
        { y: 3, x: 4, w: 1, c: '#342315' },
        { y: 3, x: 7, w: 1, c: '#2f2015' },
        { y: 3, x: 8, w: 1, c: '#664024' },
        { y: 3, x: 9, w: 1, c: '#5b3c24' },
        { y: 4, x: 3, w: 1, c: '#623d22' },
        { y: 4, x: 4, w: 1, c: '#613d22' },
        { y: 4, x: 5, w: 1, c: '#4d301c' },
        { y: 4, x: 6, w: 1, c: '#322115' },
        { y: 4, x: 7, w: 1, c: '#633f22' },
        { y: 4, x: 8, w: 1, c: '#5f3d25' },
        { y: 5, x: 3, w: 1, c: '#382517' },
        { y: 5, x: 4, w: 1, c: '#392517' },
        { y: 5, x: 5, w: 1, c: '#382416' },
        { y: 5, x: 6, w: 1, c: '#3a2616' },
        { y: 5, x: 7, w: 1, c: '#3c2718' },
        { y: 6, x: 3, w: 1, c: '#1e2e53' },
        { y: 6, x: 4, w: 1, c: '#1e2e52' },
        { y: 6, x: 5, w: 1, c: '#1d2d4f' },
        { y: 6, x: 6, w: 1, c: '#1f2e4f' },
        { y: 6, x: 7, w: 1, c: '#233152' },
        { y: 6, x: 8, w: 1, c: '#151d29' },
        { y: 7, x: 3, w: 1, c: '#1d2c4e' },
        { y: 7, x: 4, w: 1, c: '#1e2c4f' },
        { y: 7, x: 5, w: 1, c: '#131b2c' },
        { y: 7, x: 6, w: 1, c: '#141f30' },
        { y: 7, x: 7, w: 1, c: '#121d2c' },
        { y: 7, x: 8, w: 1, c: '#121c2a' },
        { y: 7, x: 9, w: 1, c: '#131c28' },
        { y: 7, x: 10, w: 1, c: '#221912' },
        { y: 8, x: 3, w: 1, c: '#152234' },
        { y: 8, x: 4, w: 1, c: '#202f56' },
        { y: 8, x: 5, w: 1, c: '#1d2d4f' },
        { y: 8, x: 6, w: 1, c: '#1d2c4d' },
        { y: 8, x: 7, w: 1, c: '#1c2b4e' },
        { y: 8, x: 8, w: 1, c: '#1d2d4f' },
        { y: 8, x: 9, w: 1, c: '#1e2f53' },
        { y: 8, x: 10, w: 1, c: '#fab77b' },
        { y: 8, x: 12, w: 1, c: '#fbca94' },
        { y: 8, x: 13, w: 1, c: '#523525' },
        { y: 9, x: 3, w: 1, c: '#162235' },
        { y: 9, x: 4, w: 1, c: '#1d2b50' },
        { y: 9, x: 5, w: 1, c: '#1e2d51' },
        { y: 9, x: 6, w: 1, c: '#1c2c4f' },
        { y: 9, x: 7, w: 1, c: '#1c2b4d' },
        { y: 9, x: 8, w: 1, c: '#1d2a47' },
        { y: 9, x: 9, w: 1, c: '#fab77a' },
        { y: 9, x: 10, w: 1, c: '#f9ba81' },
        { y: 10, x: 3, w: 1, c: '#382619' },
        { y: 10, x: 4, w: 1, c: '#d69a63' },
        { y: 10, x: 5, w: 1, c: '#f8b67a' },
        { y: 10, x: 6, w: 1, c: '#f9b67b' },
        { y: 10, x: 7, w: 1, c: '#f8b57a' },
        { y: 10, x: 8, w: 1, c: '#6a4f42' },
        { y: 10, x: 12, w: 1, c: '#777575' },
        { y: 10, x: 13, w: 1, c: '#7b7b7b' },
        { y: 10, x: 14, w: 1, c: '#797878' },
        { y: 10, x: 15, w: 1, c: '#7c7b7b' },
        { y: 10, x: 16, w: 1, c: '#4b4b4a' },
        { y: 11, x: 2, w: 1, c: '#492716' },
        { y: 11, x: 3, w: 1, c: '#efb37b' },
        { y: 11, x: 4, w: 1, c: '#5c331b' },
        { y: 11, x: 5, w: 1, c: '#5b3c30' },
        { y: 11, x: 6, w: 1, c: '#93968c' },
        { y: 11, x: 8, w: 1, c: '#674f3b' },
        { y: 12, x: 2, w: 1, c: '#452616' },
        { y: 12, x: 3, w: 1, c: '#44210c' },
        { y: 12, x: 4, w: 1, c: '#723a1b' },
        { y: 12, x: 5, w: 1, c: '#5a1f09' },
        { y: 12, x: 6, w: 1, c: '#fbb270' },
        { y: 12, x: 7, w: 1, c: '#fdc788' },
        { y: 12, x: 8, w: 1, c: '#6c5541' },
        { y: 13, x: 2, w: 1, c: '#78401d' },
        { y: 13, x: 3, w: 1, c: '#69371b' },
        { y: 13, x: 4, w: 1, c: '#693519' },
        { y: 13, x: 5, w: 1, c: '#703a1b' },
        { y: 13, x: 6, w: 1, c: '#7e4422' },
        { y: 13, x: 7, w: 1, c: '#6d391e' },
        { y: 13, x: 8, w: 1, c: '#724121' },
        { y: 13, x: 9, w: 1, c: '#5a351f' },
        { y: 14, x: 2, w: 1, c: '#332721' },
        { y: 14, x: 3, w: 1, c: '#5a331b' },
        { y: 14, x: 4, w: 1, c: '#6f391b' },
        { y: 14, x: 5, w: 1, c: '#6d3719' },
        { y: 14, x: 6, w: 1, c: '#6c361a' },
        { y: 14, x: 7, w: 1, c: '#713a1b' },
        { y: 14, x: 8, w: 1, c: '#6d371b' },
        { y: 14, x: 9, w: 1, c: '#5b3019' },
        { y: 15, x: 3, w: 1, c: '#4b2d17' },
        { y: 15, x: 4, w: 1, c: '#65341b' },
        { y: 15, x: 5, w: 1, c: '#6d381a' },
        { y: 15, x: 6, w: 1, c: '#6e381a' },
        { y: 15, x: 7, w: 1, c: '#6a361a' },
        { y: 15, x: 8, w: 1, c: '#73381a' },
        { y: 15, x: 9, w: 1, c: '#5b351d' },
        { y: 16, x: 5, w: 1, c: '#733b1b' },
        { y: 16, x: 6, w: 1, c: '#733a1b' },
        { y: 16, x: 7, w: 1, c: '#71391a' },
        { y: 16, x: 8, w: 1, c: '#62361c' },
      ],
    },
    // aim frame 2: 16×17, 100 runs
    {
      size: [16, 17],
      anchorX: 1.0,
      runs: [
        { y: 0, x: 0, w: 1, c: '#1c130b' },
        { y: 0, x: 1, w: 1, c: '#1a110a' },
        { y: 0, x: 2, w: 1, c: '#1c130c' },
        { y: 1, x: 1, w: 1, c: '#3a2313' },
        { y: 1, x: 2, w: 1, c: '#2b1b10' },
        { y: 1, x: 7, w: 1, c: '#20160d' },
        { y: 1, x: 8, w: 1, c: '#3d2817' },
        { y: 1, x: 9, w: 1, c: '#3b2617' },
        { y: 2, x: 1, w: 1, c: '#684124' },
        { y: 2, x: 2, w: 1, c: '#5e3d22' },
        { y: 2, x: 3, w: 1, c: '#3c2819' },
        { y: 2, x: 7, w: 1, c: '#3b2615' },
        { y: 2, x: 8, w: 1, c: '#644024' },
        { y: 3, x: 2, w: 1, c: '#644124' },
        { y: 3, x: 3, w: 1, c: '#5f3d22' },
        { y: 3, x: 4, w: 1, c: '#372417' },
        { y: 3, x: 6, w: 1, c: '#362415' },
        { y: 3, x: 7, w: 1, c: '#613e22' },
        { y: 3, x: 8, w: 1, c: '#654024' },
        { y: 4, x: 3, w: 1, c: '#644023' },
        { y: 4, x: 4, w: 1, c: '#633f24' },
        { y: 4, x: 5, w: 1, c: '#362315' },
        { y: 4, x: 6, w: 1, c: '#623e22' },
        { y: 4, x: 7, w: 1, c: '#623f22' },
        { y: 5, x: 3, w: 1, c: '#362315' },
        { y: 5, x: 4, w: 1, c: '#382516' },
        { y: 5, x: 5, w: 1, c: '#3a2617' },
        { y: 5, x: 6, w: 1, c: '#422c1a' },
        { y: 6, x: 3, w: 2, c: '#1f2f52' },
        { y: 6, x: 5, w: 1, c: '#1f2e4e' },
        { y: 6, x: 6, w: 1, c: '#1e2e51' },
        { y: 7, x: 3, w: 1, c: '#1f2e4f' },
        { y: 7, x: 4, w: 1, c: '#1f2e50' },
        { y: 7, x: 5, w: 1, c: '#172134' },
        { y: 7, x: 6, w: 1, c: '#141e2f' },
        { y: 7, x: 7, w: 1, c: '#131d2a' },
        { y: 7, x: 8, w: 1, c: '#131b29' },
        { y: 7, x: 9, w: 1, c: '#201710' },
        { y: 8, x: 3, w: 1, c: '#162134' },
        { y: 8, x: 4, w: 1, c: '#1e2e51' },
        { y: 8, x: 5, w: 1, c: '#1e2d4f' },
        { y: 8, x: 6, w: 1, c: '#1c2b4d' },
        { y: 8, x: 7, w: 1, c: '#1d2d4f' },
        { y: 8, x: 8, w: 1, c: '#1f2e52' },
        { y: 8, x: 9, w: 1, c: '#f8ba7f' },
        { y: 8, x: 10, w: 1, c: '#f6b77b' },
        { y: 8, x: 11, w: 1, c: '#f7c288' },
        { y: 8, x: 12, w: 1, c: '#543724' },
        { y: 9, x: 3, w: 1, c: '#131e2e' },
        { y: 9, x: 4, w: 2, c: '#1d2c4f' },
        { y: 9, x: 6, w: 1, c: '#1c2d52' },
        { y: 9, x: 7, w: 1, c: '#1d2c4f' },
        { y: 9, x: 8, w: 1, c: '#f6b072' },
        { y: 9, x: 9, w: 1, c: '#f7b379' },
        { y: 9, x: 10, w: 1, c: '#f1af73' },
        { y: 10, x: 3, w: 1, c: '#3f2212' },
        { y: 10, x: 4, w: 1, c: '#fab87d' },
        { y: 10, x: 5, w: 1, c: '#f9b479' },
        { y: 10, x: 6, w: 1, c: '#f9b77c' },
        { y: 10, x: 7, w: 1, c: '#f8ab6f' },
        { y: 10, x: 11, w: 1, c: '#737272' },
        { y: 10, x: 12, w: 1, c: '#767676' },
        { y: 10, x: 13, w: 1, c: '#727271' },
        { y: 10, x: 14, w: 1, c: '#737372' },
        { y: 10, x: 15, w: 1, c: '#4e4d4d' },
        { y: 11, x: 2, w: 1, c: '#472312' },
        { y: 11, x: 3, w: 1, c: '#f5bc8c' },
        { y: 11, x: 4, w: 1, c: '#4f2b15' },
        { y: 11, x: 5, w: 1, c: '#f5f2f0' },
        { y: 11, x: 7, w: 1, c: '#f8bf88' },
        { y: 12, x: 2, w: 1, c: '#4e2a14' },
        { y: 12, x: 3, w: 1, c: '#371a0b' },
        { y: 12, x: 4, w: 1, c: '#753d1e' },
        { y: 12, x: 5, w: 1, c: '#f0a062' },
        { y: 12, x: 6, w: 1, c: '#fdc687' },
        { y: 12, x: 7, w: 1, c: '#fac188' },
        { y: 13, x: 2, w: 1, c: '#64361c' },
        { y: 13, x: 3, w: 1, c: '#713c1c' },
        { y: 13, x: 4, w: 1, c: '#773d1c' },
        { y: 13, x: 5, w: 1, c: '#763e1e' },
        { y: 13, x: 6, w: 1, c: '#733c1e' },
        { y: 13, x: 7, w: 1, c: '#734020' },
        { y: 13, x: 8, w: 1, c: '#6a391c' },
        { y: 14, x: 2, w: 1, c: '#392b27' },
        { y: 14, x: 3, w: 1, c: '#6f381b' },
        { y: 14, x: 4, w: 1, c: '#71391a' },
        { y: 14, x: 5, w: 1, c: '#70391b' },
        { y: 14, x: 6, w: 1, c: '#723a1a' },
        { y: 14, x: 7, w: 1, c: '#6f381b' },
        { y: 14, x: 8, w: 1, c: '#6a361a' },
        { y: 15, x: 3, w: 1, c: '#643419' },
        { y: 15, x: 4, w: 1, c: '#70391a' },
        { y: 15, x: 5, w: 1, c: '#6f391a' },
        { y: 15, x: 6, w: 1, c: '#6c371a' },
        { y: 15, x: 7, w: 1, c: '#723a1a' },
        { y: 15, x: 8, w: 1, c: '#6c3816' },
        { y: 16, x: 4, w: 1, c: '#733a1e' },
        { y: 16, x: 5, w: 1, c: '#753d1c' },
        { y: 16, x: 6, w: 1, c: '#733a1a' },
        { y: 16, x: 7, w: 1, c: '#733919' },
      ],
    },
    // aim frame 3: 17×17, 112 runs
    {
      size: [17, 17],
      anchorX: 4.4,
      runs: [
        { y: 0, x: 0, w: 1, c: '#20140c' },
        { y: 0, x: 2, w: 1, c: '#1b110b' },
        { y: 0, x: 3, w: 1, c: '#1b120b' },
        { y: 0, x: 8, w: 1, c: '#1b130b' },
        { y: 0, x: 9, w: 1, c: '#1d130b' },
        { y: 1, x: 0, w: 1, c: '#1e140d' },
        { y: 1, x: 1, w: 1, c: '#412917' },
        { y: 1, x: 2, w: 1, c: '#261910' },
        { y: 1, x: 8, w: 1, c: '#1b130b' },
        { y: 1, x: 9, w: 1, c: '#382415' },
        { y: 1, x: 10, w: 1, c: '#362417' },
        { y: 2, x: 1, w: 1, c: '#684125' },
        { y: 2, x: 2, w: 1, c: '#644024' },
        { y: 2, x: 3, w: 1, c: '#4f3520' },
        { y: 2, x: 4, w: 1, c: '#36251a' },
        { y: 2, x: 8, w: 1, c: '#3c2613' },
        { y: 2, x: 9, w: 1, c: '#653f24' },
        { y: 3, x: 2, w: 1, c: '#694226' },
        { y: 3, x: 3, w: 1, c: '#603d23' },
        { y: 3, x: 4, w: 1, c: '#5a3b22' },
        { y: 3, x: 5, w: 1, c: '#2f241c' },
        { y: 3, x: 7, w: 1, c: '#392517' },
        { y: 3, x: 8, w: 1, c: '#5f3d22' },
        { y: 3, x: 9, w: 1, c: '#5f3d24' },
        { y: 4, x: 3, w: 1, c: '#664024' },
        { y: 4, x: 4, w: 1, c: '#613d23' },
        { y: 4, x: 5, w: 1, c: '#694326' },
        { y: 4, x: 6, w: 1, c: '#422a19' },
        { y: 4, x: 7, w: 1, c: '#644023' },
        { y: 4, x: 8, w: 1, c: '#5b3a21' },
        { y: 5, x: 3, w: 2, c: '#422a19' },
        { y: 5, x: 5, w: 1, c: '#442c1b' },
        { y: 5, x: 6, w: 1, c: '#392516' },
        { y: 5, x: 7, w: 1, c: '#462e1b' },
        { y: 6, x: 3, w: 1, c: '#203056' },
        { y: 6, x: 4, w: 1, c: '#1e2f52' },
        { y: 6, x: 5, w: 1, c: '#1f2d4e' },
        { y: 6, x: 6, w: 1, c: '#1e2d51' },
        { y: 6, x: 7, w: 1, c: '#1c2949' },
        { y: 7, x: 3, w: 1, c: '#1f2f51' },
        { y: 7, x: 4, w: 1, c: '#1e2e4f' },
        { y: 7, x: 5, w: 1, c: '#1d2d4c' },
        { y: 7, x: 6, w: 1, c: '#18243a' },
        { y: 7, x: 7, w: 1, c: '#131c2c' },
        { y: 7, x: 8, w: 1, c: '#131d2a' },
        { y: 7, x: 9, w: 1, c: '#121b27' },
        { y: 7, x: 10, w: 1, c: '#1f160e' },
        { y: 8, x: 3, w: 1, c: '#152133' },
        { y: 8, x: 4, w: 1, c: '#203054' },
        { y: 8, x: 5, w: 1, c: '#1e2c4d' },
        { y: 8, x: 6, w: 1, c: '#1c2c4d' },
        { y: 8, x: 7, w: 1, c: '#1c2c4f' },
        { y: 8, x: 8, w: 1, c: '#1c2b4d' },
        { y: 8, x: 9, w: 1, c: '#1d2f52' },
        { y: 8, x: 10, w: 1, c: '#fab476' },
        { y: 8, x: 11, w: 1, c: '#fdc07e' },
        { y: 8, x: 12, w: 1, c: '#fec483' },
        { y: 8, x: 13, w: 1, c: '#593927' },
        { y: 9, x: 3, w: 1, c: '#131f32' },
        { y: 9, x: 4, w: 1, c: '#1e2d4e' },
        { y: 9, x: 5, w: 1, c: '#1d2d50' },
        { y: 9, x: 6, w: 1, c: '#1d2b4b' },
        { y: 9, x: 7, w: 1, c: '#1e2d52' },
        { y: 9, x: 8, w: 1, c: '#1c2c4c' },
        { y: 9, x: 9, w: 1, c: '#f7b274' },
        { y: 9, x: 10, w: 1, c: '#f8b980' },
        { y: 9, x: 11, w: 1, c: '#f1af6d' },
        { y: 10, x: 4, w: 1, c: '#341a13' },
        { y: 10, x: 5, w: 1, c: '#f9b87f' },
        { y: 10, x: 6, w: 1, c: '#f8b47a' },
        { y: 10, x: 7, w: 1, c: '#f6b477' },
        { y: 10, x: 8, w: 1, c: '#faa86a' },
        { y: 10, x: 12, w: 1, c: '#757373' },
        { y: 10, x: 13, w: 1, c: '#737271' },
        { y: 10, x: 14, w: 1, c: '#777776' },
        { y: 10, x: 15, w: 1, c: '#737271' },
        { y: 10, x: 16, w: 1, c: '#4b4a49' },
        { y: 11, x: 3, w: 1, c: '#35160b' },
        { y: 11, x: 4, w: 1, c: '#fbc789' },
        { y: 11, x: 5, w: 1, c: '#4a2813' },
        { y: 11, x: 6, w: 1, c: '#fbfcfb' },
        { y: 11, x: 8, w: 1, c: '#fdc78c' },
        { y: 12, x: 3, w: 1, c: '#472715' },
        { y: 12, x: 4, w: 1, c: '#3a1f11' },
        { y: 12, x: 5, w: 1, c: '#713b1e' },
        { y: 12, x: 6, w: 1, c: '#fbab6a' },
        { y: 12, x: 7, w: 1, c: '#fcc27e' },
        { y: 12, x: 8, w: 1, c: '#fcbf82' },
        { y: 13, x: 3, w: 1, c: '#703c1c' },
        { y: 13, x: 4, w: 1, c: '#6d3b1c' },
        { y: 13, x: 5, w: 1, c: '#6c371c' },
        { y: 13, x: 6, w: 1, c: '#69371d' },
        { y: 13, x: 7, w: 1, c: '#6f3d1f' },
        { y: 13, x: 8, w: 1, c: '#763f23' },
        { y: 13, x: 9, w: 1, c: '#6c391c' },
        { y: 14, x: 3, w: 1, c: '#2e231e' },
        { y: 14, x: 4, w: 1, c: '#6e381b' },
        { y: 14, x: 5, w: 1, c: '#70391b' },
        { y: 14, x: 6, w: 1, c: '#733c1c' },
        { y: 14, x: 7, w: 1, c: '#723a1b' },
        { y: 14, x: 8, w: 1, c: '#6f391c' },
        { y: 14, x: 9, w: 1, c: '#6c371c' },
        { y: 15, x: 4, w: 1, c: '#6d3a1c' },
        { y: 15, x: 5, w: 1, c: '#713a1b' },
        { y: 15, x: 6, w: 1, c: '#6d371b' },
        { y: 15, x: 7, w: 1, c: '#703a1b' },
        { y: 15, x: 8, w: 1, c: '#723a1a' },
        { y: 15, x: 9, w: 1, c: '#6a3617' },
        { y: 16, x: 5, w: 1, c: '#743b1d' },
        { y: 16, x: 6, w: 1, c: '#6f391c' },
        { y: 16, x: 7, w: 1, c: '#763b1c' },
        { y: 16, x: 8, w: 1, c: '#74391b' },
      ],
    },
    // aim frame 4: 17×17, 112 runs
    {
      size: [17, 17],
      anchorX: 5.0,
      runs: [
        { y: 0, x: 0, w: 1, c: '#1f140d' },
        { y: 0, x: 1, w: 1, c: '#1a120a' },
        { y: 0, x: 9, w: 1, c: '#1f150d' },
        { y: 0, x: 10, w: 1, c: '#1e150d' },
        { y: 1, x: 0, w: 1, c: '#1c130c' },
        { y: 1, x: 1, w: 1, c: '#3f2715' },
        { y: 1, x: 2, w: 1, c: '#24170e' },
        { y: 1, x: 8, w: 1, c: '#1b130b' },
        { y: 1, x: 9, w: 1, c: '#3a2515' },
        { y: 1, x: 10, w: 1, c: '#3a2415' },
        { y: 2, x: 1, w: 1, c: '#694027' },
        { y: 2, x: 2, w: 1, c: '#633f24' },
        { y: 2, x: 3, w: 1, c: '#2b1c11' },
        { y: 2, x: 8, w: 1, c: '#392514' },
        { y: 2, x: 9, w: 1, c: '#684127' },
        { y: 3, x: 2, w: 1, c: '#633d21' },
        { y: 3, x: 3, w: 1, c: '#633f24' },
        { y: 3, x: 4, w: 1, c: '#50341f' },
        { y: 3, x: 7, w: 1, c: '#2f2115' },
        { y: 3, x: 8, w: 1, c: '#643f23' },
        { y: 3, x: 9, w: 1, c: '#674126' },
        { y: 4, x: 3, w: 1, c: '#6a4123' },
        { y: 4, x: 4, w: 1, c: '#623e23' },
        { y: 4, x: 5, w: 1, c: '#593920' },
        { y: 4, x: 6, w: 1, c: '#382416' },
        { y: 4, x: 7, w: 1, c: '#633f23' },
        { y: 4, x: 8, w: 1, c: '#643f22' },
        { y: 5, x: 3, w: 2, c: '#3a2517' },
        { y: 5, x: 5, w: 1, c: '#382517' },
        { y: 5, x: 6, w: 1, c: '#372415' },
        { y: 5, x: 7, w: 1, c: '#4b311e' },
        { y: 6, x: 3, w: 1, c: '#1f3054' },
        { y: 6, x: 4, w: 1, c: '#1f2f52' },
        { y: 6, x: 5, w: 1, c: '#202e51' },
        { y: 6, x: 6, w: 1, c: '#1f2e53' },
        { y: 6, x: 7, w: 1, c: '#1e3158' },
        { y: 7, x: 3, w: 1, c: '#1f2e52' },
        { y: 7, x: 4, w: 1, c: '#202f53' },
        { y: 7, x: 5, w: 1, c: '#16243e' },
        { y: 7, x: 6, w: 1, c: '#131d2d' },
        { y: 7, x: 7, w: 1, c: '#121c2c' },
        { y: 7, x: 8, w: 1, c: '#141d2a' },
        { y: 7, x: 9, w: 1, c: '#121b28' },
        { y: 7, x: 10, w: 1, c: '#221811' },
        { y: 8, x: 3, w: 1, c: '#152234' },
        { y: 8, x: 4, w: 1, c: '#1f3057' },
        { y: 8, x: 5, w: 1, c: '#1d2c50' },
        { y: 8, x: 6, w: 1, c: '#1d2c4f' },
        { y: 8, x: 7, w: 1, c: '#1c2b4e' },
        { y: 8, x: 8, w: 1, c: '#1c2b4d' },
        { y: 8, x: 9, w: 1, c: '#1e2e4f' },
        { y: 8, x: 10, w: 1, c: '#f9b375' },
        { y: 8, x: 11, w: 1, c: '#825737' },
        { y: 8, x: 12, w: 1, c: '#fcca8f' },
        { y: 8, x: 13, w: 1, c: '#4f3422' },
        { y: 9, x: 3, w: 1, c: '#152034' },
        { y: 9, x: 4, w: 1, c: '#1e2e53' },
        { y: 9, x: 5, w: 1, c: '#1d2c50' },
        { y: 9, x: 6, w: 1, c: '#1c2a4b' },
        { y: 9, x: 7, w: 1, c: '#1b2b4e' },
        { y: 9, x: 8, w: 1, c: '#1e2d51' },
        { y: 9, x: 9, w: 1, c: '#f4b076' },
        { y: 9, x: 10, w: 1, c: '#f6b77c' },
        { y: 9, x: 11, w: 1, c: '#b8815c' },
        { y: 9, x: 13, w: 1, c: '#43423f' },
        { y: 10, x: 4, w: 1, c: '#2c130f' },
        { y: 10, x: 5, w: 1, c: '#f7b67b' },
        { y: 10, x: 6, w: 1, c: '#f9b67c' },
        { y: 10, x: 7, w: 1, c: '#f8b273' },
        { y: 10, x: 8, w: 1, c: '#f4a96a' },
        { y: 10, x: 12, w: 1, c: '#7a7979' },
        { y: 10, x: 13, w: 1, c: '#737372' },
        { y: 10, x: 14, w: 1, c: '#818182' },
        { y: 10, x: 15, w: 1, c: '#797776' },
        { y: 10, x: 16, w: 1, c: '#4b4b4a' },
        { y: 11, x: 2, w: 1, c: '#2e231c' },
        { y: 11, x: 3, w: 1, c: '#3d1e0e' },
        { y: 11, x: 4, w: 1, c: '#ffc78a' },
        { y: 11, x: 5, w: 1, c: '#522e18' },
        { y: 11, x: 6, w: 1, c: '#f7f3f0' },
        { y: 11, x: 8, w: 1, c: '#ffd49d' },
        { y: 12, x: 3, w: 1, c: '#472713' },
        { y: 12, x: 4, w: 1, c: '#3a1e0e' },
        { y: 12, x: 5, w: 1, c: '#763d1d' },
        { y: 12, x: 6, w: 1, c: '#f79f5c' },
        { y: 12, x: 7, w: 1, c: '#fdc98a' },
        { y: 12, x: 8, w: 1, c: '#fbc48a' },
        { y: 13, x: 2, w: 1, c: '#34291e' },
        { y: 13, x: 3, w: 1, c: '#6d3a1c' },
        { y: 13, x: 4, w: 1, c: '#6a381b' },
        { y: 13, x: 5, w: 1, c: '#703a1c' },
        { y: 13, x: 6, w: 1, c: '#743d1e' },
        { y: 13, x: 7, w: 1, c: '#703c1e' },
        { y: 13, x: 8, w: 1, c: '#783e20' },
        { y: 13, x: 9, w: 1, c: '#66341a' },
        { y: 14, x: 3, w: 1, c: '#34241e' },
        { y: 14, x: 4, w: 1, c: '#70391b' },
        { y: 14, x: 5, w: 1, c: '#713a1b' },
        { y: 14, x: 6, w: 1, c: '#6f391b' },
        { y: 14, x: 7, w: 1, c: '#70391b' },
        { y: 14, x: 8, w: 1, c: '#6f3a1a' },
        { y: 14, x: 9, w: 1, c: '#73391d' },
        { y: 15, x: 4, w: 1, c: '#67371c' },
        { y: 15, x: 5, w: 1, c: '#6e391b' },
        { y: 15, x: 6, w: 1, c: '#6f391b' },
        { y: 15, x: 7, w: 1, c: '#6e381b' },
        { y: 15, x: 8, w: 1, c: '#713919' },
        { y: 15, x: 9, w: 1, c: '#6d3a18' },
        { y: 16, x: 5, w: 1, c: '#763b1b' },
        { y: 16, x: 6, w: 1, c: '#70381a' },
        { y: 16, x: 7, w: 1, c: '#763c1b' },
        { y: 16, x: 8, w: 1, c: '#773917' },
      ],
    },
  ],
  walk: [
    // walk frame 1: 6×16, 77 runs
    {
      size: [6, 16],
      anchorX: 2.5,
      runs: [
        { y: 0, x: 0, w: 1, c: '#23150a' },
        { y: 0, x: 1, w: 1, c: '#24160b' },
        { y: 0, x: 2, w: 1, c: '#23150a' },
        { y: 0, x: 3, w: 1, c: '#1f1108' },
        { y: 0, x: 4, w: 2, c: '#21140b' },
        { y: 1, x: 1, w: 1, c: '#3b2114' },
        { y: 1, x: 3, w: 1, c: '#2a180c' },
        { y: 1, x: 4, w: 1, c: '#361d09' },
        { y: 2, x: 1, w: 1, c: '#693c1d' },
        { y: 2, x: 2, w: 1, c: '#362418' },
        { y: 2, x: 3, w: 1, c: '#482813' },
        { y: 2, x: 4, w: 1, c: '#573720' },
        { y: 3, x: 1, w: 1, c: '#4c2810' },
        { y: 3, x: 2, w: 1, c: '#61391f' },
        { y: 3, x: 3, w: 1, c: '#52321b' },
        { y: 3, x: 4, w: 1, c: '#5c371d' },
        { y: 4, x: 0, w: 1, c: '#fcc38e' },
        { y: 4, x: 1, w: 1, c: '#f5ae70' },
        { y: 4, x: 2, w: 1, c: '#332616' },
        { y: 4, x: 3, w: 1, c: '#5d351b' },
        { y: 4, x: 4, w: 1, c: '#3e281a' },
        { y: 4, x: 5, w: 1, c: '#331500' },
        { y: 5, x: 0, w: 1, c: '#f6bf87' },
        { y: 5, x: 1, w: 1, c: '#f8b076' },
        { y: 5, x: 2, w: 1, c: '#1b2b42' },
        { y: 5, x: 3, w: 1, c: '#1d3050' },
        { y: 5, x: 4, w: 1, c: '#1d2a3d' },
        { y: 5, x: 5, w: 1, c: '#be7049' },
        { y: 6, x: 0, w: 1, c: '#f9c490' },
        { y: 6, x: 1, w: 1, c: '#f8ad76' },
        { y: 6, x: 2, w: 1, c: '#232c49' },
        { y: 6, x: 3, w: 1, c: '#202e53' },
        { y: 6, x: 4, w: 1, c: '#22344c' },
        { y: 7, x: 1, w: 1, c: '#362627' },
        { y: 7, x: 2, w: 1, c: '#1e2f4b' },
        { y: 7, x: 3, w: 1, c: '#202e51' },
        { y: 7, x: 4, w: 1, c: '#213057' },
        { y: 8, x: 0, w: 1, c: '#23314e' },
        { y: 8, x: 1, w: 1, c: '#222e54' },
        { y: 8, x: 2, w: 1, c: '#1f2e4d' },
        { y: 8, x: 3, w: 1, c: '#202d50' },
        { y: 8, x: 4, w: 1, c: '#243151' },
        { y: 9, x: 1, w: 1, c: '#202d50' },
        { y: 9, x: 2, w: 1, c: '#1f304c' },
        { y: 9, x: 4, w: 1, c: '#202739' },
        { y: 10, x: 1, w: 1, c: '#4e2b15' },
        { y: 10, x: 2, w: 1, c: '#fbb27d' },
        { y: 10, x: 3, w: 1, c: '#f9b378' },
        { y: 10, x: 4, w: 1, c: '#faaf78' },
        { y: 10, x: 5, w: 1, c: '#1c1209' },
        { y: 11, x: 0, w: 1, c: '#4d2d16' },
        { y: 11, x: 1, w: 1, c: '#f8b277' },
        { y: 11, x: 2, w: 1, c: '#382008' },
        { y: 11, x: 3, w: 1, c: '#f4f6f1' },
        { y: 11, x: 4, w: 1, c: '#120400' },
        { y: 11, x: 5, w: 1, c: '#190c06' },
        { y: 12, x: 0, w: 1, c: '#482a12' },
        { y: 12, x: 1, w: 1, c: '#4b2d15' },
        { y: 12, x: 2, w: 1, c: '#6f3917' },
        { y: 12, x: 3, w: 1, c: '#f7b17d' },
        { y: 12, x: 4, w: 1, c: '#fab071' },
        { y: 12, x: 5, w: 1, c: '#1a0d07' },
        { y: 13, x: 0, w: 1, c: '#733c15' },
        { y: 13, x: 1, w: 1, c: '#713d18' },
        { y: 13, x: 2, w: 1, c: '#71381b' },
        { y: 13, x: 3, w: 1, c: '#743b1d' },
        { y: 13, x: 4, w: 1, c: '#6e361b' },
        { y: 13, x: 5, w: 1, c: '#69351d' },
        { y: 14, x: 1, w: 1, c: '#713922' },
        { y: 14, x: 2, w: 1, c: '#753a1a' },
        { y: 14, x: 3, w: 1, c: '#733a1c' },
        { y: 14, x: 4, w: 1, c: '#753a1c' },
        { y: 14, x: 5, w: 1, c: '#733b1a' },
        { y: 15, x: 2, w: 1, c: '#733a1c' },
        { y: 15, x: 3, w: 1, c: '#743b1d' },
        { y: 15, x: 4, w: 1, c: '#733a1c' },
        { y: 15, x: 5, w: 1, c: '#321f19' },
      ],
    },
    // walk frame 2: 7×16, 78 runs
    {
      size: [7, 16],
      anchorX: 3.2,
      runs: [
        { y: 0, x: 0, w: 2, c: '#20130b' },
        { y: 0, x: 4, w: 1, c: '#26150d' },
        { y: 0, x: 5, w: 1, c: '#24160d' },
        { y: 0, x: 6, w: 1, c: '#20130b' },
        { y: 1, x: 0, w: 1, c: '#2e1c10' },
        { y: 1, x: 4, w: 1, c: '#65371d' },
        { y: 1, x: 5, w: 1, c: '#382214' },
        { y: 2, x: 0, w: 1, c: '#352116' },
        { y: 2, x: 1, w: 1, c: '#492912' },
        { y: 2, x: 2, w: 1, c: '#402514' },
        { y: 2, x: 3, w: 1, c: '#34261b' },
        { y: 2, x: 4, w: 1, c: '#663d21' },
        { y: 3, x: 1, w: 1, c: '#3d2616' },
        { y: 3, x: 2, w: 1, c: '#391e0d' },
        { y: 3, x: 3, w: 1, c: '#683b1a' },
        { y: 3, x: 4, w: 1, c: '#673e22' },
        { y: 4, x: 1, w: 1, c: '#2d2018' },
        { y: 4, x: 2, w: 1, c: '#633a1e' },
        { y: 4, x: 3, w: 1, c: '#683b1c' },
        { y: 4, x: 4, w: 1, c: '#301a0c' },
        { y: 5, x: 0, w: 1, c: '#feaf74' },
        { y: 5, x: 2, w: 1, c: '#1c2f4d' },
        { y: 5, x: 3, w: 1, c: '#1f3356' },
        { y: 5, x: 4, w: 1, c: '#142134' },
        { y: 5, x: 5, w: 1, c: '#240a00' },
        { y: 5, x: 6, w: 1, c: '#d1804b' },
        { y: 6, x: 0, w: 1, c: '#fbad6f' },
        { y: 6, x: 2, w: 2, c: '#202e51' },
        { y: 6, x: 4, w: 1, c: '#16253c' },
        { y: 6, x: 5, w: 1, c: '#c18058' },
        { y: 6, x: 6, w: 1, c: '#be7d53' },
        { y: 7, x: 0, w: 1, c: '#875530' },
        { y: 7, x: 1, w: 1, c: '#7f6451' },
        { y: 7, x: 2, w: 1, c: '#19283b' },
        { y: 7, x: 3, w: 1, c: '#1f2f51' },
        { y: 7, x: 4, w: 1, c: '#1e2d4c' },
        { y: 7, x: 5, w: 1, c: '#4f3e37' },
        { y: 8, x: 1, w: 1, c: '#223053' },
        { y: 8, x: 2, w: 1, c: '#21304f' },
        { y: 8, x: 3, w: 1, c: '#1e2d4e' },
        { y: 8, x: 4, w: 1, c: '#202d4f' },
        { y: 8, x: 5, w: 1, c: '#1d2530' },
        { y: 9, x: 1, w: 1, c: '#1c2834' },
        { y: 9, x: 2, w: 1, c: '#222d4b' },
        { y: 9, x: 3, w: 1, c: '#2a2d3e' },
        { y: 9, x: 4, w: 1, c: '#1a273a' },
        { y: 10, x: 1, w: 1, c: '#40281e' },
        { y: 10, x: 2, w: 1, c: '#fcc294' },
        { y: 10, x: 3, w: 1, c: '#fbb077' },
        { y: 10, x: 4, w: 1, c: '#f7af74' },
        { y: 10, x: 5, w: 1, c: '#f7ac73' },
        { y: 11, x: 0, w: 1, c: '#30231b' },
        { y: 11, x: 1, w: 1, c: '#daa573' },
        { y: 11, x: 2, w: 1, c: '#401400' },
        { y: 11, x: 3, w: 1, c: '#fdf9f8' },
        { y: 11, x: 5, w: 1, c: '#f1b97e' },
        { y: 12, x: 1, w: 1, c: '#4d2913' },
        { y: 12, x: 2, w: 1, c: '#723f22' },
        { y: 12, x: 3, w: 1, c: '#f0ac7b' },
        { y: 12, x: 4, w: 1, c: '#f3ae75' },
        { y: 12, x: 5, w: 1, c: '#fbb57a' },
        { y: 13, x: 0, w: 1, c: '#37231a' },
        { y: 13, x: 1, w: 1, c: '#7a3b18' },
        { y: 13, x: 2, w: 1, c: '#743a15' },
        { y: 13, x: 3, w: 1, c: '#74381c' },
        { y: 13, x: 4, w: 1, c: '#723e19' },
        { y: 13, x: 5, w: 1, c: '#6f3a1b' },
        { y: 13, x: 6, w: 1, c: '#78401b' },
        { y: 14, x: 1, w: 1, c: '#6a3c24' },
        { y: 14, x: 2, w: 1, c: '#703a18' },
        { y: 14, x: 3, w: 1, c: '#75381b' },
        { y: 14, x: 4, w: 1, c: '#743919' },
        { y: 14, x: 5, w: 1, c: '#753a1c' },
        { y: 14, x: 6, w: 1, c: '#713b19' },
        { y: 15, x: 2, w: 1, c: '#6f452d' },
        { y: 15, x: 3, w: 1, c: '#73371b' },
        { y: 15, x: 4, w: 1, c: '#72391c' },
        { y: 15, x: 5, w: 1, c: '#7b3c1d' },
      ],
    },
    // walk frame 3: 8×16, 76 runs
    {
      size: [8, 16],
      anchorX: 3.0,
      runs: [
        { y: 0, x: 0, w: 1, c: '#241a11' },
        { y: 0, x: 1, w: 1, c: '#1f1209' },
        { y: 0, x: 5, w: 1, c: '#23160d' },
        { y: 0, x: 6, w: 1, c: '#211509' },
        { y: 1, x: 0, w: 1, c: '#1e1108' },
        { y: 1, x: 1, w: 1, c: '#322014' },
        { y: 1, x: 5, w: 1, c: '#392912' },
        { y: 1, x: 6, w: 1, c: '#382113' },
        { y: 1, x: 7, w: 1, c: '#21140b' },
        { y: 2, x: 1, w: 1, c: '#462712' },
        { y: 2, x: 2, w: 1, c: '#462713' },
        { y: 2, x: 4, w: 1, c: '#6a3f1d' },
        { y: 2, x: 5, w: 1, c: '#644026' },
        { y: 3, x: 1, w: 1, c: '#2b2219' },
        { y: 3, x: 2, w: 1, c: '#422513' },
        { y: 3, x: 3, w: 1, c: '#614631' },
        { y: 3, x: 4, w: 1, c: '#6c3e1d' },
        { y: 3, x: 5, w: 1, c: '#231a13' },
        { y: 4, x: 2, w: 1, c: '#4d2c19' },
        { y: 4, x: 3, w: 1, c: '#6e3d1c' },
        { y: 4, x: 4, w: 1, c: '#684420' },
        { y: 5, x: 0, w: 1, c: '#fab480' },
        { y: 5, x: 2, w: 1, c: '#1e3152' },
        { y: 5, x: 3, w: 1, c: '#1e3350' },
        { y: 5, x: 4, w: 1, c: '#252e55' },
        { y: 5, x: 5, w: 1, c: '#1d2532' },
        { y: 6, x: 0, w: 1, c: '#f3ac6e' },
        { y: 6, x: 2, w: 1, c: '#223053' },
        { y: 6, x: 3, w: 1, c: '#202f50' },
        { y: 6, x: 4, w: 1, c: '#202d4f' },
        { y: 6, x: 5, w: 1, c: '#1c2230' },
        { y: 6, x: 7, w: 1, c: '#f4ad77' },
        { y: 7, x: 0, w: 1, c: '#7a5636' },
        { y: 7, x: 1, w: 1, c: '#946d4e' },
        { y: 7, x: 2, w: 1, c: '#1c283e' },
        { y: 7, x: 3, w: 1, c: '#202e51' },
        { y: 7, x: 4, w: 1, c: '#202b49' },
        { y: 7, x: 5, w: 1, c: '#16243f' },
        { y: 7, x: 6, w: 1, c: '#f8ab67' },
        { y: 7, x: 7, w: 1, c: '#56381c' },
        { y: 8, x: 1, w: 1, c: '#25315b' },
        { y: 8, x: 2, w: 1, c: '#213155' },
        { y: 8, x: 3, w: 1, c: '#222d4d' },
        { y: 8, x: 4, w: 1, c: '#1e2d4c' },
        { y: 8, x: 5, w: 1, c: '#212e4e' },
        { y: 9, x: 2, w: 1, c: '#1d2a3d' },
        { y: 9, x: 3, w: 1, c: '#1f2d50' },
        { y: 9, x: 5, w: 1, c: '#1d2434' },
        { y: 10, x: 2, w: 1, c: '#4d2d14' },
        { y: 10, x: 3, w: 1, c: '#fab478' },
        { y: 10, x: 4, w: 1, c: '#f9ae75' },
        { y: 10, x: 5, w: 1, c: '#fbaf75' },
        { y: 10, x: 6, w: 1, c: '#1b282e' },
        { y: 11, x: 1, w: 1, c: '#4b2b16' },
        { y: 11, x: 2, w: 1, c: '#f8b277' },
        { y: 11, x: 3, w: 1, c: '#4a240f' },
        { y: 11, x: 4, w: 1, c: '#f8f9f4' },
        { y: 12, x: 1, w: 1, c: '#472617' },
        { y: 12, x: 2, w: 1, c: '#4c2c17' },
        { y: 12, x: 3, w: 1, c: '#61381a' },
        { y: 12, x: 4, w: 1, c: '#f4a56d' },
        { y: 12, x: 5, w: 1, c: '#f9b47d' },
        { y: 13, x: 1, w: 1, c: '#733b1a' },
        { y: 13, x: 2, w: 1, c: '#6f3a1b' },
        { y: 13, x: 3, w: 1, c: '#733b1a' },
        { y: 13, x: 4, w: 1, c: '#743b1d' },
        { y: 13, x: 5, w: 1, c: '#6c341b' },
        { y: 13, x: 6, w: 1, c: '#7d3e1d' },
        { y: 14, x: 2, w: 1, c: '#70371c' },
        { y: 14, x: 3, w: 1, c: '#70371a' },
        { y: 14, x: 4, w: 1, c: '#72391b' },
        { y: 14, x: 5, w: 1, c: '#74391b' },
        { y: 14, x: 6, w: 1, c: '#75381b' },
        { y: 15, x: 3, w: 1, c: '#73381a' },
        { y: 15, x: 4, w: 1, c: '#6f3819' },
        { y: 15, x: 5, w: 1, c: '#773a1d' },
      ],
    },
    // walk frame 4: 8×16, 81 runs
    {
      size: [8, 16],
      anchorX: 2.333333,
      runs: [
        { y: 0, x: 0, w: 1, c: '#22130c' },
        { y: 0, x: 1, w: 1, c: '#24180c' },
        { y: 0, x: 6, w: 1, c: '#1f140e' },
        { y: 1, x: 0, w: 1, c: '#231508' },
        { y: 1, x: 1, w: 1, c: '#2f1f12' },
        { y: 1, x: 6, w: 1, c: '#22150c' },
        { y: 1, x: 7, w: 1, c: '#23150c' },
        { y: 2, x: 0, w: 1, c: '#1a1007' },
        { y: 2, x: 1, w: 1, c: '#431e03' },
        { y: 2, x: 2, w: 1, c: '#3f230e' },
        { y: 2, x: 5, w: 1, c: '#412613' },
        { y: 2, x: 6, w: 1, c: '#452a19' },
        { y: 2, x: 7, w: 1, c: '#2f1b10' },
        { y: 3, x: 1, w: 1, c: '#291e18' },
        { y: 3, x: 2, w: 1, c: '#694022' },
        { y: 3, x: 3, w: 1, c: '#664a32' },
        { y: 3, x: 4, w: 1, c: '#2e1a0f' },
        { y: 3, x: 5, w: 1, c: '#422716' },
        { y: 3, x: 6, w: 1, c: '#2c231c' },
        { y: 4, x: 2, w: 1, c: '#673c1c' },
        { y: 4, x: 3, w: 1, c: '#6c3f20' },
        { y: 4, x: 4, w: 1, c: '#55311b' },
        { y: 4, x: 5, w: 1, c: '#2a1d15' },
        { y: 5, x: 1, w: 1, c: '#6e462c' },
        { y: 5, x: 2, w: 1, c: '#25354f' },
        { y: 5, x: 3, w: 1, c: '#223249' },
        { y: 5, x: 4, w: 1, c: '#1f334e' },
        { y: 5, x: 6, w: 1, c: '#f8b37a' },
        { y: 5, x: 7, w: 1, c: '#f3a96c' },
        { y: 6, x: 1, w: 1, c: '#b97244' },
        { y: 6, x: 2, w: 1, c: '#1f2e4b' },
        { y: 6, x: 3, w: 1, c: '#223254' },
        { y: 6, x: 4, w: 1, c: '#223256' },
        { y: 6, x: 5, w: 1, c: '#624c34' },
        { y: 6, x: 6, w: 1, c: '#f8ad74' },
        { y: 6, x: 7, w: 1, c: '#f0aa6c' },
        { y: 7, x: 1, w: 1, c: '#754426' },
        { y: 7, x: 2, w: 1, c: '#1c3554' },
        { y: 7, x: 3, w: 1, c: '#202e51' },
        { y: 7, x: 4, w: 1, c: '#1a263e' },
        { y: 7, x: 5, w: 1, c: '#8e6f6a' },
        { y: 7, x: 6, w: 1, c: '#674426' },
        { y: 8, x: 2, w: 1, c: '#162636' },
        { y: 8, x: 3, w: 2, c: '#212f54' },
        { y: 8, x: 5, w: 1, c: '#1e2b4d' },
        { y: 9, x: 2, w: 1, c: '#1b2433' },
        { y: 9, x: 3, w: 1, c: '#202f56' },
        { y: 9, x: 4, w: 1, c: '#212e50' },
        { y: 9, x: 5, w: 1, c: '#202835' },
        { y: 10, x: 2, w: 1, c: '#442a1b' },
        { y: 10, x: 3, w: 1, c: '#f2b17b' },
        { y: 10, x: 4, w: 1, c: '#f9b079' },
        { y: 10, x: 5, w: 1, c: '#fbaf73' },
        { y: 10, x: 6, w: 1, c: '#f7ac73' },
        { y: 11, x: 1, w: 1, c: '#442a19' },
        { y: 11, x: 2, w: 1, c: '#fbbe87' },
        { y: 11, x: 3, w: 1, c: '#4a250a' },
        { y: 11, x: 4, w: 1, c: '#fbf7f4' },
        { y: 11, x: 6, w: 1, c: '#fdb57b' },
        { y: 12, x: 1, w: 1, c: '#432b1f' },
        { y: 12, x: 2, w: 1, c: '#4a2a13' },
        { y: 12, x: 3, w: 1, c: '#77411f' },
        { y: 12, x: 4, w: 1, c: '#eca36c' },
        { y: 12, x: 5, w: 1, c: '#fbb27d' },
        { y: 12, x: 6, w: 1, c: '#f7ac72' },
        { y: 13, x: 1, w: 1, c: '#6e3f2b' },
        { y: 13, x: 2, w: 1, c: '#733a1d' },
        { y: 13, x: 3, w: 1, c: '#723c1a' },
        { y: 13, x: 4, w: 1, c: '#793d1b' },
        { y: 13, x: 5, w: 1, c: '#703b1b' },
        { y: 13, x: 6, w: 1, c: '#6f3c21' },
        { y: 13, x: 7, w: 1, c: '#7e3a13' },
        { y: 14, x: 2, w: 1, c: '#773b19' },
        { y: 14, x: 3, w: 1, c: '#76391c' },
        { y: 14, x: 4, w: 2, c: '#71381a' },
        { y: 14, x: 6, w: 1, c: '#703b1b' },
        { y: 14, x: 7, w: 1, c: '#6a3a24' },
        { y: 15, x: 3, w: 1, c: '#6b381d' },
        { y: 15, x: 4, w: 1, c: '#72391b' },
        { y: 15, x: 5, w: 1, c: '#743919' },
        { y: 15, x: 6, w: 1, c: '#753917' },
      ],
    },
    // walk frame 5: 6×16, 69 runs
    {
      size: [6, 16],
      anchorX: 2.0,
      runs: [
        { y: 0, x: 0, w: 1, c: '#25170e' },
        { y: 0, x: 1, w: 1, c: '#23150c' },
        { y: 0, x: 2, w: 1, c: '#22140b' },
        { y: 0, x: 3, w: 1, c: '#1f120a' },
        { y: 0, x: 4, w: 1, c: '#211308' },
        { y: 1, x: 0, w: 1, c: '#342417' },
        { y: 1, x: 1, w: 1, c: '#42230f' },
        { y: 1, x: 2, w: 1, c: '#241309' },
        { y: 1, x: 3, w: 1, c: '#26180f' },
        { y: 2, x: 0, w: 1, c: '#63442f' },
        { y: 2, x: 1, w: 1, c: '#674023' },
        { y: 2, x: 2, w: 1, c: '#291403' },
        { y: 2, x: 3, w: 1, c: '#392315' },
        { y: 3, x: 0, w: 1, c: '#382c20' },
        { y: 3, x: 1, w: 1, c: '#633a1c' },
        { y: 3, x: 2, w: 1, c: '#624229' },
        { y: 3, x: 3, w: 1, c: '#472814' },
        { y: 4, x: 0, w: 1, c: '#e6c09b' },
        { y: 4, x: 1, w: 1, c: '#eead73' },
        { y: 4, x: 2, w: 1, c: '#261207' },
        { y: 4, x: 3, w: 1, c: '#492a16' },
        { y: 5, x: 0, w: 1, c: '#e1b590' },
        { y: 5, x: 1, w: 1, c: '#f9b272' },
        { y: 5, x: 2, w: 1, c: '#14192c' },
        { y: 5, x: 3, w: 1, c: '#1e2f4b' },
        { y: 6, x: 0, w: 1, c: '#e8c19a' },
        { y: 6, x: 1, w: 1, c: '#f4af78' },
        { y: 6, x: 2, w: 1, c: '#1f2d4a' },
        { y: 6, x: 3, w: 1, c: '#203054' },
        { y: 6, x: 4, w: 1, c: '#160805' },
        { y: 7, x: 1, w: 1, c: '#47342e' },
        { y: 7, x: 2, w: 1, c: '#262e53' },
        { y: 7, x: 3, w: 1, c: '#212f54' },
        { y: 8, x: 0, w: 1, c: '#273244' },
        { y: 8, x: 1, w: 1, c: '#1f2e55' },
        { y: 8, x: 2, w: 1, c: '#202f50' },
        { y: 8, x: 3, w: 1, c: '#212e50' },
        { y: 8, x: 4, w: 1, c: '#19253b' },
        { y: 9, x: 1, w: 1, c: '#1f304c' },
        { y: 9, x: 2, w: 1, c: '#242d4c' },
        { y: 9, x: 3, w: 1, c: '#21273d' },
        { y: 10, x: 1, w: 1, c: '#3f1000' },
        { y: 10, x: 2, w: 1, c: '#f9b177' },
        { y: 10, x: 3, w: 1, c: '#fbb379' },
        { y: 10, x: 4, w: 1, c: '#f8ad76' },
        { y: 11, x: 0, w: 1, c: '#542f12' },
        { y: 11, x: 1, w: 1, c: '#f9b47b' },
        { y: 11, x: 2, w: 1, c: '#2d120b' },
        { y: 11, x: 4, w: 1, c: '#f4b97d' },
        { y: 12, x: 0, w: 1, c: '#482718' },
        { y: 12, x: 1, w: 1, c: '#482311' },
        { y: 12, x: 2, w: 1, c: '#713513' },
        { y: 12, x: 3, w: 1, c: '#fab57e' },
        { y: 12, x: 4, w: 1, c: '#fcb774' },
        { y: 13, x: 0, w: 1, c: '#773b17' },
        { y: 13, x: 1, w: 1, c: '#70391a' },
        { y: 13, x: 2, w: 1, c: '#783c18' },
        { y: 13, x: 3, w: 1, c: '#6d3b1a' },
        { y: 13, x: 4, w: 1, c: '#70371a' },
        { y: 13, x: 5, w: 1, c: '#753a1c' },
        { y: 14, x: 1, w: 1, c: '#75391d' },
        { y: 14, x: 2, w: 1, c: '#71381a' },
        { y: 14, x: 3, w: 1, c: '#753a1a' },
        { y: 14, x: 4, w: 1, c: '#723a19' },
        { y: 14, x: 5, w: 1, c: '#6d3b16' },
        { y: 15, x: 1, w: 1, c: '#311e0f' },
        { y: 15, x: 2, w: 1, c: '#733a1c' },
        { y: 15, x: 3, w: 1, c: '#723b1c' },
        { y: 15, x: 4, w: 1, c: '#70381d' },
      ],
    },
    // walk frame 6: 7×16, 76 runs
    {
      size: [7, 16],
      anchorX: 3.2,
      runs: [
        { y: 0, x: 0, w: 1, c: '#20130a' },
        { y: 0, x: 1, w: 1, c: '#23150c' },
        { y: 0, x: 4, w: 1, c: '#1e1109' },
        { y: 0, x: 5, w: 1, c: '#22130c' },
        { y: 0, x: 6, w: 1, c: '#221409' },
        { y: 1, x: 0, w: 1, c: '#221107' },
        { y: 1, x: 1, w: 1, c: '#2b1d10' },
        { y: 1, x: 4, w: 1, c: '#29150a' },
        { y: 1, x: 5, w: 1, c: '#361f0f' },
        { y: 1, x: 6, w: 1, c: '#2c211b' },
        { y: 2, x: 0, w: 1, c: '#1f150c' },
        { y: 2, x: 1, w: 1, c: '#472a18' },
        { y: 2, x: 2, w: 1, c: '#442813' },
        { y: 2, x: 4, w: 1, c: '#693c1d' },
        { y: 2, x: 5, w: 1, c: '#633c1f' },
        { y: 3, x: 1, w: 1, c: '#2d261c' },
        { y: 3, x: 2, w: 1, c: '#392210' },
        { y: 3, x: 3, w: 1, c: '#4d2d14' },
        { y: 3, x: 4, w: 1, c: '#643d1c' },
        { y: 3, x: 5, w: 1, c: '#261c13' },
        { y: 4, x: 1, w: 1, c: '#291f16' },
        { y: 4, x: 2, w: 1, c: '#f2b17b' },
        { y: 4, x: 3, w: 1, c: '#d7a27a' },
        { y: 4, x: 4, w: 1, c: '#633a1a' },
        { y: 5, x: 1, w: 1, c: '#2b241a' },
        { y: 5, x: 2, w: 1, c: '#f7b175' },
        { y: 5, x: 3, w: 1, c: '#a3825f' },
        { y: 5, x: 4, w: 1, c: '#1b2c57' },
        { y: 5, x: 5, w: 1, c: '#192535' },
        { y: 5, x: 6, w: 1, c: '#bf7948' },
        { y: 6, x: 1, w: 1, c: '#2e251e' },
        { y: 6, x: 2, w: 1, c: '#f6b17a' },
        { y: 6, x: 3, w: 1, c: '#19253d' },
        { y: 6, x: 4, w: 1, c: '#223055' },
        { y: 6, x: 5, w: 1, c: '#1d2d44' },
        { y: 6, x: 6, w: 1, c: '#b87548' },
        { y: 7, x: 2, w: 1, c: '#3f2f2f' },
        { y: 7, x: 3, w: 1, c: '#162640' },
        { y: 7, x: 4, w: 1, c: '#202e55' },
        { y: 7, x: 5, w: 1, c: '#1f2f49' },
        { y: 8, x: 2, w: 1, c: '#1f2d54' },
        { y: 8, x: 3, w: 1, c: '#1f2e4d' },
        { y: 8, x: 4, w: 1, c: '#1f2d52' },
        { y: 8, x: 5, w: 1, c: '#1e2c47' },
        { y: 9, x: 2, w: 1, c: '#1f2d50' },
        { y: 9, x: 3, w: 1, c: '#202e51' },
        { y: 9, x: 4, w: 1, c: '#262b49' },
        { y: 9, x: 5, w: 1, c: '#1c2939' },
        { y: 10, x: 2, w: 1, c: '#46251c' },
        { y: 10, x: 3, w: 1, c: '#fbb579' },
        { y: 10, x: 4, w: 1, c: '#f8b076' },
        { y: 10, x: 5, w: 1, c: '#fbae76' },
        { y: 10, x: 6, w: 1, c: '#29180e' },
        { y: 11, x: 1, w: 1, c: '#482813' },
        { y: 11, x: 2, w: 1, c: '#f9b27a' },
        { y: 11, x: 3, w: 1, c: '#412210' },
        { y: 11, x: 4, w: 1, c: '#f7f9f6' },
        { y: 11, x: 5, w: 1, c: '#130000' },
        { y: 12, x: 1, w: 1, c: '#442513' },
        { y: 12, x: 2, w: 1, c: '#4f2c16' },
        { y: 12, x: 3, w: 1, c: '#67381a' },
        { y: 12, x: 4, w: 1, c: '#f8ab75' },
        { y: 12, x: 5, w: 1, c: '#f8af7c' },
        { y: 13, x: 1, w: 1, c: '#783e16' },
        { y: 13, x: 2, w: 1, c: '#72391c' },
        { y: 13, x: 3, w: 1, c: '#6e3313' },
        { y: 13, x: 4, w: 1, c: '#6f371c' },
        { y: 13, x: 5, w: 1, c: '#75391d' },
        { y: 13, x: 6, w: 1, c: '#7d3e1f' },
        { y: 14, x: 2, w: 1, c: '#77371e' },
        { y: 14, x: 3, w: 1, c: '#71381a' },
        { y: 14, x: 4, w: 1, c: '#733a1c' },
        { y: 14, x: 5, w: 1, c: '#72391b' },
        { y: 14, x: 6, w: 1, c: '#713c1a' },
        { y: 15, x: 3, w: 2, c: '#72391b' },
        { y: 15, x: 5, w: 1, c: '#71381a' },
      ],
    },
    // walk frame 7: 8×16, 85 runs
    {
      size: [8, 16],
      anchorX: 4.75,
      runs: [
        { y: 0, x: 1, w: 1, c: '#21140b' },
        { y: 0, x: 5, w: 1, c: '#1a110a' },
        { y: 0, x: 6, w: 1, c: '#23150a' },
        { y: 0, x: 7, w: 1, c: '#1c130c' },
        { y: 1, x: 0, w: 1, c: '#1e140b' },
        { y: 1, x: 1, w: 1, c: '#341e10' },
        { y: 1, x: 5, w: 1, c: '#633e23' },
        { y: 1, x: 6, w: 1, c: '#3b1f11' },
        { y: 1, x: 7, w: 1, c: '#372416' },
        { y: 2, x: 0, w: 1, c: '#21170e' },
        { y: 2, x: 1, w: 1, c: '#31190d' },
        { y: 2, x: 2, w: 1, c: '#432815' },
        { y: 2, x: 4, w: 1, c: '#301e10' },
        { y: 2, x: 5, w: 1, c: '#724119' },
        { y: 2, x: 7, w: 1, c: '#2c231c' },
        { y: 3, x: 2, w: 1, c: '#422714' },
        { y: 3, x: 3, w: 1, c: '#583925' },
        { y: 3, x: 4, w: 1, c: '#70421e' },
        { y: 3, x: 5, w: 1, c: '#5c3c25' },
        { y: 4, x: 2, w: 1, c: '#301e10' },
        { y: 4, x: 3, w: 1, c: '#633c1b' },
        { y: 4, x: 4, w: 1, c: '#6a3b1d' },
        { y: 5, x: 0, w: 1, c: '#f7be89' },
        { y: 5, x: 1, w: 1, c: '#fab479' },
        { y: 5, x: 2, w: 1, c: '#1f2e4f' },
        { y: 5, x: 3, w: 1, c: '#1f304e' },
        { y: 5, x: 4, w: 1, c: '#1d324d' },
        { y: 5, x: 5, w: 1, c: '#182335' },
        { y: 6, x: 0, w: 1, c: '#fdca9b' },
        { y: 6, x: 1, w: 1, c: '#f3ae73' },
        { y: 6, x: 2, w: 1, c: '#233253' },
        { y: 6, x: 3, w: 1, c: '#202e53' },
        { y: 6, x: 4, w: 1, c: '#1f2d50' },
        { y: 6, x: 5, w: 1, c: '#16253a' },
        { y: 6, x: 7, w: 1, c: '#f2a972' },
        { y: 7, x: 1, w: 1, c: '#f7a969' },
        { y: 7, x: 2, w: 1, c: '#272942' },
        { y: 7, x: 3, w: 1, c: '#1e2e48' },
        { y: 7, x: 4, w: 1, c: '#1b2a49' },
        { y: 7, x: 5, w: 1, c: '#1d2c4b' },
        { y: 7, x: 6, w: 1, c: '#76533f' },
        { y: 7, x: 7, w: 1, c: '#f4b27e' },
        { y: 8, x: 1, w: 1, c: '#232939' },
        { y: 8, x: 2, w: 1, c: '#232d50' },
        { y: 8, x: 3, w: 1, c: '#1f2e4d' },
        { y: 8, x: 4, w: 1, c: '#202f50' },
        { y: 8, x: 5, w: 1, c: '#203054' },
        { y: 8, x: 6, w: 1, c: '#13253d' },
        { y: 9, x: 2, w: 1, c: '#1c2840' },
        { y: 9, x: 3, w: 1, c: '#1e2d54' },
        { y: 9, x: 4, w: 1, c: '#272d45' },
        { y: 9, x: 5, w: 1, c: '#1b2b44' },
        { y: 10, x: 2, w: 1, c: '#462a1c' },
        { y: 10, x: 3, w: 1, c: '#f9b578' },
        { y: 10, x: 4, w: 1, c: '#f9b177' },
        { y: 10, x: 5, w: 1, c: '#f9b176' },
        { y: 10, x: 6, w: 1, c: '#f9ae74' },
        { y: 11, x: 1, w: 1, c: '#422b19' },
        { y: 11, x: 2, w: 1, c: '#ecb07a' },
        { y: 11, x: 3, w: 1, c: '#472309' },
        { y: 11, x: 4, w: 1, c: '#f4f5f7' },
        { y: 11, x: 6, w: 1, c: '#f7b376' },
        { y: 12, x: 1, w: 1, c: '#472712' },
        { y: 12, x: 2, w: 1, c: '#4c2913' },
        { y: 12, x: 3, w: 1, c: '#6e3b1e' },
        { y: 12, x: 4, w: 1, c: '#eea76f' },
        { y: 12, x: 5, w: 1, c: '#f8b27e' },
        { y: 12, x: 6, w: 1, c: '#f5ae70' },
        { y: 13, x: 1, w: 1, c: '#733e1f' },
        { y: 13, x: 2, w: 1, c: '#763e1d' },
        { y: 13, x: 3, w: 1, c: '#743b1d' },
        { y: 13, x: 4, w: 1, c: '#79391d' },
        { y: 13, x: 5, w: 1, c: '#713519' },
        { y: 13, x: 6, w: 1, c: '#723d1e' },
        { y: 13, x: 7, w: 1, c: '#753a1a' },
        { y: 14, x: 2, w: 1, c: '#70381d' },
        { y: 14, x: 3, w: 1, c: '#713a1c' },
        { y: 14, x: 4, w: 1, c: '#753a1a' },
        { y: 14, x: 5, w: 1, c: '#76391a' },
        { y: 14, x: 6, w: 1, c: '#763b1d' },
        { y: 14, x: 7, w: 1, c: '#763a1e' },
        { y: 15, x: 3, w: 1, c: '#7b3b1f' },
        { y: 15, x: 4, w: 1, c: '#72391c' },
        { y: 15, x: 5, w: 1, c: '#733a1c' },
        { y: 15, x: 6, w: 1, c: '#7d3e1d' },
      ],
    },
    // walk frame 8: 6×16, 71 runs
    {
      size: [6, 16],
      anchorX: 2.0,
      runs: [
        { y: 0, x: 0, w: 1, c: '#24160b' },
        { y: 0, x: 1, w: 1, c: '#22150c' },
        { y: 0, x: 2, w: 1, c: '#211308' },
        { y: 0, x: 3, w: 1, c: '#20130a' },
        { y: 0, x: 4, w: 1, c: '#21140b' },
        { y: 1, x: 0, w: 1, c: '#221109' },
        { y: 1, x: 1, w: 1, c: '#382214' },
        { y: 1, x: 2, w: 1, c: '#331e0d' },
        { y: 1, x: 3, w: 1, c: '#342113' },
        { y: 1, x: 4, w: 1, c: '#312016' },
        { y: 2, x: 1, w: 1, c: '#673b1e' },
        { y: 2, x: 2, w: 1, c: '#391d08' },
        { y: 2, x: 3, w: 1, c: '#5d391f' },
        { y: 3, x: 1, w: 1, c: '#5e3b1b' },
        { y: 3, x: 2, w: 1, c: '#3f1e0d' },
        { y: 3, x: 3, w: 1, c: '#55331a' },
        { y: 4, x: 0, w: 1, c: '#f5b47a' },
        { y: 4, x: 1, w: 1, c: '#f9b176' },
        { y: 4, x: 2, w: 1, c: '#3c2515' },
        { y: 4, x: 3, w: 1, c: '#41220e' },
        { y: 4, x: 4, w: 1, c: '#a8795f' },
        { y: 5, x: 0, w: 1, c: '#f9ae74' },
        { y: 5, x: 1, w: 1, c: '#fab782' },
        { y: 5, x: 2, w: 1, c: '#203054' },
        { y: 5, x: 3, w: 1, c: '#1b2c48' },
        { y: 5, x: 4, w: 1, c: '#ab7a5a' },
        { y: 6, x: 0, w: 1, c: '#fab479' },
        { y: 6, x: 1, w: 1, c: '#201010' },
        { y: 6, x: 2, w: 1, c: '#222e54' },
        { y: 6, x: 3, w: 1, c: '#1f2f51' },
        { y: 6, x: 4, w: 1, c: '#b28367' },
        { y: 7, x: 1, w: 1, c: '#171f32' },
        { y: 7, x: 2, w: 1, c: '#1a3055' },
        { y: 7, x: 3, w: 1, c: '#1f2d50' },
        { y: 8, x: 0, w: 1, c: '#212f54' },
        { y: 8, x: 1, w: 1, c: '#1d2b4e' },
        { y: 8, x: 2, w: 1, c: '#1e2c4f' },
        { y: 8, x: 3, w: 1, c: '#202e51' },
        { y: 8, x: 4, w: 1, c: '#162232' },
        { y: 9, x: 1, w: 1, c: '#1d304e' },
        { y: 9, x: 2, w: 1, c: '#2f2e40' },
        { y: 9, x: 3, w: 1, c: '#1b263a' },
        { y: 10, x: 1, w: 1, c: '#c8956a' },
        { y: 10, x: 2, w: 1, c: '#f5b170' },
        { y: 10, x: 3, w: 1, c: '#fbb077' },
        { y: 10, x: 4, w: 1, c: '#fbb67d' },
        { y: 11, x: 0, w: 1, c: '#4a260c' },
        { y: 11, x: 1, w: 1, c: '#7f512d' },
        { y: 11, x: 2, w: 1, c: '#f5eee8' },
        { y: 11, x: 4, w: 1, c: '#f5bb8b' },
        { y: 12, x: 0, w: 1, c: '#4d2a17' },
        { y: 12, x: 1, w: 1, c: '#64361c' },
        { y: 12, x: 2, w: 1, c: '#dd9e72' },
        { y: 12, x: 3, w: 1, c: '#f6b983' },
        { y: 12, x: 4, w: 1, c: '#fcb36f' },
        { y: 13, x: 0, w: 1, c: '#793a17' },
        { y: 13, x: 1, w: 1, c: '#743d1f' },
        { y: 13, x: 2, w: 1, c: '#763b1b' },
        { y: 13, x: 3, w: 1, c: '#6b3a1c' },
        { y: 13, x: 4, w: 1, c: '#6f381a' },
        { y: 13, x: 5, w: 1, c: '#754322' },
        { y: 14, x: 0, w: 1, c: '#312320' },
        { y: 14, x: 1, w: 1, c: '#70391b' },
        { y: 14, x: 2, w: 1, c: '#713a1c' },
        { y: 14, x: 3, w: 1, c: '#71381a' },
        { y: 14, x: 4, w: 1, c: '#72391b' },
        { y: 14, x: 5, w: 1, c: '#703b1b' },
        { y: 15, x: 1, w: 1, c: '#583c2e' },
        { y: 15, x: 2, w: 1, c: '#71391e' },
        { y: 15, x: 3, w: 1, c: '#743b1d' },
        { y: 15, x: 4, w: 1, c: '#6f3a1b' },
      ],
    },
  ],
  shoot: [
    // shoot frame 1: 18×20, 108 runs
    {
      size: [18, 20],
      anchorX: 5.714286,
      runs: [
        { y: 0, x: 1, w: 1, c: '#1d130b' },
        { y: 0, x: 2, w: 1, c: '#1d140c' },
        { y: 0, x: 3, w: 1, c: '#1d130c' },
        { y: 0, x: 4, w: 1, c: '#1d140b' },
        { y: 0, x: 9, w: 1, c: '#1e140c' },
        { y: 0, x: 10, w: 1, c: '#1d140c' },
        { y: 0, x: 11, w: 1, c: '#1e140d' },
        { y: 1, x: 1, w: 1, c: '#1e140d' },
        { y: 1, x: 2, w: 1, c: '#3a2516' },
        { y: 1, x: 3, w: 1, c: '#21150d' },
        { y: 1, x: 9, w: 1, c: '#1c130c' },
        { y: 1, x: 10, w: 1, c: '#382414' },
        { y: 1, x: 11, w: 1, c: '#372214' },
        { y: 2, x: 2, w: 1, c: '#694325' },
        { y: 2, x: 3, w: 1, c: '#5e3c22' },
        { y: 2, x: 4, w: 1, c: '#321f13' },
        { y: 2, x: 9, w: 1, c: '#372416' },
        { y: 2, x: 10, w: 1, c: '#4e331e' },
        { y: 3, x: 3, w: 1, c: '#623e22' },
        { y: 3, x: 4, w: 1, c: '#603d23' },
        { y: 3, x: 5, w: 1, c: '#332216' },
        { y: 3, x: 9, w: 1, c: '#372215' },
        { y: 3, x: 10, w: 1, c: '#674327' },
        { y: 4, x: 4, w: 1, c: '#674023' },
        { y: 4, x: 5, w: 1, c: '#613d22' },
        { y: 4, x: 6, w: 1, c: '#472d1c' },
        { y: 4, x: 7, w: 1, c: '#3d2616' },
        { y: 4, x: 8, w: 1, c: '#3d2515' },
        { y: 4, x: 9, w: 1, c: '#5d3b22' },
        { y: 4, x: 10, w: 1, c: '#633f24' },
        { y: 5, x: 4, w: 1, c: '#422a19' },
        { y: 5, x: 5, w: 1, c: '#442b18' },
        { y: 5, x: 6, w: 1, c: '#452c18' },
        { y: 5, x: 7, w: 1, c: '#3a2413' },
        { y: 5, x: 8, w: 1, c: '#59381f' },
        { y: 5, x: 9, w: 1, c: '#5f3b22' },
        { y: 6, x: 4, w: 1, c: '#1e2d4d' },
        { y: 6, x: 5, w: 1, c: '#1f2e4e' },
        { y: 6, x: 6, w: 1, c: '#202e4e' },
        { y: 6, x: 7, w: 1, c: '#212e4e' },
        { y: 6, x: 8, w: 1, c: '#223154' },
        { y: 7, x: 4, w: 1, c: '#1e2c4b' },
        { y: 7, x: 5, w: 1, c: '#1f2e50' },
        { y: 7, x: 6, w: 1, c: '#152031' },
        { y: 7, x: 7, w: 1, c: '#121a27' },
        { y: 7, x: 8, w: 1, c: '#121a28' },
        { y: 7, x: 9, w: 1, c: '#131c2b' },
        { y: 7, x: 10, w: 1, c: '#16202f' },
        { y: 8, x: 4, w: 1, c: '#162032' },
        { y: 8, x: 5, w: 1, c: '#1f2e52' },
        { y: 8, x: 6, w: 1, c: '#1c2b4c' },
        { y: 8, x: 7, w: 1, c: '#1c294a' },
        { y: 8, x: 8, w: 1, c: '#1d2c50' },
        { y: 8, x: 9, w: 1, c: '#1f2e50' },
        { y: 8, x: 10, w: 1, c: '#253152' },
        { y: 8, x: 11, w: 1, c: '#f2aa70' },
        { y: 8, x: 13, w: 1, c: '#694d37' },
        { y: 9, x: 4, w: 1, c: '#152133' },
        { y: 9, x: 5, w: 1, c: '#1c2a4b' },
        { y: 9, x: 6, w: 2, c: '#1d2c4f' },
        { y: 9, x: 8, w: 1, c: '#1c2a4a' },
        { y: 9, x: 9, w: 1, c: '#1c2a46' },
        { y: 9, x: 10, w: 1, c: '#fdb97c' },
        { y: 9, x: 11, w: 1, c: '#fab57d' },
        { y: 10, x: 4, w: 1, c: '#2e241b' },
        { y: 10, x: 5, w: 1, c: '#e8a86f' },
        { y: 10, x: 6, w: 1, c: '#f9b275' },
        { y: 10, x: 7, w: 1, c: '#f9b276' },
        { y: 10, x: 8, w: 1, c: '#f9b175' },
        { y: 10, x: 9, w: 1, c: '#6e4e3b' },
        { y: 10, x: 13, w: 1, c: '#777675' },
        { y: 10, x: 14, w: 1, c: '#787776' },
        { y: 10, x: 15, w: 1, c: '#787778' },
        { y: 10, x: 16, w: 1, c: '#6a6a69' },
        { y: 10, x: 17, w: 1, c: '#4e4d4d' },
        { y: 11, x: 3, w: 1, c: '#37261b' },
        { y: 11, x: 4, w: 1, c: '#8e6041' },
        { y: 11, x: 5, w: 1, c: '#714023' },
        { y: 11, x: 6, w: 1, c: '#2b0c04' },
        { y: 11, x: 7, w: 1, c: '#a29e97' },
        { y: 11, x: 9, w: 1, c: '#5e4a37' },
        { y: 12, x: 3, w: 1, c: '#3a261a' },
        { y: 12, x: 4, w: 1, c: '#482815' },
        { y: 12, x: 5, w: 1, c: '#6d381b' },
        { y: 12, x: 6, w: 1, c: '#5a2811' },
        { y: 12, x: 7, w: 1, c: '#fbb170' },
        { y: 12, x: 8, w: 1, c: '#fbbe88' },
        { y: 12, x: 9, w: 1, c: '#5e4a37' },
        { y: 13, x: 3, w: 1, c: '#57301b' },
        { y: 13, x: 4, w: 1, c: '#733c1c' },
        { y: 13, x: 5, w: 1, c: '#6a371a' },
        { y: 13, x: 6, w: 1, c: '#763c1b' },
        { y: 13, x: 7, w: 1, c: '#71391a' },
        { y: 13, x: 8, w: 1, c: '#6a361a' },
        { y: 13, x: 9, w: 1, c: '#793d1c' },
        { y: 13, x: 10, w: 1, c: '#60331c' },
        { y: 14, x: 4, w: 1, c: '#362b20' },
        { y: 14, x: 5, w: 1, c: '#6d381c' },
        { y: 14, x: 6, w: 1, c: '#6c371b' },
        { y: 14, x: 7, w: 1, c: '#6e371b' },
        { y: 14, x: 8, w: 1, c: '#713a1b' },
        { y: 14, x: 9, w: 1, c: '#6c381c' },
        { y: 14, x: 10, w: 1, c: '#552e1b' },
        { y: 15, x: 6, w: 1, c: '#6e391c' },
        { y: 15, x: 7, w: 1, c: '#6f381b' },
        { y: 15, x: 8, w: 1, c: '#6d381b' },
        { y: 15, x: 9, w: 1, c: '#46291c' },
        { y: 19, x: 0, w: 1, c: '#525456' },
      ],
    },
    // shoot frame 2: 19×16, 97 runs
    {
      size: [19, 16],
      anchorX: 3.6,
      runs: [
        { y: 0, x: 0, w: 1, c: '#1c120b' },
        { y: 0, x: 1, w: 1, c: '#1e130c' },
        { y: 0, x: 2, w: 1, c: '#1d140c' },
        { y: 0, x: 7, w: 1, c: '#1d130b' },
        { y: 0, x: 8, w: 1, c: '#1e140c' },
        { y: 1, x: 0, w: 1, c: '#1d150c' },
        { y: 1, x: 1, w: 1, c: '#382214' },
        { y: 1, x: 2, w: 1, c: '#2a1c12' },
        { y: 1, x: 8, w: 1, c: '#372214' },
        { y: 1, x: 9, w: 1, c: '#3a2416' },
        { y: 2, x: 1, w: 1, c: '#664122' },
        { y: 2, x: 2, w: 1, c: '#5c3c21' },
        { y: 2, x: 3, w: 1, c: '#352215' },
        { y: 2, x: 7, w: 1, c: '#352113' },
        { y: 2, x: 8, w: 1, c: '#684225' },
        { y: 3, x: 2, w: 1, c: '#603e24' },
        { y: 3, x: 3, w: 1, c: '#634022' },
        { y: 3, x: 4, w: 1, c: '#3e2718' },
        { y: 3, x: 6, w: 1, c: '#3d2617' },
        { y: 3, x: 7, w: 1, c: '#644124' },
        { y: 3, x: 8, w: 1, c: '#5f3d23' },
        { y: 4, x: 3, w: 1, c: '#603d23' },
        { y: 4, x: 4, w: 1, c: '#623e24' },
        { y: 4, x: 5, w: 1, c: '#402717' },
        { y: 4, x: 6, w: 1, c: '#613d22' },
        { y: 4, x: 7, w: 1, c: '#644023' },
        { y: 5, x: 3, w: 1, c: '#3d2717' },
        { y: 5, x: 4, w: 1, c: '#3e2716' },
        { y: 5, x: 5, w: 1, c: '#3c2515' },
        { y: 5, x: 6, w: 1, c: '#4d301a' },
        { y: 6, x: 3, w: 1, c: '#1e2d50' },
        { y: 6, x: 4, w: 1, c: '#1f2e50' },
        { y: 6, x: 5, w: 1, c: '#1e2d4e' },
        { y: 6, x: 6, w: 1, c: '#1e2d50' },
        { y: 7, x: 3, w: 1, c: '#1f2d51' },
        { y: 7, x: 4, w: 1, c: '#1d2c4a' },
        { y: 7, x: 5, w: 1, c: '#151d2c' },
        { y: 7, x: 6, w: 1, c: '#151e2d' },
        { y: 7, x: 7, w: 1, c: '#141c29' },
        { y: 7, x: 8, w: 1, c: '#151d2a' },
        { y: 7, x: 9, w: 1, c: '#231a13' },
        { y: 8, x: 3, w: 1, c: '#203358' },
        { y: 8, x: 4, w: 1, c: '#1e2e53' },
        { y: 8, x: 5, w: 2, c: '#1e2d4f' },
        { y: 8, x: 7, w: 1, c: '#1e2d51' },
        { y: 8, x: 8, w: 1, c: '#1d2b4b' },
        { y: 8, x: 9, w: 1, c: '#f6b67f' },
        { y: 8, x: 11, w: 1, c: '#f8cc8e' },
        { y: 8, x: 12, w: 1, c: '#523320' },
        { y: 9, x: 3, w: 1, c: '#203053' },
        { y: 9, x: 4, w: 1, c: '#1d2b4c' },
        { y: 9, x: 5, w: 1, c: '#1e2e53' },
        { y: 9, x: 6, w: 1, c: '#1e2d4f' },
        { y: 9, x: 7, w: 1, c: '#1d2d51' },
        { y: 9, x: 8, w: 1, c: '#fbb77d' },
        { y: 9, x: 9, w: 1, c: '#f5b079' },
        { y: 10, x: 3, w: 1, c: '#442412' },
        { y: 10, x: 4, w: 1, c: '#f9b477' },
        { y: 10, x: 5, w: 1, c: '#fab477' },
        { y: 10, x: 6, w: 1, c: '#fbb77a' },
        { y: 10, x: 7, w: 1, c: '#f5ab71' },
        { y: 10, x: 11, w: 1, c: '#767575' },
        { y: 10, x: 12, w: 1, c: '#747271' },
        { y: 10, x: 13, w: 1, c: '#767676' },
        { y: 10, x: 14, w: 1, c: '#4b4d4d' },
        { y: 10, x: 15, w: 1, c: '#fdd435' },
        { y: 10, x: 16, w: 1, c: '#fdd652' },
        { y: 10, x: 17, w: 1, c: '#f89318' },
        { y: 10, x: 18, w: 1, c: '#987548' },
        { y: 11, x: 2, w: 1, c: '#452513' },
        { y: 11, x: 3, w: 1, c: '#f7b780' },
        { y: 11, x: 4, w: 1, c: '#4c2613' },
        { y: 11, x: 5, w: 1, c: '#f9f8f6' },
        { y: 11, x: 7, w: 1, c: '#f5b77e' },
        { y: 12, x: 2, w: 1, c: '#492815' },
        { y: 12, x: 3, w: 1, c: '#412414' },
        { y: 12, x: 4, w: 1, c: '#783f1e' },
        { y: 12, x: 5, w: 1, c: '#f9a96d' },
        { y: 12, x: 6, w: 1, c: '#f9bc85' },
        { y: 12, x: 7, w: 1, c: '#f9be86' },
        { y: 13, x: 2, w: 1, c: '#6b371a' },
        { y: 13, x: 3, w: 1, c: '#733b1b' },
        { y: 13, x: 4, w: 1, c: '#6e391c' },
        { y: 13, x: 5, w: 1, c: '#733b1c' },
        { y: 13, x: 6, w: 1, c: '#6a3519' },
        { y: 13, x: 7, w: 1, c: '#72391a' },
        { y: 13, x: 8, w: 1, c: '#733c1d' },
        { y: 14, x: 3, w: 1, c: '#70391b' },
        { y: 14, x: 4, w: 1, c: '#6f381b' },
        { y: 14, x: 5, w: 1, c: '#723a1b' },
        { y: 14, x: 6, w: 1, c: '#6f381a' },
        { y: 14, x: 7, w: 1, c: '#70391b' },
        { y: 14, x: 8, w: 1, c: '#6b371b' },
        { y: 15, x: 4, w: 1, c: '#71391c' },
        { y: 15, x: 5, w: 1, c: '#6f3a1c' },
        { y: 15, x: 6, w: 1, c: '#6e391b' },
        { y: 15, x: 7, w: 1, c: '#6f391b' },
      ],
    },
    // shoot frame 3: 17×16, 109 runs
    {
      size: [17, 16],
      anchorX: 4.714286,
      runs: [
        { y: 0, x: 0, w: 1, c: '#1d130c' },
        { y: 0, x: 1, w: 1, c: '#1e140c' },
        { y: 0, x: 2, w: 1, c: '#1c120b' },
        { y: 0, x: 3, w: 1, c: '#1d130b' },
        { y: 0, x: 8, w: 1, c: '#1e150c' },
        { y: 0, x: 9, w: 1, c: '#1c120b' },
        { y: 0, x: 10, w: 1, c: '#1c130c' },
        { y: 1, x: 0, w: 1, c: '#1c140c' },
        { y: 1, x: 1, w: 1, c: '#382314' },
        { y: 1, x: 2, w: 1, c: '#311f12' },
        { y: 1, x: 8, w: 1, c: '#21150d' },
        { y: 1, x: 9, w: 1, c: '#3c2516' },
        { y: 1, x: 10, w: 1, c: '#362415' },
        { y: 2, x: 1, w: 1, c: '#523923' },
        { y: 2, x: 2, w: 1, c: '#613e23' },
        { y: 2, x: 3, w: 1, c: '#573922' },
        { y: 2, x: 4, w: 1, c: '#342217' },
        { y: 2, x: 8, w: 1, c: '#2f1e11' },
        { y: 2, x: 9, w: 1, c: '#614024' },
        { y: 3, x: 2, w: 1, c: '#463425' },
        { y: 3, x: 3, w: 1, c: '#613e23' },
        { y: 3, x: 4, w: 1, c: '#5b3b20' },
        { y: 3, x: 5, w: 1, c: '#362418' },
        { y: 3, x: 7, w: 1, c: '#392517' },
        { y: 3, x: 8, w: 1, c: '#623e22' },
        { y: 3, x: 9, w: 1, c: '#614025' },
        { y: 4, x: 3, w: 1, c: '#663f20' },
        { y: 4, x: 4, w: 1, c: '#5e3c21' },
        { y: 4, x: 5, w: 1, c: '#674125' },
        { y: 4, x: 6, w: 1, c: '#432917' },
        { y: 4, x: 7, w: 1, c: '#643f23' },
        { y: 4, x: 8, w: 1, c: '#603f23' },
        { y: 5, x: 3, w: 1, c: '#412817' },
        { y: 5, x: 4, w: 1, c: '#422a18' },
        { y: 5, x: 5, w: 1, c: '#412917' },
        { y: 5, x: 6, w: 1, c: '#3f2716' },
        { y: 5, x: 7, w: 1, c: '#58371f' },
        { y: 5, x: 8, w: 1, c: '#5d3c23' },
        { y: 6, x: 3, w: 1, c: '#1f3158' },
        { y: 6, x: 4, w: 1, c: '#1e3054' },
        { y: 6, x: 5, w: 1, c: '#1f2d50' },
        { y: 6, x: 6, w: 1, c: '#1f3053' },
        { y: 6, x: 7, w: 1, c: '#1d2d4e' },
        { y: 7, x: 3, w: 1, c: '#202f54' },
        { y: 7, x: 4, w: 1, c: '#1f2d4e' },
        { y: 7, x: 5, w: 1, c: '#18233a' },
        { y: 7, x: 6, w: 1, c: '#161f30' },
        { y: 7, x: 7, w: 1, c: '#141d2b' },
        { y: 7, x: 8, w: 1, c: '#151e2b' },
        { y: 7, x: 9, w: 1, c: '#151d28' },
        { y: 7, x: 10, w: 1, c: '#261b14' },
        { y: 8, x: 3, w: 1, c: '#142132' },
        { y: 8, x: 4, w: 1, c: '#203055' },
        { y: 8, x: 5, w: 1, c: '#1e2d50' },
        { y: 8, x: 6, w: 1, c: '#1d2b4c' },
        { y: 8, x: 7, w: 1, c: '#1e2d50' },
        { y: 8, x: 8, w: 1, c: '#1d2c4f' },
        { y: 8, x: 9, w: 1, c: '#1d2e50' },
        { y: 8, x: 10, w: 1, c: '#f4ad73' },
        { y: 8, x: 11, w: 1, c: '#251c15' },
        { y: 8, x: 12, w: 1, c: '#ffc684' },
        { y: 8, x: 13, w: 1, c: '#533221' },
        { y: 9, x: 3, w: 1, c: '#152233' },
        { y: 9, x: 4, w: 1, c: '#1d2c4f' },
        { y: 9, x: 5, w: 1, c: '#1c2b4c' },
        { y: 9, x: 6, w: 2, c: '#1e2d4f' },
        { y: 9, x: 8, w: 1, c: '#1b2b4a' },
        { y: 9, x: 9, w: 1, c: '#fbb576' },
        { y: 9, x: 10, w: 1, c: '#f5b886' },
        { y: 10, x: 4, w: 1, c: '#522a12' },
        { y: 10, x: 5, w: 1, c: '#fbb87b' },
        { y: 10, x: 6, w: 1, c: '#fbb578' },
        { y: 10, x: 7, w: 1, c: '#fbb477' },
        { y: 10, x: 8, w: 1, c: '#f7ab72' },
        { y: 10, x: 12, w: 1, c: '#787777' },
        { y: 10, x: 13, w: 1, c: '#787778' },
        { y: 10, x: 14, w: 1, c: '#7a7a7a' },
        { y: 10, x: 15, w: 1, c: '#49494a' },
        { y: 11, x: 3, w: 1, c: '#492915' },
        { y: 11, x: 4, w: 1, c: '#f7af73' },
        { y: 11, x: 5, w: 1, c: '#462411' },
        { y: 11, x: 6, w: 1, c: '#f6f5f5' },
        { y: 11, x: 8, w: 1, c: '#fbb981' },
        { y: 11, x: 15, w: 1, c: '#4a494a' },
        { y: 11, x: 16, w: 1, c: '#535253' },
        { y: 12, x: 3, w: 1, c: '#432514' },
        { y: 12, x: 4, w: 1, c: '#4a2814' },
        { y: 12, x: 5, w: 1, c: '#6d381b' },
        { y: 12, x: 6, w: 1, c: '#fab07b' },
        { y: 12, x: 7, w: 1, c: '#faba80' },
        { y: 12, x: 8, w: 1, c: '#fcbe86' },
        { y: 12, x: 15, w: 1, c: '#535354' },
        { y: 13, x: 3, w: 1, c: '#733b1c' },
        { y: 13, x: 4, w: 1, c: '#723a1a' },
        { y: 13, x: 5, w: 1, c: '#6c371a' },
        { y: 13, x: 6, w: 1, c: '#703a1b' },
        { y: 13, x: 7, w: 1, c: '#6a3519' },
        { y: 13, x: 8, w: 1, c: '#743b1b' },
        { y: 13, x: 9, w: 1, c: '#713c1c' },
        { y: 14, x: 4, w: 1, c: '#6b371b' },
        { y: 14, x: 5, w: 1, c: '#6c371b' },
        { y: 14, x: 6, w: 1, c: '#713a1b' },
        { y: 14, x: 7, w: 1, c: '#723a1b' },
        { y: 14, x: 8, w: 1, c: '#6e391b' },
        { y: 14, x: 9, w: 1, c: '#6a381c' },
        { y: 15, x: 5, w: 1, c: '#743c1c' },
        { y: 15, x: 6, w: 1, c: '#6d381b' },
        { y: 15, x: 7, w: 1, c: '#6e391c' },
        { y: 15, x: 8, w: 1, c: '#713a1c' },
      ],
    },
    // shoot frame 4: 17×16, 103 runs
    {
      size: [17, 16],
      anchorX: 4.714286,
      runs: [
        { y: 0, x: 0, w: 1, c: '#1d130c' },
        { y: 0, x: 1, w: 1, c: '#1d140b' },
        { y: 0, x: 2, w: 1, c: '#1b120a' },
        { y: 0, x: 3, w: 1, c: '#1e140b' },
        { y: 0, x: 8, w: 1, c: '#1d140c' },
        { y: 0, x: 9, w: 1, c: '#1e140c' },
        { y: 0, x: 10, w: 1, c: '#1c130c' },
        { y: 1, x: 0, w: 1, c: '#1e140d' },
        { y: 1, x: 1, w: 1, c: '#331f13' },
        { y: 1, x: 2, w: 1, c: '#1d130b' },
        { y: 1, x: 8, w: 1, c: '#20150e' },
        { y: 1, x: 9, w: 1, c: '#3a2515' },
        { y: 1, x: 10, w: 1, c: '#372314' },
        { y: 2, x: 1, w: 1, c: '#694224' },
        { y: 2, x: 2, w: 1, c: '#613e23' },
        { y: 2, x: 3, w: 1, c: '#26180f' },
        { y: 2, x: 8, w: 1, c: '#342115' },
        { y: 2, x: 9, w: 1, c: '#593921' },
        { y: 3, x: 2, w: 1, c: '#603e21' },
        { y: 3, x: 3, w: 1, c: '#5e3c21' },
        { y: 3, x: 4, w: 1, c: '#422b18' },
        { y: 3, x: 8, w: 1, c: '#3c2517' },
        { y: 3, x: 9, w: 1, c: '#5f3e24' },
        { y: 4, x: 3, w: 1, c: '#674022' },
        { y: 4, x: 4, w: 1, c: '#654023' },
        { y: 4, x: 5, w: 1, c: '#613f24' },
        { y: 4, x: 6, w: 1, c: '#3e2819' },
        { y: 4, x: 7, w: 1, c: '#3a2514' },
        { y: 4, x: 8, w: 1, c: '#664024' },
        { y: 4, x: 9, w: 1, c: '#694428' },
        { y: 5, x: 3, w: 1, c: '#452c1a' },
        { y: 5, x: 4, w: 1, c: '#482d1a' },
        { y: 5, x: 5, w: 1, c: '#4d311c' },
        { y: 5, x: 6, w: 1, c: '#432b19' },
        { y: 5, x: 7, w: 1, c: '#5c3920' },
        { y: 5, x: 8, w: 1, c: '#643f22' },
        { y: 6, x: 3, w: 1, c: '#1e2d50' },
        { y: 6, x: 4, w: 1, c: '#1f2d4e' },
        { y: 6, x: 5, w: 1, c: '#1e2b4a' },
        { y: 6, x: 6, w: 1, c: '#202e4f' },
        { y: 6, x: 7, w: 1, c: '#212e4d' },
        { y: 7, x: 3, w: 1, c: '#1e2e51' },
        { y: 7, x: 4, w: 1, c: '#1e2d50' },
        { y: 7, x: 5, w: 1, c: '#131c2c' },
        { y: 7, x: 6, w: 1, c: '#121d2b' },
        { y: 7, x: 7, w: 1, c: '#141f2e' },
        { y: 7, x: 8, w: 1, c: '#141e2c' },
        { y: 7, x: 9, w: 1, c: '#141c28' },
        { y: 8, x: 3, w: 1, c: '#162233' },
        { y: 8, x: 4, w: 1, c: '#223158' },
        { y: 8, x: 5, w: 1, c: '#1e2d4f' },
        { y: 8, x: 6, w: 1, c: '#1d2b4c' },
        { y: 8, x: 7, w: 1, c: '#1c2a4c' },
        { y: 8, x: 8, w: 1, c: '#1e2d52' },
        { y: 8, x: 9, w: 1, c: '#1f2f4f' },
        { y: 8, x: 10, w: 1, c: '#f2ac73' },
        { y: 8, x: 12, w: 1, c: '#533a2c' },
        { y: 9, x: 3, w: 1, c: '#142031' },
        { y: 9, x: 4, w: 1, c: '#1c2a4a' },
        { y: 9, x: 5, w: 1, c: '#1d2b4e' },
        { y: 9, x: 6, w: 1, c: '#1e2c50' },
        { y: 9, x: 7, w: 1, c: '#1c2b4d' },
        { y: 9, x: 8, w: 1, c: '#192948' },
        { y: 9, x: 9, w: 1, c: '#f7b17a' },
        { y: 9, x: 10, w: 1, c: '#f6af75' },
        { y: 9, x: 13, w: 1, c: '#44413f' },
        { y: 10, x: 4, w: 1, c: '#482614' },
        { y: 10, x: 5, w: 1, c: '#fab476' },
        { y: 10, x: 6, w: 1, c: '#fbb679' },
        { y: 10, x: 7, w: 1, c: '#fdb77a' },
        { y: 10, x: 8, w: 1, c: '#f3a56b' },
        { y: 10, x: 12, w: 1, c: '#777675' },
        { y: 10, x: 13, w: 1, c: '#777777' },
        { y: 10, x: 14, w: 1, c: '#767575' },
        { y: 10, x: 15, w: 1, c: '#747473' },
        { y: 10, x: 16, w: 1, c: '#484747' },
        { y: 11, x: 3, w: 1, c: '#482715' },
        { y: 11, x: 4, w: 1, c: '#f6c392' },
        { y: 11, x: 5, w: 1, c: '#4c2511' },
        { y: 11, x: 6, w: 1, c: '#f4f3f1' },
        { y: 11, x: 8, w: 1, c: '#f8be89' },
        { y: 12, x: 3, w: 1, c: '#482713' },
        { y: 12, x: 4, w: 1, c: '#482714' },
        { y: 12, x: 5, w: 1, c: '#783f1e' },
        { y: 12, x: 6, w: 1, c: '#fbac6f' },
        { y: 12, x: 7, w: 1, c: '#f6be8b' },
        { y: 12, x: 8, w: 1, c: '#f8b67b' },
        { y: 13, x: 3, w: 1, c: '#6e391b' },
        { y: 13, x: 4, w: 1, c: '#723b1c' },
        { y: 13, x: 5, w: 1, c: '#6d381a' },
        { y: 13, x: 6, w: 1, c: '#743b1a' },
        { y: 13, x: 7, w: 1, c: '#6b3518' },
        { y: 13, x: 8, w: 1, c: '#743a1b' },
        { y: 13, x: 9, w: 1, c: '#6f3b1f' },
        { y: 14, x: 4, w: 1, c: '#6f3a1c' },
        { y: 14, x: 5, w: 2, c: '#70391b' },
        { y: 14, x: 7, w: 1, c: '#703919' },
        { y: 14, x: 8, w: 1, c: '#6b3619' },
        { y: 14, x: 9, w: 1, c: '#67361c' },
        { y: 15, x: 5, w: 1, c: '#73391c' },
        { y: 15, x: 6, w: 1, c: '#6e381b' },
        { y: 15, x: 7, w: 1, c: '#6d381a' },
        { y: 15, x: 8, w: 1, c: '#713a1b' },
      ],
    },
  ],
};

// ─────────────────────────────────────────────────────────
// drawReferenceFrame — render extracted reference pixel data.
//
// Anchors the sprite's feet-mid at world (0, 0). Applies the
// current `facing` value so character flips correctly.
//
// Local pixel coords: y=0 = bottom row, increases upward.
// x relative to sprite-left; we subtract anchorX so x=0 sits
// at feet-mid.
// ─────────────────────────────────────────────────────────
function drawReferenceFrame(frame, p) {
  const z = p.zoom;
  ctx.save();
  // Anchor at world (0, 0) = feet-mid.
  ctx.translate(Math.floor(ORIGIN_X), Math.floor(ORIGIN_Y));
  ctx.scale(facing, 1);

  for (const run of frame.runs) {
    const out = recolor(run);
    if (out === null) continue;
    const lx = run.x - frame.anchorX;
    const ly = run.y;
    const sx = Math.floor(lx * z);
    const sy = Math.floor(-(ly + 1) * z); // top edge of pixel
    const sw = Math.ceil(run.w * z);
    const sh = Math.ceil(z);
    ctx.fillStyle = out;
    ctx.fillRect(sx, sy, sw, sh);
  }
  ctx.restore();
  // Hair extras at frame's head TOP (consistent with rigged + walk)
  if (frame._headCenter != null && frame._headTop != null) {
    drawHairExtras(frame._headCenter, frame._headTop, p);
  }
}

// ─────────────────────────────────────────────────────────
// IDLE_PARTS — idle 1 decomposed into body parts.
//
// Each part's runs are stored in LOCAL coords relative to the
// part's joint anchor. drawRiggedPart() translates each part to
// its joint's WORLD position and renders.
//
// In idle pose, joints are at REST → rigged output is identical
// to the flat reference render. When joints move, parts move
// with them (head bob, walk, etc.).
//
// Source: scripts/split_idle1_parts.py.
// ─────────────────────────────────────────────────────────
// ─────────────────────────────────────────────────────────
// Body parts — idle decomposed into 5 rig-anchored pieces.
// Each part draws at its joint world position. When joints move,
// parts translate with them.
//
// Draw order (back-to-front for proper Z): legs, torso, bArm, head, fArm.
// ─────────────────────────────────────────────────────────
const IDLE_PARTS = {
  legs: {
    attachJoint: 'hipMid',
    pivotSprite: [3.5, 5],
    runs: [
      { y: -5, x: -2.5, w: 1, c: '#25170e' },
      { y: -5, x: -1.5, w: 1, c: '#231508' },
      // ref (3,0) — recolored to mimic the other leg's shoe
      // front tone (Mac request). Was #271509.
      { y: -5, x: -0.5, w: 1, c: '#3f2210' },
      { y: -5, x: 0.5, w: 1, c: '#24130b' },
      { y: -5, x: 1.5, w: 1, c: '#20130a' },
      { y: -5, x: 2.5, w: 1, c: '#1f1509' },
      { y: -4, x: -2.5, w: 1, c: '#3f2210' },
      { y: -4, x: -1.5, w: 1, c: '#3f2317' },
      { y: -4, x: 0.5, w: 1, c: '#211104' },
      { y: -4, x: 1.5, w: 1, c: '#342113' },
      { y: -3, x: -2.5, w: 1, c: '#64402a' },
      { y: -3, x: -1.5, w: 1, c: '#633e24' },
      { y: -3, x: 0.5, w: 1, c: '#4d2b21' },
      { y: -3, x: 1.5, w: 1, c: '#643e27' },
      { y: -2, x: -2.5, w: 1, c: '#673f1b' },
      { y: -2, x: -1.5, w: 1, c: '#6b3e1f' },
      // (3,3) — between-legs connecting pixel REMOVED per Mac.
      // This is the lowest pixel in the hip-block centre column
      // (x=-0.5), sitting directly above the inter-leg gap at
      // y=-4/-3. Reading from the bottom up: boots → gap → gap
      // → THIS pixel was where the gap visually 'closed'. Mac
      // wants the gap to extend higher.
      { y: -2, x: 0.5, w: 1, c: '#51311c' },
      { y: -2, x: 1.5, w: 1, c: '#5c371c' },
      { y: -1, x: -2.5, w: 1, c: '#653e21' },
      { y: -1, x: -1.5, w: 1, c: '#683c21' },
      { y: -1, x: -0.5, w: 1, c: '#64381d' },
      { y: -1, x: 0.5, w: 1, c: '#593622' },
      { y: -1, x: 1.5, w: 1, c: '#5d381d' },
      { y: 0, x: -2.5, w: 1, c: '#492a16' },
      { y: 0, x: -1.5, w: 1, c: '#683e18' },
      { y: 0, x: -0.5, w: 1, c: '#613e22' },
      { y: 0, x: 0.5, w: 1, c: '#53341f' },
      { y: 0, x: 1.5, w: 1, c: '#59351d' },
    ],
  },
  torso: {
    attachJoint: 'shoulderMid',
    pivotSprite: [3.5, 13],
    runs: [
      { y: -7, x: -1.5, w: 1, c: '#422610' },
      { y: -7, x: -0.5, w: 1, c: '#45220f' },
      { y: -7, x: 0.5, w: 1, c: '#5c321a' },
      { y: -7, x: 1.5, w: 1, c: '#422610' },
      { y: -6, x: -1.5, w: 1, c: '#1f2a46' },
      // (3,7) — new shirt pixel added 2026-05-27 per Mac.
      // Filled the empty center column at y=-6 so the back
      // shoulder line reads continuous in the shirt navy.
      { y: -6, x: -0.5, w: 1, c: '#1f2a46' },
      { y: -6, x: 0.5, w: 1, c: '#202f4c' },
      { y: -6, x: 1.5, w: 1, c: '#1f2a46' },
      // (2,8) — was #473126 brown shadow, now shirt navy
      // sampled from same row's other columns (Mac request).
      { y: -5, x: -1.5, w: 1, c: '#1e2d4e' },
      { y: -5, x: -0.5, w: 1, c: '#202f4c' },
      { y: -5, x: 0.5, w: 1, c: '#202e53' },
      { y: -5, x: 1.5, w: 1, c: '#1e2d4e' },
      // (2,9) — was #493a33 brown shadow, now shirt navy
      // sampled from same row (Mac request).
      { y: -4, x: -1.5, w: 1, c: '#212f54' },
      { y: -4, x: -0.5, w: 1, c: '#212e58' },
      { y: -4, x: 0.5, w: 1, c: '#202e53' },
      { y: -4, x: 1.5, w: 1, c: '#212f54' },
      { y: -3, x: -1.5, w: 1, c: '#192e41' },
      { y: -3, x: -0.5, w: 1, c: '#223053' },
      { y: -3, x: 0.5, w: 1, c: '#212f54' },
      { y: -3, x: 1.5, w: 1, c: '#202e53' },
      { y: -2, x: -1.5, w: 1, c: '#1d2b4e' },
      { y: -2, x: -0.5, w: 1, c: '#1f2d50' },
      { y: -2, x: 0.5, w: 1, c: '#202e51' },
      { y: -2, x: 1.5, w: 1, c: '#222e54' },
      { y: -1, x: -1.5, w: 1, c: '#212f54' },
      { y: -1, x: -0.5, w: 1, c: '#242d54' },
      { y: -1, x: 0.5, w: 1, c: '#252d52' },
      { y: -1, x: 1.5, w: 1, c: '#243154' },
      { y: 0, x: -1.5, w: 1, c: '#242f4b' },
      { y: 0, x: -0.5, w: 1, c: '#252847' },
      { y: 0, x: 0.5, w: 1, c: '#35323d' },
      { y: 0, x: 1.5, w: 1, c: '#202b41' },
    ],
  },
  bArm: {
    attachJoint: 'bShoulder',
    pivotSprite: [2.0, 13],
    runs: [
      { y: -7, x: -2.0, w: 1, c: '#efb786' },
      { y: -7, x: -1.0, w: 1, c: '#f9ae75' },
      { y: -7, x: 0.0, w: 1, c: '#f4ac71' },
      { y: -6, x: -2.0, w: 1, c: '#ebb787' },
      { y: -6, x: -1.0, w: 1, c: '#f9ae77' },
      { y: -6, x: 0.0, w: 1, c: '#f8af7c' },
      { y: -5, x: -2.0, w: 1, c: '#ebbb8a' },
      { y: -5, x: -1.0, w: 1, c: '#faaf76' },
      { y: -4, x: -2.0, w: 1, c: '#eeb484' },
      { y: -4, x: -1.0, w: 1, c: '#f5b079' },
      { y: -3, x: -2.0, w: 1, c: '#232f49' },
      { y: -3, x: -1.0, w: 1, c: '#242d4c' },
      { y: -2, x: -2.0, w: 1, c: '#252c48' },
      { y: -2, x: -1.0, w: 1, c: '#212f56' },
      // ref (0,12) — navy shirt-sleeve pixel (Mac request).
      { y: -1, x: -2.0, w: 1, c: '#202e51' },
      { y: -1, x: -1.0, w: 1, c: '#202e51' },
    ],
  },
  head: {
    attachJoint: 'headPivot',
    pivotSprite: [3.5, 14],
    runs: [
      { y: 0, x: -2.5, w: 1, c: '#472813' },
      { y: 0, x: -1.5, w: 1, c: '#f5c390' },
      { y: 0, x: -0.5, w: 1, c: '#f7b47d' },
      { y: 0, x: 0.5, w: 1, c: '#f8b37c' },
      { y: 0, x: 1.5, w: 1, c: '#f9b07d' },
      { y: 0, x: 2.5, w: 1, c: '#fcb17a' },
      { y: 1, x: -3.5, w: 1, c: '#472c17' },
      { y: 1, x: -2.5, w: 1, c: '#f1b086' },
      { y: 1, x: -1.5, w: 1, c: '#481b04' },
      { y: 1, x: -0.5, w: 1, c: '#3d1806' },
      { y: 1, x: 0.5, w: 1, c: '#fff6e5' },
      { y: 1, x: 1.5, w: 1, c: '#190600' },
      { y: 1, x: 2.5, w: 1, c: '#f6ba7b' },
      { y: 2, x: -3.5, w: 1, c: '#492a16' },
      { y: 2, x: -2.5, w: 1, c: '#f9b177' },
      { y: 2, x: -1.5, w: 1, c: '#492004' },
      { y: 2, x: -0.5, w: 1, c: '#3a1a0d' },
      { y: 2, x: 0.5, w: 1, c: '#fcf8f5' },
      { y: 2, x: 1.5, w: 1, c: '#060807' },
      { y: 2, x: 2.5, w: 1, c: '#feb887' },
      { y: 3, x: -3.5, w: 1, c: '#49291a' },
      { y: 3, x: -2.5, w: 1, c: '#4d2816' },
      { y: 3, x: -1.5, w: 1, c: '#6f3d1a' },
      { y: 3, x: -0.5, w: 1, c: '#75360d' },
      { y: 3, x: 0.5, w: 1, c: '#fbae76' },
      { y: 3, x: 1.5, w: 1, c: '#f8b173' },
      { y: 3, x: 2.5, w: 1, c: '#f9b27a' },
      { y: 4, x: -3.5, w: 1, c: '#773a1d' },
      { y: 4, x: -2.5, w: 1, c: '#743b1d' },
      { y: 4, x: -1.5, w: 1, c: '#6f381a' },
      { y: 4, x: -0.5, w: 1, c: '#723a17' },
      { y: 4, x: 0.5, w: 1, c: '#743c1b' },
      { y: 4, x: 1.5, w: 2, c: '#723b1d' },
      { y: 4, x: 3.5, w: 1, c: '#743c17' },
      { y: 4, x: 4.5, w: 1, c: '#3d2719' },
      { y: 5, x: -3.5, w: 1, c: '#502d19' },
      { y: 5, x: -2.5, w: 1, c: '#733c1d' },
      { y: 5, x: -1.5, w: 2, c: '#723b1c' },
      { y: 5, x: 0.5, w: 2, c: '#733a1c' },
      { y: 5, x: 2.5, w: 1, c: '#753a1c' },
      { y: 5, x: 3.5, w: 1, c: '#78391a' },
      { y: 5, x: 4.5, w: 1, c: '#3d271a' },
      { y: 6, x: -2.5, w: 1, c: '#71391e' },
      { y: 6, x: -1.5, w: 1, c: '#763c16' },
      { y: 6, x: -0.5, w: 1, c: '#743b1d' },
      { y: 6, x: 0.5, w: 1, c: '#733a1c' },
      { y: 6, x: 1.5, w: 1, c: '#733a1d' },
      { y: 6, x: 2.5, w: 1, c: '#733b1a' },
      { y: 6, x: 3.5, w: 1, c: '#713c1c' },
      { y: 6, x: 4.5, w: 1, c: '#3e2c22' },
      { y: 7, x: -1.5, w: 1, c: '#683a22' },
      { y: 7, x: -0.5, w: 1, c: '#743c19' },
      { y: 7, x: 0.5, w: 1, c: '#743b1d' },
      { y: 7, x: 1.5, w: 1, c: '#733a1c' },
      { y: 7, x: 2.5, w: 1, c: '#733b1a' },
    ],
  },
  fArm: {
    attachJoint: 'fShoulder',
    pivotSprite: [5.0, 13],
    runs: [
      { y: -7, x: 1.0, w: 1, c: '#e9b285' },
      { y: -7, x: 2.0, w: 1, c: '#e4ad7f' },
      { y: -6, x: 1.0, w: 1, c: '#e6af81' },
      { y: -6, x: 2.0, w: 1, c: '#e3ac7e' },
      { y: -5, x: 1.0, w: 1, c: '#dfa97b' },
      { y: -4, x: 1.0, w: 1, c: '#e2ad7f' },
      // ref (6,10),(6,11),(6,12) — faint perspective-blue: the
      // far arm reading behind/beside the body, connecting up
      // toward the rear hand (Mac request). Desaturated dark
      // navy so it sits back in depth.
      { y: -3, x: 1.0, w: 1, c: '#1a2336' },
      { y: -2, x: 1.0, w: 1, c: '#1a2336' },
      { y: -1, x: 1.0, w: 1, c: '#1a2336' },
    ],
  },
  // ═════════════════════════════════════════════════════════
  // fArmWalk — WALK-ONLY full-thickness rear arm.
  //
  // The default IDLE_PARTS.fArm is a thin 1-col forearm/sleeve
  // designed to peek behind the body in idle (perspective: far
  // arm partially hidden by torso). In walk that thin strip
  // shears into a sliver under the per-row swing scales —
  // there's no body to read as a moving arm.
  //
  // fArmWalk mirrors the bArm's chunky structure: 2-col sleeve
  // (y=-1..-3), 2-col forearm (y=-4,-5), 3-col hand (y=-6,-7).
  //
  // POSITION: shifted INWARD by 1 vs the visible idle peek so
  // the OUTER edge matches idle (forearm/sleeve rightmost at
  // world 2.5 = run.x 1; hand rightmost at world 3.5 = run.x
  // 2). The INNER cols (run.x 0, world 1.5) sit inside the
  // torso silhouette and are over-drawn by the torso pass.
  // At zero swing, only the same set of cols visible in idle
  // shows here — no thickness pop on entering walk. The
  // chunky structure reveals only as the arm swings forward
  // past the torso right edge.
  //
  // HAND ORIENTATION: the lead arm's hand has its extra (3rd)
  // col on the FORWARD side of the forearm (bArm x=0, world
  // -1.5 — forward of the bArm's x=-2,-1 forearm cols since
  // the character faces +x). Both hands point the same
  // direction anatomically — thumbs forward — so the rear-arm
  // hand's extra col also goes on the FORWARD side: x=2,
  // world 3.5, outside the forearm's x=0,1 (world 1.5, 2.5).
  //
  // PERSPECTIVE: drawRiggedWalk renders fArmWalk BEFORE the
  // torso, so any fArm pixel that lands inside the torso
  // silhouette is OVER-DRAWN by the torso — the rear arm
  // sits BEHIND the body where they overlap.
  // ═════════════════════════════════════════════════════════
  fArmWalk: {
    attachJoint: 'fShoulder',
    pivotSprite: [5.0, 13],
    // Live-derived from IDLE_PARTS.fArm so any color change
    // to the idle far-arm sprite propagates to the walk
    // chunky version. STRUCTURE (cols per row) is fixed
    // here — that's what makes the walk arm chunky vs the
    // idle 1-col peek — but every COLOR is looked up at
    // draw time. New cols (the extra inner / forward x's
    // that don't exist in the idle 1-col sprite) take the
    // color of the nearest existing idle col at that row.
    get runs() {
      const idle = IDLE_PARTS.fArm.runs;
      const srcAt = (y, x) => {
        const exact = idle.find((r) => r.y === y && r.x === x);
        if (exact) return exact;
        const sameY = idle.filter((r) => r.y === y);
        if (!sameY.length) return null;
        return sameY.reduce((b, r) => (Math.abs(r.x - x) < Math.abs(b.x - x) ? r : b));
      };
      const layout = [
        { y: -7, xs: [0, 1, 2] },
        { y: -6, xs: [0, 1, 2] },
        { y: -5, xs: [0, 1] },
        { y: -4, xs: [0, 1] },
        { y: -3, xs: [0, 1] },
        { y: -2, xs: [0, 1] },
        { y: -1, xs: [0, 1] },
      ];
      const result = [];
      for (const { y, xs } of layout) {
        for (const x of xs) {
          const src = srcAt(y, x);
          const run = { y, x, w: 1, c: src ? src.c : '#000000' };
          // Carry the classification from the source idle pixel — the getter
          // rebuilds fresh run objects each access, so classifyAllRuns() can't
          // persist _c onto them; without this the walk far-arm renders raw
          // (unrecolored) and ignores the palette.
          if (src) {
            run._c = src._c;
            run._h = src._h;
            run._s = src._s;
            run._l = src._l;
            run._sx = src._sx;
            run._sy = src._sy;
            run._fh = src._fh;
          }
          result.push(run);
        }
      }
      return result;
    },
  },
};

// Draw a single rig-anchored body part at a world position.
// jointX, jointY = world coords of the joint to attach to.
function drawRiggedPart(part, jointX, jointY, p) {
  const z = p.zoom;
  ctx.save();
  ctx.translate(Math.floor(ORIGIN_X), Math.floor(ORIGIN_Y));
  ctx.scale(facing, 1);

  for (const run of part.runs) {
    const out = recolor(run);
    if (out === null) continue;
    const lx = jointX + run.x;
    const ly = jointY + run.y;
    const sx = Math.floor(lx * z);
    const sy = Math.floor(-(ly + 1) * z);
    const sw = Math.ceil(run.w * z);
    const sh = Math.ceil(z);
    ctx.fillStyle = out;
    ctx.fillRect(sx, sy, sw, sh);
  }

  ctx.restore();
}

// ═════════════════════════════════════════════════════════
// drawPack - a procedural rucksack worn on the back. Drawn in
// two phases so the body sits BEHIND the torso (poking out the
// back of the silhouette) while a shoulder strap reads in FRONT.
// Anchored to the mid-spine so it bobs/walks with the body.
// Colors derive from the procedural `pack` palette axis (lit /
// mid / shadow), so each character's pack adapts. The two SIDE
// faces also host the back-weapon holster slots (see packMounts).
// ═════════════════════════════════════════════════════════
function packShade(hex, f) {
  const n = parseInt(hex.slice(1), 16);
  const r = Math.min(255, Math.round(((n >> 16) & 255) * f));
  const g = Math.min(255, Math.round(((n >> 8) & 255) * f));
  const b = Math.min(255, Math.round((n & 255) * f));
  return '#' + ((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1);
}
// Mid-spine anchor + the pack's local box, shared by drawPack and
// packMounts so holster slots line up with the rendered pack.
function packAnchor(j) {
  return { x: (j.shoulderMid.x + j.hipMid.x) / 2, y: (j.shoulderMid.y + j.hipMid.y) / 2 };
}
// Runtime tuning for the pack BODY: position offset + overall size.
// (The strap stays anchored to the shoulder.) Mutable so the prototype
// can dial it; bake the values here once locked.
const PACK_TUNE = { dx: 2, dy: 0.5, scaleX: 1.9, scaleY: 0.95 };
function drawPack(j, p, phase) {
  const z = p.zoom;
  const base = (userPalette.pack && userPalette.pack.base) || '#4a4334';
  const MID = base;
  const LIT = packShade(base, 1.2);
  const DK = packShade(base, 0.72);
  const EDGE = packShade(base, 0.55);
  const STRAP = packShade(base, 0.88);
  const BUCKLE = packShade(base, 1.55);
  const a = packAnchor(j);
  // Body rides the spine anchor + PACK_TUNE (offset/scaled). Straps are
  // anchored to the SHOULDER (same reference as the torso) so they track
  // the shirt identically in every state - no bob drift between idle,
  // walk and stance - and at a fixed size.
  const body = phase === 'body';
  const scx = body ? PACK_TUNE.scaleX : 1;
  const scy = body ? PACK_TUNE.scaleY : 1;
  const ax = body ? a.x + PACK_TUNE.dx : j.shoulderMid.x;
  const ay = body ? a.y + PACK_TUNE.dy : j.shoulderMid.y;
  ctx.save();
  ctx.translate(Math.floor(ORIGIN_X), Math.floor(ORIGIN_Y));
  ctx.scale(facing, 1);
  const px = (dx, dy, c) => {
    ctx.fillStyle = c;
    ctx.fillRect(
      Math.floor((ax + dx * scx) * z),
      Math.floor(-(ay + dy * scy + scy) * z),
      Math.ceil(scx * z),
      Math.ceil(scy * z),
    );
  };

  const rn = (dx, dy, w, c) => {
    for (let i = 0; i < w; i++) px(dx + i, dy, c);
  };

  // Thin strap: half a unit wide, anchored to the INTERIOR edge (toward
  // the body centre). The outer half of the column is dropped so the
  // strap reads as a thin line rather than a full body-width block.
  const full = Math.ceil(z);
  const tw = Math.max(1, Math.round(z * 0.5));
  const spx = (dx, dy, c) => {
    ctx.fillStyle = c;
    const x0 = Math.floor((ax + dx) * z);
    const x = dx > 0 ? x0 : x0 + full - tw; // right keeps left edge, left keeps right edge
    ctx.fillRect(x, Math.floor(-(ay + dy + 1) * z), tw, Math.ceil(z));
  };

  if (phase === 'body') {
    // Original rucksack body: a tall rounded box sitting behind the
    // back (-x). It is drawn BEFORE the torso/arms (see draw order), so
    // everything from the back edge inward is occluded by the body and
    // only the back columns protrude - it never overlaps the character.
    rn(-4, -3, 3, EDGE); // rounded bottom
    rn(-4, -2, 1, EDGE);
    rn(-3, -2, 2, DK);
    rn(-4, -1, 1, EDGE);
    rn(-3, -1, 2, MID);
    rn(-4, 0, 1, EDGE);
    rn(-3, 0, 2, MID);
    rn(-4, 1, 1, EDGE);
    rn(-3, 1, 2, MID);
    rn(-4, 2, 1, EDGE);
    rn(-3, 2, 2, LIT); // upper body catches light
    rn(-4, 3, 4, LIT); // top lid (overhangs toward body)
    rn(-4, 4, 3, MID); // lid top edge
    rn(-4, 0, 3, DK); // cinch strap detail
  } else if (phase === 'strapBack') {
    // Left (far) shoulder strap - thin, interior edge. Drawn just before
    // the back arm so the arm covers it.
    spx(-2, -1, STRAP);
    spx(-2, -2, STRAP);
    spx(-2, -3, STRAP);
    spx(-2, -4, STRAP);
    spx(-2, -5, STRAP);
    spx(-2, -5, BUCKLE);
  } else {
    // Right (near) shoulder strap - thin, interior edge, under the front arm.
    spx(2, -1, STRAP);
    spx(2, -2, STRAP);
    spx(2, -3, STRAP);
    spx(2, -4, STRAP);
    spx(2, -5, STRAP);
    spx(2, -5, BUCKLE);
  }
  ctx.restore();
}
// Side-slot mount points on the pack for the back-weapon holsters.
// Each character facing reveals the NEAR side; the far side is
// hidden behind the pack. Returns world grip anchors per side.
function packMounts(j) {
  const a = packAnchor(j);
  return {
    near: { x: a.x - 2.5, y: a.y + 1 }, // visible side face
    far: { x: a.x - 2.5, y: a.y + 1 }, // same locus; depth differs at draw
    top: a.y + 4,
  };
}

// 5-part decomposition: legs/torso/bArm/head/fArm.
// Draw order is back-to-front for proper occlusion:
//   1. LEGS (lowest layer, behind everything)
//   2. TORSO (shirt, behind arms)
//   3. BACK_ARM (behind body silhouette in side view)
//   4. HEAD (face occludes back hair, but Z within sprite is preserved)
//   5. FRONT_ARM (in front of torso)
function drawRiggedIdle(p, opts = {}) {
  const j = resolveJoints(p);
  drawPack(j, p, 'body'); // rucksack body behind the legs + torso
  // optional: draw carried gear here so it sits in front of the pack but behind the body
  if (opts.afterPackBody) opts.afterPackBody(j, p);
  drawRiggedPart(IDLE_PARTS.legs, j.hipMid.x, j.hipMid.y, p);
  drawRiggedPart(IDLE_PARTS.torso, j.shoulderMid.x, j.shoulderMid.y, p);
  if (opts.afterTorso) opts.afterTorso(j, p);
  drawPack(j, p, 'strapBack'); // left strap, under the back arm
  drawRiggedPart(IDLE_PARTS.bArm, j.bShoulder.x, j.bShoulder.y, p);
  drawHeadAssembled(j.headPivot.x, j.headPivot.y, p); // authored hair styles
  drawPack(j, p, 'strap'); // right strap, under the front arm
  drawRiggedPart(IDLE_PARTS.fArm, j.fShoulder.x, j.fShoulder.y, p);
}

// ═════════════════════════════════════════════════════════
// drawProceduralLeg — ported from Project Fist's parts/legs.js.
//
// Renders one leg row-by-row from hip → knee → foot. Above the
// knee pivot row the X is interpolated hip → knee (thigh
// segment); below it, knee → foot (shin segment). When the foot
// lifts and the knee is pushed forward, the per-row interp
// produces a natural bent-leg silhouette — no rotation, just
// pixel placement following the joint chain.
//
// Each row gets 3 pant pixels:
//   side=-1 (back leg):  outer=cx-1, mid=cx, inner=cx+1 (shadow)
//   side=+1 (front leg): outer=cx+1, mid=cx, inner=cx-1 (shadow)
// Plus a 4th thigh-bulge column on the thigh segment.
// Top row uses darker tones (trunk-shadow). Foot is a 3-wide
// boot block at foot.y.
// ═════════════════════════════════════════════════════════
function drawProceduralLeg(hip, knee, foot, side, p) {
  const z = p.zoom;
  ctx.save();
  ctx.translate(Math.floor(ORIGIN_X), Math.floor(ORIGIN_Y));
  ctx.scale(facing, 1);

  // Palettes sampled DIRECTLY from IDLE_PARTS.legs runs so the
  // walk legs read as the same garment as idle. Row index 0 =
  // just above the boot (deepest pant row); higher indices =
  // toward the hip (warmer tones at top).
  //
  // Each entry: [outer, mid, inner]. side=-1 (back leg) swaps
  // outer/inner so the LIT face stays away from the camera-
  // facing midline; side=+1 (front leg) keeps the conventional
  // order so the lit side catches the light from the front.
  const PANT_PALETTE = [
    // row 0 (just-above-boot, was idle y=-3) — saturated dark
    ['#643e27', '#633e24', '#4d2b21'],
    // row 1 (mid pant, idle y=-2) — bright outer
    ['#5c371c', '#6b3e1f', '#442a19'],
    // row 2 (upper pant, idle y=-1) — warm mid
    ['#5d381d', '#683c21', '#64381d'],
    // row 3 (just-below-hip, idle y=0) — warm top
    ['#59351d', '#683e18', '#613e22'],
    // row 4+ (extras above — same warm top tone if leg is
    // taller than idle's 4 pant rows; only fires when hipBob
    // is at peak and the leg span stretches by 1 row)
    ['#59351d', '#683e18', '#613e22'],
  ];
  // Boot — 2-row dark band sampled from idle's bottom rows
  // (y=-5 and y=-4). Row 0 (ground row, was y=-5) is the
  // darkest; row 1 (just above ground, was y=-4) slightly
  // lighter, transitioning into the pant.
  const BOOT_BOTTOM = ['#231508', '#25170e', '#1f1509']; // outer, mid, inner — was idle y=-5
  const BOOT_TOP = ['#3f2210', '#3f2317', '#211104']; // was idle y=-4

  const hx = Math.round(hip.x);
  const fx = Math.round(foot.x);
  const kx = Math.round(knee.x);
  const legTopY = Math.floor(hip.y);
  const footY = Math.floor(foot.y);
  // Boot occupies footY (ground row) AND footY+1 (just above);
  // pant runs above the boot from footY+2 up to legTopY.
  const pantBotY = footY + 2;
  if (legTopY < pantBotY) {
    // Leg fully collapsed (foot near hip) — just boot.
    drawBoot(fx, footY, foot.y, hip.x - foot.x);
    ctx.restore();
    return;
  }

  // Knee pivot row — midspan of the pant span. Span shrinks
  // with foot lift; pivot rises naturally so the leg folds
  // rather than telescopes.
  const span = legTopY - pantBotY;
  const kneePivotY = legTopY - Math.floor(span * 0.5);

  // PANT — 3 cols per leg matching the per-row IDLE palette.
  // Row index increases from bottom-most pant row up to leg
  // top, mapping into PANT_PALETTE.
  const pantRows = legTopY - pantBotY + 1;
  for (let y = legTopY; y >= pantBotY; y--) {
    let cx;
    if (y >= kneePivotY) {
      const denom = legTopY - kneePivotY;
      const t = denom > 0 ? (legTopY - y) / denom : 0;
      cx = hip.x * (1 - t) + knee.x * t;
    } else {
      const denom = kneePivotY - pantBotY;
      const t = denom > 0 ? (kneePivotY - y) / denom : 1;
      cx = knee.x * (1 - t) + foot.x * t;
    }
    const cxR = Math.round(cx);
    // Map row to palette index: pantBotY → 0, legTopY → pantRows-1
    const rowIdx = Math.min(PANT_PALETTE.length - 1, y - pantBotY);
    const pal = PANT_PALETTE[rowIdx];
    // 3 cols: cxR-1, cxR, cxR+1. side determines which side is outer.
    const outerColor = pal[0];
    const midColor = pal[1];
    const innerColor = pal[2];
    // side<0 = back leg: outer toward -x, inner toward +x (body)
    // side>0 = front leg: outer toward +x, inner toward -x (body)
    if (side < 0) {
      drawLegPixel(cxR - 1, y, outerColor);
      drawLegPixel(cxR, y, midColor);
      drawLegPixel(cxR + 1, y, innerColor);
    } else {
      drawLegPixel(cxR - 1, y, innerColor);
      drawLegPixel(cxR, y, midColor);
      drawLegPixel(cxR + 1, y, outerColor);
    }
  }

  // Boot — 2 rows, 3 cols each. The boot lives at footY and
  // footY+1; sits at foot.x position (which carries through
  // the stride and lift). Both rows are dark.
  drawBoot(fx, footY, foot.y, hip.x - foot.x);

  ctx.restore();

  function drawLegPixel(wx, wy, color) {
    const sx = Math.floor(wx * z);
    const sy = Math.floor(-(wy + 1) * z);
    ctx.fillStyle = color;
    ctx.fillRect(sx, sy, Math.ceil(z), Math.ceil(z));
  }
  function drawBoot(cx, fy, footYReal, hipDx) {
    // Boot 3 cols × 2 rows matching idle's bottom 2 rows.
    // Bottom row (ground, fy) uses BOOT_BOTTOM, top row
    // (fy+1) uses BOOT_TOP (lighter, transition into pant).
    //
    // side-aware col ordering: when the foot is ahead of the
    // hip (hipDx < 0, foot has stepped forward), the toe side
    // is at +x; when behind, toe is at -x. The boot's lighter
    // 'inner' col leans toward the body, darker 'outer' away.
    const bottomOuter = BOOT_BOTTOM[0];
    const bottomMid = BOOT_BOTTOM[1];
    const bottomInner = BOOT_BOTTOM[2];
    const topOuter = BOOT_TOP[0];
    const topMid = BOOT_TOP[1];
    const topInner = BOOT_TOP[2];
    // hipDx < 0 means foot is forward of hip in canonical
    // facing → toe-side is +x. side variable (-1=back leg,
    // +1=front leg) already tracks visible-side orientation
    // for cohesion with pant cols.
    const toeOnRight = side > 0;
    drawLegPixel(cx - 1, fy, toeOnRight ? bottomInner : bottomOuter);
    drawLegPixel(cx, fy, bottomMid);
    drawLegPixel(cx + 1, fy, toeOnRight ? bottomOuter : bottomInner);
    drawLegPixel(cx - 1, fy + 1, toeOnRight ? topInner : topOuter);
    drawLegPixel(cx, fy + 1, topMid);
    drawLegPixel(cx + 1, fy + 1, toeOnRight ? topOuter : topInner);
  }
}

// ═════════════════════════════════════════════════════════
// drawWalkLegsHalf — render half of IDLE_PARTS.legs at the
// walk-current joint positions.
//
// The idle legs sprite is a single artwork with both legs
// baked into one silhouette. The bottom 3 rows (y=-5, -4, -3)
// show the two legs as distinct shapes (back leg pixels at
// negative X, front leg pixels at positive X, with a visible
// gap at the center in y=-4 / y=-3 and a continuous boot row
// at y=-5). The top 3 rows (y=-2, -1, 0) merge into one hip
// block (5 cols, no gap).
//
// For walk, each leg's pixels translate INDEPENDENTLY with
// that leg's foot position: lower rows (y <= -3) shift X by
// (foot.x - baseline_foot_x) and shift Y by foot.y (lift).
// Upper rows (y >= -2) stay anchored at hipMid (the hips
// don't separate during walk; only the lower legs do).
//
// 1-to-1 pixel match with idle: same runs, same colors, same
// half-integer X grid. When feet are at the idle baseline
// positions (no stride, no lift), the walk render is BYTE-
// IDENTICAL to drawing IDLE_PARTS.legs at hipMid.
//
// half: 'back' draws the back leg + hip block (so the hip
//       block is rendered before the body z-order).
//       'front' draws only the front leg pixels (after body,
//       so the front leg sits in front of the torso).
// ═════════════════════════════════════════════════════════
// ═════════════════════════════════════════════════════════
// drawWalkArm — render an arm sprite with per-row X swing.
//
// The arm sprites (fArm/bArm) span rows y=-7 (shoulder cap) to
// y=-1 (hand). For walking arm swing without breaking the
// body-arm seam, the SHOULDER row stays welded to the torso
// (dx=0) while the HAND end gets the full swing X. Rows in
// between linearly interpolate — so the upper arm tilts and
// the forearm trails, producing a natural-looking swing arc
// out of a static sprite.
//
// swingX is the world-X offset to apply at the hand row.
// Caller passes counter-phase to the same-side leg's stride
// so the arms move opposite to the legs (contralateral swing).
// ═════════════════════════════════════════════════════════
// Note: drawWalkTorso REMOVED 2026-05-27. It existed solely
// to recolor two baked skin pixels on the torso (y=-7 and
// y=-6 at x=-1.5) during walk. Those pixels were ownership-
// wrong — they were the inner column of the bArm's HAND
// baked onto the torso. They've been moved to bArm at
// run.x=0 (world x=-1.5 with bShoulder.x=-1.5), and the
// torso's underlying data now carries the correct shirt /
// shoulder colors at those positions. drawRiggedPart can
// render the torso for both idle and walk identically.

function drawWalkArm(part, shoulderX, shoulderY, swingX, p) {
  const z = p.zoom;
  ctx.save();
  ctx.translate(Math.floor(ORIGIN_X), Math.floor(ORIGIN_Y));
  ctx.scale(facing, 1);

  // ═════════════════════════════════════════════════════════
  // Arm articulation — two-joint rig, structural mirror of
  // the legs' rowOffsets. SHOULDER (y=-1, anchored), ELBOW
  // (y=-4, mid-joint at elbowScale), HAND (y=-7, tip at
  // handScale). The interp from shoulder to elbow is linear
  // (1/3, 2/3, full) the same way the leg interp goes from
  // hip (y=0) to knee (y=-3); the interp from elbow to hand
  // uses tuned ratios (1/3, 5/8, full) that preserve the
  // existing whip — y=-6 at 5/8 of handScale gives 0.75
  // instead of the linear 2/3 (~0.8).
  //
  // CURRENT VALUES — elbowScale 0, handScale 1.2 — produce
  // the same per-row scales the previous flat lookup did:
  //   y=-1: 0
  //   y=-2: 0 (= 0 · 1/3)
  //   y=-3: 0 (= 0 · 2/3)
  //   y=-4: 0 (elbow, anchored)
  //   y=-5: 0.4 (= 0 + (1.2 - 0) · 1/3)
  //   y=-6: 0.75 (= 0 + (1.2 - 0) · 5/8)
  //   y=-7: 1.2 (hand)
  // Animation byte-identical; the rig is just exposed as
  // two tunable parameters so future tweaks (e.g., an
  // elbowPush mirror of the leg's kneePush) can hook in
  // without touching the row-by-row table.
  // ═════════════════════════════════════════════════════════
  function rowSwingScale(rowY) {
    const elbowScale = 0;
    const handScale = 1.2;
    switch (rowY) {
      case -1:
        return 0;
      case -2:
        return elbowScale * (1 / 3);
      case -3:
        return elbowScale * (2 / 3);
      case -4:
        return elbowScale;
      case -5:
        return elbowScale + (handScale - elbowScale) * (1 / 3);
      case -6:
        return elbowScale + (handScale - elbowScale) * (5 / 8);
      case -7:
        return handScale;
      default:
        return 0;
    }
  }

  for (const run of part.runs) {
    const dx = swingX * rowSwingScale(run.y);
    const lx = shoulderX + run.x + dx;
    const ly = shoulderY + run.y;
    const sx = Math.floor(lx * z);
    const sy = Math.floor(-(ly + 1) * z);
    ctx.fillStyle = recolor(run);
    ctx.fillRect(sx, sy, Math.ceil(run.w * z), Math.ceil(z));
  }

  ctx.restore();
}

function drawWalkLegsHalf(j, p, half, drawHipBlock) {
  const z = p.zoom;
  ctx.save();
  ctx.translate(Math.floor(ORIGIN_X), Math.floor(ORIGIN_Y));
  ctx.scale(facing, 1);

  const isBack = half === 'back';
  // Foot stride offset. interpWalkKeyframes already multiplies the
  // step by `facing` (it bakes the flip into the resolved foot x), and
  // this function then draws inside ctx.scale(facing, 1) - a double
  // flip (facing^2 = 1) that left the legs striding the same screen
  // direction whichever way the body faced (moonwalk when facing left).
  // Multiply by `facing` here to undo the baked-in flip, leaving a
  // facing-neutral local stride that the scale() then mirrors
  // correctly. facing=+1 is unchanged, so right-facing walks are
  // unaffected; this only corrects the left-facing case.
  const stepDx = (isBack ? j.bFoot.x - p.bFootX : j.fFoot.x - p.fFootX) * facing;
  const liftDy = isBack ? j.bFoot.y : j.fFoot.y;

  // Knee forward push during lift — knee.x = (hip + foot)/2
  // + push. Hip stays anchored, so knee_offset relative to
  // baseline = stepDx/2 + push.
  const KNEE_FWD_PUSH = 1.5;
  const kneePush = liftDy * KNEE_FWD_PUSH;
  const kneeOffset = stepDx * 0.5 + kneePush;

  // Whole-leg per-row deformation, piecewise linear through
  // hip(y=0) → knee(y=-3) → foot(y=-5). All 6 rows of the leg
  // participate so the thigh visibly tilts at the hip too,
  // not just the lower 4 rows.
  //   y= 0 (hip top): anchor, dx=0
  //   y=-1: 1/3 toward knee
  //   y=-2: 2/3 toward knee
  //   y=-3 (knee): full knee offset
  //   y=-4: midpoint knee→foot
  //   y=-5 (foot): full foot offset
  function rowOffsets(rowY) {
    switch (rowY) {
      case 0:
        return { dx: 0, dy: 0 };
      case -1:
        return { dx: kneeOffset * (1 / 3), dy: liftDy * 0.2 };
      case -2:
        return { dx: kneeOffset * (2 / 3), dy: liftDy * 0.4 };
      case -3:
        return { dx: kneeOffset, dy: liftDy * 0.6 };
      case -4:
        return { dx: (kneeOffset + stepDx) * 0.5, dy: liftDy * 0.8 };
      case -5:
        return { dx: stepDx, dy: liftDy };
      default:
        return { dx: 0, dy: 0 };
    }
  }

  // The 5-col hip block at y=0 is the topmost row. Renders
  // with drawHipBlock pass only, anchored at hipMid — top of
  // the hip never separates. The y=-1 row (formerly part of
  // the hip block) now splits into back/front halves and
  // participates in the per-leg deformation: the upper-thigh
  // also tilts with each foot at small amplitude.
  for (const run of IDLE_PARTS.legs.runs) {
    if (run.y === 0) {
      // Hip top row: always anchored, drawn on background pass
      if (!drawHipBlock) continue;
      const lx = j.hipMid.x + run.x;
      const ly = j.hipMid.y + run.y;
      const sx = Math.floor(lx * z);
      const sy = Math.floor(-(ly + 1) * z);
      ctx.fillStyle = recolor(run);
      ctx.fillRect(sx, sy, Math.ceil(run.w * z), Math.ceil(z));
      continue;
    }

    // Hip-seam pixels at y=-1, x=-0.5 (sprite 3,4) and
    // x=0.5 (sprite 4,4) stay ANCHORED at hipMid even
    // during stride. If they travelled with their leg they
    // would cross the centerline at peak stride and overlap
    // the opposite leg's pant pixels. Anchored, they form a
    // permanent hip seam — both legs still connect to the
    // body at the same place regardless of stride.
    if (run.y === -1 && (run.x === -0.5 || run.x === 0.5)) {
      if (!drawHipBlock) continue;
      const lx = j.hipMid.x + run.x;
      const ly = j.hipMid.y + run.y;
      const sx = Math.floor(lx * z);
      const sy = Math.floor(-(ly + 1) * z);
      ctx.fillStyle = recolor(run);
      ctx.fillRect(sx, sy, Math.ceil(run.w * z), Math.ceil(z));
      continue;
    }

    // Rows y=-1 through y=-5 (except the anchored seam pixels
    // above) split by X sign and animate with each foot.
    const isBackPixel = run.x < 0;
    if (isBackPixel !== isBack) continue;

    const off = rowOffsets(run.y);
    let dx = off.dx;
    let dy = off.dy;

    // Top-right pant pixel — y=-1 at canonical x=+1.5, the
    // front leg's only y=-1 pant col. Above it sits the
    // anchored y=0 belt at the same canonical x. With stride
    // dx applied, the y=-1 col jogs left/right by ~0.17 world
    // units (~2 screen px) relative to the anchored y=0 above,
    // showing a single-pixel offset where the pant top edge
    // meets the belt. Anchored to eliminate that jog.
    if (run.y === -1 && run.x === 1.5) {
      dx = 0;
      dy = 0;
    }

    // Foot toe-down — only at the boot row (y=-5) during lift.
    // INTEGER Y offset only (no fractional drops that would
    // break the boot's pixel-row coherence). At peak lift:
    //   heel = full lift_y (highest)
    //   mid  = full lift_y (paired with heel for sprite mass)
    //   toe  = lift_y - 1  (1 row below — toe touches ground)
    // The original toe-pixel color (#3f2210, the lighter idle
    // 'bridge' tone) breaks the shoe silhouette when isolated
    // below the heel. Override with the heel/mid dark shoe
    // tone so the dropped toe reads as part of the boot.
    let drawColor = recolor(run);
    if (run.y === -5 && liftDy > 0) {
      const isToe = isBack ? run.x === -0.5 : run.x === 2.5;
      if (isToe) {
        dy -= 1;
        // Heel-dark tone for the dropped toe — looked up from
        // IDLE_PARTS.legs at the back-boot outer pixel so any
        // edit to that pixel's color propagates to the lifted-
        // toe override (previously a hardcoded copy).
        drawColor = recolor(IDLE_PARTS.legs.runs.find((r) => r.y === -5 && r.x === -2.5));
      }
    }

    const lx = j.hipMid.x + run.x + dx;
    const ly = j.hipMid.y + run.y + dy;
    const sx = Math.floor(lx * z);
    const sy = Math.floor(-(ly + 1) * z);
    ctx.fillStyle = drawColor;
    ctx.fillRect(sx, sy, Math.ceil(run.w * z), Math.ceil(z));
  }

  // Connector pant pixel at y=-1 — bridges the gap that opens
  // between the anchored hip-seam and the leg's moving outer
  // pixels during stride. Drawn on the leg-pass (back or front)
  // at the position where the seam pixel WOULD have been if it
  // travelled with the leg.
  //
  // For the back leg pass: connector at run.x = -0.5 + stepDx
  // — extends the back leg's hip-row out toward whatever
  // direction the leg is striding.
  // For the front leg pass: connector at run.x = 0.5 + stepDx.
  //
  // Without this, anchoring the seam at -0.5/0.5 leaves the
  // moving outer-pant pixels (x=-2.5,-1.5 back; x=1.5 front)
  // disconnected from the hip seam during stride.
  if (Math.abs(stepDx) > 0.05) {
    const seamX = isBack ? -0.5 : 0.5;
    // Connector color looked up from IDLE_PARTS.legs at the
    // y=-1 hip-seam pixel for this side — back uses x=-0.5,
    // front uses x=+0.5 (the anchored seam pixels). Edits to
    // those idle pixels now propagate to the connector,
    // which previously held a hardcoded copy.
    const seamColor = recolor(IDLE_PARTS.legs.runs.find((r) => r.y === -1 && r.x === seamX));
    const cx = seamX + stepDx;
    const cy = -1 + liftDy * 0.2; // matches y=-1's lift fraction
    const lx = j.hipMid.x + cx;
    const ly = j.hipMid.y + cy;
    const sx = Math.floor(lx * z);
    const sy = Math.floor(-(ly + 1) * z);
    ctx.fillStyle = seamColor;
    ctx.fillRect(sx, sy, Math.ceil(z), Math.ceil(z));
  }

  ctx.restore();
}

// ═════════════════════════════════════════════════════════
// RIGGED WALK — z-order with LEAD (back-half, visually LEFT)
// leg on TOP.
//
// Three explicit passes:
//   1. background leg + hip block (drawn before body)
//   2. body (torso, arms, head)
//   3. foreground leg (drawn after body, on top)
//
// Per Mac 2026-05-27 the LEAD leg (run.x < 0 side, visually
// the LEFT-of-image leg under facing=+1) must OVERLAP the
// other leg. So background = 'front' half (x >= 0), foreground
// = 'back' half (x < 0). Hip block is rendered with the
// background pass so it sits behind the torso.
// ═════════════════════════════════════════════════════════
function drawRiggedWalk(p) {
  const j = resolveJoints(p);

  // Arm swing — contralateral to same-side leg. When a foot
  // strides forward, the same-side arm swings BACK and vice
  // versa. Amplitude is 1.5x the leg's stepDx for visible
  // swing on a small sprite; the per-row interp in drawWalkArm
  // anchors the shoulder (no torso-arm seam break) while the
  // hand carries the full swing.
  const ARM_SWING_AMP = 2.6;
  const bSwingX = -(j.bFoot.x - p.bFootX) * ARM_SWING_AMP;
  // Rear arm — ASYMMETRIC. Forward swing damped hard (don't
  // reach far to the right out past the body); backward swing
  // kept at full amplitude so the arm reads as swinging behind
  // the body. fSwingX < 0 = swinging backward (toward body),
  // > 0 = swinging forward (away from body).
  let fSwingX = -(j.fFoot.x - p.fFootX) * ARM_SWING_AMP;
  if (fSwingX > 0) fSwingX *= 0.2;

  // Background pass — 'front' half (x>=0 pixels) + hip block.
  // Z-order: rear arm (fArm) goes BEFORE torso so the torso
  // hides any fArm pixels that swing into the body silhouette
  // — perspective-correct hide for the far arm. Lead arm
  // (bArm) stays AFTER torso (near arm, visible on top).
  drawPack(j, p, 'body'); // rucksack body behind the legs + torso
  drawWalkLegsHalf(j, p, 'front', /*drawHipBlock=*/ true);
  drawWalkArm(IDLE_PARTS.fArmWalk, j.fShoulder.x, j.fShoulder.y, fSwingX, p);
  drawRiggedPart(IDLE_PARTS.torso, j.shoulderMid.x, j.shoulderMid.y, p);
  drawPack(j, p, 'strapBack'); // left strap, under the lead arm
  drawWalkArm(IDLE_PARTS.bArm, j.bShoulder.x, j.bShoulder.y, bSwingX, p);
  drawHeadAssembled(j.headPivot.x, j.headPivot.y, p);
  drawPack(j, p, 'strap'); // right strap in front of the chest
  // Foreground pass — lead leg ('back' half) on top.
  drawWalkLegsHalf(j, p, 'back', /*drawHipBlock=*/ false);
}

// ═════════════════════════════════════════════════════════
// drawHybridFrame — full-body composer for the new extracted
// animations (weapon hold, melee swing). Composition mirrors
// drawRiggedWalk exactly:
//   1. The extracted FRAME body in full (no idle parts mixed in)
//   2. drawHeadAssembled on top for hair persistence
//
// These frames were extracted at idle scale (7x22) so the chin
// sits at world y=14 — matches REST.headPivotY exactly.
// ═════════════════════════════════════════════════════════
function drawHybridFrame(frame, p) {
  drawWalkFramePart(frame.body, frame.anchorX, p, 0);
  drawHeadAssembled(0, REST.headPivotY, p);
}

// ═════════════════════════════════════════════════════════
// drawWeaponHold — 7-frame slow transition idle → weapon-ready
// stance.
// ═════════════════════════════════════════════════════════
function drawWeaponHold(p) {
  const speed = p.weaponHoldSpeed != null ? p.weaponHoldSpeed : 1.0;
  const cycle = af * speed * 0.15;
  const n = WEAPON_HOLD_FRAMES.length;
  let idx = Math.floor((((cycle % 1) + 1) % 1) * n) % n;
  if (typeof window !== 'undefined' && window['__forceFrameIdx'] != null) {
    idx = window['__forceFrameIdx'] % n;
  }
  drawHybridFrame(WEAPON_HOLD_FRAMES[idx], p);
}

// ═════════════════════════════════════════════════════════
// drawMeleeSwing — 8-frame overhead swing attack.
// ═════════════════════════════════════════════════════════
function drawMeleeSwing(p) {
  const speed = p.meleeSwingSpeed != null ? p.meleeSwingSpeed : 1.0;
  const cycle = af * speed * 0.4;
  const n = MELEE_SWING_FRAMES.length;
  let idx = Math.floor((((cycle % 1) + 1) % 1) * n) % n;
  if (typeof window !== 'undefined' && window['__forceFrameIdx'] != null) {
    idx = window['__forceFrameIdx'] % n;
  }
  drawHybridFrame(MELEE_SWING_FRAMES[idx], p);
}

// ─────────────────────────────────────────────────────────
// Frame selection: which extracted reference frame is active
// right now, given mode + accumulated time (`af`).
//
// Each animation state has its own frame rate. Frame indices
// wrap modulo state's frame count for looping anims.
//
// 'static' mode = idle frame 1, no anim.
// ─────────────────────────────────────────────────────────
const FRAME_RATES = {
  idle: 4, // 4 fps — 4 frames / 1s breathing cycle
  walk: 12, // 12 fps — 8 frames / 0.67s
  'weapon-hold': 6, // 6 fps — 7 frames / ~1.2s slow transition
  melee: 18, // 18 fps — 8 frames / 0.44s fast swing
  aim: 4, // 4 fps — subtle gun adjustments
  shoot: 12, // 12 fps — 4 frames / 0.33s, fast snap
};

// ─── Init: classify every pixel run by sprite-Y zone ──
// After this runs, every run carries _c / _t / _sx / _sy.
classifyAllRuns();
buildHeadPartsByStyle();

function getCurrentFrame() {
  if (mode === 'static') return ALL_FRAMES.idle[0];
  const frames = ALL_FRAMES[mode];
  if (!frames || frames.length === 0) return ALL_FRAMES.idle[0];
  // Debug override for screenshot tooling
  if (typeof window !== 'undefined' && window['__forceFrameIdx'] != null) {
    return frames[window['__forceFrameIdx'] % frames.length] || frames[0];
  }
  const fps = FRAME_RATES[mode] || 6;
  const idx = Math.floor(af * fps) % frames.length;
  return frames[idx];
}

// ─────────────────────────────────────────────────────────
// Grid coordinate overlay — draws the native sprite grid with
// x/y axis numbers, using the SAME pixel→screen mapping as
// drawReferenceFrame. Lets Mac screenshot and refer to exact
// cells: "make (1,10) skin", "(6,8) is wrong", etc.
//
// Coordinate convention shown matches the run data:
//   x = 0..W-1  (sprite columns, left to right)
//   y = 0..H-1  (sprite rows, 0 = bottom, increasing UP)
// ─────────────────────────────────────────────────────────
function drawGridOverlay(p) {
  const frame = getCurrentFrame();
  const W = frame.size[0];
  const H = frame.size[1];
  const z = p.zoom;
  ctx.save();
  ctx.translate(Math.floor(ORIGIN_X), Math.floor(ORIGIN_Y));
  // NOTE: overlay is NOT facing-flipped — coords stay absolute
  // so screenshots are unambiguous regardless of facing.

  // cell borders
  ctx.strokeStyle = 'rgba(120,200,255,0.35)';
  ctx.lineWidth = 1;
  const x0 = -frame.anchorX;
  for (let gx = 0; gx <= W; gx++) {
    const sx = Math.floor((x0 + gx) * z);
    ctx.beginPath();
    ctx.moveTo(sx, -H * z);
    ctx.lineTo(sx, 0);
    ctx.stroke();
  }
  for (let gy = 0; gy <= H; gy++) {
    const sy = Math.floor(-gy * z);
    ctx.beginPath();
    ctx.moveTo(x0 * z, sy);
    ctx.lineTo((x0 + W) * z, sy);
    ctx.stroke();
  }

  // axis numbers
  ctx.fillStyle = 'rgba(150,220,255,0.9)';
  ctx.font = `${Math.max(8, Math.floor(z * 0.5))}px monospace`;
  ctx.textBaseline = 'middle';
  // x labels along the top
  ctx.textAlign = 'center';
  for (let gx = 0; gx < W; gx++) {
    const cx = Math.floor((x0 + gx + 0.5) * z);
    ctx.fillText(String(gx), cx, -H * z - z * 0.5);
  }
  // y labels down the left
  ctx.textAlign = 'right';
  for (let gy = 0; gy < H; gy++) {
    const cy = Math.floor(-(gy + 0.5) * z);
    ctx.fillText(String(gy), x0 * z - 3, cy);
  }

  ctx.restore();
}

// ═══════════════════════════════════════════════════════════════
// Public exports
// ═══════════════════════════════════════════════════════════════

// Pose factory — each consumer gets its own deep-cloned pose so
// mutations (slider updates, walk param tweaks) don't bleed
// across prototypes. The `pose` const inside the rig body is the
// canonical default; this function clones it.
export function createDefaultPose() {
  return JSON.parse(JSON.stringify(pose));
}

export {
  // Drawing entry points
  drawRiggedIdle,
  drawRiggedWalk,
  drawWeaponHold,
  drawMeleeSwing,
  drawHead,
  drawHeadAssembled,
  drawReferenceFrame,
  drawGround,
  drawGridOverlay,
  drawJointLabels,
  drawRiggedPart,
  drawPack,
  packAnchor,
  packMounts,
  PACK_TUNE,
  drawWalkFramePart,
  drawWalkLegsHalf,
  drawWalkArm,
  drawHybridFrame,

  // Solvers / utilities
  resolveJoints,
  interpWalkKeyframes,
  solveElbow,
  solveArm,
  worldToScreen,
  recolor,
  dot,
  bone,
  getCurrentFrame,

  // Data
  IDLE_PARTS,
  ALL_FRAMES,
  WALK_KEYFRAMES,
  WEAPON_HOLD_FRAMES,
  MELEE_SWING_FRAMES,
  REST,
  JOINTS,
  JOINT_BY_NAME,
  FRAME_RATES,
  DEFAULT_PALETTE,
  userPalette,
  savePalette,

  // IK constants
  L1_ARM,
  L2_ARM,
  L1_LEG,
  L2_LEG,
  ARM_STRETCH,
};
