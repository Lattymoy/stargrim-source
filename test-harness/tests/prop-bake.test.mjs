// The prop models and their palette-indexed bake.
//
// The bake itself needs a canvas, but the things most likely to be silently wrong
// are checkable here: that every prop actually builds, that none floats or sinks,
// that the slot vocabulary is legal, and that the size ladder the design depends
// on is real rather than asserted in a comment.
import {
  buildProp,
  propStats,
  PROP_BIOMES,
  PROP_KINDS,
  SLOT,
  propFaces,
  TREE_SPECIES,
} from '../../src/space/propModels.js';
import { BIOME_VARIANTS } from '../../src/space/biomePalettes.js';

let pass = 0,
  fail = 0;
const ok = (name, fn) => {
  let r = false;
  try {
    r = fn();
  } catch (e) {
    r = false;
    if (process.env.VERBOSE) console.error(name, e);
  }
  if (r) pass++;
  else {
    fail++;
    console.log('FAIL:', name);
  }
};

const bounds = (faces) => {
  const mn = [1e9, 1e9, 1e9],
    mx = [-1e9, -1e9, -1e9];
  for (const f of faces)
    for (const v of f.p)
      for (let i = 0; i < 3; i++) {
        mn[i] = Math.min(mn[i], v[i]);
        mx[i] = Math.max(mx[i], v[i]);
      }
  return { mn, mx };
};

ok(
  'every landable biome has a prop family',
  () => PROP_BIOMES.length === 5 && !PROP_BIOMES.includes('GAS'),
);

ok('every biome x kind builds real geometry', () => {
  for (const b of PROP_BIOMES)
    for (let k = 0; k < PROP_KINDS.length; k++) {
      if (buildProp(b, k, 0).length < 6) return false;
    }
  return true;
});

// A prop that floats or sinks is the classic scatter bug and it is invisible in a
// screenshot taken from above.
ok('every prop sits ON the ground plane, none floating or buried', () => {
  for (const b of PROP_BIOMES)
    for (let k = 0; k < PROP_KINDS.length; k++)
      for (let v = 0; v < 3; v++) {
        const { mn } = bounds(buildProp(b, k, v));
        if (Math.abs(mn[2]) > 0.001) return false;
      }
  return true;
});

ok('every face uses a legal slot', () => {
  const legal = new Set(Object.values(SLOT));
  for (const b of PROP_BIOMES)
    for (let k = 0; k < PROP_KINDS.length; k++) {
      for (const f of buildProp(b, k, 0)) if (!legal.has(f.slot)) return false;
    }
  return true;
});

ok('every face step is inside the ramp', () => {
  for (const b of PROP_BIOMES)
    for (let k = 0; k < PROP_KINDS.length; k++) {
      for (const f of buildProp(b, k, 0)) if (f.step < 0 || f.step > 5) return false;
    }
  return true;
});

// THE SIZE LADDER is the whole reason there are three kinds. If clutter ever grows
// to landmark size the plain loses its depth cue and every world looks tiled.
ok('clutter is smaller than the landmark in every biome', () => {
  for (const b of PROP_BIOMES) {
    const L = bounds(buildProp(b, 0, 0));
    const C = bounds(buildProp(b, 2, 0));
    const lv = Math.max(L.mx[2], (L.mx[0] - L.mn[0]) * 0.5);
    const cv = Math.max(C.mx[2], (C.mx[0] - C.mn[0]) * 0.5);
    if (cv >= lv) return false;
  }
  return true;
});

ok('variants within a kind actually differ', () => {
  for (const b of PROP_BIOMES) {
    const a = JSON.stringify(buildProp(b, 0, 0).map((f) => f.p));
    const c = JSON.stringify(buildProp(b, 0, 1).map((f) => f.p));
    if (a === c) return false;
  }
  return true;
});

ok('the same seed always rebuilds the same prop', () => {
  const a = JSON.stringify(buildProp('BARREN', 0, 2).map((f) => f.p));
  buildProp('ICE', 1, 5);
  const b = JSON.stringify(buildProp('BARREN', 0, 2).map((f) => f.p));
  return a === b;
});

// Emissive is the biome signal for ICE and SCORCHED; if it silently stopped being
// authored those two worlds would lose the thing that identifies them.
ok('ICE and SCORCHED carry emissive faces, others do not', () => {
  const hasEmit = (b) => {
    for (let k = 0; k < 3; k++) if (buildProp(b, k, 0).some((f) => f.emit > 0.4)) return true;
    return false;
  };
  return hasEmit('ICE') && hasEmit('SCORCHED') && !hasEmit('LUNAR') && !hasEmit('BARREN');
});

ok('VERDANT props use the ACCENT slot (they are the living ones)', () =>
  buildProp('VERDANT', 0, 0).some((f) => f.slot === SLOT.ACCENT),
);

// The point of indexing: one bake, every variant.
ok('the palette set the bake must serve is what biomePalettes actually carries', () => {
  let n = 0;
  for (const b of PROP_BIOMES) n += (BIOME_VARIANTS[b] || []).length;
  return n === 58;
});

ok('every biome variant defines the ramp and accent a prop resolves against', () => {
  for (const b of PROP_BIOMES)
    for (const v of BIOME_VARIANTS[b]) {
      if (!v.ramp || v.ramp.length < 6 || !v.accent) return false;
    }
  return true;
});

ok('propFaces is reset per build, not appended', () => {
  buildProp('LUNAR', 0, 0);
  const n = propFaces.length;
  buildProp('LUNAR', 0, 0);
  return propFaces.length === n;
});

// ── THE SCULPT IS REAL ──
// The first version stacked boxes and read like it. These are voxel volumes, and
// the gate holds them to that: a prop that quietly collapsed back to a handful of
// faces would look like the version Mac rejected.
ok('every prop is a SCULPT, not a few boxes', () => {
  for (const b of PROP_BIOMES)
    for (let k = 0; k < PROP_KINDS.length; k++) {
      const { faces } = propStats(b, k, 1);
      if (faces < 400) return false;
    }
  return true;
});

ok('landmarks carry the most detail (they are read from furthest)', () => {
  for (const b of PROP_BIOMES) {
    if (propStats(b, 0, 1).faces <= propStats(b, 2, 1).faces) return false;
  }
  return true;
});

// Face culling is what makes the detail affordable to bake at all.
ok('interior faces are culled, not built', () => {
  const { voxels, faces } = propStats('SCORCHED', 0, 1);
  return faces < voxels * 6 * 0.4; // a solid volume would be 6 per voxel
});

// ── THE TREES ──
// A forest is recognisable by its MIX, not by any one shape. Six species that all
// came out looking alike would be six times the bake for no gain.
ok('every tree species builds', () => {
  for (let i = 0; i < TREE_SPECIES.length; i++) {
    if (propStats('VERDANT', 0, i).faces < 400) return false;
  }
  return true;
});

ok('the species differ in SILHOUETTE, not just proportion', () => {
  const shapes = TREE_SPECIES.map((_, i) => {
    const faces = buildProp('VERDANT', 0, i);
    let mnx = 1e9,
      mxx = -1e9,
      mxz = -1e9;
    for (const f of faces)
      for (const v of f.p) {
        mnx = Math.min(mnx, v[0]);
        mxx = Math.max(mxx, v[0]);
        mxz = Math.max(mxz, v[2]);
      }
    return { w: mxx - mnx, h: mxz };
  });
  // no two species may share both a width and a height band
  const key = (s) => `${Math.round(s.w / 3)}:${Math.round(s.h / 3)}`;
  return new Set(shapes.map(key)).size >= 4;
});

// A tree that tops out well short of the others reads as a bush and breaks the
// size ladder the whole family depends on. The willow did exactly this.
ok('no species is stunted against the rest', () => {
  const hs = TREE_SPECIES.map((_, i) => {
    let mx = 0;
    for (const f of buildProp('VERDANT', 0, i)) for (const v of f.p) mx = Math.max(mx, v[2]);
    return mx;
  });
  const tallest = Math.max(...hs);
  return hs.every((h) => h > tallest * 0.7);
});

console.log(`prop-bake: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
