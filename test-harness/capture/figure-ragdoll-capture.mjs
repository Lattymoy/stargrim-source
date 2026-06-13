// Dweller (held-marionette) review: soldiers standing, one lifted UPRIGHT by
// the chest with limbs dangling, a sway, and a carry GIF. Dev eye, not in
// test:fast.  Run: node test-harness/capture/figure-ragdoll-capture.mjs
import { spawn } from 'child_process';
import { mkdirSync, writeFileSync, rmSync } from 'fs';
import { chromium } from 'playwright';
import { execSync } from 'child_process';

const PORT = 5623,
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

// grab the middle soldier around the chest, lift, hold so limbs settle
const cx = 210,
  cy = 760 * 0.66 - 230;
await pg.mouse.move(cx, cy);
await pg.mouse.down();
await pg.mouse.move(cx, cy - 95, { steps: 20 });
await pg.waitForTimeout(650);
await pg.screenshot({ path: `${OUT}/ragdoll-dragging.png` }); // held upright, limbs dangle

// carry GIF: sway it around (limbs swing/lag), then release -> land + stand
const gx = [cx, cx + 75, cx - 70, cx + 40, cx, cx];
const gy = [cy - 95, cy - 80, cy - 90, cy - 120, cy - 95, cy - 95];
let fi = 0;
const shoot = async () => {
  await pg.screenshot({ path: `${OUT}/rframes/f_${String(fi).padStart(2, '0')}.png` });
  fi++;
};
for (let s = 0; s < gx.length - 1; s++) {
  for (let k = 0; k < 4; k++) {
    await pg.mouse.move(
      gx[s] + ((gx[s + 1] - gx[s]) * k) / 4,
      gy[s] + ((gy[s + 1] - gy[s]) * k) / 4,
      {
        steps: 2,
      },
    );
    await pg.waitForTimeout(35);
    await shoot();
  }
}
await pg.mouse.up(); // release -> falls upright, lands, stands
for (let i = 0; i < 14; i++) {
  await pg.waitForTimeout(45);
  await shoot();
}
console.log('captured standing + held + carry frames');
await br.close();
vite.kill();

const PY = `${ROOT}/__rgif.py`;
writeFileSync(
  PY,
  [
    'from PIL import Image',
    'import glob, sys',
    'out = sys.argv[1]',
    "fs = sorted(glob.glob(f'{out}/rframes/f_*.png'))",
    "ims = [Image.open(f).convert('RGB').resize((210, 380)).convert('P', palette=Image.ADAPTIVE) for f in fs]",
    "ims[0].save(f'{out}/ragdoll-carry.gif', save_all=True, append_images=ims[1:], duration=55, loop=0)",
  ].join('\n'),
);
execSync(`python3 ${PY} ${OUT}`, { stdio: 'inherit' });
rmSync(PY);
console.log('gif done');
