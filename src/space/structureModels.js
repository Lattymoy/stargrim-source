// ─────────────────────────────────────────────────────────────
// SURFACE STRUCTURES — sculpted voxel BUILDINGS. Manufactured, not natural.
//
// TIER 3 of the landmark plan (single building) is the ATOM the other two tiers
// are made of — a settlement is a cluster of these, a city is many with highways
// cut through. Lock one building world-true against the rover and the on-foot
// figure, then climb a tier.
//
// THESE ARE BUILT, AND THEY LOOK IT. A building does NOT take the planet's rock
// colour — it carries its own MANUFACTURED palette (see structurePalette.js):
// steel hull, lit trim, a faction accent stripe, and emissive windows. The form
// is hard-surface / futuristic: a plinth, a stepped two-tier body with chamfered
// corners, a roof equipment deck with vents and a comms mast, panel-seam relief,
// and glowing window bands. There is no weathering — clean edges; the RUINED
// state is a later pass on the same sculpt.
//
// METHOD IS THE PROP PIPELINE. A building is a voxel VOLUME (VoxField): sculpted
// from shape functions, carved for seams and openings, then reduced to only the
// faces you can see. It reuses the prop SLOT ids (DARK/MID/LIGHT/ACCENT/EMIT) so
// it bakes through the same palette-INDEXED sprite bake — the difference is only
// which palette resolves the indices at load (a manufactured scheme, never the
// biome ramp). Detail is therefore FREE: face count is bake time, the runtime
// draws a billboard. The budget goes all the way in — that is the whole point.
//
// SCALE. Voxels emit at STRUCT_SCALE world-units each (matched to the prop scale
// so a building shares the surface's world-unit space). Rulers it is tuned
// against: the on-foot figure is 16.05 world units tall; the rover footprint is
// ROVER.EXT = 13 half-length (~26 long) × TY = 6 half-track. A single outpost
// reads as a substantial-but-single structure — body ~2.5× a person, the mast
// carrying it taller, footprint ~1.2 rover-lengths across.
//
// Origin is the GROUND PLANE (z = 0); a building sits on terrain by translation.
// ─────────────────────────────────────────────────────────────

import { VoxField } from './voxField.js';
import { SLOT } from './propModels.js';

/** Emitted faces of the last-built structure. Mirrors propModels.propFaces:
 *  buildBuilding() clears this and refills it; the bake/tuner read it. */
export const structureFaces = [];

/** World units per voxel. Matched to the prop scale so structures live in the
 *  same world-unit space as scatter and bake identically. */
export const STRUCT_SCALE = 0.62;

/** Voxel grid for the single-building tier — tall enough for two tiers, a roof
 *  deck and a comms mast at STRUCT_SCALE. */
const GRID = { w: 64, d: 52, h: 96 };

// Massing (voxel space, z up). Named so the tuner — and Mac's eye — move them
// one at a time.
const PLINTH_H = 4; // foundation course, a touch wider than the body
const LOW_TOP = 44; // top of the lower tier
const UP_TOP = 66; // top of the upper tier body (the roof deck sits here)
const HX = 24; // lower-tier footprint half-extent, long axis (x)
const HY = 18; // lower-tier footprint half-extent, cross axis (y)
const SETBACK = 6; // how far the upper tier steps in from the lower
const CHAMFER = 6; // 45° cut on every vertical corner — the hard-surface read
const TOP_BEVEL = 4; // the upper tier's top edges bevel in over this many rows
const MAST_TOP = 90; // comms mast tip
const DOOR_H = 26; // airlock height (~16 world u — one figure-height)
const DOOR_HW = 4; // airlock half-width
const DOOR_DEPTH = 8; // recess depth (never through the mass)

const HUX = HX - SETBACK; // upper-tier half-extents
const HUY = HY - SETBACK;

/** A rectangular footprint with 45° chamfered corners, centred on (cx,cy).
 *  Returns true if (x,y) is inside the plate at half-extents hxx,hyy. */
function inPlate(x, y, cx, cy, hxx, hyy, chamfer) {
  const dx = Math.abs(x - cx),
    dy = Math.abs(y - cy);
  if (dx > hxx || dy > hyy) return false;
  const ox = dx - (hxx - chamfer),
    oy = dy - (hyy - chamfer);
  if (ox > 0 && oy > 0 && ox + oy > chamfer) return false; // corner cut
  return true;
}

/** Repaint only the OUTER SKIN voxels (those with an exposed vertical face)
 *  inside a z-band to a slot — how the accent stripe and the emissive window
 *  bands are laid onto the finished hull without touching interior volume. */
function paintSkinBand(f, cx, cy, z0, z1, slot, step) {
  for (let z = z0; z <= z1; z++)
    for (let y = 0; y < f.d; y++)
      for (let x = 0; x < f.w; x++) {
        if (!f.get(x, y, z)) continue;
        if (
          !f.get(x + 1, y, z) ||
          !f.get(x - 1, y, z) ||
          !f.get(x, y + 1, z) ||
          !f.get(x, y - 1, z)
        )
          f.set(x, y, z, slot, step);
      }
}

/** Paint a rectangular patch of the FRONT (−y) skin to a slot — discrete lit
 *  windows and the airlock frame. */
function paintFrontPatch(f, cx, x0, x1, z0, z1, slot, step) {
  for (let z = z0; z <= z1; z++)
    for (let x = x0; x <= x1; x++)
      for (let y = 0; y < f.d; y++) {
        if (!f.get(x, y, z)) continue;
        if (!f.get(x, y - 1, z)) {
          f.set(x, y, z, slot, step);
          break; // only the frontmost skin voxel of this column
        }
      }
}

/**
 * Sculpt one manufactured single-building exterior into structureFaces.
 * @param {number} seed  varies the greeble layout; the massing stays stable.
 */
export function buildBuilding(seed = 0) {
  structureFaces.length = 0;
  // deterministic small PRNG for greeble placement (kept local; no world noise —
  // these are machined, not eroded).
  let s = (seed * 2654435761) >>> 0;
  const rnd = () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296;

  const { w, d, h } = GRID;
  const f = new VoxField(w, d, h);
  const cx = w / 2,
    cy = d / 2;

  // ── PLINTH: a wider foundation course. Dark, so the body reads as sitting on it.
  f.sculpt((x, y, z) => {
    if (z >= PLINTH_H) return null;
    return inPlate(x, y, cx, cy, HX + 2, HY + 2, CHAMFER) ? [SLOT.DARK, 1] : null;
  });

  // ── LOWER TIER: the main hull, chamfered corners, panel tone.
  f.sculpt((x, y, z) => {
    if (z < PLINTH_H || z >= LOW_TOP) return null;
    return inPlate(x, y, cx, cy, HX, HY, CHAMFER) ? [SLOT.MID, 3] : null;
  });

  // ── UPPER TIER: steps in (a setback), chamfered corners, and its top four
  // edges bevel inward — the machined "cap" that stops it reading as a box.
  f.sculpt((x, y, z) => {
    if (z < LOW_TOP || z >= UP_TOP) return null;
    let hxx = HUX,
      hyy = HUY;
    const intoTop = z - (UP_TOP - TOP_BEVEL);
    if (intoTop > 0) {
      hxx -= intoTop; // bevel the crown
      hyy -= intoTop;
    }
    return inPlate(x, y, cx, cy, hxx, hyy, CHAMFER) ? [SLOT.MID, 3] : null;
  });

  // ── ROOF DECK GREEBLES: an equipment housing + a scatter of vent blocks on the
  // upper-tier roof. Small, machined, seed-placed — the free detail that sells it.
  const deckZ = UP_TOP - TOP_BEVEL; // greebles sit on the flat below the bevel
  // main equipment housing, offset to one side
  f.sculpt((x, y, z) => {
    if (z < deckZ || z >= deckZ + 8) return null;
    return x >= cx - HUX + 3 && x <= cx - 2 && Math.abs(y - cy) <= HUY - 4 ? [SLOT.MID, 2] : null;
  });
  // vent blocks
  const vents = 5;
  for (let i = 0; i < vents; i++) {
    const vx = Math.round(cx + (rnd() * 2 - 1) * (HUX - 3));
    const vy = Math.round(cy + (rnd() * 2 - 1) * (HUY - 3));
    const vh = 2 + Math.round(rnd() * 3);
    const vr = 1 + Math.round(rnd());
    f.sculpt((x, y, z) => {
      if (z < deckZ || z >= deckZ + vh) return null;
      return Math.abs(x - vx) <= vr && Math.abs(y - vy) <= vr ? [SLOT.DARK, 2] : null;
    });
  }

  // ── COMMS MAST + BEACON: a thin column off-centre on the deck, rising above the
  // body, capped by an emissive beacon. The one strong vertical of the silhouette.
  const mx = Math.round(cx + HUX * 0.45),
    my = cy;
  f.sculpt((x, y, z) => {
    if (z < deckZ || z >= MAST_TOP) return null;
    return Math.abs(x - mx) <= 1 && Math.abs(y - my) <= 1 ? [SLOT.LIGHT, 4] : null;
  });
  // a cross-arm near the top
  f.sculpt((x, y, z) => {
    if (z < MAST_TOP - 8 || z >= MAST_TOP - 6) return null;
    return Math.abs(y - my) <= 4 && Math.abs(x - mx) <= 1 ? [SLOT.LIGHT, 4] : null;
  });
  // beacon
  f.sculpt((x, y, z) => {
    if (z < MAST_TOP - 2 || z >= MAST_TOP) return null;
    return Math.abs(x - mx) <= 1 && Math.abs(y - my) <= 1 ? [SLOT.EMIT, 5] : null;
  });

  // ── PANEL SEAMS: thin recessed grooves down the hull and a horizontal seam at
  // the setback. Carved, so they are real relief that shades dark, not paint.
  f.carve((x, y, z) => {
    if (z < PLINTH_H || z >= UP_TOP) return false;
    // vertical seams every 8 voxels on the long faces
    if ((Math.abs(y - cy) >= HY - 1 || Math.abs(y - cy) >= HUY - 1) && (x - cx) % 8 === 0)
      return z % 2 === 0; // dashed groove so it doesn't cut a full slot
    return false;
  });
  // horizontal seam ring just under the setback
  paintSkinBand(f, cx, cy, LOW_TOP - 2, LOW_TOP - 1, SLOT.DARK, 0);

  // ── AIRLOCK: a recessed entry on the front (−y), one figure-height tall.
  f.carve((x, y, z) => {
    if (Math.abs(x - cx) > DOOR_HW || z < PLINTH_H || z > DOOR_H) return false;
    return y >= cy - HY - 1 && y <= cy - HY + DOOR_DEPTH;
  });

  // ── ACCENT STRIPE: a painted faction band wrapping the lower tier.
  paintSkinBand(f, cx, cy, 30, 33, SLOT.ACCENT, 3);

  // ── EMISSIVE WINDOW BANDS: glowing horizontal strips on each tier — the
  // signature "lit and lived-in" read from the drive view.
  paintSkinBand(f, cx, cy, 16, 18, SLOT.EMIT, 5); // lower tier
  paintSkinBand(f, cx, cy, 52, 54, SLOT.EMIT, 5); // upper tier
  // a few taller front windows flanking the airlock
  paintFrontPatch(f, cx, cx - 14, cx - 9, 8, 22, SLOT.EMIT, 5);
  paintFrontPatch(f, cx, cx + 9, cx + 14, 8, 22, SLOT.EMIT, 5);
  // lit frame around the airlock opening
  paintFrontPatch(f, cx, cx - DOOR_HW - 1, cx - DOOR_HW - 1, PLINTH_H, DOOR_H, SLOT.EMIT, 5);
  paintFrontPatch(f, cx, cx + DOOR_HW + 1, cx + DOOR_HW + 1, PLINTH_H, DOOR_H, SLOT.EMIT, 5);

  f.pruneFloating();
  f.emit(structureFaces, cx, cy, STRUCT_SCALE);
  return structureFaces;
}

/** World-space bounding box of the current structureFaces — min/max per axis.
 *  Used by the tuner to report size against the figure/rover rulers, and later
 *  by placement. Returns null if nothing has been built. */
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
