// Starfarer core (pure). Determinism, the six-stat pipeline, mark integrity,
// the blood-mark permadeath spiral, squad auras, and sanitize idempotency.
// See docs/bible/03-Systems/Starfarers.md. Adapted from vestige-gps.

import {
  generate,
  getComputedStats,
  getMarkEffects,
  getMarkFlags,
  getSquadBonuses,
  applyBloodMark,
  rollDeathBloodMark,
  clearBloodMarkWithConsumable,
  sanitizeStarfarer,
  STAT_KEYS,
  GRADES,
  PERSONALITIES,
  MARKS_BORN,
  MARKS_UNIQUE,
  MARKS_BLOOD,
  MARK_CAP,
} from '../../src/starfarer/index.js';

let pass = 0;
let fail = 0;
const ok = (n, c) => {
  if (typeof c === 'function') c = c();
  if (c) pass++;
  else {
    fail++;
    console.error('FAIL:', n);
  }
};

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
ok('sweep: valid structure + finite stats', () => {
  for (let i = 0; i < 5000; i++) {
    const s = generate(i * 7 + 1);
    if (!GRADES[s.grade]) return false;
    if (!PERSONALITIES.find((p) => p.id === s.personality.id)) return false;
    // marks: no dupes, valid ids, count within grade range
    const ids = s.marks.map((m) => m.id);
    if (new Set(ids).size !== ids.length) return false;
    if (ids.some((id) => !MARKS_BORN[id])) return false;
    const [lo, hi] = GRADES[s.grade].bornMarks;
    if (s.marks.length < lo || s.marks.length > hi) return false;
    if (s.uniqueMark && !MARKS_UNIQUE[s.uniqueMark.id]) return false;
    const cs = getComputedStats(s);
    for (const k of STAT_KEYS) {
      if (!Number.isFinite(cs[k]) || cs[k] < 0 || cs[k] > 400) return false;
    }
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
ok('computed = base + personality + marks', () => {
  const s = generate(4242);
  const gd = GRADES[s.grade];
  const ps = s.personality.stats || {};
  const fx = getMarkEffects(s);
  const cs = getComputedStats(s);
  for (const k of STAT_KEYS) {
    if (cs[k] !== gd.base + (ps[k] || 0) + fx[k]) return false;
  }
  return true;
});

ok('a +stat born mark raises that stat by its effect', () => {
  // craft a clean survivor with only Ironclad (+15 hlth)
  const s = generate(7);
  s.marks = [{ id: 'ironclad', ...MARKS_BORN.ironclad, origin: 'born' }];
  s.uniqueMark = null;
  s.bloodMark = null;
  const gd = GRADES[s.grade];
  const ps = s.personality.stats || {};
  return getComputedStats(s).hlth === gd.base + (ps.hlth || 0) + 15;
});

ok('null survivor -> default-grade block', () => {
  const cs = getComputedStats(null);
  return STAT_KEYS.every((k) => cs[k] === GRADES.C.base);
});

// ── mark flags ──
ok('mark flags aggregate (lootFind)', () => {
  const s = generate(8);
  s.marks = [{ id: 'scavenger', ...MARKS_BORN.scavenger, origin: 'born' }];
  return Math.abs(getMarkFlags(s).lootFind - 0.15) < 1e-9;
});

// ── blood-mark spiral ──
ok('applyBloodMark sets slot + disables a born mark', () => {
  const s = generate(31);
  // ensure at least one born mark to disable
  s.marks = [
    { id: 'ironclad', ...MARKS_BORN.ironclad, origin: 'born' },
    { id: 'deadeye', ...MARKS_BORN.deadeye, origin: 'born' },
  ];
  s.uniqueMark = null;
  s.bloodMark = null;
  const before = getComputedStats(s);
  const bm = applyBloodMark(s, 'sprained', 'left_arm');
  if (!bm || !s.bloodMark) return false;
  if (!s.marks.some((m) => m.id === bm.disabledMarkId)) return false;
  const after = getComputedStats(s);
  // hlth dropped by 20 (sprained) AND possibly +15 lost if ironclad disabled
  return after.hlth < before.hlth;
});

ok('disabled mark effect is removed from computed', () => {
  const s = generate(32);
  s.marks = [{ id: 'ironclad', ...MARKS_BORN.ironclad, origin: 'born' }];
  s.uniqueMark = null;
  s.bloodMark = null;
  const withMark = getComputedStats(s).hlth;
  // force the blood mark to disable ironclad specifically
  s.bloodMark = {
    type: 'broken',
    bodyPart: 'torso',
    ...MARKS_BLOOD.broken,
    disabledMarkId: 'ironclad',
    appliedAt: 1,
    recoveredAt: null,
  };
  const fx = getMarkEffects(s);
  // ironclad's +15 must be gone; only broken's -30 remains
  return fx.hlth === -30 && withMark > getComputedStats(s).hlth;
});

ok('dying with a blood mark = permadeath', () => {
  const s = generate(33);
  s.bloodMark = {
    type: 'sprained',
    bodyPart: 'torso',
    ...MARKS_BLOOD.sprained,
    disabledMarkId: null,
    appliedAt: 1,
    recoveredAt: null,
  };
  return rollDeathBloodMark(s) === 'permadeath';
});

ok('rollDeathBloodMark returns blood_mark or permadeath, sets slot when saved', () => {
  for (let i = 0; i < 500; i++) {
    const s = generate(1000 + i);
    s.bloodMark = null;
    const res = rollDeathBloodMark(s);
    if (res !== 'blood_mark' && res !== 'permadeath') return false;
    if (res === 'blood_mark' && !s.bloodMark) return false;
  }
  return true;
});

ok('medpack clears a recoverable blood mark, not amputated', () => {
  const s = generate(34);
  s.bloodMark = {
    type: 'sprained',
    bodyPart: 'torso',
    ...MARKS_BLOOD.sprained,
    disabledMarkId: null,
    appliedAt: 1,
    recoveredAt: null,
  };
  const cleared = clearBloodMarkWithConsumable(s, 'medpack');
  if (!cleared || s.bloodMark !== null) return false;
  // amputated has no recovery
  s.bloodMark = {
    type: 'amputated',
    bodyPart: 'left_arm',
    ...MARKS_BLOOD.amputated,
    disabledMarkId: null,
    appliedAt: 1,
    recoveredAt: null,
  };
  return clearBloodMarkWithConsumable(s, 'medpack') === false && s.bloodMark !== null;
});

// ── squad auras (data-only) ──
ok('getSquadBonuses sums Leader squadAll across living', () => {
  const leader = generate(50);
  leader.uniqueMark = { id: 'leader', ...MARKS_UNIQUE.leader, origin: 'unique' };
  leader.alive = true;
  const dead = generate(51);
  dead.uniqueMark = { id: 'leader', ...MARKS_UNIQUE.leader, origin: 'unique' };
  dead.alive = false; // must not count
  const bonus = getSquadBonuses({ starfarers: [leader, dead] });
  return STAT_KEYS.every((k) => bonus[k] === 10);
});

// ── sanitize: garbage in -> valid out ──
ok('sanitize coerces unknown grade + personality + drops bad marks', () => {
  const junk = {
    seed: 1,
    grade: 'Z',
    personality: { id: 'nonexistent', stats: { meta: 99, hlth: 5 } },
    marks: [{ id: 'quick_hands' }, { id: 'ironclad' }],
    uniqueMark: { id: 'bogus' },
    bloodMark: { type: 'shattered' },
  };
  const s = sanitizeStarfarer(junk);
  if (!GRADES[s.grade]) return false;
  if (!PERSONALITIES.find((p) => p.id === s.personality.id)) return false;
  if (s.personality.stats.meta !== undefined) return false; // stale key dropped
  if (s.marks.some((m) => !MARKS_BORN[m.id])) return false; // quick_hands dropped
  if (s.uniqueMark !== null) return false;
  if (s.bloodMark !== null) return false;
  if (!STAT_KEYS.every((k) => typeof s.baseStats[k] === 'number')) return false;
  return true;
});

// ── sanitize enforces generate's invariants (regression: deep-audit findings) ──
ok('sanitize dedupes marks (no double-count)', () => {
  const s = sanitizeStarfarer({
    seed: 1,
    grade: 'C',
    personality: { id: 'modest', stats: {} },
    marks: [{ id: 'ironclad' }, { id: 'ironclad' }, { id: 'ironclad' }],
    uniqueMark: null,
    bloodMark: null,
  });
  const ids = s.marks.map((m) => m.id);
  return new Set(ids).size === ids.length && getMarkEffects(s).hlth === 15;
});

ok('sanitize caps marks at MARK_CAP', () => {
  const tooMany = Object.keys(MARKS_BORN).map((id) => ({ id })); // 10 > cap 8
  const s = sanitizeStarfarer({
    seed: 2,
    grade: 'C',
    personality: { id: 'modest', stats: {} },
    marks: tooMany,
    uniqueMark: null,
    bloodMark: null,
  });
  return s.marks.length === MARK_CAP;
});

ok('getSquadBonuses honors a disabled leader mark', () => {
  const leader = generate(60);
  leader.marks = [];
  leader.alive = true;
  leader.uniqueMark = { id: 'leader', ...MARKS_UNIQUE.leader, origin: 'unique' };
  leader.bloodMark = {
    type: 'sprained',
    bodyPart: 'torso',
    ...MARKS_BLOOD.sprained,
    disabledMarkId: 'leader',
    appliedAt: 1,
    recoveredAt: null,
  };
  return STAT_KEYS.every((k) => getSquadBonuses({ starfarers: [leader] })[k] === 0);
});

// ── sanitize idempotency: 10,000-op stress ──
ok('sanitize idempotent over 10k random mutations', () => {
  // seeded harness RNG (reproducible)
  let st = 0x9e3779b9 >>> 0;
  const rnd = () => {
    st = (Math.imul(st, 1664525) + 1013904223) >>> 0;
    return st / 4294967296;
  };
  const pick = (a) => a[Math.floor(rnd() * a.length)];
  const bornIds = Object.keys(MARKS_BORN);
  const uniqueIds = Object.keys(MARKS_UNIQUE);
  const bloodTypes = Object.keys(MARKS_BLOOD);
  const grades = Object.keys(GRADES);
  const persIds = PERSONALITIES.map((p) => p.id);

  for (let i = 0; i < 10000; i++) {
    const s = generate(i);
    // apply a few random mutations, some invalid on purpose
    const ops = 1 + Math.floor(rnd() * 5);
    for (let o = 0; o < ops; o++) {
      const op = Math.floor(rnd() * 8);
      if (op === 0) s.grade = pick([...grades, 'Z', '', null]);
      else if (op === 1)
        s.personality = {
          id: pick([...persIds, 'ghost']),
          stats: {
            hlth: Math.floor(rnd() * 20) - 10,
            meta: 5,
            [pick(STAT_KEYS)]: Math.floor(rnd() * 20) - 10,
          },
        };
      else if (op === 2)
        s.marks = Array.from({ length: Math.floor(rnd() * 6) }, () => ({
          id: pick([...bornIds, 'quick_hands', 'thick_skin']),
        }));
      else if (op === 3) s.uniqueMark = rnd() < 0.5 ? { id: pick([...uniqueIds, 'bogus']) } : null;
      else if (op === 4)
        s.bloodMark =
          rnd() < 0.5
            ? {
                type: pick([...bloodTypes, 'shattered']),
                bodyPart: pick(['left_arm', 'torso', 'bad']),
                disabledMarkId: pick([...bornIds, 'gone', null]),
              }
            : null;
      else if (op === 5) delete s.baseStats;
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
    if (s1.marks.some((m) => !MARKS_BORN[m.id])) return false;
    const mids = s1.marks.map((m) => m.id);
    if (new Set(mids).size !== mids.length) return false; // no dupes
    if (s1.marks.length > MARK_CAP) return false; // within cap
  }
  return true;
});

// ── report ──
console.log(`\nstarfarer: ${pass} passed, ${fail} failed`);
if (fail > 0) process.exit(1);
