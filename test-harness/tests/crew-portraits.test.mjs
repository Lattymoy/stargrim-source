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

// ── 2. THE SHIP CREW ARE THE STARFARERS (Mac, 2026-07-24) ───────────────────
// SUPERSEDED LAW, deliberately inverted. This section used to assert the
// opposite -- that the panel must NOT read the roster -- because an early fix
// mapped starfarers[i] onto seat i, which broke callsigns and gave faces to
// seats that had no person. That fix was wrong in its WIRING, and the guard
// written against it hardened the wrong model: two populations, one holding
// the seats and the other holding the Proficiency, so the stationed-hand
// multiplier could never be more than decoration.
// Mac's ruling (Figure/Record Unification Arc): there is ONE population. A
// figure exists per living recruited starfarer, the record owns its `seat`,
// and the portrait keys off the record rather than a synthetic callsign.
ok(
  'a figure belongs to a RECORD: the panel reconciles against the roster',
  () => /crew\.starfarers/.test(shipC) && /syncCrewToRoster/.test(shipC),
);

ok(
  'the portrait keys off the starfarer record, falling back to the crew record',
  // 2026-07-25: the fallback is the crew RECORD, which carries sfId, so a seat
  // without a resolved starfarer still keys on the same identity.
  () => /crewPortrait\(sf \|\| k\)/.test(shipC),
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

// Superseded with the section above: the panel asks by RECORD now, and
// crewPortrait's own key ladder (callsign -> id -> seed) still resolves a
// figure that has no record behind it yet.
ok('the ship panel asks by record, and the key ladder still covers a bare figure', () => {
  return (
    // 2026-07-25: the fallback is now the crew RECORD (which carries sfId),
    // not a bare callsign string. The ladder still covers a figure with only a
    // callsign -- that rung simply sits below the id rungs now.
    /crewPortrait\(sf \|\| k\)/.test(shipC) &&
    /sf\.callsign != null/.test(gen) &&
    /sf\.id != null/.test(gen)
  );
});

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

// ── ONE PERSON, ONE FACE, BOTH MENUS (2026-07-25, Mac) ──────────────────────
// Crew ARE starfarers since syncCrewToRoster: every record carries sfId, and
// callsign is now sf.name. So sfId is the one key stable across a rename, a
// reseat and a save -- and it is what the STATION already resolves to when it
// passes a starfarer record. Keying the ship on callsign instead would give the
// same person two different faces in the two menus.
ok('sfId outranks callsign in the portrait key', () => {
  const i = gen.indexOf('const key =');
  const order = gen.slice(i, i + 320);
  return order.indexOf('sfId') > -1 && order.indexOf('sfId') < order.indexOf('callsign');
});

ok('the ship passes the RECORD, never a bare callsign string', () =>
  /portrait: crewPortrait\(sf \|\| k\)/.test(shipC),
);

ok('the station passes the starfarer, whose id is the same key', () =>
  /portraitFor\(list\[i\]\)/.test(statC),
);

console.log(`crew-portraits: ${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
