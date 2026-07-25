// vessel.js — the vessel-management model. The ship IS its modules (Pixel
// Starships-style): rectangular module blocks placed on a build grid, and the
// ship's silhouette is the EMERGENT union of those modules — no fixed hull. The
// player starts with a few modules and grows the ship by adding more, at sizes
// 1x1 / 2x2 / 3x3 / 4x4. Crew (figures) walk between adjacent modules.
//
// Decoupled from the small orbiting vessel sprite (indistinguishable at scale) —
// this is its own build language.
//
// SLICE 1 = the modular grid + the starting ship, rendered. Placement/building,
// lifts, and crew pathing land in the next slices.

export const GRID_COLS = 14; // buildable grid, room to grow
export const GRID_ROWS = 8;

// module catalog: type -> { name, base size, color, work pose, lane }. `base` is
// the default SQUARE footprint; a module may instead declare a fixed non-square
// footprint via explicit `w`/`h` (e.g. COMMAND 3×4, locked). A placed module
// carries its own w/h, so square types can still be installed at 1x1..4x4.
export const MODULES = {
  command: {
    name: 'COMMAND',
    base: 2,
    w: 3,
    h: 4,
    color: '#e6a83c',
    pose: 'tinker',
    lane: 'systems',
  },
  engine: { name: 'ENGINE', base: 2, color: '#ff7a3a', pose: 'fixing', lane: 'systems' },
  reactor: {
    name: 'REACTOR',
    base: 2,
    w: 4,
    h: 4,
    color: '#5fcf8a',
    pose: 'tinker',
    lane: 'systems',
  },
  quarters: { name: 'QUARTERS', base: 2, color: '#6f9bdc', pose: 'sit', lane: 'support' },
  gunnery: { name: 'GUNNERY', base: 2, color: '#e05a5a', pose: 'shoot', lane: 'systems' },
  sensors: { name: 'SENSORS', base: 2, color: '#4fc8d8', pose: 'tinker', lane: 'systems' },
  galley: { name: 'GALLEY', base: 2, color: '#d8a85a', pose: 'cooking', lane: 'support' },
  // WORKSHOP (was MEDBAY -- the Grade System's rename lands here, S6):
  // refining + the weapon forge; healing needs no room (injuries heal over
  // travel, [[Starfarers]]).
  workshop: { name: 'WORKSHOP', base: 2, color: '#7fd8c0', pose: 'fixing', lane: 'support' },
  cargo: { name: 'CARGO', base: 2, color: '#b89a6a', pose: null, lane: 'support' },
  hangar: {
    name: 'HANGAR',
    base: 3,
    w: 6,
    h: 6,
    color: '#9a86e0',
    pose: 'tinker',
    lane: 'support',
  },
  corridor: { name: 'CORRIDOR', base: 1, color: '#566782', pose: null, lane: 'structural' },
  lift: { name: 'LIFT', base: 1, color: '#8a9ab0', pose: null, lane: 'structural' },
};

/**
 * Does this module type have a WORK SEAT? The pose IS the seat: a module with
 * no work pose is capacity-only ("no seat, no operator" -- [[Vessel
 * Management]]), so nobody can be stationed there and it earns no
 * stationed-hand bonus. Structural pieces are seatless for the same reason.
 */
export function hasSeat(type) {
  return !!(MODULES[type] && MODULES[type].pose);
}

// ── HANGAR -> MORPH SLOTS ─────────────────────────────────────────────────────────────────
// Capacity is the HANGAR module's GRADE, resolved by moduleEffects.hangarSlotsFor
// (Grade Arc S5). The old COUNT model (one slot per installed hangar) is retired: its
// last limb `hangarLevel` left with the Vestige Retirement Arc S3 sweep.

// STUBBED per Mac ("for now, we can stub the cost"). No economy exists in the build tab yet --
// nothing anywhere prices a module -- so placement is free and this constant is the single
// place the real price lands when one does. A number invented today would be a fake economy.
export const HANGAR_COST_STUB = 0;

// the starting ship: four 2x2 modules in a row — engine (aft), two in the
// middle, command (forward). A flat block, no taper.
export function startingShip() {
  const r = 3; // top row of the strip (vertically centred in the 8-row grid)
  // THE E START (Grade Arc S5): every starting module begins at the ladder's
  // floor; the grade is the only growth path from here.
  // A run begins with COMMAND alone (Mac, Module Unlock Arc): every other
  // module is present in the palette but LOCKED until its first upgrade buys
  // it at E. The ship you fly is the ship you built.
  return [{ type: 'command', col: 9, row: r, w: 2, h: 2, grade: 'E' }];
}

// the set of cells occupied by the ship's modules, keyed 'col,row'
export function occupancy(ship) {
  const occ = new Set();
  for (const m of ship)
    for (let c = m.col; c < m.col + m.w; c++)
      for (let r = m.row; r < m.row + m.h; r++) occ.add(c + ',' + r);
  return occ;
}

export const hasCell = (occ, c, r) => occ.has(c + ',' + r);

// would a w×h module at (col,row) fit — in bounds and not overlapping the ship?
export function canPlace(occ, col, row, w, h) {
  if (col < 0 || row < 0 || col + w > GRID_COLS || row + h > GRID_ROWS) return false;
  for (let c = col; c < col + w; c++)
    for (let r = row; r < row + h; r++) if (occ.has(c + ',' + r)) return false;
  return true;
}

// ── building helpers: validity + connectivity ──

// flood-fill: is a set of 'c,r' cells one 4-connected region?
export function connected(cells) {
  if (cells.size === 0) return true;
  const start = cells.values().next().value;
  const seen = new Set([start]);
  const stack = [start];
  while (stack.length) {
    const [c, r] = stack.pop().split(',').map(Number);
    for (const [dc, dr] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ]) {
      const k = c + dc + ',' + (r + dr);
      if (cells.has(k) && !seen.has(k)) {
        seen.add(k);
        stack.push(k);
      }
    }
  }
  return seen.size === cells.size;
}

// occupancy of every module except index `except` (-1 = none)
export function occupancyExcept(ship, except) {
  const occ = new Set();
  ship.forEach((m, i) => {
    if (i === except) return;
    for (let c = m.col; c < m.col + m.w; c++)
      for (let r = m.row; r < m.row + m.h; r++) occ.add(c + ',' + r);
  });
  return occ;
}

// can a w×h footprint sit at (col,row): in bounds, no overlap (ignoring the
// module at `except`), and the resulting ship stays ONE connected region.
export function placeValid(ship, col, row, w, h, except = -1) {
  if (col < 0 || row < 0 || col + w > GRID_COLS || row + h > GRID_ROWS) return false;
  const other = occupancyExcept(ship, except);
  const cand = [];
  for (let c = col; c < col + w; c++)
    for (let r = row; r < row + h; r++) {
      const k = c + ',' + r;
      if (other.has(k)) return false;
      cand.push(k);
    }
  if (other.size === 0) return true; // first module — anywhere in bounds
  const union = new Set(other);
  cand.forEach((k) => union.add(k));
  return connected(union);
}

// would removing module `idx` leave the rest connected?
export function removeValid(ship, idx) {
  return connected(occupancyExcept(ship, idx));
}

// which module (index) covers cell (col,row), or -1
export function moduleAt(ship, col, row) {
  for (let i = ship.length - 1; i >= 0; i--) {
    const m = ship[i];
    if (col >= m.col && col < m.col + m.w && row >= m.row && row < m.row + m.h) return i;
  }
  return -1;
}

// ── crew pathing: a walkable graph over the ship ──
// Crew walk horizontally along a deck (row); they change rows ONLY through a
// LIFT cell. So vertical movement needs a lift built between the decks — that is
// the "connectivity = crew pathing" rule made concrete.

// cells that belong to a lift module
export function liftCells(ship) {
  const s = new Set();
  for (const m of ship) {
    if (m.type !== 'lift') continue;
    for (let c = m.col; c < m.col + m.w; c++)
      for (let r = m.row; r < m.row + m.h; r++) s.add(c + ',' + r);
  }
  return s;
}

// the cell a crew member stands in to work a module (bottom row, centred)
export function workCell(m) {
  return { col: m.col + (m.w >> 1), row: m.row + m.h - 1 };
}

// BFS a walk path of cells from `from` to `to`, or null if unreachable.
export function findPath(ship, from, to) {
  const occ = occupancy(ship);
  const lifts = liftCells(ship);
  const key = (c, r) => c + ',' + r;
  const fk = key(from.col, from.row),
    tk = key(to.col, to.row);
  if (!occ.has(fk) || !occ.has(tk)) return null;
  const neighbors = (k) => {
    const [c, r] = k.split(',').map(Number);
    const out = [];
    if (occ.has(key(c - 1, r))) out.push(key(c - 1, r));
    if (occ.has(key(c + 1, r))) out.push(key(c + 1, r));
    // vertical: allowed when this cell or the one above/below is a lift cell
    // (travel within a shaft, or step out of the shaft into a stacked module)
    if (occ.has(key(c, r - 1)) && (lifts.has(k) || lifts.has(key(c, r - 1))))
      out.push(key(c, r - 1));
    if (occ.has(key(c, r + 1)) && (lifts.has(k) || lifts.has(key(c, r + 1))))
      out.push(key(c, r + 1));
    return out;
  };
  const prev = new Map([[fk, null]]);
  const q = [fk];
  while (q.length) {
    const k = q.shift();
    if (k === tk) break;
    for (const n of neighbors(k))
      if (!prev.has(n)) {
        prev.set(n, k);
        q.push(n);
      }
  }
  if (!prev.has(tk)) return null;
  const path = [];
  let k = tk;
  while (k) {
    const [c, r] = k.split(',').map(Number);
    path.unshift({ col: c, row: r });
    k = prev.get(k);
  }
  return path;
}
