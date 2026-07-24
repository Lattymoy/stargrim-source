// Morph world-resolution PROOF (dev eye, not in test:fast, nothing wired).
//
// The question ([[Resolution Coherence Arc]], REVERTED never-completed): does the
// morph read as pixel art when its pixels are the SAME SIZE as the world's?
//
// Three panels, one scenario, one seed:
//   A  TODAY        surfaceResolution 'native' (RS 1) -- the shipping default.
//   B  RS 2 AS-IS   surfaceResolution 'classic'. The terrain buffer drops to 1/2
//                   and upscales; the morph still rasterises at full res on top.
//                   This is the MISMATCH the arc measured.
//   C  ONE GRID     the whole composite rendered at half size and nearest-upscaled
//                   ONCE. Terrain and morph rasterise into the same buffer, so a
//                   sprite pixel IS a world pixel by construction. The fix the arc
//                   named but never built, simulated with ZERO source changes.
//
// C's framing is NOT identical to A/B -- a smaller buffer shows a different extent.
// That is a property of the simulation, not of the proposed change. Judge PIXEL
// SIZE here, not composition.
//
// HARNESS LAWS INHERITED FROM surface-parity.mjs, both learned the hard way there:
//   * PRIME A FRAME BEFORE TICKING -- the real loop renders then updates, so the
//     sim reads render-space state. Ticking a never-rendered world puts it in a
//     state the game never has.
//   * A FRESH PAGE PER PANEL -- createSurface() + resetMorphState() do NOT fully
//     reset the sim (tracks, dust, sparks, drops and the arena survive), so a
//     second capture in the same page inherits the first's residue.
//
// Run: node test-harness/capture/morph-world-res-capture.mjs
import { chromium } from 'playwright';
import { createServer } from 'vite';
import { fileURLToPath } from 'url';
import { dirname, resolve } from 'path';
import { mkdirSync, writeFileSync } from 'fs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const OUT = `${root}/public/visual-changes/morph-world-res`;
const W = 480;
const H = 320;
const TICKS = 150;
const SEED = 4242;

const PAGE = `<!doctype html><meta charset="utf-8"><canvas id="c"></canvas>
<script type="module">
import {
  createSurface, renderSurface, updateMorph, resetMorphState, cavernAtlasStatus,
} from '/stargrim-source/src/space/surfaceWorld.js';
import { extractorAtlasStatus } from '/stargrim-source/src/space/extractorRig.js';
import { BIOME_VARIANTS } from '/stargrim-source/src/space/biomePalettes.js';
import { setGraphicsSettings } from '/stargrim-source/src/game/graphicsSettings.js';

const mulberry32 = (a) => () => {
  a |= 0; a = (a + 0x6d2b79f5) | 0;
  let t = Math.imul(a ^ (a >>> 15), 1 | a);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

const c = document.getElementById('c');

// One panel per page load. w/h are the RENDER size; the caller upscales if it wants.
// up > 1 renders at w x h and then nearest-upscales the WHOLE composite onto the
// presented canvas -- the panel-C treatment. MEASURE THE PRESENTED FRAME, never the
// pre-upscale buffer: at 1/N every sprite pixel is trivially 1px wide and the ruler
// reads a false red. The first cut of this instrument did exactly that.
window.__panel = async (preset, w, h, ticks, seed, up = 1) => {
  c.width = w; c.height = h;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  Math.random = mulberry32(seed);
  setGraphicsSettings({ surfaceResolution: preset});
  createSurface('VERDANT', BIOME_VARIANTS.VERDANT[0], false);
  const t0 = performance.now();
  while (!(cavernAtlasStatus() && extractorAtlasStatus()) && performance.now() - t0 < 4000)
    await new Promise((r) => setTimeout(r, 25));
  // PRIME, then reset, then tick -- the parity harness's law.
  renderSurface(ctx, w, h, { time: 800 });
  resetMorphState();
  for (let i = 0; i < ticks; i++) updateMorph(1 / 60, { x: 0.6, y: 0.25 });
  renderSurface(ctx, w, h, { time: 800 });
  if (up > 1) {
    const src = document.createElement('canvas');
    src.width = w; src.height = h;
    src.getContext('2d').drawImage(c, 0, 0);
    c.width = w * up; c.height = h * up;
    const pc = c.getContext('2d', { willReadFrequently: true });
    pc.imageSmoothingEnabled = false;
    pc.drawImage(src, 0, 0, w * up, h * up);
  }
  return c.toDataURL('image/png');
};

// ── THE RULER ──────────────────────────────────────────────────────────────
// Run-lengths of identical colour. A world on a strict N-pixel grid yields runs
// that are multiples of N; a 1px run is detail finer than the grid. Measured on
// the MACHINE REGION, located by the morph post-pass's own silhouette inks
// (DK/LINE/HL in rover.js) rather than by a typed screen position -- the machine
// moves with the sim and a hardcoded box would silently measure grass.
const INKS = { DK: [18, 19, 30], LINE: [38, 40, 52], HL: [232, 234, 230] };
function machineBox(d, w, h, pad, grid) {
  let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9, n = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 4;
    for (const k in INKS) {
      const c = INKS[k];
      if (d[i] === c[0] && d[i + 1] === c[1] && d[i + 2] === c[2]) {
        n++;
        if (x < x0) x0 = x; if (x > x1) x1 = x;
        if (y < y0) y0 = y; if (y > y1) y1 = y;
        break;
      }
    }
  }
  if (!n) return null;
  // THE BOX MUST SIT ON THE LATTICE. A measurement window whose edges fall
  // mid-block CLIPS runs to arbitrary lengths and the ruler then reports odd
  // runs it created itself -- measured: 61 phantom odd runs on a frame that has
  // none. Snap outward to a multiple of the grid so every clipped run is still a
  // whole block.
  const sn0 = (v) => Math.max(0, Math.floor((v - pad) / grid) * grid);
  const sn1 = (v, lim) => Math.min(lim, Math.ceil((v + pad) / grid) * grid);
  return { n, x0: sn0(x0), y0: sn0(y0), x1: sn1(x1, w), y1: sn1(y1, h) };
}
function runLengths(d, w, box, grid) {
  let one = 0, odd = 0, total = 0;
  for (let y = box.y0; y < box.y1; y++) {
    let run = 1;
    for (let x = box.x0 + 1; x < box.x1; x++) {
      const a = (y * w + x) * 4, b = (y * w + x - 1) * 4;
      if (d[a] === d[b] && d[a + 1] === d[b + 1] && d[a + 2] === d[b + 2]) run++;
      else { if (run === 1) one++; if (run % grid) odd++; total++; run = 1; }
    }
    if (run === 1) one++; if (run % grid) odd++; total++;
  }
  return { one, odd, total };
}
window.__measure = (w, h, pad, grid) => {
  const ctx = c.getContext('2d', { willReadFrequently: true });
  const d = ctx.getImageData(0, 0, w, h).data;
  const box = machineBox(d, w, h, pad, grid || 1);
  // THE MACHINE MUST BE IN FRAME. A probe that measures grass passes forever;
  // the first cut of this capture did exactly that and looked fine.
  if (!box) return { err: 'NO MACHINE IN FRAME' };
  // The machine's CENTRE as a fraction of the frame. RS must change RESOLUTION, not
  // FRAMING -- so the same world feature has to land at the same fraction at every
  // RS. This is the measurement that caught S1a: 0.463 at RS 1 against 0.308 at
  // RS 2, while every structural gate stayed green, because a wrongly-SCALED world
  // is still perfectly on-grid and a golden hash says a frame moved, never that it
  // moved wrongly.
  let sx = 0, sy = 0, n = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 4;
    for (const k in INKS) {
      const c = INKS[k];
      if (d[i] === c[0] && d[i + 1] === c[1] && d[i + 2] === c[2]) { sx += x; sy += y; n++; break; }
    }
  }
  return {
    ink: box.n, box, grid: grid || 1,
    cx: n ? sx / n / w : 0, cy: n ? sy / n / h : 0,
    runs: runLengths(d, w, box, grid || 1),
  };
};
window.__ready = 1;
</script>`;

const server = await createServer({ root, server: { port: 5623, watch: null }, logLevel: 'silent' });
await server.listen();
const b = await chromium.launch();

const RS_OF = { native: 1, classic: 2, performance: 3, low: 4 };
async function panel(preset, w, h, up = 1) {
  const grid = (RS_OF[preset] || 1) * up;
  const p = await b.newPage({ viewport: { width: w + 40, height: h + 40 } });
  const errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  await p.route('**/__mwr.html', (r) =>
    r.fulfill({ status: 200, contentType: 'text/html', body: PAGE }),
  );
  await p.goto('http://localhost:5623/stargrim-source/__mwr.html', { waitUntil: 'networkidle' });
  await p.waitForFunction(() => window.__ready === 1, { timeout: 30000 });
  const url = await p.evaluate(
    ([pr, ww, hh, tk, sd, u]) => window.__panel(pr, ww, hh, tk, sd, u),
    [preset, w, h, TICKS, SEED, up],
  );
  const m = await p.evaluate(
    ([ww, hh, g]) => window.__measure(ww, hh, 6, g),
    [w * up, h * up, grid],
  );
  if (errs.length) console.log('PAGE ERRORS', preset, errs.slice(0, 2).join(' | '));
  await p.close();
  return { png: Buffer.from(url.split(',')[1], 'base64'), m };
}

mkdirSync(OUT, { recursive: true });
const rows = [];
for (const [key, label, preset, w, h, up] of [
  ['A', 'A  today (native RS1)', 'native', W, H, 1],
  ['B', 'B  classic RS2 as-is', 'classic', W, H, 1],
  ['C', 'C  one grid (presented)', 'native', W / 2, H / 2, 2],
]) {
  const { png, m } = await panel(preset, w, h, up);
  writeFileSync(`${OUT}/${key}.png`, png);
  rows.push([label, m]);
}

await b.close();
await server.close();

let bad = 0;
console.log('');
console.log('panel                          grid   ink px   1px runs   odd runs / total   centre (x,y)');
for (const [label, m] of rows) {
  if (m.err) { console.log(`${label.padEnd(30)} ${m.err}`); bad++; continue; }
  console.log(
    `${label.padEnd(30)} ${String(m.grid).padStart(4)}   ${String(m.ink).padStart(6)}   ` +
      `${String(m.runs.one).padStart(8)}   ${String(m.runs.odd).padStart(8)} / ${String(m.runs.total).padEnd(6)}` +
      `  (${m.cx.toFixed(3)}, ${m.cy.toFixed(3)})`,
  );
}
console.log('');
console.log('LAW 1: a world-anchored sprite on an N-pixel grid has ZERO odd-length runs.');
// LAW 2 compares the two REAL panels (A native, B classic). Panel C is the S0
// SIMULATION and is deliberately excluded: it renders the whole scene into a
// half-size frame without dividing the sprite scales, so its framing differs BY
// CONSTRUCTION -- that caveat is in the arc doc and is why C is not a control.
const mNative = rows[0][1], mClassic = rows[1][1];
const dx = Math.abs(mNative.cx - mClassic.cx), dy = Math.abs(mNative.cy - mClassic.cy);
const TOL = 0.01; // one world pixel at RS 2 on a 320px frame is ~0.006
const framed = dx <= TOL && dy <= TOL;
console.log(
  `LAW 2: RS changes RESOLUTION, not FRAMING -- native vs classic centre drift ` +
    `(${dx.toFixed(4)}, ${dy.toFixed(4)}) vs tolerance ${TOL}: ${framed ? 'HELD' : 'BROKEN'}`,
);
if (!framed) bad++;
console.log('panels written to', OUT);
if (bad) process.exitCode = 1;
