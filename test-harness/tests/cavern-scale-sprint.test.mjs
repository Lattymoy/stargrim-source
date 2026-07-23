import { readFileSync } from 'node:fs';
import { harness, stripCode } from '../lib/harness.mjs';
import { driveFoot } from '../../src/morph/drive.js';
import { FOE_HEIGHT_U } from '../../src/dungeon/cavernBodies.js';
import { RUN_GAIT, buildFigure, figurePalette } from '../../src/ui/figure.js';
import { PLAYER_HEIGHT_U } from '../../src/dungeon/cavernPlayer.js';
import { CAVERN_FOOT_SPEED, CAVERN_GAIT_SCALE } from '../../src/dungeon/cavernSim.js';

const t = harness('cavern-scale-sprint');
const near = (a, b, eps = 1e-6) => Math.abs(a - b) <= eps;

t.ok(
  'enemy billboard height consumes the measured player scale contract',
  () => FOE_HEIGHT_U === PLAYER_HEIGHT_U && PLAYER_HEIGHT_U === 33,
);
t.ok('cavern full-stick pace is a committed sprint', () => CAVERN_FOOT_SPEED === 112);
t.ok('cavern gait cadence is explicitly increased', () => CAVERN_GAIT_SCALE === 2.2);

// THE STRIDE LOCK. Speed and gait are one dial: their ratio is how far the figure travels per
// cycle of the walk, and Mac locked that look by eye at 84/1.65. A speed raise that leaves the
// gait behind is a skate -- the legs stop carrying the ground crossed -- and nothing else in
// the suite can see it, because both constants stay individually plausible. This is the
// assertion that fails when the two drift apart.
t.ok('the sprint stride is the eye-locked one: speed and gait moved together', () => {
  const LOCKED_STRIDE = 84 / 1.65;
  return near(CAVERN_FOOT_SPEED / CAVERN_GAIT_SCALE, LOCKED_STRIDE, 1e-9);
});

t.ok('full-stick cavern input travels more than 80 world units in one second', () => {
  const st = { x: 0, y: 0, heading: 0, mov: 0, run: 0, phase: 0 };
  driveFoot(st, 1, 0, 1, () => true, CAVERN_FOOT_SPEED, CAVERN_GAIT_SCALE);
  return st.x > 80 && near(st.y, 0) && st.run > 0.9;
});

t.ok('the sprint cadence advances faster than the default surface gait', () => {
  const base = { x: 0, y: 0, heading: 0, mov: 1, run: 1, phase: 0 };
  const sprint = { ...base };
  driveFoot(base, 1, 0, 0.25, () => true, 32, 1);
  driveFoot(sprint, 1, 0, 0.25, () => true, CAVERN_FOOT_SPEED, CAVERN_GAIT_SCALE);
  return sprint.phase > base.phase * 1.5;
});

const bodiesSrc = stripCode(readFileSync('src/dungeon/cavernBodies.js', 'utf8'));
// The law here never changed -- a foe's size comes from the shared height contract, never
// from a magic number at the draw site. The MECHANISM did: there is no slab fallback left to
// derive a rectangle for, because every kind is a figure now, so the contract is that foes
// blit through the player's own numbers. FOE_HEIGHT_U === PLAYER_HEIGHT_U is asserted above.
t.ok(
  'foe bodies derive their dimensions from the shared body height',
  () =>
    bodiesSrc.includes('FIG_SCALE = 20 / 16') &&
    bodiesSrc.includes('FOE_HEIGHT_U = PLAYER_HEIGHT_U') &&
    !bodiesSrc.includes('fillRect(sx - 3, sy - 8'),
);

const playerSrc = stripCode(readFileSync('src/dungeon/cavernPlayer.js', 'utf8'));
t.ok(
  'player rendering consumes true run state and a persistent rifle carry layer',
  () =>
    playerSrc.includes('run: P.figRun') &&
    playerSrc.includes('rifle: P.rifleCarry') &&
    playerSrc.includes('rifleCarry: 1'),
);

const sceneSrc = stripCode(readFileSync('src/dungeon/cavernScene.js', 'utf8'));
t.ok(
  'scene wires simulation run and weapon state into the player renderer',
  () =>
    sceneSrc.includes('morph.figRun = sim.figRun') &&
    sceneSrc.includes("morph.rifleCarry = sim.weapon === 'rifle' ? 1 : 0"),
);

const figureSrc = stripCode(readFileSync('src/ui/figure.js', 'utf8'));
// GATE LAW 2 (test the real export, never a copy). This asserted three source literals --
// '1 + 1.1 * run', '1.25 + 1.7 * run', 'run * 0.48' -- and went red on 2a6fc0f3, which lifted
// those seven numbers into an exported RUN_GAIT object for the NPC editor's sliders WITHOUT
// changing one of them. Identical behaviour, red gate: the assertion was pinned to spelling,
// not to the run. It reads the export now, so the numbers are what is locked and a refactor
// that preserves them stays green.
t.ok(
  'run animation has longer stride, higher lift, and stronger body commitment',
  // f3450613 retuned these to Mac's slider values the same day the pin landed;
  // the pin follows the tune (code is truth for a look call) and still does its
  // job: a silent default drift away from the CHOSEN numbers goes red.
  () => RUN_GAIT.stride === 1.3 && RUN_GAIT.kneeLift === 2.55 && RUN_GAIT.lean === 0.24,
);
t.ok(
  'the run gait the figure draws is the exported one, not a shadow copy',
  () =>
    figureSrc.includes('RUN_GAIT.stride * run') &&
    figureSrc.includes('RUN_GAIT.kneeLift * run') &&
    figureSrc.includes('RUN_GAIT.lean'),
);
// The law MOVED, it did not break: d1319a56 ("Sprinting armed: the weapon drops to a low
// carry") deliberately changed the sprint hold, so the old assertion was pinning a superseded
// design, not catching a regression. What still holds is that both hands stay on the weapon
// and that AIMING OVERRIDES the drop -- the (1 - shoot) term. Pinned to the terms that carry
// the law rather than to a whole line, since `const target` -> `let target` is what actually
// turned this red.
t.ok(
  'rifle stays two-handed while sprinting and draws outside combat aim',
  // d1319a56 gave the sprint a low carry, so the arm target is no longer a const
  // (it takes a sprint adjustment). The INTENT this guards is unchanged: the hold
  // is still two-handed, still keyed off rifleHold, and still drawn outside aim.
  () =>
    figureSrc.includes('const rifleHold = Math.max(rifleCarry, shoot)') &&
    figureSrc.includes('run * (1 - rifleHold)') &&
    figureSrc.includes('let target = (toolArm ? 1.02 : 1.18) + brace;') &&
    figureSrc.includes('if (rifleHold > 0.02 && handL && handR)'),
);
// added alongside rather than folded into the assertion above, which a parallel session owns
// and had already greened its own way: the low carry is the NEW law d1319a56 introduced, and
// the (1 - shoot) term is the part that matters -- aiming overrides the drop, so the rifle
// stays in the shoulder at a dead run when you are actually shooting.
t.ok('the armed sprint drops to a low carry, and the aim overrides the drop', () =>
  figureSrc.includes('const sprintDownR = run * rifleHold * (1 - shoot)'),
);
t.ok(
  'a sprinting weapon points DOWN, and aiming overrides it',
  // the carry only engages at a run, and `shoot` cancels it, so a fight keeps the
  // rifle in the shoulder at a dead run. Measured, not just grepped.
  () => {
    const tip = (o) => {
      const f = buildFigure(figurePalette(), o);
      let best = null;
      let bd = -1;
      for (const q of f)
        for (const pt of q.p) {
          const d = Math.hypot(pt[0], pt[1]);
          if (d > bd) {
            bd = d;
            best = pt;
          }
        }
      return best[2];
    };
    const stand = tip({ rifle: 1, phase: 1.2 });
    const sprint = tip({ rifle: 1, mov: 1, run: 1, phase: 1.2 });
    const aiming = tip({ rifle: 1, shoot: 1, mov: 1, run: 1, phase: 1.2 });
    return sprint < stand - 3 && aiming > stand - 1;
  },
);

t.done();
