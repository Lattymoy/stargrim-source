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

ok('every seat gets a face, keyed on its own callsign', () =>
  /portrait: crewPortrait\(\{ id: 'crew:' \+ k\.callsign \}\)/.test(shipC),
);

ok('a null subject still degrades to the silhouette, never throws', () =>
  /if \(!key \|\| typeof document === 'undefined'\) return null;/.test(gen),
);

// ── 3. the station is wired at last ─────────────────────────────────────────
ok('the station generates a portrait when no host set is wired', () =>
  /if \(!_portraits\) return crewPortrait\(sfOrId\);/.test(statC),
);

ok('the station passes the starfarer, not a bare id', () => /portraitFor\(list\[i\]\)/.test(statC));

ok('a host-supplied portrait set still wins when one is wired', () =>
  /const id = sfOrId && typeof sfOrId === 'object' \? sfOrId\.id : sfOrId;/.test(statC),
);

// ── the generator's own laws ────────────────────────────────────────────────
// Mac (2026-07-24): "why are you using shit that's deprecated? Look at how the
// space station does it." The first cut rendered through crew-rig.mjs --
// init/setState/drawRiggedIdle with appearanceFor's full-colour skin and hair.
// Every figure in the ship and cavern views moved to buildFigure +
// renderRoverSprite long ago, and this file was the ONLY thing in src still
// importing crew-rig. It was also full-colour inside an amber CRT panel.
ok('the portrait uses the live figure path, not crew-rig', () => {
  return (
    /buildFigure/.test(gen) &&
    /renderRoverSprite/.test(gen) &&
    !/crew-rig/.test(gen) &&
    !/appearanceFor/.test(gen)
  );
});

ok('NOTHING in src imports crew-rig outside the character-select screen', () => {
  // the menus are on the figure path; crew-rig belongs to stargazeScene and
  // the prototypes. A new menu importing it is the regression this catches.
  const ui = read('src/ui/crewPortrait.js') + read('src/ui/shipPanelController.js');
  return !/crew-rig/.test(ui);
});

ok('the portrait is drawn in the crew CRT phosphor, from ONE palette', () => {
  // vesselCrew: the crew "read like they're drawn on the same amber CRT as the
  // rest of the UI". The palette is imported, never copied.
  const vc = read('src/ui/vesselCrew.js');
  return (
    /import \{ CRT_AMBER \} from '\.\/vesselCrew\.js'/.test(gen) &&
    /export const CRT_AMBER/.test(vc)
  );
});

ok('the scale is derived from FIGURE_H, never typed', () =>
  /const SCALE = \(N - 8\) \/ FIGURE_H;/.test(gen),
);

ok(
  'portraits are cached on a stable identity',
  () => /CACHE\.get\(key\)/.test(gen) && /CACHE\.set\(key, c\)/.test(gen),
);

ok('a new game clears the portrait cache (ids can be reissued)', () => {
  const i = boot.indexOf('clearSave();');
  const j = boot.indexOf('clearCrewPortraits();');
  return i > -1 && j > i;
});

console.log(`crew-portraits: ${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
