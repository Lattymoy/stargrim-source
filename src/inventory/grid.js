// ─────────────────────────────────────────────────────────────
// Grid inventory core (Stargrim) — spatial, extraction-style
//
// A Grid is W columns × H rows of cells. Items occupy rectangular footprints
// (w×h cells), can be rotated 90°, packed Tetris-style, and identical
// stackables merge into a single footprint with a count. This is the data
// contract every inventory container is built on: a starfarer's pockets / suit
// grid / backpack, and the ship hold (the persistent stash).
//
// Pure geometry helpers (footprint / inBounds / canPlace) never mutate — the UI
// uses them for hover-preview. Stateful ops (place / move / rotate / merge /
// remove) mutate the grid and return a result, mirroring src/game/gameState.js.
//
// SCHEMA-AGNOSTIC BY DESIGN. The grid reads only four fields off an item
// template: `id` (template identity — the stack-merge key), `w`, `h`, and
// `stack` (max per stack, 1 = non-stackable). Damage / kind / value / envRating
// etc. live on the item and are never touched here. The item catalog is a
// separate later layer; this core does not own it.
//
// See docs/bible/03-Systems/Inventory.md.
// ─────────────────────────────────────────────────────────────

/**
 * @typedef {object} Item   An item template. Grid reads only these fields.
 * @property {string} id    Template identity. Two placements merge iff equal.
 * @property {number} w     Footprint width in cells (unrotated).
 * @property {number} h     Footprint height in cells (unrotated).
 * @property {number} [stack] Max per stack (default 1 = non-stackable).
 *
 * @typedef {object} Placement   An item instance placed in a grid.
 * @property {number} pid   Unique placement instance id (per-grid counter).
 * @property {Item} item    The item template.
 * @property {number} x     Top-left column.
 * @property {number} y     Top-left row.
 * @property {0|1} rot      0 = unrotated, 1 = rotated 90° (footprint swaps w/h).
 * @property {number} count Current stack count (1..item.stack).
 *
 * @typedef {object} Grid
 * @property {number} w     Columns.
 * @property {number} h     Rows.
 * @property {(number|null)[][]} cells  cells[y][x] = occupying pid, or null.
 * @property {Map<number, Placement>} placements  pid -> placement.
 * @property {number} _nextPid  Monotonic id source (deterministic by op order).
 */

/** Create an empty W×H grid. */
export function createGrid(w, h) {
  const cells = Array.from({ length: h }, () => new Array(w).fill(null));
  return { w, h, cells, placements: new Map(), _nextPid: 1 };
}

/** Footprint of an item at a rotation. Pure. */
export function footprint(item, rot) {
  return rot ? { w: item.h, h: item.w } : { w: item.w, h: item.h };
}

/** Max stack for an item (1 if non-stackable). Pure. */
export function maxStack(item) {
  return item.stack && item.stack > 1 ? item.stack : 1;
}

/** True if (item.id) can ever merge (i.e. is stackable). Pure. */
export function isStackable(item) {
  return maxStack(item) > 1;
}

/**
 * The cells a footprint at (x,y) would occupy. Pure. Does not bounds-check.
 * @returns {{x:number,y:number}[]}
 */
export function cellsAt(x, y, item, rot) {
  const f = footprint(item, rot);
  const out = [];
  for (let dy = 0; dy < f.h; dy++) {
    for (let dx = 0; dx < f.w; dx++) out.push({ x: x + dx, y: y + dy });
  }
  return out;
}

/** Cells a live placement occupies. Pure. */
export function cellsOf(p) {
  return cellsAt(p.x, p.y, p.item, p.rot);
}

/** True if a footprint at (x,y) fits inside the grid bounds. Pure. */
export function inBounds(grid, x, y, item, rot) {
  const f = footprint(item, rot);
  return x >= 0 && y >= 0 && x + f.w <= grid.w && y + f.h <= grid.h;
}

/**
 * True if every cell of a footprint at (x,y) is empty (or owned by ignorePid).
 * Pure (no mutation). Caller should also check inBounds.
 */
export function regionFree(grid, x, y, item, rot, ignorePid = null) {
  const f = footprint(item, rot);
  if (x < 0 || y < 0 || x + f.w > grid.w || y + f.h > grid.h) return false;
  for (let dy = 0; dy < f.h; dy++) {
    const row = grid.cells[y + dy];
    for (let dx = 0; dx < f.w; dx++) {
      const occ = row[x + dx];
      if (occ !== null && occ !== ignorePid) return false;
    }
  }
  return true;
}

/**
 * True if an item could be placed at (x,y,rot). Pure.
 * @param {number|null} ignorePid  Treat this placement's cells as free (for moves).
 */
export function canPlace(grid, item, x, y, rot, ignorePid = null) {
  return inBounds(grid, x, y, item, rot) && regionFree(grid, x, y, item, rot, ignorePid);
}

/** The placement occupying a cell, or null. Pure. */
export function placementAt(grid, x, y) {
  if (x < 0 || y < 0 || x >= grid.w || y >= grid.h) return null;
  const pid = grid.cells[y][x];
  return pid === null ? null : grid.placements.get(pid) || null;
}

// ── internal cell paint (mutating) ──
function paint(grid, p, pid) {
  for (const c of cellsOf(p)) grid.cells[c.y][c.x] = pid;
}
function clear(grid, p) {
  for (const c of cellsOf(p)) grid.cells[c.y][c.x] = null;
}

/**
 * Place an item at (x,y,rot). Does NOT auto-merge — explicit placement only.
 * @returns {Placement|null} the new placement, or null if it won't fit.
 */
export function place(grid, item, x, y, rot = 0, count = 1) {
  if (!canPlace(grid, item, x, y, rot)) return null;
  const cap = maxStack(item);
  const p = {
    pid: grid._nextPid++,
    item,
    x,
    y,
    rot: /** @type {0|1} */ (rot ? 1 : 0),
    count: Math.max(1, Math.min(count, cap)),
  };
  grid.placements.set(p.pid, p);
  paint(grid, p, p.pid);
  return p;
}

/** Remove a placement by id. @returns {Placement|null} the removed placement. */
export function removePlacement(grid, pid) {
  const p = grid.placements.get(pid);
  if (!p) return null;
  clear(grid, p);
  grid.placements.delete(pid);
  return p;
}

/** Remove whatever placement occupies a cell. @returns {Placement|null} */
export function removeAt(grid, x, y) {
  const p = placementAt(grid, x, y);
  return p ? removePlacement(grid, p.pid) : null;
}

/**
 * Reposition an existing placement to (x,y,rot). Geometry only — no merging.
 * Succeeds iff the target region is free, ignoring the placement's own cells.
 * @returns {boolean}
 */
export function move(grid, pid, x, y, rot) {
  const p = grid.placements.get(pid);
  if (!p) return false;
  const nrot = rot === undefined ? p.rot : rot ? 1 : 0;
  if (!canPlace(grid, p.item, x, y, nrot, pid)) return false;
  clear(grid, p);
  p.x = x;
  p.y = y;
  p.rot = nrot;
  paint(grid, p, p.pid);
  return true;
}

/**
 * Rotate a placement 90° keeping its top-left anchor, iff there's room.
 * @returns {boolean}
 */
export function rotateInPlace(grid, pid) {
  const p = grid.placements.get(pid);
  if (!p) return false;
  return move(grid, pid, p.x, p.y, p.rot ? 0 : 1);
}

/**
 * Merge a stackable placement into another of the same item id. Fills dst up to
 * its cap from src; removes src if fully drained.
 * @returns {number} leftover count remaining in src (0 if src removed).
 */
export function merge(grid, srcPid, dstPid) {
  if (srcPid === dstPid) return grid.placements.get(srcPid)?.count ?? 0;
  const src = grid.placements.get(srcPid);
  const dst = grid.placements.get(dstPid);
  if (!src || !dst) return src ? src.count : 0;
  if (src.item.id !== dst.item.id || !isStackable(dst.item)) return src.count;
  const cap = maxStack(dst.item);
  const room = cap - dst.count;
  if (room <= 0) return src.count;
  const moved = Math.min(room, src.count);
  dst.count += moved;
  src.count -= moved;
  if (src.count <= 0) {
    removePlacement(grid, srcPid);
    return 0;
  }
  return src.count;
}

/**
 * Scan row-major for the first spot an item fits, trying rot 0 then rot 1.
 * @returns {{x:number,y:number,rot:0|1}|null}
 */
export function firstFit(grid, item) {
  for (const rot of /** @type {(0|1)[]} */ ([0, 1])) {
    const f = footprint(item, rot);
    for (let y = 0; y + f.h <= grid.h; y++) {
      for (let x = 0; x + f.w <= grid.w; x++) {
        if (regionFree(grid, x, y, item, rot)) return { x, y, rot };
      }
    }
    if (item.w === item.h) break; // square: rot 1 identical, skip
  }
  return null;
}

/**
 * Add `count` of an item: top up existing matching stacks first, then place the
 * remainder at the first free spot (new stacks as needed).
 * @returns {{placed:number, leftover:number}} how many landed / couldn't fit.
 */
export function addItem(grid, item, count = 1) {
  let remaining = count;
  // 1) top up existing stacks of the same item id
  if (isStackable(item)) {
    const cap = maxStack(item);
    for (const p of grid.placements.values()) {
      if (remaining <= 0) break;
      if (p.item.id !== item.id || p.count >= cap) continue;
      const room = cap - p.count;
      const add = Math.min(room, remaining);
      p.count += add;
      remaining -= add;
    }
  }
  // 2) place remainder into fresh footprints
  const cap = maxStack(item);
  while (remaining > 0) {
    const spot = firstFit(grid, item);
    if (!spot) break;
    const n = Math.min(cap, remaining);
    place(grid, item, spot.x, spot.y, spot.rot, n);
    remaining -= n;
  }
  return { placed: count - remaining, leftover: remaining };
}

/** Count of free cells. Pure. */
export function freeCells(grid) {
  let n = 0;
  for (let y = 0; y < grid.h; y++) {
    for (let x = 0; x < grid.w; x++) if (grid.cells[y][x] === null) n++;
  }
  return n;
}

/** All placements as an array. Pure. */
export function allPlacements(grid) {
  return [...grid.placements.values()];
}
