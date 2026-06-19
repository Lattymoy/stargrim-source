// Screenshot the FPS hands prototype: rifle, pistol, and an orbited inspect.
import { spawn } from 'child_process';
import { mkdirSync } from 'fs';
import { chromium } from 'playwright';
const PORT = 5622,
  ROOT = process.cwd(),
  OUT = `${ROOT}/test-harness/output`;
mkdirSync(OUT, { recursive: true });
const vite = spawn('npx', ['vite', '--port', PORT], { cwd: ROOT, stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 3200));
const br = await chromium.launch();
const pg = await br.newPage({ viewport: { width: 420, height: 900 } });
pg.on('pageerror', (e) => console.log('[pageerror]', e.message));
pg.on('console', (m) => {
  if (m.type() === 'error') console.log('[console.error]', m.text());
});
await pg.goto(`http://localhost:${PORT}/project-pace/prototypes/fps-hands.html`);
await pg.waitForTimeout(600);
// freeze sway for clean shots
await pg.click('#sway');
await pg.waitForTimeout(300);

const shot = async (name) => {
  const el = await pg.$('#c');
  await el.screenshot({ path: `${OUT}/${name}.png` });
  console.log('wrote', name);
};

await shot('fps-rifle');
await pg.click('#wPistol');
await pg.waitForTimeout(400);
await shot('fps-pistol');

// orbit the rifle to inspect the voxel form
await pg.click('#wRifle');
await pg.waitForTimeout(200);
await pg.$eval('#yaw', (e) => {
  e.value = 38;
  e.dispatchEvent(new Event('input'));
});
await pg.$eval('#pitch', (e) => {
  e.value = 18;
  e.dispatchEvent(new Event('input'));
});
await pg.waitForTimeout(300);
await shot('fps-rifle-orbit');

await br.close();
vite.kill();
console.log('done');
