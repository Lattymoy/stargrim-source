// Grade records on entities (Grade Arc S2). The Grade System puts a grade on
// everything that rolls: starfarers carry the three derived stats + a
// fixed-for-life weapon; morph specs carry a grade on a salted stream. The
// assertions that matter are IDENTITY ones: adding these fields must not have
// moved a single existing seed (the displacement law), and a legacy save must
// hydrate to exactly what a fresh roll of the same seed produces.
import { generate, sanitizeStarfarer, rollCrewWeapon } from '../../src/starfarer/generator.js';
import { serializeGame, restoreGame } from '../../src/game/saveGame.js';
import { createGameState } from '../../src/game/gameState.js';
import { rollStarterCandidates } from '../../src/starfarer/roster.js';
import { GRADES } from '../../src/starfarer/data.js';
import { generateMorphSpec, hydrateSpecGrade } from '../../src/morph/morphgen.js';
import {
  LADDER,
  ROLL_WEIGHTS,
  gradeValue,
  isGrade,
  CREW_SPEED_PCT,
  CREW_WEAPON_CLASSES,
} from '../../src/grade/ladder.js';
import { harness, allOf } from '../lib/harness.mjs';

const t = harness('grade-records');
const ok = t.ok;

// ── the displacement pins: two identities captured BEFORE S2 landed ──
ok('the pinned morph seed is byte-identical (spec identity unmoved)', () => {
  const sp = generateMorphSpec(123456789);
  return (
    sp.name === 'OMN-77 VOIDLILY' &&
    sp.tier === 'NORMAL' &&
    sp.cls === 'MAGNUM' &&
    sp.archetype === 'NULLDRIFT' &&
    sp.stats.integrity === 0.701 &&
    sp.stats.speed === 0.247
  );
});
ok('the pinned starfarer seed is byte-identical (person + price unmoved)', () => {
  const s = generate(424242);
  return (
    s.name === 'Basalt' &&
    s.grade === 'C' &&
    s.wageGlint === 40 &&
    s.payEvery === 3 &&
    s.personality.id === 'modest'
  );
});

// ── GRADES table carries the seventh tier from the one source ──
ok('S+ sits in GRADES and every weight matches the ladder', () => {
  return LADDER.every((g) => GRADES[g] && GRADES[g].weight === ROLL_WEIGHTS[g]);
});
ok('the GRADES weights still sum to 100', () => {
  return Object.values(GRADES).reduce((n, g) => n + g.weight, 0) === 100;
});

// ── starfarers: the three stats derive from the grade ──
const crew = Array.from({ length: 3000 }, (_, i) => generate(i + 1));
ok('every starfarer: prof = hitpoints = the grade value, speed = the curve', () =>
  allOf(crew, (s) => {
    const v = gradeValue(s.grade);
    return s.prof === v && s.hitpoints === v && s.speedPct === CREW_SPEED_PCT[s.grade];
  }),
);
ok('every starfarer rolls a real weapon: a class of the three, a ladder grade', () =>
  allOf(
    crew,
    (s) => s.weapon && CREW_WEAPON_CLASSES.includes(s.weapon.cls) && isGrade(s.weapon.grade),
  ),
);
ok('S+ crew exist and land near the 1% weight (0.3%..2.5% over 3000)', () => {
  const n = crew.filter((s) => s.grade === 'S+').length;
  return n / crew.length > 0.003 && n / crew.length < 0.025;
});
ok('melee joined the fold near a third (27%..40%)', () => {
  const n = crew.filter((s) => s.weapon.cls === 'melee').length / crew.length;
  return n > 0.27 && n < 0.4;
});
ok('all three classes appear', () => {
  const seen = new Set(crew.map((s) => s.weapon.cls));
  return CREW_WEAPON_CLASSES.every((c) => seen.has(c));
});
ok('the weapon grade rolls independently of the crew grade', () => {
  const differ = crew.filter((s) => s.weapon.grade !== s.grade).length;
  return differ > crew.length * 0.5;
});
ok('the weapon roll is deterministic and shared (generate === rollCrewWeapon)', () =>
  allOf(crew.slice(0, 200), (s) => {
    const w = rollCrewWeapon(s.seed);
    return w.cls === s.weapon.cls && w.grade === s.weapon.grade;
  }),
);
ok('S+ wages top the band: floor 75, ceiling 100', () => {
  const sp = crew.filter((s) => s.grade === 'S+');
  return sp.length > 0 && sp.every((s) => s.wageGlint >= 75 && s.wageGlint <= 100);
});

// ── hydration: a legacy record equals a fresh one ──
ok('sanitize hydrates a stripped record to the fresh roll, idempotently', () => {
  const fresh = generate(424242);
  const legacy = JSON.parse(JSON.stringify(fresh));
  delete legacy.prof;
  delete legacy.hitpoints;
  delete legacy.speedPct;
  delete legacy.weapon;
  sanitizeStarfarer(legacy);
  const once = JSON.stringify(legacy);
  sanitizeStarfarer(legacy);
  return (
    legacy.prof === fresh.prof &&
    legacy.hitpoints === fresh.hitpoints &&
    legacy.speedPct === fresh.speedPct &&
    JSON.stringify(legacy.weapon) === JSON.stringify(fresh.weapon) &&
    JSON.stringify(legacy) === once
  );
});

// ── morph specs carry the grade ──
const specs = Array.from({ length: 3000 }, (_, i) => generateMorphSpec(i));
ok('every spec grades on the ladder', () => allOf(specs, (sp) => isGrade(sp.grade)));
ok('the spec grade is seed-stable', () => {
  return generateMorphSpec(777).grade === generateMorphSpec(777).grade;
});
ok('S+ morphs exist near the 1% weight (0.3%..2.5% over 3000)', () => {
  const n = specs.filter((sp) => sp.grade === 'S+').length;
  return n / specs.length > 0.003 && n / specs.length < 0.025;
});
ok('opts.grade overrides the roll without touching identity', () => {
  const a = generateMorphSpec(555);
  const b = generateMorphSpec(555, { grade: 'S+' });
  return b.grade === 'S+' && b.name === a.name && b.cls === a.cls && b.tier === a.tier;
});
ok('hydrateSpecGrade fills a legacy spec to the fresh roll and respects a real one', () => {
  const fresh = generateMorphSpec(2024);
  const legacy = { seed: 2024 };
  hydrateSpecGrade(legacy);
  const kept = hydrateSpecGrade({ seed: 2024, grade: 'E' });
  return legacy.grade === fresh.grade && kept.grade === 'E';
});

// ── THE E START (Mac, 2026-07-24): everything begins at E on a new game ──
ok('starter candidates floor at E: crew grade, prof/hitpoints 1, weapon grade E', () => {
  const cands = rollStarterCandidates(0x42, 3);
  return cands.every(
    (c) => c.grade === 'E' && c.prof === 1 && c.hitpoints === 1 && c.weapon.grade === 'E',
  );
});
ok('the E start does not kill class variety across seeds', () => {
  const seen = new Set();
  for (let s = 0; s < 40; s++)
    for (const c of rollStarterCandidates(s * 7919, 3)) seen.add(c.weapon.cls);
  return CREW_WEAPON_CLASSES.every((c) => seen.has(c));
});
ok('an explicit pool still overrides the starter floor', () => {
  const cands = rollStarterCandidates(0x42, 3, ['B']);
  return cands.every((c) => c.grade === 'B' && c.weapon.grade === 'B');
});
ok('a pooled weapon roll leaves the unpooled identity unmoved (stream discipline)', () => {
  const free = rollCrewWeapon(9999);
  const pooled = rollCrewWeapon(9999, ['E']);
  return pooled.cls === free.cls && pooled.grade === 'E';
});

ok('restored station BOOKS ride the same shape hydration as the crew', () => {
  try {
    const g = createGameState(0x92);
    const sf = generate(557);
    delete sf.weapon; // simulate a pre-weapon record remembered in the books
    g.stations = { st9: { taken: [], left: [], pool: [sf] } };
    const back = restoreGame(serializeGame(g));
    const p = back.stations.st9.pool[0];
    return !!(p && p.weapon && CREW_WEAPON_CLASSES.includes(p.weapon.cls));
  } catch {
    return false;
  }
});

// ── THE DISPLACEMENT LAW (Vestige Retirement Arc S2) ─────────────────────
// Marks are retired but their DRAWS stay, because they came before the wage
// and payEvery in the stream: drop one and every seeded identity slides.
// These identities were captured from the pre-removal tree and cover ALL
// THREE draw branches -- the plain path, a randomStat personality (one extra
// draw), and a unique-mark HIT (two extra draws). The old single pin could
// not see the last two: seed 424242 is a C grade whose unique roll misses,
// so a removed unique draw passed it green. This leg is the fix.
const IDENTITY_PINS = [
  [0, 'Kevlar', 'C', 45, 4],
  [1, 'Kevlar', 'C', 45, 4],
  [7, 'Blade', 'C', 60, 4], // randomStat personality: +1 draw
  [17, 'Cobalt', 'C', 55, 1], // randomStat
  [6, 'Zenith', 'B', 50, 2], // unique-mark HIT: +2 draws
  [10, 'Judge', 'B', 50, 3], // unique-mark HIT
  [24, 'Sledge', 'C', 55, 1], // unique-mark HIT
  [424242, 'Basalt', 'C', 40, 3],
];
ok('every retired draw is still drawn: the pre-removal identities hold exactly', () => {
  return IDENTITY_PINS.every(([seed, name, grade, wage, payEvery]) => {
    const s = generate(seed);
    return s.name === name && s.grade === grade && s.wageGlint === wage && s.payEvery === payEvery;
  });
});

t.done();
