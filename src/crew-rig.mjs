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
  pose,
  solveElbow,
  solveArm,
  interpWalkKeyframes,
  drawWalkFramePart,
  drawJointLabels,
  resolveJoints,
  worldToScreen,
  dot,
  bone,
  drawGround,
  drawHeadAssembled,
  drawHead,
  drawReferenceFrame,
  drawRiggedPart,
  packAnchor,
  drawPack,
  packMounts,
  PACK_TUNE,
  drawRiggedIdle,
  drawWalkArm,
  drawWalkLegsHalf,
  drawRiggedWalk,
  drawHybridFrame,
  drawWeaponHold,
  drawMeleeSwing,
  getCurrentFrame,
  drawGridOverlay,
  ARM_STRETCH,
  FRAME_RATES,
} from './rig/draw.js';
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

// (the RIG BODY whole -- solvers, primitives, the head system, pack, walk
// row-renderers, frame anims, and the canonical default pose -- moved to
// src/rig/draw.js: [[Crew Rig Arc]] S3, the staged S3+S4 collapsed.)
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
