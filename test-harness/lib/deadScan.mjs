// The uncalled-function scan, single-homed so the instrument
// (dead-functions.mjs) and the gate (dead-code.test.mjs) cannot drift apart.
// Counting stays deliberately blunt: a name appearing exactly once in the
// whole repo is its own declaration and nothing else. A lead generator, not a
// verdict -- the verdicts live in knownDead.mjs and the ledger doc.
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
  const all = text.map((x) => x.t).join('\n');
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
