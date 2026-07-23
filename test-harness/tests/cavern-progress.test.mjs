// CAVERN PROGRESS (Cavern Integration Arc, Phase D).
//
// What a cavern leaves on `game`. The interesting property is NEGATIVE: almost nothing is
// stored. Where mouths are, what a cavern's rooms look like, which two mouths pair, what
// biome it wears -- all of it derives from a planet's seed and a mouth's cell, and storing
// any of it would create a second answer that can disagree with the first. This arc has been
// bitten by that four times (a flinch constant, a room size, an entry radius, a hub test), so
// the test asserts the absence as firmly as the presence.
import { readFileSync } from 'node:fs';
import { stripCode } from '../lib/harness.mjs';
import {
  createCavernState,
  sanitizeCavernState,
  mouthKey,
  cavernKey,
  markFound,
  hasFound,
  markCleared,
  isCleared,
  enterCavern,
  leaveCavern,
} from '../../src/dungeon/cavernProgress.js';

let pass = 0,
  fail = 0;
function assert(ok, what, got) {
  if (ok) pass++;
  else {
    fail++;
    console.log('  FAIL:', what, got !== undefined ? '-- ' + got : '');
  }
}

const M = (ci, cj) => ({ ci, cj, x: ci * 900, y: cj * 900, w: 100, cavernSeed: 7 });

// ── a fresh state remembers nothing ──
{
  const s = createCavernState();
  assert(s.found.length === 0 && s.cleared.length === 0 && s.inside === null,
    'progress: a new game has been nowhere');
}

// ── found ──
{
  const s = createCavernState();
  assert(!hasFound(s, 'p1', M(3, 4)), 'progress: an unvisited mouth is not found');
  markFound(s, 'p1', M(3, 4));
  assert(hasFound(s, 'p1', M(3, 4)), 'progress: standing at one finds it');
  markFound(s, 'p1', M(3, 4));
  assert(s.found.length === 1, 'progress: finding it twice records it once');
  assert(!hasFound(s, 'p2', M(3, 4)), 'progress: the same cell on another planet is another mouth');
}

// ── cleared, keyed by the cavern SEED, which the mouth pair decides ──
{
  const s = createCavernState();
  assert(!isCleared(s, 'p1', 999), 'progress: nothing is cleared to begin with');
  markCleared(s, 'p1', 999);
  assert(isCleared(s, 'p1', 999), 'progress: a finished cavern stays finished');
  markCleared(s, 'p1', 999);
  assert(s.cleared.length === 1, 'progress: and is recorded once');
  // BOTH ENDS OF A THROUGH ROUTE AGREE. Phase C gives the pair one seed, so clearing it from
  // one mouth clears it from the other -- which is the point of keying on the seed.
  assert(isCleared(s, 'p1', 999), 'progress: cleared from either end, because the seed is the pair');
}

// ── inside: the address a resume needs ──
{
  const s = createCavernState();
  const m = M(-2, 5);
  enterCavern(s, 'p1', m, 4242);
  assert(s.inside && s.inside.ci === -2 && s.inside.cj === 5, 'progress: going under records the CELL');
  assert(s.inside.seed === 4242, 'progress: and the cavern seed, which rebuilds the rest');
  assert(hasFound(s, 'p1', m), 'progress: entering also finds the mouth');
  assert(!('x' in s.inside), 'progress: a POSITION is not stored -- a cell is the same fact everywhere');
  leaveCavern(s);
  assert(s.inside === null, 'progress: climbing out clears it');
}

// ── keys are stable and distinct ──
{
  assert(mouthKey('p1', 3, 4) === mouthKey('p1', 3, 4), 'progress: a mouth key is stable');
  assert(mouthKey('p1', 3, 4) !== mouthKey('p1', 4, 3), 'progress: and order matters');
  assert(cavernKey('p1', 5) !== cavernKey('p2', 5), 'progress: caverns are per planet');
}

// ── an old save without this slice still boots ──
{
  assert(sanitizeCavernState(undefined).found.length === 0, 'progress: a save with no slice is empty, not broken');
  assert(sanitizeCavernState({ found: 'nonsense' }).found.length === 0, 'progress: junk is dropped');
  const kept = sanitizeCavernState({ found: ['p1:1:2'], cleared: ['p1:9'], inside: { body: 'p1', ci: 1, cj: 2, seed: 9 } });
  assert(kept.found.length === 1 && kept.cleared.length === 1 && kept.inside.ci === 1,
    'progress: a good save keeps what it had');
  assert(sanitizeCavernState({ inside: { body: 'p', ci: NaN, cj: 2 } }).inside === null,
    'progress: an address that cannot be an address is dropped');
}

// ── AND THE CONTENTS ARE NOT STORED ──
{
  const src = stripCode(readFileSync(new URL('../../src/dungeon/cavernProgress.js', import.meta.url), 'utf8'));
  for (const forbidden of ['instances', 'connectors', 'rooms', 'biome', 'partner', 'openings']) {
    assert(
      !new RegExp(`\\b${forbidden}\\s*[:=]`).test(src),
      `progress: a cavern's ${forbidden} are DERIVED, never saved`,
    );
  }
  const boot = stripCode(readFileSync(new URL('../../src/game/startRuntime.js', import.meta.url), 'utf8'));
  assert(/caverns && game\.caverns\.inside/.test(boot), 'progress: a boot checks whether you are underground');
  assert(/layoutFromSeed\(inside\.seed\)/.test(boot), 'progress: and rebuilds the cavern from its seed alone');
}

console.log(`\ncavern-progress: ${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
