// SILENT COLOUR REJECTION. Run: node test-harness/canvas-colour-guard.mjs
//
// Assigning an invalid string to fillStyle or strokeStyle is a NO-OP. The canvas does not
// throw, does not warn, and keeps whatever was set before -- so the draw happens, in the
// previous colour, and looks like a design decision. There is no way to notice from the
// outside except by staring at the pixels.
//
// The green cave-mouth marker shipped straight into this (2026-07-21). Its alpha was
// phased off `M.key`, a property a mouth does not have, so `M.key % 5` was NaN, the alpha
// was NaN, and `rgba(120,240,150,NaN)` was thrown away silently. The arc drew every frame
// in the terrain's own brown for four passes. `strokeStyle` read back as
// `rgba(28, 22, 16, 0.4)` -- the value from an unrelated earlier draw.
//
// src carries 148 computed colour expressions with a variable in them, across 13 modules,
// and no amount of reading tells you which can go NaN on some branch. So this does not
// read: it renders real frames with the setters wrapped, and fails on the first rejection
// with the offending string and a stack.
import { chromium } from 'playwright';
import { createServer } from 'vite';
import { fileURLToPath } from 'url';
import { dirname, resolve } from 'path';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const PORT = 5211;
const W = 480,
  H = 320;

// Every biome, plus the driven and combat states, plus a walk far enough to cross the
// zone/seam/mouth lattices -- the landmark colours are per-feature and only a camera that
// meets one exercises them.
const SCENARIOS = [
  { name: 'LUNAR', biome: 'LUNAR', time: 600 },
  { name: 'BARREN', biome: 'BARREN', time: 900 },
  { name: 'ICE', biome: 'ICE', time: 1200 },
  { name: 'SCORCHED', biome: 'SCORCHED', time: 1500 },
  { name: 'VERDANT', biome: 'VERDANT', time: 800 },
  { name: 'GAS', biome: 'GAS', time: 400 },
  { name: 'VERDANT arrival', biome: 'VERDANT', time: 800, arrival: true },
  { name: 'BARREN driven', biome: 'BARREN', time: 900, drive: 400, joy: { x: 0.4, y: -1 } },
  { name: 'SCORCHED driven', biome: 'SCORCHED', time: 1500, drive: 400, joy: { x: -0.5, y: -1 } },
  { name: 'VERDANT driven', biome: 'VERDANT', time: 800, drive: 600, joy: { x: 0.2, y: -1 } },
  { name: 'VERDANT combat', biome: 'VERDANT', time: 800, drive: 200, wave: true, joy: { x: 0, y: 0 } },
  // the landmark passes: each only runs when its feature is in reach
  { name: 'BARREN at a cave mouth', biome: 'BARREN', time: 900, atMouth: true },
  { name: 'VERDANT at a cave mouth', biome: 'VERDANT', time: 800, atMouth: true },
];

const PAGE = `<!doctype html><meta charset="utf-8"><canvas id="c"></canvas>
<script type="module">
// wrap the setters BEFORE the module graph loads, so nothing gets a clean context first
window.__badColours = [];
for (const prop of ['fillStyle', 'strokeStyle', 'shadowColor']) {
  const d = Object.getOwnPropertyDescriptor(CanvasRenderingContext2D.prototype, prop);
  Object.defineProperty(CanvasRenderingContext2D.prototype, prop, {
    configurable: true,
    get() { return d.get.call(this); },
    set(v) {
      if (typeof v === 'string' && /NaN|undefined|null/i.test(v)) {
        if (window.__badColours.length < 40)
          window.__badColours.push({ prop, value: v, stack: (new Error().stack || '').split('\\n').slice(2, 5).join(' | ') });
        return;   // swallow, exactly as the canvas would, so the frame still renders
      }
      d.set.call(this, v);
    },
  });
}
</script>
<script type="module">
import { createSurface, renderSurface, updateMorph, resetMorphState, placeAtMouth } from '/stargrim-source/src/space/surfaceWorld.js';
import { mouthsNear, MOUTH_CELL } from '/stargrim-source/src/space/caveMouths.js';
import { BIOME_VARIANTS } from '/stargrim-source/src/space/biomePalettes.js';
const c = document.getElementById('c'); c.width=${W}; c.height=${H};
const ctx = c.getContext('2d', { willReadFrequently: true });
window.__run = (s) => {
  const vs = BIOME_VARIANTS[s.biome] || [];
  createSurface(s.biome, vs[0] ?? null, !!s.arrival);
  renderSurface(ctx, ${W}, ${H}, { time: s.time });
  if (s.atMouth) {
    // the mouth marker only draws when a mouth is in reach, and no realistic drive finds
    // one: they sit on a 900u lattice at 3.5% a cell. Hunt the real lattice and stand there.
    let m = null;
    for (let r = 0; r <= 9000 && !m; r += 300)
      for (let a = 0; a < 6.28; a += 0.35) {
        const got = mouthsNear(Math.cos(a) * r, Math.sin(a) * r, MOUTH_CELL, 1, null, 1);
        if (got.length) { m = got[0]; break; }
      }
    if (!m) return 'NO MOUTH FOUND — this scenario is vacuous';
    placeAtMouth(m.x, m.y, 210);
    for (let i = 0; i < 240; i++) {
      updateMorph(1/60, { x: 0, y: 0 });
      if (i % 20 === 0) renderSurface(ctx, ${W}, ${H}, { time: s.time + i });
    }
  }
  if (s.drive) {
    resetMorphState();
    if (s.wave && window.__forceWave) window.__forceWave();
    const joy = s.joy || { x: 0, y: 0 };
    // render every 20 ticks so landmark passes actually run mid-drive, not only at the end
    for (let i = 0; i < s.drive; i++) {
      updateMorph(1/60, joy);
      if (i % 20 === 0) renderSurface(ctx, ${W}, ${H}, { time: s.time + i });
    }
  }
  renderSurface(ctx, ${W}, ${H}, { time: s.time });
  return true;
};
window.__ready = true;
</script>`;

const server = await createServer({ root, server: { port: PORT, watch: null }, logLevel: 'silent' });
await server.listen();
const browser = await chromium.launch();
let fail = 0;
try {
  for (const s of SCENARIOS) {
    const page = await browser.newPage({ viewport: { width: W + 40, height: H + 40 } });
    const errs = [];
    page.on('pageerror', (e) => errs.push(e.message));
    await page.route('**/__cg.html', (r) =>
      r.fulfill({ status: 200, contentType: 'text/html', body: PAGE }),
    );
    await page.goto(`http://localhost:${PORT}/stargrim-source/__cg.html`, { waitUntil: 'networkidle' });
    await page.waitForFunction(() => window.__ready === true, { timeout: 30000 });
    const ran = await page.evaluate((sc) => window.__run(sc), s);
    if (ran !== true) {
      console.log(`  FAIL ${s.name} — ${ran}`);
      fail++;
      await page.close();
      continue;
    }
    const bad = await page.evaluate(() => window.__badColours);
    await page.close();
    if (errs.length) {
      console.log(`  FAIL ${s.name} — page error: ${errs[0]}`);
      fail++;
      continue;
    }
    if (bad.length) {
      fail++;
      console.log(`  FAIL ${s.name} — ${bad.length} colour(s) the canvas would drop:`);
      const seen = new Set();
      for (const b of bad) {
        const k = b.value + b.stack;
        if (seen.has(k)) continue;
        seen.add(k);
        console.log(`        ${b.prop} = ${b.value}`);
        console.log(`        ${b.stack}`);
      }
    } else console.log(`  ok   ${s.name}`);
  }
} finally {
  await browser.close();
  await server.close();
}
console.log(fail ? `canvas-colour-guard: ${fail} scenario(s) failed` : 'canvas-colour-guard: clean');
process.exit(fail ? 1 : 0);
