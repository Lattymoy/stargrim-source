// ─────────────────────────────────────────────────────────────
// Per-instance tuning variation
//
// Two bodies of the same type should not look identical. varyTuning
// jitters a body's structural params around its locked baseline,
// deterministically from the body seed, so every generated planet /
// moon / star of a type reads distinct (band count, sea level,
// crater density, cloud cover, lava amount, etc.). The locked tuning
// is the CENTER of the spread; base.VARIANCE (0..1) scales how far
// instances stray (0 = exact baseline). Pure (Node-testable).
// See [[Celestial Bodies]].
// ─────────────────────────────────────────────────────────────

import { hashSeed } from './noise.js';

/**
 * @typedef {{ key: string, lo: number, hi: number, spread: number, round?: boolean }} VarySpec
 */

/**
 * Derive a per-instance tuning from a base by jittering listed params.
 * @param {number} seed
 * @param {object} base   a *_TUNING object (may carry VARIANCE)
 * @param {VarySpec[]} specs
 * @returns {object} a new tuning (or base unchanged if VARIANCE <= 0)
 */
export function varyTuning(seed, base, specs) {
  const v = base.VARIANCE != null ? base.VARIANCE : 0;
  if (v <= 0) return base;
  const out = { ...base };
  for (let i = 0; i < specs.length; i++) {
    const s = specs[i];
    const j = (hashSeed(seed, 4096 + i) * 2 - 1) * s.spread * v; // [-spread*v, +spread*v]
    let val = base[s.key] + j * (s.hi - s.lo);
    if (val < s.lo) val = s.lo;
    else if (val > s.hi) val = s.hi;
    if (s.round) val = Math.round(val);
    out[s.key] = val;
  }
  return out;
}
