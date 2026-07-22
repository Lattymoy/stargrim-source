// ─────────────────────────────────────────────────────────────
// CAVERN FORMATIONS — sculpted voxel volumes, one family per cavern biome.
//
// The cavern's look is currently shaded PER PIXEL at runtime by cavernSurface.js, which
// is the opposite of how everything else in the game got fast: the foe bodies, the props
// and the extractor are all pre-baked sprites the runtime blits. This brings the cave
// itself onto that footing, starting with the things that give a cave its silhouette.
//
// SAME RULES AS propModels.js, deliberately, so one bake tool serves both:
//
//   DETAIL IS FREE. Face count costs BAKE time and nothing else -- the runtime draws a
//   rectangle. A 4000-face sculpt and a 30-face box cost the same at 60fps, so the budget
//   goes all the way in.
//
//   PALETTE-INDEXED. Pixels carry a ramp SLOT, not a colour, and the cavern's own biome
//   resolves it at load. A formation can therefore never drift from the rock around it,
//   which is the failure the sinkhole had when its colours were hardcoded.
//
//   ORIGIN IS THE FLOOR PLANE (z = 0) for anything that grows up, and the CEILING plane
//   for anything that hangs down -- a stalactite placed by its tip would swing wildly as
//   its length rolled.
//
// WHY THESE FIVE. A cave reads through its vertical furniture: what grows off the floor,
// what hangs from the roof, where the two have met, what has fallen, and the one thing
// that is not rock. Everything else is surface, which the shading pipeline already does.
// ─────────────────────────────────────────────────────────────

import { VoxField, makeNoise, fbm } from '../space/voxField.js';
import { SLOT } from '../space/propModels.js';

/** Formation kinds, in the order the bake writes them. */
export const FORMATION = ['stalagmite', 'stalactite', 'column', 'rubble', 'crystal'];

/** Grid size per kind: [w, d, h] in voxels. Columns are the tall ones. */
const GRID = {
  stalagmite: [22, 22, 40],
  stalactite: [20, 20, 34],
  column: [24, 24, 64],
  rubble: [30, 30, 16],
  crystal: [20, 20, 30],
};

// A dripstone profile: wide foot, fast taper, and a slight waist where the flow slowed.
// Reused by all three dripstone kinds so a column reads as its two halves grown together
// rather than as a third unrelated shape.
function dripRadius(t, w, n, seed, invert) {
  const u = invert ? 1 - t : t;
  const taper = Math.pow(1 - u, 0.62); // fast near the tip, slow near the base
  const waist = 1 - 0.18 * Math.sin(u * Math.PI * 2.2 + seed);
  const drips = 0.9 + 0.1 * Math.cos(u * 19 + seed * 3); // the ripples flowstone leaves
  return w * 0.42 * taper * waist * drips;
}

function sculptDripstone(f, n, seed, hanging) {
  const { w, d, h } = f;
  const cx = w / 2,
    cy = d / 2;
  f.sculpt((x, y, z) => {
    const t = z / h;
    // dripstone does not grow plumb: it leans with the seep that fed it
    const lean = (hanging ? 1 - t : t) * w * 0.07 * Math.cos(seed);
    const dx = x - cx - lean,
      dy = y - cy - lean * 0.6;
    const r = Math.hypot(dx, dy);
    const ang = Math.atan2(dy, dx);
    // vertical fluting: the runnels water leaves down a dripstone flank
    const flute = 0.88 + 0.12 * Math.cos(ang * 9 + seed * 2);
    const rad = dripRadius(t, w, n, seed, hanging) * flute;
    const grain = fbm(n, x * 0.22, y * 0.22, z * 0.3, 3) * 1.6;
    if (r < rad - grain) {
      // wet rock is darker low down where it still seeps
      const wetness = hanging ? t : 1 - t;
      return wetness > 0.62 ? [SLOT.DARK, 1] : [SLOT.MID, 3];
    }
    return null;
  });
  return f;
}

function sculptRubble(f, n, seed) {
  const { w, d, h } = f;
  const cx = w / 2,
    cy = d / 2;
  // A fall, not a pile of spheres: several blocks at rest angles, overlapping, with the
  // big ones at the bottom because that is how a collapse settles.
  const blocks = [];
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2 + seed;
    // spread is a fraction of the HALF width, so a block never starts outside the grid,
    // and size falls with distance because a collapse leaves its biggest pieces central
    const spread = 0.12 + 0.6 * (((i * 7) % 5) / 4);
    const rr = spread * w * 0.42;
    blocks.push({
      x: cx + Math.cos(a) * rr,
      y: cy + Math.sin(a) * rr * 0.8,
      z: (1 - spread) * h * 0.45,
      // floored well above the noise it is eroded by: the first version subtracted up to
      // 1.2 from a half-extent of ~1.3 and the pile all but vanished (23 voxels)
      s: (3.4 + ((i * 3) % 4) * 1.3) * (1.15 - spread * 0.45),
      rot: a * 1.7,
    });
  }
  f.sculpt((x, y, z) => {
    for (const b of blocks) {
      const dx = x - b.x,
        dy = y - b.y,
        dz = z - b.z;
      const rx = dx * Math.cos(b.rot) - dy * Math.sin(b.rot);
      const ry = dx * Math.sin(b.rot) + dy * Math.cos(b.rot);
      // a boxy chunk, edges knocked off by noise -- rock breaks along planes
      const k = Math.max(Math.abs(rx), Math.abs(ry) * 1.1, Math.abs(dz) * 1.35);
      if (k < b.s - fbm(n, x * 0.3, y * 0.3, z * 0.3, 2) * 1.2)
        return dz > b.s * 0.35 ? [SLOT.MID, 4] : [SLOT.DARK, 2];
    }
    return null;
  });
  return f;
}

function sculptCrystal(f, n, seed) {
  const { w, d, h } = f;
  const cx = w / 2,
    cy = d / 2;
  // A cluster of prisms at different angles from one root. EMIT, because a crystal is the
  // one thing in a cave that is not lit BY the cave -- it ignores the light model, which
  // is what makes it read as the light source in a dark room.
  const spines = [];
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2 + seed * 1.3;
    const tilt = 0.22 + 0.3 * (((i * 5) % 3) / 3);
    spines.push({ a, tilt, len: h * (0.5 + 0.45 * (((i * 7) % 4) / 4)), rad: w * 0.1 });
  }
  f.sculpt((x, y, z) => {
    for (const s of spines) {
      // distance from the spine's axis, which rises from the root at a tilt
      const t = z / s.len;
      if (t > 1) continue;
      const ax = cx + Math.cos(s.a) * s.tilt * z;
      const ay = cy + Math.sin(s.a) * s.tilt * z;
      const dx = x - ax,
        dy = y - ay;
      const ang = Math.atan2(dy, dx) - s.a;
      // hexagonal section: a crystal has flats, and flats are what catch light
      const hex = 0.86 + 0.14 * Math.cos(ang * 6);
      const rad = s.rad * hex * (1 - t * 0.82);
      if (Math.hypot(dx, dy) < rad) return [SLOT.EMIT, t > 0.6 ? 5 : 4];
    }
    // the rock collar the cluster erupts from
    if (z < h * 0.16) {
      const r = Math.hypot(x - cx, y - cy);
      if (r < w * 0.34 * (1 - z / (h * 0.16)) + 2.5 - fbm(n, x * 0.3, y * 0.3, 0, 2) * 1.5)
        return [SLOT.DARK, 1];
    }
    return null;
  });
  return f;
}

/** Build one formation. `seed` varies it; the kind decides the shape language. */
export function buildFormation(kind, seed = 0) {
  const [w, d, h] = GRID[kind] || GRID.stalagmite;
  const f = new VoxField(w, d, h);
  const n = makeNoise((seed * 2654435761) >>> 0);
  const s = (seed % 8) * 0.78;

  if (kind === 'stalagmite') sculptDripstone(f, n, s, false);
  else if (kind === 'stalactite') sculptDripstone(f, n, s, true);
  else if (kind === 'column') {
    // grown together: the two halves meet at a waist, which is the join a real column has
    sculptDripstone(f, n, s, false);
    sculptDripstone(f, n, s + 1.7, true);
  } else if (kind === 'rubble') sculptRubble(f, n, s);
  else if (kind === 'crystal') sculptCrystal(f, n, s);

  // A stalactite anchors at the CEILING. Pruning from the floor deletes it entirely.
  // A column touches both, so either plane works.
  f.pruneFloating(kind === 'stalactite');
  // crystal shades itself: EMIT ignores the light model, so surface-shading it would
  // undo the only thing that makes it read as a light source
  if (kind !== 'crystal') f.shadeSurfaces(null, 4, 0);
  return f;
}
