// Shell integrity harness. Run: node test-harness/tests/shell.test.mjs
//
// The raw-canvas runtime is the shell. Phaser lost that fork and was removed
// 2026-07-19, but the losing branch had survived unnoticed for months —
// src/main.js was imported by nothing while [[Shell Arc]] still framed "the live
// app is Phaser" as an open decision. These assertions exist so a re-entry is
// loud instead of silent, and so the live entry point stays honest.
import { readFileSync, existsSync, readdirSync, statSync } from 'fs';
import { fileURLToPath } from 'url';
import { dirname, join, relative } from 'path';
import { stripCode } from '../lib/harness.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const root = dirname(dirname(here));

let pass = 0;
let fail = 0;
function ok(name, fn) {
  let r = false;
  try {
    r = fn();
  } catch (e) {
    r = false;
    if (process.env.VERBOSE) console.error(name, e);
  }
  if (r) pass++;
  else {
    fail++;
    console.log('FAIL:', name);
  }
}

const walk = (d, out = []) => {
  for (const e of readdirSync(d)) {
    const p = join(d, e);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (/\.(js|mjs)$/.test(p)) out.push(p);
  }
  return out;
};
const srcFiles = walk(join(root, 'src'));
const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
const indexHtml = stripCode(readFileSync(join(root, 'index.html'), 'utf8'));

// ── Phaser stays gone ──
ok('phaser is not a dependency', () => {
  const all = { ...(pkg.dependencies || {}), ...(pkg.devDependencies || {}) };
  return all.phaser === undefined;
});

// The walk must actually find files. Emptied, every check below passes on nothing:
// measured, `srcFiles = []` still returned 5/5 green.
ok('the source walk finds modules to check', () => srcFiles.length > 50);

// This missed the simplest way phaser could come back. The old pattern matched only
// `from 'phaser'` and `require('phaser')`, so a BARE side-effect import -- plain
// `import 'phaser';` -- passed straight through the one gate whose job is keeping it
// out. Planted in src/space/scale.js, the gate stayed green.
ok('no src module imports phaser', () =>
  srcFiles.every((f) => {
    const t = readFileSync(f, 'utf8');
    return !/(?:^|[\s;])(?:import|export)\s[^;]*['"]phaser['"]|import\s*\(\s*['"]phaser['"]|require\(\s*['"]phaser['"]/m.test(
      t,
    );
  }),
);

ok('the retired Phaser shell files are absent', () =>
  [
    'src/main.js',
    'src/scenes/BootScene.js',
    'src/scenes/TitleScene.js',
    'src/scenes/SceneContracts.js',
    'src/rendering/sceneTransition.js',
  ].every((p) => !existsSync(join(root, p))),
);

// ── the live entry actually resolves ──
ok('index.html boots startRuntime from a file that exists', () => {
  const m = indexHtml.match(/import\s*\{\s*startRuntime\s*\}\s*from\s*['"]([^'"]+)['"]/);
  if (!m) return false;
  const p = join(root, m[1].replace(/^\.\//, ''));
  return existsSync(p) && /export function startRuntime/.test(stripCode(readFileSync(p, 'utf8')));
});

// ── no module is orphaned inside src/game (the runtime spine) ──
ok('every src/game module is reachable from startRuntime', () => {
  const seen = new Set();
  const visit = (file) => {
    if (seen.has(file) || !existsSync(file)) return;
    seen.add(file);
    for (const m of stripCode(readFileSync(file, 'utf8')).matchAll(/from\s+['"](\.[^'"]+)['"]/g)) {
      let p = join(dirname(file), m[1]);
      if (!/\.(js|mjs)$/.test(p)) p += '.js';
      visit(p);
    }
  };
  visit(join(root, 'src/game/startRuntime.js'));
  const gameFiles = walk(join(root, 'src/game'));
  const unreached = gameFiles.filter((f) => !seen.has(f)).map((f) => relative(root, f));
  if (unreached.length && process.env.VERBOSE) console.error('unreached:', unreached);
  return unreached.length === 0;
});

console.log(`shell: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
