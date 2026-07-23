// ─────────────────────────────────────────────────────────────────────────
// RENDER FEATURE REGISTRY CONTRACT (Gate Housekeeping Arc S5).
//
// The heavy proof — that every feature MOVES a golden scenario — lives in
// test-harness/golden-coverage.mjs (a browser sweep, run before commits that
// touch a feature render path). THIS gate is the fast half: the registry the
// prover depends on cannot silently rot. Every declared flag is consulted at
// a real choke point, the harness can reach the registry, and the prover
// still lifts the parity page rather than a copy.
// ─────────────────────────────────────────────────────────────────────────
import { readFileSync } from 'fs';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';
import { harness, stripCode, allOf } from '../lib/harness.mjs';
import { RENDER_FEATURES } from '../../src/space/renderFeatures.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const t = harness('render-features');
const ok = t.ok;

// consult sites live wherever the slices live: the whole space dir is the field
import { readdirSync } from 'fs';
const world = readdirSync(join(root, 'src', 'space'))
  .filter((f) => f.endsWith('.js'))
  .map((f) => stripCode(readFileSync(join(root, 'src', 'space', f), 'utf8')))
  .join('\n');
const registry = stripCode(readFileSync(join(root, 'src', 'space', 'renderFeatures.js'), 'utf8'));
const cover = stripCode(readFileSync(join(root, 'test-harness', 'golden-coverage.mjs'), 'utf8'));

ok('the registry carries exactly the six feature flags', () => {
  const keys = Object.keys(RENDER_FEATURES).sort().join('|');
  return (
    keys ===
    ['atmo', 'caveMouths', 'eventRings', 'extractor', 'settlements', 'wrecks'].join('|')
  );
});

ok('every flag ships true (the flags are harness surface, not gameplay)', () => {
  return allOf(Object.keys(RENDER_FEATURES), (k) => RENDER_FEATURES[k] === true);
});

ok('every flag is consulted at a real choke point (declaration alone is not a guard)', () => {
  return allOf(Object.keys(RENDER_FEATURES), (k) => {
    const uses = (world.match(new RegExp('RENDER_FEATURES\\.' + k + '\\b', 'g')) || []).length;
    if (uses < 1) console.log(`       ${k}: no consult site`);
    return uses >= 1;
  });
});

ok('the harness can reach the registry (window exposure survives)', () => {
  return /__renderFeatures.{0,6}=\s*RENDER_FEATURES/.test(registry);
});

ok('the coverage prover lifts the parity page and scenarios, never a copy', () => {
  // the page DEFINES window.__capture; a prover that only lifts it may CALL
  // it but never define it -- a definition here means a copied template
  return /surface-parity\.mjs/.test(cover) && !/__capture\s*=/.test(cover);
});

t.done();
