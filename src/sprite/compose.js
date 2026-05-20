// ─────────────────────────────────────────────────────────────────
// Compose — pixel pipeline orchestrator (FRONT VIEW).
//
// Pipeline stages (each MUTATES grid in place; order matters):
//   1. silhouetteTrunk  — fill body shape with skin BASE
//   2. silhouetteArm    — fill arm grid with skin tone (per side)
//   3. shadeTrunk       — symmetric front-lit shading + AO accents
//   4. shadeArm         — arm shading per side
//   5. featuresHead     — 2 eyes, brows, mouth, ear hints
//   6. featuresTorso    — nipples (2), navel, sternum, ab definition
//   7. featuresHand     — knuckle accent
//   8. featuresFoot     — toe/heel articulation per foot
//   9. briefs           — overlay underwear at hip/upper-thigh zone
//
// Lighting model (FRONT VIEW):
//   Key light from camera-front-top. Front-facing surfaces (chest,
//   forehead, thighs) catch light. Symmetric — both sides treated the
//   same. Center column gets slight extra light (closer to camera in
//   a barrel-chest sense). Vertical centerline shadows (sternum,
//   linea alba, between-legs gap) act as AO crevices.
//
// SIDE NOTES:
//   - The trunkWidthAt(y) profile returns EITHER {back, front} for
//     a single span row, OR {ranges: [[a,b], [c,d]]} for rows with
//     multiple disjoint spans (e.g. the legs with their gap). The
//     silhouette code handles both cases.
//   - "back/front" in the profile mean left-edge/right-edge in front
//     view — naming kept for code compatibility with side-view era.
// ─────────────────────────────────────────────────────────────────

import { Grid } from './grid.js';
import { T } from './palette.js';
import { trunkWidthAt, armProfileLocalSpriteY } from './anatomy.js';

// helper: set only if grid has a pixel at this coord
function setIfPresent(grid, x, y, color) {
  if (grid.has(x, y)) grid.set(x, y, color);
}

// helper: iterate every span of the trunk profile at row y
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
// SILHOUETTE STAGE — fill body shape with skin BASE.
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
// SHADING STAGE — symmetric front-lit + AO accents.
//
// Pass A: edge darkening — for each span row, the leftmost and
//   rightmost columns get MID_SHADOW (body curves away from camera
//   at the edges). Interior stays BASE.
//
// Pass B: anatomical accents:
//   - Center vertical: slight LIGHT down the chest centerline
//     (closer to camera)
//   - Sternum/linea alba: SHADOW down the center (crevice)
//   - Under-jaw shadow on shoulders/upper chest
//   - Top-of-shoulder rim highlight (catches overhead light)
//   - Crown highlight
//   - Inner-thigh shadow (each leg's inner edge)
// ─────────────────────────────────────────────────────────────────
export function shadeTrunk(grid, palette) {
  const skin = palette.skin;

  // ─── PASS A: edge darkening ───
  for (let y = 0; y < grid.height; y++) {
    forEachSpan(y, (x0, x1) => {
      const span = x1 - x0;
      if (span >= 2) {
        // For wide spans, darken both edges (symmetric front-view shading).
        grid.set(x0, y, skin[T.MID_SHADOW]);
        grid.set(x1, y, skin[T.MID_SHADOW]);
      } else if (span === 1) {
        // 2-wide row — leave both BASE (will be hit by accents if needed).
      }
    });
  }

  // ─── PASS B: vertical accents (centerline + symmetric pairs) ───

  // Crown / top of head: center pixel LIGHT (overhead key light catches
  // the top of the skull most directly).
  setIfPresent(grid, 0, 24, skin[T.LIGHT]);

  // Forehead: center column LIGHT (frontal forehead plane catches light).
  setIfPresent(grid, 0, 23, skin[T.LIGHT]);

  // Brow ridge — implicit through the brow feature pixels. No shading.

  // Cheek light at y=21: x=±1 (just inside the head edge) — cheek bone.
  // These are 1 column inside each side of the face.
  setIfPresent(grid, -1, 21, skin[T.LIGHT]);
  setIfPresent(grid, 1, 21, skin[T.LIGHT]);

  // Chin: y=19 center pixel LIGHT (chin catches front light).
  setIfPresent(grid, 0, 19, skin[T.LIGHT]);

  // Neck/shoulder transition: top of shoulder row (y=18) at x=0
  // gets a subtle MID for the suprasternal notch.
  setIfPresent(grid, 0, 18, skin[T.MID_SHADOW]);

  // Shoulder caps at y=18, x=±2 (just inside the shoulder edge):
  // LIGHT for the deltoid bulge.
  setIfPresent(grid, -2, 18, skin[T.LIGHT]);
  setIfPresent(grid, 2, 18, skin[T.LIGHT]);

  // Clavicle line at y=17: center LIGHT (clavicle ridge catches light).
  setIfPresent(grid, 0, 17, skin[T.LIGHT]);

  // Pec / chest: iter11 strips out the busy centerline. Edge shading
  // from Pass A + the navel below = enough chest definition. Adding
  // sternum + linea alba + pec front lights made the body read as
  // ladder-of-dark-pixels, not anatomy.

  // Waist y=12: center LIGHT (front of belly catches light).
  setIfPresent(grid, 0, 12, skin[T.LIGHT]);

  // ─── INNER-THIGH SHADOWS ───
  // Each leg has an INNER edge at x=±1 (the gap-facing side). Real
  // anatomy: inner thighs are in self-shadow. Apply MID to inner.
  for (let y = 2; y <= 7; y++) {
    setIfPresent(grid, -1, y, skin[T.MID_SHADOW]); // inner of left leg
    setIfPresent(grid, 1, y, skin[T.MID_SHADOW]); // inner of right leg
  }
  // Outer thigh stays BASE (front-lit).

  // Knee y=4: inner stays MID (above), but add x=±2 BASE highlight
  // since the kneecap reads as the front-most plane.
  // (No-op; already BASE from silhouette.)
}

// ─────────────────────────────────────────────────────────────────
// FEATURES — HEAD.
//
// FRONT VIEW: two eyes, brows, mouth, ear hints on both sides.
//
//   Eyes:   y=22, x=-1 and x=+1 (two single dark pixels)
//   Brows:  y=23, x=-1 and x=+1 (brow tones)
//   Mouth:  y=20, x=0 (single mouth seam pixel at center)
//   Ear:    y=21, x=-2 and x=+2 (ear at head edge — slight skin
//           shadow tone for ear-in-shade)
// ─────────────────────────────────────────────────────────────────
export function featuresHead(grid, palette) {
  const eye = palette.eye;
  const brow = palette.brow;

  // ─── EYES (y=22) ───
  // Two single-pixel eyes. iter11: use lash tone (warm dark brown)
  // instead of pupil (near-black). At 11×25 native, pupil-black reads
  // as huge glaring eyeholes; lash is dark enough to register as eyes
  // but soft enough to belong to the face.
  grid.set(-1, 22, eye.lash);
  grid.set(1, 22, eye.lash);

  // ─── BROWS (y=23) ───
  // One pixel above each eye. Brow tone is dark — matches hair color
  // when hair layer is added later.
  grid.set(-1, 23, brow);
  grid.set(1, 23, brow);

  // ─── MOUTH ───
  // iter11: dropped. Even MID_SHADOW at center-face reads as a smudge
  // at this scale. The reference uses no mouth at all (Stardew/Steve
  // style — the face is just eyes + cheek tone). If we want a mouth
  // later it'll need to be a 2-pixel horizontal seam on the mouth row.

  // ─── EARS (y=21) ───
  // Ear edges at x=±2 (head-edge), y=21 (cheek-line level). Already
  // MID_SHADOW from edge pass — leave them. iter11: don't reinforce
  // (the explicit MID_SHADOW set was making the head edges feel
  // hard-stamped; let the edge pass output stand).
  // iter12: dropped the nose pixel at (0, 21) — between two cheek
  // lights it read as a mustache, not a nose.
}

// ─────────────────────────────────────────────────────────────────
// FEATURES — TORSO.
//
// FRONT VIEW: two nipples, navel.
// ─────────────────────────────────────────────────────────────────
export function featuresTorso(grid, palette) {
  const skin = palette.skin;

  // ─── NIPPLES ───
  // Two MID_SHADOW pixels at y=16, x=±1 — already set to LIGHT by
  // shadeTrunk pec front. Override here for nipple darkness.
  // Actually iter08-style restraint: skip nipples for now (too busy
  // alongside sternum + cheek detail). Add later if needed.
  // (Intentional no-op.)

  // ─── NAVEL ───
  // Single DEEP pixel at y=11, x=0. Center of lower abdomen.
  grid.set(0, 11, skin[T.DEEP]);
}

// ─────────────────────────────────────────────────────────────────
// FEATURES — FOOT.
//
// Each foot is 3 wide at ground (y=0): inner toe, mid, outer toe.
// Symmetric anatomy per side.
// ─────────────────────────────────────────────────────────────────
export function featuresFoot(grid, palette) {
  const skin = palette.skin;

  // y=0 ground row: each foot is 3 cols wide.
  //   Left foot:  x=-2 (outer), x=-1 (mid), x=0 (inner toe)
  //   Right foot: x=+1 (inner toe), x=+2 (mid), x=+3 (outer)
  // (Symmetric; the inner toe touches the centerline.)
  setIfPresent(grid, -2, 0, skin[T.MID_SHADOW]); // outer of left foot
  setIfPresent(grid, -1, 0, skin[T.BASE]);
  setIfPresent(grid, 0, 0, skin[T.LIGHT]); // inner toe catches light
  setIfPresent(grid, 1, 0, skin[T.LIGHT]); // inner toe of right foot
  setIfPresent(grid, 2, 0, skin[T.BASE]);
  setIfPresent(grid, 3, 0, skin[T.MID_SHADOW]); // outer of right foot

  // y=1 ankle row: each foot 2 cols. Ankle bone at outer side (slight
  // MID_SHADOW to define the bone).
  setIfPresent(grid, -2, 1, skin[T.MID_SHADOW]); // outer ankle
  setIfPresent(grid, -1, 1, skin[T.BASE]);
  setIfPresent(grid, 1, 1, skin[T.BASE]);
  setIfPresent(grid, 2, 1, skin[T.MID_SHADOW]);

  // Add a SHADOW pixel between the feet at y=0, x=0/1 boundary?
  // The legs already have a gap at x=0; the feet touch at x=0..+1.
  // Leave as is — they touch naturally.
}

// ─────────────────────────────────────────────────────────────────
// BRIEFS — overlay underwear at y=8..10.
// ─────────────────────────────────────────────────────────────────
export function briefs(grid, palette) {
  const b = palette.brief;

  // y=10 waistband (top — has the RIM highlight band)
  for (let x = -2; x <= 2; x++) setIfPresent(grid, x, 10, b[T.LIGHT]);
  setIfPresent(grid, -2, 10, b[T.MID_SHADOW]); // edges darker
  setIfPresent(grid, 2, 10, b[T.MID_SHADOW]);
  setIfPresent(grid, 0, 10, b[T.RIM]); // center waistband shine

  // y=9 main brief
  for (let x = -2; x <= 2; x++) setIfPresent(grid, x, 9, b[T.BASE]);
  setIfPresent(grid, -2, 9, b[T.SHADOW]);
  setIfPresent(grid, 2, 9, b[T.SHADOW]);
  setIfPresent(grid, 0, 9, b[T.LIGHT]); // front center catches light

  // y=8 brief bottom — slightly darker (fabric crease)
  for (let x = -2; x <= 2; x++) setIfPresent(grid, x, 8, b[T.MID_SHADOW]);
  setIfPresent(grid, -2, 8, b[T.DEEP]);
  setIfPresent(grid, 2, 8, b[T.DEEP]);
}

// ─────────────────────────────────────────────────────────────────
// ARM — silhouette + shading + hand.
//
// Arm grid: 2 wide × 6 tall.
//   sprite-y=5: shoulder cap (top)
//   sprite-y=0: hand (bottom)
//   local x=0: shaft column
//   local x=+1: hand-widen (in +X direction, toward camera-right)
//
// Both arms are SKIN tone (front-lit). The Z-order in front view
// doesn't matter much (no real occlusion since arms are at body
// EDGES, not front/back of body).
// ─────────────────────────────────────────────────────────────────
export function silhouetteArm(grid, palette, _side) {
  const skin = palette.skin;
  for (let spriteY = 0; spriteY <= 5; spriteY++) {
    const w = armProfileLocalSpriteY(spriteY);
    if (!w) continue;
    for (let x = w.back; x <= w.front; x++) {
      grid.set(x, spriteY, skin[T.BASE]);
    }
  }
}

export function shadeArm(grid, palette, _side) {
  const skin = palette.skin;
  // Shoulder cap (top of arm) — catches overhead light.
  setIfPresent(grid, 0, 5, skin[T.LIGHT]);
  // Mid bicep — base tone.
  // Elbow — slight MID dark.
  setIfPresent(grid, 0, 3, skin[T.MID_SHADOW]);
  // Wrist — MID.
  setIfPresent(grid, 0, 1, skin[T.MID_SHADOW]);
}

export function featuresHand(grid, palette, _side) {
  const skin = palette.skin;
  // Hand at sprite-y=0. x=0 (back of hand) BASE, x=+1 (knuckle) MID.
  setIfPresent(grid, 0, 0, skin[T.BASE]);
  setIfPresent(grid, 1, 0, skin[T.MID_SHADOW]);
}

// ─────────────────────────────────────────────────────────────────
// ORCHESTRATOR — assemble full base body grids.
// ─────────────────────────────────────────────────────────────────
export function composeBase(palette, opts = {}) {
  const trunkW = opts.width ?? 11;
  const trunkH = opts.height ?? 25;
  const anchorX = opts.anchorX ?? Math.floor(trunkW / 2);

  const trunk = new Grid(trunkW, trunkH, anchorX);
  silhouetteTrunk(trunk, palette);
  shadeTrunk(trunk, palette);
  featuresHead(trunk, palette);
  featuresTorso(trunk, palette);
  featuresFoot(trunk, palette);
  briefs(trunk, palette);

  // Arms: 2 wide × 6 tall
  const armW = 2;
  const armH = 6;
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
