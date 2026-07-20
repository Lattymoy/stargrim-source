// Station panel controller: state and roster moves. The assertions that matter
// are the ones about the panel being DRIVEN -- a controller whose hit-tests never
// fire, or whose pool is empty, would pass a shallow test while the panel does
// nothing on screen.
import { StationPanelController } from '../../src/ui/stationPanelController.js';
import { layoutStationPanel } from '../../src/ui/stationPanel.js';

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
const primed = (id = 'st-1') => {
  const c = new StationPanelController();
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
  primed().pool.every(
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

function layoutBays(L) {
  const n = 4;
  const bw = L.w / n;
  const ids = ['hire', 'crew', 'mech', 'shop'];
  return ids.map((id, i) => ({ id, x: L.x0 + i * bw, y: L.topY, w: bw, h: L.bayH }));
}

console.log(`station-panel-controller: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
