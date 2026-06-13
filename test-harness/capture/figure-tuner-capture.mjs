// Screenshot the figure tuner (mobile viewport): idle, then mid-walk. Dev eye.
import { spawn } from 'child_process';
import { mkdirSync } from 'fs';
import { chromium } from 'playwright';
const PORT = 5618,
  ROOT = process.cwd(),
  OUT = `${ROOT}/test-harness/output`;
mkdirSync(OUT, { recursive: true });
const vite = spawn('npx', ['vite', '--port', PORT], { cwd: ROOT, stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 2800));
const br = await chromium.launch();
const pg = await br.newPage({ viewport: { width: 390, height: 760 } });
pg.on('pageerror', (e) => console.log('[err]', e.message));
await pg.goto(`http://localhost:${PORT}/project-pace/prototypes/figure-tuner.html`);
await pg.waitForTimeout(800);
await pg.screenshot({ path: `${OUT}/figure-tuner.png` });
// drag to 3/4 then toggle WALK
await pg.mouse.move(195, 380);
await pg.mouse.down();
await pg.mouse.move(120, 380, { steps: 8 });
await pg.mouse.up();
await pg.click('#walkBtn');
await pg.waitForTimeout(400);
await pg.screenshot({ path: `${OUT}/figure-tuner-walk.png` });
console.log('wrote tuner shots');
await br.close();
vite.kill();
