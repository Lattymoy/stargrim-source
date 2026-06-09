// Procedural dungeon layout for the surface scene, powered by rot.js.
// Outputs a 2D tile grid + room/corridor data; no rendering happens here.
// The caller maps tiles onto world coordinates and draws them however it wants.

import * as ROT from 'rot-js';

export const TILE_FLOOR = 0;
export const TILE_WALL = 1;

/**
 * Generate a dungeon.
 * @param {number} seed  - Seeded RNG; pass the planet seed for reproducible layouts.
 * @param {number} w     - Grid width in tiles.
 * @param {number} h     - Grid height in tiles.
 * @returns {{ tiles: number[][], rooms: object[], width: number, height: number }}
 */
export function generateDungeon(seed, w, h) {
  ROT.RNG.setSeed(seed);
  const digger = new ROT.Map.Digger(w, h, {
    roomWidth: [6, 14],
    roomHeight: [4, 8],
    corridorLength: [2, 8],
    dugPercentage: 0.45,
  });
  // tiles[x][y]: 0 = floor, 1 = wall
  const tiles = Array.from({ length: w }, () => new Array(h).fill(TILE_WALL));
  digger.create((x, y, wall) => {
    tiles[x][y] = wall ? TILE_WALL : TILE_FLOOR;
  });
  return { tiles, rooms: digger.getRooms(), width: w, height: h };
}
