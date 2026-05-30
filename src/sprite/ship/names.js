// ─────────────────────────────────────────────────────────────────
// Ship name generator — archetype-flavored, deterministic from a seed.
//
// The base vocabulary follows the hull class (Scout/Fighter/Hauler), and
// the generator further reads the ship's traits — whether it is armed,
// fast, heavy, light, or aerodynamic — to inject matching modifier words
// and pick from a wide set of name patterns. Two ships of the same class
// but different loadouts read differently; the same (spec, seed) always
// yields the same name.
//
// shipName accepts either a full ShipSpec (preferred, enables trait
// flavor) or a bare profile key string (back-compat).
// ─────────────────────────────────────────────────────────────────

const CLASS_BY_PROFILE = { slab: 'scout', spindle: 'fighter', wedge: 'hauler' };

const VOCAB = {
  scout: {
    prefix: [
      'Swift',
      'Silent',
      'Pale',
      'Hollow',
      'Lone',
      'Far',
      'Dusk',
      'Quick',
      'Gossamer',
      'Wandering',
      'Ghost',
      'Whisper',
      'Fleet',
      'Veiled',
    ],
    core: [
      'Dart',
      'Wisp',
      'Kestrel',
      'Sparrow',
      'Needle',
      'Vane',
      'Sprite',
      'Comet',
      'Skimmer',
      'Falcon',
      'Quill',
      'Mote',
      'Swift',
      'Harrier',
      'Wren',
      'Glint',
    ],
  },
  fighter: {
    prefix: [
      'Iron',
      'Crimson',
      'Black',
      'Savage',
      'Storm',
      'Razor',
      'Grim',
      'Ash',
      'Vicious',
      'Burning',
      'Brazen',
      'Howling',
      'Scarred',
      'Wrathful',
    ],
    core: [
      'Talon',
      'Reaper',
      'Vanguard',
      'Sabre',
      'Lance',
      'Viper',
      'Striker',
      'Warden',
      'Fury',
      'Falchion',
      'Raptor',
      'Sentinel',
      'Cleaver',
      'Hellion',
      'Wolf',
      'Spike',
    ],
  },
  hauler: {
    prefix: [
      'Heavy',
      'Iron',
      'Old',
      'Deep',
      'Rust',
      'Gravel',
      'Bulk',
      'Stone',
      'Plodding',
      'Weathered',
      'Laden',
      'Patient',
      'Granite',
      'Tidal',
    ],
    core: [
      'Mammoth',
      'Atlas',
      'Mule',
      'Ox',
      'Goliath',
      'Titan',
      'Bulwark',
      'Leviathan',
      'Drudge',
      'Anvil',
      'Behemoth',
      'Carrack',
      'Hauler',
      'Cairn',
      'Ballast',
      'Tusk',
    ],
  },
};

// Trait-driven modifier words mixed into the prefix pool when the ship's
// loadout warrants. Lets a heavily-armed scout read martial, a fast hauler
// read urgent, etc.
const MODS = {
  armed: ['War', 'Battle', 'Siege', 'Gun', 'Strike', 'Cinder'],
  fast: ['Arc', 'Flash', 'Rapid', 'Streak', 'Bolt', 'Hyper'],
  heavy: ['Grand', 'Titan', 'Massive', 'Sovereign', 'Bastion'],
  light: ['Trace', 'Lean', 'Slip', 'Feather', 'Thin'],
  aero: ['Sky', 'Gale', 'Drift', 'Zephyr', 'Vapor'],
};

// Per-class role suffixes for "<Core>-class <Role>" / "<Core> <Role>" patterns.
const ROLE_SUFFIX = {
  scout: ['Recon', 'Picket', 'Runner', 'Outrider', 'Scout', 'Courier'],
  fighter: ['Interceptor', 'Strike', 'Lancer', 'Vanguard', 'Marauder', 'Hunter'],
  hauler: ['Freighter', 'Hauler', 'Tender', 'Barge', 'Carrier', 'Lifter'],
};

const GREEK = ['Alpha', 'Beta', 'Gamma', 'Delta', 'Sigma', 'Omega', 'Theta', 'Zeta'];
const PHONETIC = ['Echo', 'Tango', 'Foxtrot', 'Bravo', 'Kilo', 'Victor', 'Zulu', 'Niner'];
const DESIGNATION = [
  'Mk II',
  'Mk III',
  'Mk V',
  'Mk VII',
  'Mk IX',
  'C-1',
  'D-4',
  'X-7',
  'Z-9',
  'R-3',
];
const ROMAN = ['II', 'III', 'IV', 'VII', 'IX', 'XI', 'XV', 'XX'];

function rng(seed) {
  let s = (seed | 0) >>> 0 || 1;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967295;
  };
}

// Avalanche-mix the seed before use. A plain LCG's first output barely
// depends on the low seed bits, so without this, sequential identity
// seeds (ship IDs, greeble seeds) collapse onto a single core per class.
function mixSeed(x) {
  x = (x ^ 0x5e1f) >>> 0;
  x = Math.imul(x ^ (x >>> 16), 2246822507) >>> 0;
  x = Math.imul(x ^ (x >>> 13), 3266489909) >>> 0;
  return (x ^ (x >>> 16)) >>> 0;
}

function pick(list, r) {
  return list[Math.floor(r * list.length) % list.length];
}

// Read coarse role flags off a spec so names can reflect the actual ship.
function deriveTraits(spec) {
  if (!spec || typeof spec !== 'object') return {};
  const w = spec.weapons || {};
  const e = spec.engines || {};
  const hull = spec.hull || {};
  const wings = spec.wings || {};
  const beam = hull.beam || 16;
  const length = hull.length || 30;
  return {
    armed: w.style && w.style !== 'none' && (w.system === 'orbital' || (w.count || 0) >= 2),
    fast: (e.count || 1) >= 2 && (e.intensity || 0) >= 0.7,
    heavy: beam >= 22 || length >= 42,
    light: beam <= 12 && length <= 30,
    aero: wings.spoiler && wings.spoiler !== 'none',
  };
}

/**
 * Generate an archetype-appropriate ship name.
 * @param {object|string} specOrProfile — a ShipSpec (preferred) or profile key
 *   ('spindle' | 'wedge' | 'slab').
 * @param {number} seed — any integer; same (spec, seed) => same name.
 * @returns {string}
 */
export function shipName(specOrProfile, seed = 0) {
  const spec = specOrProfile && typeof specOrProfile === 'object' ? specOrProfile : null;
  const profileKey = spec ? spec.hull && spec.hull.profile : specOrProfile;
  const cls = CLASS_BY_PROFILE[profileKey] || 'fighter';
  const v = VOCAB[cls];
  const tr = deriveTraits(spec);
  const r = rng(mixSeed(seed | 0));

  // Build the prefix pool, folding in trait modifiers when relevant.
  let prefixPool = v.prefix;
  const extra = [];
  if (tr.armed) extra.push(...MODS.armed);
  if (tr.fast) extra.push(...MODS.fast);
  if (tr.heavy) extra.push(...MODS.heavy);
  if (tr.light) extra.push(...MODS.light);
  if (tr.aero) extra.push(...MODS.aero);
  if (extra.length) prefixPool = prefixPool.concat(extra);

  const core = pick(v.core, r());
  const prefix = () => pick(prefixPool, r());
  const role = () => pick(ROLE_SUFFIX[cls], r());

  switch (Math.floor(r() * 13)) {
    case 0:
      return core;
    case 1:
      return `${prefix()} ${core}`;
    case 2:
      return `${core} ${pick(DESIGNATION, r())}`;
    case 3:
      return `${core} ${pick(ROMAN, r())}`;
    case 4:
      return `${prefix()} ${core} ${pick(ROMAN, r())}`;
    case 5:
      return `${core}-${1 + Math.floor(r() * 9)}`;
    case 6:
      return `${pick(GREEK, r())} ${core}`;
    case 7:
      return `${core} (${pick(PHONETIC, r())})`;
    case 8:
      return `${prefix()} ${core}-class ${role()}`;
    case 9:
      return `${core} ${role()}`;
    case 10:
      return `The ${prefix()} ${core}`;
    case 11:
      return `${pick(PHONETIC, r())}-${1 + Math.floor(r() * 99)}`;
    default:
      return `${prefix()} ${core} ${pick(DESIGNATION, r())}`;
  }
}
