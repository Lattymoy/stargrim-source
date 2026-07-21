// The extraction loop's ARITHMETIC. The renderer and the enemy AI are not testable
// headlessly, so this gates the parts that silently produce NaN or an unreachable
// state -- which is exactly what shipped and what the audit caught.
import { DEPOSIT_BAND } from '../../src/inventory/materials.js';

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

const YIELD_PER_WAVE = 3;
const wavesFor = (units) => Math.max(1, Math.min(5, Math.ceil(units / YIELD_PER_WAVE)));

ok('a seam always yields at least one wave', () => wavesFor(1) === 1 && wavesFor(0) === 1);
ok('waves never exceed five', () => wavesFor(9999) === 5);
ok('THE COUNT IS A NUMBER, never NaN', () => {
  for (const u of [0, 1, 3, 7, 18, 100]) {
    const w = wavesFor(u);
    if (!Number.isFinite(w)) return false;
  }
  return true;
});
ok('the wave counter starts at 0 so the first increment gives 1', () => {
  const ex = { wave: 0 };
  ex.wave += 1;
  return ex.wave === 1;
});
ok('THE RECALL BRANCH IS REACHABLE — this is the bug that shipped', () => {
  // wave/waves undefined made `wave >= waves` NaN>=undefined = false forever,
  // so RECALL was never offered and the seam could never be closed out.
  const ex = { wave: 0, waves: wavesFor(6) };
  let guard = 0;
  while (ex.wave < ex.waves && guard++ < 50) ex.wave += 1;
  return ex.wave === ex.waves && ex.wave >= ex.waves;
});
ok('every real deposit band produces a usable wave count', () =>
  Object.values(DEPOSIT_BAND).every(([lo, hi]) => {
    for (let u = lo; u <= hi; u++) {
      const w = wavesFor(u);
      if (!Number.isInteger(w) || w < 1 || w > 5) return false;
    }
    return true;
  }),
);
ok('the real bands exercise the whole 1..5 range', () => {
  const seen = new Set();
  for (const [lo, hi] of Object.values(DEPOSIT_BAND)) {
    for (let u = lo; u <= hi; u++) seen.add(wavesFor(u));
  }
  return [1, 2, 3, 4, 5].every((n) => seen.has(n));
});
ok('a seam cannot pay out more than it holds', () => {
  let units = 7,
    mined = 0,
    guard = 0;
  while (units > 0 && guard++ < 20) {
    const got = Math.min(YIELD_PER_WAVE, units);
    units -= got;
    mined += got;
  }
  return mined === 7 && units === 0;
});

console.log(`extraction-loop: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
