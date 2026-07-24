// ── CREW PORTRAITS IN THE MENU UI ────────────────────────────────────────────
// Mac (2026-07-24): "ensure the crew portraits are correctly being used in the
// menu UI." They were not, in three separate silent ways, and each one is a
// law here so it cannot come back:
//
//   1. shipPanel reads `entry.portrait`; its controller wrote `img: null`. The
//      names never matched, so the real-portrait branch was UNREACHABLE code
//      and every slot drew the generic silhouette.
//   2. `setStationPortraits` was exported and NEVER CALLED in src, so the
//      station's portraitFor returned null for every starfarer, forever.
//   3. ship crew records carry no starfarer link at all -- vesselCrew spawns
//      POSITIONAL records -- so `k.callsign` never existed and every stored
//      slot's label rendered as an empty string.
//
// The cure is one generator both menus share, so a face cannot differ between
// the ship panel and the station for the same person.
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { stripCode } from '../lib/harness.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (p) => stripCode(readFileSync(join(root, p), 'utf8'));

let pass = 0,
  fail = 0;
function ok(name, fn) {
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
}

const gen = read('src/ui/crewPortrait.js');
const shipC = read('src/ui/shipPanelController.js');
const shipV = read('src/ui/shipPanel.js');
const statC = read('src/ui/stationPanelController.js');
const boot = read('src/game/startRuntime.js');

// ── 1. the key the painter actually reads ───────────────────────────────────
ok('the panel reads entry.portrait, and the controller supplies THAT key', () => {
  const reads = /entry\.portrait/.test(shipV);
  const writes = /portrait: crewPortrait\(/.test(shipC);
  return reads && writes;
});

ok('the dead `img:` key is gone from the portrait payload', () => !/\bimg: null\b/.test(shipC));

// ── 2. ship crew are CREW, not starfarers ───────────────────────────────────
// The first fix read faces AND callsigns from game.crew.starfarers[i]. That
// roster holds ONE starfarer (the stargaze pick) while this.crew holds one
// record per work-seat -- so seat 0 got a face, every other seat got null, and
// the numeric callsign the constructor assigns ('01', '02', ...) was
// overwritten with an empty string. It broke working labels to add faces that
// could not exist.
ok(
  'the callsign is the crew record OWN, restored after the regression',
  () => /callsign: k\.callsign/.test(shipC) && !/sf\.callsign \|\| sf\.name/.test(shipC),
);

ok(
  'the ship panel does NOT read the starfarer roster for seat faces',
  () => !/crew\.starfarers/.test(shipC),
);

ok('a null subject degrades to the silhouette, never throws', () =>
  /if \(!sf\) return null;/.test(gen),
);

// ── 3. the station is wired at last ─────────────────────────────────────────
ok('the station generates a portrait when no host set is wired', () =>
  /if \(!_portraits\) return crewPortrait\(sfOrId\);/.test(statC),
);

ok('the station passes the starfarer, not a bare id', () => /portraitFor\(list\[i\]\)/.test(statC));

ok('a host-supplied portrait set still wins when one is wired', () =>
  /const id = sfOrId && typeof sfOrId === 'object' \? sfOrId\.id : sfOrId;/.test(statC),
);

// ── the portraits are BAKED ART, not generated ──────────────────────────────
// Mac: "we have portraits for this." 69 baked amber PNGs live in
// public/portrait-amber/ and prototypes/ship-panel.html has drawn the strip
// from them all along. The [[Station Arc]] retro records a PRIOR session
// making this exact mistake -- "there are no baked portraits" -- from trusting
// the code comment "portraits aren't authored yet" instead of the directory.
// It was then repeated. These asserts make the directory the authority.
import { readdirSync, existsSync } from 'node:fs';

ok('the baked portrait pool exists and is populated', () => {
  const d = join(root, 'public/portrait-amber');
  if (!existsSync(d)) return false;
  return readdirSync(d).filter((f) => f.endsWith('.png')).length >= 60;
});

ok('the pool carries an index the runtime can fetch', () => {
  const f = join(root, 'public/portrait-amber/index.json');
  if (!existsSync(f)) return false;
  const m = JSON.parse(readFileSync(f, 'utf8'));
  const disk = readdirSync(join(root, 'public/portrait-amber')).filter((x) => x.endsWith('.png'));
  return Array.isArray(m.files) && m.files.length === disk.length;
});

ok('the portrait module LOADS the baked pool; it does not draw a figure', () => {
  return (
    /portrait-amber/.test(gen) &&
    !/buildFigure/.test(gen) &&
    !/renderRoverSprite/.test(gen) &&
    !/crew-rig/.test(gen)
  );
});

ok('the pick is keyed by callsign, the prototype rule', () => {
  const proto = read('prototypes/ship-panel.html');
  // same stable hash-into-pool the prototype uses, so a person keeps a face
  return /function poolPick\(key\)/.test(gen) && /16777619/.test(gen) && /16777619/.test(proto);
});

ok('the ship panel asks by callsign', () => /portrait: crewPortrait\(k\.callsign\)/.test(shipC));

ok('the loader is runtime, never a Vite glob (node tests import the consumers)', () => {
  return !/import\.meta\.glob/.test(gen) && /fetch\(base \+ '\/index\.json'\)/.test(gen);
});

ok('an unloaded pool returns null so the slot draws its silhouette', () =>
  /if \(!POOL\.urls\.length\) return null;/.test(gen),
);

ok('the bake script writes to the pool the game reads', () => {
  const bake = readFileSync(join(root, 'test-harness/bake-amber-portrait.py'), 'utf8');
  return /public\/portrait-amber/.test(bake) && !/prototypes\/portrait-amber/.test(bake);
});

ok('the prototype reads the same one copy of the art', () => {
  const proto = read('prototypes/ship-panel.html');
  return /\.\.\/public\/portrait-amber\/\*\.png/.test(proto);
});

console.log(`crew-portraits: ${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
