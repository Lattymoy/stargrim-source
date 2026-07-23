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

// (getOrigin/getCanvas/getCtx/getAf stay OFF the barrel: the dead-code
// ledger ruled them unused through it, and their deferral now lives with
// their new home in rig/state.js -- S5 adjudicates on prototype evidence.)
export { init, setState, getMode, getFacing } from './rig/state.js';
import { canvas, ctx, ORIGIN_X, ORIGIN_Y, facing, mode, af } from './rig/state.js';
export { setPalette } from './rig/customize.js';
import {
  PALETTE,
  DEFAULT_PALETTE,
  userPalette,
  savePalette,
  recolor,
  HAIR_STYLES,
  HEAD_BASE_FACE,
  HEAD_BASE_SCALP,
  classifyAllRuns,
  classifyAuthored,
  drawHairExtras,
} from './rig/customize.js';
import {
  L1_ARM,
  L2_ARM,
  L1_LEG,
  L2_LEG,
  WALK_KEYFRAMES,
  REST,
  WEAPON_HOLD_FRAMES,
  MELEE_SWING_FRAMES,
  JOINTS,
  JOINT_BY_NAME,
  ALL_FRAMES,
  IDLE_PARTS,
} from './rig/frames.js';

// (the live driver state -- canvas/ctx/origin/facing/mode/af + init /
// setState / accessors -- moved to src/rig/state.js: [[Crew Rig Arc]] S2,
// pulled forward because piece 9 draws.)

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
// (the frame/data catalogues — WALK_KEYFRAMES, REST, WEAPON_HOLD_FRAMES,
// MELEE_SWING_FRAMES, JOINTS, JOINT_BY_NAME, ALL_FRAMES, IDLE_PARTS and the
// limb-length constants — moved to src/rig/frames.js: [[Crew Rig Arc]] S1.)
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

// ─────────────────────────────────────────────────────────
// MELEE_SWING_FRAMES — 8-frame no-weapon overhead swing.
// idle → wind-up → raise → swing-down → follow-through →
// recover → return → idle. Same hybrid composition: idle
// legs + extracted frame upper body + assembled head.
// ─────────────────────────────────────────────────────────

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
// (PROCEDURAL CUSTOMIZATION piece 9 whole -- palettes, colour math, the
// classifier, texture engine, hair, recolor, HAIR_STYLES -- moved to
// src/rig/customize.js: [[Crew Rig Arc]] S2.)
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
