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

// ── EVERY FORM, not just the wheels (2026-07-24, Mac: switching forms shows
// the default scheme) ───────────────────────────────────────────────────────
// The first livery landing repointed only the BUGGY build. The ship and walker
// forms build separately in the same file and both still took RC, so a claimed
// machine changed colour the moment it stood up or took off.
ok('the ship and walker forms take the livery, never RC', () => {
  const i = world.indexOf('const formPal = liveryFor(playerSpec);');
  if (i < 0) return false;
  const block = world.slice(i, i + 1600);
  return (
    /buildShip\(\s*formPal,/.test(block) &&
    /buildWalker\(\s*formPal,/.test(block) &&
    !/buildShip\(\s*RC,/.test(block) &&
    !/buildWalker\(\s*RC,/.test(block)
  );
});

ok('a departing machine leaves in its own colours', () => /liveryFor\(d\.spec\)/.test(world));

ok('no form build anywhere still passes the default RC', () => {
  // RC stays the ISSUED machine's palette; no proc/claimed build may take it
  return !/build(Ship|Walker|ProcBuggy)\(\s*RC,/.test(world);
});

// ── the husk names what it paid (2026-07-24, Mac: no loot popup) ────────────
ok('a husk floater names its salvage, not just SALVAGED', () => {
  const scene = read('src/space/surfaceScene.js');
  return (
    /const took = \(y\.stacks \|\| \[\]\)/.test(scene) &&
    /took\.join\('  '\)/.test(scene) &&
    /ITEMS\[st\.id\]/.test(scene)
  );
});

// ── THE FLOATER KEY (2026-07-24, Mac: "shows undefined ... over the wreck") ──
// drawFloater renders f.text. wreckFloater pushed `txt`, so EVERY wreck
// floater -- CLAIMED, SALVAGED, the cargo tally, the new salvage line -- drew
// the literal string "undefined". Both halves of the report were this one key:
// the loot popup was firing, it just could not say anything.
// REPO-WIDE, not just surfaceWorld: the seam scanner in [[Codebase Audit
// 2026-07-24h]] found a SECOND misspelling in surfaceDrive.js (the extractor's
// damage number) that a surfaceWorld-only assert could never have seen. The
// required shape is derived from makeFloater -- the factory that already gets
// this right, and that the cavern uses -- so the gate cannot drift from it.
ok('EVERY floater literal in src carries the factory shape', () => {
  const fl = read('src/space/combatFloaters.js');
  const factory = /export function makeFloater[\s\S]*?return \{([^}]*)\};/.exec(fl);
  if (!factory) return false;
  const required = factory[1]
    .split(',')
    .map((p) => p.split(':')[0].trim())
    .filter((k) => k && k !== 'big'); // big is optional, defaulted in the factory
  const sources = ['src/space/surfaceWorld.js', 'src/space/surfaceDrive.js'].map(read);
  for (const src of sources) {
    for (const m of src.matchAll(/floaters\.push\(\{([\s\S]{0,600}?)\n\s*\}\)/g)) {
      const written = new Set(
        [...m[1].matchAll(/(?:^\s*|[,{]\s*)([A-Za-z_$][\w$]*)\s*[:,]/gm)].map((k) => k[1]),
      );
      for (const k of required) if (!written.has(k)) return false;
    }
  }
  return true;
});

ok('no floater anywhere writes the dead `txt` key', () => {
  const sources = ['src/space/surfaceWorld.js', 'src/space/surfaceDrive.js'].map(read);
  return sources.every((src) => !/\btxt:/.test(src));
});

ok('every floater source writes the key drawFloater reads', () => {
  const fl = read('src/space/combatFloaters.js');
  const m = /f\.(text|txt)/.exec(fl);
  if (!m) return false;
  const key = m[1];
  // no push into floaters may use the other spelling
  const pushes = world.match(/floaters\.push\(\{[\s\S]*?\}\)/g) || [];
  if (!pushes.length) return false;
  return pushes.every((p) => new RegExp('(^|[^\\w.])' + key + ':').test(p) || /text: txt/.test(p));
});

ok('wreckFloater specifically writes text, not txt', () => {
  const i = world.indexOf('export function wreckFloater');
  const body = world.slice(i, i + 420);
  return /text: txt,/.test(body) && !/\n\s*txt,/.test(body);
});

console.log(`morph-livery: ${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
