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
const OUT = join(root, 'public', 'visual-changes', 'surface', 'wreck-render', process.env.SHOT_DIR || 'after');
const PORT = 5199;
const W = 480;
const H = 320;

// SEED 1 is the surface's fixed placement seed. The nearest CRITICAL (burning) site to
// the origin is a ship at (-402, 915); everything nearer is cold, and a cold wreck
// cannot show the animation fix.
const TARGET = { x: -402, y: 915 };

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
window.__run = (state, back, timeMs) => {
  Math.random = mulberry32(4242);
  createSurface('BARREN', (BIOME_VARIANTS.BARREN || [])[0] ?? null, false);
  renderSurface(ctx, ${W}, ${H}, { time: 0 });
  resetMorphState();
  const placed = window.__gotoWreck(state, back);
  // one tick so the camera + ground settle at the new position
  updateMorph(1 / 60, { x: 0, y: 0 });
  renderSurface(ctx, ${W}, ${H}, { time: timeMs });
  return placed;
};
window.__ready = true;
</script>`;

mkdirSync(OUT, { recursive: true });
const server = await createServer({ root, server: { port: PORT }, logLevel: 'silent' });
await server.listen();
const browser = await chromium.launch();

async function shot(name, state, back, timeMs) {
  const page = await browser.newPage({ viewport: { width: W + 40, height: H + 40 } });
  await page.route('**/__wreckshot.html', (r) =>
    r.fulfill({ status: 200, contentType: 'text/html', body: PAGE }),
  );
  await page.goto(`http://localhost:${PORT}/stargrim-source/__wreckshot.html`, {
    waitUntil: 'load',
  });
  await page.waitForFunction('window.__ready === true', { timeout: 20000 });
  const placed = await page.evaluate(
    ([st, bk, ms]) => window.__run(st, bk, ms),
    [state, back, timeMs],
  );
  const el = await page.$('#c');
  const buf = await el.screenshot();
  writeFileSync(join(OUT, name + '.png'), buf);
  await page.close();
  console.log(
    `  ${name}.png  ` +
      (placed
        ? `${placed.form}/${placed.state} at ${placed.dist.toFixed(0)}u, t=${timeMs}ms`
        : 'NO SITE FOUND'),
  );
}

console.log('capturing wreck frames...');
// three distances: the plume-only far LOD, the mid approach, and close enough for the
// machine to resolve beside the player
await shot('a-far', 'CRITICAL', 700, 1000); // beyond WRECK_FULL_DIST: plume only
await shot('b-approach', 'CRITICAL', 400, 1000); // inside it: the machine resolves
await shot('c-close', 'CRITICAL', 90, 1000); // beside the player, for scale
// same site and distance, three times: this is the animation that was frozen
await shot('d-burn-t0', 'CRITICAL', 130, 1000);
await shot('e-burn-t1', 'CRITICAL', 130, 1450);
await shot('f-burn-t2', 'CRITICAL', 130, 1900);
// a cold one, for the scale comparison without fire in the way
await shot('g-husk', 'HUSK', 80, 1000);

await browser.close();
await server.close();
console.log('\nwrote to ' + OUT);
