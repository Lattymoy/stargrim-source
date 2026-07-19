// Crew upkeep — crew cost GLINT and leave when unpaid (Station Arc).
// The assertions that matter are the ones about LOSS: a settlement that never
// fires, or that quietly keeps everyone, would pass a naive test and gut the
// mechanic. Each one is written so it fails if the rule stops biting.
import { generate } from '../../src/starfarer/generator.js';
import {
  isDue,
  payrollDue,
  settlePayroll,
  applySettlement,
  glintPerSystem,
  systemsSincePaid,
} from '../../src/starfarer/wages.js';

let pass = 0,
  fail = 0;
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
const mk = (over = {}) => ({ ...generate(4242), ...over });

// ── the seeded record carries both factors, in band ──
ok('wageGlint sits in 15..100 and payEvery in 1..4, across many seeds', () => {
  for (let i = 0; i < 800; i++) {
    const s = generate(i * 31 + 7);
    if (!(s.wageGlint >= 15 && s.wageGlint <= 100)) return false;
    if (!(s.payEvery >= 1 && s.payEvery <= 4)) return false;
  }
  return true;
});
ok('wage scales with grade (an S costs more than an E)', () => {
  const by = {};
  for (let i = 0; i < 4000; i++) {
    const s = generate(1000 + i * 13);
    (by[s.grade] = by[s.grade] || []).push(s.wageGlint);
  }
  const avg = (a) => a.reduce((x, y) => x + y, 0) / a.length;
  return avg(by.S) > avg(by.A) && avg(by.A) > avg(by.C) && avg(by.C) > avg(by.E);
});
ok('same seed is the same person at the same price', () => {
  const a = generate(99),
    b = generate(99);
  return a.wageGlint === b.wageGlint && a.payEvery === b.payEvery;
});

// ── the clock is SYSTEMS VISITED ──
ok('nothing is due before payEvery systems have passed', () => {
  const s = mk({ payEvery: 3, lastPaidAt: 10 });
  return !isDue(s, 11) && !isDue(s, 12) && isDue(s, 13);
});
ok('a never-paid hire counts from the systems count at hire, not from zero', () => {
  const s = mk({ payEvery: 2, lastPaidAt: null });
  return systemsSincePaid(s, 40) === 40 && isDue(s, 40);
});
ok('the dead are never billed', () => {
  const s = mk({ payEvery: 1, lastPaidAt: 0, alive: false });
  return !isDue(s, 99);
});

// ── the rule BITES: short purse loses people ──
ok('a full purse pays everyone and loses nobody', () => {
  const crew = [
    mk({ id: 'a', wageGlint: 40, payEvery: 1, lastPaidAt: 0 }),
    mk({ id: 'b', wageGlint: 60, payEvery: 1, lastPaidAt: 0 }),
  ];
  const st = settlePayroll(crew, 1, 500);
  return st.paid.length === 2 && st.departed.length === 0 && st.spent === 100;
});
ok('an EMPTY purse loses everyone who was due — the mechanic actually fires', () => {
  const crew = [
    mk({ id: 'a', wageGlint: 40, payEvery: 1, lastPaidAt: 0 }),
    mk({ id: 'b', wageGlint: 60, payEvery: 1, lastPaidAt: 0 }),
  ];
  const st = settlePayroll(crew, 1, 0);
  return st.departed.length === 2 && st.paid.length === 0 && st.spent === 0 && st.shortfall === 100;
});
ok('a partial purse keeps the CHEAPEST and loses the dearest', () => {
  const crew = [
    mk({ id: 'dear', wageGlint: 90, payEvery: 1, lastPaidAt: 0 }),
    mk({ id: 'mid', wageGlint: 50, payEvery: 1, lastPaidAt: 0 }),
    mk({ id: 'cheap', wageGlint: 20, payEvery: 1, lastPaidAt: 0 }),
  ];
  const st = settlePayroll(crew, 1, 70);
  return (
    st.paid.length === 2 &&
    st.paid.every((s) => s.id !== 'dear') &&
    st.departed.length === 1 &&
    st.departed[0].id === 'dear' &&
    st.spent === 70
  );
});
ok('crew not yet due are untouched by a settlement', () => {
  const crew = [
    mk({ id: 'due', wageGlint: 30, payEvery: 1, lastPaidAt: 0 }),
    mk({ id: 'notyet', wageGlint: 30, payEvery: 4, lastPaidAt: 0 }),
  ];
  const st = settlePayroll(crew, 1, 0);
  return st.departed.length === 1 && st.departed[0].id === 'due';
});

// ── applying it ──
ok('applying a settlement removes the departed and stamps the paid', () => {
  const crew = [
    mk({ id: 'a', wageGlint: 20, payEvery: 1, lastPaidAt: 0 }),
    mk({ id: 'b', wageGlint: 90, payEvery: 1, lastPaidAt: 0 }),
  ];
  const slice = { starfarers: crew, activeId: 'b' };
  const st = settlePayroll(crew, 5, 20);
  const out = applySettlement(slice, st, 5);
  return (
    out.starfarers.length === 1 &&
    out.starfarers[0].id === 'a' &&
    out.starfarers[0].lastPaidAt === 5 &&
    out.activeId === null // the active crew walked out; cannot stay active
  );
});
ok('applySettlement does not mutate the slice it was given', () => {
  const crew = [mk({ id: 'a', wageGlint: 90, payEvery: 1, lastPaidAt: 0 })];
  const slice = { starfarers: crew, activeId: 'a' };
  settlePayroll(crew, 5, 0);
  applySettlement(slice, settlePayroll(crew, 5, 0), 5);
  return slice.starfarers.length === 1 && slice.activeId === 'a' && crew[0].lastPaidAt === 0;
});
ok('paying then travelling on brings the SAME crew due again', () => {
  let slice = {
    starfarers: [mk({ id: 'a', wageGlint: 30, payEvery: 2, lastPaidAt: null })],
    activeId: 'a',
  };
  slice = applySettlement(slice, settlePayroll(slice.starfarers, 2, 100), 2);
  if (isDue(slice.starfarers[0], 3)) return false; // just paid
  return isDue(slice.starfarers[0], 4); // two more systems on
});

// ── the comparison number ──
ok('glintPerSystem collapses the two factors onto one rate', () => {
  const crew = [
    mk({ wageGlint: 100, payEvery: 4, alive: true }),
    mk({ wageGlint: 20, payEvery: 1, alive: true }),
  ];
  return Math.abs(glintPerSystem(crew) - 45) < 1e-9; // 25 + 20
});
ok('a dear-but-rare hand can cost LESS per system than a cheap-but-frequent one', () => {
  const dear = glintPerSystem([mk({ wageGlint: 100, payEvery: 4, alive: true })]);
  const cheap = glintPerSystem([mk({ wageGlint: 40, payEvery: 1, alive: true })]);
  return dear < cheap;
});
ok(
  'the dead cost nothing',
  () => glintPerSystem([mk({ wageGlint: 90, payEvery: 1, alive: false })]) === 0,
);

console.log(`crew-wages: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
