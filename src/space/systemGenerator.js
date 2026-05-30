// ─────────────────────────────────────────────────────────────
// SystemGenerator
//
// Procedural building blocks plus the full system assembler.
// Name generation (planet / moon / star), planet-type assignment by
// orbital band, star classes, and generateSystem(seed) which lays
// out a complete, validateSystem-passing solar system. All driven by
// a seeded rng (see rng.js) so a seed reproduces the same system.
//
// Ported from project-starfire engine/generation/SystemGenerator.js
// (makeRng extracted to rng.js). The full generateSystem below is
// net-new - Starfire only ever hand-authored a single system.
// ─────────────────────────────────────────────────────────────

import { makeRng } from './rng.js';
import { validateSystem } from './orbitalMechanics.js';
import { STAR_CLASS_COLORS } from './celestial/palette.js';

const TAU = Math.PI * 2;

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
  overactive: { name: 'Overactive', color: [220, 235, 255], size: 80, damageRadius: 40 },
  active: { name: 'Active', color: [245, 200, 90], size: 64, damageRadius: 18 },
  dying: { name: 'Dying', color: [110, 200, 150], size: 52, damageRadius: 10 },
};

/**
 * Look up a star class by id, falling back to active.
 * @param {string} classId
 * @returns {{ name: string, color: number[], size: number, damageRadius: number }}
 */
export function getStarClass(classId) {
  return STAR_CLASSES[classId] || STAR_CLASSES.active;
}

/** All star class ids (for the Phase 2 generator to pick from). */
export function getStarClassIds() {
  return Object.keys(STAR_CLASSES);
}

// ── Full system generator ──

// Star class weights - active common, overactive uncommon, dying very rare.
const STAR_CLASS_WEIGHTS = {
  active: 0.6,
  overactive: 0.32,
  dying: 0.08,
};

/**
 * Pick a star class from the weighted distribution (active common,
 * dying very rare). Exported so the galaxy generator can label a node
 * with the exact class the system will generate into.
 * @param {() => number} rng
 * @returns {string}
 */
export function pickStarClass(rng) {
  const roll = rng();
  let cumulative = 0;
  let chosen = 'active';
  for (const [id, w] of Object.entries(STAR_CLASS_WEIGHTS)) {
    cumulative += w;
    if (roll < cumulative) {
      chosen = id;
      break;
    }
  }
  return chosen;
}

// Planet render size by type (deterministic from rng).
function planetSizeFor(type, rng) {
  if (type === 'gas_giant') return Math.round(90 + rng() * 30); // 90-120
  if (type === 'temperate') return Math.round(70 + rng() * 25); // 70-95
  return Math.round(55 + rng() * 35); // 55-90
}

// Orbital band for a planet index within the system.
function bandFor(index, count) {
  const frac = count <= 1 ? 0 : index / (count - 1);
  if (frac < 0.34) return 'inner';
  if (frac < 0.67) return 'middle';
  return 'outer';
}

/**
 * Generate a complete solar system from a seed. Deterministic: the
 * same seed always produces an identical, validateSystem-passing
 * definition. This is the procedural-but-known galaxy (Pillar 2).
 * @param {number} seed
 * @returns {object} system definition (see OrbitalMechanics shape)
 */
export function generateSystem(seed) {
  const rng = makeRng(seed);

  // ── Star ──
  const classId = pickStarClass(rng);
  const star = getStarClass(classId);
  const colorSet = STAR_CLASS_COLORS[classId];
  const starColor = colorSet[Math.floor(makeRng((seed ^ 0x5ca1e) >>> 0)() * colorSet.length)];
  const starName = generateStarName(rng);
  const center = {
    id: `star_${seed}`,
    name: starName,
    type: 'star',
    class: classId,
    starColor,
    x: 0,
    y: 0,
    size: star.size,
    color: star.color.slice(),
    collisionRadius: Math.max(20, Math.round(star.size * 0.1)),
    damageRadius: star.damageRadius,
    rotationPeriod: Math.round(600 + rng() * 600), // 10-20 min, slow
  };

  // ── Planets ──
  const planetCount = 2 + Math.floor(rng() * 4); // 2-5
  const planets = [];
  let radius = 150 + rng() * 100; // first orbit 150-250
  for (let i = 0; i < planetCount; i++) {
    if (i > 0) radius += 90 + rng() * 120; // gap 90-210, strictly increasing
    const band = bandFor(i, planetCount);
    const pType = generatePlanetType(band, rng);
    const name = generatePlanetName(rng);
    const size = planetSizeFor(pType.type, rng);
    const periodFactor = 6 + rng() * 3; // outer planets slower

    const planet = {
      id: `planet_${i}`,
      name,
      type: pType.type,
      typeName: pType.name,
      size,
      color: pType.color.slice(),
      collisionRadius: Math.max(4, Math.round(size * 0.12)),
      orbitRadius: Math.round(radius),
      orbitPeriod: Math.round(radius * periodFactor),
      rotationPeriod: Math.round(150 + rng() * 400), // day length 150-550
      orbitOffset: rng() * TAU,
    };

    // ── Moon (gas giants always; others ~50%) ──
    const moonRoll = rng();
    if (pType.type === 'gas_giant' || moonRoll < 0.5) {
      const moonPeriod = Math.round(60 + rng() * 60); // 60-120
      planet.moon = {
        id: `moon_${i}`,
        name: generateMoonName(name, rng),
        size: Math.round(18 + rng() * 14), // 18-32
        color: [120, 120, 110],
        collisionRadius: 4,
        orbitRadius: Math.round(22 + rng() * 14), // 22-36
        orbitPeriod: moonPeriod,
        rotationPeriod: moonPeriod, // tidally locked
        orbitOffset: rng() * TAU,
      };
    }

    planets.push(planet);
  }

  const outerRadius = planets[planets.length - 1].orbitRadius;

  // ── Station (orbits a non-innermost planet) ──
  const stationRoll = rng();
  let station;
  if (stationRoll < 0.55 && planets.length >= 2) {
    const parentIdx = 1 + Math.floor(rng() * (planets.length - 1));
    const parent = planets[parentIdx];
    station = {
      id: `station_${seed}`,
      name: `${parent.name} Station`,
      parentPlanet: parent.id,
      orbitRadius: Math.round(30 + rng() * 15), // 30-45
      orbitPeriod: Math.round(800 + rng() * 400), // 800-1200
      orbitOffset: rng() * TAU,
      size: Math.round(35 + rng() * 10),
      color: [160, 170, 190],
      collisionRadius: 10,
      dockRadius: 16,
    };
  }

  // ── Asteroid belt (sits in a gap, slow drift) ──
  const beltRoll = rng();
  let asteroidBelt;
  if (beltRoll < 0.55 && planets.length >= 2) {
    // Place between two random adjacent planet orbits.
    const gapIdx = Math.floor(rng() * (planets.length - 1));
    const inner = planets[gapIdx].orbitRadius;
    const outer = planets[gapIdx + 1].orbitRadius;
    asteroidBelt = {
      orbitRadius: Math.round((inner + outer) / 2),
      width: Math.round(8 + rng() * 8), // 8-16
      density: 30 + Math.floor(rng() * 20), // 30-49
      seed: (seed + 500) >>> 0,
    };
  }

  // ── Stargate (fixed, at the system edge; spawn anchor) ──
  const bounds = Math.round(outerRadius + 120);
  const stargate = {
    id: `gate_${seed}`,
    name: `${starName} Bridge`,
    x: 0,
    y: bounds,
    size: 90,
    collisionRadius: 26,
  };

  // ── Background stars (render-only; separate seed for stability) ──
  const bgRng = makeRng((seed + 999) >>> 0);
  const bgStars = [];
  for (let i = 0; i < 200; i++) {
    const angle = bgRng() * TAU;
    const dist = 200 + bgRng() * 300;
    const b = 80 + Math.floor(bgRng() * 175);
    bgStars.push({
      x: Math.cos(angle) * dist,
      y: Math.sin(angle) * dist,
      type: 'bgstar',
      size: bgRng() < 0.15 ? 2 : 1,
      color:
        bgRng() < 0.12
          ? [b, Math.floor(b * 0.85), Math.floor(b * 0.6)]
          : [Math.floor(b * 0.8), Math.floor(b * 0.9), b],
    });
  }

  const system = {
    id: `sys_${seed}`,
    name: starName,
    seed,
    bounds,
    spawn: { x: 0, y: bounds - 40 },
    spawnAngle: -Math.PI / 2,
    center,
    planets,
    stargate,
    bgStars,
  };
  if (station) system.station = station;
  if (asteroidBelt) system.asteroidBelt = asteroidBelt;

  // Defensive: the generator must never emit an invalid system.
  validateSystem(system);
  return system;
}
