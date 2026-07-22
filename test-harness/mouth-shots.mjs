// Capture real game frames of wreck sites, to look at rather than to hash.
//
// Not a gate. This exists because the three faults Mac reported -- wrecks too large,
// not scaling with the camera, fire frozen -- are all things you see rather than
// measure, so the fix should be looked at the same way.
//
// Boots the same Vite server + chromium the parity harness uses, drives the player
// toward a known wreck, and writes PNGs at several distances and several times.
//
// Usage: node test-harness/wreck-shots.mjs
import { chromium } from 'playwright';
import { createServer } from 'vite';
import { writeFileSync, mkdirSync } from 'fs';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(
  root,
  'public',
  'visual-changes',
  'surface',
  'mouth-blend',
  process.env.SHOT_DIR || 'after',
);
const PORT = 5207;
const W = 480;
const H = 320;

// SEED 1 is the surface's fixed placement seed. The nearest CRITICAL (burning) site to
// the origin is a ship at (-402, 915); everything nearer is cold, and a cold wreck
// cannot show the animation fix.

const PAGE = `<!doctype html><meta charset="utf-8"><canvas id="c"></canvas>
<script type="module">
import {
  createSurface, renderSurface, updateMorph, resetMorphState,
} from '/stargrim-source/src/space/surfaceWorld.js';
import { BIOME_VARIANTS } from '/stargrim-source/src/space/biomePalettes.js';

const mulberry32 = (a) => () => {
  a |= 0; a = (a + 0x6d2b79f5) | 0;
  let t = Math.imul(a ^ (a >>> 15), 1 | a);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const c = document.getElementById('c');
c.width = ${W}; c.height = ${H};
const ctx = c.getContext('2d', { willReadFrequently: true });

// Stand a chosen distance from the nearest wreck of a state and render. Teleporting
// rather than driving: the point is the render, and driving depends on terrain the
// capture has no business caring about.
window.__run = (biome, back, timeMs) => {
  Math.random = mulberry32(4242);
  createSurface(biome, (BIOME_VARIANTS[biome] || [])[0] ?? null, false);
  renderSurface(ctx, 480, 320, { time: 0 });
  resetMorphState();
  const placed = window.__gotoMouth(back);
  updateMorph(1 / 60, { x: 0, y: 0 });
  renderSurface(ctx, 480, 320, { time: timeMs });
  return placed;
};
window.__ready = true;
</script>`;

mkdirSync(OUT, { recursive: true });
const server = await createServer({ root, server: { port: PORT }, logLevel: 'silent' });
await server.listen();
const browser = await chromium.launch();

async function shot(name, biome, back, timeMs) {
  const page = await browser.newPage({ viewport: { width: W + 40, height: H + 40 } });
  await page.route('**/__wreckshot.html', (r) =>
    r.fulfill({ status: 200, contentType: 'text/html', body: PAGE }),
  );
  await page.goto(`http://localhost:${PORT}/stargrim-source/__wreckshot.html`, {
    waitUntil: 'load',
  });
  await page.waitForFunction('window.__ready === true', { timeout: 20000 });
  const placed = await page.evaluate(
    ([b, bk, ms]) => window.__run(b, bk, ms),
    [biome, back, timeMs],
  );
  const el = await page.$('#c');
  const buf = await el.screenshot();
  writeFileSync(join(OUT, name + '.png'), buf);
  await page.close();
  console.log(
    `  ${name}.png  ` +
      (placed
        ? `mouth w=${placed.w ? placed.w.toFixed(0) : '?'} at ${placed.dist.toFixed(0)}u`
        : 'NO SITE FOUND'),
  );
}

console.log('capturing wreck frames...');
// three distances: the plume-only far LOD, the mid approach, and close enough for the
// machine to resolve beside the player
for (const b of ['BARREN', 'ICE', 'SCORCHED', 'LUNAR', 'VERDANT']) await shot(b, b, 40, 1000);

await browser.close();
await server.close();
console.log('\nwrote to ' + OUT);
