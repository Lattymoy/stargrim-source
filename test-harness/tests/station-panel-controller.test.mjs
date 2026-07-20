// Station panel controller: state and roster moves. The assertions that matter
// are the ones about the panel being DRIVEN -- a controller whose hit-tests never
// fire, or whose pool is empty, would pass a shallow test while the panel does
// nothing on screen.
import { StationPanelController, hireFee } from '../../src/ui/stationPanelController.js';
import { countStack } from '../../src/inventory/stacks.js';
import { layoutStationPanel } from '../../src/ui/stationPanel.js';
import { allOf } from '../lib/harness.mjs';

let pass = 0,
  fail = 0;
const ok = (name, fn) => {
  let r = false;
  try {
    r = fn();
  } catch (e) {
    r = false;
    if (process.env.VERBOSE) console.error(name, e);
  }
  if (r) pass++;
  else {
    fail++;
    console.log('FAIL:', name);
  }
};
// a controller with geometry, without needing a canvas
// A controller with geometry and a purse deep enough that the hire FEE is not
// what is under test. Fee behaviour has its own block below.
const primed = (id = 'st-1') => {
  const c = new StationPanelController();
  c._purse = [{ id: 'glint', qty: 100000 }];
  c.open(id);
  c._progress = 1;
  c._L = layoutStationPanel(430, 600, 1);
  return c;
};

ok('opening seeds a non-empty pool', () => primed().pool.length > 0);
ok('the same station is the same people every visit', () => {
  const a = primed('st-7')
    .pool.map((s) => s.id)
    .join();
  const b = primed('st-7')
    .pool.map((s) => s.id)
    .join();
  return a === b && a.length > 0;
});
ok('different stations have different books', () => {
  const a = primed('st-7')
    .pool.map((s) => s.id)
    .join();
  const b = primed('st-9')
    .pool.map((s) => s.id)
    .join();
  return a !== b;
});
ok('everyone on the books carries both wage factors', () =>
  allOf(
    primed().pool,
    (s) => s.wageGlint >= 15 && s.wageGlint <= 100 && s.payEvery >= 1 && s.payEvery <= 4,
  ),
);

ok('active is false when closed and true once open', () => {
  const c = new StationPanelController();
  const before = c.active;
  c.open('st-1');
  return before === false && c.active === true;
});
ok('closing releases any in-flight drag', () => {
  const c = primed();
  c.pointerDown(200, c._L.strip ? c._L.strip.y + 5 : 500);
  c.close();
  return c._drag === null;
});

// hiring / dismissing
ok('hiring moves the record from the books to the roster', () => {
  const c = primed();
  const n = c.pool.length;
  const id = c.pool[0].id;
  const r = c.hire(id);
  return (
    r && c.pool.length === n - 1 && c.roster.starfarers.length === 1 && c.roster.activeId === id
  );
});
ok('hiring an unknown id changes nothing', () => {
  const c = primed();
  const n = c.pool.length;
  return c.hire('nope') === false && c.pool.length === n;
});
ok('dismissing RETURNS them to the station books, unlike quitting', () => {
  const c = primed();
  const id = c.pool[0].id;
  c.hire(id);
  const n = c.pool.length;
  c.dismiss(id);
  return (
    c.roster.starfarers.length === 0 && c.pool.length === n + 1 && c.pool.some((s) => s.id === id)
  );
});
ok('dismissing the active crew clears the active pointer', () => {
  const c = primed();
  const id = c.pool[0].id;
  c.hire(id);
  c.dismiss(id);
  return c.roster.activeId === null;
});

// input actually lands on the geometry the renderer produced
ok('tapping a bay selects it', () => {
  const c = primed();
  c._L.bays = layoutBays(c._L);
  const b = c._L.bays[2];
  const hit = c.pointerDown(b.x + b.w / 2, b.y + b.h / 2);
  return hit && c.sel === b.id;
});
ok('switching bays resets the selection and scroll', () => {
  const c = primed();
  c.picked = 3;
  c.scroll = 40;
  c._L.bays = layoutBays(c._L);
  c.pointerDown(c._L.bays[1].x + 4, c._L.bays[1].y + 4);
  return c.picked === 0 && c.scroll === 0;
});
ok('a tap below the strip line starts a drag, not a selection', () => {
  const c = primed();
  c._L.strip = { x: c._L.x0, y: c._L.stripY, padX: 12, pitch: 51, maxScroll: 100 };
  const hit = c.pointerDown(200, c._L.stripY + 10);
  return hit && c._drag !== null;
});
ok('dragging the strip scrolls it, and a drag does not select', () => {
  const c = primed();
  c._L.strip = { x: c._L.x0, y: c._L.stripY, padX: 12, pitch: 51, maxScroll: 300 };
  c.pointerDown(300, c._L.stripY + 10);
  c.pointerMove(240);
  const scrolled = c.scroll === 60;
  c.pointerUp(240);
  return scrolled && c.picked === 0;
});

// ── the hire fee ──
const rich = (id = 'st-1', glint = 100000) => {
  const game = {
    crew: { starfarers: [], activeId: null },
    ship: { cargo: [{ id: 'glint', qty: glint }] },
  };
  const c = new StationPanelController(game);
  c.open(id);
  c._progress = 1;
  c._L = layoutStationPanel(430, 600, 1);
  return { c, game };
};

ok('a hire costs glint, taken from the hold', () => {
  const { c, game } = rich();
  const sf = c.pool[0];
  const fee = hireFee(sf);
  const before = countStack(game.ship.cargo, 'glint');
  c.hire(sf.id);
  return fee > 0 && countStack(game.ship.cargo, 'glint') === before - fee;
});
ok('a short purse REFUSES the hire and spends nothing', () => {
  const { c, game } = rich('st-1', 1);
  const sf = c.pool[0];
  const n = c.pool.length;
  const r = c.hire(sf.id);
  return (
    r === false &&
    c.pool.length === n &&
    c.roster.starfarers.length === 0 &&
    countStack(game.ship.cargo, 'glint') === 1
  );
});
ok('the fee tracks the per-system rate, not the raw wage', () => {
  const dear = { wageGlint: 100, payEvery: 4 }; // 25/sys
  const cheap = { wageGlint: 40, payEvery: 1 }; // 40/sys
  return hireFee(cheap) > hireFee(dear);
});
ok('every fee is positive and a round number', () => {
  const { c } = rich();
  return allOf(c.pool, (s) => hireFee(s) >= 5 && hireFee(s) % 5 === 0);
});
ok('canAfford agrees with what hire() will actually do', () => {
  const { c } = rich('st-1', 0);
  const sf = c.pool[0];
  return c.canAfford(sf) === false && c.hire(sf.id) === false;
});

ok('a fresh hire is NOT owed back pay for systems before they joined', () => {
  const game = {
    crew: { starfarers: [], activeId: null },
    ship: { cargo: [{ id: 'glint', qty: 100000 }] },
    progress: { systemsVisited: 40 },
  };
  const c = new StationPanelController(game);
  c.open('st-1');
  const sf = c.pool[0];
  c.hire(sf.id);
  // stamped to NOW, not left null (which counts from zero and bills instantly)
  return game.crew.starfarers[0].lastPaidAt === 40;
});
ok('hiring at system 0 still stamps a real value, not null', () => {
  const game = {
    crew: { starfarers: [], activeId: null },
    ship: { cargo: [{ id: 'glint', qty: 100000 }] },
    progress: { systemsVisited: 0 },
  };
  const c = new StationPanelController(game);
  c.open('st-1');
  c.hire(c.pool[0].id);
  return game.crew.starfarers[0].lastPaidAt === 0;
});

// ── per-station persistence ──
ok('someone hired away is GONE from that station next visit', () => {
  const { c, game } = rich('st-A');
  const id = c.pool[0].id;
  c.hire(id);
  const b = new StationPanelController(game);
  b.open('st-A');
  return !b.pool.some((s) => s.id === id);
});
ok('someone dismissed at a station is THERE next visit', () => {
  const { c, game } = rich('st-A');
  const id = c.pool[0].id;
  c.hire(id);
  c.sel = 'crew';
  c.dismiss(id);
  const b = new StationPanelController(game);
  b.open('st-A');
  return b.pool.some((s) => s.id === id);
});
ok('crew dismissed at one station do NOT appear at another', () => {
  const { c, game } = rich('st-A');
  const id = c.pool[0].id;
  c.hire(id);
  c.sel = 'crew';
  c.dismiss(id);
  const b = new StationPanelController(game);
  b.open('st-B');
  return !b.pool.some((s) => s.id === id);
});
ok('a station never visited costs nothing to remember', () => {
  const { game } = rich('st-A');
  return !game.stations || !game.stations['st-Z'];
});
ok('the ledger stores a DELTA, not the whole pool', () => {
  const { c, game } = rich('st-A');
  const poolSize = c.pool.length;
  c.hire(c.pool[0].id);
  const b = game.stations['st-A'];
  return b.taken.length === 1 && b.left.length === 0 && poolSize > 2;
});

// ── persistence across scenes and warps ──
ok('wired to game state, hires land on game.crew not a private slice', () => {
  const game = {
    crew: { starfarers: [], activeId: null },
    ship: { cargo: [{ id: 'glint', qty: 100000 }] },
  };
  const c = new StationPanelController(game);
  c.open('st-1');
  c._progress = 1;
  c._L = layoutStationPanel(430, 600, 1);
  c.hire(c.pool[0].id);
  return game.crew.starfarers.length === 1 && c.roster === game.crew;
});
ok('a second panel over the same game sees the crew already aboard', () => {
  const game = {
    crew: { starfarers: [], activeId: null },
    ship: { cargo: [{ id: 'glint', qty: 100000 }] },
  };
  const a = new StationPanelController(game);
  a.open('st-1');
  a.hire(a.pool[0].id);
  const b = new StationPanelController(game); // as if the HUD were rebuilt after a warp
  return b.roster.starfarers.length === 1;
});
ok('a mechanic choice is recorded on game.ship', () => {
  const game = { crew: { starfarers: [], activeId: null }, ship: {} };
  const c = new StationPanelController(game);
  c.design = 2;
  c.paint = 3;
  c.applyShip();
  return game.ship.design === 'compact' && typeof game.ship.paintSeed === 'number';
});
ok('a recorded choice is restored when the panel is rebuilt', () => {
  const game = { crew: { starfarers: [], activeId: null }, ship: {} };
  const a = new StationPanelController(game);
  a.design = 3;
  a.applyShip();
  const b = new StationPanelController(game);
  return b.design === 3;
});
ok('without a game object it still works, on its own slices', () => {
  const c = new StationPanelController();
  c._purse = [{ id: 'glint', qty: 100000 }];
  c.open('st-1');
  c._progress = 1;
  c._L = layoutStationPanel(430, 600, 1);
  c.hire(c.pool[0].id);
  return c.roster.starfarers.length === 1;
});

// ── mechanic ──
ok('applyShip reaches every design and actually swaps the model', () => {
  const c = primed();
  const seen = new Set();
  for (let i = 0; i < 4; i++) {
    c.design = i;
    c.applyShip();
    seen.add(c._extent.toFixed(2));
  }
  // four hulls differ in size, so four distinct measured extents
  return seen.size === 4;
});
ok('the measured extent tracks the selected hull, not a constant', () => {
  const c = primed();
  c.design = 0;
  c.applyShip();
  const a = c._extent;
  c.design = 3;
  c.applyShip();
  return a !== c._extent && a > 0 && c._extent > 0;
});
ok('paint index 0 is the authored BASE coat and is reachable again', () => {
  const c = primed();
  c.paint = 4;
  c.applyShip();
  c.paint = 0;
  c.applyShip();
  return c.paint === 0;
});
ok('tapping a design pick selects it and applies', () => {
  const c = primed();
  c.sel = 'mech';
  c._L.picks = [{ kind: 'design', i: 2, x: 10, y: 100, w: 60, h: 17 }];
  const hit = c.pointerDown(40, 108);
  return hit && c.design === 2;
});
ok('tapping a paint pick selects it', () => {
  const c = primed();
  c.sel = 'mech';
  c._L.picks = [{ kind: 'paint', i: 5, x: 10, y: 140, w: 30, h: 17 }];
  const hit = c.pointerDown(20, 148);
  return hit && c.paint === 5;
});
ok('a tap that misses every pick does not change the selection', () => {
  const c = primed();
  c.sel = 'mech';
  c.design = 1;
  c._L.picks = [{ kind: 'design', i: 3, x: 10, y: 100, w: 60, h: 17 }];
  c.pointerDown(300, 108);
  return c.design === 1;
});

function layoutBays(L) {
  const n = 4;
  const bw = L.w / n;
  const ids = ['hire', 'crew', 'mech', 'shop'];
  return ids.map((id, i) => ({ id, x: L.x0 + i * bw, y: L.topY, w: bw, h: L.bayH }));
}

console.log(`station-panel-controller: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
