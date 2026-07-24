// The uncalled-function scan, single-homed so the instrument
// (dead-functions.mjs) and the gate (dead-code.test.mjs) cannot drift apart.
// A lead generator, not a verdict -- the verdicts live in knownDead.mjs and
// the ledger doc.
//
// ── THE ALIBI FIX (Vestige Retirement Arc S3) ────────────────────────────
// The old count was "a name appearing exactly once in the whole repo is its
// own declaration and nothing else". Two things could forge a second
// appearance and make dead code look alive:
//   1. A BARREL re-export. `starfarer/index.js` listed the entire retired
//      blood-mark and six-stat set; each name appeared twice, so the scan
//      called it live. The whole dead island was invisible to this
//      instrument, which is why none of it ever carried a verdict and why
//      the 2026-07-22 ledger's "staged design" call went stale unchallenged.
//   2. A GATE reference. A suite testing dead machinery is not a consumer --
//      it is the machinery's last friend. Every symbol in the S3 sweep
//      (hangarCapacity, hangarLevel, SPILL_MAX, getDeployedSurvivor) was
//      alibied this way.
// So references are now counted in SHIPPED code only, with re-export blocks
// stripped first. A test-only export is a real finding, not a pass.
import { readFileSync, readdirSync, statSync } from 'fs';
import { join, relative } from 'path';
import { stripCode } from './harness.mjs';

export function deadScan(root) {
  const files = [];
  (function walk(d) {
    for (const e of readdirSync(d)) {
      const p = join(d, e);
      if (statSync(p).isDirectory()) walk(p);
      else if (/\.(js|mjs|html)$/.test(p)) files.push(p);
    }
  })(join(root, 'src'));
  for (const extra of ['tools', 'prototypes', 'editors', 'test-harness', 'index.html']) {
    try {
      const p = join(root, extra);
      if (statSync(p).isDirectory())
        (function walk(d) {
          for (const e of readdirSync(d)) {
            const q = join(d, e);
            if (statSync(q).isDirectory()) walk(q);
            else if (/\.(js|mjs|html)$/.test(q)) files.push(q);
          }
        })(p);
      else files.push(p);
    } catch {
      /* absent */
    }
  }
  // the KNOWN ledger must not alibi its subjects: its keys are the names
  const corpus = files.filter((f) => !f.endsWith('knownDead.mjs'));
  const text = corpus.map((f) => ({ f, t: stripCode(readFileSync(f, 'utf8')) }));
  // A re-export block (`export { a, b } from './x.js'`) forwards a name; it
  // does not USE it. Strip those before counting so a barrel cannot alibi.
  const deBarrel = (t) => t.replace(/export\s*\{[^}]*\}\s*from\s*['"][^'"]*['"];?/g, '');
  // Shipped code only: a gate referencing a symbol is not a consumer of it.
  const isHarness = (f) => f.includes(`${join(root, 'test-harness')}`);
  const all = text
    .filter((x) => !isHarness(x.f))
    .map((x) => deBarrel(x.t))
    .join('\n');
  const hits = [];
  for (const { f, t } of text) {
    if (!f.includes(`${join(root, 'src')}`)) continue;
    for (const m of t.matchAll(
      /(?:^|\s)(?:export )?function (\w+)|(?:^|\s)const (\w+) = (?:\([^)]*\)|\w+) =>|^\s+(\w+)\([^)]*\)\s*\{\s*$/gm,
    )) {
      const name = m[1] || m[2] || m[3];
      if (!name || name.length < 4) continue;
      if (/^(constructor|if|for|while|switch|catch|return)$/.test(name)) continue;
      const count = (all.match(new RegExp('\\b' + name + '\\b', 'g')) || []).length;
      if (count === 1) hits.push({ file: relative(root, f).replace(/\\/g, '/'), name });
    }
  }
  return hits;
}
