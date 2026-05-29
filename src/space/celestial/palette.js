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

/** Gas-giant ramp variants (banded gas tones), picked by seed. */
export const GAS_RAMPS = {
  jovian: ['#241a10', '#43311d', '#6a4d2c', '#9a7440', '#c4a066', '#ecd6a0'],
  saturn: ['#2a2414', '#4c4327', '#766838', '#a4945a', '#ccbd86', '#efe4bc'],
  neptune: ['#091830', '#153153', '#244f82', '#3a74b2', '#5e9ada', '#aacef2'],
  jade: ['#0a201a', '#16382a', '#245442', '#3a7e62', '#5ea88a', '#9ed8c0'],
};

/** Precomputed rgb form of the gas ramps (keyed by variant). */
export const GAS_RAMP_RGB = Object.fromEntries(
  Object.entries(GAS_RAMPS).map(([k, v]) => [k, rampRgb(v)]),
);

/** Rocky / cratered ramp variants (barren planets + moons). */
export const ROCK_RAMPS = {
  lunar: ['#1a1a1e', '#34343a', '#52525a', '#74747e', '#9a9aa4', '#c6c6ce'],
  rust: ['#1c1610', '#352a1e', '#54442f', '#7a6446', '#a48a64', '#cdb48c'],
  basalt: ['#101216', '#222630', '#363c48', '#4e5460', '#6e7682', '#9aa2ae'],
};

/** Precomputed rgb form of the rock ramps (keyed by variant). */
export const ROCK_RAMP_RGB = Object.fromEntries(
  Object.entries(ROCK_RAMPS).map(([k, v]) => [k, rampRgb(v)]),
);

/** Ice-world ramp variants (bright, cold tones). */
export const ICE_RAMPS = {
  glacier: ['#1c2a36', '#33485a', '#54707f', '#7c9aa6', '#a8c4cc', '#e6f2f6'],
  frost: ['#202e34', '#374e52', '#567074', '#7e9e9c', '#aecac4', '#ecf8f0'],
  methane: ['#16203a', '#283c64', '#40608e', '#6088b4', '#92b6d8', '#e0eefa'],
};

/** Precomputed rgb form of the ice ramps (keyed by variant). */
export const ICE_RAMP_RGB = Object.fromEntries(
  Object.entries(ICE_RAMPS).map(([k, v]) => [k, rampRgb(v)]),
);

/** Scorched-world crust (dark warm basalt) + emissive lava ramps. */
export const SCORCHED_CRUST = ['#0c0a0a', '#1c1614', '#2e2420', '#443630', '#5e4a40', '#7a6052'];
export const SCORCHED_CRUST_RGB = rampRgb(SCORCHED_CRUST);

/** Lava glow ramps (deep ember -> white-hot), one per scorched variant. */
export const LAVA_RAMPS = {
  ember: ['#2a0a04', '#6e1605', '#b83a08', '#f07014', '#ffb43c', '#fff0c0'],
  sulfur: ['#241a04', '#5a4008', '#9a7410', '#d6b020', '#f2e060', '#fffac8'],
  azure: ['#04122a', '#0a3a6e', '#1670b8', '#34a8f0', '#88d4ff', '#e8f8ff'],
};

/** Precomputed rgb form of the lava ramps (keyed by variant). */
export const LAVA_RAMP_RGB = Object.fromEntries(
  Object.entries(LAVA_RAMPS).map(([k, v]) => [k, rampRgb(v)]),
);
