// Capture the procedural base prototype in headless chromium.
// Saves screenshots at zoom 12× of the canvas for inspection.
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');

const OUT_DIR = process.argv[2] || '/tmp/prototype-capture';
fs.mkdirSync(OUT_DIR, { recursive: true });

(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({
    viewport: { width: 1400, height: 900 },
    deviceScaleFactor: 1,
  });
  const page = await ctx.newPage();

  // Forward console messages so we can see import errors
  page.on('console', (msg) => {
    console.log(`[console.${msg.type()}]`, msg.text());
  });
  page.on('pageerror', (err) => {
    console.log('[pageerror]', err.message);
  });

  await page.goto('http://localhost:5180/project-pace/procedural-base-prototype.html', {
    waitUntil: 'networkidle',
  });
  // Give the module imports + initial rebake a moment
  await page.waitForTimeout(500);

  // Full page
  await page.screenshot({ path: path.join(OUT_DIR, 'page.png'), fullPage: true });

  // Canvas only — locate then capture
  const canvas = await page.locator('#stage');
  const box = await canvas.boundingBox();
  if (box) {
    await page.screenshot({
      path: path.join(OUT_DIR, 'canvas.png'),
      clip: { x: box.x, y: box.y, width: box.width, height: box.height },
    });
  }

  // Click 'idle' mode + capture mid-anim
  await page.locator('.toggle[data-mode="idle"]').click();
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(OUT_DIR, 'idle-mid.png'), fullPage: true });

  // Click walk mode + capture mid-anim
  await page.locator('.toggle[data-mode="walk"]').click();
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(OUT_DIR, 'walk-mid.png'), fullPage: true });

  // Try a palette change — pick paleNordic skin
  await page.locator('select').first().selectOption('paleNordic');
  await page.locator('.toggle[data-mode="static"]').click();
  await page.waitForTimeout(200);
  await page.screenshot({ path: path.join(OUT_DIR, 'paleNordic.png'), fullPage: true });

  // Restore default
  await page.locator('select').first().selectOption('warmPeach');
  await page.waitForTimeout(100);

  // Grid debug
  await page.locator('.toggle[data-render="grid"]').click();
  await page.waitForTimeout(200);
  await page.screenshot({ path: path.join(OUT_DIR, 'grid-debug.png'), fullPage: true });

  await browser.close();
  console.log(`captured to ${OUT_DIR}`);
})();
