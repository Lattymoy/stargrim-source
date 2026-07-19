// surface-world harness — proves the ported height pipeline (surfaceWorld.js layer 1)
// is deterministic, finite, correctly biome-gated, and produces each biome's
// characteristic relief. Run: node test-harness/tests/surface-world.test.mjs
import { createSurface, elevAt, BIOME_FEATURE } from '../../src/space/surfaceWorld.js';
// elevAt/roverGroundH live in terrainKernel.js since the Step C extraction; the aux
// side-channels (riverLava/riverSpill/contElev/lavaSpill) are filled by out-param,
// not by an accessor on the createSurface handle.
import { roverGroundH } from '../../src/space/terrainKernel.js';

let pass = 0;
let fail = 0;
function ok(name, fn) {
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
}

// sample elevAt over a wide grid (after the active biome is configured)
function sample(step = 50, n = 90) {
  const zs = [];
  for (let i = 0; i < n; i++)
    for (let j = 0; j < n; j++) zs.push(elevAt(i * step + 0.5, j * step + 0.5));
  return zs;
}
const finite = (zs) => zs.every((z) => Number.isFinite(z));
const range = (zs) => Math.max(...zs) - Math.min(...zs);

// ── biome -> feature mapping ──
ok('createSurface maps each biome to its terrain feature', () => {
  const map = {
    LUNAR: 'craters',
    BARREN: 'peaks',
    ICE: 'ice',
    SCORCHED: 'lava',
    VERDANT: 'temperate',
  };
  return Object.entries(map).every(([b, f]) => createSurface(b, null).feature === f);
});
ok('unknown biome falls back to craters', () => createSurface('NOPE', null).feature === 'craters');
ok('BIOME_FEATURE is exported with the five biomes', () => Object.keys(BIOME_FEATURE).length === 5);

// ── determinism: identical inputs always yield identical height ──
ok('elevAt is deterministic for a fixed biome', () => {
  createSurface('LUNAR', null);
  return elevAt(1234.5, -678.25) === elevAt(1234.5, -678.25);
});
ok('reconfiguring biomes is clean (re-select restores the same field)', () => {
  createSurface('BARREN', null);
  const a = elevAt(2000.5, 2000.5);
  createSurface('LUNAR', null); // switch away
  elevAt(2000.5, 2000.5);
  createSurface('BARREN', null); // switch back
  return elevAt(2000.5, 2000.5) === a;
});

// ── finiteness across every biome (no NaN/Infinity anywhere on the grid) ──
for (const b of ['LUNAR', 'BARREN', 'ICE', 'SCORCHED', 'VERDANT']) {
  ok(`elevAt is finite everywhere on ${b}`, () => {
    createSurface(b, null);
    return finite(sample());
  });
}

// ── characteristic relief per biome ──
ok('BARREN has dramatic relief (peaks + pits)', () => {
  createSurface('BARREN', null);
  return range(sample()) > 60; // PEAK_H 64 / PIT_D 56 — a wide grid hits a range and a pit
});
ok('LUNAR carves crater bowls below the plain', () => {
  createSurface('LUNAR', null);
  return Math.min(...sample()) < -4; // bowl depths 5-16
});
ok('ICE is comparatively flat (a fractured sheet, not mountains)', () => {
  createSurface('ICE', null);
  const ice = range(sample());
  createSurface('BARREN', null);
  return ice < range(sample()); // ice sheet far flatter than barren peaks
});
ok('VERDANT varies and sets continental elevation', () => {
  createSurface('VERDANT', null);
  const zs = sample();
  const aux = { riverLava: 0, riverSpill: 0, lavaSpill: 0, contElev: NaN };
  roverGroundH(3000.5, 3000.5, aux);
  return range(zs) > 20 && Number.isFinite(aux.contElev);
});
ok('SCORCHED lava river sets shade signals in [0,1]', () => {
  createSurface('SCORCHED', null);
  const aux = { riverLava: 0, riverSpill: 0, lavaSpill: 0, contElev: 0 };
  let sawLava = false;
  // sweep a long line — fbm crosses its 0.5 contour (the river centreline) many times over
  // 40k world units, so a river band is reliably crossed (rivers are sparse, RVF = 0.0016).
  for (let x = 0; x < 40000; x += 8) {
    roverGroundH(x + 0.5, 1000.5, aux);
    if (aux.riverLava < 0 || aux.riverLava > 1 || aux.riverSpill < 0 || aux.riverSpill > 1)
      return false;
    if (aux.riverLava > 0 || aux.riverSpill > 0) sawLava = true;
  }
  return sawLava;
});

// ── features actually differ (gating is real, not a no-op) ──
ok('different biomes produce different terrain at the same point', () => {
  createSurface('LUNAR', null);
  const lunar = elevAt(1500.5, 1500.5);
  createSurface('VERDANT', null);
  return elevAt(1500.5, 1500.5) !== lunar;
});

console.log(`surface-world: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
