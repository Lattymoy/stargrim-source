// ─────────────────────────────────────────────────────────────
// Cosmos seed nesting
//
// The whole map hierarchy is one deterministic cosmos derived from a
// single root seed: universeSeed -> galaxy nodes (each a galaxySeed)
// -> system nodes (each a systemSeed) -> generateSystem(). Same root,
// same universe, forever. mixSeed combines integers into a stable
// uint32 (bit-exact across engines via Math.imul); childSeed derives a
// labelled child. makeRng is re-exported from the shared rng so map
// modules pull their primitives from one place.
//
// Pure. Foundation of the Space Map Arc. See [[Space Map Arc]].
// ─────────────────────────────────────────────────────────────

import { makeRng } from '../rng.js';

/**
 * Combine integers into a stable uint32 hash. Deterministic and
 * bit-exact across engines (integer ops + Math.imul). Order matters.
 * @param {...number} vals
 * @returns {number} uint32
 */
export function mixSeed(...vals) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < vals.length; i++) {
    h ^= vals[i] >>> 0;
    h = Math.imul(h, 16777619);
    h ^= h >>> 13;
    h = Math.imul(h, 0x5bd1e995);
    h ^= h >>> 15;
  }
  return h >>> 0;
}

/**
 * Derive a labelled child seed from a parent seed.
 * @param {number} parent
 * @param {number} salt  a stable label (e.g. node index, chunk coord)
 * @returns {number} uint32
 */
export function childSeed(parent, salt) {
  return mixSeed(parent >>> 0, salt >>> 0);
}

export { makeRng };
