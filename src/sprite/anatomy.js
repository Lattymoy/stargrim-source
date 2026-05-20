// ─────────────────────────────────────────────────────────────────
// Anatomy — body landmarks and silhouette width profile.
//
// REVISION HISTORY:
//   iter01: pure-profile silhouette. Read as "thin person in side
//           view" — nose stuck out as a 6-wide chunk, neck was a
//           single pixel, legs were a single column. Did not match
//           the reference's chunky pixel-art aesthetic.
//   iter02: chunky-block silhouette matching the reference visual
//           language. Head is mostly rectangular with a 1-px nose
//           notch at face level; legs show both feet at base
//           (planted stance, not single column); shoulders smooth
//           into torso. Face features layered on the front face
//           columns rather than projecting from silhouette.
//
// All values are in WORLD UNITS (= native pixels for 1× output).
// Y=0 is the floor; y increases up. X=0 is body center (anchor);
// +X is forward (toward camera-front), -X is back of body.
//
// LOCKED Y values (must match rig REST):
//   ground       y =  0
//   foot zone    y =  0..1   (sole + foot top)
//   shin/calf    y =  2..3
//   knee         y =  4
//   thigh        y =  4..5   (briefs cover y=3..5)
//   hip top      y =  5      (REST.hipMidY — anchor for legs part)
//   waist        y =  6
//   abdomen      y =  6..9
//   chest/pec    y = 10..12
//   shoulders    y = 13      (REST.shoulderMidY — anchor for torso)
//   chin         y = 14      (REST.headPivotY — anchor for head part)
//   mouth row    y = 15
//   eye row      y = 16
//   brow row     y = 17
//   forehead     y = 18..19
//   crown        y = 20
//   skull top    y = 21
// ─────────────────────────────────────────────────────────────────

/**
 * Locked landmark Y-coordinates. All values are integer world units.
 */
export const LM = {
  GROUND: 0,
  BOOT_TOP: 2,
  ANKLE: 2,
  SHIN_MID: 3,
  KNEE: 4,
  THIGH_MID: 4,
  BRIEF_BOTTOM: 3,
  BRIEF_BAND: 5,
  WAIST: 6,
  ABDOMEN_LO: 7,
  ABDOMEN_HI: 9,
  STERNUM: 10,
  PEC_MID: 11,
  CLAVICLE: 12,
  SHOULDER: 13,
  CHIN: 14,
  MOUTH: 15,
  EYE_LINE: 16,
  BROW_LINE: 17,
  TEMPLE: 18,
  FOREHEAD: 19,
  CROWN: 20,
  SKULL_TOP: 21,
};

/**
 * Horizontal landmarks (X). Positive = forward, negative = back.
 */
export const LMX = {
  CENTER: 0,
  HEAD_BACK: -2,
  HEAD_FRONT: 2,
  NOSE_TIP: 3,
  EAR_X: -2,
  EYE_SCLERA_X: 1,
  EYE_PUPIL_X: 2,
  MOUTH_X: 2,
  CHIN_FRONT: 2,
  CHEST_FRONT: 2,
  CHEST_BACK: -2,
  WAIST_FRONT: 2,
  WAIST_BACK: -1,
  HIP_FRONT: 2,
  HIP_BACK: -2,
  F_SHOULDER: 1.5,
  B_SHOULDER: -1.5,
  F_HIP: 1,
  B_HIP: -1,
};

/**
 * Trunk width profile. For each integer Y, returns the X range that
 * the body silhouette occupies. Inclusive both ends.
 *
 * iter02 design notes (compared to iter01):
 *   - Head is BLOCKIER: 5 wide for most face/forehead rows. The
 *     1-px nose notch is at y=16 only (eye row), making the nose
 *     a tiny forward protrusion rather than a wedge.
 *   - Crown narrows for rounding: y=21 is 3 wide, y=20 is 4 wide
 *     (back-heavy to suggest occipital bulge).
 *   - Neck section eliminated — chin sits directly on shoulders.
 *     The "neck" reads as the natural transition from 4-wide chin
 *     to 5-wide shoulders, like the reference sprite.
 *   - Torso is 5 wide for chest/clavicle/upper-ab, narrowing to
 *     4 wide briefly at waist (y=6-7). Subtle taper, not hourglass.
 *   - Hips widen back to 5 at brief band (y=5).
 *   - Briefs cover y=3..4 + waistband at y=5 (so briefs span 3 rows).
 *   - Legs: at y=2, 4 wide (calf zone). At y=1, 5 wide (ankle+heel).
 *     At y=0, 6 wide showing BOTH feet planted (back foot extends
 *     to x=-3, front foot to x=+2). This is the contrapposto-style
 *     base that gives the body solid ground presence.
 */
export function trunkWidthAt(y) {
  // Head zone (y=14..21):
  if (y >= 22) return null;
  if (y === 21) return { back: -1, front: 1 }; // skull top: 3 wide, narrow rounded crown
  if (y === 20) return { back: -2, front: 1 }; // crown: 4 wide, back-heavy (occipital)
  if (y === 19) return { back: -2, front: 2 }; // upper forehead: 5 wide
  if (y === 18) return { back: -2, front: 2 }; // forehead: 5 wide
  if (y === 17) return { back: -2, front: 2 }; // brow line: 5 wide
  if (y === 16) return { back: -2, front: 3 }; // eye row: 6 wide (1-px nose notch at +3)
  if (y === 15) return { back: -2, front: 2 }; // mouth row: 5 wide
  if (y === 14) return { back: -1, front: 2 }; // chin: 4 wide (jaw tapers back)

  // Torso zone (y=5..13):
  if (y === 13) return { back: -2, front: 2 }; // shoulders: 5 wide
  if (y === 12) return { back: -2, front: 2 }; // clavicle: 5 wide
  if (y === 11) return { back: -2, front: 2 }; // upper pec: 5 wide
  if (y === 10) return { back: -2, front: 2 }; // pec/sternum: 5 wide
  if (y === 9) return { back: -2, front: 2 }; // lower pec: 5 wide
  if (y === 8) return { back: -2, front: 2 }; // upper ab: 5 wide
  if (y === 7) return { back: -1, front: 2 }; // mid ab/navel: 4 wide (waist narrow)
  if (y === 6) return { back: -1, front: 2 }; // waist: 4 wide
  if (y === 5) return { back: -2, front: 2 }; // hip top (waistband): 5 wide

  // Brief / hip zone (y=3..4):
  if (y === 4) return { back: -2, front: 2 }; // briefs main: 5 wide
  if (y === 3) return { back: -2, front: 2 }; // brief leg-bottom: 5 wide

  // Leg/foot zone (y=0..2):
  if (y === 2) return { back: -2, front: 1 }; // upper shin: 4 wide
  if (y === 1) return { back: -2, front: 2 }; // ankle/lower shin: 5 wide
  if (y === 0) return { back: -3, front: 2 }; // foot ground: 6 wide (both feet)

  return null;
}

/**
 * Body parts split by Y range. Maps Y to its owning rig joint.
 *   y < 5  → legs (anchor: hipMid)
 *   5 <= y < 14 → torso (anchor: shoulderMid)
 *   y >= 14 → head (anchor: headPivot)
 */
export function partForY(y) {
  if (y < LM.BRIEF_BAND) return 'legs';
  if (y < LM.CHIN) return 'torso';
  return 'head';
}

/**
 * Per-arm profile in LOCAL arm-grid coords.
 *   spriteY=7 → shoulder cap (top of arm, attached to shoulder joint)
 *   spriteY=0 → hand (bottom of arm)
 *
 * Returns 1-pixel-wide shaft, 2 wide at hand (knuckle).
 */
export function armProfileLocalSpriteY(spriteY) {
  if (spriteY === 7) return { back: 0, front: 0 }; // shoulder cap
  if (spriteY === 6) return { back: 0, front: 0 }; // upper bicep
  if (spriteY === 5) return { back: 0, front: 0 }; // mid bicep
  if (spriteY === 4) return { back: 0, front: 0 }; // elbow
  if (spriteY === 3) return { back: 0, front: 0 }; // forearm top
  if (spriteY === 2) return { back: 0, front: 0 }; // forearm mid
  if (spriteY === 1) return { back: 0, front: 0 }; // wrist
  if (spriteY === 0) return { back: 0, front: 1 }; // hand widens forward
  return null;
}
