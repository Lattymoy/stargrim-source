// ─────────────────────────────────────────────────────────────
// Seeded RNG
//
// Deterministic LCG: same seed -> same sequence. The whole space
// layer leans on this so a system's seed reproduces the same
// galaxy every time (Pillar 2: a generated-but-KNOWN galaxy).
//
// Shared primitive. Orbital mechanics (asteroid belts) and the
// system generator both depend on this, not on each other, so the
// dependency graph stays a tree.
//
// Ported from project-starfire engine/generation/SystemGenerator.js
// (the inline makeRng), extracted into its own module.
// ─────────────────────────────────────────────────────────────

/**
 * Make a seeded pseudo-random generator (linear congruential).
 * The seed is coerced to a uint32 so floats / negatives still give
 * a stable, reproducible stream.
 * @param {number} seed
 * @returns {() => number} a function returning floats in [0, 1)
 */
export function makeRng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}
