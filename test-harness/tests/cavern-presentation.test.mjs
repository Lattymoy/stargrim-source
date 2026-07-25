import { readFileSync } from 'node:fs';
import { stripCode } from '../lib/harness.mjs';
import { harness } from '../lib/harness.mjs';
import { driveFoot } from '../../src/morph/drive.js';
import { CAM_BACK, CAVERN_FOOT_SPEED, createCavernSim } from '../../src/dungeon/cavernSim.js';
import { HORIZON, RH, ZV, T_HS, camZ, resizeCavernView } from '../../src/dungeon/cavernTerrain.js';
import { MOUTH_H } from '../../src/dungeon/cavernSurface.js';
import { FLOOR } from '../../src/dungeon/modules.js';

const t = harness('cavern-presentation');
const near = (a, b, eps = 1e-6) => Math.abs(a - b) <= eps;

resizeCavernView(1116, 568);
t.ok('cavern projection origin is the frame centre', () => HORIZON === Math.round(RH / 2));
t.ok('floor beneath the camera projects to the vertical centre', () => {
  const screenY = HORIZON - (FLOOR - camZ) * T_HS * ZV;
  return Math.abs(screenY - RH / 2) < 3;
});
t.ok('camera has no world-space trail into surrounding rock', () => CAM_BACK === 0);
t.ok('cavern uses the surface on-foot projection scale', () => near(ZV, 1.45));
t.ok('entrance aperture is doorway-scale rather than a multi-wall void', () => MOUTH_H === 1.6);
t.ok(
  'cavern traversal pace is explicit and faster than the old 32u/s crawl',
  () => CAVERN_FOOT_SPEED === 112,
);

t.ok('shared foot drive accepts the cavern pace without changing its response model', () => {
  const st = { x: 0, y: 0, heading: 0, mov: 0, run: 0, phase: 0 };
  driveFoot(st, 1, 0, 1, () => true, CAVERN_FOOT_SPEED);
  return near(st.x, CAVERN_FOOT_SPEED) && near(st.y, 0) && near(st.heading, 0);
});

t.ok('live camera remains exactly on the player during movement', () => {
  const field = { walkable: () => true, hfAt: () => FLOOR, elev: () => FLOOR };
  const sim = createCavernSim({ field, combo: null });
  sim.place(0, 0);
  sim.step(1 / 60, 1, 0);
  return near(sim.camX, sim.player.x) && near(sim.camY, sim.player.y);
});

const terrainSrc = stripCode(readFileSync('src/dungeon/cavernTerrain.js', 'utf8'));
t.ok(
  'lower frame shades real foreground samples instead of stretched columns',
  () =>
    // the comment-banner locator went with the strip law (Gate Laws #1); the
    // code tokens below identify the block on their own
    // 2026-07-25: the chain now starts at seamRow, a WORLD-anchored row derived
    // from HL, because a screen-pinned seam was the horizon distortion. The law
    // is unchanged -- a silhouette chain above, real per-row samples below.
    terrainSrc.includes('let sil = seamRow;') &&
    terrainSrc.includes('const seamRow = (HL +') &&
    terrainSrc.includes('for (let refine = 0; refine < 2; refine++)'),
);
t.ok(
  'solid rock carries a visual ceiling without changing collision elevation',
  () =>
    terrainSrc.includes('const VISUAL_CEILING_RISE = 36;') &&
    terrainSrc.includes('const visualZ = z >= ROCK - 0.001 ? z + VISUAL_CEILING_RISE : z;'),
);
t.ok(
  'greyscale room-border ink is removed',
  () =>
    !terrainSrc.includes('inkRow') &&
    !terrainSrc.includes('INK_KEEP') &&
    !terrainSrc.includes('runRise'),
);

const playerSrc = stripCode(readFileSync('src/dungeon/cavernPlayer.js', 'utf8'));
t.ok('figure render corrects the authored quarter-turn', () =>
  playerSrc.includes('heading: P.figHeading - Math.PI / 2'),
);

const sceneSrc = stripCode(readFileSync('src/dungeon/cavernScene.js', 'utf8'));
t.ok(
  'cavern joystick uses the surface throw and deadzone curve',
  () =>
    sceneSrc.includes('const r = 46;') &&
    sceneSrc.includes('const DZ = 0.12;') &&
    sceneSrc.includes('(m - DZ) / (1 - DZ)'),
);

t.done();
