// The wreck interaction. Run: node test-harness/tests/wreck-interaction.test.mjs
//
// [[Morph Design]] Q6 splits a site three ways, and the split is the whole point: the
// state you read on approach is a promise about what walking over there is worth. If the
// three branches blur into each other the read stops meaning anything.
//
//   FUNCTIONAL   you take the MACHINE. Nothing to loot.
//   CRITICAL     the chassis is gone, so you recover what it was CARRYING.
//   HUSK         picked over. Salvage only, and the least of it.
import { wreckYield, isLootable, SPILL_MAX } from '../../src/space/wreckYield.js';
import { wreckForCell, WRECK_CELL } from '../../src/space/wreckSites.js';
import { generateMorphSpec } from '../../src/morph/morphgen.js';
import { MATERIAL_BY_TYPE } from '../../src/inventory/materials.js';
import { getItem } from '../../src/inventory/items.js';
import { allOf } from '../lib/harness.mjs';

let pass = 0;
let fail = 0;
function ok(name, fn) {
  let r = false;
  let err = null;
  try {
    r = fn();
  } catch (e) {
    err = e;
  }
  if (r === true) pass++;
  else {
    fail++;
    console.log(`  FAIL ${name}${err ? ' -- ' + err.message : ''}`);
  }
}

const sites = [];
for (let i = 0; i < 90 && sites.length < 500; i++)
  for (let j = 0; j < 90 && sites.length < 500; j++) {
    const s = wreckForCell(i, j, WRECK_CELL, 1);
    if (s) sites.push(s);
  }
const withSpec = sites.map((s) => ({ s, spec: generateMorphSpec(s.morphSeed) }));
const byState = {};
for (const e of withSpec) (byState[e.s.state] ||= []).push(e);
const yieldOf = (e, type = 'barren') => wreckYield(e.s, e.spec, type);

ok('the sample covers all three states', () =>
  ['HUSK', 'CRITICAL', 'FUNCTIONAL'].every((k) => (byState[k] || []).length > 20),
);

// ── the three branches stay distinct ───────────────────────────────────────
ok('a functional find has nothing to loot -- the prize is the machine', () =>
  allOf(byState.FUNCTIONAL, (e) => {
    const y = yieldOf(e);
    return y.stacks.length === 0 && y.spill === 0 && !isLootable(e.s);
  }),
);

ok('a husk never spills cargo -- its hold was emptied long ago', () =>
  allOf(byState.HUSK, (e) => yieldOf(e).spill === 0),
);

ok('a critical wreck does spill', () => {
  const spills = byState.CRITICAL.map((e) => yieldOf(e).spill).filter((n) => n > 0);
  return spills.length > byState.CRITICAL.length * 0.8;
});

ok('a critical wreck is worth more than a husk', () => {
  const qty = (arr) =>
    arr.reduce((t, e) => t + yieldOf(e).stacks.reduce((a, x) => a + x.qty, 0), 0) / arr.length;
  return qty(byState.CRITICAL) > qty(byState.HUSK) * 1.3;
});

// ── the spill is what makes Storage mean something ─────────────────────────
// Q6 makes storage load-bearing; if the spill did not track it, the stat would be
// decorative on exactly the object that is meant to showcase it.
ok("the spill scales with the wrecked machine's Storage", () => {
  const c = byState.CRITICAL.map((e) => ({ st: e.spec.stats.storage, sp: yieldOf(e).spill }));
  const lo = c.filter((x) => x.st < 0.35);
  const hi = c.filter((x) => x.st > 0.65);
  if (lo.length < 5 || hi.length < 5) return false;
  const mean = (a) => a.reduce((t, x) => t + x.sp, 0) / a.length;
  return mean(hi) > mean(lo) * 1.8;
});

ok('a downed Magnum is worth crossing the map for; a Bantam is not', () => {
  const m = byState.CRITICAL.filter((e) => e.spec.cls === 'MAGNUM');
  const b = byState.CRITICAL.filter((e) => e.spec.cls === 'BANTAM');
  if (m.length < 5 || b.length < 5) return false;
  const mean = (a) => a.reduce((t, e) => t + yieldOf(e).spill, 0) / a.length;
  return mean(m) > mean(b) * 1.5;
});

// The body decides WHAT was in the hold, so a wreck cannot be a way around the
// materials ladder -- a rich world's wreck carries the rich material, not a shortcut to
// it from a poor one.
ok("the spilled material is the body's own", () =>
  allOf(['moon', 'barren', 'scorched', 'ice', 'temperate'], (type) =>
    allOf(byState.CRITICAL.slice(0, 40), (e) => {
      const y = yieldOf(e, type);
      return y.spill === 0 || y.materialId === MATERIAL_BY_TYPE[type];
    }),
  ),
);

ok('a body type with no material spills nothing', () =>
  allOf(byState.CRITICAL.slice(0, 40), (e) => yieldOf(e, 'gas_giant').spill === 0),
);

ok('the spill respects its ceiling', () =>
  allOf(byState.CRITICAL, (e) => yieldOf(e).spill <= SPILL_MAX),
);

// ── everything dropped must be a real item ─────────────────────────────────
// A stack of an unregistered id banks silently and shows up as a blank row.
ok('every dropped id is a registered item', () =>
  allOf(withSpec, (e) => yieldOf(e).stacks.every((st) => !!getItem(st.id) && st.qty > 0)),
);

// ── deterministic, like everything else about a site ───────────────────────
ok('the same site offers the same pile every time', () =>
  allOf(withSpec.slice(0, 60), (e) => {
    const a = JSON.stringify(yieldOf(e));
    return a === JSON.stringify(yieldOf(e));
  }),
);

ok('different sites do not all offer the same pile', () => {
  const seen = new Set(byState.CRITICAL.slice(0, 60).map((e) => JSON.stringify(yieldOf(e))));
  return seen.size > 15;
});

// The rare drop has to be rare, or it stops being a reason to look.
ok('the data chip stays rare, and favours the fresher wreck', () => {
  const rate = (arr) =>
    arr.filter((e) => yieldOf(e).stacks.some((x) => x.id === 'data_chip')).length / arr.length;
  const h = rate(byState.HUSK);
  const c = rate(byState.CRITICAL);
  return h < 0.1 && c < 0.25 && c > h;
});

console.log(`wreck-interaction: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
