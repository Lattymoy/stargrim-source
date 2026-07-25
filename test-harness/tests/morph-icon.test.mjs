// THE MORPH ICON + THE LIVE CARGO SLOT (Mac 2026-07-23: "proper icons... reflecting the
// morph design in bot form. With the ability to morph by tapping a button.")
//
// The icon module is the FOURTH consumer of the dims-less spec, so the suite proves the
// starter through all three forms before anything else: [[Critical Rules]] says treat every
// new consumer as a fourth until proven otherwise, and this one gets proven at birth.
import { readFileSync } from 'node:fs';
import { harness, stripCode } from '../lib/harness.mjs';
import { morphIconFaces, ICON_FORMS } from '../../src/ui/morphIcon.js';
import { CargoPanelController } from '../../src/ui/cargoPanelController.js';
import { createGameState } from '../../src/game/gameState.js';
import { starterSpec, generateMorphSpec } from '../../src/morph/morphgen.js';

const t = harness('morph-icon');

t.ok(
  'the dims-less STARTER builds in all three forms without touching the throwing builder',
  () => {
    const st = starterSpec();
    return ICON_FORMS.every((f) => morphIconFaces(st, f).length > 0);
  },
);

t.ok('a rolled spec builds in all three forms, and its buggy is the PROC machine', () => {
  const ro = generateMorphSpec(0xbeef);
  const buggyFaces = morphIconFaces(ro, 'buggy').length;
  const authored = morphIconFaces(starterSpec(), 'buggy').length;
  return ICON_FORMS.every((f) => morphIconFaces(ro, f).length > 0) && buggyFaces !== authored;
});

t.ok('the buggy form routes on geometry, per the dims-less law', () => {
  const src = stripCode(readFileSync('src/ui/morphIcon.js', 'utf8'));
  return src.includes('b.buggy && b.buggy.family') && src.includes('buildRover(PAL)');
});

t.ok('the cargo slot carries the equipped machine, named, in BOT form by default', () => {
  const g = createGameState(0x1234);
  const c = new CargoPanelController(g);
  const m = c._morphSlot();
  return m.name === 'MORPHER' && m.form === 'bot' && !!m.spec && m.sub.includes('TAP TO MORPH');
});

t.ok('tapping morphs the icon: bot -> buggy -> ship -> bot', () => {
  const c = new CargoPanelController(createGameState(0x1234));
  return (
    c.cycleMorphForm() === 'buggy' && c.cycleMorphForm() === 'ship' && c.cycleMorphForm() === 'bot'
  );
});

t.ok('the pointer route sends a MORPH-slot tap to the cycle, ahead of the item filter', () => {
  const src = stripCode(readFileSync('src/ui/cargoPanelController.js', 'utf8'));
  const morphHit = src.indexOf("hit.key === 'morph'");
  const itemFilter = src.indexOf("hit.key.indexOf('item:')");
  return (
    morphHit > -1 &&
    itemFilter > -1 &&
    morphHit < itemFilter &&
    src.includes('this.cycleMorphForm()')
  );
});

t.ok('an empty roster degrades to the old stub shape rather than throwing', () => {
  const g = createGameState(0x1234);
  g.morphs = { slots: [], equipped: -1 };
  const m = new CargoPanelController(g)._morphSlot();
  return m.name === 'MORPH' && m.spec === null;
});

// ── the deck-walk rides the post (Mac: keep it, wire it) ─────────────────────────────────
import { makeCrewFigure, placeCrew, storeCrew, stepCrew } from '../../src/ui/vesselCrew.js';
import { startingShip } from '../../src/vessel/moduleModel.js';

t.ok('a PLACED hangar worker patrols the two consoles; moving off clears the patrol', () => {
  // the starting vessel is COMMAND alone now (Module Unlock Arc), so the
  // hangar's index is the one this leg walks to -- named, not counted
  const ship = startingShip();
  ship.push({ type: 'hangar', col: 0, row: 2, w: 6, h: 6 });
  const hangarIdx = ship.findIndex((m) => m.type === 'hangar');
  // Re-anchored (Unification Arc S1): a figure belongs to a RECORD and takes
  // its post through placeCrew -- the per-seat spawner retired with the
  // two-population model.
  const k = makeCrewFigure({ id: 'sf_test', name: 'Test' });
  placeCrew(k, ship, 0);
  storeCrew(k);
  placeCrew(k, ship, hangarIdx);
  const hasPatrol = Array.isArray(k.stations) && k.stations.length === 2;
  stepCrew([k], (k.dwell || 0) + 0.1);
  const walks = k.state === 'walk' && k.si === 1;
  placeCrew(k, ship, 0);
  const cleared = k.stations === null;
  placeCrew(k, ship, hangarIdx);
  storeCrew(k);
  return hasPatrol && walks && cleared && k.stations === null;
});

t.done();
