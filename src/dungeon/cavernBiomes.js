// ── THE CAVERN'S BIOMES ──────────────────────────────────────────────────────────────────
// Cavern Integration Arc, Phase A. The list a cavern wears, built from the planet palettes
// the surface already uses -- so a cave under an ice world is an ice cave, and the two ends
// of a mouth agree about where they are.
//
// It was built inside the prototype's editor, which was fine while only the editor picked a
// biome. Entry made the SCENE pick one too, from a seed, and two constructions of the same
// list is how they drift. One list, imported by both.
import { BIOME_VARIANTS } from '../space/biomePalettes.js';

const hexRGB = (h) => [
  parseInt(h.slice(1, 3), 16),
  parseInt(h.slice(3, 5), 16),
  parseInt(h.slice(5, 7), 16),
];

// which surface treatment a planet type wears underground
const TYPE_TREAT = {
  SCORCHED: 'lava',
  ICE: 'ice',
  VERDANT: 'moss',
  BARREN: 'rock',
  LUNAR: 'rock',
};
const TYPE_NAME = {
  SCORCHED: 'Scorched',
  ICE: 'Ice',
  VERDANT: 'Verdant',
  BARREN: 'Barren',
  LUNAR: 'Lunar',
};

const BIOMES = [];
for (const [type, variants] of Object.entries(BIOME_VARIANTS)) {
  const tr = TYPE_TREAT[type] || 'rock';
  for (const v of variants) {
    // a cavern biome needs a ground colour ramp. Dive-only types (GAS giants,
    // added by the atmosphere-dive arc as {name, key} stubs) carry none and are
    // not cavern biomes -- skip, never crash the tool on a schema they don't share.
    if (!v.ramp) continue;
    let tintHex = null;
    if (tr === 'lava') tintHex = v.lavaHot || v.accent;
    else if (tr === 'ice') tintHex = v.accent;
    else if (tr === 'moss') tintHex = v.grass || v.accent;
    BIOMES.push({
      type,
      typeName: TYPE_NAME[type] || type,
      name: v.name,
      tier: v.tier || 'normal',
      rgb: v.ramp.map(hexRGB),
      treat: tr,
      tint: tintHex ? hexRGB(tintHex) : null,
    });
  }
}
// Derelict station: man-made interiors (not a planet biome). Metal ramps + a rust tint.
const STATIONS = [
  {
    name: 'Derelict',
    ramp: ['#14161a', '#22262e', '#333a44', '#48515e', '#646f7e', '#8a95a4'],
    rust: '#7a4a2a',
    glow: '#ff9a3c',
  },
  {
    name: 'Rusthulk',
    ramp: ['#171310', '#2a2018', '#40301f', '#5a4530', '#7a5d40', '#9c7c55'],
    rust: '#b5642a',
    glow: '#ff5a3c',
  },
  {
    name: 'Frostbound',
    ramp: ['#14181c', '#222a30', '#34424c', '#4a5e6a', '#688290', '#92aab6'],
    rust: '#5a7a86',
    glow: '#5ad0e6',
  },
];
STATIONS.forEach((s) =>
  BIOMES.push({
    type: 'STATION',
    typeName: 'Derelict Station',
    name: s.name,
    tier: 'normal',
    rgb: s.ramp.map(hexRGB),
    treat: 'station',
    tint: hexRGB(s.rust),
    glow: hexRGB(s.glow),
  }),
);
export { BIOMES, hexRGB };

/**
 * The biome a cavern seed wears. `biomeRoll` picks the planet type and `variantRoll` the
 * variant of it -- both come out of layoutFromSeed's own stream, so a seed is the whole
 * place: its rooms AND its colour. Stations are man-made and never rolled; they are chosen.
 */
export function biomeForRolls(biomeRoll, variantRoll) {
  const types = [...new Set(BIOMES.map((b) => b.type))].filter((t) => t !== 'STATION');
  const ptype = types[Math.min(types.length - 1, Math.floor(biomeRoll * types.length))];
  const ofType = BIOMES.filter((b) => b.type === ptype);
  return ofType[Math.min(ofType.length - 1, Math.floor(variantRoll * ofType.length))];
}
