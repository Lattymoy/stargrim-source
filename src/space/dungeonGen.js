// Procedural layout for the Crashdown run: a WEST -> EAST chain of event
// rooms. The run reads left to right - spawn in the leftmost room, the
// objective in the rightmost - with each room an "event" (nest, loot, boss).
// Rooms are connected by corridor segments with vertical jogs so the path has
// shape without ever reversing the eastward flow. Danger ramps with
// progression (room index), and the chain structure extends naturally to
// branching paths later (parallel chains that split and remerge).
//
// Outputs the same contract the scene consumes: a tile grid + ordered room
// rects with centre + danger. rot.js supplies the seeded RNG.

import * as ROT from 'rot-js';

export const TILE_FLOOR = 0;
export const TILE_WALL = 1;

/**
 * Generate the run chain.
 * @param {number} seed   - seeded RNG (planet seed) for reproducible layouts.
 * @param {number} w      - grid width in tiles.
 * @param {number} h      - grid height in tiles.
 * @param {number} hallW  - corridor width in tiles (traversal lanes).
 * @returns {{
 *   tiles: number[][], width: number, height: number,
 *   rooms: {x0,y0,x1,y1,cx,cy,danger,role}[], // ordered west -> east
 * }}
 */
export function generateDungeon(seed, w, h, hallW = 3) {
  ROT.RNG.setSeed(seed);
  const R = ROT.RNG;
  const tiles = Array.from({ length: w }, () => new Array(h).fill(TILE_WALL));

  const carve = (x0, y0, x1, y1) => {
    for (let x = Math.max(1, x0); x <= Math.min(w - 2, x1); x++)
      for (let y = Math.max(1, y0); y <= Math.min(h - 2, y1); y++) tiles[x][y] = TILE_FLOOR;
  };

  // Decide the event count from the width budget: each event needs room + hall.
  const ROOM_W_MIN = 12,
    ROOM_W_MAX = 19;
  const ROOM_H_MIN = 10,
    ROOM_H_MAX = 16;
  const HALL_MIN = 5,
    HALL_MAX = 10;
  const n = Math.max(4, Math.floor((w - 4) / (ROOM_W_MAX + HALL_MIN)));

  const rooms = [];
  let cursorX = 2; // west edge, inside the border wall
  let prevDoorY = Math.floor(h / 2);
  for (let i = 0; i < n; i++) {
    const rw = ROOM_W_MIN + Math.floor(R.getUniform() * (ROOM_W_MAX - ROOM_W_MIN + 1));
    const rh = ROOM_H_MIN + Math.floor(R.getUniform() * (ROOM_H_MAX - ROOM_H_MIN + 1));
    // vertical placement: keep the room around the previous doorway so the
    // connecting corridor never has to fight the map edge.
    const minY0 = Math.max(1, prevDoorY - rh + 2);
    const maxY0 = Math.min(h - rh - 1, prevDoorY - 2);
    const y0 = Math.max(
      1,
      Math.min(h - rh - 1, minY0 + Math.floor(R.getUniform() * Math.max(1, maxY0 - minY0 + 1))),
    );
    const x0 = cursorX;
    const x1 = x0 + rw - 1;
    const y1 = y0 + rh - 1;
    carve(x0, y0, x1, y1);
    rooms.push({
      x0,
      y0,
      x1,
      y1,
      cx: (x0 + x1 + 1) / 2,
      cy: (y0 + y1 + 1) / 2,
      danger: 0,
      role: 'nest',
    });

    if (i < n - 1) {
      // corridor east out of this room: pick a doorway y inside the room,
      // run east, then jog vertically toward where the next room will sit.
      const doorY = y0 + 1 + Math.floor(R.getUniform() * Math.max(1, rh - hallW - 1));
      const hallLen = HALL_MIN + Math.floor(R.getUniform() * (HALL_MAX - HALL_MIN + 1));
      const jog = Math.floor((R.getUniform() - 0.5) * (h * 0.45)); // vertical drift
      const targetDoorY = Math.max(2, Math.min(h - hallW - 2, doorY + jog));
      const midX = x1 + 1 + Math.floor(hallLen / 2);
      // east leg to the jog column
      carve(x1 + 1, doorY, midX + hallW - 1, doorY + hallW - 1);
      // vertical jog
      carve(
        midX,
        Math.min(doorY, targetDoorY),
        midX + hallW - 1,
        Math.max(doorY, targetDoorY) + hallW - 1,
      );
      // east leg into the next room's column
      carve(midX, targetDoorY, x1 + hallLen, targetDoorY + hallW - 1);
      cursorX = x1 + hallLen + 1;
      prevDoorY = targetDoorY + (hallW >> 1);
    }
  }

  // Danger ramps with progression: the run gets hotter the farther east you push.
  rooms.forEach((r, i) => {
    r.danger = n > 1 ? i / (n - 1) : 0;
  });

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
