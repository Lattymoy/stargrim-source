import { chromium } from 'playwright';
import { createServer } from 'vite';
import { fileURLToPath } from 'url';
import { dirname, resolve } from 'path';
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const W=560,H=360;
const PAGE=`<!doctype html><meta charset=utf-8><canvas id=c></canvas>
<script type=module>
import * as SW from '/stargrim-source/src/space/surfaceWorld.js';
import { mouthsNear, MOUTH_CELL } from '/stargrim-source/src/space/caveMouths.js';
import { BIOME_VARIANTS } from '/stargrim-source/src/space/biomePalettes.js';
const c=document.getElementById('c');c.width=${W};c.height=${H};
const ctx=c.getContext('2d',{willReadFrequently:true});
window.__shot=(flight)=>{
  SW.createSurface('BARREN',BIOME_VARIANTS.BARREN[0],false);
  SW.renderSurface(ctx,${W},${H},{time:800});SW.resetMorphState();
  let best=null;
  for(let r=0;r<=6000&&!best;r+=200)for(let a=0;a<6.28;a+=0.3){
    const ms=mouthsNear(Math.cos(a)*r,Math.sin(a)*r,MOUTH_CELL,1,null,1);
    for(const m of ms){ if(SW.__mouthOk(m)){best=m;break;} }
    if(best)break;}
  if(!best)return{err:1};
  SW.__shotPlace(best.x,best.y+ (flight?260:200),flight);
  for(let i=0;i<240;i++)SW.updateMorph(1/60,{x:0,y:0});
  SW.renderSurface(ctx,${W},${H},{time:800});
  // count green pixels
  const d=ctx.getImageData(0,0,${W},${H}).data; let g=0;
  for(let i=0;i<d.length;i+=4){if(d[i+1]>120&&d[i+1]>d[i]+30&&d[i+1]>d[i+2]+20)g++;}
  return{green:g,morphS:flight?1:0,mk:globalThis.__mk};
};
window.__ready=1;
</script>`;
const server=await createServer({root,server:{port:5211,watch:null},logLevel:'silent'});
await server.listen();
const b=await chromium.launch();const p=await b.newPage({viewport:{width:W+40,height:H+40}});
const errs=[];p.on('pageerror',e=>errs.push(e.message));
await p.route('**/__mk.html',r=>r.fulfill({status:200,contentType:'text/html',body:PAGE}));
await p.goto('http://localhost:5211/stargrim-source/__mk.html',{waitUntil:'networkidle'});
await p.waitForFunction(()=>window.__ready===1,{timeout:30000});
for(const f of [false,true]){const r=await p.evaluate(fl=>window.__shot(fl),f);console.log(f?'FLIGHT':'GROUND',JSON.stringify(r));}
if(errs.length)console.log('ERRORS',errs.slice(0,2).join(' | '));
await b.close();await server.close();
