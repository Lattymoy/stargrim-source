// ─────────────────────────────────────────────────────────────
// SURFACE STRUCTURES — sculpted voxel buildings that sit on a planet.
//
// TIER 3 of the landmark plan (single building) comes first: it is the ATOM the
// other two tiers are made of — a settlement is a cluster of these with a path,
// a city is many with highways cut through. Get one building world-true against
// the rover and the on-foot figure, lock it, then move up a tier.
//
// SAME METHOD AND SAME PIPELINE AS PROPS. A building is a voxel VOLUME (VoxField):
// sculpted from shape functions, eroded with fractal noise, carved for openings,
// surface-shaded, then reduced to only the faces you can see. It reuses the prop
// SLOT indexing (DARK / MID / LIGHT / ACCENT / EMIT), so it bakes through the same
// palette-indexed sprite bake (tools/prop-spritebake.mjs → an atlas of INDICES,
// coloured by the planet's own ramp at load). Consequences that matter here:
//   • Detail is free. Face count costs BAKE TIME only; the runtime draws a
//     billboard. So the budget goes all the way in.
//   • A building is coloured by the SAME ramp as the ground it stands on — local
//     stone, never pasted-on colour.
//   • Origin is the GROUND PLANE (z = 0); a building sits on terrain by
//     translation alone, exactly like a prop.
//
// SCALE. Voxels emit at S world-units each (matched to the prop scale so a
// building shares the surface's world-unit space). The two rulers this is tuned
// against: the on-foot figure is FIGURE_H = 16.05 world units tall, and the rover
// footprint is ROVER.EXT = 13 half-length (~26 long) × TY = 6 half-track. A single
// countryside building reads as a modest structure — taller than a person, roughly
// one rover-length across. The doorway is deliberately one figure-height tall.
//
// EXTERIOR ONLY. There is no interior: the doorway is a recessed niche, not a hole
// through to a room. Lived-in vs ruined is a later state pass on the same sculpt.
// ─────────────────────────────────────────────────────────────

import { VoxField, makeNoise, fbm } from './voxField.js';
import { SLOT } from './propModels.js';

/** Emitted faces of the last-built structure. Mirrors propModels.propFaces:
 *  buildBuilding() clears this and refills it, and the bake/prototype read it. */
export const structureFaces = [];

/** World units per voxel. Matched to the prop scale (propModels GRID .s) so a
 *  building lives in the same world-unit space as scatter and bakes identically. */
export const STRUCT_SCALE = 0.62;

/** Voxel grid for the single-building tier. Sized so the sculpt reaches the world
 *  targets above at STRUCT_SCALE, with headroom above the ridge for the chimney. */
const GRID = { w: 58, d: 44, h: 64 };

// Massing constants (voxel space). Kept as named values so the tuner — and Mac's
// eye — can move them one at a time.
const WALL_TOP = 38; // walls rise z = 0 .. WALL_TOP  (~23.5 world u eave line, ~1.5× a person)
const HX = 22; // footprint half-extent along x (the long axis / ridge)
const HY = 15; // footprint half-extent along y (gable cross-axis)
const RIDGE_RISE = 16; // gable peak sits WALL_TOP + RIDGE_RISE above ground (~34 world u peak, ~2.1×)
const EAVE = 2; // roof overhang beyond the walls, in voxels
const CHIMNEY_TOP = WALL_TOP + RIDGE_RISE + 5; // stack clears the ridge by a little
const DOOR_H = 26; // doorway height (~16 world u — one figure-height, on purpose)
const DOOR_HW = 4; // doorway half-width
const DOOR_DEPTH = 10; // how far the doorway recesses in (never through the mass)

/** Roofline height of the gable at cross-axis offset dy = |y - cy|. Peak at the
 *  ridge (dy = 0), dropping to the eave line (WALL_TOP) at the wall (dy = HY). */
function roofline(dy) {
  const t = Math.max(0, 1 - dy / HY); // 1 at ridge → 0 at eave
  return WALL_TOP + RIDGE_RISE * t;
}

/**
 * Sculpt one single-building exterior into structureFaces.
 * @param {number} seed  varies the erosion/grit; the massing stays stable.
 */
export function buildBuilding(seed = 0) {
  structureFaces.length = 0;
  const n = makeNoise(seed);
  const { w, d, h } = GRID;
  const f = new VoxField(w, d, h);
  const cx = w / 2,
    cy = d / 2;

  // ── SOLID MASSING: rectangular walls + a triangular gable top, one shell.
  // Below WALL_TOP is wall (MID); above it, inside the gable wedge, is roof
  // material (ACCENT) so the roof reads as a distinct surface from the plaster.
  // A light noise cut on the roof only keeps the ridge and eaves off razor-true —
  // the walls stay intact, because this is a standing building, not a ruin.
  f.sculpt((x, y, z) => {
    const dx = Math.abs(x - cx),
      dy = Math.abs(y - cy);
    if (dx > HX || dy > HY) return null; // outside footprint
    if (z < WALL_TOP) return [SLOT.MID, 2]; // wall body
    if (z <= roofline(dy)) {
      // roof wedge — nibble the surface a touch so it isn't a perfect prism
      if (fbm(n, x * 0.22, y * 0.22, z * 0.22, 3) < 0.26) return null;
      return [SLOT.ACCENT, 3];
    }
    return null;
  });

  // ── EAVE LIP: a thin overhang of roof material a hair proud of the walls in y,
  // at the eave line. Its underside becomes the dark under-shade in shadeSurfaces,
  // which is most of what sells "roof" from the drive view.
  f.sculpt((x, y, z) => {
    const dx = Math.abs(x - cx),
      dy = Math.abs(y - cy);
    if (dx > HX + EAVE || dy <= HY || dy > HY + EAVE) return null;
    if (z < WALL_TOP - 1 || z > WALL_TOP + 2) return null;
    return [SLOT.ACCENT, 2];
  });

  // ── CHIMNEY: a small stack off the ridge on the +x half, rising above the peak.
  const chx = Math.round(cx + HX * 0.5);
  f.sculpt((x, y, z) => {
    if (Math.abs(x - chx) > 2 || Math.abs(y - cy) > 2) return null;
    if (z < WALL_TOP || z > CHIMNEY_TOP) return null;
    return [SLOT.MID, 2];
  });

  // ── DOORWAY: recess a niche into the FRONT wall (the −y face). It stops well
  // short of the far wall, so there is no through-hole and no interior implied.
  f.carve((x, y, z) => {
    if (Math.abs(x - cx) > DOOR_HW || z > DOOR_H) return false;
    return y >= cy - HY - 1 && y <= cy - HY + DOOR_DEPTH;
  });

  // ── WINDOWS: shallow recesses on the two long (±y) walls and the gable ends.
  // Dark niches that read as windows; the lit-window state is a later pass.
  const winZ0 = 16,
    winZ1 = 30,
    winHW = 3,
    winDepth = 3;
  const windowAt = (x, y, z, faceY, faceX) => {
    if (z < winZ0 || z > winZ1) return false;
    if (faceY != null) {
      if (Math.abs(x - faceX) > winHW) return false;
      return faceY < 0
        ? y >= cy - HY - 1 && y <= cy - HY + winDepth
        : y >= cy + HY - winDepth && y <= cy + HY + 1;
    }
    return false;
  };
  f.carve((x, y, z) => {
    // front wall: two windows flanking the door
    if (windowAt(x, y, z, -1, cx - 12)) return true;
    if (windowAt(x, y, z, -1, cx + 12)) return true;
    // back wall: three evenly spaced
    if (windowAt(x, y, z, 1, cx - 12)) return true;
    if (windowAt(x, y, z, 1, cx)) return true;
    if (windowAt(x, y, z, 1, cx + 12)) return true;
    return false;
  });

  f.pruneFloating();
  // Light the tops (step 4), darken the undersides of the eaves (step 1) — the
  // same one-pass surface shade props use.
  f.shadeSurfaces(null, 4, 1);
  f.emit(structureFaces, cx, cy, STRUCT_SCALE);
  return structureFaces;
}

/** World-space bounding box of the current structureFaces — min/max on each axis.
 *  Used by the tuner to report size against the figure/rover rulers, and later by
 *  placement. Returns null if nothing has been built. */
export function structureBBox() {
  if (!structureFaces.length) return null;
  let mnx = 1e9,
    mny = 1e9,
    mnz = 1e9,
    mxx = -1e9,
    mxy = -1e9,
    mxz = -1e9;
  for (const face of structureFaces) {
    for (const p of face.p) {
      if (p[0] < mnx) mnx = p[0];
      if (p[0] > mxx) mxx = p[0];
      if (p[1] < mny) mny = p[1];
      if (p[1] > mxy) mxy = p[1];
      if (p[2] < mnz) mnz = p[2];
      if (p[2] > mxz) mxz = p[2];
    }
  }
  return { mnx, mny, mnz, mxx, mxy, mxz, sx: mxx - mnx, sy: mxy - mny, sz: mxz - mnz };
}
