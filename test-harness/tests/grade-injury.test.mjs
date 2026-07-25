// Injury + travel (Grade Arc S7). The zero-Hitpoints law replaces the interim
// cavern respawn: grade-weighted survive-as-injured, injured usable, injured
// at zero dies with NO roll; injuries heal after three systems on the wage
// clock; the CRITICAL wreck spill re-keys off the dead Storage stat onto the
// wreck's grade. The rng is injectable so BOTH branches are proven, not
// sampled.
import { resolveZeroHitpoints, isInjured, healInjuries } from '../../src/starfarer/injury.js';
import { INJURY_SURVIVE_PCT, HEAL_SYSTEMS, WRECK_SPILL_UNITS } from '../../src/grade/ladder.js';
import { generate } from '../../src/starfarer/generator.js';
import { advanceTravel } from '../../src/game/travelClock.js';
import { createGameState } from '../../src/game/gameState.js';
import { createCavernSim } from '../../src/dungeon/cavernSim.js';
import { wreckYield } from '../../src/space/wreckYield.js';
import { generateMorphSpec } from '../../src/morph/morphgen.js';
import { readFileSync } from 'node:fs';
import { harness, stripCode } from '../lib/harness.mjs';

const t = harness('grade-injury');
const ok = t.ok;

const lucky = () => 0; // rolls under any pct: survive
const doomed = () => 0.999; // rolls over every pct: death

// ── the roll itself, both branches proven ──
ok('a healthy crew member can roll INJURED and is stamped with the clock', () => {
  const sf = generate(101);
  const v = resolveZeroHitpoints(sf, 7, lucky);
  return v === 'injured' && isInjured(sf) && sf.injured.at === 7;
});
ok('the roll can come up DEATH and stamps nothing', () => {
  const sf = generate(102);
  const v = resolveZeroHitpoints(sf, 7, doomed);
  return v === 'dead' && !isInjured(sf);
});
ok('INJURED AT ZERO DIES, NO ROLL -- even a lucky rng never fires', () => {
  const sf = generate(103);
  resolveZeroHitpoints(sf, 1, lucky); // now injured
  let rolled = false;
  const spy = () => {
    rolled = true;
    return 0;
  };
  const v = resolveZeroHitpoints(sf, 2, spy);
  return v === 'dead' && rolled === false;
});
ok('the survive weights are the ladder table (E 50, S+ 90)', () => {
  return INJURY_SURVIVE_PCT.E === 50 && INJURY_SURVIVE_PCT['S+'] === 90;
});

// ── the heal clock ──
ok('an injury heals after exactly HEAL_SYSTEMS systems, not before', () => {
  const sf = generate(104);
  resolveZeroHitpoints(sf, 10, lucky);
  const crew = [sf];
  const early = healInjuries(crew, 10 + HEAL_SYSTEMS - 1);
  const due = healInjuries(crew, 10 + HEAL_SYSTEMS);
  return early === 0 && isInjured(sf) === false === (due === 1) && due === 1 && !sf.injured;
});
ok('the arrival seam heals: advanceTravel walks the clock past the wound', () => {
  const g = createGameState(0x71);
  // A run seeds one crew member (Module Unlock Arc S2); this leg heals THEM.
  // RECORD IDENTITY IS NOT STABLE across a travel tick: settlePayroll is a
  // pure slice transform, so every PAID record is replaced by a shallow clone
  // and the caller assigns the new array back. Hold the ID, never the object.
  const sfId = g.crew.starfarers[0].id;
  const sf = g.crew.starfarers[0];
  g.crew.activeId = sfId;
  g.progress.systemsVisited = 4;
  sf.lastPaidAt = 4; // keep the payroll quiet: this leg tests the HEAL clock
  g.ship.cargo.push({ id: 'glint', qty: 999 });
  resolveZeroHitpoints(sf, 4, lucky);
  // three arrivals at new systems ride the wage clock past HEAL_SYSTEMS
  for (let i = 0; i < HEAL_SYSTEMS; i++) {
    const prev = g.location.systemSeed;
    g.location.systemSeed = 9000 + i;
    advanceTravel(g, prev);
  }
  return !isInjured(g.crew.starfarers.find((x) => x.id === sfId));
});

// ── the sim's verdict flow ──
const field = { walkable: () => true, hfAt: () => 0 };
const downTo = (sim) => {
  sim.hitPlayer(1);
  // ride the defeat beat out -- the SCENE owns the clock (sim.t), so the
  // headless rig advances it the way cavernScene does every frame
  for (let i = 0; i < 400 && !(sim.hp > 0 || sim.pilotDead); i++) {
    sim.t += 0.016;
    sim.step(0.016, 0, 0);
  }
};
ok('a RESPAWN verdict refills the pool and the sim fights on', () => {
  const crew = { hitpoints: 1, speedPct: 100, weapon: { cls: 'rifle', grade: 'E' } };
  const sim = createCavernSim({ field, crew, onPilotDown: () => ({ respawn: true }) });
  sim.setWorld({ comp: null, nav: null, encRoll: null, zone: { active: false, takeSpawn: () => null, waveI: 0, clearActive: () => {} },
  });
  sim.place(0, 0);
  downTo(sim);
  return sim.hp === 1 && sim.pilotDead === false && sim.downs === 1;
});
ok('a DEATH verdict freezes the sim: the pilot does not get up', () => {
  const crew = { hitpoints: 1, speedPct: 100, weapon: { cls: 'rifle', grade: 'E' } };
  const sim = createCavernSim({ field, crew, onPilotDown: () => ({ respawn: false }) });
  sim.setWorld({ comp: null, nav: null, encRoll: null, zone: { active: false, takeSpawn: () => null, waveI: 0, clearActive: () => {} },
  });
  sim.place(0, 0);
  downTo(sim);
  return sim.pilotDead === true && sim.hp === 0;
});

ok('a dead pilot walking out is never sealed into a fresh encounter', () => {
  const crew = { hitpoints: 1, speedPct: 100, weapon: { cls: 'rifle', grade: 'E' } };
  let sealed = 0;
  const sim = createCavernSim({ field, crew, onPilotDown: () => ({ respawn: false }) });
  sim.setWorld({
    comp: { openings: [] },
    nav: null,
    encRoll: { componentGrid: { cell: 8, cols: 4, rows: 4, ids: new Int32Array(16) } },
    zone: {
      active: false,
      waveI: 0,
      clearActive: () => {},
      takeSpawn: () => null,
      tryEnter: () => {
        sealed++;
        return null;
      },
    },
  });
  sim.place(0, 0);
  downTo(sim);
  const sealsAtDeath = sealed;
  for (let i = 0; i < 30; i++) {
    sim.t += 0.016;
    sim.step(0.016, 1, 0); // the carry-out walks
  }
  return sim.pilotDead === true && sealed === sealsAtDeath;
});

// ── the promotion law (re-anchored from the retired handleDeath legs, S1) ──
// The old blood-mark handleDeath carried these: a death reassigns the active
// pointer to a living member, and an empty roster leaves activeId null (the
// run-over state). The law is LIVE in the cavern's death branch -- these legs
// follow it there rather than dying with its old implementation.
const cavernSrc = stripCode(
  readFileSync(new URL('../../src/dungeon/cavernScene.js', import.meta.url), 'utf8'),
);
ok('a cavern death kills through the record primitive, never by hand', () => {
  return cavernSrc.includes("kill(sf, { cause: 'cavern-hitpoints' })") && !cavernSrc.includes('sf.alive = false');
});
ok('a cavern death promotes a living survivor, or nulls the active pointer', () => {
  return (
    cavernSrc.includes('.find((x) => x && x.alive)') &&
    cavernSrc.includes('setActive(g.crew, next.id)') &&
    cavernSrc.includes('g.crew.activeId = null')
  );
});

// ── the grade spill ──
ok('a CRITICAL wreck spills the TABLE by its grade -- no jitter, no Storage', () => {
  const spPlus = generateMorphSpec(6001, { grade: 'S+' });
  const e = generateMorphSpec(6002, { grade: 'E' });
  const a = wreckYield({ state: 'CRITICAL', wreckSeed: 6001 }, spPlus, 'barren');
  const b = wreckYield({ state: 'CRITICAL', wreckSeed: 6002 }, e, 'barren');
  const c = wreckYield({ state: 'CRITICAL', wreckSeed: 6003 }, e, 'gas_giant');
  return (
    a.spill === WRECK_SPILL_UNITS['S+'] &&
    a.spill === 14 &&
    b.spill === WRECK_SPILL_UNITS.E &&
    b.spill === 4 &&
    c.spill === 0 // no surface material, nothing spilled
  );
});

t.done();
