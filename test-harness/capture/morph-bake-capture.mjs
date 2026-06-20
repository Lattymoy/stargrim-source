import { chromium } from 'playwright';
import { spawn } from 'child_process';

const PORT = 5193;
const vite = spawn('npx', ['vite', '--port', String(PORT)], { cwd: process.cwd(), stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 3600));

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1000, height: 420 } });
const errors = [];
page.on('console', (m) => {
  if (m.type() === 'error') errors.push(m.text());
});
page.on('pageerror', (e) => errors.push('PAGEERROR: ' + e.message));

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

// 1. FULL BOT at the baked 0.74 spacing (scrub pins m=1)
await setSlider('sScrub', 1000);
await page.waitForTimeout(700);
await page.screenshot({ path: 'test-harness/output/bake-bot.png' });

// 2. WALKING — gait must still work
await setSlider('sSpeed', 45);
await page.waitForTimeout(1300);
await page.screenshot({ path: 'test-harness/output/bake-walk.png' });

// 3. MID-MORPH — transformation must stay smooth (legs + wheels together)
await setSlider('sSpeed', 0);
await setSlider('sScrub', 500);
await page.waitForTimeout(700);
await page.screenshot({ path: 'test-harness/output/bake-midmorph.png' });

// 4. BUGGY — must be unchanged
await setSlider('sScrub', 0);
await page.waitForTimeout(700);
await page.screenshot({ path: 'test-harness/output/bake-buggy.png' });

console.log('console errors:', errors.length ? errors : 'NONE');

await browser.close();
vite.kill();
