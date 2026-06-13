// Walk-cycle review for the voxel soldier: an 8-phase filmstrip (side +
// front) and looping GIFs (side + 3/4). Dev eye, not in test:fast.
// Run: node test-harness/capture/figure-walk-capture.mjs
import { spawn } from 'child_process';
import { writeFileSync, rmSync, mkdirSync } from 'fs';
import { chromium } from 'playwright';
import { execSync } from 'child_process';

const PORT = 5619;
const ROOT = process.cwd();
const TMP = `${ROOT}/__figwalk.html`;
const OUT = `${ROOT}/test-harness/output`;
const FR = 24;

const HTML = `<!doctype html><body style="margin:0;background:#b9b2a3">
<canvas id="strip"></canvas><canvas id="cell" width=120 height=150></canvas>
<script type="module">
import { buildFigure } from './prototypes/figure.js';
import { renderRoverSprite } from './prototypes/rover.js';
const EVAL = { suit:[120,128,150], suitD:[80,86,104], gear:[100,107,128], boot:[60,64,78], helm:[92,99,120], visor:[150,160,182], skin:[120,116,124] };
const draw = (cv, h, ph, N, SC, anchor) => {
  const b = document.createElement('canvas'); b.width=N; b.height=N;
  renderRoverSprite(b, buildFigure(EVAL,{mov:1,phase:ph,t:0}), EVAL, {heading:h, scale:SC, sun:60, anchorY:anchor});
  return b;
};
// filmstrip: side + front, 8 phases
const sc=document.getElementById('strip'); const sx=sc.getContext('2d');
const N=150, SC=8.2, pad=8, COLS=8, cw=N*0.6;
sc.width=pad+COLS*(cw+pad); sc.height=2*(N+22)+10;
sx.fillStyle='#b9b2a3';sx.fillRect(0,0,sc.width,sc.height);sx.imageSmoothingEnabled=false;
for(let i=0;i<COLS;i++){const ph=i/COLS*Math.PI*2;
  sx.drawImage(draw(sc,Math.PI*0.5,ph,N,SC,N*0.95), pad+i*(cw+pad)+(cw-N)/2, 0);
  sx.drawImage(draw(sc,0,ph,N,SC,N*0.95), pad+i*(cw+pad)+(cw-N)/2, N+22);
  sx.fillStyle='#222';sx.font='10px monospace';sx.fillText('ph'+(i*45), pad+i*(cw+pad)+2, N+14);}
sx.fillStyle='#222';sx.font='11px monospace';
sx.fillText('SIDE (heading 90) — scissor stride', 6, 12);
sx.fillText('FRONT (heading 0)', 6, sc.height-6);
// GIF frame source
const cc=document.getElementById('cell'); const ctx=cc.getContext('2d');ctx.imageSmoothingEnabled=false;
window.shot=(ph,h)=>{ctx.fillStyle='#b9b2a3';ctx.fillRect(0,0,120,150);
  ctx.drawImage(draw(cc,h,ph,120,7.2,142),0,0); return cc.toDataURL('image/png');};
window.__ready=1;
</script></body>`;
writeFileSync(TMP, HTML);
mkdirSync(`${OUT}/frames`, { recursive: true });
const vite = spawn('npx', ['vite', '--port', PORT], { cwd: ROOT, stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 2800));
const br = await chromium.launch();
const pg = await br.newPage({ viewport: { width: 900, height: 380 } });
pg.on('pageerror', (e) => console.log('[err]', e.message));
await pg.goto(`http://localhost:${PORT}/project-pace/__figwalk.html`);
await pg.waitForFunction(() => window.__ready, null, { timeout: 12000 });
await pg.locator('#strip').screenshot({ path: `${OUT}/walk-strip.png` });
for (const [tag, h] of [
  ['side', Math.PI * 0.5],
  ['q34', Math.PI * 0.25],
]) {
  for (let i = 0; i < FR; i++) {
    const data = await pg.evaluate(([p, hd]) => window.shot(p, hd), [(i / FR) * Math.PI * 2, h]);
    writeFileSync(
      `${OUT}/frames/${tag}_${String(i).padStart(2, '0')}.png`,
      Buffer.from(data.split(',')[1], 'base64'),
    );
  }
}
await br.close();
vite.kill();
rmSync(TMP);
// assemble GIFs via PIL (temp script avoids inline-escape hell)
const PY = `${ROOT}/__figgif.py`;
writeFileSync(
  PY,
  [
    'from PIL import Image',
    'import glob, sys',
    'out = sys.argv[1]',
    "for tag in ['side', 'q34']:",
    "    fs = sorted(glob.glob(f'{out}/frames/{tag}_*.png'))",
    "    ims = [Image.open(f).convert('P', palette=Image.ADAPTIVE) for f in fs]",
    "    ims[0].save(f'{out}/walk-{tag}.gif', save_all=True, append_images=ims[1:], duration=55, loop=0, disposal=2)",
  ].join('\n'),
);
execSync(`python3 ${PY} ${OUT}`, { stdio: 'inherit' });
rmSync(PY);
console.log('wrote walk-strip.png, walk-side.gif, walk-q34.gif');
