// ─────────────────────────────────────────────────────────────────────────
// CLOUD MOTION PROBE — measures the cruise cloud deck's per-frame screen
// displacement during sustained level flight, from PIXELS.
//
// Mac: "clouds jitter and are not smooth during flight." The deck's screen
// motion should advance ~evenly every frame at constant flight velocity.
// This drives the REAL surfaceWorld (arrival -> free ship flight, fixed dt,
// seeded RNG), captures a run of consecutive frames, and cross-correlates a
// sky strip frame-to-frame to recover the deck's measured dx per frame.
//
// Reports: the step histogram (how far the deck moved each frame, in whole
// screen px), the largest single-frame jump, the share of frames where the
// deck did not move at all while the camera did, and the expected smooth
// per-frame rate for comparison ((spd*par + windX*par) * dt * ZV).
//
// Usage: node test-harness/cloud-motion-probe.mjs [--frames 120]
// ─────────────────────────────────────────────────────────────────────────
import { chromium } from 'playwright';
import { createServer } from 'vite';
import { fileURLToPath } from 'url';
import { dirname, resolve } from 'path';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const W = 480,
  H = 320;
const FRAMES = (() => {
  const i = process.argv.indexOf('--frames');
  return i >= 0 ? +process.argv[i + 1] : 120;
})();

const PAGE = `<!doctype html><meta charset="utf-8"><canvas id="c"></canvas>
<script type="module">
import {
  createSurface, renderSurface, updateMorph, isArriving, flightDebug,
} from '/stargrim-source/src/space/surfaceWorld.js';
import { BIOME_VARIANTS } from '/stargrim-source/src/space/biomePalettes.js';
const mulberry32 = (a) => () => {
  a |= 0; a = (a + 0x6d2b79f5) | 0;
  let t = Math.imul(a ^ (a >>> 15), 1 | a);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
Math.random = mulberry32(777);
const c = document.getElementById('c');
c.width = ${W}; c.height = ${H};
const ctx = c.getContext('2d', { willReadFrequently: true });
const DT = 1 / 60;
window.__probe = (frames) => {
  createSurface('VERDANT', BIOME_VARIANTS.VERDANT[0], true); // arrival -> free flight
  let t = 0;
  const step = (joy) => {
    t += DT;
    updateMorph(DT, isArriving() ? { x: 0, y: 0 } : joy);
    renderSurface(ctx, ${W}, ${H}, { time: t * 1000 });
  };
  // ride the arrival out, then fly hard level (full forward) to climb toward the
  // deck and reach the speed cap so the run is constant-velocity
  for (let i = 0; i < 900 && isArriving(); i++) step({ x: 0, y: 0 });
  for (let i = 0; i < 600; i++) step({ x: 0, y: -1 });
  // capture: one sky strip per frame (rows above the horizon are sky + clouds
  // only, so the correlation cannot lock onto terrain or the ship)
  const y0 = 24, y1 = 132; // HORIZON = round(H*0.62) = 198; strip is well above it
  const rows = y1 - y0, w = ${W}, maxS = 10, PW = 40, PH = 28;
  // track ONE distinctive cloud patch frame-to-frame: pick the highest-variance
  // PWxPH window in frame a (cloud texture -- the sky gradient is flat within a
  // patch), then find its best integer (dx,dy) in frame b by SAD. Whole-strip
  // SAD mixes the static sky bands with the moving deck and reads a compromise;
  // a feature patch locks the deck itself.
  const pickPatch = (a) => {
    let bx = maxS, by = maxS, bestV = -1;
    for (let y = maxS; y + PH < rows - maxS; y += 6)
      for (let x = maxS; x + PW < w - maxS; x += 10) {
        let s1 = 0, s2 = 0, n = 0;
        for (let py = 0; py < PH; py += 3)
          for (let px = 0; px < PW; px += 3) {
            const v = a[((y + py) * w + x + px) * 4];
            s1 += v; s2 += v * v; n++;
          }
        const varc = s2 / n - (s1 / n) * (s1 / n);
        if (varc > bestV) { bestV = varc; bx = x; by = y; }
      }
    return [bx, by, bestV];
  };
  const bestShift = (a, b) => {
    const [px0, py0, v] = pickPatch(a);
    if (v < 4) return null; // no cloud texture in the strip this frame -- skip
    let bx = 0, by = 0, bestErr = Infinity;
    for (let sy = -maxS; sy <= maxS; sy++)
      for (let sx = -maxS; sx <= maxS; sx++) {
        let err = 0, n = 0;
        for (let y = 0; y < PH; y += 2)
          for (let x = 0; x < PW; x += 2) {
            const ia = ((py0 + y) * w + px0 + x) * 4,
              ib = ((py0 + y + sy) * w + px0 + x + sx) * 4;
            err += Math.abs(a[ia] - b[ib]) + Math.abs(a[ia + 1] - b[ib + 1]);
            n++;
          }
        err /= n;
        if (err < bestErr) { bestErr = err; bx = sx; by = sy; }
      }
    return [bx, by];
  };
  const steps = [];
  const dbg = [];
  let prev = null;
  for (let i = 0; i < frames; i++) {
    step({ x: 0, y: -1 });
    const cur = ctx.getImageData(0, y0, w, rows).data;
    if (prev) { const sh = bestShift(prev, cur); if (sh) steps.push(sh); }
    prev = cur;
    const d = flightDebug();
    dbg.push({ cx: d.cx, cy: d.cy, alt: d.alt, camAlt: d.cz - d.floor, spd: Math.hypot(d.vx, d.vy), morphS: d.morphS });
  }
  return { steps, dbg };
};
window.__ready = true;
</script>`;

const server = await createServer({ root, server: { port: 5219 }, logLevel: 'silent' });
await server.listen();
const browser = await chromium.launch();
const page = await browser.newPage();
page.on('pageerror', (e) => console.error('PAGE ERROR', e.message));
await page.route('**/__cloud.html', (r) =>
  r.fulfill({ status: 200, contentType: 'text/html', body: PAGE }),
);
await page.goto('http://localhost:5219/stargrim-source/__cloud.html', { waitUntil: 'networkidle' });
await page.waitForFunction(() => window.__ready === true, null, { timeout: 30000 });
const r = await page.evaluate((f) => window.__probe(f), FRAMES);
await browser.close();
await server.close();

const d0 = r.dbg[0],
  dN = r.dbg[r.dbg.length - 1];
const spd = r.dbg.reduce((s, d) => s + d.spd, 0) / r.dbg.length;
console.log(
  `flight: spd ${spd.toFixed(1)} u/s (morphS ${dN.morphS.toFixed(2)}), alt ${d0.alt.toFixed(0)} -> ${dN.alt.toFixed(0)}, cam dx/frame ${(((dN.cx - d0.cx) / (r.dbg.length - 1)) * 1).toFixed(2)} u`,
);

const steps = r.steps; // [dx, dy] per frame pair
const hist = {};
for (const [dx, dy] of steps) {
  const k = `${dx},${dy}`;
  hist[k] = (hist[k] || 0) + 1;
}
const camMoved = r.dbg.length - 1; // constant full-forward: the camera moves every frame
const zero = steps.filter(([dx, dy]) => dx === 0 && dy === 0).length;
const maxJump = Math.max(...steps.map(([dx, dy]) => Math.hypot(dx, dy)));
console.log('per-frame deck displacement histogram ((dx,dy) px -> frames):');
for (const k of Object.keys(hist).sort((a, b) => hist[b] - hist[a]))
  console.log(`  (${k}) px  ${'#'.repeat(hist[k])} ${hist[k]}`);
console.log(`largest single-frame jump: ${maxJump.toFixed(1)} px`);
console.log(
  `frames with ZERO deck motion while the camera moved: ${zero}/${camMoved} (${((100 * zero) / camMoved).toFixed(0)}%)`,
);
// are the deck's INPUTS smooth? cy drives the scroll, cz-floor drives the plane height
const dcy = [], dalt = [];
for (let i = 1; i < r.dbg.length; i++) {
  dcy.push(r.dbg[i].cy - r.dbg[i - 1].cy);
  dalt.push(r.dbg[i].camAlt - r.dbg[i - 1].camAlt);
}
const stats = (a) => {
  const mn = Math.min(...a), mx = Math.max(...a), mean = a.reduce((s, v) => s + v, 0) / a.length;
  return `mean ${mean.toFixed(3)} min ${mn.toFixed(3)} max ${mx.toFixed(3)}`;
};
console.log(`input smoothness  d(cam.y)/frame: ${stats(dcy)} u`);
console.log(`                  d(alt)/frame:   ${stats(dalt)} u`);
