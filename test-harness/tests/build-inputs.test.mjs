// hollowness-exempt: this gate PARSES import/export statements out of HTML and JS
// build inputs, so it must read RAW text. The canonical strip removes `//` runs,
// which inside an HTML build input also eats the `https://` of every CDN URL and
// can split a script block -- corrupting the very statements being checked.
// ── THE BUILD MUST NOT BE BROKEN BY A STALE IMPORT ───────────────────────────
// `npm run build` was broken for about six days (2026-07-25) and nothing caught
// it: prototypes are INTENTIONAL gh-pages entries per vite.config, so when src
// renames or deletes an export, a prototype that still imports it takes the
// whole deploy down. Nothing in test:fast builds, so it went unnoticed until a
// probe needed the built site.
//
// A full `vite build` is ~12s -- too slow for every run -- so this gate does the
// precise thing instead: every import a BUILD-INPUT prototype makes from src
// must actually be exported. That is the exact failure, caught in milliseconds.
import { readFileSync, existsSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
let pass = 0,
  fail = 0;
const ok = (name, fn) => {
  let r = false;
  try {
    r = fn();
  } catch {
    r = false;
  }
  if (r) pass++;
  else {
    console.error('FAIL: ' + name);
    fail++;
  }
};

const cfg = readFileSync(join(root, 'vite.config.js'), 'utf8');
// only ACTIVE inputs: commented-out entries are deliberately unregistered
const inputs = [...cfg.matchAll(/^\s*\w+: resolve\(__dirname, '([^']+)'\)/gm)].map((m) => m[1]);

ok('vite has build inputs to check', () => inputs.length > 3);

ok('every build input file exists', () => inputs.every((p) => existsSync(join(root, p))));

/** follow `export * from` one level, which the prototype shims use */
function exportsOf(file, depth = 0) {
  const src = readFileSync(file, 'utf8');
  const names = new Set();
  for (const m of src.matchAll(
    /export\s+(?:async\s+)?(?:function|const|let|var|class)\s+([A-Za-z_$][\w$]*)/g,
  ))
    names.add(m[1]);
  for (const m of src.matchAll(/export\s*\{([^}]*)\}/g))
    for (const raw of m[1].split(','))
      if (raw.trim())
        names.add(
          raw
            .trim()
            .split(/\s+as\s+/)
            .pop()
            .trim(),
        );
  if (depth < 2)
    for (const m of src.matchAll(/export\s*\*\s*from\s*['"]([^'"]+)['"]/g)) {
      const t = resolve(dirname(file), m[1]);
      if (existsSync(t)) for (const n of exportsOf(t, depth + 1)) names.add(n);
    }
  return names;
}

const broken = [];
for (const rel of inputs) {
  const file = join(root, rel);
  if (!existsSync(file)) continue;
  const src = readFileSync(file, 'utf8');
  for (const m of src.matchAll(/import\s*\{([^}]+)\}\s*from\s*['"](\.[^'"]+)['"]/g)) {
    const target = resolve(dirname(file), m[2]);
    if (!existsSync(target)) {
      broken.push(`${rel}: missing ${m[2]}`);
      continue;
    }
    const has = exportsOf(target);
    for (const raw of m[1].split(',')) {
      const name = raw
        .trim()
        .split(/\s+as\s+/)[0]
        .trim();
      if (name && !has.has(name)) broken.push(`${rel}: '${name}' not exported by ${m[2]}`);
    }
  }
}

ok('every import in a build input resolves to a real export', () => {
  if (broken.length) console.error('  ' + broken.join('\n  '));
  return broken.length === 0;
});

console.log(`build-inputs: ${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
