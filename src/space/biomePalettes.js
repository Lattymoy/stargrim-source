// ─────────────────────────────────────────────────────────────
// Biome palettes — the SINGLE SOURCE OF TRUTH for surface + planetoid colour.
//
// Each surface TYPE carries an ordered list of colour VARIANTS. variant[0] is
// the LOCKED look; untagged = NORMAL tier, tier:'alien' / tier:'exotic' are the
// signature tiers. Every variant defines a 6-stop ground `ramp` + `accent`;
// richer types add named material keys (SCORCHED: lavaBase/lavaHot; VERDANT:
// grass/dirt/water{shallow,deep,foam,sand}/flora[]).
//
// BOTH the planet-surface renderer (prototypes/surface-view.html + src/morph/rover.js)
// AND the in-space celestial renderers (src/space/celestial/*) read from here,
// so a body's biome type + colour matches 1-to-1 on the ground and in orbit.
//
// Celestial planetType / body type -> biome type:
//   moon -> LUNAR   barren -> BARREN   ice -> ICE
//   scorched -> SCORCHED   temperate -> VERDANT
// (gas_giant + station are deferred and keep their own palettes for now.)
//
// Extracted verbatim from surface-view's PLANETS table (byte-verified equal).
// ─────────────────────────────────────────────────────────────

/** Ordered colour variants per surface biome type. variant[0] = locked look. */
export const BIOME_VARIANTS = {
  // gas giants have no terrain -- the "variant" is the atmosphere's colour ramp (a key into GAS_RAMPS),
  // listed in the SAME order as GAS_VARIANTS so bodyVariant(seed) % 4 selects the ramp the orbital body
  // already renders (the dive matches the planet you entered).
  GAS: [
    { name: 'Jovian', key: 'jovian' },
    { name: 'Saturn', key: 'saturn' },
    { name: 'Neptune', key: 'neptune' },
    { name: 'Jade', key: 'jade' },
  ],
  LUNAR: [
    {
      name: 'Regolith',
      ramp: ['#1a1a1e', '#34343a', '#52525a', '#74747e', '#9a9aa4', '#c6c6ce'],
      accent: '#c6c6ce',
    },
    {
      name: 'Rust',
      ramp: ['#1a1410', '#352a22', '#54443a', '#7a6052', '#a4826c', '#cdaa90'],
      accent: '#cdaa90',
    },
    {
      name: 'Basalt',
      ramp: ['#141418', '#26262e', '#3c3c46', '#565662', '#74747e', '#9a9aa2'],
      accent: '#9a9aa2',
    },
    {
      name: 'Verdigris',
      tier: 'alien',
      ramp: ['#0e1a18', '#1c302c', '#2e4a44', '#447060', '#6a9a84', '#9accb0'],
      accent: '#9accb0',
    },
    {
      name: 'Amethyst',
      tier: 'alien',
      ramp: ['#181426', '#2c2442', '#443a64', '#615488', '#897ab0', '#b8aad8'],
      accent: '#b8aad8',
    },
    {
      name: 'Ember',
      tier: 'exotic',
      ramp: ['#1a0a0a', '#341412', '#56221c', '#82382a', '#b85a3c', '#e89060'],
      accent: '#ff9a50',
    },
    {
      name: 'Bloom',
      tier: 'exotic',
      ramp: ['#1c0e1a', '#382034', '#5e3656', '#8a527e', '#b87aaa', '#e8aad6'],
      accent: '#ff9ae0',
    },
    {
      name: 'Slate',
      ramp: ['#15171c', '#2a2e36', '#434a56', '#626c7c', '#8893a4', '#b4bece'],
      accent: '#b4bece',
    },
    {
      name: 'Copper',
      tier: 'alien',
      ramp: ['#1c120a', '#341f12', '#56341c', '#82522a', '#b07e44', '#dcae6c'],
      accent: '#e8be78',
    },
    {
      name: 'Mint',
      tier: 'alien',
      ramp: ['#141c18', '#26342c', '#3e5044', '#5c7060', '#869c84', '#bcd4b8'],
      accent: '#c8e8c0',
    },
    {
      name: 'Aurora',
      tier: 'exotic',
      ramp: ['#10201c', '#1e3a36', '#345e58', '#56807c', '#88aaa0', '#c0d8cc'],
      accent: '#a0f0c0',
    },
    {
      name: 'Goldleaf',
      tier: 'exotic',
      ramp: ['#1a1408', '#342812', '#5a4620', '#886c30', '#b89848', '#e8cc70'],
      accent: '#ffe080',
    },
  ],
  BARREN: [
    {
      name: 'Ochre',
      ramp: ['#1c1610', '#352a1e', '#54442f', '#7a6446', '#a48a64', '#cdb48c'],
      accent: '#cdb48c',
    },
    {
      name: 'Red Mesa',
      ramp: ['#1c1008', '#3a1e12', '#5e3220', '#864c30', '#b06e44', '#d49460'],
      accent: '#d49460',
    },
    {
      name: 'Pale Dust',
      ramp: ['#22201c', '#3c382f', '#5a5446', '#7e765f', '#a89c7e', '#d2c6a4'],
      accent: '#d2c6a4',
    },
    {
      name: 'Jade',
      tier: 'alien',
      ramp: ['#0e1a10', '#1e3220', '#345434', '#4e7a4c', '#74a66e', '#a4d49a'],
      accent: '#a4d49a',
    },
    {
      name: 'Cobalt',
      tier: 'alien',
      ramp: ['#0c1424', '#1a2848', '#2e4474', '#4868a4', '#7494d0', '#acc6f0'],
      accent: '#acc6f0',
    },
    {
      name: 'Coral',
      tier: 'exotic',
      ramp: ['#1e0e12', '#3c1c26', '#62303e', '#90505a', '#c0807e', '#ecb6a4'],
      accent: '#ff9e88',
    },
    {
      name: 'Void',
      tier: 'exotic',
      ramp: ['#0a0812', '#161024', '#281e44', '#42386e', '#6a5ca0', '#a898e0'],
      accent: '#c0a8ff',
    },
    {
      name: 'Sienna',
      ramp: ['#1a1008', '#321e10', '#52341c', '#7a5230', '#a87a48', '#d0a468'],
      accent: '#d0a468',
    },
    {
      name: 'Teal Ridge',
      tier: 'alien',
      ramp: ['#0c1a18', '#193230', '#2c504c', '#477470', '#6f9e98', '#a0ccc4'],
      accent: '#a0ccc4',
    },
    {
      name: 'Plum',
      tier: 'alien',
      ramp: ['#160e16', '#2c1e2e', '#48344a', '#664e68', '#8a7088', '#b4a0b0'],
      accent: '#c8a8c0',
    },
    {
      name: 'Neon Sand',
      tier: 'exotic',
      ramp: ['#16160a', '#2c2c10', '#4c4c1c', '#72702a', '#a0a040', '#d8d860'],
      accent: '#f0ff40',
    },
    {
      name: 'Frostfire',
      tier: 'exotic',
      ramp: ['#101822', '#1e3040', '#345266', '#587a88', '#88aaae', '#c0dcd8'],
      accent: '#ff60c0',
    },
  ],
  ICE: [
    {
      name: 'Glacier',
      ramp: ['#1c2a36', '#33485a', '#54707f', '#7c9aa6', '#a8c4cc', '#e6f2f6'],
      accent: '#e6f2f6',
    },
    {
      name: 'Methane',
      ramp: ['#16203a', '#283c64', '#40608e', '#6088b4', '#92b6d8', '#e0eefa'],
      accent: '#e0eefa',
    },
    {
      name: 'Rime Grey',
      ramp: ['#20262a', '#384248', '#56666c', '#7a8a90', '#a4b4ba', '#dde8ec'],
      accent: '#dde8ec',
    },
    {
      name: 'Amethyst',
      tier: 'alien',
      ramp: ['#1a1a36', '#2e2c58', '#48487e', '#6868a8', '#9494ce', '#d0d0f0'],
      accent: '#e0e0fa',
    },
    {
      name: 'Jade',
      tier: 'alien',
      ramp: ['#142a2a', '#244a46', '#3a706a', '#589690', '#88c2ba', '#caeee8'],
      accent: '#e0faf4',
    },
    {
      name: 'Rose',
      tier: 'exotic',
      ramp: ['#2a1626', '#4a2842', '#704066', '#9c6090', '#ca90bc', '#f0cae4'],
      accent: '#fae0f0',
    },
    {
      name: 'Spectral',
      tier: 'exotic',
      ramp: ['#10202c', '#1c3c50', '#2c6478', '#3c96a0', '#70cccc', '#c0f6f0'],
      accent: '#60ffe0',
    },
    {
      name: 'Frostbite',
      ramp: ['#101c2a', '#1e3650', '#305676', '#507aa0', '#7ea2c4', '#bcd8ec'],
      accent: '#cce4f8',
    },
    {
      name: 'Citrine',
      tier: 'alien',
      ramp: ['#26221a', '#403828', '#605638', '#86784e', '#b0a06c', '#e0d49a'],
      accent: '#f0e4b0',
    },
    {
      name: 'Verdant',
      tier: 'alien',
      ramp: ['#142824', '#26463e', '#3c6c60', '#5c9484', '#8cc0ae', '#cae8da'],
      accent: '#dcf4e4',
    },
    {
      name: 'Prism',
      tier: 'exotic',
      ramp: ['#16182c', '#283050', '#3e5a7c', '#6a78b0', '#a890c8', '#e8c0e0'],
      accent: '#80f0ff',
    },
    {
      name: 'Ultraviolet',
      tier: 'exotic',
      ramp: ['#160a26', '#2a1648', '#442a72', '#62489c', '#8a72c4', '#bcaae8'],
      accent: '#c060ff',
    },
  ],
  SCORCHED: [
    {
      name: 'Molten',
      ramp: ['#0c0a0a', '#1c1614', '#2e2420', '#443630', '#5e4a40', '#7a6052'],
      accent: '#ff7a28',
      lavaBase: '#280c08',
      lavaHot: '#ffa235',
    },
    {
      name: 'Blue Hot',
      ramp: ['#0a0a10', '#161622', '#242436', '#36364c', '#4a4a64', '#62627e'],
      accent: '#4aa0ff',
      lavaBase: '#0a1024',
      lavaHot: '#cfe6ff',
    },
    {
      name: 'Sulfur',
      ramp: ['#100e06', '#221e10', '#3a341c', '#564c2c', '#74683c', '#948650'],
      accent: '#e0d040',
      lavaBase: '#241c06',
      lavaHot: '#f4e466',
    },
    {
      name: 'Verdant',
      tier: 'alien',
      ramp: ['#0a0c08', '#161c12', '#28301e', '#3e482e', '#586440', '#788654'],
      accent: '#80ff40',
      lavaBase: '#0a1c06',
      lavaHot: '#aaff50',
    },
    {
      name: 'Violet',
      tier: 'alien',
      ramp: ['#0c0a10', '#1a1622', '#2c2638', '#443a54', '#5e5274', '#7c6e98'],
      accent: '#c060ff',
      lavaBase: '#1a0a24',
      lavaHot: '#d080ff',
    },
    {
      name: 'Plasma',
      tier: 'exotic',
      ramp: ['#0a1418', '#142a30', '#22444c', '#346068', '#508488', '#74acac'],
      accent: '#ff40c0',
      lavaBase: '#240a1c',
      lavaHot: '#ff70e0',
    },
    {
      name: 'Toxic',
      tier: 'exotic',
      ramp: ['#0c1006', '#1a220e', '#2e3a18', '#465824', '#647c34', '#88a448'],
      accent: '#c0ff20',
      lavaBase: '#1c2406',
      lavaHot: '#e0ff40',
    },
    {
      name: 'Ashen',
      ramp: ['#0c0c0e', '#1a1a1e', '#2c2c30', '#444448', '#5e5e62', '#7a7a7e'],
      accent: '#e85030',
      lavaBase: '#200606',
      lavaHot: '#e04020',
    },
    {
      name: 'Cyan Flow',
      tier: 'alien',
      ramp: ['#08100e', '#12201e', '#203432', '#344c48', '#4c6862', '#688680'],
      accent: '#40e0d0',
      lavaBase: '#06201c',
      lavaHot: '#60f0e0',
    },
    {
      name: 'Rose Magma',
      tier: 'alien',
      ramp: ['#100a0c', '#221619', '#382428', '#523840', '#6e525c', '#8a7078'],
      accent: '#ff6080',
      lavaBase: '#240810',
      lavaHot: '#ff90a8',
    },
    {
      name: 'Void Fire',
      tier: 'exotic',
      ramp: ['#0a0810', '#15121f', '#221e30', '#322c44', '#443c58', '#564e6c'],
      accent: '#a040ff',
      lavaBase: '#160628',
      lavaHot: '#c080ff',
    },
  ],
  VERDANT: [
    {
      name: 'Verdant',
      ramp: ['#23211a', '#34301f', '#4a4326', '#5e5630', '#746a3c', '#8c8150'],
      accent: '#6fa848',
      grass: '#3a6e28',
      dirt: '#6a5034',
      water: {
        shallow: '#4c8a8a',
        deep: '#14365c',
        foam: '#cae2e4',
        sand: '#c2b086',
      },
      flora: ['#1f3a14', '#315c20', '#4c8030', '#6fa848'],
    },
    {
      name: 'Autumn',
      ramp: ['#211a14', '#36281b', '#4e3a24', '#664c2c', '#80623a', '#9c7c4c'],
      accent: '#c8923a',
      grass: '#8a6a22',
      dirt: '#5a3e26',
      water: {
        shallow: '#3e7a78',
        deep: '#123048',
        foam: '#d0dcd6',
        sand: '#b09868',
      },
      flora: ['#4a2810', '#7a4818', '#b0742a', '#d8a83c'],
    },
    {
      name: 'Savanna',
      ramp: ['#26221a', '#3c3622', '#56502e', '#6e663a', '#8a8048', '#a89c5e'],
      accent: '#a8b048',
      grass: '#7e8a3a',
      dirt: '#9a7a4c',
      water: {
        shallow: '#5a9a8a',
        deep: '#184a52',
        foam: '#d4e4dc',
        sand: '#cdb87e',
      },
      flora: ['#3a4416', '#5c6e22', '#869434', '#b0c048'],
    },
    {
      name: 'Amethyst',
      tier: 'alien',
      ramp: ['#1c1826', '#2e2640', '#443a5e', '#5a4e7a', '#746698', '#8e80b4'],
      accent: '#c084e8',
      grass: '#7a4ca0',
      dirt: '#4a2e58',
      water: {
        shallow: '#7a5aa8',
        deep: '#2c1a52',
        foam: '#e0d0ee',
        sand: '#a890b8',
      },
      flora: ['#3a1c52', '#5a2e7e', '#8050a8', '#b084d8'],
    },
    {
      name: 'Vermillion',
      tier: 'alien',
      ramp: ['#1e1612', '#34221a', '#4a3424', '#604430', '#7a5a3c', '#94724c'],
      accent: '#e8703a',
      grass: '#a8542c',
      dirt: '#5a2e1e',
      water: {
        shallow: '#3e8a86',
        deep: '#123c46',
        foam: '#d0e0dc',
        sand: '#b09060',
      },
      flora: ['#5a2410', '#84401a', '#b8682a', '#e0983c'],
    },
    {
      name: 'Spectral',
      tier: 'exotic',
      ramp: ['#161e2a', '#243a4a', '#365e66', '#4a8480', '#70b0a0', '#a0d8c8'],
      accent: '#40f0d0',
      grass: '#28c0a8',
      dirt: '#a04088',
      water: {
        shallow: '#6a50d0',
        deep: '#241060',
        foam: '#e0d0ff',
        sand: '#b890d0',
      },
      flora: ['#107060', '#1aa890', '#30d0b8', '#60f0d8'],
    },
    {
      name: 'Coral',
      tier: 'exotic',
      ramp: ['#241620', '#421e34', '#62304e', '#885070', '#b07a98', '#d8aac0'],
      accent: '#ff80c0',
      grass: '#e06aa0',
      dirt: '#7a3a58',
      water: {
        shallow: '#40c0a0',
        deep: '#0e4a4a',
        foam: '#e0fff0',
        sand: '#e0b0a0',
      },
      flora: ['#a02860', '#d04888', '#f070b0', '#ffa0d0'],
    },
    {
      name: 'Boreal',
      ramp: ['#1a1e18', '#283022', '#3a4630', '#4c5c3e', '#62744e', '#7a8e62'],
      accent: '#4e7a44',
      grass: '#2a4a22',
      dirt: '#4e4232',
      water: {
        shallow: '#3a6e84',
        deep: '#0e2844',
        foam: '#c8dce4',
        sand: '#9aa090',
      },
      flora: ['#142a10', '#244418', '#386026', '#4e7a3a'],
    },
    {
      name: 'Cyan Fields',
      tier: 'alien',
      ramp: ['#1a221e', '#2c3a30', '#42584a', '#567060', '#6e8e78', '#88aa92'],
      accent: '#40c0a0',
      grass: '#2e9e84',
      dirt: '#4a5e50',
      water: {
        shallow: '#3aa8a0',
        deep: '#0e4a52',
        foam: '#d0f0ec',
        sand: '#a8c0b0',
      },
      flora: ['#147060', '#1e9c84', '#34c4a4', '#58e8c0'],
    },
    {
      name: 'Neon Jungle',
      tier: 'exotic',
      ramp: ['#141e14', '#26381f', '#3a5a2c', '#4e7e38', '#68a448', '#88cc5c'],
      accent: '#60ff40',
      grass: '#3ad828',
      dirt: '#5a4a6a',
      water: {
        shallow: '#7a48c0',
        deep: '#2a0e58',
        foam: '#e0d0ff',
        sand: '#b890d0',
      },
      flora: ['#1aa810', '#34d420', '#5af030', '#88ff50'],
    },
    {
      name: 'Sunset',
      tier: 'exotic',
      ramp: ['#221612', '#3a241a', '#543628', '#704a34', '#906044', '#b07c58'],
      accent: '#ff8050',
      grass: '#e07850',
      dirt: '#7a4030',
      water: {
        shallow: '#c0a040',
        deep: '#5a3a10',
        foam: '#fff0d0',
        sand: '#e0b070',
      },
      flora: ['#a83820', '#d85e30', '#f08840', '#ffb060'],
    },
  ],
};

/** Surface feature key per biome type (drives the terrain detailing). */
export const BIOME_FEATURE = {
  LUNAR: 'craters',
  BARREN: 'peaks',
  ICE: 'ice',
  SCORCHED: 'lava',
  VERDANT: 'temperate',
};

/** Biome types whose bodies are self-lit (emissive) in space. */
export const BIOME_EMISSIVE = ['SCORCHED'];

/** Celestial planetType / body type -> biome type. */
export const CELESTIAL_TO_BIOME = {
  barren: 'BARREN',
  moon: 'LUNAR',
  ice: 'ICE',
  scorched: 'SCORCHED',
  temperate: 'VERDANT',
  gas_giant: 'GAS', // atmosphere flight dive (no surface); the variant is the body's gas ramp
};

/** Number of colour variants a biome type has. */
export function variantCount(biome) {
  const v = BIOME_VARIANTS[biome];
  return v ? v.length : 0;
}

/**
 * The deterministic per-body render seed: FNV-1a over `${systemSeed}|${id}`.
 * THE single source for a body's seed — the in-space flight view, the schematic /
 * map, and the surface variant rule (bodyVariant) all derive from this, so a body
 * is the same in every view. Combining the system seed with the body id stops the
 * generator's index-named bodies (every system has a "planet_0") from colliding.
 * @param {number} systemSeed
 * @param {string} id - the body id (callers pass a stable id; fall back to type)
 */
export function bodyRenderSeed(systemSeed, id) {
  let h = 2166136261 >>> 0;
  const s = `${systemSeed >>> 0}|${id}`;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/**
 * The variant index a body shows, derived deterministically from the system
 * seed + the body's id. The SAME rule is used by the in-space renderer and the
 * surface, so a body's colour is identical in both places. Mirrors the celestial
 * FNV-1a body seed (bodyRenderSeed) so existing per-body identity is preserved.
 * @param {number} systemSeed
 * @param {string} bodyId
 * @param {string} biome - a BIOME_VARIANTS key
 */
export function bodyVariant(systemSeed, bodyId, biome) {
  const n = variantCount(biome);
  if (!n) return 0;
  return bodyRenderSeed(systemSeed, bodyId) % n;
}
