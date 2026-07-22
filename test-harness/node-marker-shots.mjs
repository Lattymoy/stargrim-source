// Node-marker gallery. Renders all six surface node markers -- fight/seam/cavern, each on
// the ground (ring) and in flight (beacon) -- to PNGs for eyeballing after a marker change.
//
// Uses the committed __placeForCapture hook, which is why this file exists: it SNAPS the
// camera onto the node so the very next renderSurface sees it. Before the hook, every
// capture eased the camera at dt*8 and shot the frame before it arrived, so distant nodes
// rendered blank. This does NOT auto-verify by pixel count: a thin low-alpha ring over
// textured terrain does not separate cleanly from the ground by colour thresholding (the
// ring primitive renders 2000+ px on a blank canvas, but against terrain in a delta the
// coloured pixels blend below any safe threshold). The images are the deliverable.
//
// Run: node test-harness/node-marker-shots.mjs --out public/visual-changes/node-markers/shots
import { chromium } from 'playwright';
import { createServer } from 'vite';
import { fileURLToPath } from 'url';
import { dirname, resolve } from 'path';
import { mkdirSync, writeFileSync } from 'fs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const out = process.argv[process.argv.indexOf('--out') + 1] || '/tmp/node-markers';
mkdirSync(out, { recursive: true });
const W = 560,
  H = 360;

const PAGE = `<!doctype html><meta charset=utf-8><canvas id=c></canvas>
<script type=module>
import * as SW from '/stargrim-source/src/space/surfaceWorld.js';
import { zonesNear, depositsNear, DEPOSIT_CELL } from '/stargrim-source/src/space/encounterZones.js';
import { mouthsNear, MOUTH_CELL } from '/stargrim-source/src/space/caveMouths.js';
import { BIOME_VARIANTS } from '/stargrim-source/src/space/biomePalettes.js';
const c=document.getElementById('c');c.width=${W};c.height=${H};
const ctx=c.getContext('2d',{willReadFrequently:true});
function find(kind){
  for(let r=200;r<=9000;r+=180)for(let a=0;a<6.28;a+=0.22){
    const x=Math.cos(a)*r,y=Math.sin(a)*r;
    if(kind==='fight'){const z=zonesNear(x,y,480,1,null,1);if(z&&z[0])return z[0];}
    else if(kind==='seam'){const d=depositsNear(x,y,DEPOSIT_CELL,1,1,480);if(d&&d[0])return d[0];}
    else {const m=mouthsNear(x,y,MOUTH_CELL,1,null,1);for(const q of m)return q;}
  } return null;
}
window.__shot=(kind,flight)=>{
  SW.createSurface('BARREN',BIOME_VARIANTS.BARREN[0],false); SW.resetMorphState();
  const n=find(kind); if(!n) return {err:'none'};
  const off = flight?700:130;
  SW.__placeForCapture(n.x, n.y+off, {flight, onFoot:!flight});
  SW.renderSurface(ctx,${W},${H},{time:800});
  return {url:c.toDataURL('image/png')};
};
window.__ready=1;
</script>`;

const server = await createServer({
  root,
  server: { port: 5218, watch: null },
  logLevel: 'silent',
});
await server.listen();
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: W + 40, height: H + 40 } });
const errs = [];
page.on('pageerror', (e) => errs.push(e.message));
await page.route('**/__n.html', (r) =>
  r.fulfill({ status: 200, contentType: 'text/html', body: PAGE }),
);
await page.goto('http://localhost:5218/stargrim-source/__n.html', { waitUntil: 'networkidle' });
await page.waitForFunction(() => window.__ready === 1, { timeout: 30000 });

const shots = [
  ['fight', false, 'fight-ring'],
  ['seam', false, 'seam-ring'],
  ['cavern', false, 'cavern-ring'],
  ['fight', true, 'fight-beacon'],
  ['seam', true, 'seam-beacon'],
  ['cavern', true, 'cavern-beacon'],
];
for (const [kind, flight, tag] of shots) {
  const r = await page.evaluate(([k, f]) => window.__shot(k, f), [kind, flight]);
  if (r.err) {
    console.log(`${tag}: ${r.err}`);
    continue;
  }
  writeFileSync(`${out}/${tag}.png`, Buffer.from(r.url.split(',')[1], 'base64'));
  console.log(`wrote ${tag}.png`);
}
if (errs.length) console.log('PAGE ERRORS:', errs.slice(0, 2).join(' | '));
await browser.close();
await server.close();
