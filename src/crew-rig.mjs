// ═══════════════════════════════════════════════════════════════
// crew-rig.mjs — THE BARREL over src/rig/
//
// [[Crew Rig Arc]] (2026-07-23): the 7,261-line monolith became a
// package and this file became its front door. Nothing is defined
// here except createDefaultPose; every other name re-exports from
// its sovereign home:
//
//   rig/state.js      the live driver state (canvas/ctx/origin/
//                     facing/mode/af as LIVE ESM bindings) + init,
//                     setState, getMode, getFacing
//   rig/frames.js     the data catalogues — frames, keyframes,
//                     joints, REST, limb lengths
//   rig/customize.js  piece 9 — palettes, the per-pixel HSL
//                     engine, classifier, hair, recolor
//   rig/draw.js       solvers, primitives, the head sprite
//                     system, pack, walk renderers, frame anims,
//                     and the canonical default `pose`
//
// CONSUMERS: the game imports five names (stargazeScene: init,
// setState, createDefaultPose, drawRiggedIdle, setPalette); the
// three prototype HTMLs (crew-rig, movement, weapon-stance)
// consume the wide surface below. The public API is this barrel's
// export set — importing the sub-modules directly is fine inside
// src/rig, and everyone else comes through the door.
// ═══════════════════════════════════════════════════════════════

export { init, setState, getMode, getFacing } from './rig/state.js';

export { setPalette, DEFAULT_PALETTE, userPalette, savePalette, recolor } from './rig/customize.js';

export {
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

export {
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
  resolveJoints,
  interpWalkKeyframes,
  solveElbow,
  solveArm,
  worldToScreen,
  dot,
  bone,
  getCurrentFrame,
  FRAME_RATES,
  ARM_STRETCH,
} from './rig/draw.js';

import { pose } from './rig/draw.js';

// ─── Pose factory — each consumer gets its own deep-cloned pose so
// mutations never bleed across prototypes. The `pose` const in
// rig/draw.js is the canonical default; this clones it.
export function createDefaultPose() {
  return JSON.parse(JSON.stringify(pose));
}
