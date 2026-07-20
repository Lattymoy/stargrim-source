import { chromium } from 'playwright';
const b = await chromium.launch({ args: ['--no-sandbox'] });
const p = await b.newPage({ viewport: { width: 400, height: 560 } });
const errs = [];
p.on('pageerror', (e) => errs.push(String(e).split('\n')[0]));
await p.goto('http://127.0.0.1:5200/stargrim-source/test-harness/cavern-scene.html', {
  waitUntil: 'load',
  timeout: 30000,
});
await p.waitForFunction('window.__sceneReady === true', { timeout: 20000 }).catch(() => {});
const r = await p.evaluate(() => {
  const c = document.getElementById('c');
  const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
  const tones = new Set();
  let lit = 0;
  for (let i = 0; i < d.length; i += 4) {
    tones.add(d[i] + ',' + d[i + 1] + ',' + d[i + 2]);
    if (d[i] + d[i + 1] + d[i + 2] > 60) lit++;
  }
  return { tones: tones.size, lit, px: d.length / 4 };
});
const ok = r.lit > r.px * 0.5 && r.tones > 8 && errs.length === 0;
console.log(`  the scene rendered: ${r.tones} tones, ${((100 * r.lit) / r.px).toFixed(0)}% of the frame lit`);
console.log(ok ? '  a cavern, from a layout and nothing else' : '  BLANK OR BROKEN ' + (errs[0] || ''));
await b.close();
process.exit(ok ? 0 : 1);
