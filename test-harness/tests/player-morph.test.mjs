// The PLAYER's machine. Run: node test-harness/tests/player-morph.test.mjs
//
// Mac's call, 2026-07-20: the player starts on a FIXED machine and varies only by
// claiming one. So there are two things to protect, and they pull against each other:
//
//   the issued machine never changes  (or the baseline a find is read against is gone)
//   a claimed machine actually does   (or the swap is theatre)
//
// The second is the one that was broken everywhere until now, and it broke QUIETLY. The
// builders for the walker and the ship have accepted `dims` and `topo` all along; the
// player's call sites simply never passed them, so the geometry silently fell back to a
// default and nothing looked wrong. The buggy was worse -- `buildRover(C)` has no such
// parameter at all, so there was nothing to pass.
//
// The same fault shipped in the wreck renderer and survived months of a green gate,
// because that gate measured the SPEC rather than the built geometry. These assertions
// build.
import { makePalette, buildRover, buildWalker, buildShip } from '../../src/morph/rover.js';
import { buildProcBuggy } from '../../src/morph/morphbody.js';
import { generateMorphSpec } from '../../src/morph/morphgen.js';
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

const C = makePalette('ALLIANCE');
const sig = (fs) =>
  fs.length + ':' + fs.map((f) => f.p[0].map((v) => v.toFixed(3)).join(',')).join('|');
const specs = Array.from({ length: 40 }, (_, i) => generateMorphSpec(i * 7 + 1));

// ── the issued machine is fixed ────────────────────────────────────────────
ok('the issued buggy is identical every build', () => {
  const a = sig(buildRover(C));
  for (let i = 0; i < 5; i++) if (sig(buildRover(C)) !== a) return false;
  return true;
});

ok('the issued buggy takes no spec -- it cannot be varied by one', () => buildRover.length === 1);

// It is also the more detailed machine, which is why the starter is not simply a
// generated spec: 698 faces against a procedural mean near 376 and a max of 681.
ok('the issued buggy is richer than any procedural one', () => {
  const hero = buildRover(C).length;
  return allOf(specs, (sp) => buildProcBuggy(C, sp).length <= hero);
});

// ── a claimed machine varies, in all three forms ───────────────────────────
ok('a claimed buggy differs per spec', () => {
  const seen = new Set(specs.map((sp) => sig(buildProcBuggy(C, sp))));
  return seen.size > specs.length * 0.9;
});

ok('a claimed walker differs per spec', () => {
  const seen = new Set(
    specs.map((sp) =>
      sig(buildWalker(C, { phase: 0, mov: 0, m: 1, t: 0 }, sp.body.bot.dims, sp.body.bot.topo)),
    ),
  );
  return seen.size > specs.length * 0.9;
});

ok('a claimed ship differs per spec', () => {
  const seen = new Set(
    specs.map((sp) =>
      sig(buildShip(C, { s: 1, t: 0, gear: 1, thrust: 0 }, sp.body.ship.dims, sp.body.ship.topo)),
    ),
  );
  return seen.size > specs.length * 0.9;
});

// THE QUIET FAILURE. Omitting dims/topo does not throw and does not look wrong -- it
// silently builds the default. This is the assertion that would have caught the player's
// call sites, which passed neither for the whole life of the feature.
ok('omitting dims/topo really does discard the spec (the fault this guards)', () => {
  const sp = specs[3];
  const withSpec = sig(
    buildWalker(C, { phase: 0, mov: 0, m: 1, t: 0 }, sp.body.bot.dims, sp.body.bot.topo),
  );
  const without = sig(buildWalker(C, { phase: 0, mov: 0, m: 1, t: 0 }));
  return withSpec !== without;
});

ok('and the same holds for the ship', () => {
  const sp = specs[3];
  const withSpec = sig(
    buildShip(C, { s: 1, t: 0, gear: 1, thrust: 0 }, sp.body.ship.dims, sp.body.ship.topo),
  );
  const without = sig(buildShip(C, { s: 1, t: 0, gear: 1, thrust: 0 }));
  return withSpec !== without;
});

// ── a claimed machine is still a usable machine ────────────────────────────
// The suspension reads f.w = 0..5. A claimed buggy that did not tag its wheels would
// drive with a dead suspension, which is exactly the kind of fault that looks like
// nothing until someone drives over a rock.
// NOT "all six wheels" -- that was my assumption and it was wrong. Procedural buggies
// run 4, 6, 8 or 10 wheels, and 14% of them tag a wheel past index 5. The renderer reads
// susp[f.w], so a wheel the suspension array did not cover resolved to `undefined` and
// put NaN straight into a vertex. The real contract is that tags are DENSE from zero, so
// whatever sizes the suspension can size it from the count alone.
ok('a claimed buggy tags its wheels densely from zero', () =>
  allOf(specs, (sp) => {
    const tags = new Set();
    for (const f of buildProcBuggy(C, sp)) if (f.w != null) tags.add(f.w);
    const n = tags.size;
    if (n < 4 || n % 2 !== 0) return false;
    for (let i = 0; i < n; i++) if (!tags.has(i)) return false;
    return true;
  }),
);

// The layout the driving model derives has to match the tags the builder emits, or the
// suspension lands on the wrong wheel -- which reads as a machine that leans the wrong
// way over a bump, not as an error.
ok('the tag count matches the wheel count the spec declares', () =>
  allOf(specs, (sp) => {
    const tags = new Set();
    for (const f of buildProcBuggy(C, sp)) if (f.w != null) tags.add(f.w);
    return tags.size === sp.body.buggy.wheels.count;
  }),
);

ok('wheel counts really do exceed six, so this guard is not theoretical', () => {
  const counts = new Set(specs.map((sp) => sp.body.buggy.wheels.count));
  return [...counts].some((c) => c > 6);
});
ok('a claimed machine carries the same face contract as the issued one', () => {
  const keys = (fs) => [...new Set(fs.flatMap((f) => Object.keys(f)))].sort().join(',');
  const issued = keys(buildRover(C));
  return allOf(specs, (sp) => keys(buildProcBuggy(C, sp)) === issued);
});

ok('every claimed form builds finite geometry', () =>
  allOf(specs, (sp) => {
    const fs = buildProcBuggy(C, sp);
    return fs.length > 0 && fs.every((f) => f.p.every((p) => p.every(Number.isFinite)));
  }),
);

console.log(`player-morph: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
