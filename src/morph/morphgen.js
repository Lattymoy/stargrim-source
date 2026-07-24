// ─────────────────────────────────────────────────────────────────────────────
// MORPHGEN — the procedural Morph genome. ONE seed = ONE machine identity
// expressed across all three forms (Ground Vehicle / Bot / Spaceship): a
// shared palette + effects DNA, an archetype family, a rarity tier, a
// silhouette, a per-form detail loadout, and a callsign.
//
// Design contract:
//   - PURELY ADDITIVE. The locked hand-built Morpher (rover.js) is the
//     baseline and is never altered: the genome supplies a palette the
//     existing builders consume, appends EXTRA faces on top of their output,
//     and scales the finished face set. BASE mode = makePalette('ALLIANCE'),
//     no details, no shape — byte-identical to the locked look.
//   - DETERMINISTIC. generateMorphSpec(seed) is a pure function: the same
//     seed always yields the same machine, forever shareable as a number.
//   - ANCHOR-BY-SCAN. Details locate themselves by scanning the live face
//     set (head top, shoulders, tail, wingtips...) instead of mirroring
//     builder internals — Mac can keep retuning the locked geometry and the
//     details ride along without a single constant going stale.
//
// Face format (MIRROR rover.js builders): { p:[[x,y,z]x4], b:[r,g,b], n:[x,y,z], w:null }
// ─────────────────────────────────────────────────────────────────────────────

import { LADDER, ROLL_WEIGHTS, isGrade, tiltWeights } from '../grade/ladder.js';

// The GRADE roll (Grade System, 2026-07-24): every generated morph carries a
// grade on the seven-tier ladder, rolled on the shared recruit/drop weights.
// Pairs shaped for wpick, built once from the single source of truth.
const GRADE_ROLL = LADDER.map((g) => [g, ROLL_WEIGHTS[g]]);

// ── seeded RNG (mulberry32) ──────────────────────────────────────────────────
function mulberry(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rf = (r, a, b) => a + r() * (b - a); // float in [a,b)
const ri = (r, a, b) => (a + r() * (b - a + 1)) | 0; // int in [a,b]
const pick = (r, arr) => arr[(r() * arr.length) | 0];
const chance = (r, p) => r() < p;
// weighted pick from [[item, weight], ...]
function wpick(r, pairs) {
  let tot = 0;
  for (const p of pairs) tot += p[1];
  let v = r() * tot;
  for (const p of pairs) {
    v -= p[1];
    if (v <= 0) return p[0];
  }
  return pairs[pairs.length - 1][0];
}

// ── color math ───────────────────────────────────────────────────────────────
function hsl(h, s, l) {
  h = ((h % 360) + 360) % 360;
  s = Math.max(0, Math.min(1, s));
  l = Math.max(0, Math.min(1, l));
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = l - c / 2;
  let q;
  if (h < 60) q = [c, x, 0];
  else if (h < 120) q = [x, c, 0];
  else if (h < 180) q = [0, c, x];
  else if (h < 240) q = [0, x, c];
  else if (h < 300) q = [x, 0, c];
  else q = [c, 0, x];
  return [((q[0] + m) * 255 + 0.5) | 0, ((q[1] + m) * 255 + 0.5) | 0, ((q[2] + m) * 255 + 0.5) | 0];
}
const mixc = (a, b, t) => [
  (a[0] + (b[0] - a[0]) * t + 0.5) | 0,
  (a[1] + (b[1] - a[1]) * t + 0.5) | 0,
  (a[2] + (b[2] - a[2]) * t + 0.5) | 0,
];
const scalec = (c, k) => [
  Math.min(255, (c[0] * k + 0.5) | 0),
  Math.min(255, (c[1] * k + 0.5) | 0),
  Math.min(255, (c[2] * k + 0.5) | 0),
];

// ── ARCHETYPES — the ten families. Each biases hue, harmony, silhouette,
// detail pools, flame character, and the callsign voice. ────────────────────
export const ARCHETYPES = [
  {
    id: 'VANGUARD', // disciplined alliance steel — the baseline soldier
    hue: [[205, 235]],
    sat: [0.45, 0.66],
    lum: [0.4, 0.5],
    harmony: [
      ['mono', 3],
      ['analogous', 3],
      ['split', 2],
    ],
    flame: 'classic',
    shape: { s: [0.96, 1.06], h: [0.97, 1.05], w: [0.98, 1.05] },
    pools: {
      bot: ['antennaMast', 'padRidge', 'emblemGlow', 'exhaustStack', 'crestFin'],
      buggy: ['lightBar', 'antennaMast', 'bullBar', 'emblemGlow', 'spoiler'],
      ship: ['canards', 'dorsalFin', 'noseProbe', 'emblemGlow', 'wingBlades'],
    },
    prefixes: ['VG', 'AX', 'KR', 'TAC'],
    cores: ['SENTINEL', 'WARDEN', 'PHALANX', 'BULWARK', 'LANCER', 'PICKET'],
  },
  {
    id: 'DUNERUNNER', // sun-bleached desert rat — low, wide, whip antennas
    hue: [
      [28, 52],
      [16, 30],
    ],
    sat: [0.3, 0.52],
    lum: [0.42, 0.56],
    harmony: [
      ['mono', 4],
      ['analogous', 3],
    ],
    flame: 'classic',
    shape: { s: [0.98, 1.1], h: [0.9, 0.99], w: [1.02, 1.12] },
    pools: {
      bot: ['antennaMast', 'shoulderSpikes', 'exhaustStack', 'bannerMast'],
      buggy: ['antennaMast', 'bullBar', 'spoiler', 'lightBar', 'bannerMast'],
      ship: ['hullBlisters', 'noseProbe', 'canards', 'bannerMast'],
    },
    prefixes: ['DR', 'SX', 'JKL', 'KIT'],
    cores: ['SIROCCO', 'MIRAGE', 'JACKAL', 'VULTURE', 'DUSTLINE', 'SCARAB'],
  },
  {
    id: 'RAZORWING', // racer — swept fins, hot stripe, lean and fast
    hue: [
      [340, 360],
      [0, 18],
      [195, 215],
    ],
    sat: [0.6, 0.85],
    lum: [0.42, 0.54],
    harmony: [
      ['complement', 3],
      ['split', 3],
      ['analogous', 2],
    ],
    flame: 'hot',
    shape: { s: [0.92, 1.0], h: [0.94, 1.02], w: [0.92, 1.0] },
    pools: {
      bot: ['crestFin', 'shoulderSpikes', 'emblemGlow', 'antennaMast'],
      buggy: ['spoiler', 'sideFins', 'lightBar', 'emblemGlow'],
      ship: ['wingBlades', 'canards', 'dorsalFin', 'noseProbe'],
    },
    prefixes: ['VX', 'RZ', 'GT', 'ZR'],
    cores: ['SKYLASH', 'REDLINE', 'KESTREL', 'SLIPSTREAM', 'DART', 'VECTOR'],
  },
  {
    id: 'IRONCLAD', // brute — heavy plates, organ-pipe stacks, stocky
    hue: [
      [18, 40],
      [200, 220],
    ],
    sat: [0.18, 0.4],
    lum: [0.3, 0.42],
    harmony: [
      ['mono', 4],
      ['analogous', 2],
    ],
    flame: 'smoky',
    shape: { s: [1.04, 1.16], h: [0.96, 1.04], w: [1.05, 1.14] },
    pools: {
      bot: ['exhaustStack', 'padRidge', 'shoulderSpikes', 'emblemGlow'],
      buggy: ['bullBar', 'exhaustStack', 'lightBar', 'sideFins'],
      ship: ['hullBlisters', 'exhaustStack', 'dorsalFin', 'emblemGlow'],
    },
    prefixes: ['MK', 'HV', 'BRM', 'MAUL'],
    cores: ['BASTION', 'ANVIL', 'JUGGERNAUT', 'RAMPART', 'BREAKER', 'OXHEART'],
  },
  {
    id: 'SPECTRE', // stealth darks — slit glow, blade fins, low emission
    hue: [
      [220, 260],
      [180, 205],
    ],
    sat: [0.12, 0.32],
    lum: [0.18, 0.3],
    harmony: [
      ['mono', 4],
      ['complement', 1],
    ],
    flame: 'cold',
    shape: { s: [0.92, 1.0], h: [0.98, 1.06], w: [0.92, 0.99] },
    pools: {
      bot: ['crestFin', 'emblemGlow', 'antennaMast'],
      buggy: ['sideFins', 'spoiler', 'emblemGlow'],
      ship: ['wingBlades', 'dorsalFin', 'noseProbe', 'emblemGlow'],
    },
    prefixes: ['NX', 'GH', 'UM', 'SIG'],
    cores: ['WRAITH', 'UMBRA', 'NIGHTJAR', 'PALEVEIL', 'SHADE', 'HUSH'],
  },
  {
    id: 'CORSAIR', // pirate salvage — mismatched panels, horns, banners
    hue: [
      [0, 360], // anything goes — the yard takes what it gets
    ],
    sat: [0.4, 0.7],
    lum: [0.32, 0.5],
    harmony: [
      ['clash', 4],
      ['complement', 2],
    ],
    flame: 'classic',
    shape: { s: [0.95, 1.1], h: [0.95, 1.08], w: [0.96, 1.1] },
    pools: {
      bot: ['hornPair', 'bannerMast', 'shoulderSpikes', 'exhaustStack'],
      buggy: ['hornPair', 'bannerMast', 'bullBar', 'exhaustStack', 'spoiler'],
      ship: ['hornPair', 'bannerMast', 'hullBlisters', 'wingBlades'],
    },
    prefixes: ['CR', 'BLK', 'RGR', 'KH'],
    cores: ['MARAUDER', 'CUTLASS', 'REAVER', 'LOOTWAKE', 'GALLOWS', 'SALTBRAND'],
  },
  {
    id: 'AURELIAN', // gilded ceremonial — crests, filigree, bright plume
    hue: [
      [40, 56],
      [268, 290],
    ],
    sat: [0.55, 0.8],
    lum: [0.46, 0.6],
    harmony: [
      ['complement', 3],
      ['split', 2],
      ['mono', 1],
    ],
    flame: 'radiant',
    shape: { s: [0.97, 1.07], h: [1.0, 1.08], w: [0.97, 1.04] },
    pools: {
      bot: ['crestFin', 'emblemGlow', 'padRidge', 'bannerMast'],
      buggy: ['lightBar', 'emblemGlow', 'spoiler', 'bannerMast'],
      ship: ['dorsalFin', 'emblemGlow', 'canards', 'noseProbe'],
    },
    prefixes: ['AU', 'SOL', 'REX', 'ORN'],
    cores: ['SOVEREIGN', 'HALCYON', 'GOLDCREST', 'PALADIN', 'AUREOLE', 'REGENT'],
  },
  {
    id: 'TIDEBREAKER', // cold maritime — layered fins, sonar pods, teals
    hue: [
      [165, 195],
      [195, 215],
    ],
    sat: [0.4, 0.62],
    lum: [0.36, 0.5],
    harmony: [
      ['analogous', 4],
      ['mono', 2],
    ],
    flame: 'cold',
    shape: { s: [0.98, 1.08], h: [0.96, 1.04], w: [1.0, 1.1] },
    pools: {
      bot: ['padRidge', 'antennaMast', 'crestFin', 'emblemGlow'],
      buggy: ['sideFins', 'lightBar', 'antennaMast', 'spoiler'],
      ship: ['hullBlisters', 'canards', 'wingBlades', 'dorsalFin'],
    },
    prefixes: ['TB', 'MRN', 'KL', 'FTH'],
    cores: ['UNDERTOW', 'GALEHORN', 'NARWHAL', 'BRINEHEART', 'SQUALL', 'FATHOM'],
  },
  {
    id: 'EMBERWORN', // volcanic — charred hull, ember glow seams, heat stacks
    hue: [
      [8, 26],
      [0, 12],
    ],
    sat: [0.5, 0.78],
    lum: [0.24, 0.38],
    harmony: [
      ['mono', 3],
      ['analogous', 3],
    ],
    flame: 'hot',
    shape: { s: [1.0, 1.1], h: [0.96, 1.04], w: [1.0, 1.08] },
    pools: {
      bot: ['exhaustStack', 'shoulderSpikes', 'emblemGlow', 'hornPair'],
      buggy: ['exhaustStack', 'bullBar', 'emblemGlow', 'sideFins'],
      ship: ['exhaustStack', 'hullBlisters', 'emblemGlow', 'dorsalFin'],
    },
    prefixes: ['EM', 'PYR', 'KLN', 'ASH'],
    cores: ['CINDERJAW', 'SLAGHEART', 'FURNACE', 'CALDERA', 'CHARWAKE', 'PYREBORN'],
  },
  {
    id: 'NULLDRIFT', // void tech — iridescent, halo glows, the exotic lean
    hue: [
      [262, 300],
      [150, 175],
    ],
    sat: [0.5, 0.85],
    lum: [0.34, 0.52],
    harmony: [
      ['triadic', 3],
      ['complement', 2],
      ['clash', 1],
    ],
    flame: 'exotic',
    shape: { s: [0.93, 1.05], h: [1.0, 1.1], w: [0.93, 1.02] },
    pools: {
      bot: ['crestFin', 'emblemGlow', 'antennaMast', 'hornPair'],
      buggy: ['emblemGlow', 'sideFins', 'antennaMast', 'spoiler'],
      ship: ['noseProbe', 'wingBlades', 'emblemGlow', 'dorsalFin'],
    },
    prefixes: ['NL', 'XI', 'QV', 'OMN'],
    cores: ['EVENTIDE', 'PARALLAX', 'SINGULAR', 'VOIDLILY', 'APHELION', 'NULLWAKE'],
  },
];
export const ARCHETYPE_IDS = ARCHETYPES.map((a) => a.id);

// ── TIERS — the rarity bands (MIRROR the surface-variant NORMAL/ALIEN/EXOTIC
// signature model). Higher tiers unlock wilder hues, emissives, and detail
// budgets; EXOTIC rolls an iridescent two-tone hull. ────────────────────────
export const TIERS = {
  NORMAL: { budget: [2, 4], satX: 1.0, asym: 0, flameWild: 0, iridescent: 0 },
  ALIEN: { budget: [3, 5], satX: 1.15, asym: 0.22, flameWild: 0.75, iridescent: 0.18 },
  EXOTIC: { budget: [4, 7], satX: 1.3, asym: 0.4, flameWild: 1, iridescent: 0.75 },
};
export const TIER_IDS = ['NORMAL', 'ALIEN', 'EXOTIC'];

// ── CLASS: the mechanical spine ──────────────────────────────────────────────
//
// [[Morph Design]] Q2/Q3: three classes, and CLASS IS THE SINGLE DIAL across the stats.
// Bantam and Magnum are the common poles -- a real build choice, speed against armour --
// and Amalgam is the rare middle that escapes the tradeoff, "the hunted reward".
//
// SCOPE, stated plainly. Q2 also makes class the COSMETIC envelope ("no dainty Magnum,
// no tank-like Bantam") and folds the NORMAL/ALIEN/EXOTIC ladder into it entirely. This
// is only the stat half. `tier` stays where it is, because it currently drives palette
// hues, flame kind, glow, plasma and the bot's body jitter, so collapsing it repaints
// every morph in the game. Q2 also carries its own open flag on the visual half -- can
// the body rolls express light/heavy/balanced at all -- which is a question to answer
// with measurement before anyone writes the envelope. Until that arc runs, class is the
// stat dial and tier is the visual DNA, and the bible's "no separate tier axis" is
// PENDING rather than done.
export const CLASSES = {
  // integrity / speed / storage are [min, max] bands, rolled within by seed.
  // Amalgam is not the average of the poles: Q2 says it has "no speed/armor tradeoff",
  // so it is good at BOTH, which is what makes it worth hunting.
  BANTAM: { integrity: [0.18, 0.42], speed: [0.68, 0.95], storage: [0.12, 0.34] },
  MAGNUM: { integrity: [0.66, 0.94], speed: [0.14, 0.38], storage: [0.6, 0.92] },
  AMALGAM: { integrity: [0.58, 0.82], speed: [0.56, 0.8], storage: [0.42, 0.66] },
};
export const CLASS_IDS = ['BANTAM', 'MAGNUM', 'AMALGAM'];
// the poles are common, the middle is rare
const CLASS_ROLL = [
  ['BANTAM', 45],
  ['MAGNUM', 45],
  ['AMALGAM', 10],
];
const TIER_ROLL = [
  ['NORMAL', 68],
  ['ALIEN', 26],
  ['EXOTIC', 6],
];

// ── THE STARTER (Mac's lock, pre-integration): the authored Morpher --
// the default machine this whole system was built around -- is the first
// morph the player begins with inside the game. This spec runs the FULL
// proc pipeline (build + livery + details + shape) and yields the
// authored builds BYTE-FOR-BYTE: every field is the pipeline's proven
// no-op value (paint MONO, empty details, shape identity, the classic
// flame's literal stops), and the harness pins the contract. Integration
// consumes starterSpec() for the player's first morph; rolled seeds come
// later. The starter never drifts. Pair with makePalette('ALLIANCE'). ──
export function starterSpec() {
  const flame = flameRamp('classic');
  const plasma = [125, 232, 243];
  return {
    seed: 0,
    name: 'MORPHER',
    archetype: 'STARTER',
    tier: 'NORMAL',
    // The authored starter is deliberately balanced -- it is the issued machine every run
    // begins in, so it reads as AMALGAM: no tradeoff, mid storage. Giving it a class here
    // means nothing downstream has to special-case "the spec with no stats".
    cls: 'AMALGAM',
    // The issued machine starts at the ladder's floor -- the Grade System's
    // E-start rule (everything begins at E; the grind is finding better).
    // Authored here, not rolled: the starter never drifts.
    grade: 'E',
    stats: { integrity: 0.7, speed: 0.68, storage: 0.54 },
    theme: 'ALLIANCE',
    palette: null, // the consumer supplies makePalette('ALLIANCE') -- the authored theme
    fx: {
      flame,
      flameStr: flame.map((c) => c[0] + ',' + c[1] + ',' + c[2]),
      flameKind: 'classic',
      plasma,
      plasmaHot: mixc(plasma, [255, 255, 255], 0.72),
    },
    shape: { scale: 1, height: 1, width: 1 }, // applyShape's exact identity
    details: { buggy: [], bot: [], ship: [] }, // emitDetails no-op
    body: {
      buggy: { paint: 'MONO', grammar: { construction: 'LOCKED', extreme: 'none' } },
      bot: {
        paint: 'MONO',
        dims: undefined,
        topo: { head: 'LOCKED', back: 'LOCKED', pauldronAsym: 0 },
      },
      ship: {
        paint: 'MONO',
        dims: undefined,
        topo: { wingPlan: 'LOCKED', engines: 3, tail: 'LOCKED' },
      },
    },
  };
}

// ── flame ramps — 4 stops, core -> tail (MIRROR the editor plume layout).
// 'classic' stop 0 reproduces the locked warm-white core family. ────────────
export function flameRamp(kind, r, hueSeed) {
  const ramp4 = (h, s) => [
    hsl(h + 8, s * 0.45, 0.88),
    hsl(h, s, 0.62),
    hsl(h - 8, s, 0.52),
    hsl(h - 16, s * 0.95, 0.4),
  ];
  switch (kind) {
    case 'classic':
      return [
        [255, 244, 210],
        [255, 168, 70],
        [255, 120, 40],
        [230, 80, 30],
      ];
    case 'hot':
      return ramp4(rf(r, 14, 26), 1.0);
    case 'smoky':
      return [
        [255, 232, 196],
        [232, 140, 62],
        [150, 96, 60],
        [84, 70, 62],
      ];
    case 'cold':
      return ramp4(rf(r, 190, 225), 0.9);
    case 'radiant':
      return ramp4(rf(r, 42, 58), 0.95);
    case 'exotic': {
      const h1 = rf(r, 0, 360);
      const h2 = h1 + rf(r, 90, 180);
      return [
        hsl(h1 + 10, 0.5, 0.9),
        hsl(h1, 0.95, 0.6),
        hsl(h2, 0.95, 0.52),
        hsl(h2 - 10, 0.9, 0.38),
      ];
    }
    default:
      return flameRamp('classic', r, hueSeed);
  }
}

import { rollBuggyBody, rollBotBody, rollShipBody } from './morphbody.js';
import { mkAnatomy } from './rover.js';

// ── the GENOME ───────────────────────────────────────────────────────────────
export function generateMorphSpec(seed, opts = {}) {
  const s = seed >>> 0;
  const r = mulberry(s);
  const tier = opts.tier && TIERS[opts.tier] ? opts.tier : wpick(r, TIER_ROLL);
  const T = TIERS[tier];
  // Drawn from a SEPARATE stream, not from `r`.
  //
  // Taking these from the shared stream shifted every roll after them, so adding a stat
  // block silently became a different morph for every seed in the game -- the surface
  // golden moved on three scenarios and caught it. Same shape as the audio-rng fault the
  // 2026-07-19 audit found: a draw from a shared sequence is not additive, it displaces
  // everything downstream. A salted stream keeps the existing universe byte-identical.
  const rc = mulberry((s ^ 0x5c1a5) >>> 0);
  // Draw unconditionally, then override. Skipping the draw when opts.cls is supplied
  // left `rc` at a different position, so a forced spec and its own rolled equivalent
  // came out with different STATS for the same seed -- the override changed more than
  // the thing being overridden.
  const rolledCls = wpick(rc, CLASS_ROLL);
  const cls = opts.cls && CLASSES[opts.cls] ? opts.cls : rolledCls;
  const CB = CLASSES[cls];
  // Three stats, all from class. Q3: "Class is the single dial across both stats", and
  // archetype does NOT touch them -- archetype is flavour inside the envelope.
  //
  // STORAGE is what a haul comes home in (Q6: "extracting a loaded morph is how a haul
  // comes home"), and what a CRITICAL wreck spills. Weighted Magnum-high / Bantam-low,
  // which Q3 calls "a natural fit" while marking it TBD -- so this is the natural
  // reading, not a settled decision, and it is the one number here worth re-opening.
  const stats = {
    integrity: +rf(rc, CB.integrity[0], CB.integrity[1]).toFixed(3),
    speed: +rf(rc, CB.speed[0], CB.speed[1]).toFixed(3),
    storage: +rf(rc, CB.storage[0], CB.storage[1]).toFixed(3),
  };
  // ── GRADE (Grade System, 2026-07-24) ── a THIRD salted stream. The stat
  // block's lesson holds: a draw from a shared sequence displaces everything
  // downstream, so the grade gets its own stream and the existing universe
  // stays byte-identical. Drawn unconditionally, then overridden (the same
  // rule as cls above, for the same reason).
  const rg = mulberry((s ^ 0x6ade9) >>> 0);
  // The S8 tilt (opts.rollK): the same single draw mapped through tilted
  // weights -- k = 0 is the identity, so every displacement pin stands.
  const rolledGrade = wpick(rg, tiltWeights(GRADE_ROLL, opts.rollK || 0));
  const grade = opts.grade && isGrade(opts.grade) ? opts.grade : rolledGrade;

  const arch = opts.archetype
    ? ARCHETYPES.find((a) => a.id === opts.archetype) || pick(r, ARCHETYPES)
    : pick(r, ARCHETYPES);

  // ── hue plan: base hue from the family's bands; the harmony model places
  // the accent and trim hues around it ──
  const band = pick(r, arch.hue);
  const hue = rf(r, band[0], band[1]);
  const harmony = wpick(r, arch.harmony);
  let accentH, trimH;
  if (harmony === 'mono') {
    accentH = hue + rf(r, -14, 14);
    trimH = hue + rf(r, -10, 10);
  } else if (harmony === 'analogous') {
    accentH = hue + rf(r, 22, 42) * (chance(r, 0.5) ? 1 : -1);
    trimH = hue + rf(r, -16, 16);
  } else if (harmony === 'complement') {
    accentH = hue + 180 + rf(r, -12, 12);
    trimH = hue + rf(r, -12, 12);
  } else if (harmony === 'split') {
    accentH = hue + (chance(r, 0.5) ? 150 : 210) + rf(r, -10, 10);
    trimH = hue + rf(r, -12, 12);
  } else if (harmony === 'triadic') {
    accentH = hue + 120 + rf(r, -10, 10);
    trimH = hue + 240 + rf(r, -10, 10);
  } else {
    // clash — the salvage-yard special: an unrelated accent hue
    accentH = rf(r, 0, 360);
    trimH = hue + rf(r, -20, 20);
  }

  // ── SERIOUS PALETTE DISCIPLINE (Mac's note): military-industrial paint
  // across the board. Saturation capped and pulled down, hull lightness
  // compressed off pastel, a neutral grey wash on the body channels. The
  // hue identity each seed rolled is untouched -- and glows, plasma, and
  // nav lights stay vivid, because light is functional on a war machine. ──
  const SR = {
    satCap: 0.52,
    satMul: 0.72,
    lumLift: 0.24,
    lumCap: 0.74,
    grey: [118, 120, 124],
    greyMix: 0.12,
  };
  const sat = Math.min(SR.satCap, rf(r, arch.sat[0], arch.sat[1]) * T.satX * SR.satMul);
  const lum = rf(r, arch.lum[0], arch.lum[1]);
  const irid = chance(r, T.iridescent); // EXOTIC lean: hull splits into a two-tone sheen

  // ── theme (PRESET-shaped, 12 keys) ──
  const hullBase = mixc(
    hsl(hue, sat * 0.5, Math.min(SR.lumCap, lum + SR.lumLift)),
    SR.grey,
    SR.greyMix,
  );
  const hull = irid ? mixc(hullBase, hsl(accentH, sat * 0.5, lum + 0.3), 0.35) : hullBase;
  const accent = mixc(hsl(accentH, sat, lum), SR.grey, SR.greyMix);
  const trim = mixc(hsl(trimH, sat * 0.9, Math.max(0.1, lum - 0.22)), SR.grey, SR.greyMix);
  const metalWarm = rf(r, -1, 1); // cool steel <-> bronze-warm
  const metal = mixc(
    [100, 104, 112],
    hsl(metalWarm > 0 ? 36 : 215, 0.22, 0.42),
    Math.abs(metalWarm) * 0.45,
  );
  const metalD = scalec(metal, 0.52);
  // GREYSCALE FUNCTIONAL PARTS (Mac's rule): cockpits and windows read as
  // GLASS, not paint -- a near-neutral cool glazing on every machine. The
  // old hue roll stays as a dead draw for main-stream position stability.
  const _glassHueDead = harmony === 'mono' ? hue + 150 : accentH + rf(r, -20, 20);
  const glass = hsl(212, 0.07, 0.6);
  const tire = mixc([30, 30, 34], hsl(hue, 0.3, 0.12), 0.35);
  const frame = mixc([122, 128, 138], hsl(hue, 0.25, 0.5), 0.3);
  const frameD = scalec(frame, 0.46);
  const light =
    tier === 'NORMAL' ? [255, 236, 170] : mixc([255, 236, 170], hsl(accentH, 0.7, 0.72), 0.55);
  const theme = {
    hull,
    accent,
    trim,
    metal,
    metalD,
    glass,
    tire,
    hub: mixc([142, 146, 152], hsl(hue, 0.18, 0.55), 0.25),
    rim: mixc([92, 96, 102], hsl(hue, 0.18, 0.4), 0.25),
    frame,
    frameD,
    light,
  };

  // ── derive the C palette (MIRROR makePalette's mapping; rim/hub run
  // through the theme here so PROC machines get matched wheels) ──
  const C = {
    hullT: theme.hull,
    hullB: theme.accent,
    hullD: theme.trim,
    gun: theme.metal,
    gunD: theme.metalD,
    glass: theme.glass,
    tire: theme.tire,
    tireD: scalec(theme.tire, 0.6),
    rim: theme.rim,
    hub: theme.hub,
    frame: theme.frame,
    frameD: theme.frameD,
    light: theme.light,
    bodyT: theme.hull,
    bodyS: theme.accent,
    bodyD: theme.trim,
    cage: theme.frame,
    deck: theme.accent,
    // raw rolled scalars, stashed for the post-fork HULL CLASS derivation
    // (the body channels above are PRE-CLASS and get overwritten there)
    _p: { hue, accentH, trimH },
  };

  // ── effects DNA ──
  const wildFlame = chance(r, T.flameWild);
  const flame = flameRamp(
    wildFlame ? (tier === 'EXOTIC' ? 'exotic' : pick(r, ['hot', 'cold', 'radiant'])) : arch.flame,
    r,
    hue,
  );
  const glow = tier === 'NORMAL' ? hsl(accentH, 0.85, 0.66) : hsl(rf(r, 0, 360), 0.9, 0.68);
  const plasma = tier === 'NORMAL' ? [125, 232, 243] : hsl(rf(r, 0, 360), 0.78, 0.72);
  const fx = {
    flame, // 4-stop ramp, core -> tail
    flameStr: flame.map((c) => c[0] + ',' + c[1] + ',' + c[2]), // editor glow() strings
    plasma,
    plasmaHot: mixc(plasma, [255, 255, 255], 0.72),
    lamp: theme.light,
    glow,
  };
  C.plasma = fx.plasma; // rover.js blade hook (defaults to the locked cyan when absent)
  C.plasmaHot = fx.plasmaHot;

  // ── silhouette DNA ──
  const shape = {
    scale: rf(r, arch.shape.s[0], arch.shape.s[1]),
    height: rf(r, arch.shape.h[0], arch.shape.h[1]),
    width: rf(r, arch.shape.w[0], arch.shape.w[1]),
  };

  // ── detail loadout per form: budgeted picks from the family pool, each
  // with its own rolled parameters; ALIEN+ may roll one asymmetric piece ──
  const rollDetails = (pool) => {
    const n = Math.min(pool.length, ri(r, T.budget[0], T.budget[1]));
    const bag = pool.slice();
    const out = [];
    for (let i = 0; i < n; i++) {
      const kind = bag.splice((r() * bag.length) | 0, 1)[0];
      out.push({
        kind,
        size: rf(r, 0.8, 1.3),
        count: ri(r, 1, 3),
        sweep: rf(r, -0.5, 0.7),
        glowy: chance(r, tier === 'NORMAL' ? 0.25 : 0.55),
        asym: chance(r, T.asym) ? (chance(r, 0.5) ? 1 : -1) : 0,
        v: r(), // free variation channel per emitter
      });
    }
    return out;
  };
  const details = {
    bot: rollDetails(arch.pools.bot),
    buggy: rollDetails(arch.pools.buggy),
    ship: rollDetails(arch.pools.ship),
  };

  // ── BODY genomes: the machine itself, per form. The buggy body is fully
  // procedural (chassis family, wheels, canopy, kit, paint layout); bot and
  // ship body genomes land in their own stages and stay null until then. ──
  const body = {
    buggy: rollBuggyBody(r, arch.id, tier, cls),
    bot: rollBotBody(r, arch.id, tier, cls),
    ship: rollShipBody(r, arch.id, tier, cls),
  };

  // ── callsign ──
  const name = pick(r, arch.prefixes) + '-' + ri(r, 1, 99) + ' ' + pick(r, arch.cores);

  // ── STAGE-D rolls: livery + plume profile from a FORKED stream. The main
  // stream's draw order is a compatibility surface (every existing seed's
  // machines are pinned to it), so late-arriving genome layers fork their
  // own deterministic stream off the seed and consume ZERO main draws. ──
  const r2 = mulberry((s ^ 0x9e3779b9) >>> 0);
  body.bot.paint = pick(
    r2,
    {
      IRONCLAD: ['GUARD', 'DUO', 'MONO'],
      EMBERWORN: ['GUARD', 'DUO', 'MONO'],
      SPECTRE: ['CORE', 'MONO', 'DUO'],
      NULLDRIFT: ['CORE', 'MONO', 'DUO'],
      VANGUARD: ['CORE', 'GUARD', 'MONO'],
      AURELIAN: ['CORE', 'GUARD', 'MONO'],
    }[arch.id] || ['MONO', 'GUARD', 'CORE', 'DUO'],
  );
  body.ship.paint = pick(
    r2,
    {
      RAZORWING: ['TIPS', 'SPINE', 'MONO'],
      SPECTRE: ['TIPS', 'SPINE', 'MONO'],
      IRONCLAD: ['TAILBAND', 'NOSECONE', 'MONO'],
      CORSAIR: ['TAILBAND', 'NOSECONE', 'MONO'],
      AURELIAN: ['NOSECONE', 'SPINE', 'MONO'],
      VANGUARD: ['NOSECONE', 'SPINE', 'MONO'],
    }[arch.id] || ['MONO', 'NOSECONE', 'TIPS', 'SPINE', 'TAILBAND'],
  );
  // plume profile: the archetype's burn signature, tier-jittered
  const PV = {
    EMBERWORN: { len: 1.45, wid: 1.3, flick: 1.45 },
    RAZORWING: { len: 1.55, wid: 0.72, flick: 0.9 },
    NULLDRIFT: { len: 0.7, wid: 0.85, flick: 0.55 },
    IRONCLAD: { len: 0.8, wid: 1.35, flick: 0.8 },
    SPECTRE: { len: 1.1, wid: 0.7, flick: 0.7 },
    CORSAIR: { len: 1.2, wid: 1.1, flick: 1.2 },
    DUNERUNNER: { len: 1.15, wid: 1.0, flick: 1.1 },
    AURELIAN: { len: 1.05, wid: 0.95, flick: 0.85 },
    TIDEBREAKER: { len: 0.9, wid: 1.2, flick: 1.0 },
  }[arch.id] || { len: 1, wid: 1, flick: 1 };
  const PJ = tier === 'EXOTIC' ? 0.12 : tier === 'ALIEN' ? 0.08 : 0.05;
  fx.plume = {
    len: +(PV.len * rf(r2, 1 - PJ, 1 + PJ)).toFixed(3),
    wid: +(PV.wid * rf(r2, 1 - PJ, 1 + PJ)).toFixed(3),
    flick: +(PV.flick * rf(r2, 1 - PJ, 1 + PJ)).toFixed(3),
  };

  // ── BUGGY TOPOLOGY GRAMMAR (no-two-alike arc). Three orthogonal axes
  // multiplied over the family system: CONSTRUCTION (the machine's grammar),
  // CAB position, and an occasional SUPERSTRUCTURE with legal asymmetry.
  // All fields roll NOW so every seed's machine is pinned for the whole
  // arc; build stages consume them one at a time. Fork ordering contract:
  // these draws sit AFTER every stage-D draw -- append-only, forever. ──
  const bg = body.buggy;
  const CONSTR_W = {
    SCARAB: [
      ['ENCLOSED', 5],
      ['OPENFRAME', 2],
      ['FLATBED', 1],
    ],
    WEDGE: [
      ['ENCLOSED', 6],
      ['OPENFRAME', 2],
    ],
    BRICK: [
      ['ENCLOSED', 4],
      ['FLATBED', 3],
      ['OPENFRAME', 1],
    ],
    SKIFF: [
      ['ENCLOSED', 4],
      ['OPENFRAME', 4],
    ],
    CRAWLER: [
      ['OPENFRAME', 5],
      ['ENCLOSED', 3],
    ],
    LONGHAUL: [
      ['ENCLOSED', 4],
      ['FLATBED', 4],
    ],
    BULLNOSE: [
      ['ENCLOSED', 5],
      ['FLATBED', 2],
      ['OPENFRAME', 1],
    ],
    MANTIS: [
      ['ENCLOSED', 5],
      ['OPENFRAME', 3],
    ],
    // MULE is a working truck, so FLATBED dominates -- that construction crops
    // the loft to a cab and decks the rest, which is exactly the cab-and-bed read
    // the family's stations are shaped for. ENCLOSED is the covered cargo body.
    // No OPENFRAME: a military truck is not a skeleton buggy.
    MULE: [
      ['FLATBED', 6],
      ['ENCLOSED', 3],
    ],
  }[bg.family];
  const construction = wpick(r2, CONSTR_W);
  const cab = wpick(
    r2,
    bg.family === 'LONGHAUL' || bg.family === 'BULLNOSE'
      ? [
          ['FRONT', 6],
          ['MID', 1],
        ]
      : construction === 'FLATBED'
        ? [
            ['FRONT', 4],
            ['MID', 2],
          ]
        : [
            ['FRONT', 4],
            ['MID', 2],
            ['REAR', 1],
          ],
  );
  const superstructure = wpick(r2, [
    ['none', 13],
    [bg.kit === 'SALVAGE' ? 'crane' : 'tanks', 3],
    [bg.kit === 'SENSOR' ? 'tower' : 'hump', 2.5],
    [bg.kit === 'CARGO' ? 'tanks' : 'crane', 1.5],
  ]);
  bg.grammar = {
    construction,
    cab,
    superstructure,
    superSide: superstructure !== 'none' && chance(r2, 0.42) ? (chance(r2, 0.5) ? 1 : -1) : 0,
    v: r2(),
  };

  // ── EXTREME REGIMES (no-two-alike stage 6): families own corners, they
  // don't hover near 1.0. A regime mutates the rolled stance post-hoc --
  // zero main-stream draws, derived fields kept consistent (track follows
  // width, belly and crown follow lift, the lowrider clamps above its own
  // axle line). Append-only fork ordering holds: these draws sit last. ──
  if (chance(r2, 0.14)) {
    const home =
      {
        LONGHAUL: 'STRETCH',
        BULLNOSE: 'STRETCH',
        CRAWLER: 'TALLBOY',
        MANTIS: 'TALLBOY',
        SKIFF: 'LOWRIDER',
        WEDGE: 'LOWRIDER',
        BRICK: 'WIDEBODY',
        SCARAB: 'WIDEBODY',
      }[bg.family] || 'STRETCH';
    const regime = chance(r2, 0.7)
      ? home
      : pick(r2, ['STRETCH', 'WIDEBODY', 'TALLBOY', 'LOWRIDER']);
    if (regime === 'STRETCH') {
      bg.len = +(bg.len * rf(r2, 1.32, 1.52)).toFixed(2);
    } else if (regime === 'WIDEBODY') {
      const f = rf(r2, 1.28, 1.42);
      bg.wid = +(bg.wid * f).toFixed(2);
      bg.wheels.ty = +(bg.wheels.ty * f).toFixed(2);
    } else if (regime === 'TALLBOY') {
      const d = +rf(r2, 1.1, 1.7).toFixed(2);
      bg.liftZ = +(bg.liftZ + d).toFixed(2);
      bg.belly = +(bg.belly + d).toFixed(2);
      bg.hgt = +(bg.hgt + d).toFixed(2);
    } else {
      // LOWRIDER: drop the stance, never below the axle line, then squash.
      // Bodies that already sit at the line skip the drop and only squash.
      const room = bg.belly - bg.wheels.r * 0.62 - 0.2;
      const d = room < 0.15 ? 0 : +Math.min(room, bg.liftZ * 0.75 + 0.45, 1.3).toFixed(2);
      bg.liftZ = +(bg.liftZ - d).toFixed(2);
      bg.belly = +(bg.belly - d).toFixed(2);
      bg.hgt = +(bg.belly + (bg.hgt - d - bg.belly) * 0.8).toFixed(2);
    }
    bg.grammar.extreme = regime;
  } else {
    bg.grammar.extreme = 'none';
  }

  // ── BOT + SHIP TOPOLOGY (no-two-alike, second front). All fields roll
  // NOW so every seed's machines are pinned for the whole arc; the
  // builders consume them stage by stage. Fork ordering contract holds:
  // these draws sit after every buggy-grammar and regime draw. ──
  body.bot.topo = {
    head: wpick(r2, [
      ['LOCKED', 4],
      ['DOME', 2],
      ['SLAB', 2],
      ['TWINHORN', 1.5],
      ['HEADLESS', 1],
    ]),
    back: wpick(r2, [
      ['LOCKED', 4],
      ['STACKS', 2],
      ['HUMP', 2],
      ['WINGPACK', 1.5],
    ]),
    pauldronAsym: chance(r2, 0.18) ? (chance(r2, 0.5) ? 1 : -1) : 0,
  };
  body.ship.topo = {
    // SWEPT (2026-07-19) is the straight-edged plan: both wing edges on one line
    // root to tip, one continuous section instead of four terraced boxes. Weighted
    // level with LOCKED rather than below it -- it is the same planform done
    // properly, not an exotic. Adding an option here re-distributes THIS draw only;
    // it shifts no draw order, so the append-only fork contract is untouched.
    wingPlan: wpick(r2, [
      ['LOCKED', 4],
      ['SWEPT', 4],
      ['CANARD', 2],
      ['TRIFIN', 1.5],
      ['LIFTBODY', 1.5],
    ]),
    engines: wpick(r2, [
      [3, 5],
      [2, 2],
      [4, 2],
    ]),
    tail: wpick(r2, [
      ['LOCKED', 5],
      ['VEE', 2],
      ['HIGHBOOM', 1.5],
    ]),
  };

  // ── BODY PAINT, the continuous model (Mac's direction was a vibe, not
  // a spec): machines that look DESIGNED. Value first, on a continuum
  // weighted toward bright and dark; the middle exists but arrives as
  // NEUTRAL (saturation budget falls toward zero at mid-value, so pastel
  // cannot happen); whites and blacks may carry a faint hue tint; a rich
  // full-color body is the occasional tail, not a bucket. The seed's hue
  // identity lives in the ACCENT, which is always confident. Rolled from
  // the append-only fork tail -- zero main-stream draws. ──
  {
    const P = C;
    const pp = P._p;
    const lobe = r2();
    const V =
      lobe < 0.52
        ? 0.9 - Math.pow(r2(), 1.7) * 0.26 // bright lobe: whites down through silvers
        : lobe < 0.84
          ? 0.14 + Math.pow(r2(), 1.4) * 0.24 // dark lobe: blacks up through gunmetals
          : 0.4 + r2() * 0.2; // the middle band -- forced neutral below
    const dm = Math.min(1, Math.abs(V - 0.5) * 2.2);
    let bodySat = 0.035 + Math.pow(dm, 1.6) * 0.11;
    if (chance(r2, 0.15)) bodySat = 0.36 + r2() * 0.22; // the rich tail
    let hull = hsl(pp.hue, bodySat, V);
    if (irid) {
      // IRIDESCENT (the EXOTIC lean, rewired onto the continuum): the hull
      // splits into a two-tone SHEEN -- a second tone at an accent-family
      // hue, same value neighborhood, blended in. On light hulls it reads
      // as a tinted pearl gloss; on darks, an oil-slick. This is the tier
      // signature the continuum had silently overwritten.
      const sheen = hsl(pp.accentH + 36, Math.min(0.55, bodySat + 0.3), Math.min(0.92, V + 0.06));
      hull = mixc(hull, sheen, 0.38);
    }
    const accent = hsl(pp.accentH, 0.78 + r2() * 0.14, V > 0.55 ? 0.5 : 0.58);
    const trim = V > 0.5 ? hsl(pp.trimH, 0.42, 0.2) : hsl(pp.trimH, 0.3, 0.46);
    P.hullT = hull;
    P.bodyT = hull;
    P.hullB = accent;
    P.bodyS = accent;
    P.deck = accent;
    P.hullD = trim;
    P.bodyD = trim;
  }

  // ── BOOST VARIETY (Mac's note): the population's flames vary. The fork
  // rerolls the whole ramp with widened kinds -- zero main-stream draws,
  // the original flame roll stays in place as a dead draw. ──
  {
    const kind = wpick(r2, [
      ['classic', 3],
      ['hot', 2],
      ['cold', 2],
      ['radiant', 1.5],
      ['exotic', tier === 'EXOTIC' ? 3 : 0.6],
    ]);
    const fl = flameRamp(kind, r2, C._p.hue);
    fx.flame = fl;
    fx.flameStr = fl.map((c) => c[0] + ',' + c[1] + ',' + c[2]);
    fx.flameKind = kind;
  }

  return {
    seed: s,
    name,
    archetype: arch.id,
    tier,
    cls,
    grade,
    stats,
    theme,
    palette: C,
    fx,
    shape,
    details,
    body,
  };
}

// ── anchor scan: read landmark SURFACES off the LIVE face set so details
// ride whatever the locked builders produce, frame by frame. Each window
// keeps its faces grouped by axis normal; attachments SEAT FLUSH on a chosen
// face's plane (centroid + clamped footprint) -- never on a lone vertex,
// never at an interpolated box coordinate, so nothing can float. ──────────
function scanWin(faces, pred) {
  const w = {
    x0: 1e9,
    x1: -1e9,
    y0: 1e9,
    y1: -1e9,
    z0: 1e9,
    z1: -1e9,
    up: [],
    dn: [],
    px: [],
    nx: [],
    py: [],
    ny: [],
    n: 0,
  };
  for (const f of faces) {
    let inside = true;
    for (const p of f.p) if (!pred(p)) inside = false;
    for (const p of f.p) {
      if (!pred(p)) continue;
      w.n++;
      if (p[0] < w.x0) w.x0 = p[0];
      if (p[0] > w.x1) w.x1 = p[0];
      if (p[1] < w.y0) w.y0 = p[1];
      if (p[1] > w.y1) w.y1 = p[1];
      if (p[2] < w.z0) w.z0 = p[2];
      if (p[2] > w.z1) w.z1 = p[2];
    }
    if (!inside) continue;
    // a fully-inside face joins its normal bucket with a seat record:
    // centroid + half extents (the flush-mount footprint)
    let cx = 0,
      cy = 0,
      cz = 0;
    for (const p of f.p) {
      cx += p[0];
      cy += p[1];
      cz += p[2];
    }
    // n-gon safe: wheel discs and angled hull plates are not quads
    cx /= f.p.length;
    cy /= f.p.length;
    cz /= f.p.length;
    let hx = 0,
      hy = 0,
      hz = 0;
    for (const p of f.p) {
      hx = Math.max(hx, Math.abs(p[0] - cx));
      hy = Math.max(hy, Math.abs(p[1] - cy));
      hz = Math.max(hz, Math.abs(p[2] - cz));
    }
    const seat = { c: [cx, cy, cz], h: [hx, hy, hz], area: 0, b: f.b };
    seat.area = Math.abs(f.n[0]) > 0.7 ? hy * hz : Math.abs(f.n[1]) > 0.7 ? hx * hz : hx * hy;
    if (f.n[2] > 0.7) w.up.push(seat);
    else if (f.n[2] < -0.7) w.dn.push(seat);
    else if (f.n[0] > 0.7) w.px.push(seat);
    else if (f.n[0] < -0.7) w.nx.push(seat);
    else if (f.n[1] > 0.7) w.py.push(seat);
    else if (f.n[1] < -0.7) w.ny.push(seat);
  }
  return w.n ? w : null;
}
// pick the seat nearest a target (nulls in the target skip that axis);
// tiny seats lose to a mild area bonus so studs prefer real plates
function pickSeat(list, tx, ty, tz) {
  if (!list || !list.length) return null;
  // sliver guard: a stake post's 0.07-area top can sit nearer the window
  // center than the cab roof and win on distance -- then the piece
  // overhangs its seat and the floater gate fires. Real surfaces beat
  // slivers whenever they exist; windows with ONLY slivers keep them.
  const big = list.filter((s) => s.area >= 0.35);
  if (big.length) list = big;
  let best = null,
    bs = 1e18;
  for (const s of list) {
    const d =
      (tx == null ? 0 : (s.c[0] - tx) * (s.c[0] - tx)) +
      (ty == null ? 0 : (s.c[1] - ty) * (s.c[1] - ty)) +
      (tz == null ? 0 : (s.c[2] - tz) * (s.c[2] - tz)) -
      Math.min(2, s.area) * 0.6;
    if (d < bs) {
      bs = d;
      best = s;
    }
  }
  return best;
}
const clampHalf = (want, have) => Math.max(0.12, Math.min(want, have * 0.92));
// outward faces for one side: normal sign alone is not side -- a left
// pauldron's INNER wall has a +y normal, and an attachment seated there
// stabs inward across the body gap. Filter by centroid side too.
export const sideSeats = (w, sgn) => (sgn > 0 ? w.py : w.ny).filter((s) => s.c[1] * sgn > 0);
// standing details (masts, stacks, bars) never plant on canopy GLASS: a
// mast through a glass pod reads broken. Palette glass is reference-shared
// from makePalette/the genome, so identity is the honest test.
const solidSeats = (seats, P) => seats.filter((s) => s.b !== P.glass);

function anchorsFor(form, faces, botDims) {
  const all = scanWin(faces, () => true);
  if (!all) return null;
  const a = { all };
  if (form === 'bot') {
    // anatomy-aware bands: the window constants are authored against the
    // LOCKED skeleton, so a stretched genome bot remaps them through the
    // SAME spine/width math the body itself used (mkAnatomy). dims absent =
    // identity = the authored constants verbatim.
    const A = botDims ? mkAnatomy(botDims) : null;
    const az = (z) => (A ? A.z(z) : z);
    const cw = A ? botDims.chestW || 1 : 1;
    const sw = A ? botDims.shoW || 1 : 1;
    const hs = A ? botDims.headS || 1 : 1;
    a.head = scanWin(faces, (p) => Math.abs(p[1]) < 2.2 * hs && p[2] > all.z1 - 4.5 * hs);
    // the TORSO frames chest/back: whole-model extremes are limb-dominated
    // mid-pose (a toe can out-reach the chest), so window off the core mass
    const torso = scanWin(faces, (p) => Math.abs(p[1]) < 3 * cw && p[2] > az(8) && p[2] < az(16));
    if (torso) {
      a.back = scanWin(
        faces,
        (p) =>
          Math.abs(p[1]) < 3.2 * cw && p[2] > az(9) && p[2] < az(15.5) && p[0] < torso.x0 + 1.6,
      );
      a.chest = scanWin(
        faces,
        (p) =>
          Math.abs(p[1]) < 3 * cw && p[2] > az(8.5) && p[2] < az(13.5) && p[0] > torso.x1 - 1.6,
      );
    }
    // x-clamped: pauldrons hug the torso; the guard FISTS also live at
    // |y|>3.4, z~12 but ride forward -- without the clamp, studs and spikes
    // seat on the hands and breathe with them
    a.shoulder = scanWin(
      faces,
      (p) =>
        Math.abs(p[1]) > 3.4 * sw && p[2] > az(11.5) && p[2] < az(15.2) && p[0] > -3.5 && p[0] < 4,
    );
  } else if (form === 'buggy') {
    // extents-relative bands (floors keep today's behavior on standard
    // bodies; the topology grammar's extremes scale instead of slipping)
    const yR = Math.max(4.5, all.y1 * 0.72);
    const xR = Math.max(7, all.x1 * 0.52);
    const zHi = Math.max(5.5, all.z1 * 0.62);
    a.roof = scanWin(
      faces,
      (p) => Math.abs(p[1]) < yR && Math.abs(p[0]) < xR && p[2] > all.z1 - 2.2,
    );
    a.rear = scanWin(faces, (p) => p[0] < all.x0 + 3 && p[2] > Math.max(2.5, all.z1 * 0.3));
    a.front = scanWin(faces, (p) => p[0] > all.x1 - 3 && p[2] > 1.5 && p[2] < zHi);
    a.side = scanWin(
      faces,
      (p) => Math.abs(p[1]) > all.y1 - 1.6 && p[2] > 1.5 && p[2] < zHi * 0.92,
    );
  } else {
    a.nose = scanWin(faces, (p) => p[0] > all.x1 - 3.5 && Math.abs(p[1]) < 4);
    a.tail = scanWin(faces, (p) => p[0] < all.x0 + 4 && Math.abs(p[1]) < 6);
    // the dorsal RIDGE: high faces near the CENTERLINE. The old window keyed
    // off the global max z and assumed the spine was the ship's highest
    // surface -- the topology arc's tall fins broke that, the window became
    // fin-tops-only, and dorsal details migrated onto ONE fin (Mac's tall
    // fin with no twin). Two passes: the spine's own max, then the band.
    let spineZ1 = -1e9;
    for (const fc of faces)
      for (const p of fc.p) if (Math.abs(p[1]) < 1.8 && p[2] > spineZ1) spineZ1 = p[2];
    a.dorsal = scanWin(faces, (p) => Math.abs(p[1]) < 1.8 && p[2] > spineZ1 - 2);
    a.wingR = scanWin(faces, (p) => p[1] > all.y1 - 2.2);
    a.wingL = scanWin(faces, (p) => p[1] < all.y0 + 2.2);
  }
  return a;
}

// ── face emitters (MIRROR the builders' box winding exactly) ────────────────
function mkBox(faces, x0, x1, y0, y1, z0, z1, top, side, bot) {
  bot = bot || side;
  const c = [
    [x0, y0, z0],
    [x1, y0, z0],
    [x1, y1, z0],
    [x0, y1, z0],
    [x0, y0, z1],
    [x1, y0, z1],
    [x1, y1, z1],
    [x0, y1, z1],
  ];
  const F = (pts, b, n) => faces.push({ p: pts, b, n, w: null });
  F([c[4], c[5], c[6], c[7]], top, [0, 0, 1]);
  F([c[3], c[2], c[1], c[0]], bot, [0, 0, -1]);
  F([c[1], c[2], c[6], c[5]], side, [1, 0, 0]);
  F([c[0], c[4], c[7], c[3]], side, [-1, 0, 0]);
  F([c[0], c[1], c[5], c[4]], side, [0, -1, 0]);
  F([c[2], c[3], c[7], c[6]], side, [0, 1, 0]);
}
// a swept blade: a thin plate sheared along x as it rises (fins, crests)
function mkBlade(faces, cx, cy, baseZ, len, h, th, sweep, col, colD) {
  const x0 = cx - len / 2,
    x1 = cx + len / 2;
  const sx = sweep * h;
  const F = (pts, b, n) => faces.push({ p: pts, b, n, w: null });
  const lo = [
    [x0, cy - th, baseZ],
    [x1, cy - th, baseZ],
    [x1, cy + th, baseZ],
    [x0, cy + th, baseZ],
  ];
  const hi = [
    [x0 + sx, cy - th, baseZ + h],
    [x1 + sx, cy - th, baseZ + h],
    [x1 + sx, cy + th, baseZ + h],
    [x0 + sx, cy + th, baseZ + h],
  ];
  F([hi[0], hi[1], hi[2], hi[3]], col, [0, 0, 1]);
  F([lo[0], lo[1], hi[1], hi[0]], colD, [0, -1, 0]);
  F([lo[3], lo[2], hi[2], hi[3]], colD, [0, 1, 0]);
  F([lo[1], lo[2], hi[2], hi[1]], col, [1, 0, 0]);
  F([lo[0], lo[3], hi[3], hi[0]], col, [-1, 0, 0]);
}
// a tapering spike from a base point along a direction (horns, probes)
function mkSpike(faces, base, dir, len, w0, col, colD) {
  const tip = [base[0] + dir[0] * len, base[1] + dir[1] * len, base[2] + dir[2] * len];
  const up = Math.abs(dir[2]) > 0.85 ? [1, 0, 0] : [0, 0, 1];
  let ax = dir[1] * up[2] - dir[2] * up[1],
    ay = dir[2] * up[0] - dir[0] * up[2],
    az = dir[0] * up[1] - dir[1] * up[0];
  const al = Math.hypot(ax, ay, az) || 1e-4;
  ax = (ax / al) * w0;
  ay = (ay / al) * w0;
  az = (az / al) * w0;
  let bx = dir[1] * az - dir[2] * ay,
    by = dir[2] * ax - dir[0] * az,
    bz = dir[0] * ay - dir[1] * ax;
  const bl = Math.hypot(bx, by, bz) || 1e-4;
  bx = (bx / bl) * w0;
  by = (by / bl) * w0;
  bz = (bz / bl) * w0;
  const q = [
    [base[0] + ax + bx, base[1] + ay + by, base[2] + az + bz],
    [base[0] - ax + bx, base[1] - ay + by, base[2] - az + bz],
    [base[0] - ax - bx, base[1] - ay - by, base[2] - az - bz],
    [base[0] + ax - bx, base[1] + ay - by, base[2] + az - bz],
  ];
  const F = (pts, b, n) => faces.push({ p: pts, b, n, w: null });
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4;
    const mx = (q[i][0] + q[j][0]) / 2 - base[0],
      my = (q[i][1] + q[j][1]) / 2 - base[1],
      mz = (q[i][2] + q[j][2]) / 2 - base[2];
    const ml = Math.hypot(mx, my, mz) || 1e-4;
    F([q[i], q[j], tip, tip], i % 2 ? colD : col, [mx / ml, my / ml, mz / ml]);
  }
}
// per-emission seat ledger: rows of pipes/studs/fins target DIFFERENT seats;
// when a window only offers a few plates, duplicates would stack the same
// geometry twice in the same spot (one visible pipe, double draw) -- skip.
function takeSeat(used, seat) {
  if (!seat) return null;
  if (used.has(seat)) return null;
  used.add(seat);
  return seat;
}

// ── the detail library — every attachment SEATS on a chosen face: studs,
// masts, and stacks stand on UP faces; spikes and fins sprout from OUTWARD
// faces along their normal; plates mount on FORWARD faces. Built from the
// seat's centroid with a footprint clamped to the seat plate, an attachment
// cannot float by construction. Coordinates are MODEL space: they rotate,
// shade, and shadow for free in the renderer. ───────────────────────────────
const EMIT = {
  antennaMast(faces, d, a, P, fx) {
    const w = a.roof || a.head || a.dorsal || a.all;
    if (!w || !w.up.length) return;
    const ups = solidSeats(w.up, P);
    if (!ups.length) return;
    const used = new Set();
    const n = d.count;
    for (let i = 0; i < n; i++) {
      const fy = n === 1 ? 0 : (i / (n - 1) - 0.5) * 2;
      if (d.asym && Math.sign(fy || d.asym) !== d.asym) continue;
      const seat = takeSeat(
        used,
        pickSeat(
          ups,
          w.x0 + (w.x1 - w.x0) * (0.25 + 0.5 * d.v),
          (w.y0 + w.y1) / 2 + fy * (w.y1 - w.y0) * 0.32,
          null,
        ),
      );
      if (!seat) continue;
      const h = (3.2 + 2.6 * d.size) * (1 - 0.18 * i);
      const r = clampHalf(0.16, Math.min(seat.h[0], seat.h[1]));
      mkBox(
        faces,
        seat.c[0] - r,
        seat.c[0] + r,
        seat.c[1] - r,
        seat.c[1] + r,
        seat.c[2],
        seat.c[2] + h,
        P.frame,
        P.frameD,
      );
      mkBox(
        faces,
        seat.c[0] - r - 0.18,
        seat.c[0] + r + 0.18,
        seat.c[1] - r - 0.18,
        seat.c[1] + r + 0.18,
        seat.c[2] + h,
        seat.c[2] + h + 0.6,
        d.glowy ? fx.glow : P.light,
        P.frameD,
      );
    }
  },
  crestFin(faces, d, a, P, fx) {
    const w = a.head || a.dorsal || a.roof || a.all;
    if (!w || !w.up.length) return;
    const seat = pickSeat(w.up, (w.x0 + w.x1) / 2, (w.y0 + w.y1) / 2, null);
    if (!seat) return;
    const span = Math.max(1.4, seat.h[0] * 1.8 + 0.6);
    const h = span * 0.45 * d.size + 1.6;
    mkBlade(
      faces,
      seat.c[0] + span * 0.08 * d.sweep,
      seat.c[1],
      seat.c[2] - 0.15,
      span,
      h,
      Math.min(0.24, Math.max(0.14, seat.h[1])),
      d.sweep,
      d.glowy ? fx.glow : P.hullB,
      P.hullD,
    );
  },
  hornPair(faces, d, a, P) {
    const w = a.head || a.front || a.nose || a.all;
    if (!w) return;
    const len = 2.2 + 2.2 * d.size;
    for (const sgn of [1, -1]) {
      if (d.asym && sgn !== d.asym) continue;
      const seat = pickSeat(sideSeats(w, sgn), (w.x0 + w.x1) / 2 + 0.6, null, w.z1 - 0.8);
      if (!seat) continue;
      mkSpike(
        faces,
        [seat.c[0], seat.c[1], seat.c[2]],
        [0.55 + d.sweep * 0.4, sgn * 0.45, 0.65],
        len,
        Math.max(0.16, Math.min(0.4 * d.size, seat.h[2] * 0.9)),
        P.gun,
        P.gunD,
      );
    }
  },
  exhaustStack(faces, d, a, P, fx) {
    const w = a.rear || a.back || a.tail || a.all;
    if (!w || !w.up.length) return;
    const ups = solidSeats(w.up, P);
    if (!ups.length) return;
    const used = new Set();
    const n = 1 + d.count;
    for (let i = 0; i < n; i++) {
      const fy = (i / Math.max(1, n - 1) - 0.5) * 2;
      if (d.asym && Math.sign(fy || d.asym) !== d.asym) continue;
      const seat = takeSeat(
        used,
        pickSeat(ups, w.x0 + 0.6, (w.y0 + w.y1) / 2 + fy * (w.y1 - w.y0) * 0.3, null),
      );
      if (!seat) continue;
      const h = (2.0 + 1.8 * d.size) * (1 - 0.14 * Math.abs(fy));
      const r = clampHalf(0.5, Math.min(seat.h[0], seat.h[1]));
      mkBox(
        faces,
        seat.c[0] - r,
        seat.c[0] + r,
        seat.c[1] - r,
        seat.c[1] + r,
        seat.c[2] - 0.4,
        seat.c[2] + h,
        P.gunD,
        P.gun,
      );
      mkBox(
        faces,
        seat.c[0] - r * 0.66,
        seat.c[0] + r * 0.66,
        seat.c[1] - r * 0.66,
        seat.c[1] + r * 0.66,
        seat.c[2] + h,
        seat.c[2] + h + 0.3,
        d.glowy ? fx.flame[1] : P.frameD,
        P.frameD,
      );
    }
  },
  shoulderSpikes(faces, d, a, P) {
    const w = a.shoulder || a.side || a.wingR || a.all;
    if (!w) return;
    for (const sgn of [1, -1]) {
      if (d.asym && sgn !== d.asym) continue;
      const bucket = sideSeats(w, sgn);
      const used = new Set();
      for (let i = 0; i < d.count; i++) {
        const seat = takeSeat(
          used,
          pickSeat(bucket, w.x0 + (w.x1 - w.x0) * (0.35 + 0.25 * i), null, w.z1 - 0.6 - 0.5 * i),
        );
        if (!seat) continue;
        mkSpike(
          faces,
          [seat.c[0], seat.c[1], seat.c[2]],
          [0.12, sgn * 0.85, 0.5 - 0.18 * i],
          1.5 + 1.4 * d.size - 0.3 * i,
          Math.max(0.16, Math.min(0.34 * d.size, seat.h[2] * 0.8)),
          P.gun,
          P.gunD,
        );
      }
    }
  },
  padRidge(faces, d, a, P) {
    const w = a.shoulder || a.roof || a.dorsal || a.all;
    if (!w || !w.up.length) return;
    for (const sgn of [1, -1]) {
      if (d.asym && sgn !== d.asym) continue;
      const side = w.up.filter((s) => s.c[1] * sgn > 0);
      if (!side.length) continue;
      const used = new Set();
      for (let i = 0; i < 2 + d.count; i++) {
        const seat = takeSeat(
          used,
          pickSeat(side, w.x0 + ((w.x1 - w.x0) * (i + 0.5)) / (2 + d.count), null, null),
        );
        if (!seat) continue;
        const rx = clampHalf(0.22, seat.h[0]);
        const ry = clampHalf(0.7, seat.h[1]);
        mkBox(
          faces,
          seat.c[0] - rx,
          seat.c[0] + rx,
          seat.c[1] - ry,
          seat.c[1] + ry,
          seat.c[2],
          seat.c[2] + 0.5 + 0.35 * d.size,
          P.hullB,
          P.hullD,
        );
      }
    }
  },
  emblemGlow(faces, d, a, P, fx) {
    const w = a.chest || a.roof || a.dorsal || a.nose || a.all;
    if (!w) return;
    const px = solidSeats(w.px, P);
    const onFront = px.length > 0;
    const seat = pickSeat(
      onFront ? px : solidSeats(w.up, P),
      null,
      (w.y0 + w.y1) / 2 + d.asym * 0.8,
      (w.z0 + w.z1) / 2,
    );
    if (!seat) return;
    if (onFront) {
      const hy = clampHalf(0.8 * d.size, seat.h[1]);
      const hz = clampHalf(0.8 * d.size, seat.h[2]);
      mkBox(
        faces,
        seat.c[0],
        seat.c[0] + 0.18,
        seat.c[1] - hy,
        seat.c[1] + hy,
        seat.c[2] - hz,
        seat.c[2] + hz,
        fx.glow,
        scalec(fx.glow, 0.6),
      );
    } else {
      // on a deck the emblem reads as LIVERY: a slim 2.2:1 bar running along
      // the seat plate's LONG axis (hull-top quads are wider transverse than
      // longitudinal, so the clamp would crush a fixed-axis bar square)
      const along = seat.h[0] >= seat.h[1];
      const hx = along ? clampHalf(1.5 * d.size, seat.h[0]) : clampHalf(0.55 * d.size, seat.h[0]);
      const hy = along ? clampHalf(0.55 * d.size, seat.h[1]) : clampHalf(1.5 * d.size, seat.h[1]);
      mkBox(
        faces,
        seat.c[0] - hx,
        seat.c[0] + hx,
        seat.c[1] - hy,
        seat.c[1] + hy,
        seat.c[2],
        seat.c[2] + 0.18,
        fx.glow,
        scalec(fx.glow, 0.6),
      );
    }
  },
  lightBar(faces, d, a, P, fx) {
    const w = a.roof || a.dorsal;
    if (!w || !w.up.length) return;
    // the bar belongs on the HULL roof, not a canopy cap or mast tip that
    // happens to sit higher in the window: consider only seats near the
    // window's best plate area, then aim for the forward-center
    const ups = solidSeats(w.up, P);
    if (!ups.length) return;
    let maxA = 0;
    for (const s of ups) maxA = Math.max(maxA, s.area);
    const plates = ups.filter((s) => s.area >= maxA * 0.6);
    const seat = pickSeat(
      plates,
      (w.x0 + w.x1) / 2 + (w.x1 - w.x0) * 0.22,
      (w.y0 + w.y1) / 2,
      null,
    );
    if (!seat) return;
    // and it may not out-reach its own seat by more than a lip
    const hw = Math.max(0.5, Math.min(2.4, (w.y1 - w.y0) * 0.42, seat.h[1] + 0.3));
    mkBox(
      faces,
      seat.c[0] - 0.35,
      seat.c[0] + 0.35,
      seat.c[1] - hw,
      seat.c[1] + hw,
      seat.c[2],
      seat.c[2] + 0.5,
      P.frame,
      P.frameD,
    );
    const n = 2 + d.count;
    for (let i = 0; i < n; i++) {
      const y = seat.c[1] - hw + ((2 * hw) / (n - 1)) * i;
      mkBox(
        faces,
        seat.c[0] - 0.24,
        seat.c[0] + 0.24,
        y - 0.28,
        y + 0.28,
        seat.c[2] + 0.5,
        seat.c[2] + 0.95,
        d.glowy ? fx.glow : P.light,
        P.frameD,
      );
    }
  },
  spoiler(faces, d, a, P) {
    const w = a.rear || a.tail;
    if (!w || !w.up.length) return;
    // each strut SEATS on its own rear-deck plate; the wing spans the struts
    const used = new Set();
    const struts = [];
    for (const sgn of [1, -1]) {
      const seat = takeSeat(
        used,
        pickSeat(w.up, w.x0 + 0.8, (w.y0 + w.y1) / 2 + sgn * (w.y1 - w.y0) * 0.3, null),
      );
      if (seat) struts.push(seat);
    }
    if (!struts.length) return;
    const h = 1.6 + 1.2 * d.size;
    // the LOWEST seat sets the wing altitude (so every strut visibly carries
    // it on a curved tail); higher seats get a short stub, floored at 0.4
    let topZ = 1e9,
      sx = 0,
      y0 = 1e9,
      y1 = -1e9;
    for (const s of struts) topZ = Math.min(topZ, s.c[2] + h);
    for (const s of struts) topZ = Math.max(topZ, s.c[2] + 0.4);
    for (const s of struts) {
      mkBox(
        faces,
        s.c[0] - 0.4,
        s.c[0] + 0.4,
        s.c[1] - 0.4,
        s.c[1] + 0.4,
        s.c[2],
        topZ,
        P.frame,
        P.frameD,
      );
      sx += s.c[0] / struts.length;
      y0 = Math.min(y0, s.c[1]);
      y1 = Math.max(y1, s.c[1]);
    }
    const wing = Math.min(3.4, Math.max((y1 - y0) / 2 + 1.2, 2.2) + 0.8 * d.size);
    const cy = (y0 + y1) / 2;
    mkBox(
      faces,
      sx - 0.9 - 0.4 * d.size,
      sx + 0.5,
      cy - wing,
      cy + wing,
      topZ,
      topZ + 0.4,
      P.hullB,
      P.hullD,
    );
  },
  bullBar(faces, d, a, P) {
    const w = a.front || a.nose;
    if (!w || !w.px.length) return;
    const seat = pickSeat(w.px, null, (w.y0 + w.y1) / 2, null);
    if (!seat) return;
    // tubes START on the bumper face (flush) and carry the frame forward
    const x0 = seat.c[0],
      x1 = seat.c[0] + 0.65;
    // The 1.2 floor is absolute, so on a narrow hull it made the bar WIDER than the
    // thing it bolts to and the frame floated clear. Clamped to the seat's own reach:
    // a bull bar can be modest, but it cannot be broader than its mounting face.
    const reach = (w.y1 - w.y0) / 2;
    const hw = Math.min(reach, Math.max(1.2, Math.min(reach - 0.4, seat.h[1] + 1.6)));
    const zb = Math.max(w.z0 + 0.4, seat.c[2] - seat.h[2]);
    const zt = Math.min(w.z1, seat.c[2] + seat.h[2] + 0.4);
    for (const fy of [-0.7, 0, 0.7])
      mkBox(faces, x0, x1, fy * hw - 0.22, fy * hw + 0.22, zb, zt, P.gun, P.gunD);
    mkBox(faces, x1 - 0.45, x1, -hw, hw, zb, zb + 0.5, P.gun, P.gunD);
    mkBox(faces, x1 - 0.45, x1, -hw, hw, zt - 0.5, zt, P.gun, P.gunD);
  },
  sideFins(faces, d, a, P) {
    const w = a.side || a.wingR || a.shoulder || a.all;
    if (!w) return;
    for (const sgn of [1, -1]) {
      if (d.asym && sgn !== d.asym) continue;
      const bucket = sideSeats(w, sgn);
      const used = new Set();
      for (let i = 0; i < d.count; i++) {
        const seat = takeSeat(
          used,
          pickSeat(bucket, w.x0 + (w.x1 - w.x0) * (0.25 + 0.3 * i), null, null),
        );
        if (!seat) continue;
        mkBlade(
          faces,
          seat.c[0],
          seat.c[1] + sgn * 0.1,
          seat.c[2] - Math.min(0.6, seat.h[2]),
          Math.min(1.6 * d.size, seat.h[0] * 2.2 + 0.6),
          1.4 + 0.9 * d.size,
          0.16,
          d.sweep,
          P.hullB,
          P.hullD,
        );
      }
    }
  },
  canards(faces, d, a, P) {
    const w = a.nose || a.front;
    if (!w) return;
    for (const sgn of [1, -1]) {
      if (d.asym && sgn !== d.asym) continue;
      const seat = pickSeat(sideSeats(w, sgn), w.x0 + (w.x1 - w.x0) * 0.35, null, null);
      if (!seat) continue;
      mkBox(
        faces,
        seat.c[0] - Math.min(0.8 * d.size, seat.h[0] + 0.3),
        seat.c[0] + Math.min(0.8 * d.size, seat.h[0] + 0.3),
        seat.c[1],
        seat.c[1] + sgn * (2.4 + 1.6 * d.size),
        seat.c[2] - 0.14,
        seat.c[2] + 0.14,
        P.hullB,
        P.hullD,
      );
    }
  },
  wingBlades(faces, d, a, P, fx) {
    for (const key of ['wingR', 'wingL']) {
      const w = a[key];
      if (!w || !w.up.length) continue;
      const sgn = key === 'wingR' ? 1 : -1;
      if (d.asym && sgn !== d.asym) continue;
      const seat = pickSeat(w.up, (w.x0 + w.x1) / 2, sgn > 0 ? w.y1 : w.y0, null);
      if (!seat) continue;
      mkBlade(
        faces,
        seat.c[0],
        seat.c[1],
        seat.c[2] - 0.05,
        Math.min((w.x1 - w.x0) * 0.55, seat.h[0] * 2 + 0.6),
        1.8 + 1.6 * d.size,
        Math.min(0.18, Math.max(0.12, seat.h[1])),
        d.sweep,
        d.glowy ? fx.glow : P.hullB,
        P.hullD,
      );
    }
  },
  dorsalFin(faces, d, a, P, fx) {
    const w = a.dorsal || a.roof || a.head;
    if (!w || !w.up.length) return;
    // a dorsal fin sits on the DORSAL RIDGE by definition. The window's
    // biggest up-faces are now often the tail-fin CAPS (the topology arc
    // outgrew the old spine), and an unconstrained seat migrated the blade
    // onto ONE fin -- fusing into a tall fin with no twin (Mac's missing
    // tall fin, the real one). Centerline candidates win whenever they
    // exist; windows with none keep the old behavior.
    const spine = w.up.filter((s) => Math.abs(s.c[1]) < 1.8);
    const seat = pickSeat(
      spine.length ? spine : w.up,
      (w.x0 + w.x1) / 2 - 1,
      (w.y0 + w.y1) / 2,
      null,
    );
    if (!seat) return;
    mkBlade(
      faces,
      seat.c[0],
      seat.c[1],
      seat.c[2] - 0.05,
      Math.min((w.x1 - w.x0) * 0.8 + 1, seat.h[0] * 2 + 0.6),
      2.4 + 2.2 * d.size,
      Math.min(0.26, Math.max(0.14, seat.h[1])),
      -0.4 - 0.4 * Math.max(0, d.sweep),
      d.glowy ? fx.glow : P.hullB,
      P.hullD,
    );
  },
  noseProbe(faces, d, a, P, fx) {
    const w = a.nose || a.front || a.head;
    if (!w || !w.px.length) return;
    const seat = pickSeat(w.px, null, (w.y0 + w.y1) / 2 + d.asym * 0.8, null);
    if (!seat) return;
    const L = 2.6 + 2.4 * d.size;
    mkSpike(
      faces,
      [seat.c[0], seat.c[1], seat.c[2]],
      [1, 0, 0.04],
      L,
      Math.max(0.16, Math.min(0.3, seat.h[1] * 0.8)),
      P.gun,
      P.gunD,
    );
    mkBox(
      faces,
      seat.c[0] + L - 0.2,
      seat.c[0] + L + 0.2,
      seat.c[1] - 0.2,
      seat.c[1] + 0.2,
      seat.c[2] + L * 0.04 - 0.2,
      seat.c[2] + L * 0.04 + 0.2,
      d.glowy ? fx.glow : P.light,
      P.frameD,
    );
  },
  hullBlisters(faces, d, a, P) {
    const w = a.all;
    if (!w) return;
    for (const sgn of [1, -1]) {
      if (d.asym && sgn !== d.asym) continue;
      const bucket = sideSeats(w, sgn);
      const used = new Set();
      for (let i = 0; i < 1 + d.count; i++) {
        const seat = takeSeat(
          used,
          pickSeat(
            bucket,
            w.x0 + (w.x1 - w.x0) * (0.3 + (0.4 * i) / (1 + d.count)),
            null,
            w.z1 * 0.45,
          ),
        );
        if (!seat) continue;
        const hx = clampHalf(0.7 * d.size, seat.h[0]);
        const hz = clampHalf(0.5, seat.h[2]);
        mkBox(
          faces,
          seat.c[0] - hx,
          seat.c[0] + hx,
          seat.c[1],
          seat.c[1] + sgn * 0.8 * d.size,
          seat.c[2] - hz,
          seat.c[2] + hz,
          P.hullT,
          P.hullD,
        );
      }
    }
  },
  bannerMast(faces, d, a, P, fx) {
    const w = a.back || a.rear || a.tail || a.all;
    if (!w || !w.up.length) return;
    const seat = pickSeat(solidSeats(w.up, P), w.x0 + 0.6, (w.y0 + w.y1) / 2 + d.asym * 1.2, null);
    if (!seat) return;
    const h = 4.5 + 3 * d.size;
    const r = clampHalf(0.14, Math.min(seat.h[0], seat.h[1]));
    mkBox(
      faces,
      seat.c[0] - r,
      seat.c[0] + r,
      seat.c[1] - r,
      seat.c[1] + r,
      seat.c[2],
      seat.c[2] + h,
      P.frame,
      P.frameD,
    );
    mkBox(
      faces,
      seat.c[0] - 0.06,
      seat.c[0] + 1.7 + d.size,
      seat.c[1] - 0.05,
      seat.c[1] + 0.05,
      seat.c[2] + h - 1.6,
      seat.c[2] + h - 0.1,
      d.glowy ? fx.glow : P.hullB,
      P.hullD,
    );
  },
};

// append the genome's detail loadout for a form onto a live face list
// ── LIVERY: a window repaint over the LIVE faces. The genome's paint layout
// names a zone; faces inside it whose base color reference-equals a hull
// channel swap to the accent. Geometry is never touched, mixc-shaded faces
// are never touched (they carry the form's own shading), and MONO / absent
// spec is a no-op -- the locked machines pass through verbatim. The buggy
// paints itself during the loft (richer: jitter, grime, trim) and skips
// this pass. Ship windows scale by the fold's end grow (K = 1.18).
export function emitLivery(faces, form, spec, C) {
  if (!spec || !spec.body) return;
  const cen = (f) => {
    let x = 0,
      y = 0,
      z = 0;
    for (const p of f.p) {
      x += p[0];
      y += p[1];
      z += p[2];
    }
    const n = f.p.length;
    return [x / n, y / n, z / n];
  };
  if (form === 'bot') {
    const b = spec.body.bot;
    if (!b || !b.paint || b.paint === 'MONO') return;
    const A = mkAnatomy(b.dims || {});
    const az = (z) => A.z(z);
    const sw = (b.dims && b.dims.shoW) || 1;
    const cw = (b.dims && b.dims.chestW) || 1;
    for (const f of faces) {
      const isHull = f.b === C.hullT;
      const isArmor = f.b === C.gun;
      if (!isHull && !isArmor) continue;
      const [x, y, z] = cen(f);
      if (b.paint === 'GUARD') {
        // pauldrons + greaves + boots carry the accent
        const sho = Math.abs(y) > 3.4 * sw && z > az(11.5) && z < az(15.2) && x > -3.5 && x < 4;
        if (sho || z < az(6.2)) f.b = isArmor ? mixc(C.hullB, C.gunD, 0.3) : C.hullB;
      } else if (b.paint === 'CORE') {
        if (isHull && Math.abs(y) < 3 * cw && z > az(9.6) && z < az(14.6)) f.b = C.hullB;
      } else if (b.paint === 'DUO') {
        if (isHull && z < az(9.6)) f.b = C.hullB;
      }
    }
  } else if (form === 'ship') {
    const sh = spec.body.ship;
    if (!sh || !sh.paint || sh.paint === 'MONO') return;
    const d = sh.dims || {};
    const KS = 1.18; // MIRROR buildShip's end K
    const fusW = d.fusW || 1,
      span = d.span || 1,
      noseL = d.noseL || 1;
    const seam = 3.4 * fusW * KS;
    for (const f of faces) {
      if (f.b !== C.hullT) continue;
      const [x, y, _z] = cen(f);
      if (sh.paint === 'NOSECONE') {
        if (x > (12.5 + 2.2 * noseL) * KS) f.b = C.hullB;
      } else if (sh.paint === 'TIPS') {
        if (Math.abs(y) > seam + 4.6 * span * KS) f.b = C.hullB;
      } else if (sh.paint === 'SPINE') {
        if (Math.abs(y) < 1.7 * fusW * KS && f.n[2] > 0.6 && x < 12.5 * KS) f.b = C.hullB;
      } else if (sh.paint === 'TAILBAND') {
        if (x < -9.5 * KS && Math.abs(y) < seam) f.b = C.hullB;
      }
    }
  }
}

export function emitDetails(faces, form, spec) {
  const list = spec && spec.details && spec.details[form];
  if (!list || !list.length) return faces;
  const a = anchorsFor(
    form,
    faces,
    form === 'bot' && spec.body && spec.body.bot ? spec.body.bot.dims : null,
  );
  if (!a) return faces;
  const P = spec.palette;
  for (const d of list) {
    const fn = EMIT[d.kind];
    if (fn) fn(faces, d, a, P, spec.fx);
  }
  return faces;
}

// ── silhouette: scale the FINISHED face set + the pose anchor exports so
// every effect (plumes, smears, lamps) stays welded to the scaled body.
// Heights scale about z=0 (the ground), so contact never sinks or floats. ──
export function applyShape(faces, spec, poseRefs) {
  if (!spec || !spec.shape) return;
  const { scale, height, width } = spec.shape;
  const sx = scale,
    sy = scale * width,
    sz = scale * height;
  if (Math.abs(sx - 1) < 1e-4 && Math.abs(sy - 1) < 1e-4 && Math.abs(sz - 1) < 1e-4) return;
  // the builders SHARE corner arrays between adjacent faces: scale each
  // unique point exactly once or shared corners compound (scale^refcount)
  // and the body warps non-uniformly
  const seen = new Set();
  for (const f of faces)
    for (const p of f.p) {
      if (seen.has(p)) continue;
      seen.add(p);
      p[0] *= sx;
      p[1] *= sy;
      p[2] *= sz;
    }
  if (poseRefs)
    for (const ref of poseRefs) {
      if (!ref) continue;
      const pts = typeof ref[0] === 'number' ? [ref] : ref;
      for (const p of pts) {
        if (!p || typeof p[0] !== 'number') continue;
        p[0] *= sx;
        p[1] *= sy;
        p[2] *= sz;
      }
    }
}

// ── COPY SPEC payload (house format: a paste-ready JS literal) ──────────────
export function specSummary(spec) {
  return (
    '// Morph genome capture\n' +
    'const morphSpec = ' +
    JSON.stringify(spec, (k, v) => (typeof v === 'number' ? +v.toFixed(4) : v), 2) +
    ';\n'
  );
}

export function randomSeed() {
  return (Math.random() * 0xffffffff) >>> 0;
}

// ── hydration: a saved spec from before the Grade System gains its grade ──
// Deterministic from the SAME salted stream generate() uses, so a legacy save
// hydrates to exactly what a fresh generateMorphSpec(seed) would carry.
export function hydrateSpecGrade(spec) {
  if (!spec || typeof spec !== 'object') return spec;
  if (isGrade(spec.grade)) return spec;
  const rg = mulberry(((spec.seed >>> 0) ^ 0x6ade9) >>> 0);
  spec.grade = wpick(rg, GRADE_ROLL);
  return spec;
}
