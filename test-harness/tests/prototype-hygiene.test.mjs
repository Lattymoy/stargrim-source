// THE PROTOTYPE IS NOT LINTED, AND IT SHOWS.
//
// eslint runs on src/ only. layout-builder.html is under continuous extraction -- nine
// modules have come out of it -- and every extraction leaves the chance of a corpse behind:
// a constant whose only reader moved to src/, a helper nobody calls, a duplicate of something
// now imported. The 2026-07-21 audit found NINE at once (CAM_TAU, GAP, JINK, JINK_PATTERN,
// TYPE_NAME, TYPE_TREAT, _tintCol, gateFade, overlapInst, portIdx, shadeRGB), and two earlier
// duplicates had already reached main and broken the page at module init: `hexRGB` and
// `CAM_BACK`, each declared locally while also being imported.
//
// So the prototype gets the check eslint would have given it, narrowly: page-level
// declarations that nothing else in the file mentions, and names that are both imported and
// declared. Nothing here judges style -- only whether a thing is dead or doubled.
import { readFileSync } from 'node:fs';
import { stripCode } from '../lib/harness.mjs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const src = stripCode(readFileSync(join(root, 'prototypes/layout-builder.html'), 'utf8'));

let pass = 0,
  fail = 0;
function assert(ok, what, got) {
  if (ok) pass++;
  else {
    fail++;
    console.log('  FAIL:', what, got !== undefined ? '-- ' + got : '');
  }
}

// declarations at the page's own indent (six spaces): its module scope
const decls = new Set();
for (const m of src.matchAll(/^ {6}(?:const|let)\s+([A-Za-z_$][\w$]*)\s*[=,]/gm)) decls.add(m[1]);
for (const m of src.matchAll(/^ {6}function\s+([A-Za-z_$][\w$]*)\s*\(/gm)) decls.add(m[1]);

// what it imports
const imported = new Set();
for (const m of src.matchAll(/import\s*\{([^}]*)\}/g))
  for (const part of m[1].split(','))
    if (part.trim()) imported.add(part.trim().split(/\s+as\s+/).pop().trim());

assert(decls.size > 40, 'prototype: the scan found its declarations', String(decls.size));
assert(imported.size > 10, 'prototype: the scan found its imports', String(imported.size));

// ── nothing declared and then never mentioned again ──
const dead = [];
for (const d of decls) {
  const n = (src.match(new RegExp(`(?<![\\w.$])${d.replace(/\$/g, '\\$')}\\b`, 'g')) || []).length;
  if (n <= 1) dead.push(d);
}
assert(
  dead.length === 0,
  'prototype: no declaration is left with no reader (an extraction corpse)',
  dead.join(', '),
);

// ── nothing both imported and declared: that is a duplicate or a shadow, and at module
//    scope in an ES module it is a SyntaxError that kills the page on load ──
const clash = [...imported].filter((i) => decls.has(i));
assert(
  clash.length === 0,
  'prototype: nothing is both imported and declared locally',
  clash.join(', '),
);

// ── and the page still parses as a module: a stray fragment from a bad edit is the other
//    way this file has broken (a declaration list cut in half, leaving `X = [...]` orphaned)
const stray = [...src.matchAll(/^ {8}([A-Za-z_$][\w$]*)\s*=\s*[[{]/gm)]
  .map((m) => m[1])
  .filter((n) => !decls.has(n));
assert(
  stray.length === 0,
  'prototype: no orphaned assignment left by a half-removed declaration',
  stray.join(', '),
);

console.log(`\nprototype-hygiene: ${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
