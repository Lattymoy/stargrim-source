from pathlib import Path


def replace_once(text, old, new, label):
    count = text.count(old)
    if count != 1:
        raise SystemExit(f"{label}: expected one anchor, found {count}")
    return text.replace(old, new, 1)


# The shared foot driver keeps surface behaviour unchanged while allowing the cavern to name
# a faster cadence alongside its faster route speed. Without this, raising speed only produced
# foot skating because the gait clock remained fixed at the surface pace.
drive_path = Path('src/morph/drive.js')
drive = drive_path.read_text()
drive = replace_once(
    drive,
    "export function driveFoot(st, jx, jy, dt, free, speedLimit = FOOT_SPEED) {",
    "export function driveFoot(\n  st,\n  jx,\n  jy,\n  dt,\n  free,\n  speedLimit = FOOT_SPEED,\n  gaitScale = 1,\n) {",
    'driveFoot gait scale contract',
)
drive = replace_once(
    drive,
    "  if (st.mov > 0.01) st.phase = (st.phase || 0) + dt * FOOT_GAIT_RATE * (1 + 1.5 * st.run);",
    "  if (st.mov > 0.01)\n    st.phase =\n      (st.phase || 0) +\n      dt * FOOT_GAIT_RATE * (1 + 1.5 * st.run) * Math.max(0.1, gaitScale);",
    'driveFoot scaled gait phase',
)
drive_path.write_text(drive)


# Give buildFigure a true carried-rifle layer distinct from the raised/firing layer. The old
# cavern passed only `shoot`, so the rifle vanished outside combat and the sprint reverted to
# empty-handed arm pumping. `rifle` defaults to zero, preserving every existing caller.
figure_path = Path('src/ui/figure.js')
figure = figure_path.read_text()
figure = replace_once(
    figure,
    "  const shoot = Math.max(0, Math.min(1, opt.shoot || 0));",
    "  const shoot = Math.max(0, Math.min(1, opt.shoot || 0));\n  // RIFLE (0..1): carry the two-handed weapon even while it is not shouldered. `shoot`\n  // remains the combat-ready raise/recoil layer; `rifle` supplies a stable low-ready hold\n  // during traversal so sprinting never turns into an empty-handed arm pump.\n  const rifle = Math.max(0, Math.min(1, opt.rifle || 0));\n  const armed = Math.max(rifle, shoot);",
    'figure rifle carry state',
)
figure = replace_once(
    figure,
    "    if (run > 0) {\n      // a hard sprint: arms drive fore/aft with a big pump (elbows bent below)\n      theta = theta + (1.0 * Math.sin(armPh) - theta) * run;\n    }",
    "    const freeArmRun = run * (1 - armed);\n    if (freeArmRun > 0) {\n      // Unarmed sprint: arms drive fore/aft. An armed sprint is resolved by the low-ready\n      // two-hand layer below instead of letting either hand abandon the rifle.\n      theta = theta + (1.0 * Math.sin(armPh) - theta) * freeArmRun;\n    }",
    'armed sprint suppresses free arm pump',
)
figure = replace_once(
    figure,
    "    if (shoot > 0) {\n      const target = 1.57 + 0.1 * kick; // aim level forward; muzzle climbs on recoil\n      theta = theta + (target - theta) * shoot;\n    }",
    "    if (armed > 0) {\n      // Low-ready traversal: both elbows stay bent around the rifle while the stride adds a\n      // small doubled-cadence rise/fall. `shoot` blends this cleanly into the level aim.\n      const carryBob = Math.sin(ph * 2 + (toolArm ? 0.25 : -0.25)) * 0.07 * run;\n      const lowReady = 1.04 + carryBob;\n      const aimed = 1.57 + 0.1 * kick;\n      const target = lowReady + (aimed - lowReady) * shoot;\n      theta = theta + (target - theta) * armed;\n    }",
    'rifle low-ready arm pose',
)
figure = replace_once(
    figure,
    "    let shootReach = 1;\n    if (shoot > 0) shootReach = 1 - (1 - (toolArm ? 0.42 : 0.96)) * shoot - 0.16 * kick;",
    "    let rifleReach = 1;\n    if (armed > 0) {\n      const carriedReach = toolArm ? 0.5 : 0.86;\n      const aimedReach = toolArm ? 0.42 : 0.96;\n      const targetReach = carriedReach + (aimedReach - carriedReach) * shoot;\n      rifleReach = 1 - (1 - targetReach) * armed - 0.16 * kick;\n    }",
    'rifle carry reach',
)
figure = replace_once(
    figure,
    "      shootReach *",
    "      rifleReach *",
    'rifle reach use',
)
figure = replace_once(
    figure,
    "    if (shoot > 0) {\n      // SHOULDERED aim: rear (right/trigger) hand pulls in near the shoulder,\n      // front (left/support) hand reaches forward to the foregrip. Each elbow\n      // lands at the midpoint (IK), so the arms make the aiming triangle.\n      const xT = toolArm ? 0.4 : -0.05;\n      hx = hx + (xT - hx) * shoot;\n    }",
    "    if (armed > 0) {\n      // Both carried and shouldered states keep the trigger/support hands on their fixed\n      // lateral grips; the reach and elevation above decide low-ready versus aimed.\n      const xT = toolArm ? 0.4 : -0.05;\n      hx = hx + (xT - hx) * armed;\n    }",
    'rifle grip positions',
)
figure = replace_once(
    figure,
    "  if (shoot > 0.02 && handL && handR) {",
    "  if (armed > 0.02 && handL && handR) {",
    'rifle remains rendered while carried',
)
figure_path.write_text(figure)


# One canonical player-height contract. Atlas foes and procedural fallback bodies both consume
# it, so neither can silently drift larger than the player again.
player_path = Path('src/dungeon/cavernPlayer.js')
player = player_path.read_text()
player = replace_once(
    player,
    "const BUF_W = 64,",
    "export const PLAYER_HEIGHT_U = 33;\n\nconst BUF_W = 64,",
    'player actor height contract',
)
player = replace_once(
    player,
    "    figMov: 0,\n    figHeading: 0,",
    "    figMov: 0,\n    figRun: 0,\n    figHeading: 0,",
    'player render run channel',
)
player = replace_once(
    player,
    "        run: Math.max(0, Math.min(1, (P.figMov - 0.55) / 0.45)),\n        shoot: P.shoot,",
    "        run: P.figRun,\n        rifle: P.weapon === 'rifle' ? 1 : 0,\n        shoot: P.shoot,",
    'player uses real run and rifle carry',
)
player_path.write_text(player)


bodies_path = Path('src/dungeon/cavernBodies.js')
bodies = bodies_path.read_text()
bodies = replace_once(
    bodies,
    "import { PIX, ZV, T_HS } from './cavernTerrain.js';",
    "import { PIX, ZV, T_HS } from './cavernTerrain.js';\nimport { PLAYER_HEIGHT_U } from './cavernPlayer.js';",
    'foes import player scale contract',
)
bodies = replace_once(
    bodies,
    "// a standing body's height in stargrim units. 33 = the measured player match (playerPx 29);\n// Mac tuned upward from there -- the foes loom over the human.\nexport const FOE_HEIGHT_U = 42;",
    "// Every ordinary cavern combatant shares the player's measured standing height. Boss-scale\n// variation belongs to a kind-specific contract, not a global multiplier on all enemies.\nexport const FOE_HEIGHT_U = PLAYER_HEIGHT_U;",
    'foe scale equals player scale',
)
bodies = replace_once(
    bodies,
    "        const crouch = f.kind === 'husk' && f.atk === 'root' ? 3 : 0;\n        vctx.fillRect(sx - 3, sy - 8 + crouch, 6, 8 - crouch);\n        vctx.fillStyle = 'rgba(20, 24, 32, ' + a * 0.9 + ')';\n        vctx.fillRect(sx - 1, sy - 6 + crouch, 2, 2);",
    "        // Fallback bodies obey the same height contract as atlas bodies. The old fixed 6x8\n        // slab stayed miniature even after atlas foes were scaled correctly.\n        const bodyH = Math.max(PIX * 3, Math.round((FOE_HEIGHT_U * T_HS * ZV) / PIX) * PIX);\n        const bodyW = Math.max(PIX * 2, Math.round((bodyH * 0.42) / PIX) * PIX);\n        const crouch = f.kind === 'husk' && f.atk === 'root' ? Math.round(bodyH * 0.3) : 0;\n        vctx.fillRect(sx - Math.round(bodyW / 2), sy - bodyH + crouch, bodyW, bodyH - crouch);\n        vctx.fillStyle = 'rgba(20, 24, 32, ' + a * 0.9 + ')';\n        vctx.fillRect(sx - Math.round(PIX / 2), sy - bodyH * 0.72 + crouch, PIX, PIX);",
    'fallback foe scale contract',
)
bodies_path.write_text(bodies)


sim_path = Path('src/dungeon/cavernSim.js')
sim = sim_path.read_text()
sim = replace_once(
    sim,
    "export const CAVERN_FOOT_SPEED = 48;",
    "export const CAVERN_FOOT_SPEED = 84;\n// Faster travel needs a faster step cycle or the feet skate across the room. This multiplier\n// affects only the cavern call; the shared surface gait remains exactly 1.0.\nexport const CAVERN_GAIT_SCALE = 1.55;",
    'greatly increased cavern speed and cadence',
)
sim = replace_once(
    sim,
    "      CAVERN_FOOT_SPEED,\n    );",
    "      CAVERN_FOOT_SPEED,\n      CAVERN_GAIT_SCALE,\n    );",
    'pass cavern gait cadence',
)
sim_path.write_text(sim)


scene_path = Path('src/dungeon/cavernScene.js')
scene = scene_path.read_text()
scene = replace_once(
    scene,
    "    morph.figMov = sim.figMov;\n    morph.figHeading = sim.figHeading;",
    "    morph.figMov = sim.figMov;\n    morph.figRun = sim.figRun;\n    morph.figHeading = sim.figHeading;",
    'scene forwards real run channel',
)
scene_path.write_text(scene)


Path('test-harness/tests/cavern-actor-run.test.mjs').write_text("""import { readFileSync } from 'node:fs';
import { harness } from '../lib/harness.mjs';
import { driveFoot } from '../../src/morph/drive.js';
import { buildFigure, figurePalette } from '../../src/ui/figure.js';
import { PLAYER_HEIGHT_U } from '../../src/dungeon/cavernPlayer.js';
import { FOE_HEIGHT_U } from '../../src/dungeon/cavernBodies.js';
import {
  CAVERN_FOOT_SPEED,
  CAVERN_GAIT_SCALE,
} from '../../src/dungeon/cavernSim.js';

const t = harness('cavern-actor-run');
const near = (a, b, eps = 1e-6) => Math.abs(a - b) <= eps;

t.ok('ordinary enemies share the player standing-height contract', () =>
  FOE_HEIGHT_U === PLAYER_HEIGHT_U && PLAYER_HEIGHT_U === 33,
);
t.ok('cavern traversal speed is greatly increased', () => CAVERN_FOOT_SPEED === 84);
t.ok('cavern gait has an explicit faster cadence', () => CAVERN_GAIT_SCALE === 1.55);

t.ok('one second of full input travels at the cavern speed and advances a sprint cadence', () => {
  const st = { x: 0, y: 0, heading: 0, mov: 0, run: 0, phase: 0 };
  for (let i = 0; i < 120; i++)
    driveFoot(st, 1, 0, 1 / 120, () => true, CAVERN_FOOT_SPEED, CAVERN_GAIT_SCALE);
  return near(st.x, CAVERN_FOOT_SPEED, 0.01) && st.run > 0.95 && st.phase > 20;
});

const palette = figurePalette();
const signature = (faces) =>
  faces.reduce(
    (sum, face) => sum + face.p.reduce((s, p) => s + p[0] * 3 + p[1] * 5 + p[2] * 7, 0),
    0,
  );
const unarmed = buildFigure(palette, { phase: 0, mov: 1, run: 1 });
const armedA = buildFigure(palette, { phase: 0, mov: 1, run: 1, rifle: 1 });
const armedB = buildFigure(palette, { phase: Math.PI / 2, mov: 1, run: 1, rifle: 1 });
t.ok('the rifle remains part of the running figure outside combat', () => armedA.length > unarmed.length);
t.ok('the armed run remains animated across its gait cycle', () =>
  Math.abs(signature(armedA) - signature(armedB)) > 1,
);

const playerSrc = readFileSync('src/dungeon/cavernPlayer.js', 'utf8');
t.ok('cavern player uses the true run channel and carried-rifle layer', () =>
  playerSrc.includes('run: P.figRun') && playerSrc.includes("rifle: P.weapon === 'rifle' ? 1 : 0"),
);
const bodiesSrc = readFileSync('src/dungeon/cavernBodies.js', 'utf8');
t.ok('fallback enemies use the same projected height contract', () =>
  bodiesSrc.includes('FOE_HEIGHT_U * T_HS * ZV') && !bodiesSrc.includes('FOE_HEIGHT_U = 42'),
);
const sceneSrc = readFileSync('src/dungeon/cavernScene.js', 'utf8');
t.ok('the scene forwards figRun into the renderer', () => sceneSrc.includes('morph.figRun = sim.figRun'));

t.done();
""")


Path('test-harness/cavern-actor-run-smoke.mjs').write_text("""import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright';

const browser = await chromium.launch({ headless: true });
const pageErrors = [];
const page = await browser.newPage({ viewport: { width: 1870, height: 952 } });
page.on('pageerror', (error) => pageErrors.push(String(error)));

await page.goto('http://127.0.0.1:4173/stargrim-source/?cavern=731942', {
  waitUntil: 'networkidle',
});
await page.waitForFunction(
  () =>
    window.__runtime &&
    window.__runtime.active &&
    window.__runtime.active.key === 'cavern' &&
    window.__runtime.active._built,
);
await page.waitForTimeout(400);

const metrics = await page.evaluate(() => {
  const runtime = window.__runtime;
  const scene = runtime.active;
  const { sim, field, morph, overlay } = scene._w;
  const dirs = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
    [Math.SQRT1_2, Math.SQRT1_2],
    [Math.SQRT1_2, -Math.SQRT1_2],
    [-Math.SQRT1_2, Math.SQRT1_2],
    [-Math.SQRT1_2, -Math.SQRT1_2],
  ];
  const dir =
    dirs.find(([dx, dy]) => {
      for (let d = 8; d <= 76; d += 8)
        if (!field.walkable(sim.player.x + dx * d, sim.player.y + dy * d)) return false;
      return true;
    }) || [1, 0];

  const x0 = sim.player.x;
  const y0 = sim.player.y;
  const p0 = sim.player.phase;
  for (let i = 0; i < 120; i++) sim.step(1 / 120, dir[0], dir[1]);
  const distance = Math.hypot(sim.player.x - x0, sim.player.y - y0);
  const phaseAdvance = sim.player.phase - p0;

  const off = document.createElement('canvas');
  off.width = runtime.W;
  off.height = runtime.H;
  const ox = off.getContext('2d');
  morph.player = sim.player;
  morph.figMov = 1;
  morph.figRun = 1;
  morph.shoot = 0;
  morph.weapon = 'rifle';
  morph.figHeading = sim.player.heading;
  morph.figPhase = 0;
  morph.draw(ox);
  const armedA = morph.sprite;
  morph.figPhase = Math.PI / 2;
  morph.draw(ox);
  const armedB = morph.sprite;
  morph.weapon = 'none';
  morph.draw(ox);
  const unarmed = morph.sprite;

  const z = field.hfAt(sim.player.x, sim.player.y);
  return {
    W: runtime.W,
    H: runtime.H,
    distance,
    phaseAdvance,
    run: sim.player.run,
    player: { x: overlay.projX(sim.player.x), y: overlay.projY(sim.player.y, z) },
    carriedRifleVisible: armedA !== unarmed,
    armedRunChangesFrame: armedA !== armedB,
  };
});

if (pageErrors.length) throw new Error(`page errors: ${pageErrors.join(' | ')}`);
if (metrics.distance < 75) throw new Error(`cavern sprint remained slow: ${JSON.stringify(metrics)}`);
if (metrics.phaseAdvance < 20 || metrics.run < 0.9)
  throw new Error(`cavern gait did not enter a fast sprint: ${JSON.stringify(metrics)}`);
if (!metrics.carriedRifleVisible || !metrics.armedRunChangesFrame)
  throw new Error(`armed sprint pose failed: ${JSON.stringify(metrics)}`);
if (Math.abs(metrics.player.x - metrics.W / 2) > 4 || Math.abs(metrics.player.y - metrics.H / 2) > 6)
  throw new Error(`camera lost the player during sprint: ${JSON.stringify(metrics)}`);

mkdirSync('test-harness/artifacts', { recursive: true });
await page.screenshot({ path: 'test-harness/artifacts/cavern-actor-run.png' });
console.log(JSON.stringify({ ...metrics, pageErrors }));
await browser.close();
""")
