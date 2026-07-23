import { readFileSync } from 'node:fs';
import { harness, stripCode } from '../lib/harness.mjs';
import { driveFoot } from '../../src/morph/drive.js';
import { FOE_HEIGHT_U } from '../../src/dungeon/cavernBodies.js';
import { PLAYER_HEIGHT_U } from '../../src/dungeon/cavernPlayer.js';
import { CAVERN_FOOT_SPEED, CAVERN_GAIT_SCALE } from '../../src/dungeon/cavernSim.js';

const t = harness('cavern-scale-sprint');
const near = (a, b, eps = 1e-6) => Math.abs(a - b) <= eps;

t.ok(
  'enemy billboard height consumes the measured player scale contract',
  () => FOE_HEIGHT_U === PLAYER_HEIGHT_U && PLAYER_HEIGHT_U === 33,
);
t.ok('cavern full-stick pace is a committed sprint', () => CAVERN_FOOT_SPEED === 84);
t.ok('cavern gait cadence is explicitly increased', () => CAVERN_GAIT_SCALE === 1.65);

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
t.ok(
  'fallback enemies derive their dimensions from the shared body height',
  () =>
    bodiesSrc.includes('FOE_HEIGHT_U * T_HS * ZV') &&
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
t.ok(
  'run animation has longer stride, higher lift, and stronger body commitment',
  () =>
    figureSrc.includes('1 + 1.1 * run') &&
    figureSrc.includes('1.25 + 1.7 * run') &&
    figureSrc.includes('run * 0.48'),
);
t.ok(
  'rifle stays two-handed while sprinting and draws outside combat aim',
  () =>
    figureSrc.includes('const rifleHold = Math.max(rifleCarry, shoot)') &&
    figureSrc.includes('run * (1 - rifleHold)') &&
    figureSrc.includes('const target = (toolArm ? 1.02 : 1.18) + brace;') &&
    figureSrc.includes('if (rifleHold > 0.02 && handL && handR)'),
);

t.done();
