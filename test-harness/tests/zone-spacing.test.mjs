// ENCOUNTER ZONE SEPARATION. Run: node test-harness/tests/zone-spacing.test.mjs
//
// Mac, 2026-07-21: "accurately spacing out the combat zones so there's no overlap.
// Currently any zone can overlap one another, causing issues."
//
// They did, always. Zone centres jitter inside a cell, so orthogonal neighbours sit
// cs*(1 - CELL_JITTER) apart -- 224 world units at the old cell size of 320. Two circles
// are disjoint only when their centres are at least r1 + r2 apart, and two MINIMUM zones
// need 260. Every adjacent pair overlapped; two maximum ones (needing 400) overlapped by
// up to 145u. Measured over a 6400-cell block: 1005 of 9367 neighbour pairs.
//
// The comment on CELL_JITTER asserted the cap kept "adjacent zones never stack
// (dist >= ZONE_R_MAX)". That is the wrong invariant -- ZONE_R_MAX is one radius, and
// disjointness is about the sum of two. The rule held and the zones overlapped anyway,
// which is why this gate tests the property rather than the tunables that produce it.
import {
  mouthForCell,
  mouthRadius,
  MOUTH_CELL,
  MOUTH_CHANCE,
  setMouthDryTest,
} from '../../src/space/caveMouths.js';
import { stripCode } from '../lib/harness.mjs';
import * as K from '../../src/space/terrainKernel.js';
import {
  zoneForCell,
  depositForCell,
  DEPOSIT_CELL,
  DEPOSIT_R,
  ZONE_R_MIN,
  ZONE_R_MAX,
  CELL_JITTER,
  DEPOSIT_CHANCE,
  ZONE_CHANCE,
  setDryTest,
  clearZoneCaches,
} from '../../src/space/encounterZones.js';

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

// the shipped cell size. Kept here rather than imported because surfaceWorld is
// browser-coupled; the drift guard below is what keeps the two honest.
const ZONE_CELL = 480;
const SEEDS = [12345, 777, 2026, 99991, 31337];
const SPAN = 40; // cells each way -- 6400 candidate cells per seed

function zonesFor(seed, cs = ZONE_CELL) {
  const out = [];
  for (let i = -SPAN; i < SPAN; i++) {
    for (let j = -SPAN; j < SPAN; j++) {
      const z = zoneForCell(i, j, cs, seed);
      if (z) out.push(z);
    }
  }
  return out;
}

// Only cells within two of each other can possibly reach: the widest a zone can be is
// ZONE_R_MAX, so two centres more than 2*ZONE_R_MAX + the jitter apart cannot touch.
function worstOverlap(zones) {
  let worst = -Infinity;
  for (let a = 0; a < zones.length; a++) {
    for (let b = a + 1; b < zones.length; b++) {
      const A = zones[a],
        B = zones[b];
      if (Math.abs(A.ci - B.ci) > 2 || Math.abs(A.cj - B.cj) > 2) continue;
      const gap = Math.hypot(A.x - B.x, A.y - B.y) - (A.radius + B.radius);
      if (-gap > worst) worst = -gap;
    }
  }
  return worst; // positive means overlapping by that much
}

for (const seed of SEEDS) {
  ok(`seed ${seed}: no two zones overlap`, () => {
    const z = zonesFor(seed);
    if (z.length < 1000) throw new Error(`only ${z.length} zones — the gate would be vacuous`);
    const w = worstOverlap(z);
    if (w > 0) console.log(`       worst overlap ${w.toFixed(1)}u across ${z.length} zones`);
    return w <= 1e-6;
  });
}

// The radii are what the fight feels like and Mac tuned them; the clamp is meant to be
// insurance on a rare tight pair, not the thing that decides how big an arena is. If a
// retune makes it the main event, the range collapses and this fails.
ok('the tuned radius range still appears in the world', () => {
  const rs = zonesFor(SEEDS[0]).map((z) => z.radius);
  const lo = Math.min(...rs),
    hi = Math.max(...rs);
  // 1u of slack at the top: the roll is hashi() in [0, 1), so the largest zone approaches
  // ZONE_R_MAX without ever landing on it
  if (lo < ZONE_R_MIN - 1e-6 || hi < ZONE_R_MAX - 1) {
    console.log(
      `       range is ${lo.toFixed(0)}-${hi.toFixed(0)}, tuned is ${ZONE_R_MIN}-${ZONE_R_MAX}`,
    );
    return false;
  }
  return true;
});

ok('the clamp trims few zones, and none below the tuned minimum', () => {
  const z = zonesFor(SEEDS[0]);
  const below = z.filter((q) => q.radius < ZONE_R_MIN - 1e-6);
  if (below.length) console.log(`       ${below.length} zones clamped below ${ZONE_R_MIN}`);
  return below.length === 0;
});

// The separation is geometric, so it must hold whatever cell size the scene passes.
ok('separation holds at any cell size, not just the shipped one', () => {
  for (const cs of [240, 320, 480, 700]) {
    const z = zonesFor(SEEDS[0], cs);
    if (worstOverlap(z) > 1e-6) {
      console.log(`       overlaps at cs=${cs}`);
      return false;
    }
  }
  return true;
});

// The gate hard-codes ZONE_CELL because surfaceWorld cannot be imported here. This is
// what stops that copy going stale, which is the fault the 2026-07-21 audit found in the
// extraction gate: a reimplementation checking itself.
{
  const { readFileSync } = await import('fs');
  const { fileURLToPath } = await import('url');
  const { dirname, join } = await import('path');
  const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
  const src = stripCode(readFileSync(join(root, 'src', 'space', 'surfaceWorld.js'), 'utf8'));
  ok('ZONE_CELL here IS the one surfaceWorld passes', () => {
    const m = /const ZONE_CELL = (\d+)/.exec(src);
    if (!m) return false;
    if (Number(m[1]) !== ZONE_CELL)
      console.log(`       surfaceWorld says ${m[1]}, this gate says ${ZONE_CELL}`);
    return Number(m[1]) === ZONE_CELL;
  });
  ok('CELL_JITTER no longer claims an invariant it does not hold', () => {
    const zs = stripCode(readFileSync(join(root, 'src', 'space', 'encounterZones.js'), 'utf8'));
    return !/CELL_JITTER[^\n]*dist >= ZONE_R_MAX/.test(zs);
  });
}

// ── seams must clear the zones too ──────────────────────────────────────────
// Deposit rings seal an arena as well, on their own lattice, so an overlap is two
// fights over one patch of ground. Before this: 2835 of 14282 zone-to-seam pairs
// overlapped, worst by 340u. They cannot be spaced by sizing a cell -- the two lattices
// are independent -- so a clashing seam is pushed clear and dropped if it has nowhere
// to go, which a world can afford because seams are not finite per planet.
for (const seed of SEEDS.slice(0, 3)) {
  ok(`seed ${seed}: no seam sits in a combat zone`, () => {
    const zones = zonesFor(seed);
    const deps = [];
    for (let i = -30; i < 30; i++)
      for (let j = -30; j < 30; j++) {
        const d = depositForCell(i, j, DEPOSIT_CELL, seed, ZONE_CELL);
        if (d) deps.push(d);
      }
    if (deps.length < 500) throw new Error(`only ${deps.length} seams — the gate would be weak`);
    let bad = 0;
    for (const z of zones)
      for (const p of deps)
        if (Math.hypot(z.x - p.x, z.y - p.y) < z.radius + DEPOSIT_R - 1e-6) bad++;
    if (bad) console.log(`       ${bad} zone/seam overlaps across ${deps.length} seams`);
    return bad === 0;
  });
  ok(`seed ${seed}: pushing seams off zones does not stack them`, () => {
    const deps = [];
    for (let i = -30; i < 30; i++)
      for (let j = -30; j < 30; j++) {
        const d = depositForCell(i, j, DEPOSIT_CELL, seed, ZONE_CELL);
        if (d) deps.push(d);
      }
    let bad = 0;
    for (let a = 0; a < deps.length; a++)
      for (let b = a + 1; b < deps.length; b++)
        if (Math.hypot(deps[a].x - deps[b].x, deps[a].y - deps[b].y) < 2 * DEPOSIT_R - 1e-6) bad++;
    if (bad) console.log(`       ${bad} seam/seam overlaps`);
    return bad === 0;
  });
}

// zoneCell 0 is "this body has no encounter zones" (gas giants). Seams must still place.
ok('with no zones, every seam survives untouched', () => {
  let n = 0;
  for (let i = -20; i < 20; i++)
    for (let j = -20; j < 20; j++) if (depositForCell(i, j, DEPOSIT_CELL, SEEDS[0], 0)) n++;
  return n > 300;
});

// ── a cavern must be findable ───────────────────────────────────────────────
// Mac, 2026-07-21: "I dont see any caverns spawning." At MOUTH_CHANCE 0.035 the lattice
// put a mouth every ~4,811u -- 5.7x rarer than a seam and 9x rarer than a fight -- while
// the green landmark only carries 1,600u. From 3,000 random standing points the nearest
// mouth averaged 2,433u and a marker was visible from 30% of the map.
//
// Spacing is cell / sqrt(chance), so this asserts the PROPERTY rather than the number: a
// cavern stays the rarest of the three landmarks, and is still met.
const mouthSpacing = MOUTH_CELL / Math.sqrt(MOUTH_CHANCE);
ok('a cavern is rarer than a seam, which is rarer than a fight', () => {
  // read the real constants: hardcoding a copy of a tunable is how the extraction gate
  // ended up checking itself (2026-07-21 audit)
  const seam = DEPOSIT_CELL / Math.sqrt(DEPOSIT_CHANCE);
  const fight = ZONE_CELL / Math.sqrt(ZONE_CHANCE);
  return mouthSpacing > seam && seam > fight;
});
ok('but a cavern is still met: within twice the marker reach', () => {
  const MARKER_REACH = 1600; // the distance the green landmark carries, surfaceWorld
  if (mouthSpacing > MARKER_REACH * 2)
    console.log(
      `       mouths sit ${Math.round(mouthSpacing)}u apart against a ${MARKER_REACH}u marker`,
    );
  return mouthSpacing <= MARKER_REACH * 2;
});
ok('the lattice actually produces them', () => {
  let n = 0;
  for (let i = -30; i < 30; i++)
    for (let j = -30; j < 30; j++) if (mouthForCell(i, j, MOUTH_CELL, 1)) n++;
  return n > 200;
});

// ── nothing spawns in a lake ────────────────────────────────────────────────
// Mac, 2026-07-21: "ensuring nothing overlaps/spawns on water/liquid". The placement
// modules are pure, so the terrain test is injected; a body with no liquid injects null
// and every cell passes. Before this, a wet world put 267 fights, 325 seams and 146 cave
// mouths under water out of 1,264 / 1,599 / 756.
{
  K.configure({ craterAmt: 0, barrenAmt: 0.3, iceAmt: 0, lavaAmt: 0, tempAmt: 1 });
  K.computeSun(0.5);
  const dry = (x, y) => K.elevAt(x, y) >= K.WATER_LVL + 2;
  const wet = (kind, place) => {
    let n = 0,
      bad = 0;
    for (let i = -30; i < 30; i++)
      for (let j = -30; j < 30; j++) {
        const q = place(i, j);
        if (!q) continue;
        n++;
        if (!dry(q.x, q.y)) bad++;
      }
    if (bad) console.log(`       ${bad} of ${n} ${kind} under water`);
    return { n, bad };
  };

  ok('without the test, a wet world DOES drown nodes (the gate is not vacuous)', () => {
    setDryTest(null);
    setMouthDryTest(null);
    const a = wet('fights', (i, j) => zoneForCell(i, j, ZONE_CELL, 1));
    const b = wet('mouths', (i, j) => mouthForCell(i, j, MOUTH_CELL, 1));
    return a.bad > 0 && b.bad > 0;
  });

  ok('with it, nothing spawns on water', () => {
    setDryTest(dry);
    setMouthDryTest(dry);
    const a = wet('fights', (i, j) => zoneForCell(i, j, ZONE_CELL, 1));
    const b = wet('seams', (i, j) => depositForCell(i, j, DEPOSIT_CELL, 1, ZONE_CELL));
    const c = wet('mouths', (i, j) => mouthForCell(i, j, MOUTH_CELL, 1));
    const ok0 = a.bad === 0 && b.bad === 0 && c.bad === 0;
    return ok0 && a.n > 100 && b.n > 100 && c.n > 50; // and it did not empty the world
  });

  setDryTest(null);
  setMouthDryTest(null);
}

// ── CAVERNS WIN: nothing overlaps a cave mouth ──────────────────────────────
// Mac, 2026-07-21: "ensuring nothing overlaps". A strict scarcity priority runs through
// placement -- cavern > fight > seam -- so a fight shrinks off a mouth and a seam moves
// off one, the same yields they already make to each other. Before: 25 fight/cavern and
// 36 seam/cavern overlaps out of ~1,600 fights and ~2,000 seams.
for (const seed of SEEDS.slice(0, 3)) {
  const mouths = [];
  for (let i = -40; i < 40; i++)
    for (let j = -40; j < 40; j++) {
      const m = mouthForCell(i, j, MOUTH_CELL, seed);
      if (m) mouths.push({ x: m.x, y: m.y, r: mouthRadius(m) });
    }
  ok(`seed ${seed}: no fight overlaps a cave mouth`, () => {
    const zones = zonesFor(seed);
    let bad = 0;
    for (const z of zones)
      for (const m of mouths) if (Math.hypot(z.x - m.x, z.y - m.y) < z.radius + m.r - 1e-6) bad++;
    if (bad) console.log(`       ${bad} fight/cavern overlaps across ${zones.length} fights`);
    return bad === 0 && mouths.length > 40;
  });
  ok(`seed ${seed}: no seam overlaps a cave mouth`, () => {
    const deps = [];
    for (let i = -30; i < 30; i++)
      for (let j = -30; j < 30; j++) {
        const d = depositForCell(i, j, DEPOSIT_CELL, seed, ZONE_CELL);
        if (d) deps.push(d);
      }
    let bad = 0;
    for (const d of deps)
      for (const m of mouths) if (Math.hypot(d.x - m.x, d.y - m.y) < d.radius + m.r - 1e-6) bad++;
    if (bad) console.log(`       ${bad} seam/cavern overlaps across ${deps.length} seams`);
    return bad === 0;
  });
}

// A fight the priority squeezes under its tuned minimum is dropped, not kept as a speck:
// a mouth clamp below ZONE_R_MIN means "there is no room for a fight here", where the same
// value from the NEIGHBOUR clamp just means a tight cell. So every surviving fight is
// still a real arena.
ok('no fight survives below its tuned minimum radius', () => {
  for (const seed of SEEDS) {
    const small = zonesFor(seed).filter((z) => z.radius < ZONE_R_MIN - 1e-6);
    if (small.length) {
      console.log(`       seed ${seed}: ${small.length} fights below ${ZONE_R_MIN}`);
      return false;
    }
  }
  return true;
});

// The priority reads only pure functions of position, never cache state, so the answer
// for a cell cannot depend on which cells were queried first. This is what makes "a
// cavern moved onto a fight" resolve the same whoever asks.
ok('the priority is order-independent', () => {
  clearZoneCaches();
  const fwd = [];
  for (let i = -15; i < 15; i++)
    for (let j = -15; j < 15; j++) {
      const z = zoneForCell(i, j, ZONE_CELL, 1);
      fwd.push(z ? z.radius.toFixed(4) : 'x');
    }
  clearZoneCaches();
  const rev = [];
  for (let i = 14; i >= -15; i--)
    for (let j = 14; j >= -15; j--) {
      const z = zoneForCell(i, j, ZONE_CELL, 1);
      rev.unshift(z ? z.radius.toFixed(4) : 'x');
    }
  return fwd.join(',') === rev.join(',');
});

console.log(`zone-spacing: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
