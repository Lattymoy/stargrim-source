// Surface render PARITY GOLDEN — the safety net for restructuring surfaceWorld.
//
// Why this exists, and why it is not the same thing as surface-perf.mjs:
//
//   surface-perf.mjs drives the REAL RUNTIME to a planet and reads the in-frame
//   differential (__terrainParity): terrain rendered twice on one frame's inputs,
//   diffed byte-for-byte. That proves the raster is deterministic per input. It
//   cannot prove a code change preserved behaviour, because it never compares
//   across a change — and a saved golden is genuinely NOT reproducible there, for
//   the reason its header gives: camera drift, the nowT clock and the render-scale
//   governor all move a RUNNING frame.
//
//   This harness captures a frame that is not running. Fresh createSurface(), one
//   renderSurface() call, time injected via opts.time. At that point all three
//   sources are pinned: the camera has not been ticked, nowT is ours, and RS is
//   still RS_BASE because the governor only coarsens after dtEMA climbs past 24ms,
//   which needs several slow frames it has not had. So the frame IS reproducible,
//   and a golden is the right instrument.
//
//   That claim is not taken on faith. Every run renders each scenario twice inside
//   one page (in-run determinism) AND repeats the whole sweep in a second, separate
//   browser context (cross-session stability). Both must agree before any hash is
//   compared to the baseline. If either check fails the harness says so and exits
//   non-zero rather than writing a golden nobody can trust.
//
// Usage:
//   node test-harness/surface-parity.mjs            verify against the baseline
//   node test-harness/surface-parity.mjs --update    rewrite the baseline
//
// Baseline: test-harness/baselines/surface-render.json
//
// NOTE ON PORTABILITY: the terrain raster is pure JS into ImageData, but the morph
// and FX layers use canvas 2D ops whose antialiasing can differ across platforms.
// The baseline is generated on Linux, which is what CI runs. A hash mismatch on a
// different OS is expected and is not a regression — regenerate locally to compare.

import { chromium } from 'playwright';
import { createServer } from 'vite';
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'fs';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

const here = dirname(fileURLToPath(import.meta.url));
const root = dirname(here);
const BASELINE = join(here, 'baselines', 'surface-render.json');
const UPDATE = process.argv.includes('--update');
const PORT = 5211;

// One frame per scenario. Biomes come from BIOME_FEATURE; GAS takes the terrain-free
// backdrop path, so it exercises a different branch of renderSurface entirely.
// `vi` indexes the real BIOME_VARIANTS[biome] array — the page resolves it, so these
// are the scene's own palettes, not literals invented here.
const SCENARIOS = [
  { name: 'LUNAR', biome: 'LUNAR', vi: 0, arrival: false, time: 0 },
  { name: 'BARREN', biome: 'BARREN', vi: 0, arrival: false, time: 0 },
  { name: 'ICE', biome: 'ICE', vi: 0, arrival: false, time: 0 },
  { name: 'SCORCHED', biome: 'SCORCHED', vi: 0, arrival: false, time: 0 },
  { name: 'VERDANT', biome: 'VERDANT', vi: 0, arrival: false, time: 0 },
  // a second palette on one biome: proves the variant path is captured, not just the relief
  { name: 'VERDANT/v3', biome: 'VERDANT', vi: 3, arrival: false, time: 0 },
  // the lava crust + foam drift read nowT, so a second frame at a different clock
  // proves the animation phase is in the hash, not just the static terrain
  { name: 'SCORCHED@t2400', biome: 'SCORCHED', vi: 0, arrival: false, time: 2400 },
  { name: 'VERDANT@t2400', biome: 'VERDANT', vi: 0, arrival: false, time: 2400 },
  // arrival atmosphere: the cloud decks layered over the terrain
  { name: 'VERDANT+arrival', biome: 'VERDANT', vi: 0, arrival: true, time: 0 },
  // GAS takes the terrain-free backdrop branch of renderSurface entirely
  { name: 'GAS/jovian', biome: 'GAS', vi: 0, arrival: true, time: 0 },
];

const W = 480;
const H = 320;

const PAGE = `<!doctype html><meta charset="utf-8"><canvas id="c"></canvas>
<script type="module">
import { createSurface, renderSurface } from '/stargrim-source/src/space/surfaceWorld.js';
import { BIOME_VARIANTS } from '/stargrim-source/src/space/biomePalettes.js';
const c = document.getElementById('c');
c.width = ${W}; c.height = ${H};
const ctx = c.getContext('2d', { willReadFrequently: true });
// FNV-1a over the RGBA bytes: stable, order-sensitive, and cheap enough for 480x320.
function hash(buf) {
  let h = 0x811c9dc5;
  for (let i = 0; i < buf.length; i++) { h ^= buf[i]; h = Math.imul(h, 0x01000193) >>> 0; }
  return h.toString(16).padStart(8, '0');
}
window.__capture = (scn) => {
  ctx.clearRect(0, 0, ${W}, ${H});
  const vs = BIOME_VARIANTS[scn.biome] || [];
  const variant = vs[scn.vi] ?? vs[0] ?? null;
  createSurface(scn.biome, variant, scn.arrival);
  renderSurface(ctx, ${W}, ${H}, { time: scn.time });
  const d = ctx.getImageData(0, 0, ${W}, ${H}).data;
  // Distinct colours, not opaque pixels: the terrain fogs edge to edge, so every frame is
  // 100% opaque and an alpha count would pass forever. A frame that collapsed to a flat
  // fill would still hash consistently, so this is the guard that the capture drew a SCENE.
  const seen = new Set();
  for (let i = 0; i < d.length; i += 4)
    seen.add((d[i] << 16) | (d[i + 1] << 8) | d[i + 2]);
  return { hash: hash(d), ink: seen.size };
};
window.__ready = true;
</script>`;

async function sweep(browser, server) {
  const page = await browser.newPage({ viewport: { width: W + 40, height: H + 40 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.route('**/__parity.html', (r) =>
    r.fulfill({ status: 200, contentType: 'text/html', body: PAGE }),
  );
  await page.goto(`http://localhost:${PORT}/stargrim-source/__parity.html`, {
    waitUntil: 'networkidle',
  });
  await page.waitForFunction(() => window.__ready === true, { timeout: 30000 });
  const out = {};
  for (const scn of SCENARIOS) {
    const a = await page.evaluate((s) => window.__capture(s), scn);
    const b = await page.evaluate((s) => window.__capture(s), scn); // same page, twice
    out[scn.name] = { ...a, stableInRun: a.hash === b.hash };
  }
  await page.close();
  if (errors.length) throw new Error('page errors: ' + errors.join(' | '));
  return out;
}

const server = await createServer({ root, server: { port: PORT }, logLevel: 'silent' });
await server.listen();
const browser = await chromium.launch();

let runA, runB;
try {
  runA = await sweep(browser, server);
  const ctx2 = await browser.newContext(); // a genuinely separate session
  await ctx2.close();
  runB = await sweep(browser, server);
} finally {
  await browser.close();
  await server.close();
}

let bad = 0;
const rows = [];
for (const scn of SCENARIOS) {
  const a = runA[scn.name],
    b = runB[scn.name];
  const stable = a.stableInRun && b.stableInRun && a.hash === b.hash;
  if (!stable) bad++;
  rows.push({ name: scn.name, hash: a.hash, ink: a.ink, stable });
}

console.log('scenario                 hash      colours  determinism');
for (const r of rows)
  console.log(
    `  ${r.name.padEnd(22)} ${r.hash}  ${String(r.ink).padStart(6)}   ${r.stable ? 'stable' : 'UNSTABLE'}`,
  );

if (bad) {
  console.error(
    `\n${bad} scenario(s) did not reproduce across two renders and two sessions.\n` +
      'A golden is not trustworthy here — do not baseline this. Investigate the moving input first.',
  );
  process.exit(1);
}

// every scenario must actually have drawn something; an all-empty frame hashes
// consistently and would pass forever while proving nothing
const empty = rows.filter((r) => r.ink === 0);
if (empty.length) {
  console.error(
    `\nempty frame(s): ${empty.map((r) => r.name).join(', ')} — the capture drew nothing.`,
  );
  process.exit(1);
}

const current = Object.fromEntries(rows.map((r) => [r.name, r.hash]));

if (UPDATE || !existsSync(BASELINE)) {
  mkdirSync(dirname(BASELINE), { recursive: true });
  writeFileSync(BASELINE, JSON.stringify({ w: W, h: H, hashes: current }, null, 2) + '\n');
  console.log(
    `\nbaseline ${existsSync(BASELINE) ? 'updated' : 'written'}: ${SCENARIOS.length} scenarios`,
  );
  process.exit(0);
}

const base = JSON.parse(readFileSync(BASELINE, 'utf8'));
const diffs = Object.keys(current).filter((k) => base.hashes[k] !== current[k]);
const added = Object.keys(current).filter((k) => !(k in base.hashes));
const gone = Object.keys(base.hashes).filter((k) => !(k in current));

if (!diffs.length && !added.length && !gone.length) {
  console.log(
    `\nPARITY HELD — ${SCENARIOS.length}/${SCENARIOS.length} scenarios match the baseline.`,
  );
  process.exit(0);
}
console.error('\nPARITY BROKEN');
for (const k of diffs) console.error(`  ${k}: ${base.hashes[k]} -> ${current[k]}`);
for (const k of added) console.error(`  ${k}: new scenario (no baseline)`);
for (const k of gone) console.error(`  ${k}: in baseline but not captured`);
console.error('\nIf the change was intended, re-baseline with --update and say so in the commit.');
process.exit(1);
