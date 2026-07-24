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
  const writes = /portrait: crewPortrait\(sf\)/.test(shipC);
  return reads && writes;
});

ok('the dead `img:` key is gone from the portrait payload', () => !/\bimg: null\b/.test(shipC));

// ── 2. the crew are linked to real starfarers ───────────────────────────────
ok('the ship crew link to the roster, so a portrait has someone to be', () =>
  /this\._game\.crew\.starfarers/.test(shipC),
);

ok('the callsign comes from the starfarer, never the positional record', () => {
  // k.callsign never existed on a vesselCrew record; sf.callsign does
  return /sf\.callsign \|\| sf\.name/.test(shipC) && !/callsign: k\.callsign/.test(shipC);
});

ok('a seat with no starfarer degrades to the silhouette, never throws', () => {
  // sfs[i] || null, and crewPortrait returns null for a null subject
  return (
    /sfs\[i\] \|\| null/.test(shipC) &&
    /if \(!key \|\| typeof document === 'undefined'\) return null;/.test(gen)
  );
});

// ── 3. the station is wired at last ─────────────────────────────────────────
ok('the station generates a portrait when no host set is wired', () =>
  /if \(!_portraits\) return crewPortrait\(sfOrId\);/.test(statC),
);

ok('the station passes the starfarer, not a bare id', () => /portraitFor\(list\[i\]\)/.test(statC));

ok('a host-supplied portrait set still wins when one is wired', () =>
  /const id = sfOrId && typeof sfOrId === 'object' \? sfOrId\.id : sfOrId;/.test(statC),
);

// ── the generator's own laws ────────────────────────────────────────────────
ok(
  'a portrait IS the crew member: same rig, same appearanceFor',
  () => /appearanceFor/.test(gen) && /drawRiggedIdle/.test(gen) && /setPalette/.test(gen),
);

ok(
  'portraits are cached, because the rig palette is global and mutated',
  () => /CACHE\.get\(key\)/.test(gen) && /CACHE\.set\(key, c\)/.test(gen),
);

ok(
  'the cache is keyed on a STABLE identity, not on array position',
  () => /sf\.id !== undefined/.test(gen) && /'s' \+ sf\.seed/.test(gen),
);

ok('a new game clears the portrait cache (ids can be reissued)', () => {
  const i = boot.indexOf('clearSave();');
  const j = boot.indexOf('clearCrewPortraits();');
  return i > -1 && j > i;
});

console.log(`crew-portraits: ${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
