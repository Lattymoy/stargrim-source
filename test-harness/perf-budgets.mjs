// ─────────────────────────────────────────────────────────────────────────
// PERFORMANCE BUDGETS (Gate Housekeeping Arc S9) — standalone instrument.
//
// The substrate is surfaceWorld's own gated profiler (window.__perf: EMA ms
// per render pass — terrain / blit / atmo / morph / total — plus fps).
// This instrument drives every parity scenario as a RUNNING loop (updateMorph
// + renderSurface per frame, the shape the game actually runs), samples the
// settled EMA, and folds worst-cases per PARITY GROUP — the same partition
// the golden uses (lib/parityGroups.mjs), so a budget names the work surface
// that owns it.
//
//   node test-harness/perf-budgets.mjs --derive   measure, write budgets at
//                                                 ~2x measured worst
//   node test-harness/perf-budgets.mjs            measure, compare to budgets
//
// The budgets are MACHINE-RELATIVE (this container is not Mac's device) and
// the numbers are derived for Mac to adjust (arc decision 4). Frame timing is
// noisy, so this stays a STANDALONE prover like parity and coverage — run it
// before perf-relevant work — while the fast suite's perf-budget contract
// gate holds the shape: budgets exist for every group and bucket, and the
// profiler fields this reads still exist in the source.
// ─────────────────────────────────────────────────────────────────────────
import { chromium } from 'playwright';
import { createServer } from 'vite';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';
import { readFileSync, writeFileSync } from 'fs';
import { GROUPS, groupOf } from './lib/parityGroups.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..');
const BUDGET_FILE = join(here, 'baselines', 'perf-budgets.json');
const DERIVE = process.argv.includes('--derive');
// --group <G>: measure and compare a single partition group. Same motivation
// as surface-parity's flag (landed with the settlement sync-bake era): a full
// sweep has outgrown one tool window, and the partition already names which
// group a change can touch.
const gi = process.argv.indexOf('--group');
const ONLY_GROUP = gi >= 0 ? process.argv[gi + 1] : null;
const BUCKETS = ['terrain', 'blit', 'atmo', 'morph', 'total'];
const HEADROOM = 2.0; // ~2x measured worst (decision 4); Mac adjusts the file

const paritySrc = readFileSync(join(here, 'surface-parity.mjs'), 'utf8');
const pageMatch = paritySrc.match(/const PAGE = `([\s\S]*?)`;\n\n/);
const scnMatch = paritySrc.match(/const SCENARIOS = (\[[\s\S]*?\n\]);/);
if (!pageMatch || !scnMatch) {
  console.error('could not lift PAGE/SCENARIOS from surface-parity.mjs');
  process.exit(1);
}
const W = 480,
  H = 320;
const PAGE = pageMatch[1].replace(/\$\{W\}/g, W).replace(/\$\{H\}/g, H);
// eslint-disable-next-line no-new-func
const SCENARIOS = new Function('return ' + scnMatch[1])().filter(
  (s) => !ONLY_GROUP || groupOf(s.name) === ONLY_GROUP,
);

const WARMUP = 40,
  SAMPLE = 90; // frames: settle the EMA, then read it

const server = await createServer({
  root,
  base: '/stargrim-source/',
  server: { port: 4190, strictPort: true },
  logLevel: 'silent',
});
await server.listen();
const browser = await chromium.launch();

const groupWorst = {}; // group -> bucket -> worst ms observed
try {
  for (const scn of SCENARIOS) {
    const page = await browser.newPage();
    await page.route('**/__perfrun.html', (r) =>
      r.fulfill({ contentType: 'text/html', body: '<!doctype html>' + PAGE }),
    );
    await page.goto('http://localhost:4190/stargrim-source/__perfrun.html');
    await page.waitForFunction(() => window.__ready === true, { timeout: 30000 });
    const perf = await page.evaluate(
      ({ s, warmup, sample }) => {
        // boot the scenario exactly as the capture does, then run a LIVE loop
        window.__capture(s);
        window.__perf.on = true;
        const dt = 1 / 60;
        const joy = s.joy || { x: 0, y: 0 };
        const t0 = s.time || 0;
        for (let i = 0; i < warmup + sample; i++) {
          if (s.drive) window.__tick.update(dt, joy);
          window.__tick.render(t0 + i * (1000 / 60));
        }
        const p = window.__perf;
        window.__perf.on = false;
        return { terrain: p.terrain, blit: p.blit, atmo: p.atmo, morph: p.morph, total: p.total };
      },
      { s: scn, warmup: WARMUP, sample: SAMPLE },
    );
    const g = groupOf(scn.name) || 'UNGROUPED';
    const slot = (groupWorst[g] ??= {});
    for (const b of BUCKETS) slot[b] = Math.max(slot[b] || 0, perf[b]);
    console.log(
      `  ${scn.name.padEnd(22)} ${BUCKETS.map((b) => perf[b].toFixed(2).padStart(7)).join('')}`,
    );
    await page.close();
  }
} finally {
  await browser.close();
  await server.close();
}

// DERIVE ORDER LAW ([[Codebase Audit 2026-07-23d]]): the guard must run
// BEFORE any writer. The first S1 build had the whole-file writer above the
// add-only guard, so `--derive --group MOUTH` zero-filled every unmeasured
// group on its way out -- the exact shear the guard existed to stop, shipped
// by ordering. Now: the group path MERGE-writes existing + the new group;
// the whole path refuses to write any group it did not measure.
if (DERIVE && ONLY_GROUP) {
  const existing = JSON.parse(readFileSync(BUDGET_FILE, 'utf8')).budgets;
  if (existing[ONLY_GROUP]) {
    console.error(
      '--derive --group refuses an EXISTING group (a partial re-derive shears the file); delete the group first if you mean it, and say why in the commit',
    );
    process.exit(1);
  }
  const add = {};
  for (const b of BUCKETS) add[b] = +((groupWorst[ONLY_GROUP]?.[b] || 0) * HEADROOM).toFixed(2);
  const merged = { ...existing, [ONLY_GROUP]: add };
  writeFileSync(
    BUDGET_FILE,
    JSON.stringify({ headroom: HEADROOM, budgets: merged }, null, 2) + '\n',
  );
  console.log(`\nbudget ADDED for ${ONLY_GROUP} at ${HEADROOM}x measured worst -> ${BUDGET_FILE}`);
  process.exit(0);
}

if (DERIVE) {
  const budgets = {};
  for (const g of Object.keys(GROUPS)) {
    // a whole-partition derive must MEASURE every group it writes; a zero
    // budget is a shear, never a truth
    if (!groupWorst[g]) {
      console.error(`derive refused: group ${g} was not measured this run (a written zero shears the file)`);
      process.exit(1);
    }
    budgets[g] = {};
    for (const b of BUCKETS) budgets[g][b] = +((groupWorst[g][b] || 0) * HEADROOM).toFixed(2);
  }
  writeFileSync(BUDGET_FILE, JSON.stringify({ headroom: HEADROOM, budgets }, null, 2) + '\n');
  console.log(`\nbudgets derived at ${HEADROOM}x measured worst -> ${BUDGET_FILE}`);
  process.exit(0);
}
const { budgets } = JSON.parse(readFileSync(BUDGET_FILE, 'utf8'));
let over = 0;
for (const [g, slot] of Object.entries(groupWorst)) {
  for (const b of BUCKETS) {
    // sub-quarter-millisecond buckets sit at the EMA's noise floor: a 2x
    // headroom on ~0.01ms derives a budget jitter alone can cross (the audit's
    // DRIVE.atmo 0.02 > 0.02). The floor keeps empty buckets honest without
    // letting a real regression hide -- anything that GROWS to 0.25ms was
    // near-zero before and trips the moment it does real work.
    const NOISE_FLOOR_MS = 0.25;
    if (budgets[g] && slot[b] > Math.max(budgets[g][b], NOISE_FLOOR_MS)) {
      console.error(`  OVER: ${g}.${b} ${slot[b].toFixed(2)}ms > budget ${budgets[g][b]}ms`);
      over++;
    }
  }
}
if (over) {
  console.error(`\n${over} bucket(s) over budget.`);
  process.exit(1);
}
console.log('\nALL GROUPS INSIDE BUDGET.');
