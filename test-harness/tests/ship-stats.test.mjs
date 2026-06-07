// Ship movement stats (pure). Determinism, bounds, Fighter baseline, and the
// class fantasy (Scout nimble/light, Hauler heavy/sluggish). See
// docs/bible/03-Systems/Ships.md (Movement stats).

import { shipStats } from '../../src/sprite/ship/stats.js';
import { SHIP_ARCHETYPES, defaultShipSpec, randomShipSpec } from '../../src/sprite/ship/index.js';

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

// ── determinism ──
ok('deterministic', () => {
  const s = randomShipSpec(7);
  return JSON.stringify(shipStats(s)) === JSON.stringify(shipStats(s));
});

// ── Fighter (default spindle) is the ~1.0 baseline ──
const ref = shipStats(defaultShipSpec());
ok('fighter role', ref.role === 'fighter');
ok('fighter speed ~1', Math.abs(ref.speed - 1) < 0.01);
ok('fighter agility ~1', Math.abs(ref.agility - 1) < 0.01);
ok('fighter weight ~1', Math.abs(ref.weight - 1) < 0.01);

// ── role maps from profile ──
ok('slab -> scout', shipStats({ hull: { profile: 'slab' } }).role === 'scout');
ok('wedge -> hauler', shipStats({ hull: { profile: 'wedge' } }).role === 'hauler');

// ── bounds + finite over a random sweep ──
ok('sweep finite + in band', () => {
  for (let i = 0; i < 3000; i++) {
    const t = shipStats(randomShipSpec(i * 3 + 1));
    for (const k of ['speed', 'agility', 'weight', 'mass', 'thrust']) {
      if (!Number.isFinite(t[k])) return false;
    }
    if (t.speed < 0.5 || t.speed > 1.75) return false;
    if (t.agility < 0.45 || t.agility > 1.85) return false;
    if (t.weight < 0.4 || t.weight > 2.25) return false;
    // combat stats: firepower is 0 (unarmed) or in band; durability in band
    if (!Number.isFinite(t.firepower) || !Number.isFinite(t.durability)) return false;
    if (t.firepower !== 0 && (t.firepower < 0.6 || t.firepower > 1.4)) return false;
    if (t.durability < 0.45 || t.durability > 2.2) return false;
  }
  return true;
});

// ── defensive: empty / garbage spec falls back to the baseline, no throw ──
ok('empty spec safe', () => {
  const t = shipStats({});
  return t.role === 'fighter' && Number.isFinite(t.speed);
});
ok('null spec safe', () => Number.isFinite(shipStats(null).speed));

// ── class fantasy on the archetype averages ──
const avg = {
  scout: { s: 0, a: 0, w: 0, n: 0 },
  fighter: { s: 0, a: 0, w: 0, n: 0 },
  hauler: { s: 0, a: 0, w: 0, n: 0 },
};
for (const a of SHIP_ARCHETYPES) {
  const t = shipStats(a.spec);
  const g = avg[t.role];
  g.s += t.speed;
  g.a += t.agility;
  g.w += t.weight;
  g.n++;
}
const A = (r) => ({ s: avg[r].s / avg[r].n, a: avg[r].a / avg[r].n, w: avg[r].w / avg[r].n });
const sc = A('scout');
const fi = A('fighter');
const ha = A('hauler');
ok('scout lightest', sc.w < fi.w && fi.w < ha.w);
ok('scout most agile', sc.a > fi.a && fi.a > ha.a);
ok('hauler slowest', ha.s < fi.s && ha.s < sc.s);

// ── combat stats (model A: hull = survive, weapon = damage) ──
ok('fighter firepower ~1', Math.abs(ref.firepower - 1) < 0.01);
ok('fighter durability ~1', Math.abs(ref.durability - 1) < 0.01);
ok('unarmed -> 0 firepower', shipStats({ weapons: { style: 'none' } }).firepower === 0);
ok('hardpoint -> armed', shipStats({ weapons: { style: 'hardpoint', count: 1 } }).firepower > 0);
// durability is hull-driven: heavier hull is tankier, regardless of class
ok('durability tracks weight', () => {
  const light = shipStats({ hull: { profile: 'slab', length: 12, beam: 6 } }).durability;
  const heavy = shipStats({ hull: { profile: 'wedge', length: 60, beam: 36 } }).durability;
  return light < 1 && heavy > 1 && light < heavy;
});
// model A: class does NOT scale damage - an armed Scout and armed Hauler with the
// same engine intensity hit the same (firepower is weapon/intensity-driven only).
ok('class does not scale firepower', () => {
  const armed = { style: 'hardpoint', count: 2, system: 'arm' };
  const eng = { count: 2, size: 2, intensity: 0.65 };
  const scout = shipStats({ hull: { profile: 'slab' }, engines: eng, weapons: armed }).firepower;
  const hauler = shipStats({ hull: { profile: 'wedge' }, engines: eng, weapons: armed }).firepower;
  return Math.abs(scout - hauler) < 0.001;
});

console.log(`ship-stats: ${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
