// The surface quality contract is ownership, not a particular benchmark:
// frame timing may be observed, but it may never change what the player sees.
import { readFileSync } from 'node:fs';
import { harness, stripCode } from '../lib/harness.mjs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (path) => stripCode(readFileSync(join(root, path), 'utf8'));

const t = harness('surface-quality-contract');
const assert = (c, m, got) => t.assert(c, got !== undefined ? m + ' -- ' + got : m);

const world = read('src/space/surfaceWorld.js');
const scene = read('src/space/surfaceScene.js');
const cavern = read('src/dungeon/cavernScene.js');
const hud = read('src/ui/surfaceHud.js');
const settings = read('src/game/graphicsSettings.js');
const parity = read('test-harness/surface-parity.mjs');
const perf = read('test-harness/surface-perf.mjs');

assert(
  /surfaceResolution:\s*'native'/.test(settings),
  'native resolution is the persisted default',
);
assert(/distantTerrain:\s*'crisp'/.test(settings), 'distant terrain defaults to crisp');
assert(
  /surfaceResolutionScale\(_surfaceGraphics\.surfaceResolution\)/.test(world),
  'renderer reads the player setting',
);
assert(/subscribeGraphicsSettings/.test(world), 'renderer reacts to explicit setting changes');
assert(/workerInvalidate\(\)/.test(world), 'a resolution change invalidates stale worker buffers');
// [[SurfaceView Arc]] V3.5 renamed the world's combat/frame state onto V; the law is unchanged, the spelling follows the code.
assert(/sizeBuffers\(V\.BW, V\.BH\)/.test(world), 'a resolution change rebuilds terrain/depth buffers');

for (const forbidden of [
  ['RS_MAX', /\bRS_MAX\b/],
  ['quality cooldown', /\bqCooldown\b/],
  ['automatic coarsen', /\bRS\+\+/],
  ['automatic refine', /\bRS--/],
]) {
  assert(!forbidden[1].test(world), `no ${forbidden[0]} remains in the runtime`);
}

assert(/SMOOTH_DISTANT_TERRAIN/.test(world), 'distant smoothing is a named player choice');
assert(
  /terrainFarPresentationBuffer/.test(world) && /Math\.ceil\(w \/ 2\)/.test(world),
  'smooth has its own half-resolution presentation path at Native RS 1',
);
assert(!/const\s+SMOOTH_TERRAIN/.test(world), 'the old query-only smoothing flag is gone');
assert(/renderGraphicsSettings/.test(hud), 'shared HUD renders the graphics panel');
assert(
  /const dy = panelBot - botFull/.test(hud) && /y: y0 \+ dy/.test(hud),
  'animated graphics hitboxes track the visible translated rows',
);
assert(/renderGraphicsSettings/.test(scene), 'surface scene uses the shared graphics panel');
assert(/setGraphicsSettings/.test(scene), 'surface graphics taps write the persistent store');
assert(/renderGraphicsSettings/.test(cavern), 'cavern uses the same graphics panel');
assert(/setGraphicsSettings/.test(cavern), 'cavern graphics taps write the persistent store');
assert(
  /id:\s*'settings',\s*label:\s*'SETTINGS'\s*}/.test(hud),
  'SETTINGS is no longer a deferred stub',
);
assert(
  /_graphicsOpen/.test(scene) && /_graphicsPending/.test(scene),
  'settings panel owns explicit scene state',
);
assert(
  /QUALITY\/performance/.test(parity) && /QUALITY\/low/.test(parity),
  'every player-visible resolution preset has a deterministic visual baseline',
);
assert(
  /staticQualityOk = flight\.rs === 1 && perf\.rs === 1/.test(perf),
  'the live harness fails if load changes Native resolution',
);

if (t.tally().fail) t.done();
t.done();
