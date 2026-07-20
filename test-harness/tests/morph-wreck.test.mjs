// Wreck-state gate. Run: node test-harness/tests/morph-wreck.test.mjs
//
// [[Universe Objects]] sets the rule this file enforces: "function must be legible in
// form". For a morph found in the world that is not a style note, it is a gameplay
// contract -- [[Morph Design]] makes a FUNCTIONAL find device-extractable, a CRITICAL
// one not ("the chassis is gone"), and a HUSK a loot popup only. If the player cannot
// tell the three apart at a glance, they cannot tell what they are walking toward.
//
// So the assertions below are about SEPARATION, not about any particular look. Each
// state has to differ from its neighbours on the axes the derelict row names --
// "Powered flicker vs dead-dark; breaches" -- and it has to do so on every form,
// because the wreck pass is form-agnostic and the buggy, bot and ship have very
// different face budgets.
//
// Determinism matters as much: a wreck sitting at a world location must be the same
// wreck every time it is looked at, or it reads as a rendering artefact rather than a
// thing that happened.
import { makePalette, buildRover, buildWalker, buildShip } from '../../src/morph/rover.js';
import { wreckMorph, WRECK_STATE, damageToState, stateToDamage } from '../../src/morph/wreck.js';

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

const C = makePalette('DESERT');
const FORMS = {
  buggy: buildRover(C),
  bot: buildWalker(C, { phase: 0, mov: 0, m: 1, t: 0 }, null, {
    head: 'LOCKED',
    back: 'LOCKED',
    pauldronAsym: 0,
  }),
  ship: buildShip(C, { s: 1, t: 0, gear: 1, thrust: 0 }, null, {
    wingPlan: 'LOCKED',
    tail: 'LOCKED',
    engines: 3,
  }),
};

const lum = (c) => c[0] * 0.3 + c[1] * 0.59 + c[2] * 0.11;
const litCount = (f) => f.filter((x) => lum(x.b) > 150).length;
const charFrac = (f) => f.filter((x) => lum(x.b) < 40).length / (f.length || 1);

// ── the three states must be distinguishable, on every form ─────────────────
for (const [form, base] of Object.entries(FORMS)) {
  const fn = wreckMorph(base, { state: WRECK_STATE.FUNCTIONAL, seed: 7, phase: 0 });
  const cr = wreckMorph(base, { state: WRECK_STATE.CRITICAL, seed: 7, phase: 0 });
  const hk = wreckMorph(base, { state: WRECK_STATE.HUSK, seed: 7, phase: 0 });

  // BREACHES: the silhouette survives a functional find and does not survive the
  // others. This is the single strongest read at distance.
  ok(`${form}: FUNCTIONAL keeps its silhouette whole`, () => fn.length === base.length);
  ok(`${form}: CRITICAL is breached`, () => cr.length < base.length * 0.95);
  ok(`${form}: HUSK is breached harder than CRITICAL`, () => hk.length < cr.length);

  // POWERED vs DEAD-DARK: the derelict row's own axis.
  ok(`${form}: FUNCTIONAL still has lights`, () => litCount(fn) > 0);
  ok(`${form}: HUSK is dead-dark`, () => litCount(hk) === 0);
  ok(`${form}: lights fade monotonically across the states`, () => {
    const a = litCount(fn);
    const b = litCount(cr);
    const c = litCount(hk);
    return a > b && b >= c;
  });

  // CHARRING accrues.
  ok(`${form}: charring accrues with state`, () => charFrac(hk) > charFrac(cr));
  ok(`${form}: FUNCTIONAL is not mostly charred`, () => charFrac(fn) < 0.4);

  // The wreck must stay a MACHINE, not confetti. A husk that has lost most of its
  // faces reads as debris and no longer says which morph it was.
  ok(`${form}: HUSK is still recognisably a machine`, () => hk.length > base.length * 0.35);

  // It must sit ON the ground, not hover over it or sink through it.
  const groundOf = (f) => Math.min(...f.flatMap((x) => x.p.map((p) => p[2])));
  const g0 = groundOf(base);
  ok(`${form}: a settled wreck rests near the ground line`, () => {
    const g = groundOf(hk);
    const span = Math.max(...base.flatMap((x) => x.p.map((p) => p[2]))) - g0;
    return g <= g0 && g > g0 - span * 0.25;
  });
}

// ── determinism ────────────────────────────────────────────────────────────
for (const [form, base] of Object.entries(FORMS)) {
  ok(`${form}: same seed yields the same wreck`, () => {
    const a = wreckMorph(base, { state: WRECK_STATE.CRITICAL, seed: 21, phase: 0 });
    const b = wreckMorph(base, { state: WRECK_STATE.CRITICAL, seed: 21, phase: 0 });
    return JSON.stringify(a) === JSON.stringify(b);
  });
  ok(`${form}: a different seed yields a different wreck`, () => {
    const a = wreckMorph(base, { state: WRECK_STATE.CRITICAL, seed: 21, phase: 0 });
    const b = wreckMorph(base, { state: WRECK_STATE.CRITICAL, seed: 22, phase: 0 });
    return JSON.stringify(a) !== JSON.stringify(b);
  });
  ok(`${form}: the source model is never mutated`, () => {
    const before = JSON.stringify(base);
    wreckMorph(base, { state: WRECK_STATE.HUSK, seed: 3, phase: 0 });
    return JSON.stringify(base) === before;
  });
}

// ── flicker is a live signal, and only on a machine that still has power ────
ok('a FUNCTIONAL find flickers across phase', () => {
  const counts = new Set();
  for (let i = 0; i < 8; i++)
    counts.add(
      litCount(wreckMorph(FORMS.ship, { state: WRECK_STATE.FUNCTIONAL, seed: 7, phase: i / 8 })),
    );
  return counts.size > 1;
});
ok('a HUSK does not flicker -- dead-dark is static', () => {
  const a = wreckMorph(FORMS.ship, { state: WRECK_STATE.HUSK, seed: 7, phase: 0.2 });
  const b = wreckMorph(FORMS.ship, { state: WRECK_STATE.HUSK, seed: 7, phase: 0.8 });
  return JSON.stringify(a) === JSON.stringify(b);
});

// ── the state <-> damage mapping stays coherent ────────────────────────────
ok('every state maps into its own damage band', () => {
  for (const s of Object.values(WRECK_STATE))
    for (let r = 0; r <= 1; r += 0.25) if (damageToState(stateToDamage(s, r)) !== s) return false;
  return true;
});
ok('zero damage is a no-op', () => wreckMorph(FORMS.ship, { damage: 0, seed: 1 }) === FORMS.ship);

// ── the pass is form-agnostic: it must not assume a builder ────────────────
ok('handles an arbitrary face list', () => {
  const toy = [
    {
      p: [
        [0, 0, 0],
        [1, 0, 0],
        [1, 1, 0],
        [0, 1, 0],
      ],
      b: [200, 200, 200],
      n: [0, 0, 1],
      w: null,
    },
  ];
  const r = wreckMorph(toy, { state: WRECK_STATE.CRITICAL, seed: 5 });
  return Array.isArray(r);
});

console.log(`morph-wreck: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
