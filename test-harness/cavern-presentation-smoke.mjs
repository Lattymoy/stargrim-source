import { mkdirSync } from 'node:fs';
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
await page.waitForTimeout(500);

const metrics = await page.evaluate(() => {
  const runtime = window.__runtime;
  const scene = runtime.active;
  const { sim, overlay, field } = scene._w;
  const z = field.hfAt(sim.player.x, sim.player.y);
  const rect = runtime.canvas.getBoundingClientRect();
  const ctx = runtime.canvas.getContext('2d');

  // Measure blue-black cavern void below the persistent HUD. A doorway may contain a short
  // run; the old 4.6-wall aperture produced a deep rectangular bar/shaft.
  const cx = Math.floor(runtime.W / 2);
  const column = ctx.getImageData(cx, 0, 1, runtime.H).data;
  const startY = Math.round(runtime.H * 0.085);
  const endY = Math.round(runtime.H * 0.45);
  let run = 0;
  let maxVoidRun = 0;
  for (let y = startY; y < endY; y++) {
    const i = y * 4;
    const r = column[i];
    const g = column[i + 1];
    const b = column[i + 2];
    const voidPixel = (r + g + b) / 3 < 46 && b > g + 5;
    if (voidPixel) {
      run++;
      if (run > maxVoidRun) maxVoidRun = run;
    } else {
      run = 0;
    }
  }

  return {
    key: scene.key,
    W: runtime.W,
    H: runtime.H,
    rect: { width: rect.width, height: rect.height, top: rect.top, left: rect.left },
    player: { x: overlay.projX(sim.player.x), y: overlay.projY(sim.player.y, z) },
    maxVoidRun,
  };
});

mkdirSync('test-harness/artifacts', { recursive: true });
await page.screenshot({ path: 'test-harness/artifacts/cavern-presentation.png' });

const fail = (message) => {
  throw new Error(`${message}: ${JSON.stringify(metrics)}`);
};
if (pageErrors.length) throw new Error(`page errors: ${pageErrors.join(' | ')}`);
if (Math.abs(metrics.rect.width - 1870) > 0.5 || Math.abs(metrics.rect.height - 952) > 0.5)
  fail('canvas does not fill the viewport');
if (Math.abs(metrics.rect.top) > 0.5 || Math.abs(metrics.rect.left) > 0.5)
  fail('canvas is offset inside the viewport');
if (Math.abs(metrics.player.x - metrics.W / 2) > 3) fail('player is not horizontally centred');
if (Math.abs(metrics.player.y - metrics.H / 2) > 5) fail('player is not vertically centred');
if (metrics.maxVoidRun > Math.round(metrics.H * 0.13))
  fail('entrance still reads as a deep black bar instead of a doorway');

console.log(JSON.stringify({ ...metrics, pageErrors }));
await browser.close();
