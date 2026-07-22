// Prop placement rules. A tree standing in a river is the most obvious placement
// error there is, so the water rule in particular is gated hard.
import {
  propsNear,
  propFits,
  propForCell,
  SCATTER_CELL,
  SCATTER_CHANCE,
  MAX_SLOPE,
  ROCK_BIOMES,
} from '../../src/space/propScatter.js';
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

const flat = () => 20;
const lake = (x, y) => (Math.hypot(x, y) < 400 ? -20 : 20);
const cliff = (x) => (x > 0 ? x * 0.9 : 0);

// ── MAC'S RULE ──
ok('nothing living stands in water, at any depth', () => {
  for (const b of PROP_BIOMES) {
    if (ROCK_BIOMES.has(b)) continue;
    for (let d = 1; d < 60; d++) {
      const env = { groundH: () => -d, waterLevel: 0, biome: b };
      if (propFits({ x: 0, y: 0 }, env)) return false;
    }
  }
  return true;
});

ok('rock structures MAY stand in shallow water', () => {
  const env = { groundH: () => -3, waterLevel: 0, biome: 'BARREN' };
  return propFits({ x: 0, y: 0 }, env);
});

ok('rock does NOT stand in deep water', () => {
  const env = { groundH: () => -40, waterLevel: 0, biome: 'BARREN' };
  return !propFits({ x: 0, y: 0 }, env);
});

ok('a world with no water places props at any height', () => {
  const env = { groundH: () => -500, waterLevel: null, biome: 'VERDANT' };
  return propFits({ x: 0, y: 0 }, env);
});

// ── SLOPE ──
ok('nothing stands on a cliff', () => {
  for (const b of PROP_BIOMES) {
    const env = { groundH: cliff, waterLevel: null, biome: b };
    if (propFits({ x: 500, y: 0 }, env)) return false;
  }
  return true;
});

ok('rock tolerates more slope than living things', () => {
  // slope is measured across a 12-unit cross, so gradient * 12 is what the
  // thresholds see: 0.2 -> 2.4, which sits between living (1.7) and rock (3.4)
  const g = (x) => x * 0.2;
  const rockEnv = { groundH: g, waterLevel: null, biome: 'BARREN' };
  const liveEnv = { groundH: g, waterLevel: null, biome: 'VERDANT' };
  return propFits({ x: 0, y: 0 }, rockEnv) && !propFits({ x: 0, y: 0 }, liveEnv);
});

ok('slope is sampled on both axes, so a ridge is rejected', () => {
  // flat along x, steep along y — a single-axis test would wrongly accept this
  const g = (x, y) => y * 0.9;
  const env = { groundH: g, waterLevel: null, biome: 'VERDANT' };
  return !propFits({ x: 0, y: 0 }, env);
});

ok('MAX_SLOPE actually separates rock from living', () => MAX_SLOPE.rock > MAX_SLOPE.living);

// ── LATTICE ──
ok('the same cell always yields the same prop', () => {
  const a = propForCell(3, -7, 'middle', 99, 6);
  const b = propForCell(3, -7, 'middle', 99, 6);
  return JSON.stringify(a) === JSON.stringify(b);
});

ok('a different seed yields a different world', () => {
  let same = 0,
    n = 0;
  for (let i = 0; i < 200; i++) {
    const a = propForCell(i, 0, 'clutter', 1, 6);
    const b = propForCell(i, 0, 'clutter', 2, 6);
    n++;
    if (JSON.stringify(a) === JSON.stringify(b)) same++;
  }
  return same < n * 0.6;
});

ok('props stay inside their own cell', () => {
  for (let i = 0; i < 300; i++) {
    for (const kind of ['landmark', 'middle', 'clutter']) {
      const p = propForCell(i, i * 3, kind, 7, 6);
      if (!p) continue;
      const cs = SCATTER_CELL[kind];
      if (p.x < i * cs || p.x > (i + 1) * cs) return false;
    }
  }
  return true;
});

ok('variant and yaw are always in range', () => {
  for (let i = 0; i < 400; i++) {
    const p = propForCell(i, -i, 'landmark', 5, 6);
    if (!p) continue;
    if (p.variant < 0 || p.variant > 5) return false;
    if (p.yaw < 0 || p.yaw > 7) return false;
  }
  return true;
});

// ── DENSITY ──
// The size ladder only works if the rare thing is actually rare.
ok('landmarks are sparser than clutter', () => {
  const env = { groundH: flat, waterLevel: null, biome: 'BARREN' };
  const got = propsNear(0, 0, 42, env, { landmark: 3, middle: 3, clutter: 3 }, {});
  const n = (k) => got.filter((p) => p.kind === k).length;
  return n('landmark') < n('clutter');
});

ok('a lake removes living props from the middle of the view', () => {
  const dry = { groundH: flat, waterLevel: 0, biome: 'VERDANT' };
  const wet = { groundH: lake, waterLevel: 0, biome: 'VERDANT' };
  const a = propsNear(0, 0, 8, dry, {}, {});
  const b = propsNear(0, 0, 8, wet, {}, {});
  return b.length < a.length;
});

ok('results come back sorted far to near for depth drawing', () => {
  const env = { groundH: flat, waterLevel: null, biome: 'LUNAR' };
  const got = propsNear(0, 0, 3, env, {}, {});
  for (let i = 1; i < got.length; i++) if (got[i].y < got[i - 1].y) return false;
  return true;
});

ok('every kind has a cell size and a chance', () =>
  ['landmark', 'middle', 'clutter'].every((k) => SCATTER_CELL[k] > 0 && SCATTER_CHANCE[k] > 0),
);

console.log(`prop-scatter: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
