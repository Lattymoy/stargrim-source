// ─────────────────────────────────────────────────────────────
// Celestial palette
//
// 6-stop tone ramps for celestial bodies, same value-curve
// discipline as the ship ramps (src/sprite/ship/palette.js):
// index 0 = deepest/coolest, 5 = brightest. Surface samplers map a
// brightness/feature value to a ramp index; they never use raw hex.
//
// Star ramps are emissive and keyed to colour temperature (cool limb
// -> white-hot core). Planet/material ramps land here as those bodies
// are designed.
// ─────────────────────────────────────────────────────────────

/** Star-class emissive ramps (cool limb -> white-hot core). LOCKED. */
export const STAR_RAMPS = {
  yellow_dwarf: ['#5a2e08', '#8a4e10', '#c07c1a', '#e8b038', '#f8de78', '#fffce0'],
  red_giant: ['#3a0c06', '#6e1c0a', '#a83414', '#dc6020', '#f0a050', '#ffe6c0'],
  red_dwarf: ['#2a0806', '#4e1208', '#7a2410', '#a8401e', '#cc6838', '#f0b070'],
  blue_giant: ['#0a1838', '#143a72', '#2a6ab0', '#5298dc', '#9cc8f0', '#ffffff'],
  white_dwarf: ['#222a3a', '#42506e', '#6e7e9e', '#9aa8c4', '#cdd6e6', '#ffffff'],
};

/**
 * Parse '#rrggbb' to [r, g, b].
 * @param {string} hex
 * @returns {number[]}
 */
export function hexRgb(hex) {
  return [
    parseInt(hex.slice(1, 3), 16),
    parseInt(hex.slice(3, 5), 16),
    parseInt(hex.slice(5, 7), 16),
  ];
}

/**
 * Convert a hex ramp to an array of [r, g, b].
 * @param {string[]} ramp
 * @returns {number[][]}
 */
export function rampRgb(ramp) {
  return ramp.map(hexRgb);
}

/** Precomputed rgb form of the star ramps (keyed by class id). */
export const STAR_RAMP_RGB = Object.fromEntries(
  Object.entries(STAR_RAMPS).map(([k, v]) => [k, rampRgb(v)]),
);
