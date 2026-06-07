// Visual self-review for the black hole: spins vite, renders each disk ramp at a
// few rotation samples (so the Keplerian swirl + shimmer read), upscales, and
// screenshots to test-harness/output/blackhole-capture.png.
// Run: node test-harness/capture/blackhole-capture.mjs   (dev eye, not in test:fast)
import { spawn } from 'child_process';
import { writeFileSync, rmSync, mkdirSync } from 'fs';
import { chromium } from 'playwright';

const PORT = 5599;
const ROOT = process.cwd();
const TMP = `${ROOT}/__blackhole-capture.html`;
const OUT_DIR = `${ROOT}/test-harness/output`;

const HTML = `<!doctype html><html><head><meta charset="utf8">
<style>body{margin:0;background:#04060c}canvas{display:block}</style></head>
<body><canvas id="grid"></canvas>
<script type="module">
import { renderBlackHole } from './src/space/celestial/index.js';
import { BH_DISK_RAMPS } from './src/space/celestial/palette.js';
const styles=Object.keys(BH_DISK_RAMPS);
const rots=[0,0.7,1.5];
const seeds=[4,9];               // two seeds per style row (tilt/size variety)
const Z=4,pad=16,labelH=20;
const probe=renderBlackHole({seed:4,rotation:0,variant:0});
const N=probe.N,cell=N*Z;
const rows=styles.length*seeds.length;
const cvs=document.getElementById('grid');
cvs.width=pad+rots.length*(cell+pad);
cvs.height=pad+labelH+rows*(cell+pad+labelH);
const ctx=cvs.getContext('2d');ctx.imageSmoothingEnabled=false;
ctx.fillStyle='#04060c';ctx.fillRect(0,0,cvs.width,cvs.height);
ctx.fillStyle='#9fb0c8';ctx.font='12px monospace';
rots.forEach((r,ci)=>ctx.fillText('rot='+r,pad+ci*(cell+pad)+4,13));
let ri=0;
styles.forEach((st,si)=>seeds.forEach((sd)=>{
  const y0=pad+labelH+ri*(cell+pad+labelH);
  ctx.fillStyle='#cfe0f8';ctx.font='13px monospace';ctx.fillText(st+'  seed '+sd,pad,y0-5);
  rots.forEach((r,ci)=>{const out=renderBlackHole({seed:sd,rotation:r,variant:si});
    ctx.imageSmoothingEnabled=false;ctx.drawImage(out.canvas,0,0,out.N,out.N,pad+ci*(cell+pad),y0,cell,cell);});
  ri++;
}));
window.__done=true;
</script></body></html>`;

async function waitServer() {
  for (let i = 0; i < 80; i++) {
    try {
      const r = await fetch(`http://localhost:${PORT}/project-pace/__blackhole-capture.html`);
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
  await page.goto(`http://localhost:${PORT}/project-pace/__blackhole-capture.html`, {
    waitUntil: 'networkidle',
  });
  await page.waitForFunction('window.__done===true', { timeout: 10000 });
  await (await page.$('#grid')).screenshot({ path: `${OUT_DIR}/blackhole-capture.png` });
  await browser.close();
  if (errs.length) console.log('PAGE ERRORS:\n' + errs.join('\n'));
  console.log('captured -> test-harness/output/blackhole-capture.png');
} finally {
  srv.kill('SIGTERM');
  rmSync(TMP, { force: true });
}
process.exit(0);
