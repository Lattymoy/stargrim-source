// Bakes a dungeon tile grid to an offscreen canvas ONCE, art-directed for a
// 2.5-D top-down read: floor with low-contrast dither, dark wall mass, a lit
// "south face" band on wall tiles that have floor below them (gives walls
// height), and ambient-occlusion darkening where floor meets wall. The scene
// then blits the visible camera window from this bitmap each frame - cheap.

import { TILE_FLOOR, TILE_WALL } from './dungeonGen.js';

// Per-biome palettes. Same value structure everywhere (floor mid-dark, wall
// darkest, lit top edge brightest) so the 2.5-D read survives every theme.
export const PALETTES = {
  // buried station / neutral rock (moon, barren, default)
  derelict: {
    floor: '#1b2735',
    floorDither: '#1f2d3d',
    floorSeam: 'rgba(90,130,180,0.06)',
    wall: '#0c131c',
    wallFace: '#142031',
    wallTop: '#33506e',
    wallTopHi: '#4a6f93',
    ao: 'rgba(0,0,0,0.35)',
  },
  // ember-lit volcanic warren
  scorched: {
    floor: '#2b1d18',
    floorDither: '#33231c',
    floorSeam: 'rgba(200,120,70,0.06)',
    wall: '#160d0a',
    wallFace: '#241410',
    wallTop: '#6e4630',
    wallTopHi: '#95603c',
    ao: 'rgba(0,0,0,0.38)',
  },
  // glacial bore / frozen wreck
  ice: {
    floor: '#1d2b33',
    floorDither: '#22323c',
    floorSeam: 'rgba(120,190,210,0.07)',
    wall: '#0b1418',
    wallFace: '#16242c',
    wallTop: '#3f6a7a',
    wallTopHi: '#5b93a6',
    ao: 'rgba(0,0,0,0.32)',
  },
  // overgrown hive / mossy ruin
  temperate: {
    floor: '#20291f',
    floorDither: '#263024',
    floorSeam: 'rgba(130,180,110,0.06)',
    wall: '#0e140d',
    wallFace: '#1a241a',
    wallTop: '#4a6a44',
    wallTopHi: '#648c5c',
    ao: 'rgba(0,0,0,0.35)',
  },
};

function hash(x, y) {
  const n = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453;
  return n - Math.floor(n);
}

/**
 * @param {object} dungeon  - { tiles, width, height }
 * @param {number} tileSize - world px per tile
 * @param {(w:number,h:number)=>HTMLCanvasElement|OffscreenCanvas} makeCanvas
 * @param {string} [paletteName] - key into PALETTES (default 'derelict')
 * @returns {{ canvas:any, width:number, height:number }}
 */
export function bakeDungeon(dungeon, tileSize, makeCanvas, paletteName) {
  const pal = PALETTES[paletteName] || PALETTES.derelict;
  const { tiles, width, height } = dungeon;
  const W = width * tileSize;
  const H = height * tileSize;
  const cv = makeCanvas(W, H);
  const g = cv.getContext('2d');
  const isWall = (tx, ty) => (tiles[tx]?.[ty] ?? TILE_WALL) === TILE_WALL;

  // 1) wall mass everywhere (floor is carved on top).
  g.fillStyle = pal.wall;
  g.fillRect(0, 0, W, H);

  // 2) floor tiles with per-tile dither.
  for (let ty = 0; ty < height; ty++) {
    for (let tx = 0; tx < width; tx++) {
      if (tiles[tx][ty] !== TILE_FLOOR) continue;
      const px = tx * tileSize,
        py = ty * tileSize;
      g.fillStyle = hash(tx, ty) > 0.5 ? pal.floor : pal.floorDither;
      g.fillRect(px, py, tileSize, tileSize);
      // faint tile seam grid so the floor reads as panels
      g.fillStyle = pal.floorSeam;
      g.fillRect(px, py, tileSize, 1);
      g.fillRect(px, py, 1, tileSize);
    }
  }

  // 3) wall depth + AO: for each wall tile, draw a lit top-face where there is
  //    floor BELOW it (the wall's near/south face), and bake AO onto floor
  //    tiles that sit directly under or beside a wall.
  const faceH = Math.max(3, Math.floor(tileSize * 0.4));
  for (let ty = 0; ty < height; ty++) {
    for (let tx = 0; tx < width; tx++) {
      const px = tx * tileSize,
        py = ty * tileSize;
      if (isWall(tx, ty)) {
        // south face: wall tile with floor directly below -> draw a lit band at
        // the bottom of THIS wall tile so the wall looks like it has a front.
        if (!isWall(tx, ty + 1)) {
          g.fillStyle = pal.wallFace;
          g.fillRect(px, py + tileSize - faceH, tileSize, faceH);
          g.fillStyle = pal.wallTop;
          g.fillRect(px, py + tileSize - faceH, tileSize, 2);
          g.fillStyle = pal.wallTopHi;
          g.fillRect(px, py + tileSize - faceH, tileSize, 1);
        }
      } else {
        // floor tile: AO from a wall directly above (strongest) + sides.
        if (isWall(tx, ty - 1)) {
          g.fillStyle = pal.ao;
          g.fillRect(px, py, tileSize, Math.floor(tileSize * 0.45));
        }
        if (isWall(tx - 1, ty)) {
          g.fillStyle = 'rgba(0,0,0,0.18)';
          g.fillRect(px, py, Math.floor(tileSize * 0.3), tileSize);
        }
        if (isWall(tx + 1, ty)) {
          g.fillStyle = 'rgba(0,0,0,0.18)';
          g.fillRect(
            px + tileSize - Math.floor(tileSize * 0.3),
            py,
            Math.floor(tileSize * 0.3),
            tileSize,
          );
        }
      }
    }
  }

  return { canvas: cv, width: W, height: H };
}
