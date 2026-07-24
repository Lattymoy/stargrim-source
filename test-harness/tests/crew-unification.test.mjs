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
import { harness } from '../lib/harness.mjs';

const t = harness('crew-unification');
const ok = t.ok;

const rig = (n = 2) => {
  const g = createGameState(0x1234);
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
  return fresh.crew.length === 1 && !fresh.crew[0].stored && fresh.ship[fresh.crew[0].home].type === 'engine';
});

ok('the seat is TYPE-keyed, so it survives module re-indexing', () => {
  const { g } = rig(1);
  g.crew.starfarers[0].seat = 'command';
  // drop the first module: every index shifts, the type does not
  g.ship.modules.shift();
  const c = new ShipPanelController(g);
  return c.ship[c.crew[0].home].type === 'command';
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

t.done();
