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
  // 21×49 FRONT VIEW: brief band y=21, shoulder y=36, chin y=38.
  legs: { anchorY: LM.BRIEF_BAND, yMin: 0, yMax: 20 }, //  anchor=21, pixels 0..20 (21 rows)
  torso: { anchorY: LM.SHOULDER, yMin: 21, yMax: 37 }, // anchor=36, pixels 21..37 (17 rows, includes neck)
  head: { anchorY: LM.CHIN, yMin: 38, yMax: 48 }, //      anchor=38, pixels 38..48 (11 rows)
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
          x, //               integer X (front view, anchorX=5, symmetric -5..+5)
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
  // FRONT VIEW (21×49): shoulder joints at world x = ±6.
  // Arm grid local x=0 is the OUTER column (away from body),
  // local x=+1 is the INNER column (toward body).
  //
  // Both arms hang OUTSIDE body. Arm shaft outer at world x = ±7
  // (1 column outside the body shoulder edge at ±6). Body torso below
  // shoulder is 9 wide (x=-4..+4), so arms at x=±6..±7 stand clear
  // of the torso silhouette.
  //
  // Wait — that creates the same gap problem as iter09. Better:
  // arm shaft INNER at world x = ±6 (body shoulder column), outer at
  // ±7. Body shoulder ROW (y=36) is 13 wide (x=-6..+6) so arm overlaps
  // body shoulder. Below the shoulder, body narrows to 9 wide (x=-4..+4),
  // arms continue at world x=±6..±7, standing clear as visible limbs.
  //
  // So shoulder joint at world ±6 — arm inner (local x=+1) lands AT
  // body shoulder column (run.x = 0), arm outer (local x=0) lands at
  // ±7 (run.x = -1 for left, +1 for right).
  //
  // Mapping:
  //   bArm (left):  local 0 → run.x = -1; local 1 → run.x = 0
  //                 formula: run.x = local_x - 1
  //   fArm (right): local 0 → run.x = +1; local 1 → run.x = 0
  //                 formula: run.x = 1 - local_x
  const runs = [];
  for (let y = 0; y < arm.height; y++) {
    for (let x = -arm.anchorX; x <= arm.width - arm.anchorX - 1; x++) {
      const c = arm.get(x, y);
      if (c === '') continue;
      const runX = side === 'back' ? x - 1 : 1 - x;
      runs.push({
        y: y - 14, // shoulder at sprite-y=14 (top of 15-tall arm) → run y=0
        x: runX,
        w: 1,
        c,
      });
    }
  }
  return {
    attachJoint: side === 'back' ? 'bShoulder' : 'fShoulder',
    pivotSprite: [0, 14],
    runs,
  };
}

/**
 * Bake a composed base body into the full rig parts dict.
 *
 * @param {{trunk, bArm, fArm}} composed — from compose.composeBase
 * @returns {object} parts ready for drawRiggedPart
 */
export function bakeParts(composed) {
  const trunkParts = bakeTrunk(composed.trunk);
  // Split legs by X sign so each leg attaches at its own hip joint.
  // Used by the prototype to rotate each leg independently per stride
  // during walk mode. Old `legs` part kept for back-compat (other
  // callers that still want one rigid sprite attached at hipMid).
  const legs = trunkParts.legs;
  const leftLeg = splitLegBySign(legs, -1, 'bHip'); // x < 0 → left leg, attaches at left hip
  const rightLeg = splitLegBySign(legs, +1, 'fHip'); // x > 0 → right leg, attaches at right hip
  return {
    legs, // legacy: combined legs (back-compat)
    leftLeg, // NEW: left leg only, attaches at bHip (world x=-2)
    rightLeg, // NEW: right leg only, attaches at fHip (world x=+2)
    torso: trunkParts.torso,
    bArm: bakeArm(composed.bArm, 'back'),
    head: trunkParts.head,
    fArm: bakeArm(composed.fArm, 'front'),
  };
}

/**
 * Take the combined legs part (attached at hipMid = world x=0) and
 * return a new part containing only the runs on one side, with runs
 * re-anchored to the corresponding hip joint at world x=±2.
 *
 * sign:   -1 for left leg (x<0), +1 for right leg (x>0)
 * joint:  'bHip' or 'fHip'
 *
 * Re-anchor math: original runs are relative to hipMid (world x=0).
 * To re-anchor to bHip (world x=-2), we ADD +2 to all x values
 * (run.x_new = run.x_old + 2). For fHip (world x=+2), we SUBTRACT 2
 * (run.x_new = run.x_old - 2).
 */
function splitLegBySign(legsPart, sign, joint) {
  const hipDX = sign === -1 ? -2 : 2; // joint world x
  const runs = [];
  for (const r of legsPart.runs) {
    // Boundary: x=0 belongs to LEFT leg (left foot big toe sits at
    // x=0 — see anatomy.js LEG_RANGES y=0). x>0 belongs to right leg.
    if (sign === -1 && r.x > 0) continue;
    if (sign === +1 && r.x <= 0) continue;
    runs.push({
      y: r.y,
      x: r.x - hipDX, // re-anchor to side hip joint
      w: r.w,
      c: r.c,
    });
  }
  return {
    attachJoint: joint,
    pivotSprite: legsPart.pivotSprite,
    runs,
  };
}
