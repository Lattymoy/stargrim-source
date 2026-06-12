// Visual self-review for the figure silhouette: every authored variant at 12x
// on light + dark, plus a scale row next to the buggy at 4x.
// Run: node test-harness/capture/figure-capture.mjs   (dev eye, not in test:fast)
import { spawn } from 'child_process';
import { writeFileSync, rmSync, mkdirSync } from 'fs';
import { chromium } from 'playwright';

const PORT = 5605;
const ROOT = process.cwd();
const TMP = `${ROOT}/__figure-capture.html`;
const OUT_DIR = `${ROOT}/test-harness/output`;

const HTML = `<!doctype html><html><head><meta charset="utf8">
<style>body{margin:0;background:#888}canvas{display:block}</style></head>
<body><canvas id="grid"></canvas>
<script type="module">
import { drawFigure, FIGURE_VARIANTS } from './prototypes/figure.js';
import { makePalette, buildRover, renderRoverSprite } from './prototypes/rover.js';
const cvs=document.getElementById('grid');
const Z=12, cellW=11*Z, cellH=16*Z, pad=12;
const names=FIGURE_VARIANTS;
cvs.width=pad+names.length*(cellW+pad);
cvs.height=pad+2*(cellH+pad)+240;
const ctx=cvs.getContext('2d');ctx.imageSmoothingEnabled=false;
let ry=pad;
for(const bg of ['#e8e4da','#1a2030']){
  names.forEach((n,ci)=>{
    const x0=pad+ci*(cellW+pad);
    ctx.fillStyle=bg;ctx.fillRect(x0,ry,cellW,cellH);
    drawFigure(ctx, x0+cellW/2, ry+cellH-1.5*Z, {art:n, scale:Z,
      tone: bg==='#1a2030' ? '#dde3ea' : '#0b0d12'});
    ctx.fillStyle= bg==='#1a2030' ? '#9fb0c8' : '#222';
    ctx.font='11px monospace';
    ctx.fillText(n, x0+3, ry+12);
  });
  ry+=cellH+pad;
}
// scale row: buggy side-on + locked picks at 4x on terrain ground
const RC=makePalette('ALLIANCE');const rf=buildRover(RC);
const rb=document.createElement('canvas');rb.width=96;rb.height=84;
renderRoverSprite(rb, rf, RC, {heading:0, scale:1.15, sun:50, anchorY:60});
const Z2=4, gy=ry, gh=220;
ctx.fillStyle='#9a8f7d';ctx.fillRect(0,gy,cvs.width,gh);
const groundY=gy+gh-50;
// rover anchorY=60 puts its ground line at buffer y=60; align that to groundY
ctx.drawImage(rb, 0,0,96,84, 40, groundY-60*Z2+ (60-60)*Z2 - (60*Z2-60*Z2), 96*Z2, 84*Z2);
// simpler: top of drawn rover = groundY - 60*Z2 ... wheels rest at y=60 in buf
ctx.fillStyle='#9a8f7d';ctx.fillRect(0,gy,cvs.width,gh); // redo bg, redraw rover clean
ctx.fillStyle='#222';ctx.font='13px monospace';
ctx.fillText('scale @4x: buggy vs locked picks  (M front/side, F front/side)', 14, gy+16);
ctx.drawImage(rb, 0,0,96,84, 40, groundY-60*Z2, 96*Z2, 84*Z2);
let fx=500;
for(const [sex,f] of [['M','front'],['M','side'],['F','front'],['F','side']]){
  drawFigure(ctx, fx, groundY, {sex, facing:f, scale:Z2});
  fx+=70;
}
ctx.strokeStyle='rgba(0,0,0,0.35)';ctx.beginPath();ctx.moveTo(0,groundY+Z2/2);ctx.lineTo(cvs.width,groundY+Z2/2);ctx.stroke();
window.__done=1;
</script></body></html>`;

writeFileSync(TMP, HTML);
mkdirSync(OUT_DIR, { recursive: true });
const vite = spawn('npx', ['vite', '--port', PORT], { cwd: ROOT, stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 3000));
const br = await chromium.launch();
const pg = await br.newPage({ viewport: { width: 1200, height: 900 } });
pg.on('pageerror', (e) => console.log('[err]', e.message));
await pg.goto(`http://localhost:${PORT}/project-pace/__figure-capture.html`);
await pg.waitForFunction(() => window.__done, null, { timeout: 15000 });
await pg.locator('#grid').screenshot({ path: `${OUT_DIR}/figure-capture.png` });
console.log('wrote', `${OUT_DIR}/figure-capture.png`);
await br.close();
vite.kill();
rmSync(TMP);
