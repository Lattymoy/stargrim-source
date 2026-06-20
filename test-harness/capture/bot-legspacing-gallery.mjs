import { chromium } from 'playwright';
import { spawn } from 'child_process';

const PORT = 5194;
const vite = spawn('npx', ['vite', '--port', String(PORT)], { cwd: process.cwd(), stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 3600));

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 760, height: 760 }, deviceScaleFactor: 2 });
await page.goto(`http://localhost:${PORT}/project-pace/prototypes/morpher-editor.html`, {
  waitUntil: 'load',
});
await page.waitForTimeout(1000);

const setSlider = (id, v) =>
  page.$eval(
    `#${id}`,
    (el, val) => {
      el.value = String(val);
      el.dispatchEvent(new Event('input', { bubbles: true }));
    },
    v,
  );

await setSlider('sScrub', 1000); // full bot
await setSlider('sZoom', 30); // zoom in a bit
await page.waitForTimeout(600);

const canvas = await page.$('canvas');
const clip = await canvas.boundingBox();

// BEFORE: the old wide spacing (legSpread 1.0)
await setSlider('sLegSpread', 100);
await page.waitForTimeout(600);
await page.screenshot({ path: 'test-harness/output/gal-before.png', clip });

// AFTER: the baked 0.74 spacing
await setSlider('sLegSpread', 74);
await page.waitForTimeout(600);
await page.screenshot({ path: 'test-harness/output/gal-after.png', clip });

await browser.close();
vite.kill();
console.log('captured');
