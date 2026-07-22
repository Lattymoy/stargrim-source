// The prop palette resolver. The atlas is INDICES, not colours, so this module is
// what stands between a baked prop and it being drawn as near-black nonsense.
import {
  paletteForVariant,
  resolveAtlas,
  PropPaletteCache,
  SLOT_COUNT,
  STEP_COUNT,
} from '../../src/space/propPalette.js';
import { BIOME_VARIANTS } from '../../src/space/biomePalettes.js';
import { PROP_BIOMES } from '../../src/space/propModels.js';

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

ok('a palette is built for every variant of every landable biome', () => {
  for (const b of PROP_BIOMES)
    for (const v of BIOME_VARIANTS[b]) {
      const P = paletteForVariant(v);
      if (P.length !== SLOT_COUNT) return false;
      for (const row of P) {
        if (row.length !== STEP_COUNT) return false;
        for (const c of row) if (c.length !== 3 || c.some((q) => q < 0 || q > 255)) return false;
      }
    }
  return true;
});

// The whole promise of indexing: one bake, every world, always the right colour.
ok('different variants of a biome give different colours', () => {
  for (const b of PROP_BIOMES) {
    const vs = BIOME_VARIANTS[b];
    if (vs.length < 2) continue;
    const a = JSON.stringify(paletteForVariant(vs[0]));
    const z = JSON.stringify(paletteForVariant(vs[vs.length - 1]));
    if (a === z) return false;
  }
  return true;
});

// A prop must sit inside its world's tonal range or it looks pasted on.
ok('prop tones come from the variant ramp, not invented', () => {
  const v = BIOME_VARIANTS.BARREN[0];
  const P = paletteForVariant(v);
  const ramp = v.ramp.map((h) => [
    parseInt(h.slice(1, 3), 16),
    parseInt(h.slice(3, 5), 16),
    parseInt(h.slice(5, 7), 16),
  ]);
  const inRamp = (c) => ramp.some((r) => r[0] === c[0] && r[1] === c[1] && r[2] === c[2]);
  // DARK and MID must be drawn entirely from the ground ramp
  return P[0].every(inRamp) && P[1].every(inRamp);
});

// EMIT is what identifies ice and scorched at a glance; it has to out-glow
// everything else on the surface or it stops meaning anything.
ok('EMIT is brighter than every other slot', () => {
  for (const b of PROP_BIOMES) {
    const P = paletteForVariant(BIOME_VARIANTS[b][0]);
    const lum = (c) => c[0] * 0.299 + c[1] * 0.587 + c[2] * 0.114;
    const emitTop = lum(P[4][STEP_COUNT - 1]);
    for (let s = 0; s < 4; s++) if (lum(P[s][STEP_COUNT - 1]) >= emitTop) return false;
  }
  return true;
});

ok('an out-of-range index clamps rather than throwing', () => {
  const P = paletteForVariant(BIOME_VARIANTS.ICE[0]);
  const fakeAtlas = { width: 2, height: 1 };
  const mk = () => ({
    width: 2,
    height: 1,
    getContext: () => ({
      imageSmoothingEnabled: false,
      drawImage() {},
      getImageData: () => ({ data: new Uint8ClampedArray([9, 9, 0, 255, 1, 2, 0, 255]) }),
      putImageData() {},
    }),
  });
  return resolveAtlas(fakeAtlas, P, mk) !== null;
});

ok(
  'a zero-size atlas returns null instead of a broken canvas',
  () =>
    resolveAtlas({ width: 0, height: 0 }, paletteForVariant(BIOME_VARIANTS.ICE[0]), () => null) ===
    null,
);

// An unbounded cache of full atlases is a leak with a friendly name.
ok('the cache is bounded and evicts oldest', () => {
  const c = new PropPaletteCache(3);
  let builds = 0;
  for (const k of ['a', 'b', 'c', 'd', 'e']) c.get(k, () => (builds++, { k }));
  return c.size === 3 && builds === 5;
});

ok('a cache hit does not rebuild', () => {
  const c = new PropPaletteCache(3);
  let builds = 0;
  c.get('x', () => (builds++, { k: 'x' }));
  c.get('x', () => (builds++, { k: 'x' }));
  return builds === 1;
});

ok('recency keeps a reused key alive past its age', () => {
  const c = new PropPaletteCache(2);
  c.get('a', () => ({}));
  c.get('b', () => ({}));
  c.get('a', () => ({})); // refresh a
  c.get('c', () => ({})); // should evict b, not a
  let rebuilt = false;
  c.get('a', () => ((rebuilt = true), {}));
  return !rebuilt;
});

console.log(`prop-palette: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
