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
// that is how src/space/gameClock.js is reachable), every harness file, and every
// tools/*.mjs bake script (a model definition reaches the game through its bake).
// The walk follows static imports, dynamic import(), and new URL() worker specs.
//
// KNOWN is the registry of deliberate exceptions. An entry needs a reason and a
// date. If a module is allowed to sit unreachable, that decision should be
// visible here rather than invisible in the tree.
import { readdirSync, readFileSync, statSync, existsSync } from 'fs';
import { harness, stripCode } from '../lib/harness.mjs';
import { fileURLToPath } from 'url';
import { join, dirname, relative, resolve } from 'path';

const here = dirname(fileURLToPath(import.meta.url));
const root = dirname(dirname(here));

const KNOWN = {
  'src/starfarer/appearance.js':
    'Stranded 2026-07-24 when Mac retired the stargaze screen, which was its only ' +
    'consumer. NOT deleted: it is a designed display-layer helper (a deterministic ' +
    'crew-rig palette per starfarer seed), and the Figure/Record Unification just made ' +
    'it newly meaningful -- a ship-panel figure IS a person now, so it ought to LOOK ' +
    'like them, which is exactly what this derives. Parked pending Mac\'s word on ' +
    'wiring it to the crew figures; delete it instead if he would rather not.',
  // src/vessel/extractorModel.js WAS here, described as BUILD-TIME ONLY. It is not
  // unreachable: tools/extractor-spritebake.mjs imports it, and tools/ is now a root of
  // the walk (see below). The reasoning in that entry was sound -- no voxel maths ships
  // to the browser -- but a written excuse and a missing root are different fixes for
  // the same red, and only one of them keeps working when the next model lands.
  'src/dungeon/openCave.js':
    'Cavern open-carve, built 2026-07-21 for Mac\'s review ("caverns should be like open ' +
    'caves"). Deliberately NOT wired: replacing the room graph touches cavernLayout, the ' +
    'navmesh and the shading path, and the carve should be judged before any of that moves. ' +
    'Remove this entry when it is adopted, or delete the module if it is not.',
  'src/starfarer/synth.js':
    'Shelved in-tree per [[Sound]] / [[abandoned-explorations]] — the procedural ' +
    'combat-voice experiment, superseded by the baked combat audio. Kept deliberately.',
};

const t = harness('orphans');
const ok = t.ok;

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
  const t = stripCode(readFileSync(file, 'utf8'));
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
  const t = stripCode(readFileSync(h, 'utf8'));
  for (const m of t.matchAll(/from\s*['"]([^'"]+)['"]|src\s*=\s*['"]([^'"]+)['"]/g)) {
    const spec = m[1] || m[2];
    if (!spec) continue;
    const r = resolveSpec(h, spec);
    if (r) visit(r);
  }
}
for (const t of walk(join(root, 'test-harness')).filter((f) => /\.mjs$/.test(f))) visit(t);
// tools/ is an entry point too. The bake scripts are how a MODEL DEFINITION reaches the
// game: tools/extractor-spritebake.mjs imports src/vessel/extractorModel.js, bakes it to
// an atlas, and the runtime loads the atlas -- so the model is live, but no src module
// ever imports it. Missing this root reported the extractor model as stranded the moment
// the voxlight workflow landed (2026-07-21), which is a blind spot in the walk rather
// than dead code. Added with the same reasoning that makes prototypes/ a root.
for (const t of walk(join(root, 'tools')).filter((f) => /\.mjs$/.test(f))) visit(t);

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

t.done();
