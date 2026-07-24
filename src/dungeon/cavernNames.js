// ── CAVERN NAMES ────────────────────────────────────────────────────────────────────────
// Every cavern is a PLACE, and until now every cavern under an ice world was called "Frostbound"
// like every other one -- the HUD showed the BIOME's name, so the twentieth cave read exactly
// like the first (Mac 2026-07-23: unique names, procedurally generated).
//
// Two parts, doing two different jobs:
//
//   THE NAME is evocative and biome-flavoured -- a lava cave is never called a frost gallery --
//   drawn from word lists per treatment. It exists to give the place character, and it is
//   allowed to repeat across a galaxy the same way real toponyms do.
//
//   THE DESIGNATION is `PCG-<base36 seed>`, the galaxy's own catalog convention (galaxyGen
//   names systems exactly this way), and it is UNIQUE by construction: it is the seed. So the
//   pair is both memorable and unambiguous, and the HUD can show the name big with the
//   designation as the fine print.
//
// Deterministic from the cavern seed alone: the same cave is the same name on every visit,
// which matters because caverns persist in the found/cleared ledgers across saves.
import { mulberry32 } from './encounters.js';

const pick = (r, arr) => arr[(r() * arr.length) | 0];

// Per-treatment vocabulary. `a` are qualities, `n` are cave-forms. Both read as survey
// shorthand rather than fantasy: this is a catalogued hole in a rock, not a dungeon.
const WORDS = {
  lava: {
    a: [
      'CINDER',
      'EMBER',
      'SLAG',
      'ASHFALL',
      'MOLTEN',
      'SCORIA',
      'BASALT',
      'SMOULDER',
      'PYRE',
      'FLUE',
      'BLACKGLASS',
      'SULPHUR',
      'FIREBRAND',
      'CHAR',
      'GLOWSTONE',
      'TEPHRA',
      'MAGMA',
      'SOOT',
    ],
    n: [
      'CRUCIBLE',
      'FORGE',
      'VENT',
      'KILN',
      'CHIMNEY',
      'FURNACE',
      'FLOW',
      'CALDERA',
      'BORE',
      'THROAT',
      'TUBE',
      'HEARTH',
      'ANVIL',
      'SPILLWAY',
      'FUMAROLE',
      'BELLOWS',
      'SCAR',
      'MOUTH',
    ],
  },
  ice: {
    a: [
      'RIME',
      'HOARFROST',
      'GLACIER',
      'BRINE',
      'PALE',
      'SHIVER',
      'CLEARWATER',
      'FROSTBOUND',
      'WINTER',
      'SILENT',
      'BLUELIGHT',
      'SNOWMELT',
      'BITTER',
      'CRYSTAL',
      'NORTHWARD',
      'FROZEN',
      'GLASSWATER',
      'LONGNIGHT',
    ],
    n: [
      'VAULT',
      'GALLERY',
      'SHELF',
      'FISSURE',
      'CATHEDRAL',
      'LANTERN',
      'MERE',
      'CREVASSE',
      'HOLLOW',
      'STILL',
      'TERRACE',
      'CISTERN',
      'SPIRE',
      'DRIFT',
      'BASIN',
      'CHANDELIER',
      'LEDGE',
      'SILENCE',
    ],
  },
  moss: {
    a: [
      'VERDANT',
      'FERNLIGHT',
      'SPORE',
      'BLOOM',
      'DAMP',
      'ROTTING',
      'GREENWAY',
      'CREEPER',
      'MULCH',
      'DEWFALL',
      'LICHEN',
      'SAPWOOD',
      'QUIET',
      'TANGLEROOT',
      'SEEDFALL',
      'MOULDER',
      'WILLOW',
      'UNDERGREEN',
    ],
    n: [
      'GROTTO',
      'WARREN',
      'BOWER',
      'HOLLOW',
      'CANOPY',
      'TANGLE',
      'SPRING',
      'BASIN',
      'THICKET',
      'GARDEN',
      'NURSERY',
      'ARBOUR',
      'SOAK',
      'ROOTWAY',
      'GLADE',
      'CRADLE',
      'BED',
      'WEALD',
    ],
  },
  rock: {
    a: [
      'GRANITE',
      'SLATE',
      'FLINT',
      'SHALE',
      'BLACKSALT',
      'IRONGREY',
      'QUARTZ',
      'DUSTFALL',
      'LONG',
      'DEEPCUT',
      'GYPSUM',
      'COLDIRON',
      'MARROW',
      'STILLSTONE',
      'OCHRE',
      'SANDSTONE',
      'GRIT',
      'HOLLOWSTONE',
    ],
    n: [
      'DEEP',
      'REACH',
      'DELVE',
      'SHAFT',
      'GALLERY',
      'SEAM',
      'HOLLOW',
      'DESCENT',
      'CUT',
      'UNDERWAY',
      'WORKING',
      'SPAN',
      'CHAMBER',
      'STAIR',
      'SUMP',
      'DRIFT',
      'LODE',
      'WAY',
    ],
  },
  station: {
    a: [
      'RUSTED',
      'DERELICT',
      'SILENT',
      'COLD',
      'BROKEN',
      'DRIFTING',
      'SEALED',
      'DARKENED',
      'LAPSED',
      'ORPHAN',
      'UNPOWERED',
      'VENTED',
      'SHUTTERED',
      'FORGOTTEN',
      'STRICKEN',
      'HOLLOWED',
      'DEADLIGHT',
      'LASTCALL',
    ],
    n: [
      'SPINE',
      'DECK',
      'CONDUIT',
      'BAY',
      'HULK',
      'ARRAY',
      'CORRIDOR',
      'BERTH',
      'MODULE',
      'RELAY',
      'TRUSS',
      'MANIFOLD',
      'GANTRY',
      'LOCK',
      'JUNCTION',
      'SHELL',
      'RUNWAY',
      'CORE',
    ],
  },
};

// Qualifiers do the work real toponyms do: the same feature surveyed twice becomes LOWER and
// UPPER, OLD and NEW. They multiply the space by ten while making repeats read as related
// places rather than as a generator running out of words.
const QUALIFIERS = ['LOWER', 'UPPER', 'OLD', 'GREAT', 'FAR', 'INNER', 'OUTER', 'LOST', 'NEW'];

// Four shapes so the rhythm varies -- a list of "ADJ NOUN" pairs alone starts to drone once
// you have seen a dozen.
// Each shape places the qualifier ITSELF, because a qualifier bolted on the front produced
// "LOST THE CHAR SCAR" -- the article has to come first. `q` is '' for the unqualified draw.
const SHAPES = [
  (q, a, n) => `${q}${a} ${n}`,
  (q, a, n) => `THE ${q}${a} ${n}`,
  (q, a, n) => `${q}${n} OF ${a}`,
  (q, a, n) => `${q}${a}-${n}`,
  (q, a, n) => `${a} ${n}${q ? ', ' + q.trim() : ''}`,
];
// A bare `${q}${n}` shape was tried and CUT: with no adjective it draws from a tenth of the
// space, and one low-entropy shape in six raised the practical repeat rate from 31% to 63%.

/** The catalog designation: unique by construction, since it IS the seed. */
export function cavernDesignation(seed) {
  return 'PCG-' + (seed >>> 0).toString(36).toUpperCase();
}

/**
 * The evocative half. Biome-flavoured, deterministic, and allowed to repeat -- uniqueness is
 * the designation's job, not this one's.
 *
 * @param {number} seed the cavern seed
 * @param {object} [biome] the cavern biome; its `treat` selects the vocabulary
 * @returns {string}
 */
export function cavernName(seed, biome) {
  const treat = (biome && (biome.type === 'STATION' ? 'station' : biome.treat)) || 'rock';
  const w = WORDS[treat] || WORDS.rock;
  // a stream of its own off the seed, so adding a word to any list cannot shift the rolls of
  // some unrelated system that happens to share a seed lineage
  const r = mulberry32((seed >>> 0) ^ 0x9e3779b9);
  const qi = (r() * (QUALIFIERS.length + 1)) | 0;
  const q = qi === QUALIFIERS.length ? '' : QUALIFIERS[qi] + ' '; // one draw in ten is plain
  return pick(r, SHAPES)(q, pick(r, w.a), pick(r, w.n));
}

/** Name + designation together, the shape the HUD wants. */
export function cavernTitle(seed, biome) {
  return { name: cavernName(seed, biome), designation: cavernDesignation(seed) };
}
