// ─────────────────────────────────────────────────────────────
// Universe generator (data layer, pure)
//
// A near-infinite field of galaxies: space is tiled into chunks, and a
// chunk's galaxies are generated deterministically from
// mixSeed(universeSeed, chunkX, chunkY). Each galaxy-node carries the
// galaxySeed it descends into (-> generateGalaxy) and its morphology
// (via galaxyTypeOf, cheap) so the universe renderer can draw the right
// sprite without generating the whole galaxy. Endless but reproducible:
// the same chunk always yields the same galaxies, so you can fly out
// forever and come back to the same sky. See [[Space Map Arc]].
// ─────────────────────────────────────────────────────────────

import { mixSeed, childSeed, makeRng } from './cosmosSeeds.js';
import { galaxyTypeOf } from './galaxyGen.js';

/** World units per chunk. Larger = galaxies spread much further apart (more void). */
export const CHUNK = 2.6;

/**
 * The galaxies in one chunk (deterministic).
 * @param {number} uSeed  universe seed
 * @param {number} cx  chunk x (may be negative)
 * @param {number} cy  chunk y (may be negative)
 * @param {number} density  galaxies-per-chunk multiplier (1 = baseline)
 * @returns {Array<{ x:number, y:number, galaxySeed:number, type:string, radius:number, mag:number }>}
 */
export function universeChunk(uSeed, cx, cy, density = 1) {
  const cs = mixSeed(uSeed >>> 0, cx >>> 0, cy >>> 0, 0x6abe1);
  const rng = makeRng(cs);
  const count = Math.max(1, Math.round(1 * density)); // 1 per chunk at density 1 (no bunching)
  const nodes = [];
  for (let i = 0; i < count; i++) {
    // jitter only slightly around the chunk centre so neighbouring galaxies keep
    // a near-uniform wide spacing (no two crowding the same corner).
    const lx = 0.35 + rng() * 0.3;
    const ly = 0.35 + rng() * 0.3;
    const galaxySeed = childSeed(cs, i + 1);
    nodes.push({
      x: cx * CHUNK + lx * CHUNK,
      y: cy * CHUNK + ly * CHUNK,
      galaxySeed,
      type: galaxyTypeOf(galaxySeed),
      radius: 0.1 + rng() * 0.16, // world radius (apparent size) - small, so voids read
      mag: 0.5 + rng() * 0.5,
    });
  }
  return nodes;
}

/**
 * All galaxies whose chunks overlap a world-space view rectangle.
 * @param {number} uSeed
 * @param {number} minX
 * @param {number} minY
 * @param {number} maxX
 * @param {number} maxY
 * @param {number} density
 * @returns {Array} galaxy-nodes (see universeChunk)
 */
export function queryUniverse(uSeed, minX, minY, maxX, maxY, density = 1) {
  const c0x = Math.floor(minX / CHUNK);
  const c1x = Math.floor(maxX / CHUNK);
  const c0y = Math.floor(minY / CHUNK);
  const c1y = Math.floor(maxY / CHUNK);
  const out = [];
  for (let cy = c0y; cy <= c1y; cy++) {
    for (let cx = c0x; cx <= c1x; cx++) {
      const chunk = universeChunk(uSeed, cx, cy, density);
      for (let i = 0; i < chunk.length; i++) {
        const n = chunk[i];
        if (n.x >= minX - 0.5 && n.x <= maxX + 0.5 && n.y >= minY - 0.5 && n.y <= maxY + 0.5) {
          out.push(n);
        }
      }
    }
  }
  return out;
}
