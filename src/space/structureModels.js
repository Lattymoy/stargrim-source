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
// steel hull, lit trim, and a faction accent stripe. Buildings are SEALED: no
// visible entrances and no windows anywhere (Mac) -- nothing emissive is painted,
// so a building reads as a large solid monolith with hard-surface relief and its
// faction band, nothing more. No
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

import { VoxField, SLOT } from './voxField.js';

/** Emitted faces of the last-built structure. buildBuilding() clears + refills. */
export const structureFaces = [];

/** World units per voxel. Buildings run much larger than scatter props. At 3.0 a
 *  person (16 world units) is about a third of a small house and a small fraction
 *  of a tower -- the small habs read as buildings, the megastructures dominate. */
export const STRUCT_SCALE = 3.0;

/** Nominal world-unit footprint of a type (its GRID envelope at STRUCT_SCALE) --
 *  the question placement asks BEFORE building: does this fit the lot? */
export function buildingFootprint(type) {
  const g = GRID[type] || GRID.tower;
  return { w: g.w * STRUCT_SCALE, d: g.d * STRUCT_SCALE, h: g.h * STRUCT_SCALE };
}

/** The building-type family, in the order the tuner cycles them. */
export const BUILDING_TYPES = [
  'tower',
  'dome',
  'hangar',
  'silo',
  'pod',
  'spire',
  'bunker',
  'reactor',
  'ring',
  'ziggurat',
  'cooling',
  'sawtooth',
  'pad',
  'gate',
  'stack',
  'crystal',
  'house',
  'cabin',
  'rowhouse',
  'storefront',
  'kiosk',
  'workshop',
];

/** Voxel grid per type -- each sized to its own silhouette at STRUCT_SCALE. */
const GRID = {
  tower: { w: 64, d: 52, h: 96 },
  dome: { w: 78, d: 78, h: 60 },
  hangar: { w: 98, d: 58, h: 48 },
  silo: { w: 46, d: 46, h: 104 },
  pod: { w: 62, d: 56, h: 62 },
  spire: { w: 44, d: 44, h: 112 },
  bunker: { w: 92, d: 72, h: 38 },
  reactor: { w: 62, d: 62, h: 82 },
  ring: { w: 90, d: 90, h: 60 },
  ziggurat: { w: 96, d: 96, h: 66 },
  cooling: { w: 58, d: 58, h: 98 },
  sawtooth: { w: 104, d: 58, h: 40 },
  pad: { w: 84, d: 84, h: 30 },
  gate: { w: 96, d: 36, h: 70 },
  stack: { w: 56, d: 52, h: 76 },
  crystal: { w: 60, d: 60, h: 96 },
  house: { w: 36, d: 26, h: 20 },
  cabin: { w: 20, d: 20, h: 16 },
  rowhouse: { w: 64, d: 24, h: 20 },
  storefront: { w: 40, d: 30, h: 20 },
  kiosk: { w: 18, d: 18, h: 18 },
  workshop: { w: 34, d: 28, h: 20 },
};

// -- shared shape + detail helpers -----------------------------

/** Bounded seed jitter for a sculpt dimension: +/- frac around the LOCKED base,
 *  so the tuner-approved proportions stay the centre of the distribution and a
 *  street of one type never reads as clones. Callers pick frac against their
 *  GRID margin (an extent jittered past the field edge goes flat-sided). */
function vary(rnd, base, frac = 0.1) {
  return Math.max(1, Math.round(base * (1 + (rnd() * 2 - 1) * frac)));
}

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

/** Solid sphere test -- the reactor containment. */
function inSphere(x, y, z, cx, cy, cz, r) {
  const dx = x - cx,
    dy = y - cy,
    dz = z - cz;
  return dx * dx + dy * dy + dz * dz <= r * r;
}

/** Repaint only OUTER-SKIN voxels (an exposed vertical face) in a z-band to a
 *  slot -- how the faction accent stripe and dark seam bands wrap any hull shape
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

/** A thin vertical antenna mast with a non-glowing tip. Shared by the tower and
 *  the pod. (No cross-arm: a horizontal bar reads as a crucifix, so the mast is a
 *  plain column.) Buildings present no visible windows or entrances, so nothing
 *  emissive is painted anywhere -- the tip is hull trim, not a beacon light. */
function mast(f, mx, my, z0, z1) {
  f.sculpt((x, y, z) =>
    z >= z0 && z < z1 && Math.abs(x - mx) <= 1 && Math.abs(y - my) <= 1 ? [SLOT.LIGHT, 4] : null,
  );
  f.sculpt((x, y, z) =>
    z >= z1 - 2 && z < z1 && Math.abs(x - mx) <= 1 && Math.abs(y - my) <= 1
      ? [SLOT.LIGHT, 4]
      : null,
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

  paintSkinBand(f, LOW_TOP - 2, LOW_TOP - 1, SLOT.DARK, 0);
  paintSkinBand(f, 30, 33, SLOT.ACCENT, 3);
}

// -- TYPE: DOME -- cylindrical drum + faceted dome cap ---------
function sculptDome(f, rnd) {
  const cx = f.w / 2,
    cy = f.d / 2;
  const PL = 4,
    DRUM_TOP = vary(rnd, 24, 0.14),
    R = vary(rnd, 24, 0.07),
    DOME_R = Math.min(R + 4, vary(rnd, 26, 0.1));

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

  paintSkinBand(f, PL + 1, PL + 3, SLOT.ACCENT, 3);
}

// -- TYPE: HANGAR -- wide barrel-vaulted depot -----------------
function sculptHangar(f, rnd) {
  const cx = f.w / 2,
    cy = f.d / 2;
  const PL = 4,
    WALL_TOP = vary(rnd, 22, 0.14),
    HX = vary(rnd, 44, 0.06),
    HY = vary(rnd, 22, 0.08),
    CH = 5,
    ARCH_R = Math.min(HY, vary(rnd, 22, 0.1));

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

  paintSkinBand(f, PL + 1, PL + 3, SLOT.ACCENT, 3);
}

// -- TYPE: SILO -- banded storage cylinder with a capped top ---
function sculptSilo(f, rnd) {
  const cx = f.w / 2,
    cy = f.d / 2;
  const PL = 4,
    BODY_TOP = vary(rnd, 78, 0.14),
    R = vary(rnd, 16, 0.1),
    CAP_R = Math.min(R + 2, vary(rnd, 16, 0.12));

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
  const BAND = 11 + Math.floor(rnd() * 5);
  for (let z = PL + 12; z < BODY_TOP; z += BAND) paintSkinBand(f, z, z, SLOT.DARK, 0);
  f.sculpt((x, y, z) =>
    z >= PL && z < BODY_TOP - 4 && x >= cx + R - 1 && x <= cx + R && Math.abs(y - cy) <= 1
      ? [SLOT.DARK, 2]
      : null,
  );
  mast(f, cx, cy, BODY_TOP + CAP_R - 2, BODY_TOP + CAP_R + 12);

  paintSkinBand(f, BODY_TOP - 8, BODY_TOP - 6, SLOT.ACCENT, 4);
  paintSkinBand(f, PL + 1, PL + 3, SLOT.ACCENT, 3);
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

// -- TYPE: SPIRE -- tall faceted tapering monument ------------
function sculptSpire(f, rnd) {
  const cx = f.w / 2,
    cy = f.d / 2;
  const PL = 4,
    TOP = vary(rnd, 104, 0.06),
    BASE_HX = vary(rnd, 15, 0.12),
    TIP_HX = 2,
    CH = 4;

  f.sculpt((x, y, z) =>
    z < PL && inPlate(x, y, cx, cy, BASE_HX + 2, BASE_HX + 2, CH) ? [SLOT.DARK, 1] : null,
  );
  // faceted taper: half-extent steps down over the height in a few setback bands
  f.sculpt((x, y, z) => {
    if (z < PL || z > TOP) return null;
    const t = (z - PL) / (TOP - PL);
    const band = Math.floor(t * 5) / 5;
    const he = Math.max(TIP_HX, Math.round(BASE_HX - (BASE_HX - TIP_HX) * band));
    return inPlate(x, y, cx, cy, he, he, Math.min(CH, Math.max(1, he - 1))) ? [SLOT.MID, 3] : null;
  });
  // a plain hull tip caps the shaft (no lights)
  f.sculpt((x, y, z) =>
    z >= TOP - 3 && z <= TOP && Math.abs(x - cx) <= 1 && Math.abs(y - cy) <= 1
      ? [SLOT.LIGHT, 4]
      : null,
  );
  paintSkinBand(f, PL + 4, PL + 6, SLOT.ACCENT, 3);
}

// -- TYPE: BUNKER -- low wide hardened fort with battered walls
function sculptBunker(f, rnd) {
  const cx = f.w / 2,
    cy = f.d / 2;
  const PL = 3,
    TOP = vary(rnd, 32, 0.14),
    BASE_HX = vary(rnd, 42, 0.06),
    BASE_HY = vary(rnd, 32, 0.08),
    CH = 10,
    BATTER = vary(rnd, 6, 0.3);

  // battered walls: the footprint slopes inward as it rises
  f.sculpt((x, y, z) => {
    if (z < 0 || z >= TOP) return null;
    const t = z / TOP;
    const hx = Math.round(BASE_HX - BATTER * t),
      hy = Math.round(BASE_HY - BATTER * t);
    return inPlate(x, y, cx, cy, hx, hy, CH) ? (z < PL ? [SLOT.DARK, 1] : [SLOT.MID, 3]) : null;
  });
  // roof cupola (a hardened sensor block)
  f.sculpt((x, y, z) =>
    z >= TOP && z < TOP + 6 && inPlate(x, y, cx, cy, 10, 8, 3) ? [SLOT.MID, 2] : null,
  );
  paintSkinBand(f, TOP - 5, TOP - 3, SLOT.ACCENT, 3);
}

// -- TYPE: REACTOR -- containment sphere on a cylindrical base -
function sculptReactor(f, rnd) {
  const cx = f.w / 2,
    cy = f.d / 2;
  const PL = 4,
    BASE_TOP = vary(rnd, 28, 0.14),
    R_BASE = vary(rnd, 22, 0.08),
    R_SPH = Math.min(R_BASE + 4, vary(rnd, 22, 0.1));
  const sphZ = BASE_TOP + R_SPH - 4;

  f.sculpt((x, y, z) => (z < PL && inDisc(x, y, cx, cy, R_BASE + 2) ? [SLOT.DARK, 1] : null));
  f.sculpt((x, y, z) =>
    z >= PL && z < BASE_TOP && inDisc(x, y, cx, cy, R_BASE) ? [SLOT.MID, 3] : null,
  );
  f.sculpt((x, y, z) =>
    z >= BASE_TOP - 6 && inSphere(x, y, z, cx, cy, sphZ, R_SPH) ? [SLOT.MID, 3] : null,
  );
  // pipe columns around the base
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + 0.4;
    const px = Math.round(cx + Math.cos(a) * (R_BASE - 1)),
      py = Math.round(cy + Math.sin(a) * (R_BASE - 1));
    f.sculpt((x, y, z) =>
      z >= PL && z < BASE_TOP + 8 && Math.abs(x - px) <= 1 && Math.abs(y - py) <= 1
        ? [SLOT.LIGHT, 3]
        : null,
    );
  }
  paintSkinBand(f, PL + 1, PL + 3, SLOT.ACCENT, 3);
}

// -- TYPE: RING -- habitat torus raised on a central hub ------
function sculptRing(f, rnd) {
  const cx = f.w / 2,
    cy = f.d / 2;
  const PL = 3,
    HUB_TOP = vary(rnd, 44, 0.1),
    HUB_R = vary(rnd, 8, 0.15),
    R_MAJ = vary(rnd, 34, 0.07),
    R_TUBE = vary(rnd, 7, 0.15),
    ringZ = Math.min(HUB_TOP - R_TUBE - 1, vary(rnd, 34, 0.1));

  f.sculpt((x, y, z) => (z < PL && inDisc(x, y, cx, cy, HUB_R + 2) ? [SLOT.DARK, 1] : null));
  f.sculpt((x, y, z) =>
    z >= PL && z < HUB_TOP && inDisc(x, y, cx, cy, HUB_R) ? [SLOT.MID, 3] : null,
  );
  // the torus: a tube of radius R_TUBE swept around the major radius at ringZ
  f.sculpt((x, y, z) => {
    const rad = Math.hypot(x - cx, y - cy);
    const dt = Math.hypot(rad - R_MAJ, z - ringZ);
    return dt <= R_TUBE ? [SLOT.MID, 3] : null;
  });
  // four spokes tying the ring back to the hub at ring height
  f.sculpt((x, y, z) => {
    if (Math.abs(z - ringZ) > 2) return null;
    const onX = Math.abs(y - cy) <= 2 && Math.abs(x - cx) <= R_MAJ;
    const onY = Math.abs(x - cx) <= 2 && Math.abs(y - cy) <= R_MAJ;
    return onX || onY ? [SLOT.LIGHT, 3] : null;
  });
  // hub accent band + a plain hull nub on the hub top
  paintSkinBand(f, 20, 22, SLOT.ACCENT, 3);
  f.sculpt((x, y, z) =>
    z >= HUB_TOP && z < HUB_TOP + 3 && Math.abs(x - cx) <= 1 && Math.abs(y - cy) <= 1
      ? [SLOT.LIGHT, 4]
      : null,
  );
}

// -- TYPE: ZIGGURAT -- broad stepped pyramid / arcology -------
function sculptZiggurat(f, rnd) {
  const cx = f.w / 2,
    cy = f.d / 2;
  const PL = 3,
    TIERS = 4 + Math.floor(rnd() * 2),
    TH = vary(rnd, Math.round(55 / TIERS), 0.06),
    BASE_HX = vary(rnd, 42, 0.06),
    CH = 6;

  f.sculpt((x, y, z) =>
    z < PL && inPlate(x, y, cx, cy, BASE_HX + 2, BASE_HX + 2, CH) ? [SLOT.DARK, 1] : null,
  );
  f.sculpt((x, y, z) => {
    if (z < PL) return null;
    const tier = Math.floor((z - PL) / TH);
    if (tier >= TIERS) return null;
    const he = BASE_HX - tier * 7;
    return inPlate(x, y, cx, cy, he, he, CH) ? [SLOT.MID, 3] : null;
  });
  const apexZ = PL + TIERS * TH;
  f.sculpt((x, y, z) =>
    z >= apexZ && z < apexZ + 3 && inPlate(x, y, cx, cy, 4, 4, 1) ? [SLOT.LIGHT, 4] : null,
  );
  paintSkinBand(f, PL + 1, PL + 2, SLOT.ACCENT, 3);
}

// -- TYPE: COOLING -- pinch-waisted cooling tower -------------
function sculptCooling(f, rnd) {
  const cx = f.w / 2,
    cy = f.d / 2;
  const PL = 3,
    TOP = vary(rnd, 94, 0.04),
    R_BASE = vary(rnd, 26, 0.07),
    R_WAIST = vary(rnd, 15, 0.12),
    R_TOP = Math.min(R_BASE - 2, vary(rnd, 20, 0.1)),
    Z_WAIST = vary(rnd, 64, 0.08);

  f.sculpt((x, y, z) => (z < PL && inDisc(x, y, cx, cy, R_BASE + 2) ? [SLOT.DARK, 1] : null));
  f.sculpt((x, y, z) => {
    if (z < PL || z > TOP) return null;
    let r;
    if (z <= Z_WAIST) r = R_BASE + ((R_WAIST - R_BASE) * (z - PL)) / (Z_WAIST - PL);
    else r = R_WAIST + ((R_TOP - R_WAIST) * (z - Z_WAIST)) / (TOP - Z_WAIST);
    return inDisc(x, y, cx, cy, r) ? [SLOT.MID, 3] : null;
  });
  // open the top mouth so it reads as a hollow stack
  f.carve((x, y, z) => z > TOP - 5 && inDisc(x, y, cx, cy, R_TOP - 4));
  paintSkinBand(f, PL, PL + 1, SLOT.DARK, 0);
  paintSkinBand(f, 16, 18, SLOT.ACCENT, 3);
}

// -- TYPE: SAWTOOTH -- long factory with a north-light roof ---
function sculptSawtooth(f, rnd) {
  const cx = f.w / 2,
    cy = f.d / 2;
  const PL = 3,
    WALL = vary(rnd, 20, 0.12),
    HX = vary(rnd, 48, 0.06),
    HY = vary(rnd, 26, 0.08),
    CH = 4,
    P = vary(rnd, 14, 0.15),
    TOOTH = vary(rnd, 12, 0.18);

  f.sculpt((x, y, z) =>
    z < PL && inPlate(x, y, cx, cy, HX + 2, HY + 2, CH) ? [SLOT.DARK, 1] : null,
  );
  f.sculpt((x, y, z) =>
    z >= PL && z < WALL && inPlate(x, y, cx, cy, HX, HY, CH) ? [SLOT.MID, 3] : null,
  );
  // sawtooth roof: a ramp that resets every P columns along x
  f.sculpt((x, y, z) => {
    if (z < WALL || Math.abs(x - cx) > HX || Math.abs(y - cy) > HY) return null;
    const ph = (((x - cx) % P) + P) % P;
    const roofH = WALL + Math.round((TOOTH * ph) / P);
    return z <= roofH ? [SLOT.MID, 3] : null;
  });
  paintSkinBand(f, PL + 1, PL + 3, SLOT.ACCENT, 3);
}

// -- TYPE: PAD -- circular landing pad on legs ----------------
function sculptPad(f, rnd) {
  const cx = f.w / 2,
    cy = f.d / 2;
  const DECK_Z0 = vary(rnd, 8, 0.2),
    DECK_Z1 = DECK_Z0 + vary(rnd, 7, 0.2),
    R = vary(rnd, 38, 0.07),
    HUB_R = vary(rnd, 10, 0.2);

  // four legs from ground up to the deck
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
    const lx = Math.round(cx + Math.cos(a) * (R - 5)),
      ly = Math.round(cy + Math.sin(a) * (R - 5));
    f.sculpt((x, y, z) =>
      z < DECK_Z1 && Math.abs(x - lx) <= 2 && Math.abs(y - ly) <= 2 ? [SLOT.DARK, 2] : null,
    );
  }
  // the deck disc
  f.sculpt((x, y, z) =>
    z >= DECK_Z0 && z < DECK_Z1 && inDisc(x, y, cx, cy, R) ? [SLOT.MID, 3] : null,
  );
  // central control hub on the deck
  f.sculpt((x, y, z) =>
    z >= DECK_Z1 && z < DECK_Z1 + 9 && inDisc(x, y, cx, cy, HUB_R) ? [SLOT.MID, 2] : null,
  );
  // hub accent band + a plain hull nub (no rim lights)
  paintSkinBand(f, DECK_Z1 + 2, DECK_Z1 + 4, SLOT.ACCENT, 3);
  f.sculpt((x, y, z) =>
    z >= DECK_Z1 + 9 && z < DECK_Z1 + 12 && Math.abs(x - cx) <= 1 && Math.abs(y - cy) <= 1
      ? [SLOT.LIGHT, 4]
      : null,
  );
}

// -- TYPE: GATE -- freestanding archway you drive under -------
function sculptGate(f, rnd) {
  const cx = f.w / 2,
    cy = f.d / 2;
  const PL = 3,
    PYL_HX = vary(rnd, 8, 0.15),
    PYL_HY = vary(rnd, 14, 0.12),
    PYL_TOP = vary(rnd, 52, 0.1),
    GAP = vary(rnd, 26, 0.1),
    LINTEL_Z0 = PYL_TOP,
    LINTEL_Z1 = PYL_TOP + vary(rnd, 14, 0.2),
    CH = 4;
  const px1 = cx - (GAP + PYL_HX),
    px2 = cx + (GAP + PYL_HX);

  const pylon = (px) => {
    f.sculpt((x, y, z) =>
      z < PL && inPlate(x, y, px, cy, PYL_HX + 1, PYL_HY + 1, CH) ? [SLOT.DARK, 1] : null,
    );
    f.sculpt((x, y, z) =>
      z >= PL && z < PYL_TOP && inPlate(x, y, px, cy, PYL_HX, PYL_HY, CH) ? [SLOT.MID, 3] : null,
    );
    paintSkinBand(f, 20, 22, SLOT.ACCENT, 3);
  };
  pylon(px1);
  pylon(px2);
  // lintel spanning the pylons
  f.sculpt((x, y, z) =>
    z >= LINTEL_Z0 &&
    z < LINTEL_Z1 &&
    Math.abs(x - cx) <= GAP + PYL_HX &&
    Math.abs(y - cy) <= PYL_HY
      ? [SLOT.MID, 3]
      : null,
  );
}

// -- TYPE: STACK -- offset stacked container modules ----------
function sculptStack(f, rnd) {
  const cx = f.w / 2,
    cy = f.d / 2;
  const PL = 2,
    CH = 3;
  const j = (v, fr = 0.15) => vary(rnd, v, fr);
  const z1a = j(22),
    z1b = z1a + j(18),
    z1c = z1b + j(16),
    z1d = z1c + j(14);
  const boxes = [
    { ox: 0, oy: 0, hx: j(18, 0.1), hy: j(15, 0.1), z0: PL, z1: z1a, acc: false },
    {
      ox: j(6, 0.4) - 0,
      oy: -j(3, 0.5),
      hx: j(15, 0.1),
      hy: j(13, 0.1),
      z0: z1a,
      z1: z1b,
      acc: true,
    },
    { ox: -j(4, 0.5), oy: j(4, 0.5), hx: j(13, 0.1), hy: j(11, 0.1), z0: z1b, z1: z1c, acc: false },
    { ox: j(3, 0.5), oy: 0, hx: j(10, 0.1), hy: j(9, 0.1), z0: z1c, z1: z1d, acc: false },
  ];
  f.sculpt((x, y, z) => (z < PL && inPlate(x, y, cx, cy, 20, 17, CH) ? [SLOT.DARK, 1] : null));
  for (const b of boxes) {
    f.sculpt((x, y, z) =>
      z >= b.z0 && z < b.z1 && inPlate(x, y, cx + b.ox, cy + b.oy, b.hx, b.hy, CH)
        ? [SLOT.MID, 3]
        : null,
    );
    // an accent band on one module
    if (b.acc) paintSkinBand(f, b.z1 - 3, b.z1 - 2, SLOT.ACCENT, 3);
  }
}

// -- TYPE: CRYSTAL -- angular faceted shard cluster -----------
function sculptCrystal(f, rnd) {
  const cx = f.w / 2,
    cy = f.d / 2;
  const PL = 2;
  const j = (v, fr = 0.14) => vary(rnd, v, fr);
  const shards = [
    { ox: 0, oy: 0, base: j(12, 0.1), z0: PL, z1: j(90, 0.06) },
    { ox: j(11, 0.25), oy: j(4, 0.4), base: j(7), z0: PL, z1: j(58) },
    { ox: -j(9, 0.25), oy: -j(5, 0.4), base: j(6), z0: PL, z1: j(70) },
    { ox: j(5, 0.4), oy: -j(10, 0.25), base: j(5), z0: PL, z1: j(44) },
    { ox: -j(6, 0.4), oy: j(9, 0.25), base: j(5), z0: PL, z1: j(50) },
  ];
  f.sculpt((x, y, z) => (z < PL && inPlate(x, y, cx, cy, 16, 16, 8) ? [SLOT.DARK, 1] : null));
  for (const s of shards) {
    const sx = cx + s.ox,
      sy = cy + s.oy;
    // a diamond column tapering to a point (chamfer == extent -> a 45deg facet)
    f.sculpt((x, y, z) => {
      if (z < s.z0 || z > s.z1) return null;
      const t = (z - s.z0) / (s.z1 - s.z0);
      const he = Math.max(1, Math.round(s.base * (1 - t)));
      return inPlate(x, y, sx, sy, he, he, he) ? [SLOT.MID, 3] : null;
    });
    // a plain hull tip caps each shard
    f.sculpt((x, y, z) =>
      z >= s.z1 - 3 && z <= s.z1 && Math.abs(x - sx) <= 1 && Math.abs(y - sy) <= 1
        ? [SLOT.LIGHT, 4]
        : null,
    );
  }
  paintSkinBand(f, PL, PL + 1, SLOT.ACCENT, 3);
}

// -- SMALLER SETTLEMENT UNITS (housing / commercial) ----------
// The small end of the family -- human-scale habs and shops, not megastructures.
// Same sealed rule: no visible windows or entrances; the faction accent stripe
// carries identity. Kept small by their voxel grids at STRUCT_SCALE. Vents/finials
// are hull trim (SLOT.LIGHT), never emissive.

// -- TYPE: HOUSE -- a small dwelling with an annex ------------
function sculptHouse(f, rnd) {
  const cx = f.w / 2,
    cy = f.d / 2;
  const PL = 2,
    MAIN_TOP = vary(rnd, 13, 0.16),
    HX = vary(rnd, 9, 0.12),
    HY = vary(rnd, 8, 0.12),
    CH = 3;
  const AX = cx + HX,
    A_TOP = Math.min(MAIN_TOP - 2, vary(rnd, 9, 0.2)),
    A_HX = vary(rnd, 5, 0.2),
    A_HY = vary(rnd, 5, 0.2);

  f.sculpt((x, y, z) =>
    z < PL &&
    (inPlate(x, y, cx, cy, HX + 1, HY + 1, CH) || inPlate(x, y, AX, cy, A_HX + 1, A_HY + 1, CH))
      ? [SLOT.DARK, 1]
      : null,
  );
  f.sculpt((x, y, z) =>
    z >= PL && z < MAIN_TOP && inPlate(x, y, cx, cy, HX, HY, CH) ? [SLOT.MID, 3] : null,
  );
  f.sculpt((x, y, z) =>
    z >= PL && z < A_TOP && inPlate(x, y, AX, cy, A_HX, A_HY, CH) ? [SLOT.MID, 3] : null,
  );
  // low inset parapet cap + a roof vent
  f.sculpt((x, y, z) =>
    z >= MAIN_TOP && z < MAIN_TOP + 2 && inPlate(x, y, cx, cy, HX - 1, HY - 1, CH)
      ? [SLOT.MID, 2]
      : null,
  );
  f.sculpt((x, y, z) =>
    z >= MAIN_TOP && z < MAIN_TOP + 3 && Math.abs(x - (cx - 4)) <= 1 && Math.abs(y - cy) <= 1
      ? [SLOT.LIGHT, 3]
      : null,
  );
  paintSkinBand(f, 7, 8, SLOT.ACCENT, 3);
}

// -- TYPE: CABIN -- a tiny single-room hab with a shed roof ---
function sculptCabin(f, rnd) {
  const cx = f.w / 2,
    cy = f.d / 2;
  const PL = 2,
    WALL = vary(rnd, 10, 0.15),
    HX = 5 + Math.floor(rnd() * 2),
    HY = 5 + Math.floor(rnd() * 2),
    CH = 2,
    ROOF = vary(rnd, 5, 0.25);

  f.sculpt((x, y, z) =>
    z < PL && inPlate(x, y, cx, cy, HX + 1, HY + 1, CH) ? [SLOT.DARK, 1] : null,
  );
  f.sculpt((x, y, z) => {
    if (z < PL || !inPlate(x, y, cx, cy, HX, HY, CH)) return null;
    // monopitch: roof high at -y, low at +y
    const rt = WALL + Math.round((ROOF * (cy + HY - y)) / (2 * HY));
    return z <= rt ? [SLOT.MID, 3] : null;
  });
  f.sculpt((x, y, z) =>
    z >= WALL + ROOF &&
    z < WALL + ROOF + 2 &&
    Math.abs(x - cx) <= 1 &&
    Math.abs(y - (cy - HY + 2)) <= 1
      ? [SLOT.LIGHT, 3]
      : null,
  );
  paintSkinBand(f, 5, 6, SLOT.ACCENT, 3);
}

// -- TYPE: ROWHOUSE -- a terrace of joined units -------------
function sculptRowhouse(f, rnd) {
  const cx = f.w / 2,
    cy = f.d / 2;
  const PL = 2,
    HY = 8,
    CH = 2;
  const uh = () => 10 + Math.floor(rnd() * 6);
  const units = [
    { ux: 9, h: uh() },
    { ux: 24, h: uh() },
    { ux: 39, h: uh() },
    { ux: 54, h: uh() },
  ];
  f.sculpt((x, y, z) => (z < PL && inPlate(x, y, cx, cy, 30, HY + 1, CH) ? [SLOT.DARK, 1] : null));
  for (const u of units) {
    f.sculpt((x, y, z) =>
      z >= PL && z < u.h && inPlate(x, y, u.ux, cy, 7, HY, CH) ? [SLOT.MID, 3] : null,
    );
    // a slim parapet lip per unit
    f.sculpt((x, y, z) =>
      z >= u.h && z < u.h + 1 && inPlate(x, y, u.ux, cy, 7, HY, CH) ? [SLOT.MID, 2] : null,
    );
  }
  paintSkinBand(f, 6, 7, SLOT.ACCENT, 3);
}

// -- TYPE: STOREFRONT -- low shop unit with a sign + canopy --
function sculptStorefront(f, rnd) {
  const cx = f.w / 2,
    cy = f.d / 2;
  const PL = 2,
    WALL = vary(rnd, 12, 0.15),
    HX = vary(rnd, 13, 0.1),
    HY = vary(rnd, 9, 0.12),
    CH = 3;

  f.sculpt((x, y, z) =>
    z < PL && inPlate(x, y, cx, cy, HX + 1, HY + 1, CH) ? [SLOT.DARK, 1] : null,
  );
  f.sculpt((x, y, z) =>
    z >= PL && z < WALL && inPlate(x, y, cx, cy, HX, HY, CH) ? [SLOT.MID, 3] : null,
  );
  // a projecting canopy/awning over the front (-y) at mid height
  f.sculpt((x, y, z) =>
    z >= 7 && z < 9 && Math.abs(x - cx) <= HX - 1 && y >= cy - HY - 3 && y <= cy - HY
      ? [SLOT.MID, 2]
      : null,
  );
  // a raised SIGN PARAPET on the front roof edge -- painted the faction accent
  f.sculpt((x, y, z) =>
    z >= WALL && z < WALL + 4 && Math.abs(x - cx) <= HX - 1 && y >= cy - HY - 1 && y <= cy - HY + 1
      ? [SLOT.ACCENT, 4]
      : null,
  );
  // roof vents
  f.sculpt((x, y, z) =>
    z >= WALL && z < WALL + 3 && Math.abs(x - (cx + 6)) <= 1 && Math.abs(y - (cy + 3)) <= 1
      ? [SLOT.LIGHT, 3]
      : null,
  );
}

// -- TYPE: KIOSK -- a tiny octagonal booth -------------------
function sculptKiosk(f, rnd) {
  const cx = f.w / 2,
    cy = f.d / 2;
  const PL = 2,
    BODY = vary(rnd, 11, 0.18),
    HX = 5 + Math.floor(rnd() * 2),
    HY = 5 + Math.floor(rnd() * 2);

  f.sculpt((x, y, z) =>
    z < PL && inPlate(x, y, cx, cy, HX + 1, HY + 1, 4) ? [SLOT.DARK, 1] : null,
  );
  // octagonal body (big chamfer)
  f.sculpt((x, y, z) =>
    z >= PL && z < BODY && inPlate(x, y, cx, cy, HX, HY, 4) ? [SLOT.MID, 3] : null,
  );
  // overhanging roof slab + a small finial
  f.sculpt((x, y, z) =>
    z >= BODY && z < BODY + 2 && inPlate(x, y, cx, cy, HX + 1, HY + 1, 4) ? [SLOT.MID, 2] : null,
  );
  f.sculpt((x, y, z) =>
    z >= BODY + 2 && z < BODY + 5 && Math.abs(x - cx) <= 1 && Math.abs(y - cy) <= 1
      ? [SLOT.LIGHT, 3]
      : null,
  );
  paintSkinBand(f, 5, 6, SLOT.ACCENT, 3);
}

// -- TYPE: WORKSHOP -- a small shed with a monopitch roof ----
function sculptWorkshop(f, rnd) {
  const cx = f.w / 2,
    cy = f.d / 2;
  const PL = 2,
    WALL_LO = vary(rnd, 10, 0.15),
    HX = vary(rnd, 11, 0.1),
    HY = vary(rnd, 10, 0.1),
    CH = 3,
    RISE = vary(rnd, 6, 0.25);

  f.sculpt((x, y, z) =>
    z < PL && inPlate(x, y, cx, cy, HX + 1, HY + 1, CH) ? [SLOT.DARK, 1] : null,
  );
  f.sculpt((x, y, z) => {
    if (z < PL || !inPlate(x, y, cx, cy, HX, HY, CH)) return null;
    // monopitch roof: high at -x, low at +x
    const rt = WALL_LO + Math.round((RISE * (cx + HX - x)) / (2 * HX));
    return z <= rt ? [SLOT.MID, 3] : null;
  });
  // two roof vents on the high side
  for (let i = 0; i < 2; i++) {
    const vx = cx - HX + 3,
      vy = cy - 3 + i * 6;
    f.sculpt((x, y, z) =>
      z >= WALL_LO + RISE &&
      z < WALL_LO + RISE + 2 &&
      Math.abs(x - vx) <= 1 &&
      Math.abs(y - vy) <= 1
        ? [SLOT.LIGHT, 3]
        : null,
    );
  }
  paintSkinBand(f, 5, 6, SLOT.ACCENT, 3);
}

const SCULPT = {
  tower: sculptTower,
  dome: sculptDome,
  hangar: sculptHangar,
  silo: sculptSilo,
  pod: sculptPod,
  spire: sculptSpire,
  bunker: sculptBunker,
  reactor: sculptReactor,
  ring: sculptRing,
  ziggurat: sculptZiggurat,
  cooling: sculptCooling,
  sawtooth: sculptSawtooth,
  pad: sculptPad,
  gate: sculptGate,
  stack: sculptStack,
  crystal: sculptCrystal,
  house: sculptHouse,
  cabin: sculptCabin,
  rowhouse: sculptRowhouse,
  storefront: sculptStorefront,
  kiosk: sculptKiosk,
  workshop: sculptWorkshop,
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
