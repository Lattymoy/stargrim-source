// ─────────────────────────────────────────────────────────────
// Celestial noise
//
// Seeded value-noise + fbm shared by every celestial surface
// sampler. Pure (no DOM), so it is Node-testable and deterministic:
// same (coords, seed) always yields the same value. Surfaces sample
// this in lon/lat space so detail is stable as a body rotates.
// ─────────────────────────────────────────────────────────────

/**
 * Integer-lattice hash -> [0, 1). Deterministic.
 * @param {number} ix
 * @param {number} iy
 * @param {number} seed
 * @returns {number}
 */
export function hash2(ix, iy, seed) {
  let n = (ix * 374761393 + iy * 668265263 + seed * 1442695041) >>> 0;
  n = ((n ^ (n >> 13)) * 1274126177) >>> 0;
  return ((n ^ (n >> 16)) >>> 0) / 4294967296;
}

/**
 * Smooth (smoothstep-interpolated) value noise.
 * @param {number} x
 * @param {number} y
 * @param {number} seed
 * @returns {number} [0, 1)
 */
export function vnoise(x, y, seed) {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const a = hash2(ix, iy, seed);
  const b = hash2(ix + 1, iy, seed);
  const c = hash2(ix, iy + 1, seed);
  const d = hash2(ix + 1, iy + 1, seed);
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);
  return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
}

/**
 * Fractal Brownian motion (summed octaves of value noise).
 * @param {number} x
 * @param {number} y
 * @param {number} seed
 * @param {number} octaves
 * @returns {number} [0, 1)
 */
export function fbm(x, y, seed, octaves) {
  let f = 0;
  let amp = 0.5;
  let frq = 1;
  let norm = 0;
  const oct = Math.max(1, Math.round(octaves));
  for (let i = 0; i < oct; i++) {
    f += amp * vnoise(x * frq, y * frq, seed + i * 1013);
    norm += amp;
    amp *= 0.5;
    frq *= 2;
  }
  return f / norm;
}

/**
 * A deterministic scalar in [0, 1) from a body seed + a salt. Used to
 * place seeded features (storm position, crater layout, etc.).
 * @param {number} seed
 * @param {number} salt
 * @returns {number}
 */
export function hashSeed(seed, salt) {
  return hash2(salt * 2 + 1, salt ^ 0x5bd1e995, seed >>> 0);
}

/**
 * A well-distributed deterministic scalar in [0, 1) from seed + salt,
 * using Math.imul (exact 32-bit, bit-identical across JS engines, no
 * float-precision loss). Use this for feature gates and variation where
 * a uniform distribution matters; hashSeed (the lossy one) stays for the
 * locked bodies' surface placement so their look is unchanged.
 * @param {number} seed
 * @param {number} salt
 * @returns {number}
 */
export function randSeed(seed, salt) {
  let h = Math.imul((seed >>> 0) ^ 0x9e3779b9, 2654435761);
  h = Math.imul(h ^ (((salt >>> 0) + 0x85ebca6b) | 0), 2246822519);
  h = Math.imul(h ^ (h >>> 15), 3266489917);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
