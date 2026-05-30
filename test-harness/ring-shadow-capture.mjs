// Visual self-review for the ring shadow: gas giants with rings forced on, across
// seeds (ring tilts) x light angles (shadow direction), upscaled. Confirms the
// planet shadow on the rings reads ROUNDED, not a square band.
// Run: node test-harness/ring-shadow-capture.mjs   (dev eye, not in test:fast)
import { spawn } from 'child_process';
import { writeFileSync, rmSync, mkdirSync } from 'fs';
import { chromium } from 'playwright';

const PORT = 5599;
const ROOT = process.cwd();
const TMP = `${ROOT}/__ring-shadow-capture.html`;
const OUT_DIR = `${ROOT}/test-harness/output`;

const HTML = `<!doctype html><html><head><meta charset="utf8">
<style>body{margin:0;background:#04060c}canvas{display:block}</style></head>
<body><canvas id="grid"></canvas>
<script type="module">
import { renderGasGiant, GAS_TUNING } from './src/space/celestial/gasGiant.js';
const tune = { ...GAS_TUNING, RING_CHANCE: 1 };   // force rings on
const lights = [210, 260, 310];                   // light from below -> shadow falls on the visible front ring
const seeds = [2, 7, 14];                         // varied ring tilt/geometry
const Z=4,pad=16,labelH=20;
const probe=renderGasGiant({seed:2,rotation:0,lightAngle:20,tuning:tune});
const N=probe.N,cell=N*Z;
const cvs=document.getElementById('grid');
cvs.width=pad+lights.length*(cell+pad);
cvs.height=pad+labelH+seeds.length*(cell+pad+labelH);
const ctx=cvs.getContext('2d');ctx.imageSmoothingEnabled=false;
ctx.fillStyle='#04060c';ctx.fillRect(0,0,cvs.width,cvs.height);
ctx.fillStyle='#9fb0c8';ctx.font='12px monospace';
lights.forEach((l,ci)=>ctx.fillText('light='+l+'deg',pad+ci*(cell+pad)+4,13));
seeds.forEach((sd,ri)=>{
  const y0=pad+labelH+ri*(cell+pad+labelH);
  ctx.fillStyle='#cfe0f8';ctx.font='13px monospace';ctx.fillText('seed '+sd,pad,y0-5);
  lights.forEach((l,ci)=>{const out=renderGasGiant({seed:sd,rotation:0.3,lightAngle:l,tuning:tune});
    ctx.imageSmoothingEnabled=false;ctx.drawImage(out.canvas,0,0,out.N,out.N,pad+ci*(cell+pad),y0,cell,cell);});
});
window.__done=true;
</script></body></html>`;

async function waitServer() {
  for (let i = 0; i < 80; i++) {
    try {
      const r = await fetch(`http://localhost:${PORT}/project-pace/__ring-shadow-capture.html`);
      if (r.ok) return;
    } catch {
      /* not up yet */
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error('vite server timeout');
}

writeFileSync(TMP, HTML);
mkdirSync(OUT_DIR, { recursive: true });
const srv = spawn('npx', ['vite', '--port', String(PORT), '--strictPort'], { stdio: 'ignore' });
try {
  await waitServer();
  const browser = await chromium.launch();
  const page = await browser.newPage();
  const errs = [];
  page.on('pageerror', (e) => errs.push(String(e)));
  await page.goto(`http://localhost:${PORT}/project-pace/__ring-shadow-capture.html`, {
    waitUntil: 'networkidle',
  });
  await page.waitForFunction('window.__done===true', { timeout: 10000 });
  await (await page.$('#grid')).screenshot({ path: `${OUT_DIR}/ring-shadow-capture.png` });
  await browser.close();
  if (errs.length) console.log('PAGE ERRORS:\n' + errs.join('\n'));
  console.log('captured -> test-harness/output/ring-shadow-capture.png');
} finally {
  srv.kill('SIGTERM');
  rmSync(TMP, { force: true });
}
process.exit(0);
