// THE MODULE UNLOCK LADDER (Mac, 2026-07-24). Every module is always in the
// palette; a locked chip carries no grade and cannot be dragged. The FIRST
// purchase unlocks it at E -- which makes the chip draggable, it does NOT
// place it; the player still chooses where it goes. Costs are RAW materials,
// never refined: refined feeds the weapon forge, raw feeds the ship.
import {
  MODULE_UPGRADE_COST,
  nextUpgradeCost,
  isUnlocked,
  unlockedGrade,
  hydrateUnlocks,
} from '../../src/vessel/moduleEffects.js';
import { startingShip } from '../../src/vessel/moduleModel.js';
import { ShipPanelController } from '../../src/ui/shipPanelController.js';
import { createGameState } from '../../src/game/gameState.js';
import { serializeGame, restoreGame } from '../../src/game/saveGame.js';
import { addStack, countStack } from '../../src/inventory/stacks.js';
import { LADDER } from '../../src/grade/ladder.js';
import { harness } from '../lib/harness.mjs';

const t = harness('module-unlock');
const ok = t.ok;
const rich = (seed = 1) => {
  const g = createGameState(seed);
  for (const id of ['mat2', 'iso14', 'fo26', 'dex38', 'mint50']) addStack(g.ship.cargo, id, 999);
  return g;
};

ok('a run begins with COMMAND alone, owned at E', () => {
  const g = createGameState(1);
  return (
    startingShip().map((m) => m.type).join(',') === 'command' &&
    g.ship.unlocks.command === 'E' &&
    Object.keys(g.ship.unlocks).length === 1
  );
});

ok('every graded type has a cost for every rung, and none of them is refined', () => {
  const refined = ['mat2r', 'iso14r', 'fo26r', 'dex38r', 'mint50r'];
  return (
    LADDER.every((g) => !!MODULE_UPGRADE_COST[g]) &&
    Object.values(MODULE_UPGRADE_COST).every((c) => !refined.includes(c.id) && c.qty > 0)
  );
});

ok('a locked type prices the UNLOCK; an owned one prices the next rung', () => {
  const locked = nextUpgradeCost({}, 'hangar');
  const owned = nextUpgradeCost({ hangar: 'C' }, 'hangar');
  return locked.grade === 'E' && locked.qty === 8 && owned.grade === 'B' && owned.id === 'iso14';
});

ok('the first purchase UNLOCKS at E and spends the raw', () => {
  const g = rich(2);
  const c = new ShipPanelController(g);
  const before = countStack(g.ship.cargo, 'mat2');
  const r = c.upgradeType('hangar');
  return (
    r.ok &&
    r.unlocked === true &&
    r.grade === 'E' &&
    unlockedGrade(g.ship.unlocks, 'hangar') === 'E' &&
    countStack(g.ship.cargo, 'mat2') === before - 8
  );
});

ok('unlocking does NOT place the module -- it makes the chip draggable', () => {
  const g = rich(3);
  const c = new ShipPanelController(g);
  c.upgradeType('hangar');
  return g.ship.modules.every((m) => m.type !== 'hangar') && isUnlocked(g.ship.unlocks, 'hangar');
});

ok('a short hold buys nothing and takes nothing', () => {
  const g = createGameState(4);
  addStack(g.ship.cargo, 'mat2', 7); // one short of the unlock
  const c = new ShipPanelController(g);
  const r = c.upgradeType('hangar');
  return (
    r.ok === false &&
    r.reason === 'short-materials' &&
    countStack(g.ship.cargo, 'mat2') === 7 &&
    !isUnlocked(g.ship.unlocks, 'hangar')
  );
});

ok('the whole climb E..S+ costs the table exactly, and stops at the ceiling', () => {
  const g = rich(5);
  const c = new ShipPanelController(g);
  const spend = { mat2: 0, iso14: 0, fo26: 0, dex38: 0, mint50: 0 };
  for (const id of Object.keys(spend)) spend[id] = countStack(g.ship.cargo, id);
  let last = null;
  for (let i = 0; i < 10; i++) last = c.upgradeType('cargo');
  const used = {};
  for (const id of Object.keys(spend)) used[id] = spend[id] - countStack(g.ship.cargo, id);
  return (
    g.ship.unlocks.cargo === 'S+' &&
    last.ok === false &&
    last.reason === 'at-ceiling' &&
    used.mat2 === 33 && // 8 unlock + 10 + 15
    used.iso14 === 12 &&
    used.fo26 === 12 &&
    used.dex38 === 12 &&
    used.mint50 === 12
  );
});

ok('a PLACED module wears the grade its ledger entry buys', () => {
  const g = rich(6);
  const c = new ShipPanelController(g);
  c.upgradeType('sensors');
  g.ship.modules.push({ type: 'sensors', col: 0, row: 0, w: 2, h: 2, grade: 'E' });
  c.upgradeType('sensors');
  return g.ship.modules.find((m) => m.type === 'sensors').grade === 'D';
});

ok('the ledger survives the save round trip', () => {
  const g = rich(7);
  new ShipPanelController(g).upgradeType('galley');
  const back = restoreGame(serializeGame(g));
  return back.ship.unlocks.galley === 'E' && back.ship.unlocks.command === 'E';
});

ok('a legacy save rebuilds its ledger from what is already placed', () => {
  const mods = [
    { type: 'command', col: 9, row: 3, w: 2, h: 2, grade: 'E' },
    { type: 'hangar', col: 0, row: 0, w: 6, h: 6, grade: 'B' },
  ];
  const u = hydrateUnlocks(undefined, mods);
  return u.hangar === 'B' && u.command === 'E';
});

// ── S2: THE STARTING CREW ─────────────────────────────────────────────────
ok('a run begins with ONE crew member, stationed at COMMAND', () => {
  const g = createGameState(0xabc);
  const sf = g.crew.starfarers[0];
  return (
    g.crew.starfarers.length === 1 &&
    sf.seat === 'command' &&
    g.crew.activeId === sf.id &&
    sf.alive === true
  );
});

ok('the starter is RANDOM per run, and floored at E by THE E START', () => {
  const a = createGameState(0x111).crew.starfarers[0];
  const b = createGameState(0x222).crew.starfarers[0];
  return a.name !== b.name && a.grade === 'E' && a.weapon.grade === 'E';
});

ok('the panel stands them at COMMAND without being told', () => {
  const g = createGameState(0xabc);
  const c = new ShipPanelController(g);
  return (
    c.crew.length === 1 && !c.crew[0].stored && c.ship[c.crew[0].home].type === 'command'
  );
});

ok('the seeded crew survives the save round trip, seat and all', () => {
  const g = createGameState(0xabc);
  const back = restoreGame(serializeGame(g));
  return back.crew.starfarers.length === 1 && back.crew.starfarers[0].seat === 'command';
});

t.done();
