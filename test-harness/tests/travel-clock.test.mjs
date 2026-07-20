// The travel clock. wages.js was correct and inert for want of this counter, so
// the assertions here are about the mechanic actually FIRING: a clock that never
// ticks, or a payroll that never charges, would leave every wage test green
// while crew stayed free forever.
import { createGameState } from '../../src/game/gameState.js';
import { advanceTravel, systemsVisited } from '../../src/game/travelClock.js';
import { generate } from '../../src/starfarer/generator.js';
import { countStack } from '../../src/inventory/stacks.js';
import { isRunOver } from '../../src/starfarer/roster.js';

let pass = 0,
  fail = 0;
const ok = (name, fn) => {
  let r = false;
  try {
    r = fn();
  } catch (e) {
    r = false;
    if (process.env.VERBOSE) console.error(name, e);
  }
  if (r) pass++;
  else {
    fail++;
    console.log('FAIL:', name);
  }
};
const mk = (n, wage, every = 1) => ({
  ...generate(n),
  lastPaidAt: 0,
  alive: true,
  wageGlint: wage,
  payEvery: every,
});
const world = (glint, crew) => {
  const g = createGameState(1);
  g.location.systemSeed = 1;
  g.ship.cargo = [{ id: 'glint', qty: glint }];
  g.crew.starfarers = crew;
  g.crew.activeId = crew.length ? crew[0].id : null;
  return g;
};
const travel = (g, to) => {
  const prev = g.location.systemSeed;
  g.location.systemSeed = to;
  return advanceTravel(g, prev);
};

// the clock
ok('a new game starts at zero systems', () => systemsVisited(createGameState(1)) === 0);
ok('arriving somewhere new advances the count', () => {
  const g = world(500, []);
  travel(g, 2);
  return systemsVisited(g) === 1;
});
ok('re-entering the SAME system is not travel', () => {
  const g = world(500, []);
  travel(g, 2);
  const r = advanceTravel(g, 2);
  return r === null && systemsVisited(g) === 1;
});
ok('the count accumulates across a run', () => {
  const g = world(500, []);
  for (let i = 2; i <= 6; i++) travel(g, i);
  return systemsVisited(g) === 5;
});

// the payroll actually charges
ok('arriving charges the crew who are due', () => {
  const g = world(500, [mk(1, 30)]);
  const r = travel(g, 2);
  return r.spent === 30 && countStack(g.ship.cargo, 'glint') === 470;
});
ok('crew on payEvery 3 are not billed every system', () => {
  const g = world(500, [mk(1, 30, 3)]);
  const a = travel(g, 2).spent;
  const b = travel(g, 3).spent;
  const c = travel(g, 4).spent;
  return a === 0 && b === 0 && c === 30;
});
ok('an empty roster costs nothing and still ticks', () => {
  const g = world(500, []);
  const r = travel(g, 2);
  return r.spent === 0 && r.systemsVisited === 1;
});

// the rule bites
ok('a short purse loses the DEAREST and keeps the most hands', () => {
  const g = world(40, [mk(1, 90), mk(2, 25), mk(3, 15)]);
  const r = travel(g, 2);
  return (
    r.departed.length === 1 &&
    r.departed[0].wageGlint === 90 &&
    g.crew.starfarers.length === 2 &&
    r.spent === 40
  );
});
ok('an empty purse loses everyone who was due', () => {
  const g = world(0, [mk(1, 30), mk(2, 40)]);
  const r = travel(g, 2);
  return r.departed.length === 2 && g.crew.starfarers.length === 0;
});
ok('a departed ACTIVE crew is replaced by a survivor', () => {
  const g = world(40, [mk(1, 90), mk(2, 25), mk(3, 15)]);
  travel(g, 2);
  return g.crew.activeId != null && g.crew.starfarers.some((s) => s.id === g.crew.activeId);
});
ok('starving out the last crew ends the run', () => {
  const g = world(0, [mk(1, 30)]);
  travel(g, 2);
  return isRunOver(g.crew);
});
ok('being paid resets the clock for that starfarer', () => {
  const g = world(500, [mk(1, 30, 2)]);
  travel(g, 2);
  travel(g, 3); // paid here (2 systems on)
  const spentAt4 = travel(g, 4).spent;
  return spentAt4 === 0; // only 1 system since payment
});
ok('the hold is never overdrawn', () => {
  const g = world(50, [mk(1, 90), mk(2, 40)]);
  travel(g, 2);
  return countStack(g.ship.cargo, 'glint') >= 0;
});

console.log(`travel-clock: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
