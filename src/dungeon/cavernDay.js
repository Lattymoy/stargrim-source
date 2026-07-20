// ── THE CAVERN'S DAY ─────────────────────────────────────────────────────────────────────
// Cavern Integration Arc, Phase 0, slice 2. Extracted verbatim from the walk view.
//
// One scalar, 0..1: 0 and 1 are midnight, 0.25 dawn, 0.5 noon, 0.75 dusk. It drives what a
// mouth lets in -- white-hot at noon, molten at the horizon hours, a cold slot at night -- so
// a cavern's entrance answers to the surface's time of day even though the cavern never sees
// the sky (Mac 2026-07-19: "light or shadow, depending on time of day").
//
// The functions take their inputs rather than reading globals, which is what lets the scene
// own a clock without the prototype's URL pins coming with it.
import { hash2 } from './cavernShade.js';

export const DAY_SEC = 240; // seconds per full cycle when the clock is left to run

// `pin` is a 0..1 override (the prototype's ?tod=), or null to run on the clock
export function todFor(t, pin) {
  return pin != null ? pin : ((t / DAY_SEC) % 1) + 0;
}

// the sun's height, -1 at midnight to +1 at noon
export function sunElFor(tod) {
  return -Math.cos(tod * 6.2831853);
}

// 0 at midnight, ~0.35 at dawn and dusk (the sun on the horizon), 1 at noon. The first curve
// (sunEl * 2.2 + 0.15) saturated by mid-morning and left dawn barely above night.
export function dayAmtFor(el) {
  return Math.max(0, Math.min(1, el * 1.6 + 0.35));
}

// the ground beyond a mouth: lit by the sky rather than by the dungeon, so it carries the
// day's own colour -- molten at the horizon hours, near-white at noon, a cold blue wash under
// a night sky -- and it BANDS like everything else (the quantise-last law).
export function skyGroundAt(wx, wy, d, el) {
  const horizon = 1 - Math.abs(el);
  const warm = d * horizon;
  // (`const` where the walk view had `let`: the prototype is not linted and src/ is. The
  // values were never reassigned there either, so the arithmetic is untouched -- and the
  // oracle was re-run after this edit, not assumed.)
  const r = 26 + 210 * d + 40 * warm,
    g = 32 + 200 * d + 6 * warm,
    b = 48 + 176 * d - 26 * warm;
  // the ground out there is not flat light: one banded step of its own, world-anchored
  const v = hash2(Math.floor(wx / 14), Math.floor(wy / 14)) < 0.5 ? 0.94 : 1;
  const q = 26; // the same flat-cluster discipline the interior gets
  return [Math.round((r * v) / q) * q, Math.round((g * v) / q) * q, Math.round((b * v) / q) * q];
}
