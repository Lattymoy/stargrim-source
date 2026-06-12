// Screenshot the figure tuner (mobile viewport) to verify the page before
// handing the URL to Mac. Dev eye, not in test:fast.
import { spawn } from 'child_process';
import { mkdirSync } from 'fs';
import { chromium } from 'playwright';
const PORT = 5606,
  ROOT = process.cwd(),
  OUT = `${ROOT}/test-harness/output`;
mkdirSync(OUT, { recursive: true });
const vite = spawn('npx', ['vite', '--port', PORT], { cwd: ROOT, stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 3000));
const br = await chromium.launch();
const pg = await br.newPage({ viewport: { width: 390, height: 760 } });
pg.on('pageerror', (e) => console.log('[err]', e.message));
await pg.goto(`http://localhost:${PORT}/project-pace/prototypes/figure-tuner.html`);
await pg.waitForTimeout(800);
await pg.screenshot({ path: `${OUT}/figure-tuner.png` });
await pg.click('#zoomBtn'); // 14x
await pg.click('#faceBtn'); // side
await pg.waitForTimeout(200);
await pg.screenshot({ path: `${OUT}/figure-tuner-side.png` });
console.log('wrote tuner screenshots');
await br.close();
vite.kill();
