// Visual self-review for the galaxy danger/reward overlay: renders a few
// black-hole galaxies with spec.dangerOverlay off vs on, side by side, so the
// core-ward gradient + neutron regional warps read. Dev eye, not in test:fast.
import { spawn } from 'child_process';
import { writeFileSync, rmSync, mkdirSync } from 'fs';
import { chromium } from 'playwright';

const PORT = 5599;
const ROOT = process.cwd();
const TMP = `${ROOT}/__galaxy-field-capture.html`;
const OUT_DIR = `${ROOT}/test-harness/output`;

const HTML = `<!doctype html><html><head><meta charset="utf8">
<style>body{margin:0;background:#04060c}canvas{display:block}</style></head>
<body><canvas id="grid"></canvas>
<script type="module">
import { renderGalaxy } from './src/space/map/galaxyRender.js';
import { generateGalaxy } from './src/space/map/galaxyGen.js';
// pick black-hole galaxies, preferring ones with a far-out neutron node
function pick(){
  const out=[];
  for(let s=0;s<6000 && out.length<3;s++){
    const g=generateGalaxy(s*53+11); if(!g.hasBlackHole) continue;
    const far=g.nodes.some(n=>n.starClass==='neutron_star' && Math.hypot(n.x,n.y)>0.5);
    if(far) out.push(g.seed);
  }
  while(out.length<3) out.push(11);
  return out;
}
const seeds=pick();
const Z=2,pad=16,labelH=18;
const probe=renderGalaxy({seed:seeds[0],zoom:1});
const N=probe.N,cell=N*Z;
const cvs=document.getElementById('grid');
cvs.width=pad+2*(cell+pad);
cvs.height=pad+labelH+seeds.length*(cell+pad+labelH);
const ctx=cvs.getContext('2d');ctx.imageSmoothingEnabled=false;
ctx.fillStyle='#04060c';ctx.fillRect(0,0,cvs.width,cvs.height);
ctx.fillStyle='#9fb0c8';ctx.font='12px monospace';
ctx.fillText('overlay OFF',pad+4,13);
ctx.fillText('overlay ON (danger/reward field)',pad+cell+pad+4,13);
seeds.forEach((sd,ri)=>{
  const y0=pad+labelH+ri*(cell+pad+labelH);
  ctx.fillStyle='#cfe0f8';ctx.font='12px monospace';ctx.fillText('galaxy '+sd,pad,y0-4);
  const off=renderGalaxy({seed:sd,zoom:1,dangerOverlay:false});
  ctx.imageSmoothingEnabled=false;ctx.drawImage(off.canvas,0,0,off.N,off.N,pad,y0,cell,cell);
  const on=renderGalaxy({seed:sd,zoom:1,dangerOverlay:true});
  ctx.imageSmoothingEnabled=false;ctx.drawImage(on.canvas,0,0,on.N,on.N,pad+cell+pad,y0,cell,cell);
});
window.__done=true;
</script></body></html>`;

async function waitServer() {
  for (let i = 0; i < 80; i++) {
    try {
      const r = await fetch(`http://localhost:${PORT}/project-pace/__galaxy-field-capture.html`);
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
  await page.goto(`http://localhost:${PORT}/project-pace/__galaxy-field-capture.html`, {
    waitUntil: 'networkidle',
  });
  await page.waitForFunction('window.__done===true', { timeout: 10000 });
  await (await page.$('#grid')).screenshot({ path: `${OUT_DIR}/galaxy-field-capture.png` });
  await browser.close();
  if (errs.length) console.log('PAGE ERRORS:\n' + errs.join('\n'));
  console.log('captured -> test-harness/output/galaxy-field-capture.png');
} finally {
  srv.kill('SIGTERM');
  rmSync(TMP, { force: true });
}
process.exit(0);
