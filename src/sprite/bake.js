// ─────────────────────────────────────────────────────────────────
// Bake — split a composed body into rig-anchored run-lists.
//
// Output format matches IDLE_PARTS in crew-rig-prototype.html so the
// existing drawRiggedPart renderer accepts it without modification:
//
//   {
//     legs:  { attachJoint, pivotSprite, runs },
//     torso: { attachJoint, pivotSprite, runs },
//     bArm:  { attachJoint, pivotSprite, runs },
//     head:  { attachJoint, pivotSprite, runs },
//     fArm:  { attachJoint, pivotSprite, runs },
//   }
//
// Each `runs` entry: { y, x, w, c } where:
//   y, x are RELATIVE TO THE PART'S JOINT (joint at origin).
//   y increases UP, x increases FORWARD (sprite-Y, signed-X).
//   c is the hex color.
//
// Part anchor Y in world coords (matches REST):
//   legs   → hipMidY     = 5    (pixels span y=0..4)
//   torso  → shoulderMidY = 13  (pixels span y=5..12)
//   head   → headPivotY  = 14   (pixels span y=14..21)
//   bArm   → bShoulderY  = 13   (arm sprite-y 0..7 → world 6..13)
//   fArm   → fShoulderY  = 13
// ─────────────────────────────────────────────────────────────────

import { LM } from './anatomy.js';

const PART_BOUNDS = {
  // Each part covers a Y range in trunk-grid sprite coords.
  // Joint anchor's Y is the value below; pixel run y = (pixelY - anchorY).
  legs: { anchorY: LM.BRIEF_BAND, yMin: 0, yMax: 4 }, // anchor=5,  pixels 0..4
  torso: { anchorY: LM.SHOULDER, yMin: 5, yMax: 13 }, // anchor=13, pixels 5..13 (includes shoulder row)
  head: { anchorY: LM.CHIN, yMin: 14, yMax: 21 }, // anchor=14, pixels 14..21
};

/**
 * Bake the trunk grid into legs / torso / head parts.
 * @param {object} trunk — Grid instance (see grid.js)
 * @returns {object} { legs, torso, head } parts dict
 */
function bakeTrunk(trunk) {
  const parts = { legs: null, torso: null, head: null };

  for (const [name, b] of Object.entries(PART_BOUNDS)) {
    const runs = [];
    for (let y = b.yMin; y <= b.yMax; y++) {
      for (let x = -trunk.anchorX; x <= trunk.width - trunk.anchorX - 1; x++) {
        const c = trunk.get(x, y);
        if (c === '') continue;
        runs.push({
          y: y - b.anchorY, // relative to joint
          x: x - 0.5, // match IDLE_PARTS sub-pixel convention
          w: 1,
          c,
        });
      }
    }
    parts[name] = {
      attachJoint: name === 'legs' ? 'hipMid' : name === 'torso' ? 'shoulderMid' : 'headPivot',
      pivotSprite: pivotForPart(name, trunk),
      runs,
    };
  }
  return parts;
}

// The "pivotSprite" field is informational (used by debug overlays).
// It records where the joint anchor sits in original sprite coords.
function pivotForPart(name, trunk) {
  const anchorY = PART_BOUNDS[name].anchorY;
  return [trunk.anchorX, anchorY];
}

/**
 * Bake one arm grid into a rig-attached run-list.
 *
 * The arm grid is laid out so sprite-y=0 is the HAND (bottom) and
 * sprite-y=7 is the SHOULDER (top). The shoulder joint anchor maps
 * to grid sprite-y=7 — so run y values run from -7 (hand) to 0
 * (shoulder), matching IDLE_PARTS.bArm/fArm convention.
 *
 * For arm X: arms in REST sit at front/back shoulder X (±1.5 from
 * body center). The arm grid is authored shoulder-local (x=0 is the
 * shoulder column). We emit runs with X relative to the shoulder so
 * the renderer's `j.bShoulder.x + run.x` math hits the right column.
 *
 * The reference IDLE_PARTS uses integer arm X (-2, -1 for bArm; +1, +2
 * for fArm). Those are LEGACY positions relative to body anchor, not
 * shoulder. Our cleaner convention is arm-local — back arm grid x=0
 * means "directly under back shoulder" — and the renderer handles the
 * shoulder offset.
 *
 * @param {object} arm — Grid instance (see grid.js)
 * @param {'back'|'front'} side
 * @returns {object} { attachJoint, pivotSprite, runs }
 */
function bakeArm(arm, side) {
  // Place arm pixels at the right world X.
  //
  // Body world-x extent at shoulders: centers from -2.5 to +1.5
  // (5 pixels). Shoulder joints at world x = ±1.5.
  //
  // Target world-x for arm pixels (1 column past body edge):
  //   bArm shaft (outer) at world -3.5 → run x = -3.5 - (-1.5) = -2
  //   bArm hand  (inner) at world -2.5 → run x = -1
  //   fArm shaft (outer) at world +2.5 → run x = +2.5 - (+1.5) = +1
  //   fArm hand  (outer forward) at world +3.5 → run x = +2
  //
  // Arm grid is authored shoulder-local: local x=0 is the shaft,
  // local x=+1 is the hand-widen column (in +X / forward direction).
  // Since hand-widen always points forward in world space, the
  // mapping per side is a simple additive offset (NOT a mirror):
  //   bArm: run.x = local_x - 2     (local 0 → -2, local 1 → -1)
  //   fArm: run.x = local_x + 1     (local 0 → +1, local 1 → +2)
  const offset = side === 'back' ? -2 : 1;
  const runs = [];
  for (let y = 0; y < arm.height; y++) {
    for (let x = -arm.anchorX; x <= arm.width - arm.anchorX - 1; x++) {
      const c = arm.get(x, y);
      if (c === '') continue;
      runs.push({
        y: y - 7, // shoulder at sprite-y=7 → run y=0
        x: x + offset,
        w: 1,
        c,
      });
    }
  }
  return {
    attachJoint: side === 'back' ? 'bShoulder' : 'fShoulder',
    pivotSprite: [0, 7],
    runs,
  };
}

/**
 * Bake a composed base body into the full rig parts dict.
 *
 * @param {{trunk, bArm, fArm}} composed — from compose.composeBase
 * @returns {{legs, torso, bArm, head, fArm}} parts ready for drawRiggedPart
 */
export function bakeParts(composed) {
  const trunkParts = bakeTrunk(composed.trunk);
  return {
    legs: trunkParts.legs,
    torso: trunkParts.torso,
    bArm: bakeArm(composed.bArm, 'back'),
    head: trunkParts.head,
    fArm: bakeArm(composed.fArm, 'front'),
  };
}
