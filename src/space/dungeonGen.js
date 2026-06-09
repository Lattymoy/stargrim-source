// Procedural dungeon layout for the surface scene, powered by rot.js.
// Generates at half resolution then upscales 2x so corridors are two tiles
// wide (32 world px) - wide enough to weave through hostile fire. Outputs a
// tile grid + plain room rects + per-room danger rating; no rendering here.

import * as ROT from 'rot-js';

export const TILE_FLOOR = 0;
export const TILE_WALL = 1;

/**
 * Generate a dungeon.
 * @param {number} seed - seeded RNG (planet seed) for reproducible layouts.
 * @param {number} w    - final grid width in tiles (forced even).
 * @param {number} h    - final grid height in tiles (forced even).
 * @returns {{
 *   tiles: number[][], width: number, height: number,
 *   rooms: {x0,y0,x1,y1,cx,cy,danger}[],  // tile coords, inclusive bounds
 * }}
 */
export function generateDungeon(seed, w, h) {
  w -= w % 2;
  h -= h % 2;
  ROT.RNG.setSeed(seed);
  const hw = w / 2,
    hh = h / 2;
  const digger = new ROT.Map.Digger(hw, hh, {
    roomWidth: [4, 8],
    roomHeight: [3, 6],
    corridorLength: [2, 7],
    dugPercentage: 0.28,
  });
  const half = Array.from({ length: hw }, () => new Array(hh).fill(TILE_WALL));
  digger.create((x, y, wall) => {
    half[x][y] = wall ? TILE_WALL : TILE_FLOOR;
  });
  // 2x upscale: each half-res cell becomes a 2x2 block.
  const tiles = Array.from({ length: w }, () => new Array(h).fill(TILE_WALL));
  for (let x = 0; x < hw; x++)
    for (let y = 0; y < hh; y++)
      if (half[x][y] === TILE_FLOOR) {
        tiles[x * 2][y * 2] = TILE_FLOOR;
        tiles[x * 2 + 1][y * 2] = TILE_FLOOR;
        tiles[x * 2][y * 2 + 1] = TILE_FLOOR;
        tiles[x * 2 + 1][y * 2 + 1] = TILE_FLOOR;
      }
  // Rooms: scale to full-res tile rects; danger = normalized distance from rooms[0].
  const raw = digger.getRooms();
  const rooms = raw.map((r) => {
    const x0 = r.getLeft() * 2,
      y0 = r.getTop() * 2,
      x1 = r.getRight() * 2 + 1,
      y1 = r.getBottom() * 2 + 1;
    return { x0, y0, x1, y1, cx: (x0 + x1 + 1) / 2, cy: (y0 + y1 + 1) / 2, danger: 0 };
  });
  if (rooms.length > 1) {
    const s = rooms[0];
    let maxD = 1;
    for (const r of rooms) {
      r._d = Math.hypot(r.cx - s.cx, r.cy - s.cy);
      maxD = Math.max(maxD, r._d);
    }
    for (const r of rooms) {
      r.danger = r._d / maxD;
      delete r._d;
    }
  }
  return { tiles, rooms, width: w, height: h };
}

/** Tile-grid line of sight (Bresenham). True if no wall between the points. */
export function tileLOS(tiles, x0, y0, x1, y1) {
  let tx0 = Math.floor(x0),
    ty0 = Math.floor(y0);
  const tx1 = Math.floor(x1),
    ty1 = Math.floor(y1);
  const dx = Math.abs(tx1 - tx0),
    dy = Math.abs(ty1 - ty0);
  const sx = tx0 < tx1 ? 1 : -1,
    sy = ty0 < ty1 ? 1 : -1;
  let err = dx - dy;
  for (;;) {
    if ((tiles[tx0]?.[ty0] ?? TILE_WALL) === TILE_WALL) return false;
    if (tx0 === tx1 && ty0 === ty1) return true;
    const e2 = 2 * err;
    if (e2 > -dy) {
      err -= dy;
      tx0 += sx;
    }
    if (e2 < dx) {
      err += dx;
      ty0 += sy;
    }
  }
}
