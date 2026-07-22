// Render a wreck sprite to a buffer in isolation and dump it, to separate "the sprite
// render lost the fire" from "the blit or the depth clip lost the fire".
import { chromium } from 'playwright';
import { createServer } from 'vite';
import { writeFileSync, mkdirSync } from 'fs';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(root, 'public', 'visual-changes', 'surface', 'wreck-render', process.env.BUF_DIR || 'buffer');
const PORT = 5201;

const PAGE = `<!doctype html><meta charset="utf-8">
<style>html,body{margin:0;background:#785f40}canvas{display:block;image-rendering:pixelated}</style>
<canvas id="c"></canvas>
<script type="module">
import { makePalette, buildShip, renderRoverSprite } from '/stargrim-source/src/morph/rover.js';
import { prepareWreck } from '/stargrim-source/src/morph/wreck.js';
import { renderRoverShadow } from '/stargrim-source/src/morph/rover.js';

const c = document.getElementById('c');
window.__shot = (scale, N, anchor, phase) => {
  c.width = N; c.height = N; c.style.width = (N*3)+'px'; c.style.height = (N*3)+'px';
  const pal = makePalette('DESERT');
  const base = buildShip(pal, { s: 1, t: 0, gear: 1, thrust: 0 });
  const prep = prepareWreck(base, { state: 'CRITICAL', seed: 7 });
  const faces = prep.all(phase);
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, N, N);
  renderRoverSprite(c, faces, pal, {
    heading: 0.6, scale, sun: 40, bands: 4, anchorY: N * anchor,
  });
  // count what actually landed on the canvas
  // how much of the buffer does the SHADOW actually fill, and where?
  const sc = document.createElement('canvas');
  sc.width = sc.height = N;
  renderRoverShadow(sc.getContext('2d'), prep.hull, {
    heading: 0.6, pitch: 0, roll: 0, susp: null, scale,
    ox: N * 0.5, oy: N * anchor, sunDir: [0.5, 0.4, 0.75], color: '#05070e',
  });
  const sd = sc.getContext('2d').getImageData(0, 0, N, N).data;
  let sPix = 0, sMinY = N, sMaxY = 0, sMinX = N, sMaxX = 0;
  for (let i = 0; i < sd.length; i += 4) {
    if (sd[i + 3] < 8) continue;
    sPix++;
    const px = (i / 4) % N, py = Math.floor(i / 4 / N);
    if (py < sMinY) sMinY = py; if (py > sMaxY) sMaxY = py;
    if (px < sMinX) sMinX = px; if (px > sMaxX) sMaxX = px;
  }
  const d = ctx.getImageData(0, 0, N, N).data;
  let hot = 0, lit = 0;
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3] < 8) continue;
    lit++;
    if (d[i] > 120 && d[i] > d[i + 2] + 40) hot++;
  }
  return { faces: faces.length, painted: lit,
           shadowPx: sPix, shadowBox: [sMinX, sMinY, sMaxX, sMaxY], N };
};
window.__ready = true;
</script>`;

mkdirSync(OUT, { recursive: true });
const server = await createServer({ root, server: { port: PORT }, logLevel: 'silent' });
await server.listen();
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 400, height: 400 } });
await page.route('**/__wreckbuf.html', (r) =>
  r.fulfill({ status: 200, contentType: 'text/html', body: PAGE }),
);
await page.goto(`http://localhost:${PORT}/stargrim-source/__wreckbuf.html`, { waitUntil: 'load' });
await page.waitForFunction('window.__ready === true', { timeout: 20000 });

for (const [name, scale, N, anchor] of [
  ['game-scale-1.15', 1.15, 92, 0.72],
  ['old-scale-2.0', 2.0, 92, 0.72],
  ['big-buffer', 1.15, 220, 0.72],
]) {
  const r = await page.evaluate(
    ([s, n, a]) => window.__shot(s, n, a, 0.3),
    [scale, N, anchor],
  );
  const el = await page.$('#c');
  writeFileSync(join(OUT, name + '.png'), await el.screenshot());
  console.log(
    `  ${name.padEnd(18)} buffer ${r.N}px  sprite ${r.painted}px  SHADOW ${r.shadowPx}px  box ${JSON.stringify(r.shadowBox)}`,
  );
}

await browser.close();
await server.close();
