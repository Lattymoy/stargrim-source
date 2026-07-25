// The ENGINE + danger tilt (Grade Arc S8) -- QO's law made mechanism: both
// SHIFT the grade rolls upward, never cap, stacking additively into one knob
// k applied as weight_i x (1+k)^i over the LADDER. k = 0 is the identity, so
// every displacement pin in the suite still stands untouched.
import {
  tiltWeights,
  ENGINE_ROLL_SHIFT,
  DANGER_ROLL_SHIFT,
  LADDER,
  ROLL_WEIGHTS,
} from '../../src/grade/ladder.js';
import { engineShiftK, rollShiftK } from '../../src/vessel/moduleEffects.js';
import { generate, rollCrewWeapon } from '../../src/starfarer/generator.js';
import { generateMorphSpec } from '../../src/morph/morphgen.js';
import { createGameState } from '../../src/game/gameState.js';
import { setWreckSessionTilt, wreckSpecOf } from '../../src/space/wreckSpec.js';
import { readFileSync } from 'node:fs';
import { harness, stripCode } from '../lib/harness.mjs';

const t = harness('grade-engine');
const ok = t.ok;

const PAIRS = LADDER.map((g) => [g, ROLL_WEIGHTS[g]]);
const meanIdx = (roll, n = 400) => {
  let sum = 0;
  for (let i = 0; i < n; i++) sum += LADDER.indexOf(roll(i));
  return sum / n;
};

// ── the tilt law itself ──
ok('k = 0 is the identity; the pairs come back untouched', () => {
  const out = tiltWeights(PAIRS, 0);
  return out === PAIRS || JSON.stringify(out) === JSON.stringify(PAIRS);
});
ok('the tilt is geometric by LADDER index and never zeros a rung', () => {
  const out = tiltWeights(PAIRS, 0.5);
  return (
    Math.abs(out[6][1] - ROLL_WEIGHTS['S+'] * Math.pow(1.5, 6)) < 1e-9 &&
    out.every(([, w]) => w > 0) &&
    out[0][1] === ROLL_WEIGHTS.E
  );
});
ok('the composed k stacks ENGINE and danger additively', () => {
  const g = createGameState(0x81);
  g.ship.modules.push({ type: 'engine', col: 3, row: 3, w: 2, h: 2, grade: 'S+' });
  g.progress.danger = 100; // the HUNTING band
  const k = rollShiftK(g);
  return (
    Math.abs(k - (ENGINE_ROLL_SHIFT['S+'] + DANGER_ROLL_SHIFT.hunting)) < 1e-9 &&
    Math.abs(engineShiftK(g.ship.modules) - ENGINE_ROLL_SHIFT['S+']) < 1e-9
  );
});
ok('a fresh E game composes k = 0: the start is untouched', () => {
  return rollShiftK(createGameState(0x82)) === 0;
});

// ── the three rolls ride the knob, and k = 0 keeps every pin ──
ok('generate: the 424242 pin stands at k = 0; the tilt lifts the mean grade', () => {
  const pin = generate(424242);
  const base = meanIdx((i) => generate(3e6 + i).grade);
  const hi = meanIdx((i) => generate(3e6 + i, { rollK: 1.5 }).grade);
  return pin.grade === 'C' && pin.name === 'Basalt' && hi > base + 1;
});
ok('rollCrewWeapon: one draw either way; the tilt lifts, the pin stands', () => {
  const a = rollCrewWeapon(7777);
  const b = rollCrewWeapon(7777, null, 0);
  const base = meanIdx((i) => rollCrewWeapon(4e6 + i).grade);
  const hi = meanIdx((i) => rollCrewWeapon(4e6 + i, null, 1.5).grade);
  return a.cls === b.cls && a.grade === b.grade && hi > base + 1;
});
ok('generateMorphSpec: the 123456789 pin stands at k = 0; the tilt lifts', () => {
  const pin = generateMorphSpec(123456789);
  const base = meanIdx((i) => generateMorphSpec(5e6 + i).grade);
  const hi = meanIdx((i) => generateMorphSpec(5e6 + i, { rollK: 1.5 }).grade);
  return pin.name === 'OMN-77 VOIDLILY' && hi > base + 1;
});

// ── the wires: the session tilt at the surface, the frozen books ──
const sceneSrc = stripCode(
  readFileSync(new URL('../../src/space/surfaceScene.js', import.meta.url), 'utf8'),
);
const stationSrc = stripCode(
  readFileSync(new URL('../../src/ui/stationPanelController.js', import.meta.url), 'utf8'),
);
ok('the surface fixes the session tilt at entry through the one spec seam', () => {
  return sceneSrc.includes('setWreckSessionTilt(rollShiftK(game),');
});
ok('the SAME landing keeps its tilt and its births across re-entry (the cavern round trip)', () => {
  setWreckSessionTilt(2.5, 'L1');
  const w = { key: 'gate:rt', morphSeed: 13579 };
  const a = wreckSpecOf(w);
  setWreckSessionTilt(0, 'L1'); // re-enter the SAME landing with a new k: ignored
  const b = wreckSpecOf(w);
  setWreckSessionTilt(0, 'L2'); // a NEW landing drops the session whole
  const c = wreckSpecOf(w);
  return a === b && c !== a;
});
ok('the spec seam births ONCE per key and honors a carried spec', () => {
  setWreckSessionTilt(0, 'L3');
  const w = { key: 'gate:1', morphSeed: 987654 };
  const a = wreckSpecOf(w);
  const b = wreckSpecOf(w);
  const carried = { key: 'gate:2', morphSeed: 1, spec: { name: 'CARRIED' } };
  setWreckSessionTilt(2.5, 'L4');
  const tilted = wreckSpecOf({ key: 'gate:1', morphSeed: 987654 });
  return a === b && wreckSpecOf(carried).name === 'CARRIED' && tilted !== a;
});
ok('the station books FREEZE the pool: one tilted roll, stored, reused', () => {
  return stationSrc.includes('if (!b.pool) b.pool = buildPool(stationId, rollShiftK(this.game))');
});

t.done();
