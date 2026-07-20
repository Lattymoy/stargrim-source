// Fold-invariant gate. Run: node test-harness/tests/morph-fold.test.mjs
//
// Two invariants govern every morph form, both stated in the bible and neither
// previously protected by an assertion:
//
//   FAMILY LAW      at the folded extreme the machine IS the buggy. Every family,
//                   every topology, every engine count folds to the same mass. If a
//                   family folded to its own size the transformation would not read
//                   as one vehicle rearranging.
//
//   CONTINUITY      the fold has no pops. Geometry deploys, it never appears. A hard
//                   `if (w > threshold)` around geometry written in absolute
//                   coordinates puts a whole part on screen between two frames.
//
// This gate exists because both were broken in commits that measured the other one.
//
// 2026-07-19, the ship: five hard thresholds (one wWRear > 0.55, four wNoz > 0.5)
// made the engine bells APPEAR at full extension when wNoz crossed 0.5 at s = 0.595.
// 30 faces and 4.44 units of ship length in a single 0.01 step.
//
// 2026-07-19, same day, fixing that: the bells were made to grow out of the housing's
// DEPLOYED aft face (-15.6) rather than its live one, so when folded they protruded
// from a housing still sitting at -13.2. Folded length went 26.20 -> 29.00 and shipped,
// because the family law had been measured BEFORE the continuity fix and not after.
//
// That is the whole argument for this file. The two invariants interact: a fix aimed
// at one lands squarely on the other, and checking by hand catches whichever you
// happened to think of.
import { makePalette, buildShip, buildWalker } from '../../src/morph/rover.js';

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
  if (r === true) {
    pass++;
  } else {
    fail++;
    console.log(`  FAIL ${name}${err ? ' -- ' + err.message : ''}`);
  }
}

const C = makePalette('ALLIANCE');
const SHIP_FAMS = {
  KESTREL: { noseL: 1, tailL: 1, fusW: 1, fusH: 1, span: 1, sweep: 0 },
  DART: { noseL: 1.4, tailL: 1.05, fusW: 0.88, fusH: 0.9, span: 0.82, sweep: 0.45 },
  MANTA: { noseL: 0.78, tailL: 0.95, fusW: 1.08, fusH: 0.92, span: 1.32, sweep: 0.12 },
  BARGE: { noseL: 0.85, tailL: 1.28, fusW: 1.18, fusH: 1.22, span: 0.86, sweep: -0.04 },
  LANCE: { noseL: 1.45, tailL: 1.22, fusW: 0.85, fusH: 0.95, span: 0.95, sweep: 0.28 },
};
const BOT_FAMS = {
  WARDEN: {},
  JUGGERNAUT: { legL: 0.9, legT: 1.28, hipW: 1.12, chestW: 1.22, shoW: 1.25, armT: 1.3 },
  SCOUT: { legL: 1.14, legT: 0.9, hipW: 0.92, chestW: 0.92, shoW: 0.9, headS: 1.15 },
  STALKER: { legL: 1.22, legT: 0.85, hipW: 0.9, torsoH: 1.1, armL: 1.18 },
};
const botDims = (o) =>
  Object.assign(
    { legL: 1, legT: 1, hipW: 1, torsoH: 1, chestW: 1, shoW: 1, armL: 1, armT: 1, headS: 1 },
    o,
  );

function extent(faces) {
  const lo = [1e9, 1e9, 1e9];
  const hi = [-1e9, -1e9, -1e9];
  for (const f of faces)
    for (const p of f.p)
      for (let i = 0; i < 3; i++) {
        if (p[i] < lo[i]) lo[i] = p[i];
        if (p[i] > hi[i]) hi[i] = p[i];
      }
  return { L: hi[0] - lo[0], W: hi[1] - lo[1], H: hi[2] - lo[2], faces: faces.length };
}
const near = (a, b, tol) => Math.abs(a - b) <= tol;

// ── FAMILY LAW ──────────────────────────────────────────────────────────────
// The folded reference is whatever KESTREL / LOCKED folds to; every other
// configuration must match it. Absolute numbers are deliberately NOT pinned --
// the point is that they agree with each other, not that they equal a constant.
const shipRef = extent(
  buildShip(C, { s: 0, t: 0, gear: 1, thrust: 0 }, SHIP_FAMS.KESTREL, {
    wingPlan: 'LOCKED',
    tail: 'LOCKED',
    engines: 3,
  }),
);
for (const [name, dims] of Object.entries(SHIP_FAMS)) {
  for (const engines of [2, 3, 4]) {
    for (const wingPlan of ['LOCKED', 'SWEPT', 'CANARD', 'TRIFIN', 'LIFTBODY']) {
      ok(`ship family law: ${name} / ${wingPlan} / ${engines} engines folds to the buggy`, () => {
        const e = extent(
          buildShip(C, { s: 0, t: 0, gear: 1, thrust: 0 }, dims, {
            wingPlan,
            tail: 'LOCKED',
            engines,
          }),
        );
        return (
          near(e.L, shipRef.L, 0.02) && near(e.W, shipRef.W, 0.02) && near(e.H, shipRef.H, 0.02)
        );
      });
    }
  }
}

const botRef = extent(
  buildWalker(C, { phase: 0, mov: 0, m: 0, t: 0 }, botDims({}), {
    head: 'LOCKED',
    back: 'LOCKED',
    pauldronAsym: 0,
  }),
);
for (const [name, dims] of Object.entries(BOT_FAMS)) {
  for (const head of ['LOCKED', 'DOME', 'SLAB', 'TWINHORN', 'HEADLESS']) {
    for (const back of ['LOCKED', 'STACKS', 'HUMP', 'WINGPACK']) {
      ok(`bot family law: ${name} / ${head} / ${back} folds to the buggy`, () => {
        const e = extent(
          buildWalker(C, { phase: 0, mov: 0, m: 0, t: 0 }, botDims(dims), {
            head,
            back,
            pauldronAsym: 0,
          }),
        );
        return near(e.L, botRef.L, 0.02) && near(e.W, botRef.W, 0.02) && near(e.H, botRef.H, 0.02);
      });
    }
  }
}

// ── CONTINUITY ──────────────────────────────────────────────────────────────
// The first version of this asserted that the face count never changes during a
// fold. That was the wrong instrument, and it failed the bot on clean code.
//
// At m = 0.612 the walker's foot deliberately swaps representation: two keyed blocks
// become a tapered heel/toe pair once wLegs completes. Two faces differ and the
// extent moves 0.074 units on a 29-unit body -- 0.25%, invisible. A representation
// swap is not a pop.
//
// What "geometry appeared" actually means is a face-count change that moves the
// silhouette MORE THAN THE FOLD ITSELF NORMALLY DOES. That framing is scale-free and
// needs no magic number, which matters because the raw step size depends entirely on
// sweep resolution -- the bot's swap measures 0.746 at 100 steps, 0.369 at 200 and
// 0.074 at 1000, all of the same event.
//
// So each sweep computes two things: the worst extent step across frames where the
// face count held, and the worst across frames where it changed. A healthy swap is no
// larger than ordinary motion; a pop is far larger.
//
//   bot foot swap    0.746 against 0.810 ordinary   ratio 0.92   fine
//   ship bell pop    4.44  against ~0.6  ordinary   ratio 7.4    defect
//
// The floor keeps the ratio meaningful when ordinary motion is near zero.
const STEP_LIMIT = 1.5;
const POP_RATIO = 1.5;
const POP_FLOOR = 0.2;

function sweep(build, steps = 100) {
  let prev = null;
  let worstStep = 0;
  let steadyStep = 0; // worst step where the face count HELD
  let changeStep = 0; // worst step where the face count CHANGED
  for (let i = 0; i <= steps; i++) {
    const e = extent(build(i / steps));
    if (prev) {
      const d = Math.abs(e.L - prev.L);
      worstStep = Math.max(worstStep, d);
      if (e.faces !== prev.faces) changeStep = Math.max(changeStep, d);
      else steadyStep = Math.max(steadyStep, d);
    }
    prev = e;
  }
  const budget = Math.max(steadyStep * POP_RATIO, POP_FLOOR);
  return { worstStep, popped: changeStep > budget };
}

for (const [name, dims] of Object.entries(SHIP_FAMS)) {
  for (const engines of [2, 3, 4]) {
    const r = sweep((s) =>
      buildShip(C, { s, t: 0, gear: 1, thrust: 0 }, dims, {
        wingPlan: 'LOCKED',
        tail: 'LOCKED',
        engines,
      }),
    );
    ok(`ship fold deploys, never appears: ${name} / ${engines} engines`, () => !r.popped);
    ok(`ship fold has no pop: ${name} / ${engines} engines`, () => r.worstStep < STEP_LIMIT);
  }
}

for (const [name, dims] of Object.entries(BOT_FAMS)) {
  const r = sweep((m) =>
    buildWalker(C, { phase: 0, mov: 0, m, t: 0 }, botDims(dims), {
      head: 'LOCKED',
      back: 'LOCKED',
      pauldronAsym: 0,
    }),
  );
  ok(`bot fold deploys, never appears: ${name}`, () => !r.popped);
  ok(`bot fold has no pop: ${name}`, () => r.worstStep < STEP_LIMIT);
}

// ── DEPLOYED FORMS STAY DISTINCT ────────────────────────────────────────────
// A collapse bug can also flatten variants into each other; cheap to rule out.
ok('ship wing plans stay distinct when deployed', () => {
  const seen = new Set();
  for (const wingPlan of ['LOCKED', 'SWEPT', 'CANARD', 'TRIFIN', 'LIFTBODY'])
    seen.add(
      JSON.stringify(
        buildShip(C, { s: 1, t: 0, gear: 1, thrust: 0 }, null, {
          wingPlan,
          tail: 'LOCKED',
          engines: 3,
        }),
      ),
    );
  return seen.size === 5;
});
ok('bot head variants stay distinct when deployed', () => {
  const seen = new Set();
  for (const head of ['LOCKED', 'DOME', 'SLAB', 'TWINHORN', 'HEADLESS'])
    seen.add(
      JSON.stringify(
        buildWalker(C, { phase: 0, mov: 0, m: 1, t: 0 }, botDims({}), {
          head,
          back: 'LOCKED',
          pauldronAsym: 0,
        }),
      ),
    );
  return seen.size === 5;
});

console.log(`morph-fold: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
