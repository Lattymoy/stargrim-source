// ─────────────────────────────────────────────────────────────
// Space data layer - Phase 1 test harness (standalone Node)
//
//   node test-harness/space-data.test.mjs
//
// Pure logic, no Phaser. Covers: seeded RNG reproducibility,
// validateSystem (accept valid / reject each missing field),
// computeOrbits determinism + geometry, and generator determinism.
// ─────────────────────────────────────────────────────────────

import { makeRng } from '../src/space/rng.js';
import { validateSystem, computeOrbits } from '../src/space/orbitalMechanics.js';
import {
  generatePlanetName,
  generatePlanetType,
  generateStarName,
  getStarClass,
  generateSystem,
} from '../src/space/systemGenerator.js';
import { getSystem, getDefaultSeed, clearSystemCache } from '../src/space/systemRegistry.js';
import { STAR_CLASS_COLORS } from '../src/space/celestial/palette.js';

let pass = 0;
let fail = 0;
function ok(name, cond) {
  if (cond) pass++;
  else {
    fail++;
    console.error('FAIL:', name);
  }
}
function throws(name, fn) {
  try {
    fn();
    fail++;
    console.error('FAIL (expected throw):', name);
  } catch {
    pass++;
  }
}
const approx = (a, b, eps = 1e-9) => Math.abs(a - b) < eps;

// ── fixture: a compact but complete system ──
function makeFixture() {
  return {
    id: 'fixture',
    center: { id: 'star', type: 'star', x: 0, y: 0, size: 60, rotationPeriod: 900 },
    planets: [
      {
        id: 'p0',
        name: 'Inner',
        type: 'scorched',
        size: 70,
        color: [180, 100, 60],
        collisionRadius: 8,
        orbitRadius: 200,
        orbitPeriod: 1000,
        rotationPeriod: 200,
        orbitOffset: 0,
        moon: {
          id: 'p0_moon',
          name: 'InnerMoon',
          size: 20,
          color: [120, 120, 110],
          collisionRadius: 3,
          orbitRadius: 25,
          orbitPeriod: 100,
          rotationPeriod: 100,
          orbitOffset: 0,
        },
      },
      {
        id: 'p1',
        name: 'Outer',
        type: 'ice',
        size: 80,
        color: [140, 180, 200],
        collisionRadius: 9,
        orbitRadius: 400,
        orbitPeriod: 2000,
        rotationPeriod: 300,
        orbitOffset: Math.PI / 2,
      },
    ],
    station: {
      id: 'stn',
      name: 'Station',
      parentPlanet: 'p1',
      orbitRadius: 35,
      orbitPeriod: 1000,
      orbitOffset: 0,
      size: 40,
      color: [160, 170, 190],
      collisionRadius: 10,
      dockRadius: 16,
    },
    asteroidBelt: { orbitRadius: 300, width: 12, density: 20, seed: 555 },
    stargate: { id: 'gate', name: 'Gate', x: 0, y: 750, size: 90, collisionRadius: 26 },
  };
}

// ── seeded RNG ──
{
  const a = makeRng(12345);
  const b = makeRng(12345);
  const c = makeRng(99999);
  const seqA = [a(), a(), a(), a()];
  const seqB = [b(), b(), b(), b()];
  const seqC = [c(), c(), c(), c()];
  ok('rng: same seed -> identical sequence', seqA.every((v, i) => v === seqB[i]));
  ok('rng: different seed -> different sequence', seqA.some((v, i) => v !== seqC[i]));
  ok(
    'rng: outputs in [0,1)',
    seqA.every((v) => v >= 0 && v < 1),
  );
}

// ── validateSystem accepts a valid fixture ──
ok('validate: accepts valid system', (() => {
  try {
    validateSystem(makeFixture());
    return true;
  } catch {
    return false;
  }
})());

// ── validateSystem rejects each missing / invalid field ──
throws('validate: rejects missing center', () => {
  const s = makeFixture();
  delete s.center;
  validateSystem(s);
});
throws('validate: rejects center missing rotationPeriod', () => {
  const s = makeFixture();
  delete s.center.rotationPeriod;
  validateSystem(s);
});
throws('validate: rejects planet missing orbitPeriod', () => {
  const s = makeFixture();
  delete s.planets[0].orbitPeriod;
  validateSystem(s);
});
throws('validate: rejects planet missing orbitRadius (the NaN bug)', () => {
  const s = makeFixture();
  delete s.planets[0].orbitRadius;
  validateSystem(s);
});
throws('validate: rejects planet missing orbitOffset (the NaN bug)', () => {
  const s = makeFixture();
  delete s.planets[0].orbitOffset;
  validateSystem(s);
});
throws('validate: rejects moon missing orbitRadius', () => {
  const s = makeFixture();
  delete s.planets[0].moon.orbitRadius;
  validateSystem(s);
});
throws('validate: rejects station missing parentPlanet', () => {
  const s = makeFixture();
  delete s.station.parentPlanet;
  validateSystem(s);
});
throws('validate: rejects station parentPlanet not matching a planet', () => {
  const s = makeFixture();
  s.station.parentPlanet = 'does_not_exist';
  validateSystem(s);
});
throws('validate: rejects planet missing id', () => {
  const s = makeFixture();
  delete s.planets[0].id;
  validateSystem(s);
});
throws('validate: rejects moon missing id', () => {
  const s = makeFixture();
  delete s.planets[0].moon.id;
  validateSystem(s);
});
throws('validate: rejects negative orbitPeriod', () => {
  const s = makeFixture();
  s.planets[0].orbitPeriod = -5;
  validateSystem(s);
});
ok('validate: orbitOffset = 0 is allowed (finite, not >0)', (() => {
  try {
    const s = makeFixture();
    s.planets[0].orbitOffset = 0;
    validateSystem(s);
    return true;
  } catch {
    return false;
  }
})());

// ── computeOrbits geometry + determinism ──
{
  const sys = makeFixture();
  const at0 = computeOrbits(sys, 0);
  const at0b = computeOrbits(sys, 0);

  const star = at0.find((o) => o.type === 'star');
  const p0 = at0.find((o) => o.id === 'p0');
  const p1 = at0.find((o) => o.id === 'p1');
  const moon = at0.find((o) => o.id === 'p0_moon');
  const stn = at0.find((o) => o.id === 'stn');
  const gate = at0.find((o) => o.type === 'stargate');
  const asteroids = at0.filter((o) => o.type === 'asteroid');

  ok('orbits: star at center', star && approx(star.worldX, 0) && approx(star.worldY, 0));
  // p0 orbitOffset 0 -> angle 0 -> (+orbitRadius, 0)
  ok('orbits: p0 at offset-0 angle', p0 && approx(p0.worldX, 200) && approx(p0.worldY, 0));
  // p1 orbitOffset PI/2 -> (0, +orbitRadius)
  ok('orbits: p1 at offset-PI/2 angle', p1 && approx(p1.worldX, 0) && approx(p1.worldY, 400));
  // moon offset 0 relative to p0 -> p0 + (orbitRadius, 0)
  ok('orbits: moon relative to its planet', moon && approx(moon.worldX, 225) && approx(moon.worldY, 0));
  // station offset 0 relative to p1 -> p1 + (orbitRadius, 0)
  ok('orbits: station relative to parent', stn && approx(stn.worldX, 35) && approx(stn.worldY, 400));
  ok('orbits: stargate fixed position', gate && approx(gate.worldX, 0) && approx(gate.worldY, 750));
  ok('orbits: asteroid belt density honored', asteroids.length === 20);
  ok(
    'orbits: deterministic for a fixed clock',
    JSON.stringify(at0) === JSON.stringify(at0b),
  );

  // Advancing the clock moves the planets.
  const at500 = computeOrbits(sys, 500);
  const p0b = at500.find((o) => o.id === 'p0');
  ok('orbits: planet moves as the clock advances', !approx(p0b.worldX, 200) || !approx(p0b.worldY, 0));
}

// ── generator determinism ──
{
  const n1 = generatePlanetName(makeRng(42));
  const n2 = generatePlanetName(makeRng(42));
  ok('gen: planet name deterministic by seed', n1 === n2 && n1.length > 0);

  const t1 = generatePlanetType('inner', makeRng(7));
  const t2 = generatePlanetType('inner', makeRng(7));
  ok('gen: planet type deterministic by seed', t1.type === t2.type && Array.isArray(t1.color));

  const s1 = generateStarName(makeRng(3));
  const s2 = generateStarName(makeRng(3));
  ok('gen: star name deterministic by seed', s1 === s2);

  ok('gen: getStarClass known id', getStarClass('overactive').size === 80);
  ok('gen: getStarClass fallback', getStarClass('nonsense').name === 'Active');
  ok(
    'gen: starColor valid for its class',
    (() => {
      for (let s = 0; s < 300; s++) {
        const c = generateSystem(s).center;
        if (!STAR_CLASS_COLORS[c.class].includes(c.starColor)) return false;
      }
      return true;
    })(),
  );
}

// ── full system generator (Phase 2) ──
{
  const a = generateSystem(77777);
  const b = generateSystem(77777);
  const c = generateSystem(12321);

  ok('generate: same seed -> identical system', JSON.stringify(a) === JSON.stringify(b));
  ok('generate: different seed -> different system', JSON.stringify(a) !== JSON.stringify(c));
  ok('generate: carries its seed', a.seed === 77777);

  // Every generated system must pass validation, across many seeds,
  // and stay structurally sane.
  let allValid = true;
  let allDeterministic = true;
  let countsSane = true;
  let orbitsIncrease = true;
  for (let seed = 1; seed <= 200; seed++) {
    let sys;
    try {
      sys = generateSystem(seed);
      validateSystem(sys); // generator self-checks, assert again
    } catch {
      allValid = false;
      break;
    }
    if (JSON.stringify(sys) !== JSON.stringify(generateSystem(seed))) allDeterministic = false;
    if (sys.planets.length < 2 || sys.planets.length > 5) countsSane = false;
    for (let i = 1; i < sys.planets.length; i++) {
      if (sys.planets[i].orbitRadius <= sys.planets[i - 1].orbitRadius) orbitsIncrease = false;
    }
    // computeOrbits must run cleanly and place every planet finitely.
    const placed = computeOrbits(sys, 1234);
    for (const o of placed) {
      if (!Number.isFinite(o.worldX) || !Number.isFinite(o.worldY)) countsSane = false;
    }
  }
  ok('generate: 200 seeds all pass validateSystem', allValid);
  ok('generate: 200 seeds all deterministic', allDeterministic);
  ok('generate: planet counts in [2,5]', countsSane);
  ok('generate: orbit radii strictly increasing', orbitsIncrease);

  // Station, when present, references a real planet.
  const withStation = (() => {
    for (let seed = 1; seed <= 200; seed++) {
      const sys = generateSystem(seed);
      if (sys.station) return sys;
    }
    return null;
  })();
  ok('generate: produces some systems with a station', withStation !== null);
  ok(
    'generate: station parentPlanet is a real planet',
    !withStation || withStation.planets.some((p) => p.id === withStation.station.parentPlanet),
  );
}

// ── system registry ──
{
  clearSystemCache();
  const s1 = getSystem(4242);
  const s2 = getSystem(4242);
  ok('registry: returns same cached instance for a seed', s1 === s2);
  ok('registry: matches direct generation by value', JSON.stringify(s1) === JSON.stringify(generateSystem(4242)));
  ok('registry: default seed resolves to a valid system', (() => {
    try {
      validateSystem(getSystem(getDefaultSeed()));
      return true;
    } catch {
      return false;
    }
  })());
  ok('registry: coerces seed to uint32 (same key)', getSystem(4242) === getSystem(4242 >>> 0));
}

console.log(`\nspace-data: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
