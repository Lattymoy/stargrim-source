// CAVERN NAMES + THE HUD READOUT (Mac 2026-07-23: improve the cavern UI, give each cavern a
// unique procedural name).
//
// Before this the HUD showed the BIOME's name, so every cave under an ice world was
// "Frostbound" and the twentieth read exactly like the first; the right-hand meter was a
// hazard readout passed `null`, rendering a meaningless SAFE/0-pip gauge underground.
import { readFileSync } from 'node:fs';
import { harness, stripCode, allOf } from '../lib/harness.mjs';
import { cavernName, cavernDesignation, cavernTitle } from '../../src/dungeon/cavernNames.js';

const t = harness('cavern-names');

const TREATS = ['lava', 'ice', 'moss', 'rock'];

t.ok('a name is deterministic: the same cave is the same name on every visit', () =>
  allOf(TREATS, (tr) => cavernName(4242, { treat: tr }) === cavernName(4242, { treat: tr })),
);

t.ok('the designation IS the seed, so it is unique by construction', () => {
  const seen = new Set();
  for (let i = 0; i < 5000; i++) seen.add(cavernDesignation(i * 7919));
  return seen.size === 5000 && cavernDesignation(0) === 'PCG-0';
});

t.ok('the vocabulary is biome-flavoured: a lava cave never wears an ice word', () => {
  const lava = [];
  const ice = [];
  for (let i = 0; i < 400; i++) {
    lava.push(cavernName(i * 2654435761, { treat: 'lava' }));
    ice.push(cavernName(i * 2654435761, { treat: 'ice' }));
  }
  const iceWords = ['RIME', 'GLACIER', 'CREVASSE', 'FROSTBOUND', 'SNOWMELT'];
  const lavaWords = ['CINDER', 'MAGMA', 'FUMAROLE', 'CRUCIBLE', 'SLAG'];
  return (
    !lava.some((n) => iceWords.some((w) => n.includes(w))) &&
    !ice.some((n) => lavaWords.some((w) => n.includes(w)))
  );
});

t.ok('a station reads as wreckage, not geology', () => {
  const n = [];
  for (let i = 0; i < 200; i++) n.push(cavernName(i * 7919, { type: 'STATION' }));
  const geology = ['GRANITE', 'MAGMA', 'MOSS', 'GLACIER'];
  return (
    n.some((x) => /RUSTED|DERELICT|CONDUIT|GANTRY|HULK/.test(x)) &&
    !n.some((x) => geology.some((g) => x.includes(g)))
  );
});

// The name is allowed to repeat -- uniqueness is the designation's job -- but the space has
// to be big enough that a run does not feel like a generator with four words. This asserts
// the measured floor rather than a hope: ~15.8k names per biome at the time of writing.
t.ok('the name space is wide: >12k distinct names per biome', () => {
  const seen = new Set();
  for (let i = 0; i < 120000; i++) seen.add(cavernName((i * 2654435761) >>> 0, { treat: 'rock' }));
  return seen.size > 12000;
});

t.ok('no name is malformed: no stray article, comma or double space', () => {
  for (let i = 0; i < 4000; i++) {
    for (const tr of TREATS) {
      const n = cavernName(i * 2654435761, { treat: tr });
      // "LOST THE CHAR SCAR" -- a qualifier bolted ahead of the article -- was the real bug
      if (/^\w+ THE /.test(n)) return false;
      if (n.includes('  ') || n.startsWith(' ') || n.endsWith(' ') || n.endsWith(',')) return false;
    }
  }
  return true;
});

t.ok('cavernTitle carries both halves', () => {
  const ti = cavernTitle(99, { treat: 'rock' });
  return ti.name === cavernName(99, { treat: 'rock' }) && ti.designation === 'PCG-2R';
});

// ── the HUD wiring ───────────────────────────────────────────────────────────────────────
t.ok('the top bar takes a generic READOUT, and the surface still fills it', () => {
  const hud = stripCode(readFileSync('src/ui/surfaceHud.js', 'utf8'));
  const surf = stripCode(readFileSync('src/space/surfaceScene.js', 'utf8'));
  return hud.includes('info.readout || info.hazard') && surf.includes('readout: deriveHazard(');
});

t.ok('the cavern shows its own name and designation, never the biome name alone', () => {
  const sc = stripCode(readFileSync('src/dungeon/cavernScene.js', 'utf8'));
  return (
    sc.includes('this._title = cavernTitle(spec.seed, spec.biome)') &&
    sc.includes('this._title.name') &&
    sc.includes('this._title.designation')
  );
});

t.ok('the dead SAFE/0-pip hazard is gone: the cavern readout is scale + CLEARED', () => {
  const sc = stripCode(readFileSync('src/dungeon/cavernScene.js', 'utf8'));
  return (
    !sc.includes('hazard: null') &&
    sc.includes("label: done ? 'CLEARED'") &&
    sc.includes('CHAMBERS')
  );
});

// AUDIT 2026-07-23, on my own feature the day it shipped: the readout was computed ONCE at
// enter(), but markCleared fires DURING the visit -- so a cavern cleared in front of you kept
// reading "N CHAMBERS" until you left and came back.
t.ok('the CLEARED half of the readout is read live, not cached at entry', () => {
  const sc = stripCode(readFileSync('src/dungeon/cavernScene.js', 'utf8'));
  const fn = sc.indexOf('_cavernReadout()');
  const call = sc.indexOf('readout: this._cavernReadout()');
  return (
    fn > -1 &&
    call > -1 &&
    sc.slice(fn, fn + 420).includes('isCleared(') &&
    !sc.includes('this._readout =')
  );
});

t.done();
