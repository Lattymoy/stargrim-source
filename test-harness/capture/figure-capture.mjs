// Visual review for the omnidirectional voxel figure: a full turntable
// (8 headings) plus a 1:1 compare against the reference silhouette and a
// flat-black silhouette check. Dev eye, not in test:fast.
// Run: node test-harness/capture/figure-capture.mjs
import { spawn } from 'child_process';
import { writeFileSync, rmSync, mkdirSync } from 'fs';
import { chromium } from 'playwright';

const PORT = 5614;
const ROOT = process.cwd();
const TMP = `${ROOT}/__figcap.html`;
const OUT = `${ROOT}/test-harness/output`;

const HTML = `<!doctype html><body style="margin:0;background:#d6d6d6">
<canvas id="turn"></canvas><canvas id="cmp"></canvas><img id=ref src="/ref" style="display:none">
<script type="module">
import { figurePalette, buildFigure, FIGURE_H } from './prototypes/figure.js';
import { renderRoverSprite } from './prototypes/rover.js';
const P = figurePalette();
const EVAL = { suit:[120,128,150], suitD:[80,86,104], gear:[100,107,128], boot:[60,64,78], helm:[92,99,120], visor:[150,160,182], skin:[120,116,124] };
const FLAT = (k=>({skin:k,suit:k,suitD:k,gear:k,boot:k,helm:k,visor:k}))([20,21,26]);
function fig(pal,h,N,SC){const b=document.createElement('canvas');b.width=N;b.height=N;
  renderRoverSprite(b, buildFigure(pal,{}), pal, {heading:h, scale:SC, sun:60, anchorY:N*0.95}); return b;}

// ── turntable: 8 evenly-spaced headings, eval palette ──
const tc=document.getElementById('turn'); const tx=tc.getContext('2d');
const N=150, SC=8.2, pad=10, COLS=8;
tc.width=pad+COLS*(N*0.62+pad); tc.height=N+28;
tx.fillStyle='#d6d6d6';tx.fillRect(0,0,tc.width,tc.height);tx.imageSmoothingEnabled=false;
const cw=N*0.62;
for(let i=0;i<COLS;i++){
  const h=i/COLS*Math.PI*2;
  tx.drawImage(fig(EVAL,h,N,SC), pad+i*(cw+pad)+(cw-N)/2, 0);
  tx.fillStyle='#333';tx.font='11px monospace';
  tx.fillText((i*45)+'\\u00b0', pad+i*(cw+pad)+4, N+16);
}

// ── 1:1 compare: reference | front | flat-black | 3/4 | side ──
const cc=document.getElementById('cmp'); const cx2=cc.getContext('2d');
const M=380, MSC=20.5, mpad=16, FH=FIGURE_H*MSC, mcw=M*0.6;
cc.width=mpad+5*(mcw+mpad); cc.height=M+28;
cx2.fillStyle='#d6d6d6';cx2.fillRect(0,0,cc.width,cc.height);cx2.imageSmoothingEnabled=false;
const labels=['REFERENCE','voxel front','flat-black','voxel 3/4','voxel side'];
const imgs=[null, fig(EVAL,0,M,MSC), fig(FLAT,0,M,MSC), fig(EVAL,Math.PI*0.25,M,MSC), fig(EVAL,Math.PI*0.5,M,MSC)];
window.__lay=()=>{
 const ref=document.getElementById('ref');
 for(let i=0;i<5;i++){const x=mpad+i*(mcw+mpad);
   if(i===0){const rh=FH, rw=ref.width/ref.height*rh; cx2.drawImage(ref, x+(mcw-rw)/2, M-rh, rw, rh);}
   else cx2.drawImage(imgs[i], x+(mcw-M)/2, 0);
   cx2.fillStyle='#333';cx2.font='12px monospace';cx2.fillText(labels[i], x+4, M+18);}
 window.__done=1;
};
const ri=document.getElementById('ref'); if(ri.complete&&ri.naturalWidth)window.__lay(); else ri.onload=window.__lay;
</script></body>`;
writeFileSync(TMP, HTML);
mkdirSync(OUT, { recursive: true });
const vite = spawn('npx', ['vite', '--port', PORT], { cwd: ROOT, stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 2800));
const br = await chromium.launch();
const pg = await br.newPage({ viewport: { width: 1280, height: 820 } });
pg.on('pageerror', (e) => console.log('[err]', e.message));
await pg.route('**/ref', (route) => route.fulfill({ path: '/tmp/ref-idle-w.png' }));
await pg.goto(`http://localhost:${PORT}/project-pace/__figcap.html`);
await pg
  .waitForFunction(() => window.__done, null, { timeout: 15000 })
  .catch(() => console.log('TIMEOUT'));
await pg.locator('#turn').screenshot({ path: `${OUT}/figure-turntable.png` });
await pg.locator('#cmp').screenshot({ path: `${OUT}/figure-compare.png` });
console.log('wrote turntable + compare');
await br.close();
vite.kill();
rmSync(TMP);
