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

/** Solid sphere test -- the reactor containment. */
function inSphere(x, y, z, cx, cy, cz, r) {
  const dx = x - cx,
    dy = y - cy,
    dz = z - cz;
  return dx * dx + dy * dy + dz * dz <= r * r;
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

/** A thin vertical antenna mast with an emissive beacon tip. Shared by the tower
 *  and the pod. (No cross-arm: a horizontal bar on the vertical mast reads as a
 *  crucifix, so the mast is a plain column capped by the beacon.) */
function mast(f, mx, my, z0, z1) {
  f.sculpt((x, y, z) =>
    z >= z0 && z < z1 && Math.abs(x - mx) <= 1 && Math.abs(y - my) <= 1 ? [SLOT.LIGHT, 4] : null,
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

// -- TYPE: SPIRE -- tall faceted tapering monument ------------
function sculptSpire(f) {
  const cx = f.w / 2,
    cy = f.d / 2;
  const PL = 4,
    TOP = 104,
    BASE_HX = 15,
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
  // glowing rings up the shaft + an emissive tip
  paintSkinBand(f, 20, 21, SLOT.EMIT, 5);
  paintSkinBand(f, 44, 45, SLOT.EMIT, 5);
  paintSkinBand(f, 68, 69, SLOT.EMIT, 5);
  f.sculpt((x, y, z) =>
    z >= TOP - 3 && z <= TOP && Math.abs(x - cx) <= 1 && Math.abs(y - cy) <= 1
      ? [SLOT.EMIT, 5]
      : null,
  );
  paintSkinBand(f, PL + 4, PL + 6, SLOT.ACCENT, 3);
}

// -- TYPE: BUNKER -- low wide hardened fort with battered walls
function sculptBunker(f) {
  const cx = f.w / 2,
    cy = f.d / 2;
  const PL = 3,
    TOP = 32,
    BASE_HX = 42,
    BASE_HY = 32,
    CH = 10,
    BATTER = 6;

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
  // slit windows + a wide low blast door
  paintSkinBand(f, 14, 15, SLOT.EMIT, 5);
  f.carve(
    (x, y, z) =>
      Math.abs(x - cx) <= 10 &&
      z >= PL &&
      z <= 18 &&
      y >= cy - BASE_HY - 1 &&
      y <= cy - BASE_HY + 7,
  );
  paintFrontPatch(f, cx - 11, cx - 11, PL, 18, SLOT.EMIT, 5);
  paintFrontPatch(f, cx + 11, cx + 11, PL, 18, SLOT.EMIT, 5);
  paintSkinBand(f, TOP - 5, TOP - 3, SLOT.ACCENT, 3);
}

// -- TYPE: REACTOR -- containment sphere on a cylindrical base -
function sculptReactor(f) {
  const cx = f.w / 2,
    cy = f.d / 2;
  const PL = 4,
    BASE_TOP = 28,
    R_BASE = 22,
    R_SPH = 22;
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
  // emissive equator on the sphere + a base window ring
  paintSkinBand(f, sphZ - 2, sphZ, SLOT.EMIT, 5);
  paintSkinBand(f, 12, 14, SLOT.EMIT, 5);
  paintSkinBand(f, PL + 1, PL + 3, SLOT.ACCENT, 3);
}

// -- TYPE: RING -- habitat torus raised on a central hub ------
function sculptRing(f) {
  const cx = f.w / 2,
    cy = f.d / 2;
  const PL = 3,
    HUB_TOP = 44,
    HUB_R = 8,
    R_MAJ = 34,
    R_TUBE = 7,
    ringZ = 34;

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
  // glowing window band around the ring level + hub accent + a hub beacon
  paintSkinBand(f, ringZ - 1, ringZ + 1, SLOT.EMIT, 5);
  paintSkinBand(f, 20, 22, SLOT.ACCENT, 3);
  f.sculpt((x, y, z) =>
    z >= HUB_TOP && z < HUB_TOP + 3 && Math.abs(x - cx) <= 1 && Math.abs(y - cy) <= 1
      ? [SLOT.EMIT, 5]
      : null,
  );
}

// -- TYPE: ZIGGURAT -- broad stepped pyramid / arcology -------
function sculptZiggurat(f) {
  const cx = f.w / 2,
    cy = f.d / 2;
  const PL = 3,
    TIERS = 5,
    TH = 11,
    BASE_HX = 42,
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
  for (let i = 0; i < TIERS; i++) paintSkinBand(f, PL + i * TH + 3, PL + i * TH + 4, SLOT.EMIT, 5);
  const apexZ = PL + TIERS * TH;
  f.sculpt((x, y, z) =>
    z >= apexZ && z < apexZ + 3 && inPlate(x, y, cx, cy, 4, 4, 1) ? [SLOT.EMIT, 5] : null,
  );
  paintSkinBand(f, PL + 1, PL + 2, SLOT.ACCENT, 3);
}

// -- TYPE: COOLING -- pinch-waisted cooling tower -------------
function sculptCooling(f) {
  const cx = f.w / 2,
    cy = f.d / 2;
  const PL = 3,
    TOP = 94,
    R_BASE = 26,
    R_WAIST = 15,
    R_TOP = 20,
    Z_WAIST = 64;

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
  paintSkinBand(f, 10, 12, SLOT.EMIT, 5);
  paintSkinBand(f, 16, 18, SLOT.ACCENT, 3);
}

// -- TYPE: SAWTOOTH -- long factory with a north-light roof ---
function sculptSawtooth(f) {
  const cx = f.w / 2,
    cy = f.d / 2;
  const PL = 3,
    WALL = 20,
    HX = 48,
    HY = 26,
    CH = 4,
    P = 14,
    TOOTH = 12;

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
  // glowing glazing along the high edge of each tooth (north light)
  f.sculpt((x, y, z) => {
    if (z < WALL || Math.abs(x - cx) > HX || Math.abs(y - cy) > HY) return null;
    const ph = (((x - cx) % P) + P) % P;
    const roofH = WALL + Math.round((TOOTH * ph) / P);
    return z === roofH && ph >= P - 2 ? [SLOT.EMIT, 5] : null;
  });
  // wide low loading door on the front
  f.carve(
    (x, y, z) =>
      Math.abs(x - cx) <= 10 && z >= PL && z <= WALL - 3 && y >= cy - HY - 1 && y <= cy - HY + 6,
  );
  paintSkinBand(f, WALL - 5, WALL - 4, SLOT.EMIT, 5);
  paintSkinBand(f, PL + 1, PL + 3, SLOT.ACCENT, 3);
}

// -- TYPE: PAD -- circular landing pad on legs ----------------
function sculptPad(f) {
  const cx = f.w / 2,
    cy = f.d / 2;
  const DECK_Z0 = 8,
    DECK_Z1 = 15,
    R = 38,
    HUB_R = 10;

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
  // glowing rim lights around the deck edge + hub accent + a beacon
  paintSkinBand(f, DECK_Z0, DECK_Z1 - 1, SLOT.EMIT, 5);
  paintSkinBand(f, DECK_Z1 + 2, DECK_Z1 + 4, SLOT.ACCENT, 3);
  f.sculpt((x, y, z) =>
    z >= DECK_Z1 + 9 && z < DECK_Z1 + 12 && Math.abs(x - cx) <= 1 && Math.abs(y - cy) <= 1
      ? [SLOT.EMIT, 5]
      : null,
  );
}

// -- TYPE: GATE -- freestanding archway you drive under -------
function sculptGate(f) {
  const cx = f.w / 2,
    cy = f.d / 2;
  const PL = 3,
    PYL_HX = 8,
    PYL_HY = 14,
    PYL_TOP = 52,
    GAP = 26,
    LINTEL_Z0 = 52,
    LINTEL_Z1 = 66,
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
    paintFrontPatch(f, px - 4, px + 4, 10, PYL_TOP - 6, SLOT.EMIT, 5);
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
  // glowing underside strip of the lintel
  paintSkinBand(f, LINTEL_Z0, LINTEL_Z0 + 1, SLOT.EMIT, 5);
}

// -- TYPE: STACK -- offset stacked container modules ----------
function sculptStack(f) {
  const cx = f.w / 2,
    cy = f.d / 2;
  const PL = 2,
    CH = 3;
  const boxes = [
    { ox: 0, oy: 0, hx: 18, hy: 15, z0: PL, z1: 22, acc: false },
    { ox: 6, oy: -3, hx: 15, hy: 13, z0: 22, z1: 40, acc: true },
    { ox: -4, oy: 4, hx: 13, hy: 11, z0: 40, z1: 56, acc: false },
    { ox: 3, oy: 0, hx: 10, hy: 9, z0: 56, z1: 70, acc: false },
  ];
  f.sculpt((x, y, z) => (z < PL && inPlate(x, y, cx, cy, 20, 17, CH) ? [SLOT.DARK, 1] : null));
  for (const b of boxes) {
    f.sculpt((x, y, z) =>
      z >= b.z0 && z < b.z1 && inPlate(x, y, cx + b.ox, cy + b.oy, b.hx, b.hy, CH)
        ? [SLOT.MID, 3]
        : null,
    );
    // a lit window strip on each module + an accent band on one
    paintSkinBand(f, b.z0 + 4, b.z0 + 5, SLOT.EMIT, 5);
    if (b.acc) paintSkinBand(f, b.z1 - 3, b.z1 - 2, SLOT.ACCENT, 3);
  }
}

// -- TYPE: CRYSTAL -- angular faceted shard cluster -----------
function sculptCrystal(f) {
  const cx = f.w / 2,
    cy = f.d / 2;
  const PL = 2;
  const shards = [
    { ox: 0, oy: 0, base: 12, z0: PL, z1: 90 },
    { ox: 11, oy: 4, base: 7, z0: PL, z1: 58 },
    { ox: -9, oy: -5, base: 6, z0: PL, z1: 70 },
    { ox: 5, oy: -10, base: 5, z0: PL, z1: 44 },
    { ox: -6, oy: 9, base: 5, z0: PL, z1: 50 },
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
    // an emissive vein up the shard and a glowing tip
    paintFrontPatch(f, sx, sx, s.z0 + 4, s.z1 - 4, SLOT.EMIT, 5);
    f.sculpt((x, y, z) =>
      z >= s.z1 - 3 && z <= s.z1 && Math.abs(x - sx) <= 1 && Math.abs(y - sy) <= 1
        ? [SLOT.EMIT, 5]
        : null,
    );
  }
  paintSkinBand(f, PL, PL + 1, SLOT.ACCENT, 3);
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
