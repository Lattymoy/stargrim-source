import { chromium } from 'playwright';
import { spawn } from 'child_process';
const PORT = 5196;
const vite = spawn('npx', ['vite', '--port', String(PORT)], { cwd: process.cwd(), stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 3600));
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 900, height: 460 } });
const errors = [];
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
page.on('pageerror', (e) => errors.push('PAGEERROR: ' + e.message));
await page.goto(`http://localhost:${PORT}/project-pace/prototypes/morpher-editor.html`, { waitUntil: 'load' });
await page.waitForTimeout(1200);
console.log('after load, errors:', errors.length ? errors : 'NONE');
const set = (id, v) => page.$eval(`#${id}`, (el, val) => { el.value = String(val); el.dispatchEvent(new Event('input', { bubbles: true })); }, v);
await set('sScrub', 1000); // bot
await page.waitForTimeout(400);
await page.screenshot({ path: 'test-harness/output/dedup-locked.png' });
// roll a proc genome -> exercises generateMorphSpec + buildProcBuggy via the new src/morph imports
await page.click('#pgRand');
await page.waitForTimeout(800);
await page.click('#pgRand');
await page.waitForTimeout(800);
await page.screenshot({ path: 'test-harness/output/dedup-proc.png' });
console.log('after rolling genomes, errors:', errors.length ? errors : 'NONE');
await browser.close();
vite.kill();
