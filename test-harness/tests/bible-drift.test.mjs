// ─────────────────────────────────────────────────────────────────────────
// BIBLE <-> CODE DRIFT GATE (Gate Housekeeping Arc S7).
//
// The live spec sections (03-Systems, 05-Art, 06-Combat) quote code symbols
// in backticks, and the record shows they rot: WRECK_JITTER was quoted under
// its old name, SHADE_BANDS said 5 while code said 9, and Surface Loop still
// described the retired prototype's RS_BASE and PICKUP_RADIUS the day this
// gate landed (both fixed with it).
//
// The law, calibrated on today's full report:
//  (1) EXISTENCE — enforced only for docs whose FIRST Status line says the
//      system is built (SHIPPED / INTEGRATED / LIVE / wired). DESIGN,
//      PROTOTYPE and RECORD docs legitimately reference unbuilt or retired
//      symbols; those are report-only.
//  (2) VALUE CLAIMS (`NAME = n`) — enforced EVERYWHERE the name exists in
//      the corpus: a design doc misquoting a real constant is drift too.
//  (3) COLLISION WATCH — a doc-referenced constant exported by multiple
//      modules at different values is unverifiable (the CELL_H finding);
//      every such name must be on the known-collision ledger below.
// The corpus is src + prototypes + editors + tools, comment-stripped.
// ─────────────────────────────────────────────────────────────────────────
import { readFileSync, readdirSync, statSync } from 'fs';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';
import { stripCode, allOf } from '../lib/harness.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
let pass = 0,
  fail = 0;
const ok = (name, fn) => {
  let r = false;
  try {
    r = fn();
  } catch (e) {
    console.log('       ' + e.message);
  }
  console.log(`  ${r ? 'ok  ' : 'FAIL'} ${name}`);
  r ? pass++ : fail++;
};

// tokens that are prose emphasis, not identifiers
const STOP = new Set(['TEMP', 'NAMES', 'RANDOM', 'FLAME', 'SURF', 'NOTE', 'TODO', 'STATUS']);
// constants knowingly exported by more than one module at different values
const KNOWN_COLLISIONS = new Set(['CELL_H']);

let corpus = '';
(function walk(d) {
  for (const e of readdirSync(d)) {
    const p = join(d, e);
    if (statSync(p).isDirectory()) walk(p);
    else if (/\.(js|mjs|html)$/.test(p)) corpus += stripCode(readFileSync(p, 'utf8')) + '\n';
  }
})(join(root, 'src'));
for (const extra of ['prototypes', 'editors', 'tools'])
  (function walk(d) {
    for (const e of readdirSync(d)) {
      const p = join(d, e);
      if (statSync(p).isDirectory()) walk(p);
      else if (/\.(js|mjs|html)$/.test(p)) corpus += stripCode(readFileSync(p, 'utf8')) + '\n';
    }
  })(join(root, extra));

const docs = [];
for (const sec of ['03-Systems', '05-Art', '06-Combat'])
  for (const f of readdirSync(join(root, 'docs', 'bible', sec)))
    if (f.endsWith('.md'))
      docs.push({ name: `${sec}/${f}`, text: readFileSync(join(root, 'docs', 'bible', sec, f), 'utf8') });

const firstStatus = (t) => (t.match(/\*\*Status:\*\*[^\n]*/) || [''])[0];
const isBuilt = (t) => /\b(SHIPPED|INTEGRATED|LIVE|wired)\b/i.test(firstStatus(t));
const symbolish = (n) => !STOP.has(n) && (n.length >= 6 || n.includes('_'));

ok('every symbol a BUILT doc quotes exists in the shipped corpus', () => {
  const misses = [];
  for (const d of docs) {
    if (!isBuilt(d.text)) continue;
    for (const m of d.text.matchAll(/`([A-Z][A-Z0-9_]{3,})`/g)) {
      const n = m[1];
      if (!symbolish(n)) continue;
      if (!new RegExp('\\b' + n + '\\b').test(corpus)) misses.push(`${d.name}:${n}`);
    }
  }
  if (misses.length) console.log('       ' + [...new Set(misses)].join(', '));
  return misses.length === 0;
});

ok('every numeric claim about a real constant matches an assignment somewhere', () => {
  const bad = [];
  for (const d of docs)
    for (const m of d.text.matchAll(/`([A-Z][A-Z0-9_]{3,}) ?= ?(-?\d+(?:\.\d+)?)`/g)) {
      const [, n, v] = m;
      if (!new RegExp('\\b' + n + '\\b').test(corpus)) continue;
      if (!new RegExp('\\b' + n + '\\s*[:=]\\s*' + v.replace('.', '\\.') + '\\b').test(corpus))
        bad.push(`${d.name}:${n}=${v}`);
    }
  if (bad.length) console.log('       ' + bad.join(', '));
  return bad.length === 0;
});

ok('doc-referenced constants exported at conflicting values are all on the collision ledger', () => {
  const referenced = new Set();
  for (const d of docs)
    for (const m of d.text.matchAll(/`([A-Z][A-Z0-9_]{3,})`/g))
      if (symbolish(m[1])) referenced.add(m[1]);
  const offenders = [];
  for (const n of referenced) {
    const vals = new Set(
      [...corpus.matchAll(new RegExp('export const ' + n + '\\s*=\\s*(-?[\\d.]+)', 'g'))].map(
        (m) => m[1],
      ),
    );
    if (vals.size > 1 && !KNOWN_COLLISIONS.has(n)) offenders.push(`${n}(${[...vals].join('/')})`);
  }
  if (offenders.length) console.log('       ' + offenders.join(', '));
  return offenders.length === 0;
});

ok('the collision ledger does not outlive its collisions', () => {
  return allOf([...KNOWN_COLLISIONS], (n) => {
    const vals = new Set(
      [...corpus.matchAll(new RegExp('export const ' + n + '\\s*=\\s*(-?[\\d.]+)', 'g'))].map(
        (m) => m[1],
      ),
    );
    if (vals.size <= 1) console.log(`       ${n}: no longer a collision — remove from ledger`);
    return vals.size > 1;
  });
});

console.log(`bible-drift: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
