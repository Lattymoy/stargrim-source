// Class + stats. Run: node test-harness/tests/morph-stats.test.mjs
//
// [[Morph Design]] Q3: three stats, and CLASS IS THE SINGLE DIAL across them. Archetype
// does not touch stats -- archetype is flavour inside the class envelope. Q2 makes the
// poles common and the middle rare.
//
// STORAGE is the reason this exists now. Q6 makes it load-bearing -- "extracting a
// loaded morph is how a haul comes home" -- and a CRITICAL wreck spills it. It was
// settled design with no implementation: generateMorphSpec rolled no stats at all.
import { generateMorphSpec, CLASSES, CLASS_IDS, starterSpec } from '../../src/morph/morphgen.js';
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

const N = 4000;
const specs = Array.from({ length: N }, (_, i) => generateMorphSpec(i));
const byClass = {};
for (const s of specs) (byClass[s.cls] ||= []).push(s);
const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;
const meanOf = (cls, k) => mean(byClass[cls].map((s) => s.stats[k]));

// ── every spec carries the block ───────────────────────────────────────────
ok('every spec has a class and three stats', () =>
  allOf(specs, (s) => {
    if (!CLASS_IDS.includes(s.cls)) return false;
    const st = s.stats;
    return (
      st &&
      Number.isFinite(st.integrity) &&
      Number.isFinite(st.speed) &&
      Number.isFinite(st.storage)
    );
  }),
);

ok('stats stay inside 0..1', () =>
  allOf(specs, (s) =>
    ['integrity', 'speed', 'storage'].every((k) => s.stats[k] >= 0 && s.stats[k] <= 1),
  ),
);

ok('stats stay inside their own class band', () =>
  allOf(specs, (s) => {
    const B = CLASSES[s.cls];
    return ['integrity', 'speed', 'storage'].every(
      (k) => s.stats[k] >= B[k][0] - 1e-9 && s.stats[k] <= B[k][1] + 1e-9,
    );
  }),
);

ok('a spec is deterministic in its seed', () => {
  for (let i = 0; i < 50; i++) {
    const a = generateMorphSpec(i * 13);
    const b = generateMorphSpec(i * 13);
    if (JSON.stringify(a.stats) !== JSON.stringify(b.stats) || a.cls !== b.cls) return false;
  }
  return true;
});

// ── the poles are common, the middle is rare ───────────────────────────────
ok('all three classes are reachable', () => CLASS_IDS.every((c) => (byClass[c] || []).length > 0));

ok('Amalgam is the rare one', () => {
  const a = byClass.AMALGAM.length;
  return a < byClass.BANTAM.length * 0.4 && a < byClass.MAGNUM.length * 0.4;
});

ok('Bantam and Magnum are balanced poles, not one dominant', () => {
  const b = byClass.BANTAM.length;
  const m = byClass.MAGNUM.length;
  return Math.abs(b - m) / Math.max(b, m) < 0.1;
});

// ── the dial actually reads ────────────────────────────────────────────────
ok('Bantam is faster and more fragile than Magnum', () => {
  return (
    meanOf('BANTAM', 'speed') > meanOf('MAGNUM', 'speed') + 0.3 &&
    meanOf('BANTAM', 'integrity') < meanOf('MAGNUM', 'integrity') - 0.3
  );
});

// Q2: Amalgam has "no speed/armor tradeoff -- the hunted reward". So it must be good at
// BOTH, not the average of the poles. Averaging would make the rare class a compromise,
// which is the opposite of a reward, and it is the easy mistake to make here.
ok('Amalgam escapes the tradeoff rather than averaging it', () => {
  const aI = meanOf('AMALGAM', 'integrity');
  const aS = meanOf('AMALGAM', 'speed');
  const poleAvgI = (meanOf('BANTAM', 'integrity') + meanOf('MAGNUM', 'integrity')) / 2;
  const poleAvgS = (meanOf('BANTAM', 'speed') + meanOf('MAGNUM', 'speed')) / 2;
  return aI > poleAvgI + 0.08 && aS > poleAvgS + 0.08;
});

ok('Amalgam is not simply the best at everything either', () => {
  return (
    meanOf('AMALGAM', 'speed') < meanOf('BANTAM', 'speed') &&
    meanOf('AMALGAM', 'integrity') < meanOf('MAGNUM', 'integrity')
  );
});

// ── storage, the one the haul depends on ───────────────────────────────────
// Q3 calls Magnum-high / Bantam-low "a natural fit" while marking it TBD, so this
// asserts the shape that is implemented rather than claiming the question is settled.
ok(
  'Magnum carries more than Bantam',
  () => meanOf('MAGNUM', 'storage') > meanOf('BANTAM', 'storage') + 0.3,
);

ok('Amalgam sits between the poles on storage', () => {
  const a = meanOf('AMALGAM', 'storage');
  return a > meanOf('BANTAM', 'storage') && a < meanOf('MAGNUM', 'storage');
});

// A haul needs a real spread, or Storage is a stat in name only and every machine
// carries the same load.
ok('storage spans a wide range across the population', () => {
  const all = specs.map((s) => s.stats.storage);
  return Math.max(...all) - Math.min(...all) > 0.6;
});

// ── the issued machine ─────────────────────────────────────────────────────
// The authored starter is a hand-written spec, not a rolled one, so it is exactly the
// kind of object that gets forgotten when a new field is added and then reads undefined
// somewhere downstream.
ok('the authored starter carries a class and stats too', () => {
  const s = starterSpec();
  return (
    s &&
    CLASS_IDS.includes(s.cls) &&
    s.stats &&
    ['integrity', 'speed', 'storage'].every((k) => Number.isFinite(s.stats[k]))
  );
});

// ── the stat block must be ADDITIVE ────────────────────────────────────────
// Class and stats are drawn from a salted stream, not from the shared one. Taking them
// from `r` shifted every roll after them, so adding a stat block quietly turned every
// seed in the game into a different morph -- the surface golden moved on three
// scenarios and caught it. This asserts the property directly rather than relying on a
// golden in another suite to notice next time.
ok('the class roll does not disturb the shared stream', () => {
  // Class and stats come from a SALTED stream. Taking them from `r` shifted every roll
  // after them, so adding a stat block silently turned every seed in the game into a
  // different morph -- three golden scenarios moved and caught it.
  //
  // The body is NOT the thing to check any more: class deliberately shapes it now, via
  // the envelope. The palette is rolled between the two and is class-independent, so it
  // is what proves the stream stayed aligned.
  // Comparing two FORCED classes proves nothing: supplying opts.cls skips the draw, so
  // both sides stay aligned whichever stream it came from. The test has to be an
  // unforced spec (which draws) against a forced one (which does not). If the draw came
  // from the shared stream, everything after it shifts and these diverge.
  for (const seed of [7, 12345, 99991]) {
    const drawn = generateMorphSpec(seed);
    const forced = generateMorphSpec(seed, { cls: drawn.cls });
    if (JSON.stringify(drawn) !== JSON.stringify(forced)) return false;
  }
  return true;
});

// ── the class must be VISIBLE, not just numeric ────────────────────────────
// Q2: "the look telegraphs the class -- no dainty Magnum, no tank-like Bantam."
// Before this, class rolled stats and touched nothing you could see: mean buggy length
// by class was 13.2 / 13.3 / 13.1, flat. A class that only exists in a number is a class
// the player cannot read off the machine in front of them.
const dimOf = (cls, k) => mean(byClass[cls].map((s) => s.body.buggy[k]));

ok(
  'a Magnum stands taller than a Bantam',
  () => dimOf('MAGNUM', 'hgt') > dimOf('BANTAM', 'hgt') * 1.25,
);

// NOT width. Scaling the width band floats details placed against the hull (a VANGUARD
// bullBar came out 0.68 off the body), so nominal width is left flat and the silhouette
// is carried by the family's own cross-section ratios instead.
ok('the class envelope does not distort nominal width', () => {
  const w = ['BANTAM', 'AMALGAM', 'MAGNUM'].map((c) => dimOf(c, 'wid'));
  return Math.max(...w) / Math.min(...w) < 1.03;
});

ok('Amalgam sits between the poles on build', () => {
  const a = dimOf('AMALGAM', 'hgt');
  return a > dimOf('BANTAM', 'hgt') && a < dimOf('MAGNUM', 'hgt');
});

// The pools must not overlap on the telegraphing families, or the envelope leaks: a
// BRICK Bantam reads as a tank and undoes the whole point.
ok('no Bantam is built on a heavy family, in any form', () =>
  allOf(byClass.BANTAM, (s) => {
    const heavy = ['BRICK', 'MULE', 'LONGHAUL', 'CRAWLER', 'BULLNOSE'];
    return (
      !heavy.includes(s.body.buggy.family) &&
      !['JUGGERNAUT', 'BULWARK', 'WARDEN'].includes(s.body.bot.family) &&
      !['BARGE', 'LANCE', 'MANTA'].includes(s.body.ship.family)
    );
  }),
);

ok('no Magnum is built on a light family, in any form', () =>
  allOf(byClass.MAGNUM, (s) => {
    return (
      !['WEDGE', 'MANTIS', 'SKIFF', 'SCARAB'].includes(s.body.buggy.family) &&
      !['SCOUT', 'STALKER'].includes(s.body.bot.family) &&
      !['DART', 'KESTREL'].includes(s.body.ship.family)
    );
  }),
);

// Class wins over archetype when they disagree, per Q2. An IRONCLAD wants heavy
// families; a Bantam IRONCLAD must still come out light or the envelope is advisory.
ok('class overrides archetype rather than losing to it', () => {
  const ironBantams = specs.filter((s) => s.archetype === 'IRONCLAD' && s.cls === 'BANTAM');
  if (ironBantams.length < 5) return false;
  return ironBantams.every((s) => !['BRICK', 'MULE', 'LONGHAUL'].includes(s.body.buggy.family));
});

console.log(`morph-stats: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
