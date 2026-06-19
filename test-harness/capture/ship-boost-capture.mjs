import { spawn } from 'child_process';
import { mkdirSync } from 'fs';
import { chromium } from 'playwright';
const PORT = 5624, ROOT = process.cwd(), OUT = `${ROOT}/test-harness/output`;
mkdirSync(OUT, { recursive: true });
const vite = spawn('npx', ['vite', '--port', PORT], { cwd: ROOT, stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 3200));
const br = await chromium.launch();
const pg = await br.newPage({ viewport: { width: 390, height: 760 } });
pg.on('pageerror', (e) => console.log('[pageerror]', e.message));
await pg.goto(`http://localhost:${PORT}/project-pace/prototypes/surface-flight.html`);
// let the arrival finish -> free ship flight
await pg.waitForTimeout(5000);
// drive: push the stick forward to build speed (flame fires above tt=0.08)
await pg.evaluate(() => { if (window.__fly) window.__fly.joy = { x: 0, y: -1 }; });
await pg.waitForTimeout(2600);
const dbg = await pg.evaluate(() => (window.__fly && window.__fly.dbg ? window.__fly.dbg() : null));
console.log('dbg:', JSON.stringify(dbg));
await pg.screenshot({ path: `${OUT}/ship-boost.png` });
// a second frame a beat later (flicker)
await pg.waitForTimeout(500);
await pg.screenshot({ path: `${OUT}/ship-boost2.png` });
console.log('shots written');
await br.close(); vite.kill();
