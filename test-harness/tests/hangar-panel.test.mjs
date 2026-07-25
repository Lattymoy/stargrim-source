// THE HANGAR INTERFACE (S6, Mac 2026-07-23: "add 6 slots to the interface. 5 locked at the
// start. A true design of our first module, the hangar. A crew member must be stationed to
// access the hangar features.")
//
// This is also where equip() finally gets its caller -- shipped with ZERO call sites and
// recorded in [[Vessel Management]] as "no interface to swap morphs". So the suite drives the
// REAL controller against the REAL game constructor, per the Gate Laws entry this session
// wrote: an assertion that builds its own subject proves the constructor, not the system.
import { readFileSync } from 'node:fs';
import { hangarSlotsFor } from '../../src/vessel/moduleEffects.js';
import { harness, stripCode, allOf } from '../lib/harness.mjs';
import { ShipPanelController } from '../../src/ui/shipPanelController.js';
import { createGameState } from '../../src/game/gameState.js';
import { placeCrew } from '../../src/ui/vesselCrew.js';
import { claim, HANGAR_SLOT_MAX, HANGAR_BASE_SLOTS } from '../../src/game/morphRoster.js';
import { generateMorphSpec } from '../../src/morph/morphgen.js';
import { generate } from '../../src/starfarer/generator.js';

const t = harness('hangar-panel');

// Re-anchored (Figure/Record Unification Arc S1): the crew ARE the starfarers,
// so a bay is manned by seating a real recruited record -- a ship with an empty
// roster has nobody to station, which is the point of the law.
const rig = () => {
  const g = createGameState(0x1234);
  g.ship.modules.push({ type: 'hangar', col: 0, row: 2, w: 6, h: 6 });
  g.crew.starfarers.push(generate(4242));
  g.crew.activeId = g.crew.starfarers[0].id;
  const c = new ShipPanelController(g);
  return { g, c, hi: c.ship.findIndex((m) => m.type === 'hangar') };
};

// Re-anchored (Vestige Retirement Arc S3): the COUNT model is gone, so the
// ceiling law rides the GRADE seam -- S+ tops out at the interface's six rows,
// and a hangarless ship still holds exactly the starter.
t.ok(
  'the interface ceiling is six, and the grade curve clamps to it',
  () =>
    HANGAR_SLOT_MAX === 6 &&
    hangarSlotsFor([{ type: 'hangar', grade: 'S+' }]) === 6 &&
    hangarSlotsFor([]) === HANGAR_BASE_SLOTS &&
    hangarSlotsFor(null) === HANGAR_BASE_SLOTS,
);

t.ok('crew start STORED: an unstationed bay is a room, not a service', () => {
  const { c } = rig();
  return c.hangarCrewed() === false && c.hangarTapSlot(0) === false;
});

t.ok('stationing a crew member at the hangar opens the gate', () => {
  const { c, hi } = rig();
  placeCrew(c.crew[0], c.ship, hi);
  return c.hangarCrewed() === true;
});

t.ok('a crewed bay equips a stored morph; the roster is the one that changes', () => {
  const { g, c, hi } = rig();
  placeCrew(c.crew[0], c.ship, hi);
  claim(g.morphs, generateMorphSpec(0xbeef), 2, false);
  c.openHangar();
  const did = c.hangarTapSlot(0);
  return did === true && g.morphs.equipped === 0;
});

t.ok('re-tapping the equipped slot acknowledges without change; locked and empty refuse', () => {
  const { g, c, hi } = rig();
  placeCrew(c.crew[0], c.ship, hi);
  c.openHangar();
  const eq = g.morphs.equipped;
  return (
    c.hangarTapSlot(eq) === false &&
    g.morphs.equipped === eq &&
    c.hangarTapSlot(4) === false &&
    c.hangarTapSlot(-1) === false
  );
});

t.ok('an unmanned bay refuses the same tap a crewed one accepts', () => {
  const { g, c, hi } = rig();
  claim(g.morphs, generateMorphSpec(0xbeef), 2, false);
  c.openHangar();
  const before = c.hangarTapSlot(0); // no crew yet
  placeCrew(c.crew[0], c.ship, hi);
  const after = c.hangarTapSlot(0);
  return before === false && after === true;
});

t.ok('the view dies with its context: tab switch and panel close both clear it', () => {
  const { c } = rig();
  // the first cut forgot to OPEN the panel, so close() early-returned and the assertion
  // failed on its own rig -- the controller must be driven through its real lifecycle
  c.open();
  c.openHangar();
  const a = c.hangar === true;
  c.close();
  const b = c.hangar === false;
  // the tab handler path (source): switching tabs clears the focused room
  const src2 = stripCode(readFileSync('src/ui/shipPanelController.js', 'utf8'));
  const i = src2.indexOf('this.tab = tg;');
  return a && b && i > -1 && src2.slice(i, i + 140).includes('this.hangar = false;');
});

// ── routing + render, at the source seam ─────────────────────────────────────────────────
const src = stripCode(readFileSync('src/ui/shipPanelController.js', 'utf8'));
t.ok('while the view is open it owns every tap, ahead of strip and pickup', () => {
  const hangarGate = src.indexOf('if (this.hangar) {');
  const strip = src.indexOf('if (this._inStrip(bx, by)) {');
  return hangarGate > -1 && strip > -1 && hangarGate < strip;
});
t.ok('the open is a tap on a hangar cell with no crew under the finger', () => {
  // Re-anchored 2026-07-24: the grid tap now routes through a double-tap
  // check first (a second tap opens the module's info card instead), so the
  // hangar's open sits under `type === 'hangar'` rather than the old
  // `this.ship[mi].type === 'hangar'` test.
  const i = src.indexOf("if (type === 'hangar')");
  return i > -1 && src.slice(i, i + 120).includes('this.openHangar()');
});
t.ok(
  'the render hands rects back only while open on the CREW tab',
  () =>
    src.includes("this.hangar && this.tab === 'CREW'") &&
    src.includes('this._hangarRects = renderHangarPanel('),
);
t.ok('the renderer shows all six rows and names the crew rule out loud', () => {
  const hp = stripCode(readFileSync('src/ui/hangarPanel.js', 'utf8'));
  return (
    hp.includes('i < HANGAR_SLOT_MAX') &&
    hp.includes("'LOCKED'") &&
    hp.includes('CREW REQUIRED') &&
    hp.includes("'EQUIPPED'")
  );
});
t.ok('every slot row is a returned hit rect', () => {
  const hp = stripCode(readFileSync('src/ui/hangarPanel.js', 'utf8'));
  return hp.includes('slots.push(r)') && hp.includes('return { back, slots }');
});

t.ok('the six-slot shape a fresh run renders: one filled+equipped, five locked', () => {
  const { g } = rig(); // capacity 2 with the pushed hangar; base run is 1
  const base = createGameState(0x5678);
  const cap = hangarSlotsFor([]); // hangarless: exactly the starter
  const filled = base.morphs.slots.length;
  return (
    filled === 1 && base.morphs.equipped === 0 && cap === 1 && HANGAR_SLOT_MAX - cap === 5 && !!g
  );
});

t.done();
