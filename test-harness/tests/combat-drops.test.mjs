// COMBAT DROPS — what a kill leaves, shared by the surface and the cavern.
//
// The cavern paid NOTHING for a fight until 2026-07-21: it came out of the prototype walk
// view, whose fights existed to tune enemy behaviour, and Phase 0's discipline was to change
// nothing while extracting -- so the prototype's silence came across intact and nobody
// noticed, because no test asked what a kill was worth.
import { readFileSync } from 'node:fs';
import { stripCode } from '../lib/harness.mjs';
import {
  makeDrop,
  dropsForKill,
  updateDrops,
  startVacuum,
  dropBob,
  GLINT_PER_KILL,
  CORE_DROP_CHANCE,
  VAC_DUR,
} from '../../src/space/combatDrops.js';

let pass = 0,
  fail = 0;
function assert(ok, what, got) {
  if (ok) pass++;
  else {
    fail++;
    console.log('  FAIL:', what, got !== undefined ? '-- ' + got : '');
  }
}

// ── a kill always pays ──
{
  let cores = 0;
  const N = 4000;
  for (let i = 0; i < N; i++) {
    const d = dropsForKill(0, 0);
    assert(d.length >= 1, 'drops: every kill drops something');
    assert(d[0].kind === 'glint' && d[0].amt === GLINT_PER_KILL, 'drops: glint, at the shared value');
    if (d.length > 1) {
      cores++;
      assert(d[1].kind === 'core', 'drops: the rare second drop is a core');
    }
    if (i > 3) break; // the per-kill assertions only need a few; the rate needs the rest
  }
  for (let i = 0; i < N; i++) if (dropsForKill(0, 0).length > 1) cores++;
  const rate = cores / N;
  assert(
    Math.abs(rate - CORE_DROP_CHANCE) < 0.02,
    'drops: the core rate matches CORE_DROP_CHANCE over 4,000 kills',
    rate.toFixed(3),
  );
}

// ── it falls, and it settles ──
{
  const d = [makeDrop(0, 0, 'glint', 8)];
  assert(d[0].z > 0, 'drops: a blob pops off the body');
  for (let i = 0; i < 200; i++) updateDrops(d, 0.016, 999, 999);
  assert(d[0].z === 0 && d[0].vz === 0, 'drops: and settles on the ground');
  assert(d.length === 1, 'drops: settling does not bank it -- you have to sweep');
  assert(Math.abs(dropBob(d[0])) <= 1.5, 'drops: a settled blob bobs, within its amplitude');
}

// ── the sweep delivers, and only then ──
{
  const d = dropsForKill(200, 0);
  for (let i = 0; i < 200; i++) updateDrops(d, 0.016, 0, 0);
  assert(d.length >= 1, 'drops: loot stays put while the fight runs');
  startVacuum(d, 0, 0);
  let banked = [];
  let t = 0;
  while (d.length && t < 2) {
    banked = banked.concat(updateDrops(d, 0.016, 0, 0));
    t += 0.016;
  }
  assert(d.length === 0, 'drops: the sweep clears the ground');
  assert(banked.length >= 1, 'drops: and hands the caller what arrived');
  assert(t <= VAC_DUR + 0.1, 'drops: within its stated duration', t.toFixed(2));
}

// ── the two scenes share the model, not a copy of it ──
{
  const surf = stripCode(readFileSync(new URL('../../src/space/surfaceWorld.js', import.meta.url), 'utf8'));
  const cav = stripCode(readFileSync(new URL('../../src/dungeon/cavernSim.js', import.meta.url), 'utf8'));
  assert(/from '\.\/combatDrops\.js'/.test(surf), 'drops: the surface imports the model');
  assert(/from '\.\.\/space\/combatDrops\.js'/.test(cav), 'drops: and so does the cavern');
  assert(!/const GLINT_PER_KILL/.test(surf), 'drops: the surface keeps no copy of the value');
  assert(/dropsForKill\(/.test(cav), 'drops: a cavern kill pays');
  assert(/startVacuum\(/.test(cav), 'drops: and a cleared cavern sweeps the room');
}

console.log(`\ncombat-drops: ${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
