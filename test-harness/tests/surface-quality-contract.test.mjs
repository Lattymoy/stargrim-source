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

// SMOOTH IS RETIRED AND MAY NOT COME BACK ([[Morph Resolution Coherence Arc]],
// 2026-07-24). It routed the far band through a half-resolution buffer and
// interpolated it back -- a softening that exists to make the setting meaningful
// at RS 1, and that manufactures off-grid, off-palette pixels the moment the
// frame sits on a world pixel grid. It was also the only standing perf red.
// These are LAWS, not spellings: any of these names reappearing means the mode
// is being reintroduced.
for (const [name, re] of [
  ['SMOOTH_DISTANT_TERRAIN', /SMOOTH_DISTANT_TERRAIN/],
  ['SMOOTH_TERRAIN', /const\s+SMOOTH_TERRAIN/],
  ['terrainFarPresentationBuffer', /terrainFarPresentationBuffer/],
  ['HORIZON_SOFT_FRAC', /HORIZON_SOFT_FRAC/],
  ['the smoothterrain query override', /smoothterrain/],
])
  assert(!re.test(world), `the retired far-band smoothing is gone: ${name}`);
assert(
  !/distantTerrain/.test(settings) && !/DISTANT_TERRAIN_MODES/.test(settings),
  'the distantTerrain setting axis is gone from the store',
);
// The terrain reaches the frame by ONE nearest blit of the whole buffer. A second,
// smoothed blit is exactly how the far band came back. The DESTINATION moved to the
// composite in [[Morph Resolution Coherence Arc]] S1 -- the law is unchanged, the
// spelling follows the code, and the composite's own present is gated by
// morph-resolution.test.mjs so neither half is left unowned.
assert(
  /frameCtx\.imageSmoothingEnabled = false;\s*\n\s*frameCtx\.drawImage\(terBuf, 0, 0, terBuf\.width, terBuf\.height, 0, 0, V\.BW, V\.BH\)/.test(
    world,
  ),
  'the terrain blits once, nearest, 1:1 into the composite',
);
assert(
  !/imageSmoothingQuality/.test(world),
  'no interpolated present survives anywhere in the surface renderer',
);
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
