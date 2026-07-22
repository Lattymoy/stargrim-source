// ─────────────────────────────────────────────────────────────
// SURFACE PROPS — one family per biome, built as voxels and baked.
//
// The terrain renderer already carries `accent` and a 6-stop `ramp` per variant
// whose consumer was cut ("scatter, their consumer, is cut" — surfaceWorld). This
// is that consumer, rebuilt on the sprite pipeline.
//
// WHY PALETTE-INDEXED. biomePalettes carries 58 colour VARIANTS across 5 landable
// biomes. Baking a prop per variant would be 58 atlases of the same geometry. So
// props bake as ramp INDICES (which ramp stop, not which colour) and the variant's
// own palette is applied at load — the technique proven in
// tools/palette-bake-proof.mjs. One bake, every variant, and a prop is coloured by
// the same ramp the ground under it uses, so it can never drift from its world.
//
// THE PROPS ARE NOT DECORATION. Each family is the biome's own signature made
// solid: BIOME_FEATURE already names what each world IS (craters, peaks, ice,
// lava, temperate), and the props are that same statement at eye level. A player
// should be able to name the biome from one prop with the horizon covered.
//
// Geometry is in prop units with the origin at the GROUND PLANE (z = 0), so a
// prop sits on terrain by translation alone.
// ─────────────────────────────────────────────────────────────

/** Ramp slots a prop face can reference. Resolved against the variant at load. */
export const SLOT = {
  DARK: 0, // ramp[0..1] — the ground's shadow tones
  MID: 1, // ramp[2..3] — the ground's body tone
  LIGHT: 2, // ramp[4..5] — the ground's lit tone
  ACCENT: 3, // the variant's accent — the colour that says which world this is
  EMIT: 4, // self-lit: lava, ice glow. Ignores the light model.
};

/** The prop model's faces. Rebuilt per buildProp() call. */
export const propFaces = [];

const F = (p, n, slot, step, emit = 0) => {
  let cy = 0;
  for (const v of p) cy += v[1];
  propFaces.push({ p, n, slot, step, emit, cy: cy / p.length });
};

function box(x0, y0, z0, x1, y1, z1, slot, step, emit = 0) {
  const c = [
    [x0, y0, z0],
    [x1, y0, z0],
    [x1, y1, z0],
    [x0, y1, z0],
    [x0, y0, z1],
    [x1, y0, z1],
    [x1, y1, z1],
    [x0, y1, z1],
  ];
  F([c[4], c[5], c[6], c[7]], [0, 0, 1], slot, step, emit);
  F([c[0], c[3], c[2], c[1]], [0, 0, -1], slot, step, emit);
  F([c[0], c[1], c[5], c[4]], [0, -1, 0], slot, step, emit);
  F([c[2], c[3], c[7], c[6]], [0, 1, 0], slot, step, emit);
  F([c[0], c[4], c[7], c[3]], [-1, 0, 0], slot, step, emit);
  F([c[1], c[2], c[6], c[5]], [1, 0, 0], slot, step, emit);
}

/** A box yawed about Z, so a prop can lean without a second primitive. */
function boxYaw(x0, y0, z0, x1, y1, z1, yaw, slot, step, emit = 0) {
  const c = Math.cos(yaw),
    s = Math.sin(yaw);
  const r = (x, y) => [x * c - y * s, x * s + y * c];
  const pts = [
    [x0, y0, z0],
    [x1, y0, z0],
    [x1, y1, z0],
    [x0, y1, z0],
    [x0, y0, z1],
    [x1, y0, z1],
    [x1, y1, z1],
    [x0, y1, z1],
  ].map(([x, y, z]) => {
    const [rx, ry] = r(x, y);
    return [rx, ry, z];
  });
  const nrm = (nx, ny, nz) => {
    const [a, b] = r(nx, ny);
    return [a, b, nz];
  };
  F([pts[4], pts[5], pts[6], pts[7]], [0, 0, 1], slot, step, emit);
  F([pts[0], pts[3], pts[2], pts[1]], [0, 0, -1], slot, step, emit);
  F([pts[0], pts[1], pts[5], pts[4]], nrm(0, -1, 0), slot, step, emit);
  F([pts[2], pts[3], pts[7], pts[6]], nrm(0, 1, 0), slot, step, emit);
  F([pts[0], pts[4], pts[7], pts[3]], nrm(-1, 0, 0), slot, step, emit);
  F([pts[1], pts[2], pts[6], pts[5]], nrm(1, 0, 0), slot, step, emit);
}

// deterministic per-prop jitter, so a variant index always builds the same prop
function rnd(seed) {
  let t = (seed + 0x6d2b79f5) >>> 0;
  return () => {
    t = (t + 0x6d2b79f5) >>> 0;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r = (r + Math.imul(r ^ (r >>> 7), 61 | r)) ^ r;
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

// ─────────────────────────────────────────────────────────────
// THE FAMILIES. Each biome gets three props on a deliberate size ladder:
// a LANDMARK you steer by, a MIDDLE you walk around, and GROUND CLUTTER that
// only breaks up an empty plain. Three sizes because one size makes a world look
// tiled, and the ladder is what gives a plain any depth cue at all.
// ─────────────────────────────────────────────────────────────

/** LUNAR — craters. Airless, so everything is sharp-edged and undisturbed. */
function lunar(kind, r) {
  if (kind === 0) {
    // CRATER RIM: a broken ring of ejecta. The landmark, and the only prop that
    // reads as a HOLE rather than a lump, which is what makes a moon a moon.
    const n = 9 + Math.floor(r() * 3);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + r() * 0.2;
      const rad = 13 + r() * 3;
      const h = 2.2 + r() * 3.4;
      const w = 2.4 + r() * 1.8;
      boxYaw(-w, -w * 0.7, 0, w, w * 0.7, h, a, SLOT.MID, 2 + Math.floor(r() * 2));
      // rim blocks sit ON the ring, pushed out along its radius
      const bx = Math.cos(a) * rad,
        by = Math.sin(a) * rad;
      box(bx - w, by - w * 0.7, 0, bx + w, by + w * 0.7, h, SLOT.LIGHT, 3);
    }
  } else if (kind === 1) {
    // BOULDER: angular, part-buried. Airless worlds do not round their rocks.
    const s = 4 + r() * 2.5;
    box(-s, -s * 0.86, 0, s, s * 0.86, s * 1.15, SLOT.MID, 2);
    box(-s * 0.7, -s * 0.6, s * 1.15, s * 0.5, s * 0.55, s * 1.6, SLOT.LIGHT, 4);
    box(-s * 1.15, -s * 0.5, 0, -s * 0.6, s * 0.4, s * 0.5, SLOT.DARK, 1);
  } else {
    // DUST SCATTER: a few flat chips. Almost nothing, which is the point.
    for (let i = 0; i < 5; i++) {
      const a = r() * 6.283,
        d = r() * 5;
      const x = Math.cos(a) * d,
        y = Math.sin(a) * d;
      box(x - 1.3, y - 1, 0, x + 1.3, y + 1, 0.5 + r() * 0.6, SLOT.LIGHT, 3);
    }
  }
}

/** BARREN — peaks. Wind-cut stone, everything vertical and fractured. */
function barren(kind, r) {
  if (kind === 0) {
    // SPIRE: a leaning stack. The landmark; visible from a long way and it tells
    // you which way the wind has run for a very long time.
    let z = 0;
    const lean = (r() - 0.5) * 0.5;
    for (let i = 0; i < 6; i++) {
      const k = 1 - i / 7;
      const w = 3.6 * k + 0.7;
      const h = 4.5 + r() * 2.5;
      const off = lean * i * 1.5;
      box(off - w, -w * 0.8, z, off + w, w * 0.8, z + h, SLOT.MID, 2 + (i % 2));
      z += h;
    }
    box(-5.5, -4.5, 0, 5.5, 4.5, 2.2, SLOT.DARK, 1); // the plinth it stands on
  } else if (kind === 1) {
    // FIN: a thin blade of upthrust rock, all edge. Reads completely differently
    // at each of the 8 yaws, which is what stops a field of them looking cloned.
    const yaw = r() * 3.14;
    const h = 9 + r() * 5;
    boxYaw(-8, -1.1, 0, 8, 1.1, h * 0.55, yaw, SLOT.MID, 2);
    boxYaw(-5.5, -0.9, h * 0.55, 4.5, 0.9, h, yaw, SLOT.LIGHT, 4);
  } else {
    // SHATTER: a scatter of flat plates, the debris a fin leaves behind.
    for (let i = 0; i < 6; i++) {
      const a = r() * 6.283,
        d = 1 + r() * 5;
      const x = Math.cos(a) * d,
        y = Math.sin(a) * d;
      boxYaw(x - 2, y - 1.4, 0, x + 2, y + 1.4, 0.7 + r() * 1.1, r() * 3.14, SLOT.MID, 2);
    }
  }
}

/** ICE — the only family that carries its own light. */
function ice(kind, r) {
  if (kind === 0) {
    // SERAC: a cluster of tilted slabs with a lit core. The landmark, and the one
    // prop in the game that is brighter than the ground it stands on.
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * 6.283 + r() * 0.4;
      const d = 2 + r() * 3;
      const h = 8 + r() * 7;
      const x = Math.cos(a) * d,
        y = Math.sin(a) * d;
      boxYaw(x - 2.4, y - 2.4, 0, x + 2.4, y + 2.4, h, a * 0.3, SLOT.LIGHT, 4);
    }
    box(-2, -2, 1, 2, 2, 7, SLOT.EMIT, 4, 0.9); // the glow trapped inside
  } else if (kind === 1) {
    // PRESSURE RIDGE: a low buckled wall where two sheets met.
    const yaw = r() * 3.14;
    let x = -9;
    while (x < 9) {
      const w = 1.4 + r() * 1.6;
      const h = 2 + r() * 3.6;
      boxYaw(x, -1.6, 0, x + w * 2, 1.6, h, yaw, SLOT.LIGHT, 3 + Math.floor(r() * 2));
      x += w * 1.7;
    }
  } else {
    // SHARDS: fallen splinters, one of them still lit.
    for (let i = 0; i < 4; i++) {
      const a = r() * 6.283,
        d = r() * 4.5;
      const x = Math.cos(a) * d,
        y = Math.sin(a) * d;
      const h = 1.6 + r() * 2.6;
      boxYaw(x - 1, y - 1, 0, x + 1, y + 1, h, r() * 3.14, SLOT.LIGHT, 4, i === 0 ? 0.5 : 0);
    }
  }
}

/** SCORCHED — lava. The heat is the biome, so the props emit. */
function scorched(kind, r) {
  if (kind === 0) {
    // VENT: a cooled cone with a live throat. The landmark, and it should be
    // readable as DANGER before it is readable as scenery.
    const n = 10;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * 6.283;
      const rad = 7 + r() * 2;
      const h = 5 + r() * 4;
      const x = Math.cos(a) * rad,
        y = Math.sin(a) * rad;
      box(x - 2.6, y - 2.6, 0, x + 2.6, y + 2.6, h, SLOT.DARK, 1);
    }
    box(-4, -4, 0, 4, 4, 2.6, SLOT.EMIT, 4, 1); // the throat
  } else if (kind === 1) {
    // FLOW: a crusted tongue of rock with cracks still glowing through it.
    let x = -10;
    while (x < 10) {
      const w = 2 + r() * 2.4;
      box(x, -3.4 - r() * 2, 0, x + w * 2, 3.4 + r() * 2, 1.2 + r() * 1.4, SLOT.DARK, 1);
      if (r() > 0.45) box(x + w * 0.5, -0.7, 0.9, x + w * 1.5, 0.7, 1.5, SLOT.EMIT, 4, 0.85);
      x += w * 1.8;
    }
  } else {
    // CINDER: burnt gravel, one ember left in it.
    for (let i = 0; i < 6; i++) {
      const a = r() * 6.283,
        d = r() * 5;
      const x = Math.cos(a) * d,
        y = Math.sin(a) * d;
      box(x - 1.2, y - 1.1, 0, x + 1.2, y + 1.1, 0.8 + r() * 1.2, SLOT.DARK, 1);
      if (i === 0) box(x - 0.5, y - 0.5, 0.8, x + 0.5, y + 0.5, 1.3, SLOT.EMIT, 4, 0.7);
    }
  }
}

/** VERDANT — temperate. The only biome whose props GREW rather than formed. */
function verdant(kind, r) {
  if (kind === 0) {
    // CROWN TREE: a trunk with stacked canopy. The landmark, and the only prop in
    // the game with a silhouette above its own base — which is exactly why a
    // verdant world reads as alive from a distance.
    const h = 13 + r() * 7;
    box(-1.5, -1.5, 0, 1.5, 1.5, h, SLOT.DARK, 1);
    for (let i = 0; i < 4; i++) {
      const k = 1 - i / 5;
      const w = 7.5 * k + 1.5;
      const z = h * (0.5 + i * 0.15);
      box(-w, -w, z, w, w, z + 3.2, SLOT.ACCENT, 3 - (i % 2));
    }
  } else if (kind === 1) {
    // SCRUB: a low bush cluster. The middle, and what makes a plain feel walked.
    for (let i = 0; i < 5; i++) {
      const a = r() * 6.283,
        d = r() * 3.5;
      const x = Math.cos(a) * d,
        y = Math.sin(a) * d;
      const s = 1.8 + r() * 1.8;
      box(x - s, y - s, 0, x + s, y + s, s * 1.5 + r(), SLOT.ACCENT, 2);
    }
  } else {
    // TUSSOCK: grass clumps. Nearly nothing, but a verdant plain with bare ground
    // between its bushes looks dead, and this is what fixes that.
    for (let i = 0; i < 7; i++) {
      const a = r() * 6.283,
        d = r() * 4.5;
      const x = Math.cos(a) * d,
        y = Math.sin(a) * d;
      boxYaw(x - 0.8, y - 0.8, 0, x + 0.8, y + 0.8, 1.4 + r() * 1.6, r() * 3.14, SLOT.ACCENT, 3);
    }
  }
}

const FAMILIES = { LUNAR: lunar, BARREN: barren, ICE: ice, SCORCHED: scorched, VERDANT: verdant };

/** Prop kinds per biome, in size order: landmark, middle, clutter. */
export const PROP_KINDS = ['landmark', 'middle', 'clutter'];

/** Every biome that gets props. GAS has no surface to stand on. */
export const PROP_BIOMES = Object.keys(FAMILIES);

/**
 * Build one prop.
 * @param {string} biome  LUNAR | BARREN | ICE | SCORCHED | VERDANT
 * @param {number} kind   0 landmark, 1 middle, 2 clutter
 * @param {number} seed   picks the variation within that kind
 */
export function buildProp(biome, kind, seed = 0) {
  propFaces.length = 0;
  const fam = FAMILIES[biome];
  if (!fam) return propFaces;
  fam(kind, rnd(seed * 7919 + kind * 104729 + 1));
  return propFaces;
}
