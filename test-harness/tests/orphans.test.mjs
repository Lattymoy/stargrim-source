// Module reachability harness. Run: node test-harness/tests/orphans.test.mjs
//
// Three modules were found stranded in one 2026-07-19 session — src/main.js
// (dead since the Phaser fork resolved), src/starfarer/outfits.js (ported
// 2026-06-04, never wired), and the src/sprite character island. Each had been
// dead for months and nothing said so. This walks the import graph from every
// real entry point and fails on anything in src/ that nothing can reach.
//
// Entry points are index.html, every editors/*.html, every prototypes/*.html
// (they are registered vite build inputs, so a prototype-only module is LIVE —
// that is how src/space/gameClock.js is reachable), and every harness file.
// The walk follows static imports, dynamic import(), and new URL() worker specs.
//
// KNOWN is the registry of deliberate exceptions. An entry needs a reason and a
// date. If a module is allowed to sit unreachable, that decision should be
// visible here rather than invisible in the tree.
import { readdirSync, readFileSync, statSync, existsSync } from 'fs';
import { fileURLToPath } from 'url';
import { join, dirname, relative, resolve } from 'path';

const here = dirname(fileURLToPath(import.meta.url));
const root = dirname(dirname(here));

const KNOWN = {
  'src/starfarer/synth.js':
    'Shelved in-tree per [[Sound]] / [[abandoned-explorations]] — the procedural ' +
    'combat-voice experiment, superseded by the baked combat audio. Kept deliberately.',
  // 2026-07-19: a tuner (prototypes/procedural-base.html) was built to give Piece 6 an
  // entry point again; Mac removed it — the procedural base body is old work. The modules
  // are unreachable by decision, not by accident. Whether they are deleted is open.
  'src/sprite/anatomy.js': 'Procedural base body — old, entry point removed by Mac 2026-07-19.',
  'src/sprite/bake.js': 'Procedural base body — old, entry point removed by Mac 2026-07-19.',
  'src/sprite/compose.js': 'Procedural base body — old, entry point removed by Mac 2026-07-19.',
  'src/sprite/index.js': 'Procedural base body — old, entry point removed by Mac 2026-07-19.',
  'src/sprite/palette.js': 'Procedural base body — old, entry point removed by Mac 2026-07-19.',
};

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
  if (!existsSync(d)) return out;
  for (const e of readdirSync(d)) {
    const p = join(d, e);
    if (statSync(p).isDirectory()) walk(p, out);
    else out.push(p);
  }
  return out;
};

const resolveSpec = (fromFile, spec) => {
  if (!spec.startsWith('.')) return null;
  const p = resolve(dirname(fromFile), spec);
  if (existsSync(p) && statSync(p).isFile()) return p;
  for (const ext of ['.js', '.mjs']) if (existsSync(p + ext)) return p + ext;
  for (const ix of ['/index.js', '/index.mjs']) if (existsSync(p + ix)) return p + ix;
  return null;
};

const seen = new Set();
const visit = (file) => {
  if (seen.has(file) || !existsSync(file)) return;
  seen.add(file);
  const t = readFileSync(file, 'utf8');
  const specs = [
    ...[...t.matchAll(/from\s*['"]([^'"]+)['"]/g)].map((m) => m[1]),
    // side-effect import with no from-clause: import './x.js';
    ...[...t.matchAll(/import\s+['"]([^'"]+)['"]/g)].map((m) => m[1]),
    ...[...t.matchAll(/import\s*\(\s*['"]([^'"]+)['"]/g)].map((m) => m[1]),
    ...[...t.matchAll(/new\s+URL\(\s*['"]([^'"]+)['"]/g)].map((m) => m[1]),
  ];
  for (const s of specs) {
    const r = resolveSpec(file, s);
    if (r) visit(r);
  }
};

const htmlRoots = [
  join(root, 'index.html'),
  ...walk(join(root, 'editors')).filter((f) => f.endsWith('.html')),
  ...walk(join(root, 'prototypes')).filter((f) => f.endsWith('.html')),
];
for (const h of htmlRoots) {
  const t = readFileSync(h, 'utf8');
  for (const m of t.matchAll(/from\s*['"]([^'"]+)['"]|src\s*=\s*['"]([^'"]+)['"]/g)) {
    const spec = m[1] || m[2];
    if (!spec) continue;
    const r = resolveSpec(h, spec);
    if (r) visit(r);
  }
}
for (const t of walk(join(root, 'test-harness')).filter((f) => /\.mjs$/.test(f))) visit(t);

const srcMods = walk(join(root, 'src')).filter((f) => /\.(js|mjs)$/.test(f));
const unreached = srcMods.filter((f) => !seen.has(f)).map((f) => relative(root, f));

ok('the walk reaches the runtime spine (the harness itself is not broken)', () =>
  ['src/game/startRuntime.js', 'src/game/Runtime.js', 'src/space/surfaceWorld.js'].every((p) =>
    seen.has(join(root, p)),
  ),
);

ok('no src module is unreachable from any entry point', () => {
  const surprises = unreached.filter((p) => !KNOWN[p]);
  if (surprises.length) console.log('      stranded:', surprises.join(', '));
  return surprises.length === 0;
});

ok('every KNOWN exception is still actually unreachable (stale entries are removed)', () => {
  const stale = Object.keys(KNOWN).filter((p) => !unreached.includes(p));
  if (stale.length) console.log('      no longer orphaned, drop from KNOWN:', stale.join(', '));
  return stale.length === 0;
});

console.log(`orphans: ${pass} passed, ${fail} failed  (${unreached.length} known-unreachable)`);
process.exit(fail ? 1 : 0);
