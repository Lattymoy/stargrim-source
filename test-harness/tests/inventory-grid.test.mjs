// Grid inventory core harness. Run: node test-harness/tests/inventory-grid.test.mjs
import {
  createGrid,
  footprint,
  cellsAt,
  inBounds,
  regionFree,
  canPlace,
  placementAt,
  place,
  removePlacement,
  removeAt,
  move,
  rotateInPlace,
  merge,
  firstFit,
  addItem,
  freeCells,
  allPlacements,
  isStackable,
  maxStack,
} from '../../src/inventory/grid.js';

let pass = 0;
let fail = 0;
function ok(name, fn) {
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
}

// shape fixtures — the grid reads only id/w/h/stack, so these are footprints, not
// catalog items. Named for shape since the catalog cleanup (2026-07-19) removed the
// item archetypes they used to borrow names from.
const LONG = { id: 'long_5x2', w: 5, h: 2, stack: 1 };
const SQUARE = { id: 'square_2x2', w: 2, h: 2, stack: 1 };
const STACKY = { id: 'stacky_1x1', w: 1, h: 1, stack: 60 };
const TALL = { id: 'tall', w: 1, h: 3, stack: 1 };
const BOX = { id: 'box', w: 2, h: 2, stack: 1 };

// every occupied cell across all placements equals the sum of footprints, and
// each occupied cell points back at a real placement that covers it.
function cellsConsistent(grid) {
  let occ = 0;
  let foot = 0;
  for (const p of allPlacements(grid))
    foot += footprint(p.item, p.rot).w * footprint(p.item, p.rot).h;
  for (let y = 0; y < grid.h; y++) {
    for (let x = 0; x < grid.w; x++) {
      const pid = grid.cells[y][x];
      if (pid === null) continue;
      occ++;
      const p = grid.placements.get(pid);
      if (!p) return false;
      const covers = cellsAt(p.x, p.y, p.item, p.rot).some((c) => c.x === x && c.y === y);
      if (!covers) return false;
    }
  }
  return occ === foot;
}

// ── geometry (pure) ──
ok('footprint swaps w/h on rotation', () => {
  const a = footprint(LONG, 0);
  const b = footprint(LONG, 1);
  return a.w === 5 && a.h === 2 && b.w === 2 && b.h === 5;
});

ok('cellsAt enumerates the full footprint', () => {
  const cs = cellsAt(2, 1, SQUARE, 0);
  return cs.length === 4 && cs.some((c) => c.x === 3 && c.y === 2);
});

ok('inBounds catches overflow on both axes', () => {
  const g = createGrid(6, 6);
  return (
    inBounds(g, 0, 0, LONG, 0) && // 5x2 fits
    !inBounds(g, 2, 0, LONG, 0) && // 2+5 > 6 wide
    inBounds(g, 0, 0, LONG, 1) && // rotated 2x5 fits in 6x6
    !inBounds(g, 0, 4, TALL, 0) // 1x3 at y=4 -> 4+3 > 6 tall
  );
});

ok('maxStack / isStackable read the stack field', () => {
  return maxStack(STACKY) === 60 && maxStack(LONG) === 1 && isStackable(STACKY) && !isStackable(LONG);
});

// ── place / remove ──
ok('place lands an item and paints its cells', () => {
  const g = createGrid(8, 6);
  const p = place(g, LONG, 0, 0);
  return p !== null && placementAt(g, 4, 1) === p && freeCells(g) === 48 - 10;
});

ok('place rejects out of bounds', () => {
  const g = createGrid(4, 4);
  return place(g, LONG, 0, 0) === null && g.placements.size === 0;
});

ok('place rejects overlap', () => {
  const g = createGrid(8, 6);
  place(g, BOX, 0, 0);
  return place(g, BOX, 1, 1) === null && g.placements.size === 1;
});

ok('place clamps count to stack cap', () => {
  const g = createGrid(4, 4);
  const p = place(g, STACKY, 0, 0, 0, 999);
  return p.count === 60;
});

ok('removePlacement frees the cells (round-trip)', () => {
  const g = createGrid(8, 6);
  const p = place(g, LONG, 1, 1);
  const before = freeCells(g);
  removePlacement(g, p.pid);
  return freeCells(g) === before + 10 && g.placements.size === 0 && cellsConsistent(g);
});

ok('removeAt removes by cell', () => {
  const g = createGrid(8, 6);
  place(g, BOX, 2, 2);
  const removed = removeAt(g, 3, 3); // a covered cell, not the anchor
  return removed && removed.item.id === 'box' && g.placements.size === 0;
});

// ── move ──
ok('move repositions to a free region', () => {
  const g = createGrid(10, 4);
  const p = place(g, LONG, 0, 0);
  return move(g, p.pid, 3, 2) && p.x === 3 && p.y === 2 && cellsConsistent(g);
});

ok('move rejects a collision', () => {
  const g = createGrid(10, 4);
  const a = place(g, BOX, 0, 0);
  place(g, BOX, 5, 0);
  return !move(g, a.pid, 4, 0) && a.x === 0; // would overlap the 2nd box at x5
});

ok('move ignores its own cells (slide by one)', () => {
  const g = createGrid(10, 2);
  const p = place(g, LONG, 0, 0);
  return move(g, p.pid, 1, 0) && p.x === 1; // overlaps its old footprint — must allow
});

// ── rotate ──
ok('rotateInPlace toggles rot when there is room', () => {
  const g = createGrid(6, 6);
  const p = place(g, LONG, 0, 0);
  return rotateInPlace(g, p.pid) && p.rot === 1 && cellsConsistent(g);
});

ok('rotateInPlace fails when blocked, leaving rot unchanged', () => {
  const g = createGrid(5, 2); // 5x2: rifle fits flat; rotated = 2x5, won't fit (h=5>2)
  const p = place(g, LONG, 0, 0);
  return !rotateInPlace(g, p.pid) && p.rot === 0;
});

// ── stacking ──
ok('merge combines identical stackables', () => {
  const g = createGrid(4, 4);
  const a = place(g, STACKY, 0, 0, 0, 20);
  const b = place(g, STACKY, 1, 0, 0, 30);
  const left = merge(g, b.pid, a.pid);
  return left === 0 && a.count === 50 && g.placements.size === 1; // b drained + removed
});

ok('merge respects the cap and leaves a remainder', () => {
  const g = createGrid(4, 4);
  const a = place(g, STACKY, 0, 0, 0, 50);
  const b = place(g, STACKY, 1, 0, 0, 40);
  const left = merge(g, b.pid, a.pid);
  return a.count === 60 && left === 30 && b.count === 30 && g.placements.size === 2;
});

ok('merge refuses different item ids', () => {
  const g = createGrid(4, 4);
  const a = place(g, STACKY, 0, 0, 0, 10);
  const other = place(g, { id: 'ammo762', w: 1, h: 1, stack: 60 }, 1, 0, 0, 10);
  const left = merge(g, other.pid, a.pid);
  return left === 10 && a.count === 10 && g.placements.size === 2;
});

ok('merge refuses non-stackables', () => {
  const g = createGrid(8, 4);
  const a = place(g, SQUARE, 0, 0);
  const b = place(g, SQUARE, 2, 0);
  return merge(g, b.pid, a.pid) === b.count && g.placements.size === 2;
});

// ── firstFit / addItem ──
ok('firstFit finds the first row-major free spot', () => {
  const g = createGrid(6, 4);
  place(g, BOX, 0, 0);
  const spot = firstFit(g, BOX);
  return spot && spot.y === 0 && spot.x === 2; // next free 2x2 to the right
});

ok('firstFit falls back to rotation when flat will not fit', () => {
  const g = createGrid(3, 5); // 3 wide: rifle flat (w5) never fits; rotated (2x5) fits
  const spot = firstFit(g, LONG);
  return spot !== null && spot.rot === 1;
});

ok('addItem tops up an existing stack before opening a new cell', () => {
  const g = createGrid(4, 4);
  place(g, STACKY, 0, 0, 0, 50);
  const r = addItem(g, STACKY, 5); // 5 fits into the existing stack -> no new footprint
  return r.placed === 5 && r.leftover === 0 && g.placements.size === 1;
});

ok('addItem spills into new stacks past the cap', () => {
  const g = createGrid(4, 4);
  const r = addItem(g, STACKY, 130); // 60 + 60 + 10 -> three stacks
  return r.placed === 130 && r.leftover === 0 && g.placements.size === 3;
});

ok('addItem reports leftover when the grid is full', () => {
  const g = createGrid(2, 2); // 4 cells; ammo is 1x1 stack 60
  const r = addItem(g, STACKY, 1000); // 4 stacks * 60 = 240 max
  return r.placed === 240 && r.leftover === 760 && freeCells(g) === 0;
});

// ── determinism ──
ok('pids are deterministic by op order', () => {
  const build = () => {
    const g = createGrid(8, 6);
    const a = place(g, BOX, 0, 0);
    const b = place(g, SQUARE, 3, 0);
    return [a.pid, b.pid];
  };
  const x = build();
  const y = build();
  return x[0] === y[0] && x[1] === y[1] && x[0] === 1 && x[1] === 2;
});

console.log(`inventory-grid: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
