// Visual self-review for stations: a grid of distinct seeds (uniqueness check) at
// a couple rotations + dock states. Dev eye, not in test:fast.
import { spawn } from 'child_process';
import { writeFileSync, rmSync, mkdirSync } from 'fs';
import { chromium } from 'playwright';

const PORT = 5599;
const ROOT = process.cwd();
const TMP = `${ROOT}/__station-capture.html`;
const OUT_DIR = `${ROOT}/test-harness/output`;

const HTML = `<!doctype html><html><head><meta charset="utf8">
<style>body{margin:0;background:#04060c}canvas{display:block}</style></head>
<body><canvas id="grid"></canvas>
<script type="module">
import { renderStation } from './src/space/celestial/station.js';
const seeds=[3,7,11,19,23,31,42,57,68,84,99,123];   // distinct -> judge uniqueness
const cols=4, Z=5, pad=14, labelH=16, rot=0.6, dock=0.7;
const probe=renderStation({seed:3,rotation:0,lightAngle:35});
const N=probe.N, cell=N*Z;
const rows=Math.ceil(seeds.length/cols);
const cvs=document.getElementById('grid');
cvs.width=pad+cols*(cell+pad);
cvs.height=pad+rows*(cell+pad+labelH);
const ctx=cvs.getContext('2d');ctx.imageSmoothingEnabled=false;
ctx.fillStyle='#04060c';ctx.fillRect(0,0,cvs.width,cvs.height);
seeds.forEach((sd,i)=>{
  const c=i%cols, r=Math.floor(i/cols);
  const x0=pad+c*(cell+pad), y0=pad+labelH+r*(cell+pad+labelH);
  ctx.fillStyle='#9fb0c8';ctx.font='11px monospace';ctx.fillText('seed '+sd,x0+2,y0-4);
  const out=renderStation({seed:sd,rotation:rot,lightAngle:35,dockOpen:dock});
  ctx.imageSmoothingEnabled=false;
  ctx.drawImage(out.canvas,0,0,out.N,out.N,x0,y0,cell,cell);
});
window.__done=true;
</script></body></html>`;

async function waitServer() {
  for (let i = 0; i < 80; i++) {
    try {
      const r = await fetch(`http://localhost:${PORT}/project-pace/__station-capture.html`);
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
  await page.goto(`http://localhost:${PORT}/project-pace/__station-capture.html`, {
    waitUntil: 'networkidle',
  });
  await page.waitForFunction('window.__done===true', { timeout: 10000 });
  await (await page.$('#grid')).screenshot({ path: `${OUT_DIR}/station-capture.png` });
  await browser.close();
  if (errs.length) console.log('PAGE ERRORS:\n' + errs.join('\n'));
  console.log('captured -> test-harness/output/station-capture.png');
} finally {
  srv.kill('SIGTERM');
  rmSync(TMP, { force: true });
}
process.exit(0);
