// ─────────────────────────────────────────────────────────────
// CAVERN FORMATIONS — sculpted voxel volumes, one family per cavern biome.
//
// The cavern's look is currently shaded PER PIXEL at runtime by cavernSurface.js, which
// is the opposite of how everything else in the game got fast: the foe bodies, the props
// and the extractor are all pre-baked sprites the runtime blits. This brings the cave
// itself onto that footing, starting with the things that give a cave its silhouette.
//
// SAME RULES AS the retired propModels.js, deliberately, so one bake tool serves both:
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

import { VoxField, makeNoise, fbm, SLOT } from '../space/voxField.js';

/** Formation kinds, in the order the bake writes them. */
export const FORMATION = ['stalagmite', 'stalactite', 'column', 'rubble', 'crystal', 'mouth'];

/** Grid size per kind: [w, d, h] in voxels. Columns are the tall ones. */
const GRID = {
  // ~15% down from the first sculpt pass (Mac on the crew-scale gallery,
  // 2026-07-24: "maybe slightly smaller"). The sculpts are normalized over
  // w/h, so the volumes shrink proportionally and the bake stays 1px = 1u.
  stalagmite: [19, 19, 34],
  stalactite: [17, 17, 29],
  column: [20, 20, 54],
  rubble: [26, 26, 14],
  crystal: [17, 17, 26],
  // The surface cave mouth. Wide and shallow because it is a hole in the ground seen from
  // an oblique camera, not a tower -- and the widest thing in the set by a long way, since
  // a mouth spans 70-130 world units against a stalagmite's few.
  mouth: [64, 64, 26],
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

// ── THE SURFACE MOUTH: AN OPEN CAVE, NOT A PIT ──────────────────────────────
//
// Mac: caverns should read like open caves.
//
// What the surface draws today is five flat ellipses and twenty-two rubble squares. That
// is a NEAT ROUND HOLE, and a neat round hole reads as a pit -- something you fall into
// rather than something you walk into. Three things make an opening read as a cave:
//
//   AN OVERHANG. A cave has rock ABOVE the entrance. A pit does not. This is the single
//   strongest cue and the flat drawing cannot express it at all.
//   ASYMMETRY. One side is a broken-down slope you could walk in on; the other is a face.
//   A ring is the same all the way round, which is why it reads as excavated.
//   DEPTH THAT RECEDES. The dark has to go somewhere -- back and under, not just down.
//
// Built as a slab with the cave cut out of it, so the rim, the overhang and the throat are
// one piece of rock rather than a lip drawn on top of a hole.
function sculptMouth(f, n, seed) {
  const { w, d, h } = f;
  const cx = w / 2,
    cy = d / 2;
  // the approach side: the direction the ground breaks down into the opening
  const app = seed * 0.9;
  const ax = Math.cos(app),
    ay = Math.sin(app);

  f.sculpt((x, y, z) => {
    const dx = x - cx,
      dy = y - cy;
    const r = Math.hypot(dx, dy) / (w * 0.5);
    if (r > 1) return null;
    // how far this column lies along the approach direction: +1 is the open slope, -1 is
    // the far wall the overhang hangs off
    const along = (dx * ax + dy * ay) / (w * 0.5);
    const grain = fbm(n, x * 0.14, y * 0.14, 0, 3);

    // THE RIM ONLY -- NOT THE GROUND. The first version sculpted the whole surrounding
    // slab, which filled 41.7% of the sprite with rock the terrain renderer already draws.
    // A mouth composites ONTO the world, so everything past the rim is left empty and the
    // planet's own ground shows through.
    const lip = 0.52 + 0.16 * grain + 0.06 * Math.cos(Math.atan2(dy, dx) * 5 + seed);
    const collar = lip + 0.2 + 0.1 * grain; // how far the broken rock is thrown
    if (r > collar) return null;
    if (r > lip) {
      // the rim heaves up where the roof collapsed, more on the far side, and falls back
      // to ground level at the collar's outer edge so there is no step to the terrain
      const into = 1 - Math.min(1, (r - lip) / (collar - lip));
      const heave = into * (0.5 - along * 0.32);
      const top = h * 0.62 * (0.5 + 0.5 * into) + h * heave * 0.28;
      if (z >= top) return null;
      // only the top skin is lit rock; under it is shadow, which is what gives the rim
      // thickness instead of reading as a painted outline
      return z > top - 2.5 ? [SLOT.MID, 4] : [SLOT.DARK, 1];
    }

    // THE OVERHANG. On the far side the slab continues OVER the opening, thinning as it
    // reaches in. This is the roof, and it is what makes the hole a cave.
    const reach = -along; // 0 at centre, 1 at the far wall
    if (reach > 0) {
      const thick = h * 0.2 * reach * (0.7 + grain * 0.6);
      const roofTop = h * 0.62;
      if (z > roofTop - thick && z < roofTop) return [SLOT.DARK, 2];
    }

    // THE THROAT. Inside the opening the floor falls away, steeply on the far side and
    // gently on the approach, so one side is walkable in and the other is a face.
    const fall = (1 - r / lip) * (0.55 + 0.45 * (1 - along) * 0.5);
    const floorZ = h * (0.6 - fall * 0.62) - grain * 1.5;
    if (z < floorZ) return [SLOT.DARK, z > floorZ - 2 ? 1 : 0];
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
  else if (kind === 'mouth') sculptMouth(f, n, s);

  // A stalactite anchors at the CEILING. Pruning from the floor deletes it entirely.
  // A column touches both, so either plane works.
  // The mouth's overhang is anchored to the slab through the far rim, so a floor prune is
  // right -- but it must NOT run before the roof is attached, which it is by construction.
  f.pruneFloating(kind === 'stalactite');
  // crystal shades itself: EMIT ignores the light model, so surface-shading it would
  // undo the only thing that makes it read as a light source
  if (kind !== 'crystal') f.shadeSurfaces(null, 4, 0);
  return f;
}
