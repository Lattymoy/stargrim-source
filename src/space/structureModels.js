// -------------------------------------------------------------
// SURFACE STRUCTURES -- sculpted voxel BUILDINGS. Manufactured, not natural.
//
// TIER 3 of the landmark plan (single building) is the ATOM the other two tiers
// are made of -- a settlement is a cluster of these, a city is many with highways
// cut through. For a cluster to read as a place and not a copy-paste, the atom
// needs VARIETY: this module is a FAMILY of building types (see BUILDING_TYPES),
// each a distinct silhouette at its own proportion, all sharing one hard-surface
// language and one manufactured palette.
//
//   tower   tall stepped block + comms mast          (vertical box)
//   dome    drum base + faceted dome cap             (rounded, low)
//   hangar  wide barrel-vaulted depot                (horizontal)
//   silo    banded storage cylinder + capped top     (tall round)
//   pod     compact twin-pod habitat + antenna       (small)
//
// THESE ARE BUILT, AND THEY LOOK IT. A building does NOT take the planet's rock
// colour -- it carries its own MANUFACTURED palette (see structurePalette.js):
// steel hull, lit trim, a faction accent stripe, and emissive windows. No
// weathering -- clean edges; the RUINED state is a later pass on the same sculpt.
//
// METHOD IS THE PROP PIPELINE. Every type is a voxel VOLUME (VoxField): sculpted
// from shape functions, carved for seams and openings, reduced to only the faces
// you can see. It reuses the prop SLOT ids (DARK/MID/LIGHT/ACCENT/EMIT) so it
// bakes through the same palette-INDEXED sprite bake -- only the resolving
// palette differs (a manufactured scheme, never the biome ramp). Detail is
// therefore FREE: face count is bake time, the runtime draws a billboard. Budget
// goes all the way in.
//
// SCALE. Voxels emit at STRUCT_SCALE world-units each. Buildings run larger than
// scatter props -- a person is 16 world units, and against that the tower stands
// ~6x a person, a hangar admits a rover with clearance. Rulers this is tuned
// against: the real on-foot figure (buildFigure, 16.05 world units) and the rover
// footprint (ROVER.EXT = 13 half-length, ~26 long; TY = 6 half-track). Each type
// reads at its own size -- a tall silo, a low wide hangar -- all clearly "a
// building" beside a person and a rover.
//
// Origin is the GROUND PLANE (z = 0); a building sits on terrain by translation.
// -------------------------------------------------------------

import { VoxField } from './voxField.js';
import { SLOT } from './propModels.js';

/** Emitted faces of the last-built structure. buildBuilding() clears + refills. */
export const structureFaces = [];

/** World units per voxel. Buildings are LARGER than scatter props (a rock and an
 *  outpost are not the same size), so this runs bigger than the prop scale: at 1.0
 *  a person (16 world units) stands about a sixth of the tower's height. */
export const STRUCT_SCALE = 1.0;

/** The building-type family, in the order the tuner cycles them. */
export const BUILDING_TYPES = ['tower', 'dome', 'hangar', 'silo', 'pod'];

/** Voxel grid per type -- each sized to its own silhouette at STRUCT_SCALE. */
const GRID = {
  tower: { w: 64, d: 52, h: 96 },
  dome: { w: 78, d: 78, h: 60 },
  hangar: { w: 98, d: 58, h: 48 },
  silo: { w: 46, d: 46, h: 104 },
  pod: { w: 62, d: 56, h: 62 },
};

// -- shared shape + detail helpers -----------------------------

/** Rectangular footprint with 45 degree chamfered corners (the hard-surface read). */
function inPlate(x, y, cx, cy, hxx, hyy, chamfer) {
  const dx = Math.abs(x - cx),
    dy = Math.abs(y - cy);
  if (dx > hxx || dy > hyy) return false;
  const ox = dx - (hxx - chamfer),
    oy = dy - (hyy - chamfer);
  if (ox > 0 && oy > 0 && ox + oy > chamfer) return false;
  return true;
}

/** Circular footprint -- cylinders, drums, silos. */
function inDisc(x, y, cx, cy, r) {
  const dx = x - cx,
    dy = y - cy;
  return dx * dx + dy * dy <= r * r;
}

/** Repaint only OUTER-SKIN voxels (an exposed vertical face) in a z-band to a
 *  slot -- how accent stripes and emissive window BANDS wrap any hull shape
 *  without touching interior volume. */
function paintSkinBand(f, z0, z1, slot, step) {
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

/** Paint a rectangular patch of the FRONT (-y) skin -- discrete lit windows and
 *  door frames. Only the frontmost skin voxel of each column is touched. */
function paintFrontPatch(f, x0, x1, z0, z1, slot, step) {
  for (let z = z0; z <= z1; z++)
    for (let x = x0; x <= x1; x++)
      for (let y = 0; y < f.d; y++) {
        if (!f.get(x, y, z)) continue;
        if (!f.get(x, y - 1, z)) {
          f.set(x, y, z, slot, step);
          break;
        }
      }
}

/** A thin vertical mast with a cross-arm and an emissive beacon tip. Shared by
 *  the tower and the pod. */
function mast(f, mx, my, z0, z1) {
  f.sculpt((x, y, z) =>
    z >= z0 && z < z1 && Math.abs(x - mx) <= 1 && Math.abs(y - my) <= 1 ? [SLOT.LIGHT, 4] : null,
  );
  f.sculpt((x, y, z) =>
    z >= z1 - 8 && z < z1 - 6 && Math.abs(y - my) <= 4 && Math.abs(x - mx) <= 1
      ? [SLOT.LIGHT, 4]
      : null,
  );
  f.sculpt((x, y, z) =>
    z >= z1 - 2 && z < z1 && Math.abs(x - mx) <= 1 && Math.abs(y - my) <= 1 ? [SLOT.EMIT, 5] : null,
  );
}

// -- TYPE: TOWER -- stepped two-tier block + comms mast --------
function sculptTower(f, rnd) {
  const cx = f.w / 2,
    cy = f.d / 2;
  const PL = 4,
    LOW_TOP = 44,
    UP_TOP = 66,
    HX = 24,
    HY = 18,
    SETBACK = 6,
    CH = 6,
    BEVEL = 4;
  const HUX = HX - SETBACK,
    HUY = HY - SETBACK;

  f.sculpt((x, y, z) =>
    z < PL && inPlate(x, y, cx, cy, HX + 2, HY + 2, CH) ? [SLOT.DARK, 1] : null,
  );
  f.sculpt((x, y, z) =>
    z >= PL && z < LOW_TOP && inPlate(x, y, cx, cy, HX, HY, CH) ? [SLOT.MID, 3] : null,
  );
  f.sculpt((x, y, z) => {
    if (z < LOW_TOP || z >= UP_TOP) return null;
    let hxx = HUX,
      hyy = HUY;
    const t = z - (UP_TOP - BEVEL);
    if (t > 0) {
      hxx -= t;
      hyy -= t;
    }
    return inPlate(x, y, cx, cy, hxx, hyy, CH) ? [SLOT.MID, 3] : null;
  });

  const deckZ = UP_TOP - BEVEL;
  f.sculpt((x, y, z) =>
    z >= deckZ && z < deckZ + 8 && x >= cx - HUX + 3 && x <= cx - 2 && Math.abs(y - cy) <= HUY - 4
      ? [SLOT.MID, 2]
      : null,
  );
  for (let i = 0; i < 5; i++) {
    const vx = Math.round(cx + (rnd() * 2 - 1) * (HUX - 3)),
      vy = Math.round(cy + (rnd() * 2 - 1) * (HUY - 3)),
      vh = 2 + Math.round(rnd() * 3),
      vr = 1 + Math.round(rnd());
    f.sculpt((x, y, z) =>
      z >= deckZ && z < deckZ + vh && Math.abs(x - vx) <= vr && Math.abs(y - vy) <= vr
        ? [SLOT.DARK, 2]
        : null,
    );
  }
  mast(f, Math.round(cx + HUX * 0.45), cy, deckZ, 90);

  f.carve(
    (x, y, z) =>
      z >= PL &&
      z < UP_TOP &&
      (Math.abs(y - cy) >= HY - 1 || Math.abs(y - cy) >= HUY - 1) &&
      (x - cx) % 8 === 0 &&
      z % 2 === 0,
  );
  f.carve(
    (x, y, z) =>
      Math.abs(x - cx) <= 4 && z >= PL && z <= 26 && y >= cy - HY - 1 && y <= cy - HY + 8,
  );

  paintSkinBand(f, LOW_TOP - 2, LOW_TOP - 1, SLOT.DARK, 0);
  paintSkinBand(f, 30, 33, SLOT.ACCENT, 3);
  paintSkinBand(f, 16, 18, SLOT.EMIT, 5);
  paintSkinBand(f, 52, 54, SLOT.EMIT, 5);
  paintFrontPatch(f, cx - 14, cx - 9, 8, 22, SLOT.EMIT, 5);
  paintFrontPatch(f, cx + 9, cx + 14, 8, 22, SLOT.EMIT, 5);
  paintFrontPatch(f, cx - 5, cx - 5, PL, 26, SLOT.EMIT, 5);
  paintFrontPatch(f, cx + 5, cx + 5, PL, 26, SLOT.EMIT, 5);
}

// -- TYPE: DOME -- cylindrical drum + faceted dome cap ---------
function sculptDome(f, rnd) {
  const cx = f.w / 2,
    cy = f.d / 2;
  const PL = 4,
    DRUM_TOP = 24,
    R = 24,
    DOME_R = 26;

  f.sculpt((x, y, z) => (z < PL && inDisc(x, y, cx, cy, R + 2) ? [SLOT.DARK, 1] : null));
  f.sculpt((x, y, z) =>
    z >= PL && z < DRUM_TOP && inDisc(x, y, cx, cy, R) ? [SLOT.MID, 3] : null,
  );
  f.sculpt((x, y, z) => {
    if (z < DRUM_TOP) return null;
    const dz = z - DRUM_TOP;
    if (dz > DOME_R) return null;
    const rr = Math.sqrt(Math.max(0, DOME_R * DOME_R - dz * dz));
    return inDisc(x, y, cx, cy, rr) ? [SLOT.MID, 3] : null;
  });
  paintSkinBand(f, DRUM_TOP - 1, DRUM_TOP, SLOT.LIGHT, 4);

  for (let i = 0; i < 3; i++) {
    const a = rnd() * Math.PI * 2,
      rr = R * 0.55;
    const vx = Math.round(cx + Math.cos(a) * rr),
      vy = Math.round(cy + Math.sin(a) * rr);
    f.sculpt((x, y, z) =>
      z >= DRUM_TOP && z < DRUM_TOP + 4 && Math.abs(x - vx) <= 1 && Math.abs(y - vy) <= 1
        ? [SLOT.DARK, 2]
        : null,
    );
  }
  mast(f, cx, cy, DRUM_TOP + DOME_R - 2, DRUM_TOP + DOME_R + 12);

  f.carve(
    (x, y, z) => Math.abs(x - cx) <= 4 && z >= PL && z <= 22 && y >= cy - R - 1 && y <= cy - R + 8,
  );
  paintSkinBand(f, PL + 1, PL + 3, SLOT.ACCENT, 3);
  paintSkinBand(f, 13, 16, SLOT.EMIT, 5);
  paintFrontPatch(f, cx - 5, cx - 5, PL, 22, SLOT.EMIT, 5);
  paintFrontPatch(f, cx + 5, cx + 5, PL, 22, SLOT.EMIT, 5);
}

// -- TYPE: HANGAR -- wide barrel-vaulted depot -----------------
function sculptHangar(f) {
  const cx = f.w / 2,
    cy = f.d / 2;
  const PL = 4,
    WALL_TOP = 22,
    HX = 44,
    HY = 22,
    CH = 5,
    ARCH_R = 22;

  f.sculpt((x, y, z) =>
    z < PL && inPlate(x, y, cx, cy, HX + 2, HY + 2, CH) ? [SLOT.DARK, 1] : null,
  );
  f.sculpt((x, y, z) =>
    z >= PL && z < WALL_TOP && inPlate(x, y, cx, cy, HX, HY, CH) ? [SLOT.MID, 3] : null,
  );
  f.sculpt((x, y, z) => {
    if (z < WALL_TOP || Math.abs(x - cx) > HX) return null;
    const dy = y - cy,
      dz = z - WALL_TOP;
    const d2 = dy * dy + dz * dz;
    return d2 <= ARCH_R * ARCH_R && d2 >= (ARCH_R - 3) * (ARCH_R - 3) ? [SLOT.MID, 3] : null;
  });
  f.sculpt((x, y, z) => {
    if (z < WALL_TOP || Math.abs(x - cx) < HX - 3 || Math.abs(x - cx) > HX) return null;
    const dy = y - cy,
      dz = z - WALL_TOP;
    return dy * dy + dz * dz <= ARCH_R * ARCH_R ? [SLOT.MID, 2] : null;
  });
  paintSkinBand(f, WALL_TOP, WALL_TOP + ARCH_R, SLOT.MID, 4);
  for (let rx = cx - HX + 6; rx <= cx + HX - 6; rx += 10) {
    const rxi = Math.round(rx);
    f.sculpt((x, y, z) => {
      if (x !== rxi || z < WALL_TOP) return null;
      const dy = y - cy,
        dz = z - WALL_TOP;
      const d2 = dy * dy + dz * dz;
      return d2 <= ARCH_R * ARCH_R && d2 >= (ARCH_R - 3) * (ARCH_R - 3) ? [SLOT.DARK, 1] : null;
    });
  }

  f.carve(
    (x, y, z) =>
      Math.abs(x - cx) <= 12 &&
      z >= PL &&
      z <= WALL_TOP - 2 &&
      y >= cy - HY - 1 &&
      y <= cy - HY + 6,
  );
  paintSkinBand(f, PL + 1, PL + 3, SLOT.ACCENT, 3);
  paintSkinBand(f, WALL_TOP - 5, WALL_TOP - 3, SLOT.EMIT, 5);
  paintFrontPatch(f, cx - 13, cx - 13, PL, WALL_TOP - 2, SLOT.EMIT, 5);
  paintFrontPatch(f, cx + 13, cx + 13, PL, WALL_TOP - 2, SLOT.EMIT, 5);
  paintFrontPatch(f, cx - 12, cx + 12, WALL_TOP - 2, WALL_TOP - 2, SLOT.EMIT, 5);
}

// -- TYPE: SILO -- banded storage cylinder with a capped top ---
function sculptSilo(f, rnd) {
  const cx = f.w / 2,
    cy = f.d / 2;
  const PL = 4,
    BODY_TOP = 78,
    R = 16,
    CAP_R = 16;

  f.sculpt((x, y, z) => (z < PL && inDisc(x, y, cx, cy, R + 2) ? [SLOT.DARK, 1] : null));
  f.sculpt((x, y, z) =>
    z >= PL && z < BODY_TOP && inDisc(x, y, cx, cy, R) ? [SLOT.MID, 3] : null,
  );
  f.sculpt((x, y, z) => {
    if (z < BODY_TOP) return null;
    const dz = z - BODY_TOP;
    if (dz > CAP_R) return null;
    const rr = Math.sqrt(Math.max(0, CAP_R * CAP_R - dz * dz));
    return inDisc(x, y, cx, cy, rr) ? [SLOT.LIGHT, 3] : null;
  });
  for (let z = PL + 12; z < BODY_TOP; z += 13) paintSkinBand(f, z, z, SLOT.DARK, 0);
  f.sculpt((x, y, z) =>
    z >= PL && z < BODY_TOP - 4 && x >= cx + R - 1 && x <= cx + R && Math.abs(y - cy) <= 1
      ? [SLOT.DARK, 2]
      : null,
  );
  mast(f, cx, cy, BODY_TOP + CAP_R - 2, BODY_TOP + CAP_R + 12);

  paintSkinBand(f, BODY_TOP - 8, BODY_TOP - 6, SLOT.ACCENT, 4);
  paintSkinBand(f, PL + 1, PL + 3, SLOT.ACCENT, 3);
  for (let i = 0; i < 4; i++) {
    const z0 = PL + 8 + Math.round(rnd() * (BODY_TOP - PL - 20));
    paintFrontPatch(f, cx - 2, cx + 2, z0, z0 + 2, SLOT.EMIT, 5);
  }
}

// -- TYPE: POD -- compact twin-pod habitat + antenna -----------
function sculptPod(f, rnd) {
  const cx = f.w / 2,
    cy = f.d / 2;
  const PL = 3,
    CH = 5;
  const AX = cx - 8,
    A_HX = 16,
    A_HY = 15,
    A_TOP = 32;
  const BX = cx + 15,
    B_HX = 10,
    B_HY = 11,
    B_TOP = 24;

  f.sculpt((x, y, z) =>
    z < PL &&
    (inPlate(x, y, AX, cy, A_HX + 1, A_HY + 1, CH) || inPlate(x, y, BX, cy, B_HX + 1, B_HY + 1, CH))
      ? [SLOT.DARK, 1]
      : null,
  );
  f.sculpt((x, y, z) =>
    z >= PL && z < A_TOP && inPlate(x, y, AX, cy, A_HX, A_HY, CH) ? [SLOT.MID, 3] : null,
  );
  f.sculpt((x, y, z) =>
    z >= PL && z < B_TOP && inPlate(x, y, BX, cy, B_HX, B_HY, CH) ? [SLOT.MID, 3] : null,
  );
  f.sculpt((x, y, z) =>
    z >= 8 && z < 18 && x >= AX + A_HX - 2 && x <= BX - B_HX + 2 && Math.abs(y - cy) <= 4
      ? [SLOT.LIGHT, 3]
      : null,
  );
  f.sculpt((x, y, z) =>
    z >= A_TOP && z < A_TOP + 4 && Math.abs(x - AX) <= 5 && Math.abs(y - cy) <= 4
      ? [SLOT.DARK, 2]
      : null,
  );
  mast(f, AX, cy, A_TOP, A_TOP + 14);

  paintSkinBand(f, 22, 24, SLOT.ACCENT, 3);
  paintFrontPatch(f, AX - 9, AX - 5, 12, 20, SLOT.EMIT, 5);
  paintFrontPatch(f, AX + 5, AX + 9, 12, 20, SLOT.EMIT, 5);
  paintFrontPatch(f, BX - 5, BX - 1, 10, 16, SLOT.EMIT, 5);
  const vx = Math.round(AX + (rnd() * 2 - 1) * (A_HX - 4));
  f.sculpt((x, y, z) =>
    z >= A_TOP &&
    z < A_TOP + 2 + Math.round(rnd() * 2) &&
    Math.abs(x - vx) <= 1 &&
    Math.abs(y - cy) <= 1
      ? [SLOT.DARK, 2]
      : null,
  );
}

const SCULPT = {
  tower: sculptTower,
  dome: sculptDome,
  hangar: sculptHangar,
  silo: sculptSilo,
  pod: sculptPod,
};

/**
 * Sculpt one building of the given TYPE into structureFaces.
 * @param {string|number} type  a BUILDING_TYPES id or its index.
 * @param {number} seed          varies greebles/ports; the massing stays stable.
 */
export function buildBuilding(type = 'tower', seed = 0) {
  const key = typeof type === 'number' ? BUILDING_TYPES[type] || 'tower' : type;
  structureFaces.length = 0;
  let s = ((seed + 1) * 2654435761) >>> 0;
  const rnd = () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296;

  const g = GRID[key] || GRID.tower;
  const f = new VoxField(g.w, g.d, g.h);
  (SCULPT[key] || sculptTower)(f, rnd);

  f.pruneFloating();
  f.emit(structureFaces, f.w / 2, f.d / 2, STRUCT_SCALE);
  return structureFaces;
}

/** World-space bounding box of the current structureFaces -- min/max per axis. */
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
