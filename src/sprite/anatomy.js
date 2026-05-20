// ─────────────────────────────────────────────────────────────────
// Anatomy — body landmarks and silhouette width profile.
//
// REVISION HISTORY:
//   iter01-07: SIDE VIEW (9×22). Misread "eyes" as profile-with-one-eye.
//   iter09-12: FRONT VIEW (11×25). Two eyes + arms + legs but at too
//              tight a canvas — every accent fought every other accent.
//   iter13+:   FRONT VIEW (21×49). 2× scale, ~3.7× pixel budget,
//              real headroom for nuanced features (sclera+pupil eyes,
//              nose, mouth, articulated chest/legs/hands).
//
// Sprite dimensions (LOCKED):
//   Native:   21 wide × 49 tall
//   anchorX:  10 (signed-X runs -10..+10, symmetric around 0)
//   y=0 is the GROUND row; y=48 is top of scalp.
//
// Rig REST anchors (paired with procedural-base-prototype.html):
//   ground         y =  0
//   foot top       y =  3  (boot/sole zone y=0..3 — 4 rows)
//   ankle          y =  4
//   calf           y =  5..10
//   knee           y = 11
//   thigh          y = 12..16
//   brief bottom   y = 17
//   brief band     y = 21   (REST.hipMidY)
//   waist          y = 26   (narrowest torso)
//   navel          y = 25
//   ab             y = 22..30
//   sternum        y = 31
//   pec mid        y = 33
//   clavicle       y = 35
//   shoulder       y = 36   (REST.shoulderMidY — widest)
//   neck           y = 37
//   chin           y = 38   (REST.headPivotY)
//   jaw            y = 39
//   mouth          y = 41
//   nose tip       y = 42
//   eye            y = 43
//   brow           y = 45
//   forehead       y = 46..47
//   crown          y = 48
//
// X convention (FRONT VIEW): x=0 is centerline; x>0 is character-LEFT
// (camera-right); x<0 is character-RIGHT (camera-left). Light from
// front-top, shading symmetric.
// ─────────────────────────────────────────────────────────────────

export const LM = {
  GROUND: 0,
  SOLE: 1,
  BOOT_TOP: 3,
  ANKLE: 4,
  CALF_LO: 5,
  CALF_MID: 7,
  CALF_HI: 9,
  KNEE: 11,
  THIGH_LO: 13,
  THIGH_MID: 15,
  BRIEF_BOTTOM: 17,
  BRIEF_BAND: 21,
  LOWER_AB: 23,
  NAVEL: 25,
  WAIST: 26,
  MID_AB: 28,
  UPPER_AB: 30,
  STERNUM: 31,
  PEC_LO: 32,
  PEC_MID: 33,
  PEC_HI: 34,
  CLAVICLE: 35,
  SHOULDER: 36,
  NECK: 37,
  CHIN: 38,
  JAW: 39,
  LIP_LO: 40,
  MOUTH: 41,
  NOSE_TIP: 42,
  EYE: 43,
  BROW: 45,
  FOREHEAD: 46,
  CROWN: 48,
};

export const LMX = {
  CENTER: 0,
  // Head: 9 wide centered at face (x=-4..+4), narrows to 7 at crown
  HEAD_EDGE: 4,
  EAR: 4,
  EYE_INNER: 1, // inner corner of eye
  EYE_OUTER: 3, // outer corner of eye  (eye spans x=1..3 and x=-3..-1)
  NOSE_EDGE: 1, // nose 3 wide (x=-1..+1)
  MOUTH_HALF: 2, // mouth 5 wide (x=-2..+2)
  // Shoulder widest at y=36, 13 wide (x=-6..+6)
  SHOULDER_EDGE: 6,
  // Torso: 9 wide at chest (x=-4..+4), 7 wide at waist (x=-3..+3)
  TORSO_EDGE: 4,
  WAIST_EDGE: 3,
  // Hip/briefs: 9 wide (x=-4..+4)
  HIP_EDGE: 4,
  // Legs: each 4 wide (x=-4..-1 and x=+1..+4), with 1-col center gap
  LEG_INNER: 1,
  LEG_OUTER: 4,
  // Rig REST shoulder/hip X:
  L_SHOULDER: -6,
  R_SHOULDER: 6,
  L_HIP: -2,
  R_HIP: 2,
};

/**
 * Trunk width profile. For each integer Y, returns the X range(s)
 * the body silhouette occupies.
 *
 * Returns:
 *   { back, front }                  — single-span row
 *   { ranges: [[a,b], [c,d]] }       — multiple disjoint spans (legs)
 *   null                             — no body at this Y
 */
export function trunkWidthAt(y) {
  if (y < 0 || y >= 49) return null;

  // ─── HEAD (y=38..48, 11 rows tall) ───
  if (y === 48) return { back: -3, front: 3 }; // crown (7)
  if (y === 47) return { back: -3, front: 3 }; // top forehead
  if (y === 46) return { back: -4, front: 4 }; // forehead (9)
  if (y === 45) return { back: -4, front: 4 }; // brow
  if (y === 44) return { back: -4, front: 4 };
  if (y === 43) return { back: -4, front: 4 }; // eye row
  if (y === 42) return { back: -4, front: 4 }; // nose tip
  if (y === 41) return { back: -4, front: 4 }; // mouth
  if (y === 40) return { back: -4, front: 4 }; // lip
  if (y === 39) return { back: -3, front: 3 }; // jaw narrows (7)
  if (y === 38) return { back: -2, front: 2 }; // chin (5)

  // ─── NECK (y=37, narrow transition) ───
  if (y === 37) return { back: -2, front: 2 }; // neck (5)

  // ─── SHOULDERS + TORSO ───
  if (y === 36) return { back: -6, front: 6 }; // SHOULDER (13 — widest)
  if (y === 35) return { back: -5, front: 5 }; // clavicle (11)
  if (y === 34) return { back: -4, front: 4 }; // pec hi (9)
  if (y === 33) return { back: -4, front: 4 }; // pec mid
  if (y === 32) return { back: -4, front: 4 }; // pec lo
  if (y === 31) return { back: -4, front: 4 }; // sternum
  if (y === 30) return { back: -4, front: 4 }; // upper ab
  if (y === 29) return { back: -4, front: 4 };
  if (y === 28) return { back: -4, front: 4 }; // mid ab
  if (y === 27) return { back: -3, front: 3 }; // waist begin (7)
  if (y === 26) return { back: -3, front: 3 }; // WAIST narrowest
  if (y === 25) return { back: -3, front: 3 }; // navel row
  if (y === 24) return { back: -4, front: 4 }; // widens
  if (y === 23) return { back: -4, front: 4 };
  if (y === 22) return { back: -4, front: 4 };

  // ─── BRIEF / HIP (y=17..21) ───
  if (y === 21) return { back: -4, front: 4 }; // brief band
  if (y === 20) return { back: -4, front: 4 };
  if (y === 19) return { back: -4, front: 4 };
  if (y === 18) return { back: -4, front: 4 };
  if (y === 17) return { back: -4, front: 4 }; // brief bottom

  // ─── LEGS (y=2..16): two 4-wide spans with 1-col gap at x=0 ───
  if (y >= 2 && y <= 16)
    return {
      ranges: [
        [-4, -1],
        [1, 4],
      ],
    };

  // ─── FEET ───
  if (y === 1)
    return {
      ranges: [
        [-5, -1],
        [1, 5],
      ],
    }; // ankle/foot top (5 wide each)
  if (y === 0)
    return {
      ranges: [
        [-5, 0],
        [1, 6],
      ],
    }; // sole + toes (6 wide each, toes extend outward)

  return null;
}

export function partForY(y) {
  if (y < LM.BRIEF_BAND) return 'legs';
  if (y < LM.CHIN) return 'torso';
  return 'head';
}

/**
 * Arm profile in arm-grid local coords.
 *
 * FRONT VIEW arm: 4 wide × 15 tall (much more detail than 11×25's
 * 2×6). Articulated bicep + elbow + forearm + wrist + hand.
 *
 * Local x: 0 is the OUTER edge of the shaft; +3 is INWARD toward
 *          body. (When attached at L_SHOULDER world x=-6, local x=0
 *          lands at world x=-6, local x=+3 lands at world x=-3 = body
 *          shoulder inner edge.)
 *
 * sprite-Y from top (shoulder cap) at y=14 down to hand at y=0.
 *
 *   y=14   shoulder cap (top)        2 wide (outer x=0, inner x=+1)
 *   y=13   upper bicep              2 wide
 *   y=12   bicep                    2 wide
 *   y=11   bicep                    2 wide
 *   y=10   elbow                    2 wide
 *   y= 9   upper forearm            2 wide
 *   y= 8   forearm                  2 wide
 *   y= 7   forearm                  2 wide
 *   y= 6   lower forearm            2 wide
 *   y= 5   wrist                    2 wide (slight narrow)
 *   y= 4   wrist/hand transition    2 wide
 *   y= 3   hand back                2 wide
 *   y= 2   knuckles                 2 wide
 *   y= 1   fingers tip              2 wide
 *   y= 0   finger tips taper        1 wide (just inner column)
 */
export function armProfileLocalSpriteY(spriteY) {
  if (spriteY >= 14 || spriteY < 0) {
    if (spriteY === 14) return { back: 0, front: 1 };
    return null;
  }
  if (spriteY === 0) return { back: 1, front: 1 }; // finger tip
  return { back: 0, front: 1 }; // full 2-wide
}
