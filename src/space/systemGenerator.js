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
import { childSeed } from './map/cosmosSeeds.js';
import { validateSystem } from './orbitalMechanics.js';
import { scaleFor, worldRadius } from './scale.js';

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

// Neutron systems are uniformly hostile: NO habitable band, ever (CANON). Same
// inner->outer gradient, but irradiated dead worlds only - scorched/barren inner,
// frozen barren/ice outer. Never temperate, never a green world.
const NEUTRON_ORBIT_WEIGHTS = {
  inner: { scorched: 0.6, barren: 0.4, ice: 0, temperate: 0, gas_giant: 0 },
  middle: { scorched: 0.4, barren: 0.5, ice: 0.1, temperate: 0, gas_giant: 0 },
  outer: { barren: 0.45, ice: 0.5, scorched: 0.05, temperate: 0, gas_giant: 0 },
};

/**
 * Pick a planet type weighted by orbital band.
 * @param {'inner'|'middle'|'outer'} orbit
 * @param {() => number} rng
 * @param {boolean} [hostile] neutron systems: irradiated, never temperate
 * @returns {{ type: string, name: string, color: number[], desc: string }}
 */
export function generatePlanetType(orbit, rng, hostile) {
  const table = hostile ? NEUTRON_ORBIT_WEIGHTS : ORBIT_TYPE_WEIGHTS;
  const weights = table[orbit] || table.middle;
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

// band = warm-zone CENTER on the 0..1 orbital ladder (0 = innermost orbit,
// 1 = outermost); bandWidth = full width of that zone. Output (heat) is encoded
// purely as where the band sits: hotter star -> band pushed outward, so the
// inner system cooks. white_dwarf's band sits inside the star (negative), so no
// orbit ever lands in it - a dead, all-cold system. THIS is the thermostat.
/**
 * @type {Record<string, { name: string; color: number[]; size: number; damageRadius: number; band: number; bandWidth: number; hostile?: boolean }>}
 */
const STAR_CLASSES = {
  red_giant: {
    name: 'Red Giant',
    color: [220, 80, 40],
    size: 400,
    damageRadius: 60,
    band: 0.68,
    bandWidth: 0.26,
  },
  blue_giant: {
    name: 'Blue Giant',
    color: [80, 140, 240],
    size: 110,
    damageRadius: 22,
    band: 0.85,
    bandWidth: 0.24,
  },
  yellow_dwarf: {
    name: 'Yellow Dwarf',
    color: [240, 220, 100],
    size: 60,
    damageRadius: 15,
    band: 0.48,
    bandWidth: 0.32,
  },
  white_dwarf: {
    name: 'White Dwarf',
    color: [230, 230, 250],
    size: 35,
    damageRadius: 10,
    band: -0.2,
    bandWidth: 0.2,
  },
  red_dwarf: {
    name: 'Red Dwarf',
    color: [180, 60, 40],
    size: 40,
    damageRadius: 12,
    band: 0.22,
    bandWidth: 0.22,
  },
  neutron_star: {
    name: 'Neutron Star',
    color: [200, 210, 255], // ice-white remnant (matches the neutron art ramp)
    size: 30, // tiny ultra-dense remnant
    damageRadius: 90, // brutal: the widest lethal zone (radiation + pulsar sweep)
    band: 0.25, // only drives the scorched->ice gradient; the hostile orbit
    bandWidth: 0.3, // table never yields temperate, so the system is never green
    hostile: true, // entire system irradiated; no habitable band (CANON)
  },
};

/**
 * Look up a star class by id, falling back to yellow_dwarf.
 * @param {string} classId
 * @returns {{ name: string, color: number[], size: number, damageRadius: number, band: number, bandWidth: number, hostile?: boolean }}
 */
export function getStarClass(classId) {
  return STAR_CLASSES[classId] || STAR_CLASSES.yellow_dwarf;
}

/** All star class ids (for the Phase 2 generator to pick from). */
export function getStarClassIds() {
  return Object.keys(STAR_CLASSES);
}

// ── Full system generator ──

// Star class weights - dwarfs common, giants rare.
const STAR_CLASS_WEIGHTS = {
  yellow_dwarf: 0.33,
  red_dwarf: 0.3,
  white_dwarf: 0.16,
  blue_giant: 0.11,
  red_giant: 0.08,
  neutron_star: 0.02, // RARE + the most dangerous class (CANON)
};

/**
 * Pick a star class from the weighted distribution (dwarfs common,
 * giants rare). Exported so the galaxy generator can label a node
 * with the exact class the system will generate into.
 * @param {() => number} rng
 * @returns {string}
 */
export function pickStarClass(rng) {
  const roll = rng();
  let cumulative = 0;
  let chosen = 'yellow_dwarf';
  for (const [id, w] of Object.entries(STAR_CLASS_WEIGHTS)) {
    cumulative += w;
    if (roll < cumulative) {
      chosen = id;
      break;
    }
  }
  return chosen;
}

// ── NEUTRON GATES (2026-07-19) ──────────────────────────────────────────
// A neutron star is never generated terrain. It exists ONLY where the run's
// gate network says it does (src/space/neutronGates.js), so any seed that
// rolls neutron takes a stable substitute instead.
//
// The substitution has to live HERE, at the derivation, because there are TWO
// consumers of a system seed's class -- the galaxy node (galaxyGen) and the
// system itself (generateSystem) -- and they derive it independently from the
// same seed. Substituting in only one of them makes the map lie: the node
// reads red dwarf and the system it opens generates a neutron star. Both call
// this, so they cannot disagree.
//
// Every non-neutron system stays byte-identical: the callers consume the same
// rng draw either way, and only the ~2% that rolled neutron change.

/** Did this seed roll neutron before substitution? (The home gate is placed on
 *  a node that WOULD have been one, so the map reads naturally.) */
export function rollsNeutron(seed) {
  return pickStarClass(makeRng(seed >>> 0)) === 'neutron_star';
}

/**
 * A stable non-neutron class for a seed that rolled neutron. Re-rolls off a
 * salted seed and takes the first non-neutron draw (the weights make that the
 * first draw 98% of the time); the bounded loop can never hang.
 * @param {number} seed
 * @returns {string}
 */
export function substituteStarClass(seed) {
  for (let i = 0; i < 8; i++) {
    const c = pickStarClass(makeRng(childSeed(seed >>> 0, 0x5b0 ^ i)));
    if (c !== 'neutron_star') return c;
  }
  return 'yellow_dwarf';
}

/**
 * The class a system seed actually presents as — the roll, with neutron
 * substituted away. THE one answer; both derivation points call it.
 * @param {number} seed
 * @returns {string}
 */
export function starClassFor(seed) {
  const rolled = pickStarClass(makeRng(seed >>> 0));
  return rolled === 'neutron_star' ? substituteStarClass(seed) : rolled;
}

// Planet render size by type (deterministic from rng).
function planetSizeFor(type, rng) {
  if (type === 'gas_giant') return Math.round(90 + rng() * 30); // 90-120
  if (type === 'temperate') return Math.round(70 + rng() * 25); // 70-95
  return Math.round(55 + rng() * 35); // 55-90
}

// Orbital band for a planet, RELATIVE to the star's warm zone (the thermostat).
// frac is the orbit's place on the 0..1 ladder; we compare it to the star's
// band center, so the same orbit index is scorched around a hot star and frozen
// around a dim one. inner = hotter than the band, middle = in it, outer = colder.
function bandFor(index, count, star) {
  const frac = count <= 1 ? 0.5 : index / (count - 1);
  const center = star && typeof star.band === 'number' ? star.band : 0.48;
  const halfW = (star && typeof star.bandWidth === 'number' ? star.bandWidth : 0.32) / 2;
  const d = frac - center;
  if (d < -halfW) return 'inner';
  if (d <= halfW) return 'middle';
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
  // NEUTRON GATES: consume the roll either way (so every non-neutron system
  // stays byte-identical), then substitute a neutron away — a neutron system
  // is never generated, only a gate presents as one.
  const rolled = pickStarClass(rng);
  const classId = rolled === 'neutron_star' ? substituteStarClass(seed) : rolled;
  const star = getStarClass(classId);
  const starName = generateStarName(rng);
  const center = {
    id: `star_${seed}`,
    name: starName,
    type: 'star',
    class: classId,
    x: 0,
    y: 0,
    size: star.size,
    color: star.color.slice(),
    collisionRadius: Math.max(20, Math.round(star.size * 0.1)),
    damageRadius: star.damageRadius,
    rotationPeriod: Math.round(600 + rng() * 600), // 10-20 min, slow
  };

  // ── Planets ──
  // Orbit distances are placed RELATIVE to the star's rendered world radius
  // (sqrt-compressed, shared with the flight view) so planets clear the star
  // body + glow regardless of class. A fixed ladder (the old 280-360) buried
  // every inner planet inside a blue/red giant (world radius ~900-2200).
  const starEntry = scaleFor('star', classId);
  const starR = worldRadius(starEntry) || 40; // world units
  const starGlow = starR * (starEntry ? starEntry.perimeterMul || 1.6 : 1.6);
  const planetCount = 2 + Math.floor(rng() * 4); // 2-5
  const planets = [];
  // first orbit clears the glow with margin; gaps scale with star size + a floor
  let radius = starGlow + Math.max(120, starR * 0.8) + rng() * 80;
  for (let i = 0; i < planetCount; i++) {
    if (i > 0) radius += Math.max(160, starR * 0.6) + rng() * 130; // strictly increasing
    const band = bandFor(i, planetCount, star);
    const pType = generatePlanetType(band, rng, star.hostile);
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
        size: Math.round(28 + rng() * 14), // 28-42 (moon-class, smaller than a planet)
        color: [120, 120, 110],
        collisionRadius: 12, // ~matches the moon visual radius (scale.js 'moon')
        // orbit radius scales with the PARENT planet's size (+ a comfortable
        // gap), so a moon clears a big gas giant just as it clears a small
        // rocky world — a flat distance sat right on top of large planets.
        orbitRadius: Math.round(size * 1.3 + 55), // ~127 (small) .. ~210 (gas giant)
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

  // ── system bounds (the old gate anchor; the spawn edge survives it) ──
  // Stargates are REMOVED (Vessel Integration Arc, 2026-06-12): systems no
  // longer carry one. Leaving a system is a WARP from the vessel.
  const bounds = Math.round(outerRadius + 120);

  const system = {
    id: `sys_${seed}`,
    name: starName,
    seed,
    bounds,
    spawn: { x: 0, y: bounds - 40 },
    spawnAngle: -Math.PI / 2,
    center,
    planets,
  };
  if (station) system.station = station;
  if (asteroidBelt) system.asteroidBelt = asteroidBelt;

  // Defensive: the generator must never emit an invalid system.
  validateSystem(system);
  return system;
}
