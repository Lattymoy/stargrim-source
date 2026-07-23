// ─────────────────────────────────────────────────────────────────────────
// PERF BUDGET CONTRACT (Gate Housekeeping Arc S9) — the fast half.
//
// The heavy prover (test-harness/perf-budgets.mjs) drives real scenario
// loops in a browser and compares __perf against the derived budgets; frame
// timing is noisy, so it stays standalone like parity. THIS gate keeps the
// substrate honest at suite speed: the budget file covers every parity group
// and bucket at sane values, surfaceWorld's profiler still carries the
// buckets the prover reads, the parity page still exposes the live-loop
// primitive, and the prover lifts the page rather than copying it.
// ─────────────────────────────────────────────────────────────────────────
import { readFileSync } from 'fs';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';
import { stripCode, allOf } from '../lib/harness.mjs';
import { GROUPS } from '../lib/parityGroups.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const th = join(root, 'test-harness');
let pass = 0,
  fail = 0;
const ok = (name, fn) => {
  let r = false;
  try {
    r = fn();
  } catch (e) {
    console.log('       ' + e.message);
  }
  console.log(`  ${r ? 'ok  ' : 'FAIL'} ${name}`);
  r ? pass++ : fail++;
};

const BUCKETS = ['terrain', 'blit', 'atmo', 'morph', 'total'];
const file = JSON.parse(readFileSync(join(th, 'baselines', 'perf-budgets.json'), 'utf8'));
const world = stripCode(readFileSync(join(root, 'src', 'space', 'surfaceWorld.js'), 'utf8'));
const parity = readFileSync(join(th, 'surface-parity.mjs'), 'utf8');
const prover = stripCode(readFileSync(join(th, 'perf-budgets.mjs'), 'utf8'));

ok('a budget exists for every parity group and every bucket, at a sane value', () => {
  return allOf(Object.keys(GROUPS), (g) =>
    allOf(BUCKETS, (b) => {
      const v = file.budgets?.[g]?.[b];
      const okv = typeof v === 'number' && v >= 0 && v < 10000;
      if (!okv) console.log(`       ${g}.${b}: ${v}`);
      return okv;
    }),
  );
});

ok('the recorded headroom is the decision-4 shape (Mac adjusts the numbers, not the field)', () => {
  return typeof file.headroom === 'number' && file.headroom >= 1;
});

ok('surfaceWorld still carries every profiler bucket the prover reads', () => {
  return allOf(BUCKETS, (b) => new RegExp(b + '\\s*:\\s*0').test(world)) && /__perf/.test(world);
});

ok('the parity page still exposes the live-loop primitive', () => {
  return /__tick\s*=\s*\{/.test(parity) && /update:.*updateMorph/.test(parity);
});

ok('the prover lifts the page, never copies it (calls __tick, defines no __capture)', () => {
  return /__tick\.render/.test(prover) && !/__capture\s*=/.test(prover);
});

console.log(`perf-budget: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
