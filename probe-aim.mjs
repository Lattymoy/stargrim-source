import http from 'node:http';
import { createReadStream, existsSync, statSync } from 'node:fs';
import { join, extname } from 'node:path';
import { chromium } from 'playwright';
import fs from 'node:fs';
const out='/tmp/aim'; fs.mkdirSync(out,{recursive:true});
const ROOT=join(process.cwd(),'dist'); const MIME={'.html':'text/html','.js':'text/javascript','.css':'text/css'};
const srv=http.createServer((req,res)=>{const u=decodeURIComponent(req.url.split('?')[0]).replace(/^\/project-pace/,'');let p=join(ROOT,u);if(existsSync(p)&&statSync(p).isDirectory())p=join(p,'index.html');if(!existsSync(p)){res.writeHead(404).end();return;}res.writeHead(200,{'content-type':MIME[extname(p)]||'application/octet-stream'});createReadStream(p).pipe(res);});
await new Promise(r=>srv.listen(0,r));
const b=await chromium.launch({args:['--mute-audio']});
const pg=await b.newPage({viewport:{width:412,height:870},deviceScaleFactor:2});
pg.on('pageerror',e=>console.log('PAGEERR:',String(e).slice(0,160)));
await pg.goto(`http://127.0.0.1:${srv.address().port}/project-pace/prototypes/surface-view.html?probe=1`,{waitUntil:'networkidle'});
await pg.waitForTimeout(1500);
await pg.evaluate(()=>window.__probe.morphWalker()); await pg.waitForTimeout(1400);
await pg.click('#wpnBolt'); await pg.waitForTimeout(250);
await pg.evaluate(()=>window.__probe.toNearestZone());
// dense capture at 40ms to catch tracer frames (tracer life 0.08-0.1)
for(let i=0;i<110;i++){ await pg.waitForTimeout(40); await pg.screenshot({path:join(out,`f${String(i).padStart(3,'0')}.png`)}); }
console.log('done');
await b.close(); srv.close();
