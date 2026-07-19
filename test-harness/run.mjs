// Gate runner. Replaces the `&&` chain that `test:fast` used to be.
//
// Two problems the chain had:
//   1. It short-circuited. One red suite hid the state of every suite after it, so a
//      single failure left the rest of the harness unmeasured rather than passing.
//   2. Suites were listed by hand, so a new harness file could sit on disk unregistered
//      and never run.
//
// This discovers every *.mjs under test-harness/tests/, runs them all, and exits
// non-zero if any failed — same exit semantics as the chain, full visibility.
//
// Usage: node test-harness/run.mjs [filter]   (filter = substring match on the file name)

import { readdirSync, statSync } from 'fs';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';
import { spawnSync } from 'child_process';

const here = dirname(fileURLToPath(import.meta.url));
const dir = join(here, 'tests');
const filter = process.argv[2] || '';

// Recursive so tests/ can be grouped into subdirectories later without touching the
// runner. Names are kept relative to tests/ so a filter still matches on the plain
// file name, and grouped suites read as `space/celestial.test.mjs`.
const walk = (d, base = '') => {
  const out = [];
  for (const e of readdirSync(d).sort()) {
    const p = join(d, e);
    if (statSync(p).isDirectory()) out.push(...walk(p, base + e + '/'));
    else if (e.endsWith('.mjs')) out.push(base + e);
  }
  return out;
};
const suites = walk(dir).filter((f) => !filter || f.includes(filter));

if (!suites.length) {
  console.error(filter ? `No suite matches "${filter}".` : 'No suites found.');
  process.exit(1);
}

const started = Date.now();
const red = [];

for (const file of suites) {
  const r = spawnSync(process.execPath, [join(dir, file)], {
    encoding: 'utf8',
    env: process.env,
  });
  const out = ((r.stdout || '') + (r.stderr || '')).trimEnd();
  const ok = r.status === 0;
  if (!ok) red.push(file);
  process.stdout.write(`${ok ? 'PASS' : 'FAIL'}  ${file}\n`);
  // On failure show the suite's own output so the reason is visible without a re-run.
  if (!ok && out) process.stdout.write(out.replace(/^/gm, '      ') + '\n');
}

const secs = ((Date.now() - started) / 1000).toFixed(1);
console.log(
  `\n${suites.length - red.length}/${suites.length} suites passed in ${secs}s` +
    (red.length ? `\nred: ${red.join(', ')}` : ''),
);
process.exit(red.length ? 1 : 0);
