// Modules live (Grade Arc S5). Every placed module carries a grade; six
// effects come off the ladder through one pure seam, the GALLEY discounts the
// crew economy, the REACTOR rolls free jumps at the one core-spend seam, the
// SENSORS radius drives a pure fog BFS, and the CARGO grade caps the hold at
// its banking door. The seat gap keeps Proficiency at the P1 floor — flagged
// in the seam itself, asserted here so it cannot silently pretend otherwise.
import {
  GRADED_TYPES,
  findModule,
  moduleGrade,
  stationedProf,
  canPlace,
  nextUpgradeCost,
  hydrateModuleGrades,
  hangarSlotsFor,
  quartersCapFor,
  reactorFreeJumpPctFor,
  sensorsRadiusFor,
  cargoSlotsFor,
  galleyDiscountFor,
} from '../../src/vessel/moduleEffects.js';
import { startingShip } from '../../src/vessel/moduleModel.js';
import { discountedWage, settlePayroll, glintPerSystem } from '../../src/starfarer/wages.js';
import { hireFee } from '../../src/ui/stationPanelController.js';
import { hopsWithin } from '../../src/space/map/linkGraph.js';
import { holdAdd, holdSlotsUsed } from '../../src/inventory/hold.js';
import { restoreGame, serializeGame } from '../../src/game/saveGame.js';
import { createGameState } from '../../src/game/gameState.js';
import { ShipPanelController } from '../../src/ui/shipPanelController.js';
import { addStack } from '../../src/inventory/stacks.js';
import { harness } from '../lib/harness.mjs';

import { readFileSync } from 'node:fs';
import { stripCode } from '../lib/harness.mjs';
const ctrlSrc = stripCode(
  readFileSync(new URL('../../src/ui/shipPanelController.js', import.meta.url), 'utf8'),
);
const t = harness('grade-modules');
const ok = t.ok;

const ship = (types) =>
  types.map((tp, i) => ({ type: tp, col: i * 2, row: 3, w: 2, h: 2, grade: 'E' }));
const withGrade = (m, type, g) => {
  findModule(m, type).grade = g;
  return m;
};

// ── the E start + the seam's floors ──
ok('the starting ship is graded E across all four modules', () => {
  return startingShip().every((m) => m.grade === 'E' && GRADED_TYPES.includes(m.type));
});
ok('a module missing its grade reads as the E floor; a missing module reads null', () => {
  const m = [{ type: 'sensors', col: 0, row: 0, w: 2, h: 2 }];
  return moduleGrade(m, 'sensors') === 'E' && moduleGrade(m, 'reactor') === null;
});
ok('THE SEAT GAP holds: stationedProf is the P1 floor everywhere', () => {
  const m = ship(['reactor', 'galley', 'sensors']);
  return GRADED_TYPES.every((tp) => stationedProf(m, tp) === 1);
});

// ── the six effects pin to the ladder ──
ok('hangar: hangarless holds one; the grade curve runs 1..6', () => {
  const m = ship(['hangar']);
  return (
    hangarSlotsFor(null) === 1 &&
    hangarSlotsFor(m) === 1 &&
    hangarSlotsFor(withGrade(m, 'hangar', 'S+')) === 6
  );
});
ok('quarters: quarterless floors at 2; the curve runs 2..10', () => {
  const m = ship(['quarters']);
  return (
    quartersCapFor(null) === 2 &&
    quartersCapFor(m) === 2 &&
    quartersCapFor(withGrade(m, 'quarters', 'S+')) === 10
  );
});
ok('reactor: no module = 0; the free-jump curve runs 0..50', () => {
  const m = ship(['reactor']);
  return (
    reactorFreeJumpPctFor(null) === 0 &&
    reactorFreeJumpPctFor(m) === 0 &&
    reactorFreeJumpPctFor(withGrade(m, 'reactor', 'S+')) === 50
  );
});
ok('sensors: sensorless sees 1 hop; S+ sees the whole galaxy', () => {
  const m = ship(['sensors']);
  return (
    sensorsRadiusFor(null) === 1 &&
    sensorsRadiusFor(m) === 1 &&
    sensorsRadiusFor(withGrade(m, 'sensors', 'S+')) === Infinity
  );
});
ok('cargo: the hold caps 8..32 by the grade', () => {
  const m = ship(['cargo']);
  return (
    cargoSlotsFor(null) === 8 &&
    cargoSlotsFor(m) === 8 &&
    cargoSlotsFor(withGrade(m, 'cargo', 'S+')) === 32
  );
});
ok('galley: no module = 0; the discount runs to 0.40', () => {
  const m = ship(['galley']);
  return (
    galleyDiscountFor(null) === 0 &&
    galleyDiscountFor(m) === 0 &&
    Math.abs(galleyDiscountFor(withGrade(m, 'galley', 'S+')) - 0.4) < 1e-9
  );
});

// ── build-once + the upgrade action ──
ok('build-once: a graded type cannot be placed twice; structural can', () => {
  const m = ship(['reactor']);
  return !canPlace(m, 'reactor') && canPlace(m, 'sensors') && canPlace(m, 'corridor');
});
// Re-anchored (Module Unlock Arc): the climb-and-cap law moved to the ledger.
// `nextUpgradeCost` answers what the next step is and prices it; at S+ there
// is no next step, and a structural type never has one.
ok('the cost ladder climbs one rung at a time and stops dead at S+', () => {
  const a = nextUpgradeCost({ sensors: 'E' }, 'sensors');
  const b = nextUpgradeCost({ sensors: 'S+' }, 'sensors');
  const c = nextUpgradeCost({}, 'corridor');
  const locked = nextUpgradeCost({}, 'sensors');
  return (
    a.grade === 'D' && a.id === 'mat2' && b === null && c === null && locked.grade === 'E'
  );
});
ok('hydrateModuleGrades stamps the E floor onto legacy placements only', () => {
  const m = [
    { type: 'reactor', col: 0, row: 0, w: 2, h: 2 },
    { type: 'sensors', col: 2, row: 0, w: 2, h: 2, grade: 'B' },
    { type: 'corridor', col: 4, row: 0, w: 1, h: 1 },
  ];
  hydrateModuleGrades(m);
  return m[0].grade === 'E' && m[1].grade === 'B' && !('grade' in m[2]);
});
ok('a legacy SAVE hydrates its module grades at the one load seam', () => {
  const g = createGameState(11);
  for (const m of g.ship.modules) delete m.grade;
  const r = restoreGame(serializeGame(g));
  return r.ship.modules.every((m) => m.grade === 'E');
});

// ── the GALLEY discount through the wage math ──
ok('discountedWage keeps the 5-grain and the 5 floor; zero stays zero', () => {
  return (
    discountedWage(40, 0.4) === 25 && discountedWage(15, 0.9) === 5 && discountedWage(0, 0.5) === 0
  );
});
ok('settlePayroll pays the discounted cost (a 40 wage under 0.4 spends 25)', () => {
  const sf = { alive: true, wageGlint: 40, payEvery: 1, lastPaidAt: 0, id: 'x' };
  const s = settlePayroll([sf], 1, 999, 0.4);
  return s.spent === 25 && s.paid.length === 1;
});
ok('glintPerSystem and hireFee both ride the discount', () => {
  const sf = { alive: true, wageGlint: 40, payEvery: 2, id: 'x' };
  return glintPerSystem([sf], 0.4) === 12.5 && hireFee(sf) === 120 && hireFee(sf, 0.4) === 70;
});

// ── the fog BFS ──
ok('hopsWithin walks exactly the radius and includes home', () => {
  const adj = [[1], [0, 2], [1, 3], [2, 4], [3]];
  const r2 = hopsWithin(adj, 0, 2);
  return r2.size === 3 && r2.has(0) && r2.has(2) && !r2.has(3);
});
ok('Infinity reaches the whole component; radius 0 is home alone', () => {
  const adj = [[1], [0, 2], [1], [4], [3]];
  return hopsWithin(adj, 0, Infinity).size === 3 && hopsWithin(adj, 0, 0).size === 1;
});

// ── the hold door ──
ok('the hold refuses a NEW slot past the cap and accepts topping a stack', () => {
  const g = createGameState(12);
  g.ship.cargo = [];
  const cap = cargoSlotsFor(g.ship.modules); // no cargo module: the E floor 8
  for (let i = 0; i < cap; i++) holdAdd(g, 'item' + i, 1);
  const overflow = holdAdd(g, 'newitem', 1);
  const topup = holdAdd(g, 'item0', 5);
  return cap === 8 && holdSlotsUsed(g.ship.cargo) === 8 && overflow === false && topup === true;
});

// ── the FREE upgrade reaches the player (Mac, Q11: free for now) ──
// Re-anchored (Module Unlock Arc, Mac 2026-07-24): upgrades cost RAW
// materials, and the FIRST purchase unlocks a locked type at E rather than
// climbing a placed one. The ledger is the source of truth.
ok('the panel unlocks a locked type at E, then climbs the ladder on raw', () => {
  const g = createGameState(0x77);
  for (const id of ['mat2', 'iso14', 'fo26', 'dex38', 'mint50']) addStack(g.ship.cargo, id, 999);
  const c = new ShipPanelController(g);
  const first = c.upgradeType('reactor');
  let last = first;
  for (let i = 0; i < 12; i++) last = c.upgradeType('reactor');
  return (
    first.ok &&
    first.grade === 'E' &&
    first.unlocked === true &&
    g.ship.unlocks.reactor === 'S+' &&
    last.ok === false &&
    last.reason === 'at-ceiling'
  );
});
ok('an empty hold buys nothing, and takes nothing', () => {
  const g = createGameState(0x79);
  const c = new ShipPanelController(g);
  const r = c.upgradeType('sensors');
  return r.ok === false && r.reason === 'short-materials' && !g.ship.unlocks.sensors;
});
ok('an unplaced or structural type refuses', () => {
  const g = createGameState(0x78);
  const c = new ShipPanelController(g);
  return c.upgradeType('hangar').ok === false && c.upgradeType('corridor').ok === false;
});
ok('the chip enforces BUILD ONCE in source (canPlace gates the drag)', () => {
  return ctrlSrc.includes('canPlace(this.ship, type)');
});

// ── the fog is CONSUMED, not just computed (audit 2026-07-24d) ──
const mapSrc = stripCode(
  readFileSync(new URL('../../src/space/map/galaxyMap.js', import.meta.url), 'utf8'),
);
const sceneSrc2 = stripCode(
  readFileSync(new URL('../../src/space/map/mapScene.js', import.meta.url), 'utf8'),
);
ok('galaxyMap draws through the fog hook in both node passes', () => {
  return (mapSrc.match(/this\.visibleOf\(\)/g) || []).length >= 2;
});
ok('route planning consults the visible set (no targeting into the dark)', () => {
  return sceneSrc2.includes('this._visibleSet()');
});

t.done();
