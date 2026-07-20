// Per-system materials. The assertions that matter are about SCARCITY: a deposit
// that silently refills, or one that is stored rather than seeded, would look
// identical in a single session and quietly remove the reason to travel.
import {
  depositFor,
  remaining,
  extract,
  MATERIAL_BY_TYPE,
  DEPOSIT_BAND,
} from '../../src/inventory/materials.js';
import { getItem } from '../../src/inventory/items.js';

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

ok('Iso-14 is a real registered item', () => {
  const it = getItem('iso14');
  return !!it && it.stack > 1;
});
ok('barren worlds hold Iso-14', () => MATERIAL_BY_TYPE.barren === 'iso14');
ok('gas giants hold nothing -- no surface to mine', () => depositFor(1, 'b', 'gas_giant') === null);
ok('moons hold Mat-2', () => MATERIAL_BY_TYPE.moon === 'mat2');
ok('Mat-2 is a real registered item', () => {
  const it = getItem('mat2');
  return !!it && it.stack > 1;
});
ok('the two materials do not cross bodies', () => {
  return depositFor(1, 'b', 'barren').id === 'iso14' && depositFor(1, 'b', 'moon').id === 'mat2';
});
ok('Mat-2 deposits stay inside their OWN band', () => {
  const [lo, hi] = DEPOSIT_BAND.mat2;
  for (let i = 0; i < 500; i++) {
    const t = depositFor(i, 'moon_0', 'moon').total;
    if (t < lo || t > hi) return false;
  }
  return true;
});
ok('every landable type except gas giants carries a material', () => {
  const want = ['moon', 'barren', 'scorched', 'ice', 'temperate'];
  return want.every((t) => !!MATERIAL_BY_TYPE[t]) && !MATERIAL_BY_TYPE.gas_giant;
});
ok('all five materials are registered items', () =>
  Object.values(MATERIAL_BY_TYPE).every((m) => {
    const it = getItem(m);
    return !!it && it.kind === 'material' && it.stack > 1;
  }),
);
ok('every material has a band', () =>
  Object.values(MATERIAL_BY_TYPE).every((m) => Array.isArray(DEPOSIT_BAND[m])),
);
ok('THE LADDER: deposit size falls as the body type gets rarer', () => {
  const order = ['mat2', 'iso14', 'fo26', 'dex38', 'mint50'];
  for (let i = 1; i < order.length; i++) {
    const prev = DEPOSIT_BAND[order[i - 1]];
    const cur = DEPOSIT_BAND[order[i]];
    if (cur[0] >= prev[0] || cur[1] >= prev[1]) return false;
  }
  return true;
});
ok('the materials are all distinct', () => {
  const v = Object.values(MATERIAL_BY_TYPE);
  return new Set(v).size === v.length;
});
ok('each body type yields ONLY its own material', () => {
  for (const [t, m] of Object.entries(MATERIAL_BY_TYPE)) {
    if (depositFor(11, 'b', t).id !== m) return false;
  }
  return true;
});
// A body is a moon OR a planet, never both, so the ledger is keyed by
// systemSeed|bodyId without the type. The invariant that MATTERS is that two
// different bodies in the same system are independent.
ok("stripping a moon leaves the system's barren world untouched", () => {
  const g = {};
  for (let i = 0; i < 40; i++) extract(g, 5, 'moon_0', 'moon', 5);
  return (
    remaining(g, 5, 'moon_0', 'moon') === 0 &&
    remaining(g, 5, 'planet_0', 'barren') === depositFor(5, 'planet_0', 'barren').total
  );
});
ok(
  'gas giants hold nothing — they have no surface to mine',
  () => depositFor(1, 'b', 'gas_giant') === null,
);

// seeded, not stored
ok('a body holds the same amount every visit', () => {
  const a = depositFor(4242, 'planet_2', 'barren').total;
  const b = depositFor(4242, 'planet_2', 'barren').total;
  return a === b;
});
ok('different bodies in one system differ', () => {
  const a = depositFor(77, 'planet_0', 'barren').total;
  const b = depositFor(77, 'planet_1', 'barren').total;
  const c = depositFor(77, 'planet_2', 'barren').total;
  return !(a === b && b === c);
});
ok('deposits stay inside the declared band', () => {
  const [lo, hi] = DEPOSIT_BAND.iso14;
  for (let i = 0; i < 500; i++) {
    const t = depositFor(i, 'planet_0', 'barren').total;
    if (t < lo || t > hi) return false;
  }
  return true;
});
ok('the band is actually used, not clustered on one value', () => {
  const seen = new Set();
  for (let i = 0; i < 500; i++) seen.add(depositFor(i, 'planet_0', 'barren').total);
  const [lo, hi] = DEPOSIT_BAND.iso14;
  return seen.size >= (hi - lo + 1) * 0.8;
});

// scarcity
ok('extraction reduces what is left', () => {
  const g = {};
  const before = remaining(g, 5, 'p', 'barren');
  extract(g, 5, 'p', 'barren', 3);
  return remaining(g, 5, 'p', 'barren') === before - 3;
});
ok('a body can be mined out, and STAYS out', () => {
  const g = {};
  for (let i = 0; i < 40; i++) extract(g, 5, 'p', 'barren', 5);
  return remaining(g, 5, 'p', 'barren') === 0 && extract(g, 5, 'p', 'barren', 5).got === 0;
});
ok('you can never take more than is there', () => {
  const g = {};
  const total = depositFor(9, 'p', 'barren').total;
  let got = 0;
  for (let i = 0; i < 50; i++) got += extract(g, 9, 'p', 'barren', 4).got;
  return got === total;
});
ok('mining one body does not drain another', () => {
  const g = {};
  for (let i = 0; i < 40; i++) extract(g, 5, 'p0', 'barren', 5);
  return remaining(g, 5, 'p1', 'barren') === depositFor(5, 'p1', 'barren').total;
});
ok('the same body id in a DIFFERENT system is a different deposit', () => {
  const g = {};
  for (let i = 0; i < 40; i++) extract(g, 5, 'planet_0', 'barren', 5);
  return remaining(g, 6, 'planet_0', 'barren') > 0;
});
ok('the ledger stores only what was taken, not the world', () => {
  const g = {};
  extract(g, 5, 'p', 'barren', 2);
  return Object.keys(g.mined).length === 1 && typeof g.mined[Object.keys(g.mined)[0]] === 'number';
});
ok(
  'extracting from a type with no material is a no-op, not a crash',
  () => extract({}, 1, 'p', 'gas_giant', 5) === null && extract({}, 1, 'p', 'nonsense', 5) === null,
);

console.log(`materials: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
