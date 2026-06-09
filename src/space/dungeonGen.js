// Procedural dungeon layout for the surface scene, powered by rot.js.
// Generates at half resolution then upscales 2x so corridors are two tiles
// wide (32 world px) - wide enough to weave through hostile fire. Outputs a
// tile grid + plain room rects + per-room danger rating; no rendering here.

import * as ROT from 'rot-js';

export const TILE_FLOOR = 0;
export const TILE_WALL = 1;

/**
 * Generate a dungeon.
 * @param {number} seed  - seeded RNG (planet seed) for reproducible layouts.
 * @param {number} w     - final grid width in tiles (forced to a multiple of scale).
 * @param {number} h     - final grid height in tiles (forced to a multiple of scale).
 * @param {number} scale - upscale factor from the digger grid; corridors end up
 *                         `scale` tiles wide (scale 3 @ 16px tiles = 48px halls).
 * @returns {{
 *   tiles: number[][], width: number, height: number,
 *   rooms: {x0,y0,x1,y1,cx,cy,danger}[],  // tile coords, inclusive bounds
 * }}
 */
export function generateDungeon(seed, w, h, scale = 2) {
  w -= w % scale;
  h -= h % scale;
  ROT.RNG.setSeed(seed);
  const hw = w / scale,
    hh = h / scale;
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
  // Upscale: each digger cell becomes a scale x scale block of tiles.
  const tiles = Array.from({ length: w }, () => new Array(h).fill(TILE_WALL));
  for (let x = 0; x < hw; x++)
    for (let y = 0; y < hh; y++)
      if (half[x][y] === TILE_FLOOR)
        for (let ox = 0; ox < scale; ox++)
          for (let oy = 0; oy < scale; oy++) tiles[x * scale + ox][y * scale + oy] = TILE_FLOOR;
  // Rooms: scale to full-res tile rects; danger = normalized distance from rooms[0].
  const raw = digger.getRooms();
  const rooms = raw.map((r) => {
    const x0 = r.getLeft() * scale,
      y0 = r.getTop() * scale,
      x1 = r.getRight() * scale + (scale - 1),
      y1 = r.getBottom() * scale + (scale - 1);
    return { x0, y0, x1, y1, cx: (x0 + x1 + 1) / 2, cy: (y0 + y1 + 1) / 2, danger: 0 };
  });
  if (rooms.length > 1) {
    const s = rooms[0];
    const dist = rooms.map((r) => Math.hypot(r.cx - s.cx, r.cy - s.cy));
    const maxD = Math.max(1, ...dist);
    rooms.forEach((r, i) => {
      r.danger = dist[i] / maxD;
    });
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
