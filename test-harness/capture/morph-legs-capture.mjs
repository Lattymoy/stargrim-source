import { chromium } from 'playwright';
import { spawn } from 'child_process';

const PORT = 5191;
const vite = spawn('npx', ['vite', '--port', String(PORT)], { cwd: process.cwd(), stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 3600));

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1000, height: 760 } });
const errors = [];
page.on('console', (m) => {
  if (m.type() === 'error') errors.push(m.text());
});
page.on('pageerror', (e) => errors.push('PAGEERROR: ' + e.message));

await page.goto(`http://localhost:${PORT}/project-pace/prototypes/morpher-editor.html`, {
  waitUntil: 'load',
});
await page.waitForTimeout(1000);

// switch to the BOT form, let the morph settle to a full bot
await page.click('#fBot');
await page.waitForTimeout(2000);
await page.screenshot({ path: 'test-harness/output/morph-legs-default.png' });

// crank LEG LENGTH to 1.60x
await page.$eval('#sLegL', (el) => {
  el.value = '160';
  el.dispatchEvent(new Event('input', { bubbles: true }));
});
await page.waitForTimeout(900);
await page.screenshot({ path: 'test-harness/output/morph-legs-long.png' });

// add thickness + hip width
await page.$eval('#sLegT', (el) => {
  el.value = '150';
  el.dispatchEvent(new Event('input', { bubbles: true }));
});
await page.$eval('#sLegHipW', (el) => {
  el.value = '150';
  el.dispatchEvent(new Event('input', { bubbles: true }));
});
await page.waitForTimeout(900);
await page.screenshot({ path: 'test-harness/output/morph-legs-all.png' });

// reset, then exercise the NEW sliders: long thigh / short shin + big feet
for (const id of ['sLegL', 'sLegT', 'sLegHipW']) {
  await page.$eval(`#${id}`, (el) => {
    el.value = '100';
    el.dispatchEvent(new Event('input', { bubbles: true }));
  });
}
await page.$eval('#sLegThighL', (el) => {
  el.value = '155';
  el.dispatchEvent(new Event('input', { bubbles: true }));
});
await page.$eval('#sLegShinL', (el) => {
  el.value = '70';
  el.dispatchEvent(new Event('input', { bubbles: true }));
});
await page.$eval('#sLegFootL', (el) => {
  el.value = '160';
  el.dispatchEvent(new Event('input', { bubbles: true }));
});
await page.$eval('#sLegFootW', (el) => {
  el.value = '160';
  el.dispatchEvent(new Event('input', { bubbles: true }));
});
await page.waitForTimeout(900);
await page.screenshot({ path: 'test-harness/output/morph-legs-segments.png' });

const vals = await page.evaluate(() => ({
  legL: document.getElementById('vLegL').textContent,
  legT: document.getElementById('vLegT').textContent,
  hipW: document.getElementById('vLegHipW').textContent,
  thighL: document.getElementById('vLegThighL').textContent,
  shinL: document.getElementById('vLegShinL').textContent,
  footL: document.getElementById('vLegFootL').textContent,
  footW: document.getElementById('vLegFootW').textContent,
}));

console.log('console errors:', errors.length ? errors : 'NONE');
console.log('displayed values:', JSON.stringify(vals));

await browser.close();
vite.kill();
