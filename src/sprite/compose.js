// ─────────────────────────────────────────────────────────────────
// Compose — pixel pipeline orchestrator (FRONT VIEW, 21×49).
//
// Pipeline stages (each MUTATES grid in place; order matters):
//   1. silhouetteTrunk  — fill body with skin BASE
//   2. silhouetteArm    — fill arm grid (3 wide × 15 tall)
//   3. shadeTrunk       — symmetric front-lit edge shading + region highlights
//   4. shadeArm         — per-arm tonal shaping
//   5. featuresHead     — sclera+pupil eyes, brows, nose, mouth, ears, chin
//   6. featuresTorso    — pec curves, nipples, sternum line, ab segments, navel, hip bones
//   7. featuresFoot     — toes + ankle bones per foot
//   8. featuresHand     — knuckles + thumb
//   9. briefs           — overlay underwear (waistband, body, leg holes)
//
// Lighting model: key light from front-top, symmetric. Front-facing
// surfaces (forehead, pec front, ab plane, kneecap, foot toes) catch
// LIGHT. Edges (head edge, shoulder outer, waist sides) get MID
// shadow. Crevices (sternum groove, linea alba, inner thigh, mouth
// seam, navel pit) get SHADOW or DEEP.
// ─────────────────────────────────────────────────────────────────

import { Grid } from './grid.js';
import { T } from './palette.js';
import { trunkWidthAt, armProfileLocalSpriteY } from './anatomy.js';

function setIfPresent(grid, x, y, color) {
  if (grid.has(x, y)) grid.set(x, y, color);
}

function forEachSpan(y, cb) {
  const w = trunkWidthAt(y);
  if (!w) return;
  if (w.ranges) {
    for (const [a, b] of w.ranges) cb(a, b);
  } else {
    cb(w.back, w.front);
  }
}

// ─────────────────────────────────────────────────────────────────
// SILHOUETTE — fill with BASE.
// ─────────────────────────────────────────────────────────────────
export function silhouetteTrunk(grid, palette) {
  const base = palette.skin[T.BASE];
  for (let y = 0; y < grid.height; y++) {
    forEachSpan(y, (x0, x1) => {
      for (let x = x0; x <= x1; x++) grid.set(x, y, base);
    });
  }
}

// ─────────────────────────────────────────────────────────────────
// SHADING — edge falloff + centerline accents.
// ─────────────────────────────────────────────────────────────────
export function shadeTrunk(grid, palette) {
  const skin = palette.skin;

  // Pass A: darken both edge columns of every span (symmetric falloff).
  for (let y = 0; y < grid.height; y++) {
    forEachSpan(y, (x0, x1) => {
      if (x1 - x0 >= 2) {
        grid.set(x0, y, skin[T.MID_SHADOW]);
        grid.set(x1, y, skin[T.MID_SHADOW]);
      }
    });
  }

  // Pass B: regional accents.

  // ── HEAD ──
  // Crown highlight (top): brightest where light hits the skull.
  setIfPresent(grid, 0, 48, skin[T.LIGHT]);
  setIfPresent(grid, -1, 48, skin[T.LIGHT]);
  setIfPresent(grid, 1, 48, skin[T.LIGHT]);
  // Forehead plane (front-lit).
  setIfPresent(grid, 0, 47, skin[T.LIGHT]);
  setIfPresent(grid, -1, 47, skin[T.LIGHT]);
  setIfPresent(grid, 1, 47, skin[T.LIGHT]);
  setIfPresent(grid, 0, 46, skin[T.LIGHT]);

  // Temple sides slightly darker (sides of skull are in slight shadow).
  setIfPresent(grid, -3, 46, skin[T.BASE]);
  setIfPresent(grid, 3, 46, skin[T.BASE]);
  setIfPresent(grid, -3, 45, skin[T.BASE]);
  setIfPresent(grid, 3, 45, skin[T.BASE]);

  // Cheek plane y=40..41 — front-lit area below eyes.
  for (let x = -2; x <= 2; x++) {
    setIfPresent(grid, x, 40, skin[T.LIGHT]);
  }

  // Chin / jaw highlight at y=38 (chin tip).
  setIfPresent(grid, 0, 38, skin[T.LIGHT]);

  // Neck shadow at y=37 (under-jaw cast shadow).
  setIfPresent(grid, -2, 37, skin[T.SHADOW]);
  setIfPresent(grid, -1, 37, skin[T.MID_SHADOW]);
  setIfPresent(grid, 0, 37, skin[T.MID_SHADOW]);
  setIfPresent(grid, 1, 37, skin[T.MID_SHADOW]);
  setIfPresent(grid, 2, 37, skin[T.SHADOW]);

  // ── SHOULDERS / TORSO ──
  // Shoulder cap LIGHT at deltoid bulge (just inside the outer edge).
  setIfPresent(grid, -5, 36, skin[T.LIGHT]);
  setIfPresent(grid, -4, 36, skin[T.LIGHT]);
  setIfPresent(grid, 4, 36, skin[T.LIGHT]);
  setIfPresent(grid, 5, 36, skin[T.LIGHT]);
  // Suprasternal notch (between collarbones, center) MID.
  setIfPresent(grid, 0, 36, skin[T.MID_SHADOW]);
  setIfPresent(grid, -1, 36, skin[T.SHADOW]);
  setIfPresent(grid, 1, 36, skin[T.SHADOW]);

  // Clavicle ridge at y=35 — LIGHT line catches light.
  setIfPresent(grid, -3, 35, skin[T.LIGHT]);
  setIfPresent(grid, -2, 35, skin[T.LIGHT]);
  setIfPresent(grid, 2, 35, skin[T.LIGHT]);
  setIfPresent(grid, 3, 35, skin[T.LIGHT]);
  // Suprasternal notch continues
  setIfPresent(grid, 0, 35, skin[T.MID_SHADOW]);

  // ── PEC CURVES y=32..34 ──
  // Pec front (x=-3..-1 and x=+1..+3) catches light at upper pec.
  // Pec underline (y=32) gets shadow band.
  setIfPresent(grid, -3, 34, skin[T.LIGHT]);
  setIfPresent(grid, -2, 34, skin[T.LIGHT]);
  setIfPresent(grid, -1, 34, skin[T.BASE]);
  setIfPresent(grid, 0, 34, skin[T.MID_SHADOW]); // sternum centerline
  setIfPresent(grid, 1, 34, skin[T.BASE]);
  setIfPresent(grid, 2, 34, skin[T.LIGHT]);
  setIfPresent(grid, 3, 34, skin[T.LIGHT]);

  setIfPresent(grid, 0, 33, skin[T.MID_SHADOW]); // sternum
  setIfPresent(grid, -3, 33, skin[T.BASE]);
  setIfPresent(grid, 3, 33, skin[T.BASE]);

  // Pec underline y=32: a SUBTLE shadow at bottom of pecs. iter14 had
  // MID_SHADOW across 3+3 cols which read as a heavy chest band. Drop
  // to single pixels at the outer pec corners only.
  setIfPresent(grid, -3, 32, skin[T.MID_SHADOW]);
  setIfPresent(grid, 3, 32, skin[T.MID_SHADOW]);
  setIfPresent(grid, 0, 32, skin[T.SHADOW]); // sternum bottom (deepest)

  // ── ABDOMEN y=24..30 ──
  // Linea alba (vertical center groove) — MID continues from sternum.
  setIfPresent(grid, 0, 31, skin[T.MID_SHADOW]);
  setIfPresent(grid, 0, 30, skin[T.MID_SHADOW]);
  setIfPresent(grid, 0, 29, skin[T.MID_SHADOW]);
  setIfPresent(grid, 0, 28, skin[T.MID_SHADOW]);
  setIfPresent(grid, 0, 27, skin[T.MID_SHADOW]);
  // (y=26 waist will be center LIGHT — front of belly)
  setIfPresent(grid, 0, 26, skin[T.LIGHT]);
  setIfPresent(grid, 0, 25, skin[T.LIGHT]);
  setIfPresent(grid, 0, 24, skin[T.LIGHT]);

  // Ab segments (subtle definition on the abs).
  // Each ab block is 1px LIGHT on the front-facing top edge.
  setIfPresent(grid, -2, 30, skin[T.LIGHT]); // upper ab right
  setIfPresent(grid, 2, 30, skin[T.LIGHT]); // upper ab left
  setIfPresent(grid, -2, 28, skin[T.LIGHT]); // mid ab right
  setIfPresent(grid, 2, 28, skin[T.LIGHT]); // mid ab left
  // Subtle dark transverse band between ab rows.
  setIfPresent(grid, -2, 29, skin[T.MID_SHADOW]);
  setIfPresent(grid, 2, 29, skin[T.MID_SHADOW]);

  // ── HIP BONES y=22..24 ──
  // Hip bone (anterior superior iliac spine) — LIGHT at x=±3 y=23.
  setIfPresent(grid, -3, 23, skin[T.LIGHT]);
  setIfPresent(grid, 3, 23, skin[T.LIGHT]);

  // ── INNER THIGH SHADOWS ──
  // Inner edge of each leg (x=±1) at y=12..16 — MID_SHADOW for inner-thigh shade.
  for (let y = 12; y <= 16; y++) {
    setIfPresent(grid, -1, y, skin[T.MID_SHADOW]);
    setIfPresent(grid, 1, y, skin[T.MID_SHADOW]);
  }

  // ── KNEE ──
  // Kneecap at y=11 catches light (front-facing knee plane).
  setIfPresent(grid, -3, 11, skin[T.LIGHT]);
  setIfPresent(grid, -2, 11, skin[T.LIGHT]);
  setIfPresent(grid, 2, 11, skin[T.LIGHT]);
  setIfPresent(grid, 3, 11, skin[T.LIGHT]);

  // ── CALF MUSCLE ──
  // Outer calf bulge — LIGHT at y=7..8 on outer edge of each leg.
  setIfPresent(grid, -3, 8, skin[T.LIGHT]);
  setIfPresent(grid, -3, 7, skin[T.LIGHT]);
  setIfPresent(grid, 3, 8, skin[T.LIGHT]);
  setIfPresent(grid, 3, 7, skin[T.LIGHT]);

  // ── SHIN ──
  // Front shin (inner-front column) catches light.
  setIfPresent(grid, -2, 6, skin[T.LIGHT]);
  setIfPresent(grid, -2, 5, skin[T.LIGHT]);
  setIfPresent(grid, 2, 6, skin[T.LIGHT]);
  setIfPresent(grid, 2, 5, skin[T.LIGHT]);
}

// ─────────────────────────────────────────────────────────────────
// FEATURES — HEAD.
//
// Eyes: 2-pixel wide with sclera + pupil. Left eye sclera at x=-3,
// pupil at x=-2. Right eye pupil at x=+2, sclera at x=+3. Looking
// forward = pupils at INNER side of each eye.
//
// Brows: 3 wide, lash-tone above each eye.
//
// Nose: vertical 3-tall ridge at center, with nostrils at base.
//
// Mouth: 3-wide seam at y=41 with subtle lip light.
//
// Ears: x=±4 head edges with cartilage darker spot.
// ─────────────────────────────────────────────────────────────────
export function featuresHead(grid, palette) {
  const eye = palette.eye;
  const mouth = palette.mouth;
  const brow = palette.brow;
  const skin = palette.skin;

  // ─── EYES (y=43) ───
  // Each eye 2 wide. Sclera (off-white) + pupil (dark).
  // Eyes spread from x=-3..-2 and x=+2..+3, gap at x=-1..+1 for nose.
  grid.set(-3, 43, eye.sclera);
  grid.set(-2, 43, eye.iris ?? eye.pupil);
  grid.set(2, 43, eye.iris ?? eye.pupil);
  grid.set(3, 43, eye.sclera);

  // ─── BROWS (y=45) ───
  // 3 wide each, just above eyes.
  for (let x = -3; x <= -1; x++) grid.set(x, 45, brow);
  for (let x = 1; x <= 3; x++) grid.set(x, 45, brow);
  // Inner brow tail slightly lighter (lash tone) — natural brow gradient.
  grid.set(-1, 45, eye.lash);
  grid.set(1, 45, eye.lash);

  // ─── NOSE (y=41..43) ───
  // iter14: simpler. Just the tip pixel at y=42 (front-lit), bridge
  // BASE at y=43, and a single subtle nostril dot at y=41.
  // iter13 had 5 nose pixels stacked with the mouth which read as a
  // mustache.
  setIfPresent(grid, 0, 43, skin[T.BASE]); // bridge
  setIfPresent(grid, 0, 42, skin[T.LIGHT]); // tip catches light

  // ─── MOUTH (y=40) ───
  // ONE pixel. Three was a mustache. Two reads as moustache-lite.
  // One pixel is the canonical pixel-art mouth at this scale.
  grid.set(0, 40, mouth.seam);

  // ─── EARS (y=42..43) ───
  // Ear pixels at head edge (x=±4) y=42..43.
  setIfPresent(grid, -4, 43, skin[T.SHADOW]); // ear shadow
  setIfPresent(grid, -4, 42, skin[T.MID_SHADOW]);
  setIfPresent(grid, 4, 43, skin[T.SHADOW]);
  setIfPresent(grid, 4, 42, skin[T.MID_SHADOW]);

  // ─── CHEEKBONE ───
  // y=42 x=±2: subtle BASE (let directional handle, don't override).
  // iter13 had LIGHT which read as bright spots flanking the nose.
  setIfPresent(grid, -2, 42, skin[T.BASE]);
  setIfPresent(grid, 2, 42, skin[T.BASE]);
}

// ─────────────────────────────────────────────────────────────────
// FEATURES — TORSO.
//
// Nipples: small MID_SHADOW dot at each pec front (x=±2 y=33).
// Navel: DEEP at center y=25.
// ─────────────────────────────────────────────────────────────────
export function featuresTorso(grid, palette) {
  const skin = palette.skin;

  // Nipples — 1px MID_SHADOW each.
  setIfPresent(grid, -3, 33, skin[T.MID_SHADOW]);
  setIfPresent(grid, 3, 33, skin[T.MID_SHADOW]);

  // Navel — DEEP at center.
  grid.set(0, 25, skin[T.DEEP]);
  // Slight ring of MID around navel for depth.
  setIfPresent(grid, -1, 25, skin[T.MID_SHADOW]);
  setIfPresent(grid, 1, 25, skin[T.MID_SHADOW]);
}

// ─────────────────────────────────────────────────────────────────
// FEATURES — FOOT.
//
// Each foot 5-6 wide. Big toe at inner side, smaller toes outward.
// ─────────────────────────────────────────────────────────────────
export function featuresFoot(grid, palette) {
  const skin = palette.skin;

  // y=0 sole + toes:
  // LEFT foot: x=-5..0 (6 wide). Big toe at x=0 (inner), small toes outward.
  // RIGHT foot: x=+1..+6 (6 wide). Big toe at x=+1 (inner).
  // Toes catch front-light, sole edge is in shadow.

  // Left foot toes
  setIfPresent(grid, -5, 0, skin[T.MID_SHADOW]); // outer toe
  setIfPresent(grid, -4, 0, skin[T.BASE]);
  setIfPresent(grid, -3, 0, skin[T.BASE]);
  setIfPresent(grid, -2, 0, skin[T.LIGHT]);
  setIfPresent(grid, -1, 0, skin[T.LIGHT]);
  setIfPresent(grid, 0, 0, skin[T.LIGHT]); // big toe (inner)

  // Right foot toes (mirror)
  setIfPresent(grid, 1, 0, skin[T.LIGHT]); // big toe
  setIfPresent(grid, 2, 0, skin[T.LIGHT]);
  setIfPresent(grid, 3, 0, skin[T.LIGHT]);
  setIfPresent(grid, 4, 0, skin[T.BASE]);
  setIfPresent(grid, 5, 0, skin[T.BASE]);
  setIfPresent(grid, 6, 0, skin[T.MID_SHADOW]); // outer toe

  // y=1 ankle/mid-foot — 5 wide each (x=-5..-1, x=+1..+5)
  // Ankle bone at outer side: MID_SHADOW
  setIfPresent(grid, -5, 1, skin[T.MID_SHADOW]); // outer ankle (lateral malleolus)
  setIfPresent(grid, -4, 1, skin[T.BASE]);
  setIfPresent(grid, -3, 1, skin[T.BASE]);
  setIfPresent(grid, -2, 1, skin[T.BASE]);
  setIfPresent(grid, -1, 1, skin[T.MID_SHADOW]); // inner ankle (medial malleolus)
  setIfPresent(grid, 1, 1, skin[T.MID_SHADOW]);
  setIfPresent(grid, 2, 1, skin[T.BASE]);
  setIfPresent(grid, 3, 1, skin[T.BASE]);
  setIfPresent(grid, 4, 1, skin[T.BASE]);
  setIfPresent(grid, 5, 1, skin[T.MID_SHADOW]);
}

// ─────────────────────────────────────────────────────────────────
// BRIEFS — overlay underwear at y=17..21 (5 rows).
// ─────────────────────────────────────────────────────────────────
export function briefs(grid, palette) {
  const b = palette.brief;

  // y=21 waistband (top, with RIM highlight at center)
  for (let x = -4; x <= 4; x++) setIfPresent(grid, x, 21, b[T.LIGHT]);
  setIfPresent(grid, -4, 21, b[T.MID_SHADOW]);
  setIfPresent(grid, 4, 21, b[T.MID_SHADOW]);
  // RIM band thin highlight near top of waistband
  for (let x = -2; x <= 2; x++) setIfPresent(grid, x, 21, b[T.RIM]);

  // y=20 waistband body (BASE)
  for (let x = -4; x <= 4; x++) setIfPresent(grid, x, 20, b[T.BASE]);
  setIfPresent(grid, -4, 20, b[T.SHADOW]);
  setIfPresent(grid, 4, 20, b[T.SHADOW]);

  // y=19 main brief
  for (let x = -4; x <= 4; x++) setIfPresent(grid, x, 19, b[T.BASE]);
  setIfPresent(grid, -4, 19, b[T.SHADOW]);
  setIfPresent(grid, 4, 19, b[T.SHADOW]);
  // Subtle front-center highlight
  setIfPresent(grid, 0, 19, b[T.LIGHT]);

  // y=18 main brief (lower)
  for (let x = -4; x <= 4; x++) setIfPresent(grid, x, 18, b[T.BASE]);
  setIfPresent(grid, -4, 18, b[T.SHADOW]);
  setIfPresent(grid, 4, 18, b[T.SHADOW]);

  // y=17 leg holes (brief bottom + leg-opening curves)
  // Outer edges DEEP for leg-hole shadow.
  for (let x = -4; x <= 4; x++) setIfPresent(grid, x, 17, b[T.MID_SHADOW]);
  setIfPresent(grid, -4, 17, b[T.DEEP]);
  setIfPresent(grid, -3, 17, b[T.DEEP]);
  setIfPresent(grid, 3, 17, b[T.DEEP]);
  setIfPresent(grid, 4, 17, b[T.DEEP]);
  // Center crotch fabric stays as MID
}

// ─────────────────────────────────────────────────────────────────
// ARM — silhouette + shading + hand.
//
// 2 wide × 15 tall. Despite being 2 wide, the 15 rows of vertical
// length allow real arm articulation through TONAL variation across
// rows (shoulder cap LIGHT, bicep BASE, elbow MID, forearm BASE,
// wrist MID, hand BASE+knuckle MID).
// ─────────────────────────────────────────────────────────────────
export function silhouetteArm(grid, palette, _side) {
  const skin = palette.skin;
  for (let y = 0; y < grid.height; y++) {
    const w = armProfileLocalSpriteY(y);
    if (!w) continue;
    for (let x = w.back; x <= w.front; x++) {
      grid.set(x, y, skin[T.BASE]);
    }
  }
}

export function shadeArm(grid, palette, _side) {
  const skin = palette.skin;
  // y=14 shoulder cap (top) — both pixels LIGHT (overhead light catches).
  setIfPresent(grid, 0, 14, skin[T.LIGHT]);
  setIfPresent(grid, 1, 14, skin[T.LIGHT]);
  // y=13 upper bicep
  setIfPresent(grid, 0, 13, skin[T.LIGHT]);
  setIfPresent(grid, 1, 13, skin[T.BASE]);
  // y=12 bicep mid — outer is MID (edge), inner is BASE
  setIfPresent(grid, 0, 12, skin[T.MID_SHADOW]);
  setIfPresent(grid, 1, 12, skin[T.BASE]);
  // y=11 lower bicep
  setIfPresent(grid, 0, 11, skin[T.MID_SHADOW]);
  // y=10 elbow — slight shadow
  setIfPresent(grid, 0, 10, skin[T.MID_SHADOW]);
  setIfPresent(grid, 1, 10, skin[T.MID_SHADOW]);
  // y=9 upper forearm
  setIfPresent(grid, 0, 9, skin[T.BASE]);
  setIfPresent(grid, 1, 9, skin[T.LIGHT]); // inner forearm catches light
  // y=8..7 forearm
  setIfPresent(grid, 0, 8, skin[T.MID_SHADOW]);
  setIfPresent(grid, 1, 8, skin[T.BASE]);
  setIfPresent(grid, 0, 7, skin[T.MID_SHADOW]);
  setIfPresent(grid, 1, 7, skin[T.BASE]);
  // y=6 forearm lower
  setIfPresent(grid, 0, 6, skin[T.MID_SHADOW]);
  setIfPresent(grid, 1, 6, skin[T.BASE]);
  // y=5 wrist — MID
  setIfPresent(grid, 0, 5, skin[T.MID_SHADOW]);
  setIfPresent(grid, 1, 5, skin[T.MID_SHADOW]);
  // y=4 hand back
  setIfPresent(grid, 0, 4, skin[T.BASE]);
  setIfPresent(grid, 1, 4, skin[T.LIGHT]);
  // y=3..2 knuckles
  setIfPresent(grid, 0, 3, skin[T.BASE]);
  setIfPresent(grid, 1, 3, skin[T.MID_SHADOW]);
  setIfPresent(grid, 0, 2, skin[T.MID_SHADOW]);
  setIfPresent(grid, 1, 2, skin[T.BASE]);
  // y=1 finger
  setIfPresent(grid, 0, 1, skin[T.MID_SHADOW]);
  setIfPresent(grid, 1, 1, skin[T.MID_SHADOW]);
  // y=0 finger tip — anatomy returns 1-wide at this Y (only inner col)
  setIfPresent(grid, 1, 0, skin[T.MID_SHADOW]);
}

export function featuresHand(grid, palette, _side) {
  const skin = palette.skin;
  // Thumb hint: y=3 inner side
  setIfPresent(grid, 1, 3, skin[T.MID_SHADOW]);
  // Knuckle line: y=2 outer
  setIfPresent(grid, 0, 2, skin[T.SHADOW]);
}

// ─────────────────────────────────────────────────────────────────
// ORCHESTRATOR
// ─────────────────────────────────────────────────────────────────
export function composeBase(palette, opts = {}) {
  const trunkW = opts.width ?? 21;
  const trunkH = opts.height ?? 49;
  const anchorX = opts.anchorX ?? Math.floor(trunkW / 2);

  const trunk = new Grid(trunkW, trunkH, anchorX);
  silhouetteTrunk(trunk, palette);
  shadeTrunk(trunk, palette);
  featuresHead(trunk, palette);
  featuresTorso(trunk, palette);
  featuresFoot(trunk, palette);
  briefs(trunk, palette);

  // Arms: 2 wide × 15 tall
  const armW = 2;
  const armH = 15;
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
