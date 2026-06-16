// ─────────────────────────────────────────────────────────────
// Starfarer codename generator
//
// ONE-WORD operator codenames (a handle, not a first/last name): "Reaper",
// "Viper", "Frost". A curated pool of real, recognisable words, assigned
// PROCEDURALLY by seed — deterministic (same seed -> same handle) with roster
// dedup, so a starfarer's codename is part of its stable identity and a crew
// never repeats. See ./generator.js, docs/bible/03-Systems/Starfarers.md.
//
// mixSeed is kept local (the same avalanche the starfarer/ship generators use)
// so neighbouring identity seeds land on different handles instead of clustering.
// ─────────────────────────────────────────────────────────────

import { makeRng } from '../space/rng.js';

// Avalanche-mix the seed before the LCG (a plain LCG's first output barely
// depends on the low seed bits — sequential seeds would cluster otherwise).
function mixSeed(x) {
  x = (x ^ 0x5e1f) >>> 0;
  x = Math.imul(x ^ (x >>> 16), 2246822507) >>> 0;
  x = Math.imul(x ^ (x >>> 13), 3266489909) >>> 0;
  return (x ^ (x >>> 16)) >>> 0;
}

// The codename pool — real, recognisable single words with an operator / merc
// edge. Grouped only for readability; it is one flat pool. Prune or extend freely.
export const CODENAMES = [
  // predators
  'Viper',
  'Cobra',
  'Mamba',
  'Adder',
  'Asp',
  'Python',
  'Krait',
  'Hawk',
  'Falcon',
  'Kestrel',
  'Osprey',
  'Raven',
  'Crow',
  'Shrike',
  'Wolf',
  'Jackal',
  'Coyote',
  'Lynx',
  'Panther',
  'Cougar',
  'Jaguar',
  'Shark',
  'Mako',
  'Wasp',
  'Hornet',
  'Scorpion',
  'Mantis',
  'Vulture',
  'Condor',
  'Wolverine',
  'Boar',
  'Mongoose',
  'Drake',
  'Stingray',
  'Barracuda',
  'Piranha',
  'Kite',
  'Magpie',
  'Badger',
  'Bull',
  'Stag',
  'Hyena',
  'Rhino',
  // weather / earth
  'Storm',
  'Tempest',
  'Cyclone',
  'Typhoon',
  'Squall',
  'Gale',
  'Thunder',
  'Frost',
  'Blizzard',
  'Tundra',
  'Glacier',
  'Avalanche',
  'Sleet',
  'Rime',
  'Ash',
  'Ember',
  'Cinder',
  'Smoke',
  'Haze',
  'Flint',
  'Scorch',
  'Static',
  'Surge',
  'Drift',
  'Quake',
  'Tremor',
  'Magma',
  'Inferno',
  'Dust',
  'Hail',
  'Monsoon',
  // menace / abstract
  'Reaper',
  'Wraith',
  'Ghost',
  'Shadow',
  'Phantom',
  'Specter',
  'Shade',
  'Omen',
  'Hex',
  'Vex',
  'Bane',
  'Ruin',
  'Dread',
  'Grim',
  'Wrath',
  'Malice',
  'Havoc',
  'Venom',
  'Spite',
  'Mayhem',
  'Riot',
  'Carnage',
  'Fury',
  'Rampage',
  'Menace',
  'Scourge',
  'Plague',
  'Blight',
  'Toxin',
  'Hazard',
  'Doom',
  'Dirge',
  'Chaos',
  // weapons / hard
  'Razor',
  'Blade',
  'Edge',
  'Saber',
  'Dagger',
  'Spike',
  'Cleaver',
  'Hatchet',
  'Shiv',
  'Steel',
  'Iron',
  'Hammer',
  'Anvil',
  'Bolt',
  'Tracer',
  'Salvo',
  'Recoil',
  'Breach',
  'Sledge',
  'Maul',
  'Pike',
  'Lance',
  'Gauge',
  'Flak',
  'Kevlar',
  'Tungsten',
  'Cobalt',
  'Chrome',
  'Carbon',
  'Onyx',
  'Obsidian',
  'Granite',
  'Basalt',
  'Magnum',
  'Bullet',
  // personas
  'Maverick',
  'Nomad',
  'Saint',
  'Outlaw',
  'Bandit',
  'Renegade',
  'Vandal',
  'Pariah',
  'Exile',
  'Rogue',
  'Drifter',
  'Stray',
  'Gambit',
  'Ace',
  'Cipher',
  'Enigma',
  'Oracle',
  'Judge',
  'Warden',
  'Sentinel',
  'Vanguard',
  'Ranger',
  'Striker',
  'Hunter',
  'Stalker',
  'Raider',
  'Marauder',
  'Zealot',
  'Outcast',
  'Savage',
  'Mauler',
  'Enforcer',
  'Sniper',
  'Recon',
  'Scout',
  // celestial / space
  'Nova',
  'Comet',
  'Quasar',
  'Pulsar',
  'Vega',
  'Orion',
  'Polaris',
  'Halo',
  'Eclipse',
  'Zenith',
  'Apex',
  'Nadir',
  'Vesper',
  'Corona',
  'Helix',
  'Meteor',
  'Nebula',
  'Rift',
  'Void',
  'Abyss',
  'Pulse',
  'Flare',
  'Umbra',
  'Atlas',
  'Titan',
  'Solar',
  'Lunar',
  // mythic
  'Hydra',
  'Goliath',
  'Kraken',
  'Banshee',
  'Valkyrie',
  'Fenrir',
  'Gorgon',
  'Chimera',
  'Basilisk',
  'Phoenix',
  'Griffin',
  'Cerberus',
  'Medusa',
  'Siren',
  'Nemesis',
  'Wendigo',
  'Harpy',
  // colours / terse
  'Slate',
  'Sable',
  'Ebony',
  'Crimson',
  'Scarlet',
  'Indigo',
  'Rust',
  'Jet',
  'Coal',
];

/**
 * Deterministic one-word codename for a seed.
 * @param {number} seed
 * @param {object} [opts]
 * @param {Set<string>} [opts.used] - lowercased handles already taken; if the
 *        rolled handle collides, re-rolls (varying the seed) so a roster stays
 *        unique. Pass the same Set across a roster's generations.
 * @returns {string} a single-word codename from the pool
 */
export function codename(seed, opts = {}) {
  const base = (seed | 0) >>> 0 || 1;
  const used = opts.used || null;
  for (let a = 0; a < 48; a++) {
    const r = makeRng(mixSeed((base + a * 0x9e3779b1) >>> 0 || 1));
    const n = CODENAMES[(r() * CODENAMES.length) | 0];
    const key = n.toLowerCase();
    if (!used || !used.has(key)) {
      if (used) used.add(key);
      return n;
    }
  }
  // Roster larger than the pool (every handle taken) — accept a repeat.
  const r = makeRng(mixSeed(base || 1));
  return CODENAMES[(r() * CODENAMES.length) | 0];
}

/**
 * Generate `count` unique codenames from a base seed (convenience for rosters /
 * previews). Returns a fresh array; does not mutate any external set.
 */
export function codenameList(count, seed = 1) {
  const used = new Set();
  const out = [];
  for (let i = 0; i < count; i++) out.push(codename((seed + i * 0x9e37 + 1) | 0, { used }));
  return out;
}
