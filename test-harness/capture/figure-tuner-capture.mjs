// Screenshot the figure tuner (mobile viewport) to verify before handing the
// URL to Mac. Dev eye, not in test:fast.
import { spawn } from 'child_process';
import { mkdirSync } from 'fs';
import { chromium } from 'playwright';
const PORT = 5615,
  ROOT = process.cwd(),
  OUT = `${ROOT}/test-harness/output`;
mkdirSync(OUT, { recursive: true });
const vite = spawn('npx', ['vite', '--port', PORT], { cwd: ROOT, stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 2800));
const br = await chromium.launch();
const pg = await br.newPage({ viewport: { width: 390, height: 760 } });
pg.on('pageerror', (e) => console.log('[err]', e.message));
await pg.goto(`http://localhost:${PORT}/project-pace/prototypes/figure-tuner.html`);
await pg.waitForTimeout(900);
await pg.screenshot({ path: `${OUT}/figure-tuner.png` });
// drag to a 3/4 heading
await pg.mouse.move(195, 380);
await pg.mouse.down();
await pg.mouse.move(120, 380, { steps: 8 });
await pg.mouse.up();
await pg.waitForTimeout(200);
await pg.screenshot({ path: `${OUT}/figure-tuner-rot.png` });
console.log('wrote tuner shots');
await br.close();
vite.kill();
