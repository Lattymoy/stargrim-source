// ─────────────────────────────────────────────────────────────
// SystemGenerator
//
// Procedural building blocks for solar systems: name generation
// (planet / moon / star), planet-type assignment by orbital band,
// and star classes. Everything is driven by a seeded rng (see
// rng.js) so a seed reproduces the same system.
//
// PHASE 1 scope: the generator PRIMITIVES below. The full
// `generateSystem(seed)` that assembles a complete, validateSystem
// -passing definition (star + N planets + orbits + moons + station)
// is Phase 2 and lands here. See [[Space Integration Arc]].
//
// Ported from project-starfire engine/generation/SystemGenerator.js
// (makeRng extracted to rng.js).
// ─────────────────────────────────────────────────────────────

// ── Name generation ──

const PREFIXES = [
  'Vel',
  'Kyr',
  'Thal',
  'Zeph',
  'Cor',
  'Aur',
  'Nyx',
  'Sol',
  'Dra',
  'Vor',
  'Hex',
  'Kel',
  'Mar',
  'Cyn',
  'Tor',
  'Eld',
  'Pho',
  'Ash',
  'Bre',
  'Cal',
  'Fen',
  'Gal',
  'Ith',
  'Jas',
  'Lun',
  'Mol',
  'Ner',
  'Osk',
  'Pyr',
  'Ryn',
  'Sev',
  'Vin',
];

const MIDS = [
  'ar',
  'en',
  'or',
  'al',
  'un',
  'ix',
  'on',
  'ex',
  'an',
  'ir',
  'os',
  'el',
  'us',
  'im',
  'ak',
  'oth',
];

const SUFFIXES = [
  'is',
  'os',
  'ax',
  'on',
  'us',
  'ar',
  'ex',
  'ith',
  'al',
  'en',
  'ur',
  'ia',
  'um',
  'yx',
  'or',
  'ek',
];

const MOON_SUFFIXES = ['a', 'b', 'is', 'on', 'os', 'ix', 'i', 'us'];

const STAR_PREFIXES = [
  'A',
  'B',
  'C',
  'D',
  'E',
  'F',
  'G',
  'H',
  'K',
  'L',
  'M',
  'N',
  'R',
  'S',
  'T',
  'V',
];

const STAR_NAMES = [
  'ATLAS',
  'NOVA',
  'FORGE',
  'CREST',
  'PRIME',
  'DRIFT',
  'CAIRN',
  'SPIRE',
  'AEGIS',
  'VANGUARD',
  'HERALD',
  'BASTION',
  'VERTEX',
  'ZENITH',
  'CRUCIBLE',
  'SENTINEL',
  'OBSIDIAN',
  'EMBER',
  'FULCRUM',
];

/**
 * Generate a planet / system name.
 * @param {() => number} rng - seeded rng
 * @returns {string}
 */
export function generatePlanetName(rng) {
  const pre = PREFIXES[Math.floor(rng() * PREFIXES.length)];
  const useMid = rng() > 0.4;
  const mid = useMid ? MIDS[Math.floor(rng() * MIDS.length)] : '';
  const suf = SUFFIXES[Math.floor(rng() * SUFFIXES.length)];
  return pre + mid + suf;
}

/**
 * Generate a moon name from its parent planet name.
 * @param {string} parentName
 * @param {() => number} rng
 * @returns {string}
 */
export function generateMoonName(parentName, rng) {
  const style = rng();
  if (style < 0.4) {
    // Short suffix on the parent name.
    const suf = MOON_SUFFIXES[Math.floor(rng() * MOON_SUFFIXES.length)];
    const base = parentName.length > 4 ? parentName.slice(0, -2) : parentName;
    return base + '-' + suf.toUpperCase();
  }
  // Independent short name.
  const pre = PREFIXES[Math.floor(rng() * PREFIXES.length)];
  const suf = MOON_SUFFIXES[Math.floor(rng() * MOON_SUFFIXES.length)];
  return pre + suf;
}

/**
 * Generate a star designation, e.g. "K42-ATLAS".
 * @param {() => number} rng
 * @returns {string}
 */
export function generateStarName(rng) {
  const letter = STAR_PREFIXES[Math.floor(rng() * STAR_PREFIXES.length)];
  const num = Math.floor(rng() * 99) + 1;
  const name = STAR_NAMES[Math.floor(rng() * STAR_NAMES.length)];
  return `${letter}${num}-${name}`;
}

// ── Planet types ──

const PLANET_TYPES = {
  scorched: {
    name: 'Scorched',
    colors: [
      [180, 100, 60],
      [200, 120, 50],
      [160, 80, 40],
      [190, 90, 55],
    ],
    desc: 'Volcanic surface, extreme heat',
  },
  temperate: {
    name: 'Temperate',
    colors: [
      [70, 130, 90],
      [80, 140, 100],
      [60, 120, 85],
      [90, 150, 110],
    ],
    desc: 'Habitable, diverse biomes',
  },
  gas_giant: {
    name: 'Gas Giant',
    colors: [
      [160, 120, 80],
      [170, 130, 90],
      [150, 110, 70],
      [180, 140, 100],
    ],
    desc: 'Massive atmosphere, no solid surface',
  },
  ice: {
    name: 'Ice',
    colors: [
      [140, 180, 200],
      [150, 190, 210],
      [130, 170, 195],
      [160, 200, 220],
    ],
    desc: 'Frozen surface, sparse atmosphere',
  },
  barren: {
    name: 'Barren',
    colors: [
      [120, 110, 100],
      [130, 120, 110],
      [110, 100, 90],
      [140, 130, 120],
    ],
    desc: 'Rocky, no atmosphere',
  },
};

// Type probability by orbital band (inner -> outer). Each row sums to 1.
const ORBIT_TYPE_WEIGHTS = {
  inner: { scorched: 0.5, barren: 0.3, temperate: 0.15, gas_giant: 0.05, ice: 0 },
  middle: { temperate: 0.35, gas_giant: 0.3, barren: 0.15, scorched: 0.1, ice: 0.1 },
  outer: { ice: 0.4, gas_giant: 0.3, barren: 0.2, temperate: 0.05, scorched: 0.05 },
};

/**
 * Pick a planet type weighted by orbital band.
 * @param {'inner'|'middle'|'outer'} orbit
 * @param {() => number} rng
 * @returns {{ type: string, name: string, color: number[], desc: string }}
 */
export function generatePlanetType(orbit, rng) {
  const weights = ORBIT_TYPE_WEIGHTS[orbit] || ORBIT_TYPE_WEIGHTS.middle;
  const roll = rng();
  let cumulative = 0;
  let type = 'barren';

  for (const [t, w] of Object.entries(weights)) {
    cumulative += w;
    if (roll < cumulative) {
      type = t;
      break;
    }
  }

  const info = PLANET_TYPES[type];
  const color = info.colors[Math.floor(rng() * info.colors.length)];
  return { type, name: info.name, color, desc: info.desc };
}

// ── Star classes ──

const STAR_CLASSES = {
  red_giant: { name: 'Red Giant', color: [220, 80, 40], size: 400, damageRadius: 60 },
  blue_giant: { name: 'Blue Giant', color: [80, 140, 240], size: 110, damageRadius: 22 },
  yellow_dwarf: { name: 'Yellow Dwarf', color: [240, 220, 100], size: 60, damageRadius: 15 },
  white_dwarf: { name: 'White Dwarf', color: [230, 230, 250], size: 35, damageRadius: 10 },
  red_dwarf: { name: 'Red Dwarf', color: [180, 60, 40], size: 40, damageRadius: 12 },
};

/**
 * Look up a star class by id, falling back to yellow_dwarf.
 * @param {string} classId
 * @returns {{ name: string, color: number[], size: number, damageRadius: number }}
 */
export function getStarClass(classId) {
  return STAR_CLASSES[classId] || STAR_CLASSES.yellow_dwarf;
}

/** All star class ids (for the Phase 2 generator to pick from). */
export function getStarClassIds() {
  return Object.keys(STAR_CLASSES);
}
