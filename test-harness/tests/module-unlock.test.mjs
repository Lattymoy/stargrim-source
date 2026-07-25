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
import { MODULES } from '../../src/vessel/moduleModel.js';
import { moduleGrade, hangarSlotsFor, syncPlacedGrades } from '../../src/vessel/moduleEffects.js';
import { createGameState } from '../../src/game/gameState.js';
import { serializeGame, restoreGame } from '../../src/game/saveGame.js';
import { addStack, countStack } from '../../src/inventory/stacks.js';
import { LADDER } from '../../src/grade/ladder.js';
import { readFileSync } from 'node:fs';
import { harness, stripCode } from '../lib/harness.mjs';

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

// ── S3: THE CHIP SURFACE ──────────────────────────────────────────────────
const panelSrc = stripCode(
  readFileSync(new URL('../../src/ui/shipPanel.js', import.meta.url), 'utf8'),
);
ok('the popup is PAINTED, and as an overlay -- never replacing the strip', () => {
  // Regression guard (S3): the popup line first landed BETWEEN an if and its
  // else, so it hijacked the strip's branch -- the crew vanished behind it.
  const call = /if \(opts\.info\) drawModuleInfo\(ctx, L, opts\.info\);/.test(panelSrc);
  const strip = /if \(tab === 'BUILD'\) drawBuildPalette\([^)]*\);\s*else drawPortraitStrip\(/.test(
    panelSrc,
  );
  return call && strip && /function drawModuleInfo\(/.test(panelSrc);
});

ok('the chip draws the REAL room interior, not a letter', () => {
  return (
    /drawRoomInterior\(ctx, type, ix, top, chipW, chipH/.test(panelSrc) &&
    !/String\(placedM\.grade/.test(panelSrc)
  );
});

ok('the grade sits TOP-LEFT on its own plate; a locked chip shows its price', () => {
  return (
    /drawText\(ctx, String\(owned\), ix \+ 3, top \+ 3/.test(panelSrc) &&
    /cost\.qty \+ ' ' \+ String\(cost\.id\)/.test(panelSrc)
  );
});

ok('the painter is fed the ledger and the live price of every next step', () => {
  const g = rich(20);
  const c = new ShipPanelController(g);
  c.open();
  c.tab = 'BUILD';
  c.render(stubCtx(), 320, 200, {});
  return c.opts.unlocks.command === 'E' && c.opts.nextCost.hangar.qty === 8;
});

ok('the TAP PATH itself: two quick chip taps open the popup, one buys', () => {
  // The controller reads the palette's geometry off opts.layout, so the rig
  // supplies it directly. This drives the REAL pointer path -- _paletteChip,
  // the pending tap, the double-tap window -- rather than calling openInfo.
  const g = rich(24);
  const c = new ShipPanelController(g);
  c.open();
  c.tab = 'BUILD';
  c._progress = 1;
  const chipIdx = Object.keys(MODULES).indexOf('hangar');
  const pl = { x: 0, y: 0, w: 400, h: 40, padX: 0, pitch: 20, chipW: 18, scroll: 0, count: 20 };
  c.opts.layout = { palette: pl, panelTop: 0, panelTopFull: 0 };
  const cx = chipIdx * pl.pitch + pl.chipW / 2;
  const tap = () => {
    c.pointerDown(cx, 10);
    c.pointerUp();
  };
  tap(); // the first tap BUYS the unlock
  const bought = c._unlocks().hangar === 'E';
  const noPopupYet = c.info === null;
  tap(); // the second, inside the window, OPENS the popup
  return bought && noPopupYet && !!c.info && c.info.type === 'hangar';
});

ok('two taps FAR APART are two purchases, not a popup', () => {
  const g = rich(25);
  const c = new ShipPanelController(g);
  c.open();
  c.tab = 'BUILD';
  c._progress = 1;
  const chipIdx = Object.keys(MODULES).indexOf('hangar');
  const pl = { x: 0, y: 0, w: 400, h: 40, padX: 0, pitch: 20, chipW: 18, scroll: 0, count: 20 };
  c.opts.layout = { palette: pl, panelTop: 0, panelTopFull: 0 };
  const cx = chipIdx * pl.pitch + pl.chipW / 2;
  c.pointerDown(cx, 10);
  c.pointerUp();
  c._t += 5; // well past the double-tap window
  c.pointerDown(cx, 10);
  c.pointerUp();
  return c.info === null && c._unlocks().hangar === 'D';
});

ok('DOUBLE tap opens the info popup; a single tap still buys', () => {
  const g = rich(21);
  const c = new ShipPanelController(g);
  const info = c.openInfo('reactor');
  return (
    info.name === 'REACTOR' &&
    info.grade === null &&
    info.next.grade === 'E' &&
    info.placed === false &&
    c.info === info
  );
});

ok('the popup reports what this run owns and whether anybody works it', () => {
  const g = rich(22);
  const c = new ShipPanelController(g);
  c.upgradeType('command'); // E -> D on the owned COMMAND
  const info = c.openInfo('command');
  return (
    info.grade === 'D' && info.placed === true && info.seated === true && info.next.grade === 'C'
  );
});

ok('any tap dismisses the popup rather than trapping the player', () => {
  const g = rich(23);
  const c = new ShipPanelController(g);
  c.open();
  c.render(stubCtx(), 320, 200, {});
  c.openInfo('galley');
  c.pointerDown(5, 5);
  return c.info === null;
});

// ── AUDIT 2026-07-24k: the ledger is the truth ────────────────────────────
ok('a module placed AFTER upgrades wears what the run PAID FOR, not the floor', () => {
  const g = rich(30);
  const c = new ShipPanelController(g);
  c.upgradeType('hangar'); // E
  c.upgradeType('hangar'); // D
  c.upgradeType('hangar'); // C
  c.ship.push({
    type: 'hangar',
    col: 0,
    row: 0,
    w: 6,
    h: 6,
    grade: c._unlocks()['hangar'] || 'E',
  });
  return moduleGrade(g.ship.modules, 'hangar') === 'C' && hangarSlotsFor(g.ship.modules) === 2;
});

ok('the placement site reads the LEDGER, not a hardcoded floor', () => {
  const ctrlSrc = stripCode(
    readFileSync(new URL('../../src/ui/shipPanelController.js', import.meta.url), 'utf8'),
  );
  return /grade: this\._unlocks\(\)\[this\.buildDrag\.type\] \|\| 'E'/.test(ctrlSrc);
});

ok('syncPlacedGrades drags any drifted placement back onto the ledger', () => {
  const mods = [{ type: 'hangar', grade: 'E' }, { type: 'command', grade: 'E' }];
  const fixed = syncPlacedGrades({ hangar: 'S', command: 'E' }, mods);
  return fixed === 1 && mods[0].grade === 'S' && mods[1].grade === 'E';
});

ok('a save can never LOAD a module wearing a grade the run does not own', () => {
  const g = rich(31);
  const c = new ShipPanelController(g);
  c.upgradeType('sensors');
  c.upgradeType('sensors'); // owns D
  g.ship.modules.push({ type: 'sensors', col: 0, row: 0, w: 2, h: 2, grade: 'E' }); // drifted
  const back = restoreGame(serializeGame(g));
  return back.ship.modules.find((m) => m.type === 'sensors').grade === 'D';
});

ok('removing a placed module KEEPS the purchase', () => {
  const g = rich(32);
  const c = new ShipPanelController(g);
  c.upgradeType('sensors');
  c.upgradeType('sensors');
  c.ship.push({ type: 'sensors', col: 0, row: 0, w: 2, h: 2, grade: 'D' });
  c.ship.splice(
    c.ship.findIndex((m) => m.type === 'sensors'),
    1,
  );
  return g.ship.unlocks.sensors === 'D';
});

ok('a STRUCTURAL chip is never locked, graded or priced', () => {
  const g = rich(33);
  const c = new ShipPanelController(g);
  const info = c.openInfo('corridor');
  const panel = stripCode(
    readFileSync(new URL('../../src/ui/shipPanel.js', import.meta.url), 'utf8'),
  );
  return (
    info.structural === true &&
    info.grade === null &&
    info.next === null &&
    /info\.structural\s*\?/.test(panel) &&
    c.openInfo('reactor').structural === false
  );
});

// ── DOUBLE-TAP ON THE SHIP ITSELF (Mac) ───────────────────────────────────
// The grid rig supplies the console geometry the controller hit-tests with,
// the same way the palette leg does, so these drive the REAL pointer path.
const gridRig = (seed) => {
  const g = rich(seed);
  const c = new ShipPanelController(g);
  c.open();
  c._progress = 1;
  c.tab = 'CREW';
  c.opts.layout = {
    palette: null,
    panelTop: 0,
    panelTopFull: 0,
    baseX: 0,
    baseY: 0,
    cs: 10,
    x0: 0,
    w: 400,
    cvY0: 0,
    cvY1: 400,
  };
  return { g, c };
};
const cellOf = (c, type) => {
  const m = c.ship.find((x) => x.type === type);
  return { x: (m.col + 0.5) * 10, y: (m.row + 0.5) * 10 };
};

ok('double-tapping a PLACED module opens its card', () => {
  const { c } = gridRig(40);
  const p = cellOf(c, 'command');
  c.pointerDown(p.x, p.y);
  const afterFirst = c.info;
  c.pointerDown(p.x, p.y);
  return afterFirst === null && !!c.info && c.info.type === 'command' && c.info.grade === 'E';
});

ok('a single tap does NOT open the card (the gesture is the double)', () => {
  const { c } = gridRig(41);
  const p = cellOf(c, 'command');
  c.pointerDown(p.x, p.y);
  return c.info === null;
});

ok('a feature view still opens on the FIRST tap, and the second swaps it for the card', () => {
  const { g, c } = gridRig(42);
  c.upgradeType('hangar');
  g.ship.modules.push({ type: 'hangar', col: 0, row: 0, w: 6, h: 6, grade: 'E' });
  const p = cellOf(c, 'hangar');
  c.pointerDown(p.x, p.y);
  const opened = c.hangar === true; // no 0.32s delay on the useful gesture
  c.pointerDown(p.x, p.y);
  return opened && c.hangar === false && !!c.info && c.info.type === 'hangar';
});

t.done();
