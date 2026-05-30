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
// Star colours, keyed by colour id. A class draws from its set (STAR_CLASS_COLORS);
// a star rolls a class then a colour. 6 stops dark-limb -> hot core. See [[Universe Objects]].
export const STAR_RAMPS = {
  white: ['#26304e', '#46527e', '#7682b0', '#a8b4dc', '#dde6fb', '#ffffff'],
  yellow: ['#4a3208', '#856010', '#c89824', '#ecc344', '#f7e27a', '#fffce0'],
  orange: ['#421c06', '#7e3a0e', '#c2671c', '#ee9a34', '#f8c468', '#ffeab0'],
  red: ['#380a06', '#6e180a', '#a83018', '#d85428', '#f08850', '#ffc890'],
  green: ['#0e2414', '#1c4a2a', '#2e7e48', '#46b06a', '#7ad898', '#c8f4d2'],
  purple: ['#1c0e30', '#3a1e62', '#5e2e9e', '#8a52cc', '#b486e8', '#e2c8f6'],
  blue: ['#0a1838', '#163a76', '#2a6ab0', '#5298dc', '#9cc8f0', '#dcecff'],
};

// Which colours each star class can roll. Class drives system character (deferred);
// colour is a visual roll within the class. Overactive is white for now (its blue+red
// are streak detail, added later). See [[Universe Objects]].
export const STAR_CLASS_COLORS = {
  overactive: ['white'],
  active: ['yellow', 'orange', 'red'],
  dying: ['green', 'purple', 'blue'],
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

/** Temperate world materials: ocean, polar cap, clouds, + land variants. */
export const TEMPERATE_OCEAN = ['#04122e', '#0a2a52', '#124a7e', '#2a6ea8', '#52a0d0', '#a0d8f0'];
export const TEMPERATE_CAP = ['#5a6a76', '#7e92a0', '#a2b6c0', '#c2d4dc', '#dceaee', '#f4fafc'];
export const TEMPERATE_CLOUD = ['#6a7682', '#8a96a2', '#a6b2be', '#c2ccd6', '#dde4ea', '#ffffff'];
export const TEMPERATE_LAND_RAMPS = {
  verdant: ['#16240e', '#2c4016', '#4c6a26', '#76904a', '#a89a64', '#d2c69a'],
  arid: ['#2a1c10', '#46301a', '#6e4a26', '#9a7038', '#c29a5c', '#e6cc98'],
  alien: ['#1a1228', '#322046', '#543870', '#7a5aa0', '#a888c8', '#d8c4ea'],
};

export const TEMPERATE_OCEAN_RGB = rampRgb(TEMPERATE_OCEAN);
export const TEMPERATE_CAP_RGB = rampRgb(TEMPERATE_CAP);
export const TEMPERATE_CLOUD_RGB = rampRgb(TEMPERATE_CLOUD);
export const TEMPERATE_LAND_RAMP_RGB = Object.fromEntries(
  Object.entries(TEMPERATE_LAND_RAMPS).map(([k, v]) => [k, rampRgb(v)]),
);

/** Station hull (metal) + solar-panel ramps, in the ship art language. */
export const STATION_HULL = ['#15171c', '#2a2f38', '#444c58', '#646e7c', '#8893a0', '#b6c0cc'];
export const STATION_PANEL = ['#0a1428', '#13203e', '#1d3360', '#2c4f92', '#4a78c8', '#88b0e8'];
export const STATION_HULL_RGB = rampRgb(STATION_HULL);
export const STATION_PANEL_RGB = rampRgb(STATION_PANEL);

/** Emissive accent colors (nav beacons), picked per station by seed. */
export const STATION_ACCENTS = {
  red: [240, 60, 60],
  green: [70, 230, 110],
  cyan: [80, 210, 240],
  amber: [245, 180, 50],
};

/** Planetary ring ramps (icy / sandy), picked per ring system by seed. */
export const RING_RAMPS = {
  icy: ['#3a4048', '#566069', '#727e88', '#94a0aa', '#bcc6ce', '#e8eef2'],
  sandy: ['#2e2418', '#4a3c28', '#6e5c40', '#94805a', '#bca884', '#e6d6b4'],
};
export const RING_RAMP_RGB = Object.fromEntries(
  Object.entries(RING_RAMPS).map(([k, v]) => [k, rampRgb(v)]),
);

/** Black-hole accretion-disk ramps (hot). Photon ring is near-white. */
export const BH_DISK_RAMPS = {
  fire: ['#2a0604', '#7a1a06', '#c85410', '#f59030', '#ffd070', '#fff4d8'],
  plasma: ['#08142e', '#162a6e', '#3a5ac0', '#6a90e8', '#a8c8f8', '#ffffff'],
};
export const BH_DISK_RAMP_RGB = Object.fromEntries(
  Object.entries(BH_DISK_RAMPS).map(([k, v]) => [k, rampRgb(v)]),
);

/** Neutron-star ramps (blue-white core + jets), by colorway. */
export const NEUTRON_RAMPS = {
  ice: ['#08142e', '#1c3a6e', '#3a6ab0', '#6aa0e0', '#a8d0f8', '#ffffff'],
  violet: ['#160a2e', '#341870', '#5a30b4', '#8a60e4', '#c0a0f8', '#ffffff'],
  white: ['#1a1f2a', '#3a4250', '#646e80', '#9aa6b8', '#cdd6e6', '#ffffff'],
};
export const NEUTRON_RAMP_RGB = Object.fromEntries(
  Object.entries(NEUTRON_RAMPS).map(([k, v]) => [k, rampRgb(v)]),
);

/** Nebula cloud palettes (3 additive color layers each), by mood. */
export const NEBULA_PALETTES = {
  emberveil: [
    [120, 40, 90],
    [40, 60, 140],
    [165, 95, 45],
  ],
  oxide: [
    [40, 120, 120],
    [90, 50, 140],
    [150, 70, 95],
  ],
  auric: [
    [60, 80, 165],
    [155, 125, 45],
    [120, 45, 120],
  ],
  abyss: [
    [30, 50, 125],
    [60, 35, 115],
    [40, 95, 135],
  ],
};

/** Comet ramps: ion-tail colorways (cool) + a warm dust tail + nucleus. */
export const COMET_ION_RAMPS = {
  ice: ['#08203a', '#10446e', '#2a78a8', '#5aa8d0', '#a0d8f0', '#ffffff'],
  jade: ['#082a20', '#104e3a', '#1f8060', '#3fb088', '#86e0c0', '#ffffff'],
};
export const COMET_ION_RAMP_RGB = Object.fromEntries(
  Object.entries(COMET_ION_RAMPS).map(([k, v]) => [k, rampRgb(v)]),
);
export const COMET_DUST = ['#241c0e', '#4c3e20', '#786236', '#a88f56', '#cdb888', '#fff0d0'];
export const COMET_DUST_RGB = rampRgb(COMET_DUST);
export const COMET_NUC = ['#14161c', '#2a2e36', '#444a54', '#666e7a', '#9098a4', '#c6ccd6'];
export const COMET_NUC_RGB = rampRgb(COMET_NUC);

/** Stargate aperture energy ramps (emissive glow), by colorway. */
export const STARGATE_ENERGY_RAMPS = {
  cyan: ['#04121e', '#0a3048', '#147088', '#2ab0c8', '#7ce0f0', '#ffffff'],
  violet: ['#100428', '#2a0e58', '#5020a0', '#8a4ce0', '#c090f8', '#ffffff'],
  teal: ['#04201a', '#0a4838', '#148868', '#2ec8a0', '#7ef0d0', '#ffffff'],
};
export const STARGATE_ENERGY_RAMP_RGB = Object.fromEntries(
  Object.entries(STARGATE_ENERGY_RAMPS).map(([k, v]) => [k, rampRgb(v)]),
);

/** Top-down galaxy colorways: warm core, cooler arms/disc, dark dust. */
export const GALAXY_PALETTES = {
  classic: { core: [255, 238, 200], arm: [150, 180, 255], dust: [60, 30, 24] },
  golden: { core: [255, 224, 160], arm: [232, 192, 132], dust: [70, 42, 28] },
  azure: { core: [222, 236, 255], arm: [120, 170, 255], dust: [40, 34, 64] },
  rose: { core: [255, 220, 226], arm: [214, 150, 212], dust: [62, 28, 42] },
  emerald: { core: [226, 255, 232], arm: [120, 212, 172], dust: [28, 52, 42] },
};
