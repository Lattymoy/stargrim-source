// THE FIGURE/RECORD UNIFICATION (Mac, 2026-07-24). One population: a ship-panel
// figure exists for each LIVING recruited starfarer, the RECORD owns its seat,
// and the seat is the module TYPE (graded modules build once, so the type is
// unique and survives the re-indexing that removing a module does to `home`).
// Before this arc two populations existed -- anonymous per-seat figures holding
// the posts, starfarers holding the Proficiency -- so the stationed-hand
// multiplier could never be more than decoration.
import { ShipPanelController } from '../../src/ui/shipPanelController.js';
import { syncCrewToRoster, makeCrewFigure } from '../../src/ui/vesselCrew.js';
import { createGameState } from '../../src/game/gameState.js';
import { generate } from '../../src/starfarer/generator.js';
import { applySettlement } from '../../src/starfarer/wages.js';
import { advanceTravel } from '../../src/game/travelClock.js';
import { addStack } from '../../src/inventory/stacks.js';
import {
  stationedProf,
  galleyDiscountFor,
  reactorFreeJumpPctFor,
  hangarSlotsFor,
  engineShiftK,
  rollShiftK,
} from '../../src/vessel/moduleEffects.js';
import { gradeValue } from '../../src/grade/ladder.js';
import { cargoSlotsFor } from '../../src/vessel/moduleEffects.js';
import { sanitizeStarfarer, kill } from '../../src/starfarer/generator.js';
import { StationPanelController } from '../../src/ui/stationPanelController.js';
import { quartersCapFor } from '../../src/vessel/moduleEffects.js';
import { readFileSync } from 'node:fs';
import { harness, stripCode } from '../lib/harness.mjs';

// Drawing a SEATED figure builds a cached sprite through
// document.createElement('canvas'), so the panel needs a DOM to paint a
// stationed hand at all. Without this the render only survived because the
// open-ease had not progressed far enough to draw the crew layer -- which made
// these legs depend on REAL elapsed time and flake under load (2026-07-24).
/**
 * Paint as far as a DOM-less canvas allows, then stop. These legs assert what
 * the CONTROLLER hands the painter (opts.portraits), which is built before any
 * pixel is drawn; the painter's own behaviour is covered by source contracts.
 * Swallowing the paint is honest here -- pretending a stub canvas can complete
 * a real render is what let these legs depend on the open-ease and flake.
 */
const renderData = (c, W = 320, H = 200) => {
  try {
    c.render(stubCtx(), W, H, {});
  } catch {
    /* the paint cannot finish without a DOM; the opts are already built */
  }
};

const stubCanvas = () => ({
  width: 0,
  height: 0,
  getContext: () => stubCtx(),
});
if (typeof globalThis.document === 'undefined') {
  globalThis.document = { createElement: () => stubCanvas() };
}

// a canvas stub: the panel only needs the calls to not throw
const stubCtx = () => {
  const noop = () => {};
  return new Proxy(
    {
      canvas: { width: 320, height: 200 },
      measureText: () => ({ width: 10 }),
      createLinearGradient: () => ({ addColorStop: noop }),
      createRadialGradient: () => ({ addColorStop: noop }),
      createPattern: () => null,
      getImageData: () => ({ data: new Uint8ClampedArray(4) }),
    },
    { get: (t, k) => (k in t ? t[k] : noop), set: () => true },
  );
};

const t = harness('crew-unification');
const ok = t.ok;

// A run now begins with COMMAND alone (Module Unlock Arc), so a rig that
// exercises seats builds the posts it needs.
const rig = (n = 2) => {
  const g = createGameState(0x1234);
  // a run now SEEDS one crew member at COMMAND (S2); these legs own the roster
  g.crew.starfarers.length = 0;
  g.crew.activeId = null;
  g.ship.modules.push(
    { type: 'engine', col: 3, row: 3, w: 2, h: 2, grade: 'E' },
    { type: 'reactor', col: 5, row: 3, w: 2, h: 2, grade: 'E' },
    { type: 'quarters', col: 7, row: 3, w: 2, h: 2, grade: 'E' },
  );
  Object.assign(g.ship.unlocks, { engine: 'E', reactor: 'E', quarters: 'E' });
  for (let i = 0; i < n; i++) g.crew.starfarers.push(generate(9000 + i));
  if (n) g.crew.activeId = g.crew.starfarers[0].id;
  return { g, c: new ShipPanelController(g) };
};
const idxOf = (c, type) => c.ship.findIndex((m) => m && m.type === type);

ok('a figure exists per LIVING starfarer -- no roster, no crew', () => {
  return rig(0).c.crew.length === 0 && rig(3).c.crew.length === 3;
});

ok('figures start STORED: a module is worked only if somebody stands there', () => {
  const { c } = rig(2);
  return c.crew.every((k) => k.stored) && c.crew.every((k) => k.home === -1);
});

ok('seating a figure stamps the RECORD, by module TYPE', () => {
  const { g, c } = rig(1);
  c._seat(c.crew[0], idxOf(c, 'reactor'));
  return g.crew.starfarers[0].seat === 'reactor' && c.crew[0].stored === false;
});

ok('unseating clears the record', () => {
  const { g, c } = rig(1);
  c._seat(c.crew[0], idxOf(c, 'reactor'));
  c._unseat(c.crew[0]);
  return g.crew.starfarers[0].seat === null && c.crew[0].stored === true;
});

ok('the seat SURVIVES a rebuild: a fresh panel restores it from the record', () => {
  const { g, c } = rig(1);
  c._seat(c.crew[0], idxOf(c, 'engine'));
  const fresh = new ShipPanelController(g);
  return (
    fresh.crew.length === 1 &&
    !fresh.crew[0].stored &&
    fresh.ship[fresh.crew[0].home].type === 'engine'
  );
});

ok('the seat is TYPE-keyed, so it survives module re-indexing', () => {
  const { g } = rig(1);
  g.crew.starfarers[0].seat = 'quarters';
  const before = g.ship.modules.findIndex((m) => m.type === 'quarters');
  // remove a module BEFORE theirs: every later index shifts, the type does not
  g.ship.modules.splice(
    g.ship.modules.findIndex((m) => m.type === 'engine'),
    1,
  );
  const c = new ShipPanelController(g);
  const after = c.ship.findIndex((m) => m.type === 'quarters');
  return after !== before && c.ship[c.crew[0].home].type === 'quarters';
});

ok('a hire lands on the next sync; a death takes its figure with it', () => {
  const { g, c } = rig(1);
  g.crew.starfarers.push(generate(9100));
  c.syncCrew();
  const afterHire = c.crew.length;
  g.crew.starfarers[0].alive = false;
  c.syncCrew();
  return afterHire === 2 && c.crew.length === 1 && c.crew[0].sfId === g.crew.starfarers[1].id;
});

ok('a seat pointing at a module that is gone stores the figure instead of throwing', () => {
  const { g } = rig(1);
  g.crew.starfarers[0].seat = 'hangar'; // never built
  const c = new ShipPanelController(g);
  return c.crew[0].stored === true;
});

ok('a bare figure still carries the fields the walker steps', () => {
  const k = makeCrewFigure({ id: 'sf_x', name: 'Xi' });
  return k.sfId === 'sf_x' && k.callsign === 'Xi' && k.stored === true && k.home === -1;
});

ok('sync is idempotent: the same figures come back, not copies', () => {
  const { g, c } = rig(2);
  const before = c.crew.slice();
  const after = syncCrewToRoster(c.crew, c.ship, g.crew.starfarers);
  return after.length === 2 && after[0] === before[0] && after[1] === before[1];
});

// ── S2: PROFICIENCY IS LIVE ───────────────────────────────────────────────
// The payoff of the unification: a seated record's Proficiency multiplies the
// percent modules and adds the P5+ step to the integer ones. Before this arc
// every one of these read the P1 floor no matter who stood where.
const seat = (grade, type) => {
  const sf = generate(7777);
  sf.grade = grade;
  sf.prof = gradeValue(grade);
  sf.alive = true;
  sf.seat = type;
  return sf;
};

ok('an empty seat is the P1 floor; a seated hand lends their Proficiency', () => {
  const mods = [{ type: 'galley', grade: 'A' }];
  return (
    stationedProf(mods, 'galley', []) === 1 &&
    stationedProf(mods, 'galley', [seat('S+', 'galley')]) === 7 &&
    // somebody at a DIFFERENT post lends nothing here
    stationedProf(mods, 'galley', [seat('S+', 'reactor')]) === 1
  );
});

ok('an INJURED hand still works their post; a DEAD one does not', () => {
  const mods = [{ type: 'galley', grade: 'A' }];
  const hurt = seat('S', 'galley');
  hurt.injured = { at: 3 };
  const gone = seat('S', 'galley');
  gone.alive = false;
  return stationedProf(mods, 'galley', [hurt]) === 6 && stationedProf(mods, 'galley', [gone]) === 1;
});

ok('a PERCENT module multiplies: the galley discount rises with the hand', () => {
  const mods = [{ type: 'galley', grade: 'A' }];
  const bare = galleyDiscountFor(mods, []);
  const rich = galleyDiscountFor(mods, [seat('S+', 'galley')]);
  return Math.abs(bare - 0.2) < 1e-9 && Math.abs(rich - 0.2 * 1.6) < 1e-9 && rich > bare;
});

ok('the REACTOR free-jump chance rides the hand too', () => {
  const mods = [{ type: 'reactor', grade: 'B' }];
  return reactorFreeJumpPctFor(mods, [seat('S+', 'reactor')]) > reactorFreeJumpPctFor(mods, []);
});

ok('an INTEGER module takes the P5+ STEP, and only at P5+', () => {
  const mods = [{ type: 'hangar', grade: 'C' }]; // C = 2 slots
  const p4 = hangarSlotsFor(mods, [seat('B', 'hangar')]); // prof 4: no step
  const p5 = hangarSlotsFor(mods, [seat('A', 'hangar')]); // prof 5: +1 grade
  return hangarSlotsFor(mods, []) === 2 && p4 === 2 && p5 === 3;
});

ok('the ENGINE tilt is a percent effect: a stationed hand widens the roll', () => {
  const mods = [{ type: 'engine', grade: 'B' }];
  return engineShiftK(mods, [seat('S+', 'engine')]) > engineShiftK(mods, []);
});

ok('rollShiftK feeds the roster through without the caller lifting a finger', () => {
  const { g } = rig(1);
  g.ship.modules.find((m) => m.type === 'engine').grade = 'S+';
  const bare = rollShiftK(g);
  g.crew.starfarers[0].grade = 'S+';
  g.crew.starfarers[0].prof = 7;
  g.crew.starfarers[0].seat = 'engine';
  return rollShiftK(g) > bare;
});

// ── AUDIT 2026-07-24i: the three invariants the unification needed ────────
ok('NO SEAT, NO OPERATOR: a seatless module refuses a hand and earns no step', () => {
  const { g, c } = rig(1);
  g.ship.modules.push({ type: 'cargo', col: 0, row: 6, w: 2, h: 2, grade: 'C' });
  const ci = c.ship.findIndex((m) => m.type === 'cargo');
  const refused = c._seat(c.crew[0], ci) === false;
  // and the drop target refuses it too, so the UI cannot offer what the model forbids
  const noTarget = c._dropTarget({ col: c.ship[ci].col + 0.5, row: c.ship[ci].row + 0.5 }) === -1;
  return refused && noTarget && cargoSlotsFor(g.ship.modules, g.crew.starfarers) === 12;
});

ok('ONE HAND PER POST: seating a second relieves the first', () => {
  const { g, c } = rig(2);
  const ri = idxOf(c, 'reactor');
  c._seat(c.crew[0], ri);
  c._seat(c.crew[1], ri);
  return (
    g.crew.starfarers.filter((sf) => sf.seat === 'reactor').length === 1 &&
    g.crew.starfarers[0].seat === null &&
    c.crew.filter((k) => !k.stored).length === 1
  );
});

ok('a corrupt save with TWO records on one post resolves at the reconcile', () => {
  const { g } = rig(2);
  g.crew.starfarers.forEach((sf) => (sf.seat = 'engine'));
  const c = new ShipPanelController(g);
  return (
    g.crew.starfarers.filter((sf) => sf.seat === 'engine').length === 1 &&
    c.crew.filter((k) => !k.stored).length === 1
  );
});

ok('the DEAD vacate their post: kill clears the seat', () => {
  const sf = generate(555);
  sf.seat = 'reactor';
  kill(sf, { cause: 'audit' });
  return sf.seat === null && sf.alive === false;
});

// ── AUDIT 2026-07-24j: reconciling is not a licence to destroy state ──────
ok('a MISSING post keeps the record intent, and resumes when the module is built', () => {
  const { g } = rig(1);
  g.crew.starfarers[0].seat = 'hangar'; // not built yet
  new ShipPanelController(g);
  const kept = g.crew.starfarers[0].seat === 'hangar';
  g.ship.modules.push({ type: 'hangar', col: 0, row: 2, w: 6, h: 6, grade: 'E' });
  const c = new ShipPanelController(g);
  return kept && !c.crew[0].stored && c.ship[c.crew[0].home].type === 'hangar';
});

ok('a stale seat with no module leaks NO bonus', () => {
  const crew = [{ alive: true, seat: 'galley', prof: 7 }];
  return galleyDiscountFor([], crew) === 0 && hangarSlotsFor([], crew) === 1;
});

ok('a seat pointing at a SEATLESS type is dropped, not honoured', () => {
  const { g } = rig(1);
  g.crew.starfarers[0].seat = 'cargo';
  const c = new ShipPanelController(g);
  return g.crew.starfarers[0].seat === null && c.crew[0].stored === true;
});

ok('the MEDBAY rename follows the RECORD: a legacy hand keeps their post', () => {
  const sf = generate(321);
  sf.seat = 'medbay';
  sanitizeStarfarer(sf);
  return sf.seat === 'workshop';
});

// ── S3: THE SURFACES ──────────────────────────────────────────────────────
const panelSrc = stripCode(
  readFileSync(new URL('../../src/ui/shipPanel.js', import.meta.url), 'utf8'),
);
ok('the strip carries each hand INJURED state through to the renderer', () => {
  const { g, c } = rig(1);
  g.crew.starfarers[0].injured = { at: 2 };
  c.open();
  c._progress = 1; // the ease runs on REAL time; this leg is about the paint
  renderData(c);
  const entry = c.opts.portraits[0];
  // each SURFACE asserted on its own: a coarse "does the word appear"
  // check passed green with the frame severed (audit note, S3), because two
  // other uses kept the string alive.
  const frame = /strokeStyle = entry\.injured \?/.test(panelSrc);
  const weight = /lineWidth = placed \|\| entry\.injured/.test(panelSrc);
  const label = /color: entry\.injured \?/.test(panelSrc);
  return entry.injured === true && frame && weight && label;
});

ok('a healthy hand is not painted hurt', () => {
  const { c } = rig(1);
  c.open();
  c._progress = 1;
  renderData(c);
  return c.opts.portraits[0].injured === false;
});

ok('a placed hand labels its POST, a stored one its NAME', () => {
  const { g, c } = rig(1);
  c.open();
  c._progress = 1;
  c._seat(c.crew[0], idxOf(c, 'engine'));
  renderData(c);
  const placed = c.opts.portraits[0];
  c._unseat(c.crew[0]);
  renderData(c);
  const stored = c.opts.portraits[0];
  return (
    placed.placed === true &&
    stored.placed === false &&
    stored.callsign === g.crew.starfarers[0].name
  );
});

ok('the QUARTERS cap counts LIVING crew: the bunks are the wall', () => {
  const g = createGameState(0x1234);
  g.crew.starfarers.length = 0; // this leg counts its own bunks
  const st = new StationPanelController(g);
  const cap = quartersCapFor(g.ship.modules, g.crew.starfarers);
  for (let i = 0; i < cap; i++) g.crew.starfarers.push(generate(200 + i));
  const full = st._underCap();
  g.crew.starfarers[0].alive = false; // a death frees a bunk
  return cap === 2 && full === false && st._underCap() === true;
});

// ── RESIDUALS RESOLVED (Mac, 2026-07-24) ──────────────────────────────────
ok('a RECORD IS A PERSON: identity survives a payday', () => {
  const g = createGameState(0x71);
  const sf = g.crew.starfarers[0];
  addStack(g.ship.cargo, 'glint', 999);
  g.progress.systemsVisited = 4;
  sf.lastPaidAt = 4;
  sf.seat = 'command';
  const prev = g.location.systemSeed;
  g.location.systemSeed = 9999;
  advanceTravel(g, prev);
  return (
    g.crew.starfarers[0] === sf && // the SAME object, not a stamped clone
    sf.lastPaidAt === 5 &&
    sf.seat === 'command'
  );
});

ok('the slice stays pure where purity buys something: departed leave, active clears', () => {
  const slice = {
    starfarers: [
      { id: 'a', alive: true },
      { id: 'b', alive: true },
    ],
    activeId: 'b',
  };
  const out = applySettlement(slice, { paid: [], departed: [{ id: 'b' }] }, 9);
  return (
    out !== slice &&
    out.starfarers !== slice.starfarers &&
    out.starfarers.length === 1 &&
    out.activeId === null
  );
});

t.done();
