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
// Structural assertions count HULL only. Fire faces are added to the output, so
// measuring total face count conflates "the hull is breached" with "the wreck is
// burning" -- once flame landed, a heavily breached critical wreck read as barely
// breached because 40 tongues had padded the total back up.
const hull = (f) => f.filter((x) => !x.fire);
const litCount = (f) => hull(f).filter((x) => lum(x.b) > 150).length;
const charFrac = (f) => {
  const h = hull(f);
  return h.filter((x) => lum(x.b) < 40).length / (h.length || 1);
};

// ── the three states must be distinguishable, on every form ─────────────────
for (const [form, base] of Object.entries(FORMS)) {
  const fn = wreckMorph(base, { state: WRECK_STATE.FUNCTIONAL, seed: 7, phase: 0 });
  const cr = wreckMorph(base, { state: WRECK_STATE.CRITICAL, seed: 7, phase: 0 });
  const hk = wreckMorph(base, { state: WRECK_STATE.HUSK, seed: 7, phase: 0 });

  // BREACHES: the silhouette survives a functional find and does not survive the
  // others. This is the single strongest read at distance.
  ok(`${form}: FUNCTIONAL keeps its silhouette whole`, () => hull(fn).length === base.length);
  ok(`${form}: CRITICAL is breached`, () => hull(cr).length < base.length * 0.95);
  ok(`${form}: HUSK is breached harder than CRITICAL`, () => hull(hk).length < hull(cr).length);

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
  ok(`${form}: HUSK is still recognisably a machine`, () => hull(hk).length > base.length * 0.35);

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

// ── THE HULL NEVER MOVES ────────────────────────────────────────────────────
// The lights used to stutter on `phase`, chosen per face and binary. On a low-poly
// hull every emissive face is a whole PANEL, so that read as 21 panels of 402
// switching independently every step -- a strobing patchwork bolted to the machine,
// not a failing lamp. Cut entirely. This asserts it stays cut: on a wreck, the only
// thing that moves is the fire.
const faceKey = (f) => f.p.map((p) => p.map((v) => v.toFixed(2)).join(',')).join('|');
for (const [form, base] of Object.entries(FORMS)) {
  ok(`${form}: the hull holds one colour across phase -- no flicker`, () => {
    for (const st of Object.values(WRECK_STATE)) {
      const ref = new Map();
      for (const f of wreckMorph(base, { state: st, seed: 7, phase: 0 }).filter((x) => !x.fire))
        ref.set(faceKey(f), f.b.join(','));
      for (let i = 1; i < 6; i++)
        for (const f of wreckMorph(base, { state: st, seed: 7, phase: i / 6 }).filter(
          (x) => !x.fire,
        )) {
          const k = faceKey(f);
          if (ref.has(k) && ref.get(k) !== f.b.join(',')) return false;
        }
    }
    return true;
  });
}

// ── FIRE: the freshness clock ───────────────────────────────────────────────
// Flame carries what the silhouette cannot: a breached hull looks identical an
// hour after it died and a week after. So fire peaks on CRITICAL -- the machine
// that just went down -- and is absent from a FUNCTIONAL find and from a HUSK,
// which is burnt out and dead-dark.
// Smoke faces are tagged fire too (they are part of the same effect and share its
// state gating), so the flame assertions have to exclude them explicitly -- counting
// smoke as flame would let a fat plume satisfy a check about tongue shape.
const fireOf = (f) => f.filter((x) => x.fire && !x.smoke);
const smokeOf = (f) => f.filter((x) => x.smoke);

for (const [form, base] of Object.entries(FORMS)) {
  ok(`${form}: a CRITICAL wreck burns`, () => {
    let peak = 0;
    for (let i = 0; i < 6; i++)
      peak = Math.max(
        peak,
        fireOf(wreckMorph(base, { state: WRECK_STATE.CRITICAL, seed: 7, phase: i / 6 })).length,
      );
    return peak > 0;
  });
  ok(`${form}: a FUNCTIONAL find does not burn`, () => {
    for (let i = 0; i < 6; i++)
      if (fireOf(wreckMorph(base, { state: WRECK_STATE.FUNCTIONAL, seed: 7, phase: i / 6 })).length)
        return false;
    return true;
  });
  ok(`${form}: a HUSK is burnt out`, () => {
    for (let i = 0; i < 6; i++)
      if (fireOf(wreckMorph(base, { state: WRECK_STATE.HUSK, seed: 7, phase: i / 6 })).length)
        return false;
    return true;
  });

  // DETAIL. Flat bands read as painted card; the fire has to run continuously from
  // a hot core into smoke. Four ramp stops gave four tones -- interpolating across
  // more segments is what makes it read as fire rather than as a decal.
  // Count tones on the TONGUE faces only. Counting all fire faces lets the embers
  // carry the assertion: flattening the tongues to a single segment still gave 20
  // distinct tones overall, and this passed while the flame was flat bands. On the
  // tongues alone it is 1 tone flat against 7 interpolated.
  ok(`${form}: flame runs a continuous gradient, not flat bands`, () => {
    const f = fireOf(wreckMorph(base, { state: WRECK_STATE.CRITICAL, seed: 7, phase: 0.3 }));
    const tongues = f.filter((x) => Math.abs(x.p[0][2] - x.p[2][2]) > 1e-9);
    if (!tongues.length) return false;
    return new Set(tongues.map((x) => x.b.join(','))).size >= 5;
  });

  // The fire sits ABOVE its breach and rises: never buried inside the hull.
  ok(`${form}: flame rises above the hull rather than sitting inside it`, () => {
    const f = fireOf(wreckMorph(base, { state: WRECK_STATE.CRITICAL, seed: 7, phase: 0.3 }));
    if (!f.length) return false;
    const hullTop = Math.max(...base.flatMap((x) => x.p.map((p) => p[2])));
    const fireTop = Math.max(...f.flatMap((x) => x.p.map((p) => p[2])));
    const fireLo = Math.min(...f.flatMap((x) => x.p.map((p) => p[2])));
    return fireTop > fireLo && fireTop > hullTop * 0.25;
  });

  ok(`${form}: the fire moves across phase`, () => {
    const seen = new Set();
    for (let i = 0; i < 8; i++)
      seen.add(
        JSON.stringify(
          fireOf(wreckMorph(base, { state: WRECK_STATE.CRITICAL, seed: 7, phase: i / 8 })).length,
        ),
      );
    return seen.size > 2;
  });
}

// ── SMOKE ───────────────────────────────────────────────────────────────────
// Smoke is what makes a burning wreck legible from a distance: the flame sits at
// hull scale, but the column above it runs several times the machine's own height
// and is the part seen first across a field. It behaves nothing like flame --
// it expands where flame narrows, and it has to clear the fire beneath it.
for (const [form, base] of Object.entries(FORMS)) {
  ok(`${form}: a burning wreck smokes`, () => {
    return (
      smokeOf(wreckMorph(base, { state: WRECK_STATE.CRITICAL, seed: 7, phase: 0.3 })).length > 0
    );
  });
  ok(`${form}: only a burning wreck smokes`, () => {
    for (const st of [WRECK_STATE.FUNCTIONAL, WRECK_STATE.HUSK])
      for (let i = 0; i < 4; i++)
        if (smokeOf(wreckMorph(base, { state: st, seed: 7, phase: i / 4 })).length) return false;
    return true;
  });
  ok(`${form}: the plume rises clear above the flame`, () => {
    const r = wreckMorph(base, { state: WRECK_STATE.CRITICAL, seed: 7, phase: 0.3 });
    const fl = fireOf(r);
    const sm = smokeOf(r);
    if (!fl.length || !sm.length) return false;
    const topZ = (a) => Math.max(...a.flatMap((x) => x.p.map((p) => p[2])));
    return topZ(sm) > topZ(fl);
  });
  // Measure each QUAD's own width, not the aggregate spread of the plume. The
  // first version compared total width in a low band against a mid band, which
  // grows from columns drifting apart as they rise -- pinning every column to a
  // constant width still passed it.
  ok(`${form}: the plume expands as it climbs`, () => {
    const sm = smokeOf(wreckMorph(base, { state: WRECK_STATE.CRITICAL, seed: 7, phase: 0.3 }));
    if (!sm.length) return false;
    const zs = sm.flatMap((x) => x.p.map((p) => p[2]));
    const lo = Math.min(...zs);
    const hi = Math.max(...zs);
    const meanW = (a, b) => {
      const band = sm.filter((x) => {
        const z = x.p.reduce((t, p) => t + p[2], 0) / x.p.length;
        return z >= a && z <= b;
      });
      if (!band.length) return 0;
      return (
        band.reduce((t, x) => {
          const ys = x.p.map((p) => p[1]);
          return t + (Math.max(...ys) - Math.min(...ys));
        }, 0) / band.length
      );
    };
    const low = meanW(lo, lo + (hi - lo) * 0.3);
    const high = meanW(lo + (hi - lo) * 0.5, hi);
    return high > low * 1.4;
  });
}

ok('flame is hot at the root and smokes out at the tip', () => {
  const f = fireOf(wreckMorph(FORMS.ship, { state: WRECK_STATE.CRITICAL, seed: 7, phase: 0.3 }));
  if (f.length < 8) return false;
  const l = (c) => c[0] * 0.3 + c[1] * 0.59 + c[2] * 0.11;
  const lows = f.filter((x) => x.p[0][2] < x.p[2][2]);
  return l(lows[0].b) > 120;
});

console.log(`morph-wreck: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
