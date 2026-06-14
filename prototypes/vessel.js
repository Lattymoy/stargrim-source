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
// the default footprint (square); a placed module carries its own w/h, so a type
// can be installed/upgraded at 1x1..4x4.
export const MODULES = {
  command: { name: 'COMMAND', base: 2, color: '#e6a83c', pose: 'tinker', lane: 'systems' },
  engine: { name: 'ENGINE', base: 2, color: '#ff7a3a', pose: 'fixing', lane: 'systems' },
  reactor: { name: 'REACTOR', base: 2, color: '#5fcf8a', pose: 'fixing', lane: 'systems' },
  quarters: { name: 'QUARTERS', base: 2, color: '#6f9bdc', pose: 'sit', lane: 'support' },
  gunnery: { name: 'GUNNERY', base: 2, color: '#e05a5a', pose: 'shoot', lane: 'systems' },
  sensors: { name: 'SENSORS', base: 2, color: '#4fc8d8', pose: 'tinker', lane: 'systems' },
  galley: { name: 'GALLEY', base: 2, color: '#d8a85a', pose: 'cooking', lane: 'support' },
  medbay: { name: 'MEDBAY', base: 2, color: '#7fd8c0', pose: 'fixing', lane: 'support' },
  cargo: { name: 'CARGO', base: 2, color: '#b89a6a', pose: 'fixing', lane: 'support' },
  morphbay: { name: 'MORPH BAY', base: 3, color: '#9a86e0', pose: 'tinker', lane: 'support' },
};

// the starting ship: four 2x2 modules in a row — engine (aft), two in the
// middle, command (forward). A flat block, no taper.
export function startingShip() {
  const r = 3; // top row of the strip (vertically centred in the 8-row grid)
  return [
    { type: 'engine', col: 3, row: r, w: 2, h: 2 },
    { type: 'reactor', col: 5, row: r, w: 2, h: 2 },
    { type: 'quarters', col: 7, row: r, w: 2, h: 2 },
    { type: 'command', col: 9, row: r, w: 2, h: 2 },
  ];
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
