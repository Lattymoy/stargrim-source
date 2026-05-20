// ─────────────────────────────────────────────────────────────────
// Anatomy — body landmarks and silhouette width profile.
//
// REVISION HISTORY:
//   iter01-07: SIDE VIEW (9×22 native). Profile silhouette with 1 eye
//              and nose protrusion. Misread Mac's original brief which
//              said "eyes" (plural) → front view all along.
//   iter09:    FRONT VIEW (11×25 native). Two eyes, both arms and
//              both legs visible. Proportions match the reference
//              (chunky pixel-art character, ~Stardew/Steve-ish).
//
// Sprite dimensions (LOCKED for this iteration):
//   Native:   11 wide × 25 tall
//   anchorX:  5 (so signed-X runs from -5 to +5, symmetric around 0)
//   y=0 is the GROUND row; y=24 is the top of the scalp.
//
// Rig REST anchors (must be paired with the prototype HTML and
// future port to crew-rig-prototype.html):
//   ground         y =  0
//   foot top       y =  1   (boots/sole zone y=0..1)
//   calf           y =  2..3
//   knee           y =  4
//   thigh          y =  5..8 (briefs cover y=8..10)
//   brief band     y = 10    (REST.hipMidY = 10 — anchor for legs part)
//   waist          y = 12
//   abdomen        y = 11..14
//   chest/pec      y = 15..17
//   shoulders      y = 18    (REST.shoulderMidY = 18 — anchor for torso)
//   chin           y = 19    (REST.headPivotY = 19 — anchor for head)
//   mouth          y = 20
//   cheek/jaw      y = 21
//   eye row        y = 22
//   brow/forehead  y = 23
//   crown/scalp    y = 24
//
// X conventions (FRONT VIEW):
//   x = 0 is the body centerline.
//   x > 0 is the character's LEFT side from CAMERA's perspective
//        (= character's RIGHT in their own frame, since they face us).
//   x < 0 is camera-RIGHT / character-LEFT.
//   Light source is from camera-front-top, so shading is largely
//   SYMMETRIC except for the optional shoulder-cap rim highlight.
// ─────────────────────────────────────────────────────────────────

/**
 * Locked landmark Y-coordinates. Integer world units.
 */
export const LM = {
  GROUND: 0,
  BOOT_TOP: 2,
  ANKLE: 2,
  CALF_MID: 3,
  KNEE: 4,
  THIGH_MID: 6,
  BRIEF_BOTTOM: 8,
  BRIEF_BAND: 10,
  WAIST: 12,
  ABDOMEN_LO: 11,
  ABDOMEN_HI: 14,
  STERNUM: 15,
  PEC_MID: 16,
  CLAVICLE: 17,
  SHOULDER: 18,
  CHIN: 19,
  MOUTH: 20,
  JAW_LO: 21,
  EYE_LINE: 22,
  BROW_LINE: 23,
  CROWN: 24,
};

/**
 * Horizontal landmarks. Positive = character's left (camera-right).
 * Symmetric: the negatives are character's right (camera-left).
 */
export const LMX = {
  CENTER: 0,
  // Head: 5 wide centered (x=-2..+2)
  HEAD_EDGE: 2,
  EAR: 2, // ear at head edge
  EYE: 1, // each eye is ~1 col from center
  // Shoulder: widest at y=18, 7 wide (x=-3..+3)
  SHOULDER_EDGE: 3,
  // Torso: 5 wide (x=-2..+2) — narrower than shoulders
  TORSO_EDGE: 2,
  // Hip / briefs: 5 wide (same as torso)
  HIP_EDGE: 2,
  // Legs: each ~2 wide, separated by 1-col gap at center
  LEG_INNER: 1, // inner edge of leg (the gap side)
  LEG_OUTER: 2, // outer edge of leg
  // Rig REST shoulder X (where arms attach):
  L_SHOULDER: -3,
  R_SHOULDER: 3,
  // Rig REST hip X:
  L_HIP: -1,
  R_HIP: 1,
};

/**
 * Trunk width profile. For each integer Y, returns the X range that
 * the body silhouette occupies (inclusive).
 *
 * FRONT VIEW layout — symmetric around x=0:
 *
 *   y=24 (crown):     5 wide (x=-2..+2)
 *   y=23 (brow):      5 wide
 *   y=22 (eye):       5 wide
 *   y=21 (cheek):     5 wide
 *   y=20 (mouth):     5 wide
 *   y=19 (chin/jaw):  3 wide (narrower jaw)
 *   y=18 (shoulder):  7 wide (widest — deltoid caps)
 *   y=17 (clavicle):  5 wide (torso narrows from shoulders)
 *   y=16 (upper pec): 5 wide
 *   y=15 (sternum):   5 wide
 *   y=14 (upper ab):  5 wide
 *   y=13 (mid ab):    5 wide
 *   y=12 (waist):     5 wide (slight taper... or keep 5 for chunky look)
 *   y=11 (lower ab):  5 wide
 *   y=10 (brief band):5 wide
 *   y=9  (briefs):    5 wide
 *   y=8  (briefs lo): 5 wide
 *   y=7..2 (legs):    two separate legs, gap at x=0
 *   y=1  (ankle):     two feet (2 wide each)
 *   y=0  (foot/sole): two feet (3 wide each, toe extends out)
 *
 * Returns one of:
 *   - { back, front } for solid trunk rows (single span)
 *   - { ranges: [[a,b], [c,d]] } for rows with multiple disjoint
 *     spans (used for the legs which have a gap between them)
 *   - null if no body at this Y
 *
 * (NOTE: "back" and "front" naming kept from side-view era for code
 * compatibility; in front view they mean "left edge" and "right edge"
 * of the body silhouette. They're just X-min and X-max.)
 */
export function trunkWidthAt(y) {
  // Head (y=19..24)
  if (y >= 25) return null;
  if (y === 24) return { back: -2, front: 2 }; // crown (5 wide)
  if (y === 23) return { back: -2, front: 2 }; // brow/forehead
  if (y === 22) return { back: -2, front: 2 }; // eyes
  if (y === 21) return { back: -2, front: 2 }; // cheeks/jaw line
  if (y === 20) return { back: -2, front: 2 }; // mouth row
  if (y === 19) return { back: -2, front: 2 }; // chin/jaw (5 wide — match face, no pinch)

  // Shoulders + torso (y=11..18)
  if (y === 18) return { back: -3, front: 3 }; // shoulders (7 wide)
  if (y === 17) return { back: -2, front: 2 }; // clavicle (5 wide)
  if (y === 16) return { back: -2, front: 2 }; // upper pec
  if (y === 15) return { back: -2, front: 2 }; // sternum row
  if (y === 14) return { back: -2, front: 2 }; // upper ab
  if (y === 13) return { back: -2, front: 2 }; // mid ab
  if (y === 12) return { back: -2, front: 2 }; // waist
  if (y === 11) return { back: -2, front: 2 }; // lower ab

  // Brief / hip (y=8..10)
  if (y === 10) return { back: -2, front: 2 }; // brief band
  if (y === 9) return { back: -2, front: 2 }; // briefs main
  if (y === 8) return { back: -2, front: 2 }; // briefs bottom

  // Legs — two separate columns with a gap at x=0
  if (y >= 2 && y <= 7) {
    return {
      ranges: [
        [-2, -1],
        [1, 2],
      ],
    }; // left leg + right leg, 2 wide each
  }

  // Feet
  if (y === 1)
    return {
      ranges: [
        [-2, -1],
        [1, 2],
      ],
    }; // ankles
  if (y === 0)
    return {
      ranges: [
        [-2, 0],
        [1, 3],
      ],
    }; // feet (toes extend forward/outward)

  return null;
}

/**
 * Body parts split by Y range. Maps Y to its owning rig joint.
 *   y < 10  → legs (anchor: hipMid at y=10)
 *   10 <= y < 19 → torso (anchor: shoulderMid at y=18)
 *   y >= 19 → head (anchor: headPivot at y=19)
 */
export function partForY(y) {
  if (y < LM.BRIEF_BAND) return 'legs';
  if (y < LM.CHIN) return 'torso';
  return 'head';
}

/**
 * Per-arm profile in LOCAL arm-grid coords.
 *
 * Arms hang straight down from shoulders. Arm length matches the leg
 * proportions roughly: 6 rows tall (sprite-y 0..5), 1 px wide for
 * the shaft, 2 wide at the hand (sprite-y=0).
 *
 *   spriteY=5 → shoulder cap (top, attached to shoulder joint)
 *   spriteY=0 → hand (bottom)
 */
export function armProfileLocalSpriteY(spriteY) {
  if (spriteY === 5) return { back: 0, front: 0 }; // shoulder cap
  if (spriteY === 4) return { back: 0, front: 0 }; // upper bicep
  if (spriteY === 3) return { back: 0, front: 0 }; // elbow
  if (spriteY === 2) return { back: 0, front: 0 }; // forearm
  if (spriteY === 1) return { back: 0, front: 0 }; // wrist
  if (spriteY === 0) return { back: 0, front: 1 }; // hand widens (knuckle/thumb)
  return null;
}
