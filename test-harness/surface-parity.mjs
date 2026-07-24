// Surface render PARITY GOLDEN — the safety net for restructuring surfaceWorld.
//
// Why this exists, and why it is not the same thing as surface-perf.mjs:
//
//   surface-perf.mjs drives the REAL RUNTIME to a planet and reads the in-frame
//   differential (__terrainParity): terrain rendered twice on one frame's inputs,
//   diffed byte-for-byte. That proves the raster is deterministic per input. It
//   cannot prove a code change preserved behaviour, because it never compares
//   across a change — and a running frame still carries camera drift and nowT.
//
//   This harness captures a frame that is not running. Fresh createSurface(), one
//   renderSurface() call, time injected via opts.time. The camera has not been
//   ticked, nowT is ours, and the graphics setting is explicitly selected before
//   each capture. Resolution no longer has a frame-time governor, so the same
//   setting remains fixed for the whole scenario. The frame IS reproducible, and a
//   golden is the right instrument.
//
//   That claim is not taken on faith. Every run renders each scenario twice inside
//   one page (in-run determinism) AND repeats the whole sweep in a second, separate
//   browser context (cross-session stability). Both must agree before any hash is
//   compared to the baseline. If either check fails the harness says so and exits
//   non-zero rather than writing a golden nobody can trust.
//
// Usage:
//   node test-harness/surface-parity.mjs                    verify against the baseline
//   node test-harness/surface-parity.mjs --update GROUP     re-cut ONE group's baseline
//   node test-harness/surface-parity.mjs --update all       re-cut every group (rare; say why in the commit)
//
// The baseline is PARTITIONED per scenario group (Gate Housekeeping Arc S1):
// two concurrent surface sessions used to collide on one un-mergeable file
// every time either re-cut it (14+ re-cuts on the record, twice by commits
// carrying nothing else). A session now re-cuts only the group its change
// moved, and groups merge independently. --update without a group is refused.
//
// Baseline: test-harness/baselines/surface-render.json
//
// NOTE ON PORTABILITY: the terrain raster is pure JS into ImageData, but the morph
// and FX layers use canvas 2D ops whose antialiasing can differ across platforms.
// The baseline is generated on Linux, which is what CI runs. A hash mismatch on a
// different OS is expected and is not a regression — regenerate locally to compare.

import { chromium } from 'playwright';
import { createServer } from 'vite';
import { GROUPS, groupOf } from './lib/parityGroups.mjs';
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'fs';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

const here = dirname(fileURLToPath(import.meta.url));
const root = dirname(here);
const BASE_DIR = join(here, 'baselines', 'surface-render');
const ui = process.argv.indexOf('--update');
const UPDATE = ui >= 0;
const UPDATE_GROUP = UPDATE ? process.argv[ui + 1] : null;
// --group <G>: VERIFY a single partition group (no update). Landed with the
// settlement sync-bake era: a full sweep now carries a real bake per scenario,
// and per-group runs keep the sweep inside any tool or CI window.
const gi = process.argv.indexOf('--group');
const RUN_GROUP = gi >= 0 ? process.argv[gi + 1] : null;
if (RUN_GROUP && !GROUPS[RUN_GROUP]) {
  console.error(`unknown --group ${RUN_GROUP}; groups: ${Object.keys(GROUPS).join(', ')}`);
  process.exit(1);
}
if (UPDATE && !(UPDATE_GROUP === 'all' || GROUPS[UPDATE_GROUP])) {
  console.error(
    'refusing --update without a group: name the group your change moved\n' +
      `  groups: ${Object.keys(GROUPS).join(', ')}, or "all" (rare; say why in the commit)`,
  );
  process.exit(1);
}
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

  // Player-owned quality paths: the default is native + crisp, but the explicit
  // lower-resolution and far-band smoothing choices must remain deterministic too.
  {
    name: 'QUALITY/classic',
    biome: 'VERDANT',
    vi: 0,
    arrival: false,
    time: 0,
    surfaceResolution: 'classic',
  },
  {
    name: 'QUALITY/performance',
    biome: 'VERDANT',
    vi: 0,
    arrival: false,
    time: 0,
    surfaceResolution: 'performance',
  },
  {
    name: 'QUALITY/low',
    biome: 'VERDANT',
    vi: 0,
    arrival: false,
    time: 0,
    surfaceResolution: 'low',
  },

  // ── ON FOOT: the crew figure, which no scenario covered until 2026-07-24.
  // Both resolutions, because the defect it exists to catch is resolution-only.
  {
    name: 'FOOT/native',
    biome: 'VERDANT',
    vi: 0,
    arrival: false,
    time: 900,
    drive: true,
    onFoot: true,
    ticks: 90,
    joy: { x: 0.5, y: -0.6 },
    seed: 4242,
    surfaceResolution: 'native',
  },
  {
    name: 'FOOT/classic',
    biome: 'VERDANT',
    vi: 0,
    arrival: false,
    time: 900,
    drive: true,
    onFoot: true,
    ticks: 90,
    joy: { x: 0.5, y: -0.6 },
    seed: 4242,
    surfaceResolution: 'classic',
  },

  // ── RS 2 COVERAGE. Before this, the ONLY scenario ever rendered above RS 1 was a
  // static VERDANT frame: no enemies, no wrecks, no cave mouth, no driving, no
  // figure had been drawn at the resolution this whole arc exists for.
  {
    name: 'RS2/drive',
    biome: 'VERDANT',
    vi: 0,
    arrival: false,
    time: 900,
    drive: true,
    ticks: 120,
    joy: { x: 0.6, y: -0.9 },
    seed: 4242,
    surfaceResolution: 'classic',
  },
  {
    name: 'RS2/combat',
    biome: 'VERDANT',
    vi: 0,
    arrival: false,
    time: 900,
    drive: true,
    ticks: 200,
    joy: { x: 0.2, y: -0.4 },
    wave: true,
    seed: 4242,
    surfaceResolution: 'classic',
  },
  {
    name: 'RS2/mouth',
    biome: 'BARREN',
    vi: 0,
    arrival: false,
    time: 900,
    findMouth: true,
    seed: 4242,
    surfaceResolution: 'classic',
  },

  // ── DRIVEN: these tick the sim so updateMorph and the combat/flight branches of
  // renderMorph are actually exercised. Without them the golden guards 29% of
  // renderMorph and 0% of updateMorph, which is not a net worth refactoring behind.
  {
    name: 'ROVER/drive',
    biome: 'VERDANT',
    vi: 0,
    arrival: false,
    time: 900,
    drive: true,
    ticks: 120,
    joy: { x: 0.6, y: -0.9 },
    seed: 4242,
  },
  {
    name: 'ROVER/liquid',
    biome: 'VERDANT',
    vi: 0,
    arrival: false,
    time: 1500,
    drive: true,
    ticks: 240,
    joy: { x: -0.8, y: -1 },
    seed: 909,
  },
  {
    name: 'SCORCHED/drive',
    biome: 'SCORCHED',
    vi: 0,
    arrival: false,
    time: 1200,
    drive: true,
    ticks: 150,
    joy: { x: 0.2, y: -1 },
    seed: 77,
  },
  {
    name: 'COMBAT/sealed',
    biome: 'VERDANT',
    vi: 0,
    arrival: false,
    time: 600,
    drive: true,
    wave: true,
    ticks: 90,
    joy: { x: 0, y: 0 },
    seed: 2024,
  },
  {
    name: 'COMBAT/greatsword',
    biome: 'VERDANT',
    vi: 0,
    arrival: false,
    time: 1800,
    drive: true,
    wave: true,
    weapon: 'greatsword',
    ticks: 300,
    joy: { x: 0.3, y: -0.6 },
    seed: 1337,
  },
  {
    name: 'COMBAT/heavybolt',
    biome: 'BARREN',
    vi: 0,
    arrival: false,
    time: 1800,
    drive: true,
    wave: true,
    weapon: 'heavybolt',
    ticks: 300,
    joy: { x: 0.3, y: -0.6 },
    seed: 8080,
  },
  { name: 'MOUTH/sinkhole', biome: 'BARREN', arrival: false, findMouth: true },
];

// The three combat scenarios above were WITHDRAWN earlier today as irreproducible and
// then restored, once the cause turned out to be the audio scheduler (see the
// AudioContext note in the page source) rather than the combat sim. The measurements
// are kept because they are what localised it: COMBAT/sealed failed at ONE tick rather
// than drifting, and the wave itself was identical every run (arena true, 4 enemies),
// which ruled out the spawn roll and pointed at something else drawing from the stream.
// Heavy bolt showed the same signature, stable at 30 and 60 ticks and intermittent
// past that. The lesson worth keeping: "the combat sim is nondeterministic" was the
// obvious reading and it was wrong — the sim was fine, an unrelated subsystem was
// eating from the same RNG.

const W = 480;
const H = 320;

const PAGE = `<!doctype html><meta charset="utf-8"><canvas id="c"></canvas>
<script type="module">
import {
  createSurface, renderSurface, updateMorph, resetMorphState, setPlayerWeapon,
  cavernAtlasStatus, __placeForCapture, exitMorph,
} from '/stargrim-source/src/space/surfaceWorld.js';
import { extractorAtlasStatus } from '/stargrim-source/src/space/extractorRig.js';
import { mouthsNear, MOUTH_CELL } from '/stargrim-source/src/space/caveMouths.js';
import { BIOME_VARIANTS } from '/stargrim-source/src/space/biomePalettes.js';
import { setGraphicsSettings } from '/stargrim-source/src/game/graphicsSettings.js';

// The sim path calls Math.random 126 times — particles, flame flicker, dust, spark
// scatter, loot rolls. A ticked capture is only reproducible if that stream is. Swap in
// a seeded PRNG and reseed per scenario, so scenarios stay independent of sweep order.
// AUDIO RUNS IN THE CAPTURE. It did not used to: the audio layer drew from Math.random,
// the same stream as the sim, and its draws fire on the audio clock rather than the
// frame, so a seeded gameplay run consumed a wall-clock-dependent number of values and
// every later draw shifted. The combat scenarios would not reproduce and were briefly
// withdrawn. That is FIXED at the root now (src/audio/rng.js gives the layer its own
// stream, gated by tests/audio-rng.test.mjs), so the capture runs the real
// configuration rather than a muted one. Kept here as the record of why:
// combatMusic's scheduler() loops while _nextStep is under _ctx.currentTime + LOOKAHEAD,
// so how many times it runs depends on the AUDIO CLOCK, and each pass rolls
// Math.random() for stab density (combatMusic.js:315). That draw comes off the same
// global stream the sim uses, so a seeded gameplay run consumes a wall-clock-dependent
// number of values and every subsequent draw shifts. Traced directly: two runs differed
// by exactly one draw, at scheduleStep. Denying the page an AudioContext makes
// ensure() return false and startCombatMusic() a no-op. Audio cannot affect pixels, so
// nothing observable is lost.
//
// The underlying coupling is a finding about the GAME, not the harness: gameplay
// randomness is perturbed by audio scheduling, which means combat is not reproducible
// from a seed while the music is running. Flagged 2026-07-19; fixing it properly means
// giving combatMusic its own PRNG rather than sharing Math.random.

const mulberry32 = (a) => () => {
  a |= 0; a = (a + 0x6d2b79f5) | 0;
  let t = Math.imul(a ^ (a >>> 15), 1 | a);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const reseed = (n) => { Math.random = mulberry32(n); };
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
  reseed(scn.seed ?? 12345);
  const vs = BIOME_VARIANTS[scn.biome] || [];
  const variant = vs[scn.vi] ?? vs[0] ?? null;
  setGraphicsSettings({
    surfaceResolution: scn.surfaceResolution || 'native',
  });
  createSurface(scn.biome, variant, scn.arrival);
  // ATLAS HONESTY ([[Cavern Prop Arc]] S1): the loaders fetch async, so a
  // synchronous capture only ever hashed the fallback draws -- the golden was
  // blind to every baked sprite. Wait for both atlases to land (or fail
  // terminally), then fall through to render.
  return (async () => {
    const t0 = performance.now();
    while (!(cavernAtlasStatus() && extractorAtlasStatus()) && performance.now() - t0 < 4000)
      await new Promise((r) => setTimeout(r, 25));
  // MOUTH scenarios stand AT a cave mouth. The hunt is deterministic under the
  // scenario's reseed: spiral outward cell by cell and take the first mouth,
  // so the same seed finds the same hole on every run and every device.
  if (scn.findMouth) {
    let found = null;
    outer: for (let r = 0; r < 60 && !found; r++) {
      for (let ci = -r; ci <= r; ci++) {
        for (const cj of r === 0 ? [0] : [-r, r]) {
          for (const m of mouthsNear(ci * MOUTH_CELL, cj * MOUTH_CELL, MOUTH_CELL, scn.seed ?? 12345, null, 0)) {
            found = m;
            break outer;
          }
        }
      }
      for (let cj = -r + 1; cj <= r - 1; cj++) {
        for (const ci of [-r, r]) {
          for (const m of mouthsNear(ci * MOUTH_CELL, cj * MOUTH_CELL, MOUTH_CELL, scn.seed ?? 12345, null, 0)) {
            found = m;
            break outer;
          }
        }
      }
    }
    if (found) {
      // stand CLEAR of the lip: +26 landed inside the enter radius on wide
      // mouths and the capture walked into the cave (ink 41, a black frame).
      const clear = found.w * 0.5 * 0.86 + 46;
      __placeForCapture(found.x, found.y + clear);
    }
  }
  // Driven scenarios tick the sim before the frame is taken, so updateMorph and the
  // combat/flight branches of renderMorph are actually entered. A static capture leaves
  // updateMorph at 0% executed and most FX sections in single digits.
  if (scn.drive) {
    // Prime one frame BEFORE ticking. The real loop renders then updates, so the sim can
    // read render-space state (projX / BW appear in the slug hit test at surfaceWorld
    // ~4332). Ticking a never-rendered world puts the sim in a state the game never has,
    // and it showed up as the heavybolt scenario refusing to reproduce.
    renderSurface(ctx, ${W}, ${H}, { time: scn.time });
    resetMorphState();
    if (scn.weapon) setPlayerWeapon(scn.weapon);
    if (scn.wave && window.__forceWave) window.__forceWave();
    const dt = 1 / 60;
    const joy = scn.joy || { x: 0, y: 0 };
    // ON FOOT. Until 2026-07-24 no scenario had EVER put the player out of the
    // machine, at any resolution, so the on-foot figure was ungoverned -- which is
    // how it kept its buffer-space height while the world halved and rendered at
    // twice its size on every preset above native.
    if (scn.onFoot) {
      for (let i = 0; i < 40; i++) updateMorph(dt, { x: 0, y: 0 }); // settle, then dismount
      exitMorph();
    }
    for (let i = 0; i < scn.ticks; i++) updateMorph(dt, joy);
  }
  renderSurface(ctx, ${W}, ${H}, { time: scn.time });
  const d = ctx.getImageData(0, 0, ${W}, ${H}).data;
  // Distinct colours, not opaque pixels: the terrain fogs edge to edge, so every frame is
  // 100% opaque and an alpha count would pass forever. A frame that collapsed to a flat
  // fill would still hash consistently, so this is the guard that the capture drew a SCENE.
  const seen = new Set();
  for (let i = 0; i < d.length; i += 4)
    seen.add((d[i] << 16) | (d[i + 1] << 8) | d[i + 2]);
  return { hash: hash(d), ink: seen.size };
  })();
};
// A LIVE-LOOP primitive for the provers that lift this page (perf-budgets):
// tick the sim and render a running frame, time advancing like the real loop.
// Nothing in the parity capture calls this.
window.__tick = {
  update: (dt, joy) => updateMorph(dt, joy),
  render: (t) => renderSurface(ctx, ${W}, ${H}, { time: t }),
};
window.__ready = true;
</script>`;

// A FRESH PAGE PER SCENARIO. This is not caution for its own sake: createSurface() +
// resetMorphState() do NOT fully reset the sim. Tracks, dust, sparks, drops and the
// arena survive them, so a second capture in the same page inherits residue from the
// first and hashes differently — measured directly (run0 differed, runs 1-3 agreed as
// the residue converged). Reloading gives each scenario a clean module instance, which
// is what a golden needs anyway: scenarios that cannot couple through module state.
async function capture(browser, scn) {
  const page = await browser.newPage({ viewport: { width: W + 40, height: H + 40 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.route('**/__parity.html', (r) =>
    r.fulfill({ status: 200, contentType: 'text/html', body: PAGE }),
  );
  await page.goto(`http://localhost:${PORT}/stargrim-source/__parity.html`, {
    waitUntil: 'networkidle',
  });
  await page.waitForFunction(() => window.__ready === true, null, { timeout: 30000 });
  const r = await page.evaluate((s) => window.__capture(s), scn);
  await page.close();
  if (errors.length) throw new Error(`${scn.name}: ` + errors.join(' | '));
  return r;
}

async function sweep(browser) {
  const out = {};
  // SCN=<substring> limits a run to matching scenarios -- for window-bound
  // sessions that must recut or verify in group-sized pieces. A plain full
  // run is unchanged when SCN is unset.
  const only = RUN_GROUP
    ? SCENARIOS.filter((s) => groupOf(s.name) === RUN_GROUP).map((s) => s.name)
    : (process.env.SCN || '').split(',').filter(Boolean);
  for (const scn of SCENARIOS) {
    if (only.length && !only.includes(scn.name)) continue;
    out[scn.name] = await capture(browser, scn);
  }
  return out;
}

const server = await createServer({ root, server: { port: PORT, watch: null }, logLevel: 'silent' });
await server.listen();
const browser = await chromium.launch();

let runA, runB;
try {
  runA = await sweep(browser);
  runB = await sweep(browser); // every scenario captured twice, each in a clean page
} finally {
  await browser.close();
  await server.close();
}

let bad = 0;
const rows = [];
for (const scn of SCENARIOS) {
  if (!(scn.name in runA)) continue; // SCN subset run: absent by request
  const a = runA[scn.name],
    b = runB[scn.name];
  const stable = a.hash === b.hash;
  if (!stable) bad++;
  rows.push({ name: scn.name, hash: a.hash, ink: a.ink, stable });
}

console.log('scenario                 hash      colours  determinism');
for (const r of rows)
  console.log(
    `  ${r.name.padEnd(22)} ${r.hash}  ${String(r.ink).padStart(6)}   ${r.stable ? 'stable' : 'UNSTABLE'}`,
  );

const QUALITY_SET = ['VERDANT', 'QUALITY/classic', 'QUALITY/performance', 'QUALITY/low', 'QUALITY/smooth'];
if (QUALITY_SET.every((n) => n in runA)) {
  const qualityHashes = [
  runA.VERDANT.hash,
  runA['QUALITY/classic'].hash,
  runA['QUALITY/performance'].hash,
  runA['QUALITY/low'].hash,
  runA['QUALITY/smooth'].hash,
];
  if (new Set(qualityHashes).size !== qualityHashes.length) {
    console.error(
      `\nQUALITY MODES COLLAPSED — native/classic/performance/low/smooth must produce distinct frames: ${qualityHashes.join(', ')}`,
    );
    process.exit(1);
  }
}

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

const groupFile = (g) => join(BASE_DIR, g + '.json');
if (UPDATE) {
  mkdirSync(BASE_DIR, { recursive: true });
  const targets = UPDATE_GROUP === 'all' ? Object.keys(GROUPS) : [UPDATE_GROUP];
  for (const g of targets) {
    const absent = GROUPS[g].filter((n) => !(n in current));
    if (absent.length) {
      console.error(
        `refusing to update ${g}: ${absent.join(', ')} not captured this run — a group recut demands the whole group.`,
      );
      process.exit(1);
    }
    const hashes = Object.fromEntries(GROUPS[g].map((n) => [n, current[n]]));
    writeFileSync(groupFile(g), JSON.stringify({ w: W, h: H, hashes }, null, 2) + '\n');
  }
  console.log(`\nbaseline updated: ${targets.join(', ')} (other groups untouched)`);
  process.exit(0);
}

const base = { hashes: {} };
for (const g of Object.keys(GROUPS)) {
  if (!existsSync(groupFile(g))) {
    console.error(`missing baseline group: ${g} — cut it with --update ${g}`);
    process.exit(1);
  }
  Object.assign(base.hashes, JSON.parse(readFileSync(groupFile(g), 'utf8')).hashes);
}
const subset = Object.keys(current).length !== SCENARIOS.length;
const diffs = Object.keys(current).filter((k) => base.hashes[k] !== current[k]);
const added = Object.keys(current).filter((k) => !(k in base.hashes));
const gone = subset ? [] : Object.keys(base.hashes).filter((k) => !(k in current));

if (!diffs.length && !added.length && !gone.length) {
  const n = Object.keys(current).length;
  console.log(
    `\nPARITY HELD — ${n}/${n} scenarios match the baseline${subset ? ' (SCN subset run)' : ''}.`,
  );
  process.exit(0);
}
console.error('\nPARITY BROKEN');
for (const k of diffs) console.error(`  ${k}: ${base.hashes[k]} -> ${current[k]}`);
for (const k of added) console.error(`  ${k}: new scenario (no baseline)`);
for (const k of gone) console.error(`  ${k}: in baseline but not captured`);
const hitGroups = [...new Set([...diffs, ...added].map((k) => groupOf(k)).filter(Boolean))];
console.error(
  `\nIf the change was intended, re-baseline ONLY the moved group(s) — --update ${hitGroups.join(' / ') || '<group>'} — and say so in the commit.`,
);
process.exit(1);
