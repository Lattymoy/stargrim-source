// Ragdoll playground review: soldiers standing, a grab-drag, and a flop GIF.
// Dev eye, not in test:fast.  Run: node test-harness/capture/figure-ragdoll-capture.mjs
import { spawn } from 'child_process';
import { mkdirSync, writeFileSync, rmSync } from 'fs';
import { chromium } from 'playwright';
import { execSync } from 'child_process';
const PORT = 5621,
  ROOT = process.cwd(),
  OUT = `${ROOT}/test-harness/output`;
mkdirSync(`${OUT}/rframes`, { recursive: true });
const vite = spawn('npx', ['vite', '--port', PORT], { cwd: ROOT, stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 2800));
const br = await chromium.launch();
const pg = await br.newPage({ viewport: { width: 420, height: 760 } });
pg.on('pageerror', (e) => console.log('[err]', e.message));
await pg.goto(`http://localhost:${PORT}/project-pace/prototypes/ragdoll-playground.html`);
await pg.waitForTimeout(900);
await pg.screenshot({ path: `${OUT}/ragdoll-standing.png` });

// GRAB the middle figure (near center) by the head and drag it up + sideways
// middle figure baseY=0 -> screenX ~ center; head near top of the figure
const cx = 210,
  headY = 760 * 0.66 - 300 * 0.55; // rough head screen y
await pg.mouse.move(cx, headY);
await pg.mouse.down();
// fling around
const path = [
  [cx + 60, headY - 120],
  [cx + 120, headY - 60],
  [cx + 40, headY - 180],
  [cx - 80, headY - 40],
];
for (const [x, y] of path) {
  await pg.mouse.move(x, y, { steps: 6 });
  await pg.waitForTimeout(120);
}
await pg.screenshot({ path: `${OUT}/ragdoll-dragging.png` });
// release to fling, then capture the flop settle as frames
await pg.mouse.up();
for (let i = 0; i < 28; i++) {
  await pg.waitForTimeout(45);
  await pg.screenshot({ path: `${OUT}/rframes/f_${String(i).padStart(2, '0')}.png` });
}
console.log('captured standing + dragging + flop frames');
await br.close();
vite.kill();
// gif
const PY = `${ROOT}/__rgif.py`;
writeFileSync(
  PY,
  [
    'from PIL import Image',
    'import glob, sys',
    'out=sys.argv[1]',
    "fs=sorted(glob.glob(f'{out}/rframes/f_*.png'))",
    'ims=[Image.open(f).convert("RGB").resize((210,380)).convert("P",palette=Image.ADAPTIVE) for f in fs]',
    'ims[0].save(f"{out}/ragdoll-flop.gif", save_all=True, append_images=ims[1:], duration=55, loop=0)',
  ].join('\n'),
);
execSync(`python3 ${PY} ${OUT}`, { stdio: 'inherit' });
rmSync(PY);
console.log('gif done');
