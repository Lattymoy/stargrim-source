import http from 'node:http';
import { createReadStream, existsSync, statSync } from 'node:fs';
import { join, extname } from 'node:path';
import { chromium } from 'playwright';
import fs from 'node:fs';
const out='/tmp/f'; fs.mkdirSync(out,{recursive:true});
const ROOT=join(process.cwd(),'dist'); const MIME={'.html':'text/html','.js':'text/javascript','.css':'text/css'};
const srv=http.createServer((req,res)=>{const u=decodeURIComponent(req.url.split('?')[0]).replace(/^\/project-pace/,'');let p=join(ROOT,u);if(existsSync(p)&&statSync(p).isDirectory())p=join(p,'index.html');if(!existsSync(p)){res.writeHead(404).end();return;}res.writeHead(200,{'content-type':MIME[extname(p)]||'application/octet-stream'});createReadStream(p).pipe(res);});
await new Promise(r=>srv.listen(0,r)); const port=srv.address().port;
const b=await chromium.launch({args:['--mute-audio']});
const pg=await b.newPage({viewport:{width:412,height:870},deviceScaleFactor:2});
const errs=[]; pg.on('pageerror',e=>errs.push('PE:'+String(e).slice(0,200)));
await pg.goto(`http://127.0.0.1:${port}/project-pace/prototypes/_f.html`,{waitUntil:'networkidle'});
await pg.waitForTimeout(2500);
// what's the nav state at rest?
const st0=await pg.evaluate(()=>{const sc=window.__runtime.active;const f=sc._fns||{};return {hasMap: typeof f.openMap, btns:[...document.querySelectorAll('button')].map(b=>b.textContent.trim())};});
console.log('AT REST', JSON.stringify(st0));
await pg.screenshot({path:out+'/flow0.png'});
// open MAP, see what's selectable
await pg.evaluate(()=>{const sc=window.__runtime.active; if(sc._fns&&sc._fns.openMap) sc._fns.openMap();});
await pg.waitForTimeout(600); await pg.screenshot({path:out+'/flow1-map.png'});
console.log('ERR', errs.length?errs.slice(0,4):'none');
await b.close(); srv.close();
