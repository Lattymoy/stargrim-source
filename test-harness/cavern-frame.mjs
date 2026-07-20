// THE EXTRACTION ORACLE (Cavern Integration Arc, Phase 0).
// Renders ONE pinned frame of the walk view -- fixed seed, biome, camera, day -- and writes
// its raw pixels. Every slice of the extraction re-runs this and compares byte for byte: a
// port that changes the picture fails. Same instrument composite.js was extracted under.
import { chromium } from 'playwright';
import fs from 'node:fs';
const out = process.argv[2] || '/tmp/cavern-frame.bin';
const b = await chromium.launch({ args: ['--no-sandbox'] });
const p = await b.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true });
const errs = [];
p.on('pageerror', (e) => errs.push(String(e)));
await p.goto('http://127.0.0.1:5200/stargrim-source/prototypes/layout-builder.html?tod=0.45&t=1000', {
  waitUntil: 'load',
  timeout: 30000,
});
await p.waitForTimeout(1500);
await p.evaluate(() => {
  const s = document.getElementById('biome');
  s.value = [...s.options][34].value;
  s.dispatchEvent(new Event('change', { bubbles: true }));
  const e = document.getElementById('seed');
  e.value = '42326501';
  e.dispatchEvent(new Event('input', { bubbles: true }));
});
await p.click('#genLayout');
await p.waitForTimeout(2200);
await p.click('#toWalk');
await p.waitForTimeout(1800);
// pin the camera exactly, and let the ease settle so the snapped camera is deterministic
await p.evaluate(() => window.__lb.set(0, 120));
await p.waitForTimeout(1200);
const px = await p.evaluate(() => {
  const c = document.getElementById('view');
  const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
  return Array.from(d);
});
fs.writeFileSync(out, Buffer.from(px));
console.log('frame', px.length / 4, 'px ->', out, '| errors', errs.length, errs[0] || '');
await b.close();
