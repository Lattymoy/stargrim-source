// The danger meter. The assertions that matter are the RATCHET and the reset
// boundary: a meter that quietly decays, or one that resets on the wrong event,
// would leave the surface playable and remove the entire reason to move on.
import {
  danger,
  dangerBand,
  dangerLevel,
  raiseDanger,
  resetDangerOnGalaxy,
  DANGER_BANDS,
  DANGER_PER_UNIT,
} from '../../src/game/danger.js';
import { createGameState } from '../../src/game/gameState.js';
import { advanceTravel } from '../../src/game/travelClock.js';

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

ok('a new game starts at zero danger', () => danger(createGameState(1)) === 0);
ok('a fresh galaxy is the quietest band', () => dangerBand(createGameState(1)).id === 'quiet');

// the ratchet
ok('extraction raises the meter', () => {
  const g = createGameState(1);
  raiseDanger(g, 10);
  return danger(g) === 10 * DANGER_PER_UNIT;
});
ok('IT ONLY GOES UP — repeated extraction never lowers it', () => {
  const g = createGameState(1);
  let prev = -1;
  for (let i = 0; i < 30; i++) {
    raiseDanger(g, 3);
    if (danger(g) < prev) return false;
    prev = danger(g);
  }
  return danger(g) > 0;
});
ok('extracting nothing changes nothing', () => {
  const g = createGameState(1);
  raiseDanger(g, 5);
  const d = danger(g);
  raiseDanger(g, 0);
  raiseDanger(g, -50);
  return danger(g) === d;
});
ok('travelling between SYSTEMS does not lower it', () => {
  const g = createGameState(1);
  g.location.galaxySeed = 1;
  g.location.systemSeed = 1;
  raiseDanger(g, 40);
  const d = danger(g);
  g.location.systemSeed = 2;
  advanceTravel(g, 1);
  return danger(g) === d;
});

// the reset boundary
ok('crossing to a NEW galaxy wipes it', () => {
  const g = createGameState(1);
  resetDangerOnGalaxy(g, 10);
  raiseDanger(g, 100);
  const wiped = resetDangerOnGalaxy(g, 11);
  return wiped === true && danger(g) === 0;
});
ok('re-entering the SAME galaxy cannot launder danger', () => {
  const g = createGameState(1);
  resetDangerOnGalaxy(g, 10);
  raiseDanger(g, 100);
  const d = danger(g);
  return resetDangerOnGalaxy(g, 10) === false && danger(g) === d;
});
ok('a galaxy change through the travel hook resets it', () => {
  const g = createGameState(1);
  g.location.galaxySeed = 1;
  g.location.systemSeed = 1;
  advanceTravel(g, null);
  raiseDanger(g, 90);
  g.location.galaxySeed = 2;
  g.location.systemSeed = 5;
  advanceTravel(g, 1);
  return danger(g) === 0;
});

// the bands
ok('bands are contiguous and cover every value', () => {
  for (let i = 1; i < DANGER_BANDS.length; i++) {
    if (DANGER_BANDS[i].from !== DANGER_BANDS[i - 1].to) return false;
  }
  return DANGER_BANDS[0].from === 0 && DANGER_BANDS[DANGER_BANDS.length - 1].to === Infinity;
});
ok('the meter climbs through every band in order', () => {
  const g = createGameState(1);
  const seen = [];
  for (let i = 0; i < 200; i++) {
    const b = dangerBand(g).id;
    if (seen[seen.length - 1] !== b) seen.push(b);
    raiseDanger(g, 1);
  }
  return seen.join(',') === DANGER_BANDS.map((b) => b.id).join(',');
});
ok('the ramp stays inside 0..1 and saturates', () => {
  const g = createGameState(1);
  if (dangerLevel(g) !== 0) return false;
  raiseDanger(g, 10000);
  return dangerLevel(g) === 1;
});
ok('the ramp rises with the meter', () => {
  const g = createGameState(1);
  raiseDanger(g, 20);
  const a = dangerLevel(g);
  raiseDanger(g, 20);
  return dangerLevel(g) > a;
});

console.log(`danger: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
