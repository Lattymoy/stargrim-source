// ─────────────────────────────────────────────────────────────────
// Ship name generator — class-flavored, deterministic from a seed.
//
// Each ship class draws from its own vocabulary so the name fits the
// silhouette: Scout (slim) reads fast/recon, Fighter (balanced) reads
// aggressive, Hauler (broad) reads heavy/industrial. The profile key
// (spindle/wedge/slab) maps to a class; same (profile, seed) always
// yields the same name.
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
    ],
  },
};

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

/**
 * Generate a class-appropriate ship name.
 * @param {string} profileKey — 'spindle' | 'wedge' | 'slab'
 * @param {number} seed — any integer; same seed + profile => same name
 * @returns {string}
 */
export function shipName(profileKey, seed = 0) {
  const cls = CLASS_BY_PROFILE[profileKey] || 'fighter';
  const v = VOCAB[cls];
  const r = rng(mixSeed(seed | 0));
  const core = pick(v.core, r());
  switch (Math.floor(r() * 4)) {
    case 0:
      return `${core} ${pick(DESIGNATION, r())}`;
    case 1:
      return `${pick(v.prefix, r())} ${core}`;
    case 2:
      return `${core} ${pick(ROMAN, r())}`;
    default:
      return `${pick(v.prefix, r())} ${core} ${pick(ROMAN, r())}`;
  }
}
