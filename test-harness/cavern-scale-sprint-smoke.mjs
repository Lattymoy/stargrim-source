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
  () => window.__runtime?.active?.key === 'cavern' && window.__runtime.active._built,
);

const metrics = await page.evaluate(async () => {
  const scene = window.__runtime.active;
  const { sim, morph } = scene._w;
  const x0 = sim.player.x;
  const y0 = sim.player.y;
  scene._joy.x = 1;
  scene._joy.y = 0;
  await new Promise((resolve) => setTimeout(resolve, 700));
  const moved = Math.hypot(sim.player.x - x0, sim.player.y - y0);
  return {
    moved,
    figRun: sim.figRun,
    speed: sim.player.run,
    rifleCarry: morph.rifleCarry,
    sprite: morph.sprite,
    player: { x: sim.player.x, y: sim.player.y },
  };
});

mkdirSync('test-harness/artifacts', { recursive: true });
await page.screenshot({ path: 'test-harness/artifacts/cavern-scale-sprint.png' });
console.log(JSON.stringify({ ...metrics, sprite: metrics.sprite ? 'captured' : null, pageErrors }));
await page.evaluate(() => {
  const scene = window.__runtime.active;
  scene._joy.x = 0;
  scene._joy.y = 0;
});

if (pageErrors.length) throw new Error(`page errors: ${pageErrors.join(' | ')}`);
if (metrics.moved < 35)
  throw new Error(`sprint did not cover enough ground: ${JSON.stringify(metrics)}`);
if (metrics.figRun < 0.65)
  throw new Error(`true run state never engaged: ${JSON.stringify(metrics)}`);
if (metrics.rifleCarry < 0.99)
  throw new Error(`rifle carry state was lost: ${JSON.stringify(metrics)}`);
if (!metrics.sprite) throw new Error('player sprite was not rendered');

await browser.close();
