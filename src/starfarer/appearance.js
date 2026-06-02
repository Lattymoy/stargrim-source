// ─────────────────────────────────────────────────────────────
// Starfarer appearance — a DISPLAY-LAYER helper (not yet on the record).
//
// generator.js deliberately defers appearance ("appearance (crew rig) —
// deferred"). This derives a deterministic crew-rig palette from a
// starfarer's seed so the stargaze pick (and any portrait) can render a
// distinct look per starfarer without committing a schema. Same seed ->
// same palette. When appearance is promoted onto the generated record,
// this folds into the generator and the record carries `appearance`.
//
// Pure. No DOM. See docs/bible/03-Systems/Starfarers.md, [[Equipment Layering]].
// ─────────────────────────────────────────────────────────────

// Small avalanche PRNG (same one the chargen mixers use): seed -> [0,1).
function mulberry32(a) {
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Plausible-human pools. These are recolor bases for the crew-rig axes; the
// rig keeps the sprite's value structure and shifts hue toward each base.
const SKIN = ['#f2c9a0', '#e0a87f', '#c98b5e', '#9c6b43', '#6e4a2e'];
const HAIR = [
  '#2a2018',
  '#15151a',
  '#743919',
  '#b67149',
  '#9a9aa0',
  '#3a2a1a',
  '#5a3a20',
  '#c9a45a',
];
const SHIRT = [
  '#3a4a6b',
  '#6b3a3a',
  '#3a6b4a',
  '#6b5a3a',
  '#4a3a6b',
  '#3a5a6b',
  '#555a5e',
  '#6b4a2c',
];
const PANTS = ['#33302a', '#2a2d33', '#3a2a1a', '#2e2c1e', '#322b22'];
const SHOES = ['#2a1c10', '#26282d', '#1c1e21', '#332618'];
const PACK = ['#44403a', '#4a4030', '#3a3630', '#5a4636'];
const EYE = ['#241a12', '#1c140d', '#2a2d33'];

const pick = (rng, arr) => arr[Math.floor(rng() * arr.length)];

// Authored crew-rig hairstyles (HAIR_STYLES in crew-rig.mjs). Weighted so most
// starfarers have hair and bald is uncommon. 'long' carries a drape past the
// shoulders; 'buzzcut' is a close crop; 'default' is tousled short.
const HAIR_STYLE = ['default', 'default', 'buzzcut', 'long', 'bald'];

/**
 * Deterministic crew-rig palette for a starfarer.
 * @param {number|{seed:number}} seedOrStarfarer  a raw seed, or a record with `.seed`
 * @returns {object} a crew-rig palette (skin/hair/eye/shirt/pants/shoes/pack)
 */
export function appearanceFor(seedOrStarfarer) {
  const seed =
    typeof seedOrStarfarer === 'number'
      ? seedOrStarfarer
      : (seedOrStarfarer && seedOrStarfarer.seed) || 0;
  const rng = mulberry32((seed >>> 0) ^ 0x5bd1e995);
  const skin = pick(rng, SKIN);
  const style = pick(rng, HAIR_STYLE);
  return {
    skin: { base: skin },
    hair: { base: style === 'bald' ? skin : pick(rng, HAIR), style },
    eye: { base: pick(rng, EYE) },
    shirt: { base: pick(rng, SHIRT), texture: 'solid' },
    pants: { base: pick(rng, PANTS), texture: 'solid' },
    shoes: { base: pick(rng, SHOES), texture: 'solid' },
    pack: { base: pick(rng, PACK) },
  };
}
