// ─────────────────────────────────────────────────────────────────────────
// GOLDEN FEATURE COVERAGE (Gate Housekeeping Arc S5) — standalone prover.
//
// The law: every flag in surfaceWorld's RENDER_FEATURES must MOVE at least
// one parity scenario when turned off. A feature no scenario sees is a
// feature the golden cannot protect — the record's example being cave mouths,
// which regressed through a green parity run because disabling their renderer
// moved 0 of 16 scenarios.
//
// Mechanics: one page boot per scenario (the parity page, verbatim import),
// baseline capture, then per still-unproven feature: flag off →
// window.__capture(scn) again → hash diff → flag on. A feature is proven by
// its FIRST moved scenario and drops out of later sweeps (early-stop), so the
// whole run costs one parity sweep plus a handful of extra captures.
//
// Too heavy for test:fast (a browser sweep); the fast suite's
// render-features.test.mjs holds the registry contract instead, and THIS runs
// before any commit that touches a feature render path — like surface-parity.
//
// Usage: node test-harness/golden-coverage.mjs
// ─────────────────────────────────────────────────────────────────────────
import { chromium } from 'playwright';
import { createServer } from 'vite';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';
import { readFileSync } from 'fs';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..');

// The scenario list and page are the parity harness's own — read from the
// source so the two can never drift (Gate Laws #2: never a copy).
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
const SCENARIOS = new Function('return ' + scnMatch[1])();

// Derived from the registry, never listed by hand: the S5 hardcode was a
// latent copy and lagged the sixth flag (settlements) the day it landed.
import { RENDER_FEATURES } from '../src/space/renderFeatures.js';
const FEATURES = Object.keys(RENDER_FEATURES);

const server = await createServer({
  root,
  base: '/stargrim-source/',
  server: { port: 4189, strictPort: true },
  logLevel: 'silent',
});
await server.listen();
const browser = await chromium.launch();

const unproven = new Set(FEATURES);
const movedBy = {}; // feature -> scenario name that proved it

try {
  for (const scn of SCENARIOS) {
    if (!unproven.size) break;
    const page = await browser.newPage();
    await page.route('**/__coverage.html', (r) =>
      r.fulfill({ contentType: 'text/html', body: '<!doctype html>' + PAGE }),
    );
    await page.goto('http://localhost:4189/stargrim-source/__coverage.html');
    await page.waitForFunction(() => window.__ready === true, { timeout: 30000 });
    const res = await page.evaluate(
      ({ s, feats }) => {
        const base = window.__capture(s).hash;
        const moved = [];
        for (const f of feats) {
          window.__renderFeatures[f] = false;
          const off = window.__capture(s).hash;
          window.__renderFeatures[f] = true;
          if (off !== base) moved.push(f);
        }
        return moved;
      },
      { s: scn, feats: [...unproven] },
    );
    for (const f of res) {
      movedBy[f] = scn.name;
      unproven.delete(f);
    }
    await page.close();
  }
} finally {
  await browser.close();
  await server.close();
}

console.log('feature      proven by scenario');
for (const f of FEATURES)
  console.log(`  ${f.padEnd(10)} ${movedBy[f] || '— MOVED NOTHING —'}`);

if (unproven.size) {
  console.error(
    `\nCOVERAGE HOLE: ${[...unproven].join(', ')} moved zero golden scenarios.\n` +
      'The golden cannot protect what no scenario sees — add or fix a scenario.',
  );
  process.exit(1);
}
console.log('\nGOLDEN COVERS EVERY FEATURE.');
