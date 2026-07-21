// How often is a wreck ACTUALLY on screen while driving?
//
// Three tuning passes went by on arithmetic -- density x view width x speed -- and Mac
// still reports seeing none. That gap means the arithmetic is describing something other
// than the game, so this measures the game: drive the real surface for a simulated
// distance and count the frames in which renderWreckSites actually draws something.
//
// Usage: node test-harness/wreck-sightings.mjs
import { chromium } from 'playwright';
import { createServer } from 'vite';
import { writeFileSync, mkdirSync } from 'fs';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const PORT = 5203;
const W = 480;
const H = 320;
const MINUTES = 1.5;

const PAGE = `<!doctype html><meta charset="utf-8"><canvas id="c"></canvas>
<script type="module">
import {
  createSurface, renderSurface, updateMorph, resetMorphState,
} from '/stargrim-source/src/space/surfaceWorld.js';
import { BIOME_VARIANTS } from '/stargrim-source/src/space/biomePalettes.js';
import { wrecksNear, isBurning, WRECK_CELL } from '/stargrim-source/src/space/wreckSites.js';

const mulberry32 = (a) => () => {
  a |= 0; a = (a + 0x6d2b79f5) | 0;
  let t = Math.imul(a ^ (a >>> 15), 1 | a);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const c = document.getElementById('c');
c.width = W_; c.height = H_;
const ctx = c.getContext('2d', { willReadFrequently: true });

// Does a wreck draw actually CHANGE THE FRAME? "drawn" is a call count; this compares
// the same frame rendered with wreck sites on and off, so it measures pixels.
window.__visibility = (biome, seconds) => {
  window.__wreckWatch = true;
  Math.random = mulberry32(4242);
  createSurface(biome, (BIOME_VARIANTS[biome] || [])[0] ?? null, false);
  renderSurface(ctx, W_, H_, { time: 0 });
  resetMorphState();
  const dt = 1 / 60;
  let ang = 0.3;
  let checked = 0, changedFrames = 0, totalPx = 0, best = 0;
  for (let i = 0; i < seconds * 60; i++) {
    if (i % 150 === 0) ang += (Math.random() - 0.5) * 2.4;
    updateMorph(dt, { x: Math.cos(ang), y: Math.sin(ang) });
    if (i % 30 !== 0) continue;
    renderSurface(ctx, W_, H_, { time: i * dt * 1000 });
    const st = window.__wreckSightings;
    if (!st || st.drawn === 0) continue;
    const withW = ctx.getImageData(0, 0, W_, H_).data;
    window.__noWrecks = true;
    renderSurface(ctx, W_, H_, { time: i * dt * 1000 });
    window.__noWrecks = false;
    const without = ctx.getImageData(0, 0, W_, H_).data;
    let diff = 0;
    for (let k = 0; k < withW.length; k += 4)
      if (withW[k] !== without[k] || withW[k+1] !== without[k+1] || withW[k+2] !== without[k+2]) diff++;
    checked++;
    if (diff > 0) changedFrames++;
    totalPx += diff;
    if (diff > best) best = diff;
  }
  return { checked, changedFrames, meanPx: checked ? Math.round(totalPx / checked) : 0, best };
};

window.__drive = (biome, seconds) => {
  window.__wreckWatch = true;
  Math.random = mulberry32(4242);
  createSurface(biome, (BIOME_VARIANTS[biome] || [])[0] ?? null, false);
  renderSurface(ctx, W_, H_, { time: 0 });
  resetMorphState();

  const dt = 1 / 60;
  const steps = Math.round(seconds * 60);
  // wander: hold a heading for a couple of seconds, then turn. Driving in a straight
  // line would sample a single corridor and flatter or damn the rate by luck.
  let ang = 0.3;
  let framesWithWreck = 0;
  let framesWithBurning = 0;
  let distinctSeen = new Set();
  let dist = 0;
  let px = 0, py = 0;
  window.__hits = [];

  for (let i = 0; i < steps; i++) {
    if (i % 150 === 0) ang += (Math.random() - 0.5) * 2.4;
    updateMorph(dt, { x: Math.cos(ang), y: Math.sin(ang) });
    renderSurface(ctx, W_, H_, { time: (i * dt) * 1000 });

    const st = window.__wreckSightings;
    if (st && st.drawn > 0) {
      framesWithWreck++;
      if (st.burning > 0) framesWithBurning++;
      for (const k of st.keys) distinctSeen.add(k);
      // keep the first few frames where a wreck was drawn, to LOOK at rather than count
      for (const h of st.hits) window.__hits.push(h);
    }
  }
  return {
    hits: window.__hits,
    frames: steps,
    framesWithWreck,
    framesWithBurning,
    distinct: distinctSeen.size,
  };
};
window.__ready = true;
</script>`
  .replace(/W_/g, String(W))
  .replace(/H_/g, String(H));

const OUT = join(root, 'public', 'visual-changes', 'surface', 'wreck-render', 'sightings');
mkdirSync(OUT, { recursive: true });
const server = await createServer({ root, server: { port: PORT }, logLevel: 'silent' });
await server.listen();
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: W + 40, height: H + 40 } });
await page.route('**/__wrecksight.html', (r) =>
  r.fulfill({ status: 200, contentType: 'text/html', body: PAGE }),
);
await page.goto(`http://localhost:${PORT}/stargrim-source/__wrecksight.html`, {
  waitUntil: 'load',
});
await page.waitForFunction('window.__ready === true', { timeout: 20000 });

console.log('VISIBILITY: does a wreck draw change any pixels?\n');
console.log('  biome        frames checked   changed   mean px   largest');
for (const biome of ['BARREN', 'LUNAR']) {
  const v = await page.evaluate(([b, s]) => window.__visibility(b, s), [biome, 90]);
  console.log(
    `  ${biome.padEnd(12)}${String(v.checked).padStart(14)}${String(v.changedFrames).padStart(10)}${String(v.meanPx).padStart(10)}${String(v.best).padStart(10)}`,
  );
}
console.log('');
console.log(`driving ${MINUTES} simulated minutes per biome...\n`);
console.log('  biome        frames  with a wreck   burning   distinct sites');
for (const biome of ['BARREN', 'LUNAR']) {
  const r = await page.evaluate(([b, s]) => window.__drive(b, s), [biome, MINUTES * 60]);
  const hits = r.hits || [];
  const full = hits.filter((h) => h.lod === 'full');
  const plume = hits.filter((h) => h.lod === 'plume');
  const px = full.map((h) => h.px).sort((a, b) => a - b);
  console.log(
    `    of ${hits.length} draws: ${full.length} full (median ${px.length ? px[px.length >> 1] : 0}px on screen), ${plume.length} plume-only`,
  );
  const pct = ((r.framesWithWreck / r.frames) * 100).toFixed(1);
  const bpct = ((r.framesWithBurning / r.frames) * 100).toFixed(1);
  console.log(
    `  ${biome.padEnd(12)}${String(r.frames).padStart(6)}${(pct + '%').padStart(14)}${(bpct + '%').padStart(10)}${String(r.distinct).padStart(16)}`,
  );
}

await browser.close();
await server.close();
