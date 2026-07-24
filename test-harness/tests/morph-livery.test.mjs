// ── MORPH LIVERY: a switched machine wears ITS OWN colour ────────────────────
// Mac (2026-07-23): wreckage and procedural morphs must have their own colour
// when switching -- never the default scheme. The laws:
//   1. liveryFor is DETERMINISTIC: same spec, same coat, forever.
//   2. The six liveries are DISTINCT on every painted channel.
//   3. The authored issued machine is the ONE machine whose own colour is
//      the default (ALLIANCE) -- proc machines never map to it.
//   4. The player's proc build and the FUNCTIONAL wreck build both draw
//      through liveryFor; the dead keep WRECK_PAL.
//   5. The spec (and its v roll) survives the persistence snapshot, so a
//      forfeited machine keeps its coat through a save.
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { stripCode } from '../lib/harness.mjs';
import { liveryFor, makePalette } from '../../src/morph/rover.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (p) => stripCode(readFileSync(join(root, p), 'utf8'));

let pass = 0,
  fail = 0;
function ok(name, fn) {
  let r = false;
  try {
    r = fn();
  } catch (e) {
    r = false;
  }
  if (r) pass++;
  else {
    console.error('FAIL: ' + name);
    fail++;
  }
}

const proc = (v) => ({ v, body: { buggy: { family: 'DUNE' } } });
const PAINTED = ['hullT', 'hullB', 'hullD', 'light'];

ok('liveryFor is deterministic', () => {
  const a = liveryFor(proc(0.37));
  const b = liveryFor(proc(0.37));
  return PAINTED.every((k) => a[k].join() === b[k].join());
});

ok('the six liveries are pairwise distinct on painted channels', () => {
  const coats = [0.01, 0.18, 0.35, 0.52, 0.68, 0.85].map((v) => liveryFor(proc(v)));
  for (let i = 0; i < coats.length; i++)
    for (let j = i + 1; j < coats.length; j++)
      if (PAINTED.every((k) => coats[i][k].join() === coats[j][k].join())) return false;
  return true;
});

ok('no proc machine maps to the default scheme', () => {
  const alliance = makePalette('ALLIANCE');
  for (let v = 0.005; v < 1; v += 0.01) {
    const c = liveryFor(proc(v));
    if (PAINTED.every((k) => c[k].join() === alliance[k].join())) return false;
  }
  return true;
});

ok('the authored issued machine keeps ALLIANCE as its own', () => {
  const alliance = makePalette('ALLIANCE');
  const c = liveryFor({ v: 0.5, body: {} });
  return PAINTED.every((k) => c[k].join() === alliance[k].join());
});

ok('v at the edges stays in range', () => {
  return liveryFor(proc(0)) && liveryFor(proc(0.999999)) && liveryFor(proc(1));
});

// ── source ties: the paths that must draw through liveryFor ──
const world = read('src/space/surfaceWorld.js');
const wreck = read('src/space/wreckRender.js');
const sites = read('src/space/wreckSites.js');

ok('the player proc build takes the spec livery, not RC', () =>
  /buildProcBuggy\(liveryFor\(playerSpec\), playerSpec\)/.test(world),
);

ok('the FUNCTIONAL wreck wears the livery; the dead keep WRECK_PAL', () =>
  /w\.state === 'FUNCTIONAL' \? liveryFor\(spec\) : WRECK_PAL/.test(wreck),
);

ok('all four wreck build forms draw the chosen PAL', () => {
  const body = wreck.slice(wreck.indexOf('const PAL ='), wreck.indexOf('prepare ONCE'));
  return (
    /buildWalker\(\s*PAL,/.test(body) &&
    /buildShip\(\s*PAL,/.test(body) &&
    /buildProcBuggy\(PAL, spec\)/.test(body) &&
    /buildRover\(PAL\)/.test(body)
  );
});

ok('the spec survives the persistence snapshot whole', () =>
  /snapshotDynamicWrecks\(\)\s*\{\s*return dynamicWrecks\.map\(\(w\) => \(\{ \.\.\.w \}\)\)/.test(
    sites,
  ),
);

console.log(`morph-livery: ${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
