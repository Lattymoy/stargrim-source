// Starfarer roster ops. Starter candidates, active/deploy sync, recruit, and
// death resolution (permadeath active-reassignment vs blood-mark survival).
// See docs/bible/03-Systems/Starfarers.md. Forced outcomes keep the runtime
// death roll deterministic in the harness (pre-existing blood mark -> permadeath;
// hlth>=100 -> always survives, no permadeath branch).

import {
  rollStarterCandidates,
  createRoster,
  getActive,
  setActive,
  recruit,
  livingCount,
  isRunOver,
  handleDeath,
  getDeployedSurvivor,
  generate,
  MARKS_BLOOD,
} from '../../src/starfarer/index.js';
import { allOf } from '../lib/harness.mjs';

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

// helper: a guaranteed-survivor (computed hlth == 100, no blood mark)
const makeSurvivor = (seed) => {
  const s = generate(seed);
  s.grade = 'C';
  s.personality = { id: s.personality.id, label: s.personality.label, stats: {}, randomStat: null };
  s.marks = [];
  s.uniqueMark = null;
  s.bloodMark = null;
  s.alive = true;
  return s;
};
// helper: a guaranteed-permadeath member (already carries a blood mark)
const makeDoomed = (seed) => {
  const s = makeSurvivor(seed);
  s.bloodMark = {
    type: 'sprained',
    bodyPart: 'torso',
    ...MARKS_BLOOD.sprained,
    disabledMarkId: null,
    appliedAt: 1,
    recoveredAt: null,
  };
  return s;
};

// ── starter candidates ──
ok('rollStarterCandidates: count + distinct + alive', () => {
  const c = rollStarterCandidates(123, 3);
  return c.length === 3 && new Set(c.map((s) => s.id)).size === 3 && c.every((s) => s.alive);
});
ok('rollStarterCandidates: deterministic', () => {
  const a = rollStarterCandidates(7, 4);
  const b = rollStarterCandidates(7, 4);
  return JSON.stringify(a) === JSON.stringify(b);
});
ok('rollStarterCandidates: gradePool honored', () =>
  allOf(rollStarterCandidates(9, 5, ['B']), (s) => s.grade === 'B'),
);

// ── create + active ──
ok('createRoster: one active deployed member', () => {
  const r = createRoster(generate(1));
  const a = getActive(r);
  return r.starfarers.length === 1 && a && a.deployed === true && r.activeId === a.id;
});
ok('getDeployedSurvivor === getActive', () => {
  const r = createRoster(generate(2));
  return getDeployedSurvivor(r) === getActive(r);
});

// ── setActive ──
ok('setActive switches deployed flags', () => {
  const a = generate(10);
  const b = generate(11);
  const r = createRoster(a);
  recruit(r, b);
  const switched = setActive(r, b.id);
  return (
    switched &&
    r.activeId === b.id &&
    b.deployed === true &&
    a.deployed === false &&
    getDeployedSurvivor(r) === b
  );
});
ok('setActive rejects unknown id', () => !setActive(createRoster(generate(12)), 'sf_nope'));
ok('setActive rejects a dead member', () => {
  const a = generate(13);
  const dead = generate(14);
  dead.alive = false;
  const r = createRoster(a);
  r.starfarers.push(dead);
  return !setActive(r, dead.id) && r.activeId === a.id;
});

// ── recruit ──
ok('recruit adds to roster', () => {
  const r = createRoster(generate(20));
  const before = r.starfarers.length;
  recruit(r, generate(21));
  return r.starfarers.length === before + 1;
});
ok('recruit into no-active becomes active', () => {
  const r = { starfarers: [], activeId: null };
  const sf = generate(22);
  recruit(r, sf);
  return r.activeId === sf.id && sf.deployed === true;
});

// ── living / run-over ──
ok('livingCount + isRunOver', () => {
  const a = generate(30);
  const b = generate(31);
  const r = createRoster(a);
  recruit(r, b);
  if (livingCount(r) !== 2 || isRunOver(r)) return false;
  a.alive = false;
  b.alive = false;
  return livingCount(r) === 0 && isRunOver(r);
});

// ── death: blood_mark path (survives, stays active) ──
ok('handleDeath blood_mark: survives + stays active', () => {
  const a = makeSurvivor(40); // hlth 100 -> never permadeath
  const r = createRoster(a);
  const res = handleDeath(r, a.id, { cause: 'test' });
  return (
    res.outcome === 'blood_mark' && a.alive === true && r.activeId === a.id && a.bloodMark != null
  );
});

// ── death: permadeath reassigns active ──
ok('handleDeath permadeath: active reassigns to next living', () => {
  const doomed = makeDoomed(50); // already blood-marked -> permadeath
  const backup = makeSurvivor(51);
  const r = createRoster(doomed);
  recruit(r, backup);
  const res = handleDeath(r, doomed.id, { cause: 'test' });
  return (
    res.outcome === 'permadeath' &&
    doomed.alive === false &&
    r.activeId === backup.id &&
    backup.deployed === true
  );
});

ok('handleDeath permadeath of last member: activeId null + run over', () => {
  const doomed = makeDoomed(60);
  const r = createRoster(doomed);
  const res = handleDeath(r, doomed.id, { cause: 'test' });
  return res.outcome === 'permadeath' && r.activeId === null && isRunOver(r);
});

ok('handleDeath of non-active permadeath keeps active', () => {
  const active = makeSurvivor(70);
  const other = makeDoomed(71);
  const r = createRoster(active);
  recruit(r, other);
  const res = handleDeath(r, other.id, { cause: 'test' });
  return res.outcome === 'permadeath' && other.alive === false && r.activeId === active.id;
});

ok('handleDeath of unknown/dead id is a no-op', () => {
  const a = makeSurvivor(80);
  const r = createRoster(a);
  const res = handleDeath(r, 'sf_nope', {});
  return res.outcome === null && r.activeId === a.id && a.alive === true;
});

// ── report ──
console.log(`\nstarfarer-roster: ${pass} passed, ${fail} failed`);
if (fail > 0) process.exit(1);
