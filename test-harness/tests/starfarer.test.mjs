// Starfarer core (pure). Determinism, the LIVE record shape (the three Grade
// stats + the weapon), the vestige shed, and sanitize idempotency. The
// six-stat pipeline, marks and the blood-mark spiral retired 2026-07-24
// ([[Vestige Retirement Arc]]). See docs/bible/03-Systems/Starfarers.md.

import { generate, sanitizeStarfarer, GRADES, PERSONALITIES } from '../../src/starfarer/index.js';
import { gradeValue, CREW_WEAPON_CLASSES } from '../../src/grade/ladder.js';
import { harness } from '../lib/harness.mjs';

const t = harness('starfarer');
const ok = (n, c) => t.assert(typeof c === 'function' ? c() : c, n);

const clone = (x) => JSON.parse(JSON.stringify(x));
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// ── determinism ──
ok('same seed -> identical starfarer', () => eq(generate(12345), generate(12345)));
ok(
  'generate is pure: no runtime timestamp (recruitedAt is roster-stamped)',
  () => generate(1).recruitedAt === undefined,
);
ok('different seeds differ', () => !eq(generate(1), generate(2)));

// sequential seeds must NOT collapse (the avalanche-mix guard) — expect variety
ok('sequential seeds diverge (names)', () => {
  const names = new Set();
  for (let i = 0; i < 40; i++) names.add(generate(i).name + generate(i).grade);
  return names.size >= 25; // healthy spread, not all-identical
});

// ── structure sweep ──
// Re-anchored (Vestige Retirement Arc S2): the six stats and marks are
// retired, so the sweep asserts the LIVE record -- the three Grade stats, a
// valid weapon, and NO vestige shape anywhere in 5000 seeds.
ok('sweep: valid structure, live stats, no vestige fields', () => {
  for (let i = 0; i < 5000; i++) {
    const s = generate(i * 7 + 1);
    if (!GRADES[s.grade]) return false;
    if (!PERSONALITIES.find((p) => p.id === s.personality.id)) return false;
    if (s.prof !== gradeValue(s.grade) || s.hitpoints !== gradeValue(s.grade)) return false;
    if (!Number.isFinite(s.speedPct) || s.speedPct <= 0) return false;
    if (!s.weapon || !CREW_WEAPON_CLASSES.includes(s.weapon.cls)) return false;
    for (const dead of ['marks', 'uniqueMark', 'baseStats', 'bloodMark']) {
      if (dead in s) return false;
    }
    if ('stats' in s.personality) return false;
  }
  return true;
});

// no equipment / appearance leaked into the port
ok('no deferred fields generated', () => {
  const s = generate(99);
  return s.equipment === undefined && s.appearance === undefined && s.backpack === undefined;
});

// ── grade pool forcing ──
ok('gradePool forces grade', () => {
  for (let i = 0; i < 50; i++) {
    if (generate(i, { gradePool: ['S'] }).grade !== 'S') return false;
  }
  return true;
});

// ── stat pipeline ──
// ── mark flags ──
// ── squad auras (data-only) ──
// ── sanitize: garbage in -> valid out ──
ok('sanitize coerces the grade + personality and SHEDS every vestige field', () => {
  const junk = {
    seed: 1,
    grade: 'Z',
    personality: { id: 'nonexistent', stats: { meta: 99, hlth: 5 } },
    marks: [{ id: 'quick_hands' }, { id: 'ironclad' }],
    uniqueMark: { id: 'bogus' },
    baseStats: { hlth: 3 },
    bloodMark: { type: 'shattered' },
    bloodMarksRecovered: 4,
  };
  const s = sanitizeStarfarer(junk);
  if (!GRADES[s.grade]) return false;
  if (!PERSONALITIES.find((p) => p.id === s.personality.id)) return false;
  // the retired shapes are DELETED, not nulled -- a legacy save comes back clean
  for (const dead of ['marks', 'uniqueMark', 'baseStats', 'bloodMark', 'bloodMarksRecovered']) {
    if (dead in s) return false;
  }
  if ('stats' in s.personality) return false;
  return s.prof === gradeValue(s.grade) && !!s.weapon;
});

// ── sanitize enforces generate's invariants (regression: deep-audit findings) ──
// ── sanitize idempotency: 10,000-op stress ──
ok('sanitize idempotent over 10k random mutations', () => {
  // seeded harness RNG (reproducible)
  let st = 0x9e3779b9 >>> 0;
  const rnd = () => {
    st = (Math.imul(st, 1664525) + 1013904223) >>> 0;
    return st / 4294967296;
  };
  const pick = (a) => a[Math.floor(rnd() * a.length)];
  const grades = Object.keys(GRADES);
  const persIds = PERSONALITIES.map((p) => p.id);

  for (let i = 0; i < 10000; i++) {
    const s = generate(i);
    // apply a few random mutations, some invalid on purpose
    const ops = 1 + Math.floor(rnd() * 5);
    for (let o = 0; o < ops; o++) {
      const op = Math.floor(rnd() * 8);
      if (op === 0) s.grade = pick([...grades, 'Z', '', null]);
      // a legacy record still carrying the retired shapes is fair fuzz input:
      // sanitize must shed them and stay idempotent doing it
      else if (op === 1)
        s.personality = { id: pick([...persIds, 'ghost']), stats: { hlth: 5, meta: 9 } };
      else if (op === 5) s.marks = [{ id: 'quick_hands' }, { id: 'ironclad' }];
      else if (op === 6) s.alive = pick([true, false, 'maybe', undefined]);
      else if (op === 7) delete s.id;
    }
    const s1 = sanitizeStarfarer(clone(s));
    const s2 = sanitizeStarfarer(clone(s1));
    if (!eq(s1, s2)) {
      console.error('  idempotency break at i=', i);
      return false;
    }
    // s1 must itself be VALID, not merely stable
    if (!GRADES[s1.grade]) return false;
    if (s1.prof !== gradeValue(s1.grade) || !s1.weapon) return false;
    for (const dead of ['marks', 'uniqueMark', 'baseStats', 'bloodMark']) {
      if (dead in s1) return false; // the shed must survive the fuzz
    }
  }
  return true;
});

// ── report ──
t.done();
