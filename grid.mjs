import http from 'node:http';
import { createReadStream, existsSync, statSync } from 'node:fs';
import { join, extname } from 'node:path';
import { chromium } from 'playwright';
const ROOT = join(process.cwd(), 'dist');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };
const srv = http.createServer((req, res) => {
  const u = decodeURIComponent(req.url.split('?')[0]).replace(/^\/stargrim-source/, '');
  let p = join(ROOT, u);
  if (existsSync(p) && statSync(p).isDirectory()) p = join(p, 'index.html');
  if (!existsSync(p)) {
    res.writeHead(404).end();
    return;
  }
  res.writeHead(200, { 'content-type': MIME[extname(p)] || 'application/octet-stream' });
  createReadStream(p).pipe(res);
});
await new Promise((r) => srv.listen(0, r));
const port = srv.address().port;
const b = await chromium.launch({ args: ['--mute-audio'] });
const seeds = ['d9', 'f1', '23', '9e', '7a', 'f']; // the largest raw-orbit seeds from earlier
for (const sd of seeds) {
  const pg = await b.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
  await pg.goto(`http://127.0.0.1:${port}/stargrim-source/prototypes/_f.html?seed=${sd}`, {
    waitUntil: 'networkidle',
  });
  await pg.waitForTimeout(2600); // wait past the 1.5s min-set
  await pg.screenshot({ path: `/tmp/min_${sd}.png` });
  await pg.close();
}
console.log('captured');
await b.close();
srv.close();
