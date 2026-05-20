// ─────────────────────────────────────────────────────────────────
// Compose — pixel pipeline orchestrator.
//
// Pipeline stages (each MUTATES grid in place; order matters):
//   1. silhouetteTrunk  — fill body shape with skin BASE
//   2. silhouetteArm    — fill arm grid with skin tone
//   3. shadeTrunk       — directional + AO shading on trunk
//   4. shadeArm         — front/back arm tone bias
//   5. featuresHead     — eye, brow, nose, mouth, ear, cheekbone, jaw
//   6. featuresTorso    — pec line, sternum, nipple, navel, collarbone
//   7. featuresHand     — knuckle shadow
//   8. featuresFoot     — ankle bone, heel break, toe break
//   9. briefs           — overlay underwear at hip/upper-thigh zone
//
// Lighting model: KEY LIGHT from front-top. Lighter on front-facing
// surfaces, darker on back. Self-shadow at jaw-under, navel, brief
// shadow line. Optional RIM accent at top of head.
//
// REVISION HISTORY:
//   iter02: features placed for new chunky head proportions
//           (eye y=16, mouth y=15, brow y=17, nose at x=3 single-px
//           protrusion at y=16). Foot stance widened so contrapposto
//           reads at base. Brief band relocated to match new LM.
// ─────────────────────────────────────────────────────────────────

import { Grid } from './grid.js';
import { T } from './palette.js';
import { trunkWidthAt, armProfileLocalSpriteY } from './anatomy.js';

// helper: set only if grid already has a pixel here (don't paint
// outside silhouette).
function setIfPresent(grid, x, y, color) {
  if (grid.has(x, y)) grid.set(x, y, color);
}

// ─────────────────────────────────────────────────────────────────
// SILHOUETTE STAGE — fill body shape with skin BASE.
// ─────────────────────────────────────────────────────────────────
export function silhouetteTrunk(grid, palette) {
  const base = palette.skin[T.BASE];
  for (let y = 0; y < grid.height; y++) {
    const w = trunkWidthAt(y);
    if (!w) continue;
    for (let x = w.back; x <= w.front; x++) {
      grid.set(x, y, base);
    }
  }
}

// ─────────────────────────────────────────────────────────────────
// SHADING STAGE — directional + anatomical AO.
//
// Pass A: row-by-row directional pass.
//   Front-most column of row → LIGHT
//   Back-most column → SHADOW
//   Interior columns → BASE (unchanged)
//   Single-pixel rows kept at BASE.
//
// Pass B: anatomical accents (override directional where needed).
//   - Under-jaw shadow (the head casts onto neck/shoulder)
//   - Pec under-line (lower-pec separation)
//   - Sternum centerline
//   - Waist taper inside
//   - Crown rim highlight
//   - Cheekbone highlight
// ─────────────────────────────────────────────────────────────────
export function shadeTrunk(grid, palette) {
  const skin = palette.skin;

  // ─── PASS A: directional row-by-row ───
  for (let y = 0; y < grid.height; y++) {
    const w = trunkWidthAt(y);
    if (!w) continue;
    const span = w.front - w.back;
    if (span >= 2) {
      grid.set(w.front, y, skin[T.LIGHT]);
      grid.set(w.back, y, skin[T.SHADOW]);
    } else if (span === 1) {
      grid.set(w.back, y, skin[T.MID_SHADOW]);
    }
  }

  // ─── PASS B: anatomical accents (override) ───

  // Under-jaw shadow on shoulder-line (y=13 top row of torso, head
  // casts onto it). Drop front-of-shoulder to MID so the head/body
  // junction reads as a shadow break, not a flush plane.
  setIfPresent(grid, 0, 13, skin[T.MID_SHADOW]);
  setIfPresent(grid, 1, 13, skin[T.MID_SHADOW]);

  // ─── ARMPIT SHADOWS ─────────────────────────────────────────
  // Where the arms meet torso (y=11..13), the body's edge columns
  // get DEEPER shading so the arm reads as a separate limb pulling
  // away from the torso. Without this, the arm and body's edge
  // column have similar tones and merge visually.
  //
  // Back-armpit: body back-edge at world x=-2 (grid x=-2), y=11..13
  //   The bArm shaft sits at world x=-3 (outside body). The body's
  //   back column at world x=-2 is the "side of torso under armpit."
  //   Push it from SHADOW to DEEP for the armpit crease.
  setIfPresent(grid, -2, 13, skin[T.DEEP]); // armpit top (shoulder)
  setIfPresent(grid, -2, 12, skin[T.SHADOW]); // upper armpit
  setIfPresent(grid, -2, 11, skin[T.SHADOW]); // mid armpit
  //
  // Front-armpit: body front-edge at world x=+2 (grid x=+2), y=11..13
  //   The fArm shaft sits at world x=+3. The body's front column at
  //   world x=+2 is normally LIGHT (front-lit). Drop it to MID at
  //   shoulder level so the fArm reads as pulling forward off torso.
  setIfPresent(grid, 2, 13, skin[T.MID_SHADOW]); // shoulder cap line
  setIfPresent(grid, 2, 12, skin[T.LIGHT]); // front pec stays bright
  // y=11 stays whatever directional gave it (LIGHT)

  // Clavicle line at y=12: drop interior column x=1 from BASE to
  // MID for the bone ridge to read.
  setIfPresent(grid, 1, 12, skin[T.MID_SHADOW]);

  // Pec/sternum at y=10: drop center column x=0 to MID for sternum
  // groove.
  setIfPresent(grid, 0, 10, skin[T.MID_SHADOW]);

  // Lower-pec separation at y=9: drop front column at y=9 from LIGHT
  // to MID so there's a visible pec-bottom line vs the LIGHT chest
  // at y=10.
  setIfPresent(grid, 2, 9, skin[T.MID_SHADOW]);

  // Mid-ab centerline at y=8: subtle ab muscle hint.
  setIfPresent(grid, 0, 8, skin[T.MID_SHADOW]);

  // Waist taper inside (y=6-7): the body narrows here. The back
  // column at x=-1 stays SHADOW (directional). The front at x=2 stays
  // LIGHT. Add a MID at x=0 to suggest oblique muscle.
  setIfPresent(grid, 0, 7, skin[T.MID_SHADOW]);

  // ─── CROWN SHAPING ──────────────────────────────────────────
  // The skull is rounded at the top. The crown row (y=20) is 4 wide
  // with back-heavy weight; the skull-top (y=21) is 3 wide centered.
  // Light from above-front catches the crown's front-top.
  //
  // iter02 had a single bright pixel at y=21 center that read as a
  // stray. iter03 builds a smooth highlight gradient on the crown:
  //   y=21 (top 3 pixels): center LIGHT, sides MID
  //   y=20 (crown 4 pixels): front LIGHT, back SHADOW, interior MID
  setIfPresent(grid, -1, 21, skin[T.MID_SHADOW]);
  setIfPresent(grid, 0, 21, skin[T.LIGHT]);
  setIfPresent(grid, 1, 21, skin[T.MID_SHADOW]);
  setIfPresent(grid, -2, 20, skin[T.SHADOW]); // back-crown shadow
  setIfPresent(grid, -1, 20, skin[T.MID_SHADOW]);
  setIfPresent(grid, 0, 20, skin[T.BASE]);
  setIfPresent(grid, 1, 20, skin[T.LIGHT]);

  // Forehead front highlight already set by directional pass.

  // Cheek/jaw definition: at y=15 (mouth row), drop x=1 to MID so
  // the cheek hollow reads (lateral cheek shadow between jaw bone
  // and mouth).
  setIfPresent(grid, 0, 15, skin[T.MID_SHADOW]);

  // Jaw-under shadow on chin row (y=14): back column already SHADOW,
  // x=0 stays BASE. Front (x=2) stays LIGHT (chin highlight).
  // Drop x=1 to MID so the jaw-line reads as turning forward.
  setIfPresent(grid, 1, 14, skin[T.MID_SHADOW]);
}

// ─────────────────────────────────────────────────────────────────
// FEATURES — HEAD.
//   Eye:    y=16, x=1 sclera + x=2 pupil/iris.
//   Brow:   y=17, x=1..2 — brow color (dark).
//   Nose:   y=16, x=3 — single forward-protruding pixel (skin LIGHT).
//   Mouth:  y=15, x=2 — mouth seam (dark).
//   Ear:    y=16, x=-2 — ear sits at back of head (skin SHADOW).
//   Cheek:  y=16, x=0 — cheek-bone LIGHT highlight.
// ─────────────────────────────────────────────────────────────────
export function featuresHead(grid, palette) {
  const eye = palette.eye;
  const mouth = palette.mouth;
  const brow = palette.brow;
  const skin = palette.skin;

  // ─── EYE (y=16) ───
  // 2-pixel eye in profile: sclera at the back, iris/pupil at the
  // front. The pupil reads as the "looking direction" — pointing
  // forward in idle.
  grid.set(1, 16, eye.sclera);
  grid.set(2, 16, eye.iris);

  // ─── BROW (y=17) ───
  // 2 pixels wide for emphasis. iter07: front brow pixel (x=2) gets
  // the dark brow tone; back brow pixel (x=1) gets a lash tone (one
  // step lighter) so the brow has a faint thickness ramp instead of
  // a flat 2-px bar that read as a unibrow.
  grid.set(1, 17, eye.lash);
  grid.set(2, 17, brow);

  // ─── NOSE (y=16) ───
  // The nose is the single forward-protruding pixel at x=3, y=16,
  // already filled by silhouetteTrunk. Override to LIGHT so the nose
  // ridge catches front light.
  setIfPresent(grid, 3, 16, skin[T.LIGHT]);

  // ─── MOUTH (y=15) ───
  // 1-pixel mouth seam at the front of face. iter07: also place a
  // 1-px lip-light tone just behind the seam at x=1 for a subtle lip
  // body. The seam reads as the mouth-line; the lipLight reads as
  // the lip surface catching light.
  grid.set(2, 15, mouth.seam);
  setIfPresent(grid, 1, 15, mouth.lipLight);

  // ─── EAR (y=16) ───
  // Back-most pixel of eye row is the ear. Already SHADOW from
  // directional — correct for ear in side shadow.

  // ─── CHEEKBONE (y=16, x=0) ───
  // Middle column at eye row. iter05+: BASE (not LIGHT) for a subtle
  // cheek plane that doesn't compete with the eye for focus.
  setIfPresent(grid, 0, 16, skin[T.BASE]);

  // ─── CHIN HIGHLIGHT (y=14, x=2) ───
  // Front of chin. Directional gave it LIGHT — keep. iter07 adds a
  // MID at y=14 x=0 (chin shadow under jaw) which is already there
  // from shadeTrunk's jaw-under treatment.
}

// ─────────────────────────────────────────────────────────────────
// FEATURES — TORSO.
//
// iter04 redesign: cleaner musculature read.
//   - Sternum:   SHADOW vertical (x=0, y=10..11) — pec division
//   - Nipple:    MID_SHADOW spot (x=2, y=10) — pec front marker
//   - Linea alba: SHADOW vertical (x=0, y=7..8) — ab midline
//   - Ab block:  LIGHT at front (x=2, y=8) — front-lit ab plane
//   - Navel:     DEEP single pixel (x=1, y=7) — belly button
//
// This replaces iter03's scatter of MID accents with deliberate
// vertical accents (chest midline, ab midline) that read as muscle
// boundaries rather than visual noise.
// ─────────────────────────────────────────────────────────────────
export function featuresTorso(grid, palette) {
  const skin = palette.skin;

  // ─── STERNUM ───
  // Vertical SHADOW groove down the centerline of chest (between
  // pecs). 2 pixels tall (y=10, 11).
  setIfPresent(grid, 0, 11, skin[T.MID_SHADOW]);
  setIfPresent(grid, 0, 10, skin[T.SHADOW]);

  // ─── NIPPLE ───
  // Single MID_SHADOW pixel at front of pec (x=2, y=10). Already
  // set by shadeTrunk; reinforce here for documentation.
  setIfPresent(grid, 2, 10, skin[T.MID_SHADOW]);

  // ─── PEC FRONT HIGHLIGHT ───
  // Upper-pec at x=2, y=11: keep LIGHT (front-lit pec curve).
  // (Already LIGHT from directional pass — explicit here for clarity.)
  setIfPresent(grid, 2, 11, skin[T.LIGHT]);

  // ─── LINEA ALBA (ab midline) ───
  // Vertical MID_SHADOW down ab center (x=0, y=7..8). Defines the
  // two ab columns.
  setIfPresent(grid, 0, 8, skin[T.MID_SHADOW]);
  setIfPresent(grid, 0, 7, skin[T.MID_SHADOW]);

  // ─── AB FRONT HIGHLIGHT ───
  // x=2, y=8: LIGHT for the front-lit ab plane (matches pec front).
  // Creates a continuous front column LIGHT at y=8..12.
  setIfPresent(grid, 2, 8, skin[T.LIGHT]);

  // ─── NAVEL ───
  // DEEP single pixel at x=1, y=7. Placed at the front-of-abdomen
  // (between center linea alba and the front edge ab muscle).
  grid.set(1, 7, skin[T.DEEP]);
}

// ─────────────────────────────────────────────────────────────────
// FEATURES — FOOT.
//
// iter05 design: clearer L/R foot separation + heel-toe articulation.
//
// y=0 row (ground): 6 pixels across (x=-3..+2).
//   x=-3  back-foot heel (SHADOW)
//   x=-2  back-foot midfoot (MID_SHADOW)
//   x=-1  back-foot toe / gap (SHADOW — reads as the gap between feet)
//   x=0   front-foot heel (BASE — slightly lighter to show heel ball)
//   x=1   front-foot midfoot (MID_SHADOW — arch shadow)
//   x=2   front-foot toe (LIGHT — toe catches light)
//
// y=1 row (ankle): 5 pixels across (x=-2..+2).
//   Ankle bones protrude — front-ankle gets a LIGHT highlight, back
//   stays SHADOW. Top of foot/instep gets MID transition.
// ─────────────────────────────────────────────────────────────────
export function featuresFoot(grid, palette) {
  const skin = palette.skin;

  // y=0 ground row
  setIfPresent(grid, -3, 0, skin[T.SHADOW]);
  setIfPresent(grid, -2, 0, skin[T.MID_SHADOW]);
  setIfPresent(grid, -1, 0, skin[T.SHADOW]); // gap between feet (was DEEP — too dark)
  setIfPresent(grid, 0, 0, skin[T.BASE]);
  setIfPresent(grid, 1, 0, skin[T.MID_SHADOW]);
  setIfPresent(grid, 2, 0, skin[T.LIGHT]);

  // y=1 ankle row (5 wide x=-2..+2)
  setIfPresent(grid, -2, 1, skin[T.SHADOW]);
  setIfPresent(grid, -1, 1, skin[T.MID_SHADOW]);
  setIfPresent(grid, 0, 1, skin[T.BASE]);
  setIfPresent(grid, 1, 1, skin[T.LIGHT]); // front-ankle bone
  setIfPresent(grid, 2, 1, skin[T.LIGHT]);
}

// ─────────────────────────────────────────────────────────────────
// BRIEFS — overlay underwear pixels at y=3..5.
// ─────────────────────────────────────────────────────────────────
export function briefs(grid, palette) {
  const b = palette.brief;

  // y=5 waistband (top of briefs, narrow highlight row)
  setBriefPixel(grid, -2, 5, b[T.SHADOW]);
  setBriefPixel(grid, -1, 5, b[T.MID_SHADOW]);
  setBriefPixel(grid, 0, 5, b[T.RIM]);
  setBriefPixel(grid, 1, 5, b[T.LIGHT]);
  setBriefPixel(grid, 2, 5, b[T.LIGHT]);

  // y=4 main brief
  setBriefPixel(grid, -2, 4, b[T.SHADOW]);
  setBriefPixel(grid, -1, 4, b[T.MID_SHADOW]);
  setBriefPixel(grid, 0, 4, b[T.BASE]);
  setBriefPixel(grid, 1, 4, b[T.LIGHT]);
  setBriefPixel(grid, 2, 4, b[T.LIGHT]);

  // y=3 leg-band bottom (darker fabric crease)
  setBriefPixel(grid, -2, 3, b[T.DEEP]);
  setBriefPixel(grid, -1, 3, b[T.SHADOW]);
  setBriefPixel(grid, 0, 3, b[T.MID_SHADOW]);
  setBriefPixel(grid, 1, 3, b[T.BASE]);
  setBriefPixel(grid, 2, 3, b[T.BASE]);
}

function setBriefPixel(grid, x, y, color) {
  if (grid.has(x, y)) grid.set(x, y, color);
}

// ─────────────────────────────────────────────────────────────────
// ARM — silhouette + shading + hand detail.
//
// Arm grid is 2 wide × 8 tall. Sprite-y=0 is hand (bottom),
// sprite-y=7 is shoulder (top). anchorX=0; x=0 is shoulder column,
// x=1 is the front-of-shoulder column (used by hand at y=0).
//
// Front arm vs back arm:
//   - bArm: tone-shifted DOWN (more shadow) since it's the back
//     of the body in side view, partly occluded.
//   - fArm: tone-shifted UP (more light) since it's the front-lit
//     side.
// ─────────────────────────────────────────────────────────────────
export function silhouetteArm(grid, palette, side) {
  const skin = palette.skin;
  const isFront = side === 'front';
  const baseTone = isFront ? skin[T.BASE] : skin[T.MID_SHADOW];

  for (let spriteY = 0; spriteY <= 7; spriteY++) {
    const w = armProfileLocalSpriteY(spriteY);
    if (!w) continue;
    for (let x = w.back; x <= w.front; x++) {
      grid.set(x, spriteY, baseTone);
    }
  }
}

export function shadeArm(grid, palette, side) {
  const skin = palette.skin;
  const isFront = side === 'front';

  // Shoulder cap brightening (top of arm, catches light).
  setIfPresent(grid, 0, 7, isFront ? skin[T.LIGHT] : skin[T.BASE]);
  setIfPresent(grid, 0, 6, isFront ? skin[T.LIGHT] : skin[T.BASE]);

  // Mid-bicep / elbow zone: front arm = BASE, back arm = SHADOW (the
  // back side is in self-shadow even at brightest part).
  setIfPresent(grid, 0, 4, isFront ? skin[T.BASE] : skin[T.SHADOW]);

  // Wrist: just above hand, slight tone drop.
  setIfPresent(grid, 0, 1, isFront ? skin[T.MID_SHADOW] : skin[T.SHADOW]);
}

export function featuresHand(grid, palette, side) {
  const skin = palette.skin;
  const isFront = side === 'front';

  // Hand pixels at sprite-y=0: x=0 (back/heel of palm) and x=1
  // (knuckles/front).
  if (isFront) {
    setIfPresent(grid, 0, 0, skin[T.BASE]);
    setIfPresent(grid, 1, 0, skin[T.MID_SHADOW]); // knuckle shadow
  } else {
    setIfPresent(grid, 0, 0, skin[T.SHADOW]);
    setIfPresent(grid, 1, 0, skin[T.MID_SHADOW]);
  }
}

// ─────────────────────────────────────────────────────────────────
// ORCHESTRATOR — assemble full base body grids.
// ─────────────────────────────────────────────────────────────────
export function composeBase(palette, opts = {}) {
  const trunkW = opts.width ?? 9;
  const trunkH = opts.height ?? 22;
  const anchorX = opts.anchorX ?? Math.floor(trunkW / 2);

  const trunk = new Grid(trunkW, trunkH, anchorX);
  silhouetteTrunk(trunk, palette);
  shadeTrunk(trunk, palette);
  featuresHead(trunk, palette);
  featuresTorso(trunk, palette);
  featuresFoot(trunk, palette);
  briefs(trunk, palette);

  // Arms: 2 wide × 8 tall.
  const armW = 2;
  const armH = 8;
  const armAnchorX = 0;

  const bArm = new Grid(armW, armH, armAnchorX);
  silhouetteArm(bArm, palette, 'back');
  shadeArm(bArm, palette, 'back');
  featuresHand(bArm, palette, 'back');

  const fArm = new Grid(armW, armH, armAnchorX);
  silhouetteArm(fArm, palette, 'front');
  shadeArm(fArm, palette, 'front');
  featuresHand(fArm, palette, 'front');

  return { trunk, bArm, fArm };
}
