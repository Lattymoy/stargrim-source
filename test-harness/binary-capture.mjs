// Visual self-review for the binary star: spins vite, renders a few donor/
// accretor pairs at close time samples (so the stream flow is visible), upscales,
// screenshots to test-harness/output/binary-capture.png.
// Run: node test-harness/binary-capture.mjs   (dev eye, not in test:fast)
import { spawn } from 'child_process';
import { writeFileSync, rmSync, mkdirSync } from 'fs';
import { chromium } from 'playwright';

const PORT = 5599;
const ROOT = process.cwd();
const TMP = `${ROOT}/__binary-capture.html`;
const OUT_DIR = `${ROOT}/test-harness/output`;

const HTML = `<!doctype html><html><head><meta charset="utf8">
<style>body{margin:0;background:#04060c}canvas{display:block}</style></head>
<body><canvas id="grid"></canvas>
<script type="module">
import { renderBinary } from './src/space/celestial/index.js';
const pairs=[['red_giant','white_dwarf'],['blue_giant','red_dwarf'],['yellow_dwarf','white_dwarf']];
const times=[0,0.3,0.6];
const Z=5,pad=16,labelH=20;
const probe=renderBinary({donorClass:'red_giant',accClass:'white_dwarf',seed:1,time:0});
const N=probe.N,cell=N*Z;
const cvs=document.getElementById('grid');
cvs.width=pad+times.length*(cell+pad);
cvs.height=pad+labelH+pairs.length*(cell+pad+labelH);
const ctx=cvs.getContext('2d');ctx.imageSmoothingEnabled=false;
ctx.fillStyle='#04060c';ctx.fillRect(0,0,cvs.width,cvs.height);
ctx.fillStyle='#9fb0c8';ctx.font='12px monospace';
times.forEach((t,ci)=>ctx.fillText('t='+t+'s',pad+ci*(cell+pad)+4,13));
pairs.forEach((pr,ri)=>{const y0=pad+labelH+ri*(cell+pad+labelH);
  ctx.fillStyle='#cfe0f8';ctx.font='13px monospace';ctx.fillText(pr[0]+' -> '+pr[1],pad,y0-5);
  times.forEach((t,ci)=>{const r=renderBinary({donorClass:pr[0],accClass:pr[1],seed:7000+ri,rotation:0.5,time:t});
    ctx.imageSmoothingEnabled=false;ctx.drawImage(r.canvas,0,0,r.N,r.N,pad+ci*(cell+pad),y0,cell,cell);});});
window.__done=true;
</script></body></html>`;

async function waitServer() {
  for (let i = 0; i < 80; i++) {
    try {
      const r = await fetch(`http://localhost:${PORT}/project-pace/__binary-capture.html`);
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
  await page.goto(`http://localhost:${PORT}/project-pace/__binary-capture.html`, {
    waitUntil: 'networkidle',
  });
  await page.waitForFunction('window.__done===true', { timeout: 10000 });
  await (await page.$('#grid')).screenshot({ path: `${OUT_DIR}/binary-capture.png` });
  await browser.close();
  if (errs.length) console.log('PAGE ERRORS:\n' + errs.join('\n'));
  console.log('captured -> test-harness/output/binary-capture.png');
} finally {
  srv.kill('SIGTERM');
  rmSync(TMP, { force: true });
}
process.exit(0);
