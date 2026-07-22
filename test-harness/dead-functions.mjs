// Functions that exist but nothing calls.
//
// Run: node test-harness/dead-functions.mjs
//
// orphans.test.mjs walks the import graph and catches whole MODULES nothing can reach.
// This is the level below it: a function sitting inside a perfectly live module that no
// call site anywhere refers to. That is how a feature comes to be "wired at both ends and
// joined by nothing" -- the cavern arc's own phrase for exactly this shape.
//
// The distinction matters because the two fail differently. An unreachable module is
// dead weight. An uncalled function is usually a feature someone believes is finished.
import { readdirSync, readFileSync, statSync } from 'fs';
import { fileURLToPath } from 'url';
import { dirname, join, relative } from 'path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

const files = [];
(function walk(d) {
  for (const e of readdirSync(d)) {
    const p = join(d, e);
    if (statSync(p).isDirectory()) walk(p);
    else if (p.endsWith('.js')) files.push(p);
  }
})(join(root, 'src'));

// every place a name could be referenced: all source, plus harness and prototypes, since
// a function called only by a gate or a prototype is still called
const universe = [];
for (const p of files) universe.push(readFileSync(p, 'utf8'));
for (const d of ['test-harness', 'prototypes', 'editors', 'tools']) {
  const dir = join(root, d);
  try {
    (function walk(x) {
      for (const e of readdirSync(x)) {
        const p = join(x, e);
        if (statSync(p).isDirectory()) walk(p);
        else if (/\.(mjs|js|html)$/.test(p)) universe.push(readFileSync(p, 'utf8'));
      }
    })(dir);
  } catch {
    /* directory may not exist */
  }
}
const haystack = universe.join('\n');

const strip = (s) => s.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/(^|[^:])\/\/[^\n]*/g, '$1 ');

const found = [];
for (const p of files) {
  const src = strip(readFileSync(p, 'utf8'));
  const rel = relative(root, p);
  // top-level function declarations and class methods
  const decls = [
    ...src.matchAll(/^\s*(?:export\s+)?(?:async\s+)?function\s+([A-Za-z_$][\w$]*)/gm),
    ...src.matchAll(/^\s{2}(?:async\s+)?([A-Za-z_$][\w$]*)\s*\([^)]*\)\s*\{/gm),
  ];
  for (const m of decls) {
    const name = m[1];
    if (!name || name.length < 3) continue;
    if (['if', 'for', 'while', 'switch', 'catch', 'return', 'constructor'].includes(name)) continue;
    // count references anywhere EXCEPT the declaration itself
    const re = new RegExp(`\\b${name.replace(/\$/g, '\\$')}\\b`, 'g');
    const total = (haystack.match(re) || []).length;
    // a declaration mentions the name once; a real call adds at least one more
    if (total <= 1) found.push({ rel, name });
  }
}

console.log('FUNCTIONS NOTHING CALLS\n');
if (!found.length) {
  console.log('  none');
} else {
  const byFile = {};
  for (const f of found) (byFile[f.rel] ||= []).push(f.name);
  for (const [rel, names] of Object.entries(byFile).sort())
    console.log(`  ${rel}\n      ${names.join(', ')}`);
  console.log('');
  console.log(`  ${found.length} across ${Object.keys(byFile).length} files.`);
}
console.log('');
console.log('  Counting is deliberately blunt: a name appearing exactly once in the whole');
console.log('  repo is its own declaration and nothing else. That misses a function called');
console.log('  only through a computed key, and it misses one whose name collides with a');
console.log('  common word -- so this is a lead generator, not a verdict.');
