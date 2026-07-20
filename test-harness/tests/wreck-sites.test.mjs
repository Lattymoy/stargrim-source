// Wreck-site placement gate. Run: node test-harness/tests/wreck-sites.test.mjs
//
// wreckSites places derelicts the way encounterZones places arenas: a hash-gated
// cell grid, pure in (cell, seed), nothing stored. That last property is the one
// worth protecting, because it is invisible when it breaks -- a site that is not
// a pure function of its cell still looks completely fine on screen, and only
// shows up as a wreck that has moved or changed machine when the player walks
// back to it, which no render test would ever catch.
//
// So most of what follows is about STABILITY and DISTRIBUTION rather than about
// any particular site.
import {
  wreckForCell,
  wrecksNear,
  nearestWreck,
  distSqTo,
  isBurning,
  WRECK_CHANCE,
  WRECK_CELL,
  HUSK_SHARE,
  CRITICAL_SHARE,
  FUNCTIONAL_SHARE,
  BUGGY_SHARE,
  BOT_SHARE,
  SHIP_SHARE,
} from '../../src/space/wreckSites.js';
import { generateMorphSpec } from '../../src/morph/morphgen.js';
import { makePalette, buildWalker, buildShip } from '../../src/morph/rover.js';
import { buildProcBuggy } from '../../src/morph/morphbody.js';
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

const CS = WRECK_CELL;
const SEED = 1234;

// a decent sweep, reused by the distribution checks
const sites = [];
for (let i = -120; i < 120; i++)
  for (let j = -120; j < 120; j++) {
    const w = wreckForCell(i, j, CS, SEED);
    if (w) sites.push(w);
  }
const CELLS = 240 * 240;

// ── purity and stability ───────────────────────────────────────────────────
ok('a cell yields the identical site every call', () => {
  for (let i = 0; i < 40; i++) {
    const a = wreckForCell(i, i * 3, CS, SEED);
    const b = wreckForCell(i, i * 3, CS, SEED);
    if (JSON.stringify(a) !== JSON.stringify(b)) return false;
  }
  return true;
});

ok('a different run seed lays out a different map', () => {
  const a = [];
  const b = [];
  for (let i = 0; i < 60; i++)
    for (let j = 0; j < 60; j++) {
      if (wreckForCell(i, j, CS, SEED)) a.push(`${i},${j}`);
      if (wreckForCell(i, j, CS, SEED + 1)) b.push(`${i},${j}`);
    }
  return a.length > 0 && b.length > 0 && a.join('|') !== b.join('|');
});

// The machine must be tied to the CELL, not to the site's world position, so
// re-tuning cell size or jitter later does not silently reroll every wreck on
// the map into a different vehicle.
ok('the machine survives a change of cell size', () => {
  for (let i = 0; i < 50; i++)
    for (let j = 0; j < 50; j++) {
      const a = wreckForCell(i, j, CS, SEED);
      const b = wreckForCell(i, j, CS * 2, SEED);
      if (!a || !b) continue;
      if (a.morphSeed !== b.morphSeed || a.state !== b.state || a.form !== b.form) return false;
    }
  return true;
});

// Cell (7,11) is empty, and `a && b` on two nulls quietly passed as false rather
// than testing anything. Find a cell that actually hosts at both sizes.
ok('the site moves when cell size changes, even though its machine does not', () => {
  for (let i = 0; i < 200; i++)
    for (let j = 0; j < 200; j++) {
      const a = wreckForCell(i, j, CS, SEED);
      const b = wreckForCell(i, j, CS * 2, SEED);
      if (!a || !b) continue;
      return (a.x !== b.x || a.y !== b.y) && a.morphSeed === b.morphSeed;
    }
  return false;
});

// ── distribution ───────────────────────────────────────────────────────────
ok('the gate holds close to WRECK_CHANCE', () => {
  const rate = sites.length / CELLS;
  return Math.abs(rate - WRECK_CHANCE) < 0.015;
});

ok('state shares match their constants', () => {
  const c = { HUSK: 0, CRITICAL: 0, FUNCTIONAL: 0 };
  for (const s of sites) c[s.state]++;
  const n = sites.length;
  return (
    Math.abs(c.HUSK / n - HUSK_SHARE) < 0.03 &&
    Math.abs(c.CRITICAL / n - CRITICAL_SHARE) < 0.03 &&
    Math.abs(c.FUNCTIONAL / n - FUNCTIONAL_SHARE) < 0.03
  );
});

ok('form shares match their constants', () => {
  const c = { buggy: 0, bot: 0, ship: 0 };
  for (const s of sites) c[s.form]++;
  const n = sites.length;
  return (
    Math.abs(c.buggy / n - BUGGY_SHARE) < 0.03 &&
    Math.abs(c.bot / n - BOT_SHARE) < 0.03 &&
    Math.abs(c.ship / n - SHIP_SHARE) < 0.03
  );
});

// Rarity has to invert value. A functional find is effectively a free morph, so
// if it ever became the common case the loop would be handing them out.
ok('a functional find is the rarest state', () => {
  const c = { HUSK: 0, CRITICAL: 0, FUNCTIONAL: 0 };
  for (const s of sites) c[s.state]++;
  return c.FUNCTIONAL < c.CRITICAL && c.CRITICAL < c.HUSK;
});

ok('every state and form combination is reachable', () => {
  const seen = new Set();
  for (const s of sites) seen.add(`${s.state}/${s.form}`);
  return seen.size === 9;
});

// ── the sites are usable ───────────────────────────────────────────────────
ok('sites land inside their own cell', () => {
  for (const s of sites.slice(0, 500)) {
    if (Math.floor(s.x / CS) !== s.ci || Math.floor(s.y / CS) !== s.cj) return false;
  }
  return true;
});

ok('no two sites share a key', () => {
  const keys = new Set();
  for (const s of sites) {
    if (keys.has(s.key)) return false;
    keys.add(s.key);
  }
  return true;
});

ok('headings cover the full circle -- wrecks lie at any angle', () => {
  const quad = [0, 0, 0, 0];
  for (const s of sites) quad[Math.floor((s.heading / (Math.PI * 2)) * 4) % 4]++;
  return quad.every((q) => q > sites.length * 0.15);
});

// The two seeds must be independent draws. Deriving both as
// `imul(ci,A) ^ imul(cj,B) ^ seed` collided 198 times in 8071 sites, and because
// both used that structure, every morphSeed collision was also a wreckSeed
// collision -- 2.5% of the map was byte-identical duplicate wrecks.
ok('no site is a duplicate of another', () => {
  const seen = new Set();
  for (const s of sites) {
    const k = `${s.morphSeed}/${s.wreckSeed}`;
    if (seen.has(k)) return false;
    seen.add(k);
  }
  return true;
});

ok('the machine seed and the tear seed are independent', () => {
  let same = 0;
  for (const s of sites) if (s.morphSeed === s.wreckSeed) same++;
  return same === 0;
});

// ── wrecksNear ─────────────────────────────────────────────────────────────
ok('wrecksNear finds the site the player is standing on', () => {
  const s = sites.find((x) => x.ci > 0 && x.cj > 0);
  const near = wrecksNear(s.x, s.y, CS, SEED, null, 2);
  return near.some((n) => n.key === s.key);
});

ok('wrecksNear honours the walkable gate', () => {
  const s = sites.find((x) => x.ci > 0 && x.cj > 0);
  const blocked = wrecksNear(s.x, s.y, CS, SEED, () => false, 2);
  return blocked.length === 0;
});

ok('a wider reach never returns fewer sites', () => {
  const a = wrecksNear(5000, 5000, CS, SEED, null, 1).length;
  const b = wrecksNear(5000, 5000, CS, SEED, null, 3).length;
  return b >= a;
});

ok('nearestWreck picks the closest, and distSqTo agrees', () => {
  const near = wrecksNear(9000, 9000, CS, SEED, null, 3);
  if (near.length < 2) return false;
  const n = nearestWreck(near, 9000, 9000);
  const d = distSqTo(n, 9000, 9000);
  return allOf(near, (s) => distSqTo(s, 9000, 9000) >= d - 1e-9);
});

ok('nearestWreck on an empty list is null, not a throw', () => nearestWreck([], 0, 0) === null);

// ── only a fresh wreck burns ───────────────────────────────────────────────
// Fire is a freshness clock, so the plume is a lead the player can follow. If a
// husk burned, the signal would never expire and every old wreck would smoke
// forever.
ok('only CRITICAL sites burn', () => {
  for (const s of sites) if (isBurning(s) !== (s.state === 'CRITICAL')) return false;
  return true;
});

// ── the genome actually reaches the map ────────────────────────────────────
// The whole point of routing wrecks through morphSeed: every family the
// generator can produce should turn up out there, not just a favoured few.
ok('rolled sites cover the full family vocabulary', () => {
  const fams = new Set();
  for (const s of sites.slice(0, 600)) {
    const sp = generateMorphSpec(s.morphSeed);
    fams.add(
      s.form === 'buggy'
        ? sp.body.buggy.family
        : s.form === 'bot'
          ? sp.body.bot.family
          : sp.body.ship.family,
    );
  }
  return fams.size >= 17; // 9 buggy + 5 bot + 5 ship = 19 available
});

// THE SPEC IS NOT THE GEOMETRY. The assertion above this one checks that rolled sites
// cover the family vocabulary -- and it passed for months while every buggy wreck on the
// map was the byte-identical machine, because the renderer called buildRover(palette),
// which has no dims or topo parameter, and silently discarded the family. Measured at the
// time: 1 distinct buggy geometry across 400 sites, against bot 119 and ship 84, on the
// form that is half of all sites.
//
// So this measures what is BUILT, per form, the way the scene builds it.
const paletteForGate = makePalette('DESERT');
const geomSig = (fs) =>
  fs.length +
  ':' +
  fs
    .slice(0, 60)
    .map((f) => f.p[0].map((v) => v.toFixed(2)).join(','))
    .join('|');
function builtFor(site) {
  const sp = generateMorphSpec(site.morphSeed);
  if (site.form === 'bot')
    return buildWalker(
      paletteForGate,
      { phase: 0, mov: 0, m: 1, t: 0 },
      sp.body.bot.dims,
      sp.body.bot.topo,
    );
  if (site.form === 'ship')
    return buildShip(
      paletteForGate,
      { s: 1, t: 0, gear: 1, thrust: 0 },
      sp.body.ship.dims,
      sp.body.ship.topo,
    );
  return buildProcBuggy(paletteForGate, sp);
}

for (const form of ['buggy', 'bot', 'ship']) {
  ok(`${form} wrecks are not all the same machine`, () => {
    const of = sites.filter((s) => s.form === form).slice(0, 120);
    if (of.length < 20) return false;
    const seen = new Set(of.map((s) => geomSig(builtFor(s))));
    // anything below "most sites differ" means a spec is being discarded somewhere
    return seen.size > of.length * 0.8;
  });
}

ok('every form builds finite geometry from its site seed', () => {
  for (const s of sites.slice(0, 90)) {
    const fs = builtFor(s);
    if (!fs.length) return false;
    if (!fs.every((f) => f.p.every((p) => p.every(Number.isFinite)))) return false;
  }
  return true;
});

ok('a site seed produces a complete, valid spec', () => {
  for (const s of sites.slice(0, 120)) {
    const sp = generateMorphSpec(s.morphSeed);
    if (!sp || !sp.body || !sp.body.buggy || !sp.body.bot || !sp.body.ship) return false;
    if (!sp.palette || !sp.archetype) return false;
  }
  return true;
});

console.log(`wreck-sites: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
