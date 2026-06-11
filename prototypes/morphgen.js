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
const TIER_ROLL = [
  ['NORMAL', 68],
  ['ALIEN', 26],
  ['EXOTIC', 6],
];

// ── flame ramps — 4 stops, core -> tail (MIRROR the editor plume layout).
// 'classic' stop 0 reproduces the locked warm-white core family. ────────────
function flameRamp(kind, r, hueSeed) {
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

// ── the GENOME ───────────────────────────────────────────────────────────────
export function generateMorphSpec(seed, opts = {}) {
  const s = seed >>> 0;
  const r = mulberry(s);
  const tier = opts.tier && TIERS[opts.tier] ? opts.tier : wpick(r, TIER_ROLL);
  const T = TIERS[tier];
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

  const sat = Math.min(1, rf(r, arch.sat[0], arch.sat[1]) * T.satX);
  const lum = rf(r, arch.lum[0], arch.lum[1]);
  const irid = chance(r, T.iridescent); // EXOTIC lean: hull splits into a two-tone sheen

  // ── theme (PRESET-shaped, 12 keys) ──
  const hullBase = hsl(hue, sat * 0.5, Math.min(0.86, lum + 0.34));
  const hull = irid ? mixc(hullBase, hsl(accentH, sat * 0.5, lum + 0.3), 0.35) : hullBase;
  const accent = hsl(accentH, sat, lum);
  const trim = hsl(trimH, sat * 0.9, Math.max(0.1, lum - 0.22));
  const metalWarm = rf(r, -1, 1); // cool steel <-> bronze-warm
  const metal = mixc(
    [100, 104, 112],
    hsl(metalWarm > 0 ? 36 : 215, 0.22, 0.42),
    Math.abs(metalWarm) * 0.45,
  );
  const metalD = scalec(metal, 0.52);
  const glass = hsl(harmony === 'mono' ? hue + 150 : accentH + rf(r, -20, 20), 0.42, 0.62);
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

  // ── callsign ──
  const name = pick(r, arch.prefixes) + '-' + ri(r, 1, 99) + ' ' + pick(r, arch.cores);

  return { seed: s, name, archetype: arch.id, tier, theme, palette: C, fx, shape, details };
}

// ── anchor scan: read landmark boxes off the LIVE face set so details ride
// whatever the locked builders produce, frame by frame ───────────────────────
function scanBox(faces, pred) {
  let n = 0;
  const b = { x0: 1e9, x1: -1e9, y0: 1e9, y1: -1e9, z0: 1e9, z1: -1e9 };
  for (const f of faces)
    for (const p of f.p)
      if (pred(p)) {
        n++;
        if (p[0] < b.x0) b.x0 = p[0];
        if (p[0] > b.x1) b.x1 = p[0];
        if (p[1] < b.y0) b.y0 = p[1];
        if (p[1] > b.y1) b.y1 = p[1];
        if (p[2] < b.z0) b.z0 = p[2];
        if (p[2] > b.z1) b.z1 = p[2];
      }
  return n ? b : null;
}
function anchorsFor(form, faces) {
  const all = scanBox(faces, () => true);
  if (!all) return null;
  const a = { all };
  if (form === 'bot') {
    a.head = scanBox(faces, (p) => Math.abs(p[1]) < 2.2 && p[2] > all.z1 - 4.5);
    a.back = scanBox(
      faces,
      (p) => p[0] < all.x0 + 2.2 && Math.abs(p[1]) < 4 && p[2] > 8 && p[2] < 16,
    );
    a.shoulder = scanBox(faces, (p) => Math.abs(p[1]) > 3.4 && p[2] > 11.5 && p[2] < 15);
    a.chest = scanBox(
      faces,
      (p) => p[0] > all.x1 - 2.5 && Math.abs(p[1]) < 3 && p[2] > 8.5 && p[2] < 13,
    );
  } else if (form === 'buggy') {
    a.roof = scanBox(
      faces,
      (p) => Math.abs(p[1]) < 4.5 && Math.abs(p[0]) < 7 && p[2] > all.z1 - 2.2,
    );
    a.rear = scanBox(faces, (p) => p[0] < all.x0 + 3 && p[2] > 2.5);
    a.front = scanBox(faces, (p) => p[0] > all.x1 - 3 && p[2] > 1.5 && p[2] < 5.5);
    a.side = scanBox(faces, (p) => Math.abs(p[1]) > all.y1 - 1.6 && p[2] > 1.5 && p[2] < 5);
  } else {
    a.nose = scanBox(faces, (p) => p[0] > all.x1 - 3.5 && Math.abs(p[1]) < 4);
    a.tail = scanBox(faces, (p) => p[0] < all.x0 + 4 && Math.abs(p[1]) < 6);
    a.dorsal = scanBox(faces, (p) => Math.abs(p[1]) < 3.5 && p[2] > all.z1 - 2);
    a.wingR = scanBox(faces, (p) => p[1] > all.y1 - 2.2);
    a.wingL = scanBox(faces, (p) => p[1] < all.y0 + 2.2);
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
// a swept blade: a thin box sheared along x as it rises (fins, crests, blades)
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
// a tapering spike along an axis-aligned-ish direction (horns, probes)
function mkSpike(faces, base, dir, len, w0, col, colD) {
  const tip = [base[0] + dir[0] * len, base[1] + dir[1] * len, base[2] + dir[2] * len];
  // perpendicular pair for the base quad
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

// ── the detail library — each entry places one genome'd attachment off the
// scanned anchors. All coordinates are MODEL space: they rotate, shade, and
// shadow for free through renderRoverSprite. ────────────────────────────────
const EMIT = {
  antennaMast(faces, d, a, P, fx) {
    const box = a.roof || a.head || a.dorsal || a.all;
    if (!box) return;
    const n = d.count;
    for (let i = 0; i < n; i++) {
      const fy = n === 1 ? 0 : (i / (n - 1) - 0.5) * 2;
      if (d.asym && Math.sign(fy || d.asym) !== d.asym) continue;
      const x = box.x0 + (box.x1 - box.x0) * (0.25 + 0.5 * d.v);
      const y = ((box.y0 + box.y1) / 2 + fy * (box.y1 - box.y0) * 0.32) | 0;
      const h = (3.2 + 2.6 * d.size) * (1 - 0.18 * i);
      mkBox(faces, x - 0.16, x + 0.16, y - 0.16, y + 0.16, box.z1, box.z1 + h, P.frame, P.frameD);
      mkBox(
        faces,
        x - 0.34,
        x + 0.34,
        y - 0.34,
        y + 0.34,
        box.z1 + h,
        box.z1 + h + 0.6,
        d.glowy ? fx.glow : P.light,
        P.frameD,
      );
    }
  },
  crestFin(faces, d, a, P, fx) {
    const box = a.head || a.dorsal || a.roof || a.all;
    if (!box) return;
    const cx = (box.x0 + box.x1) / 2 + (box.x1 - box.x0) * 0.1 * d.sweep;
    const h = (box.z1 - box.z0 + 2) * 0.5 * d.size + 1.6;
    mkBlade(
      faces,
      cx,
      (box.y0 + box.y1) / 2,
      box.z1 - 0.2,
      (box.x1 - box.x0) * 0.7,
      h,
      0.24,
      d.sweep,
      d.glowy ? fx.glow : P.hullB,
      P.hullD,
    );
  },
  hornPair(faces, d, a, P) {
    const box = a.head || a.front || a.nose || a.all;
    if (!box) return;
    const z = box.z1 - 0.4;
    const len = 2.2 + 2.2 * d.size;
    for (const s of [1, -1]) {
      if (d.asym && s !== d.asym) continue;
      const y = s * ((box.y1 - box.y0) / 2) * 0.7;
      mkSpike(
        faces,
        [(box.x0 + box.x1) / 2 + 0.4, (box.y0 + box.y1) / 2 + y, z],
        [0.55 + d.sweep * 0.4, s * 0.45, 0.65],
        len,
        0.4 * d.size,
        P.gun,
        P.gunD,
      );
    }
  },
  exhaustStack(faces, d, a, P, fx) {
    const box = a.rear || a.back || a.tail || a.all;
    if (!box) return;
    const n = 1 + d.count;
    for (let i = 0; i < n; i++) {
      const fy = (i / Math.max(1, n - 1) - 0.5) * 2;
      if (d.asym && Math.sign(fy || d.asym) !== d.asym) continue;
      const y = (box.y0 + box.y1) / 2 + fy * (box.y1 - box.y0) * 0.3;
      const h = (2.0 + 1.8 * d.size) * (1 - 0.14 * Math.abs(fy));
      const x = box.x0 + 0.2;
      mkBox(faces, x - 0.5, x + 0.5, y - 0.5, y + 0.5, box.z1 - 0.6, box.z1 + h, P.gunD, P.gun);
      mkBox(
        faces,
        x - 0.34,
        x + 0.34,
        y - 0.34,
        y + 0.34,
        box.z1 + h,
        box.z1 + h + 0.3,
        d.glowy ? fx.flame[1] : P.frameD,
        P.frameD,
      );
    }
  },
  shoulderSpikes(faces, d, a, P) {
    const box = a.shoulder || a.side || a.wingR || a.all;
    if (!box) return;
    for (const s of [1, -1]) {
      if (d.asym && s !== d.asym) continue;
      const y = s > 0 ? box.y1 : box.y0;
      for (let i = 0; i < d.count; i++)
        mkSpike(
          faces,
          [box.x0 + (box.x1 - box.x0) * (0.3 + 0.25 * i), y, box.z1 - 0.4 - 0.5 * i],
          [0.12, s * 0.85, 0.5 - 0.18 * i],
          1.5 + 1.4 * d.size - 0.3 * i,
          0.34 * d.size,
          P.gun,
          P.gunD,
        );
    }
  },
  padRidge(faces, d, a, P) {
    const box = a.shoulder || a.roof || a.dorsal || a.all;
    if (!box) return;
    for (const s of [1, -1]) {
      if (d.asym && s !== d.asym) continue;
      const y = (s > 0 ? box.y1 : box.y0) - s * 0.5;
      for (let i = 0; i < 2 + d.count; i++) {
        const x = box.x0 + ((box.x1 - box.x0) * (i + 0.5)) / (2 + d.count);
        mkBox(
          faces,
          x - 0.22,
          x + 0.22,
          y - 0.7,
          y + 0.7,
          box.z1 - 0.1,
          box.z1 + 0.5 + 0.35 * d.size,
          P.hullB,
          P.hullD,
        );
      }
    }
  },
  emblemGlow(faces, d, a, P, fx) {
    const box = a.chest || a.roof || a.dorsal || a.nose || a.all;
    if (!box) return;
    const x = box.x1 + 0.12;
    const cy = (box.y0 + box.y1) / 2 + d.asym * 0.8;
    const cz = (box.z0 + box.z1) / 2;
    const w = 0.8 * d.size;
    mkBox(faces, x, x + 0.18, cy - w, cy + w, cz - w, cz + w, fx.glow, scalec(fx.glow, 0.6));
  },
  lightBar(faces, d, a, P, fx) {
    const box = a.roof || a.dorsal;
    if (!box) return;
    const x = (box.x0 + box.x1) / 2 + (box.x1 - box.x0) * 0.22;
    const w = (box.y1 - box.y0) * 0.42;
    mkBox(faces, x - 0.35, x + 0.35, -w, w, box.z1, box.z1 + 0.5, P.frame, P.frameD);
    const n = 2 + d.count;
    for (let i = 0; i < n; i++) {
      const y = -w + ((2 * w) / (n - 1)) * i;
      mkBox(
        faces,
        x - 0.24,
        x + 0.24,
        y - 0.28,
        y + 0.28,
        box.z1 + 0.5,
        box.z1 + 0.95,
        d.glowy ? fx.glow : P.light,
        P.frameD,
      );
    }
  },
  spoiler(faces, d, a, P) {
    const box = a.rear || a.tail;
    if (!box) return;
    const x = box.x0 + 0.4;
    const w = (box.y1 - box.y0) / 2 + 1.2 * d.size;
    const h = 1.6 + 1.2 * d.size;
    for (const s of [1, -1])
      mkBox(
        faces,
        x - 0.25,
        x + 0.25,
        s * (w - 0.6) - 0.25,
        s * (w - 0.6) + 0.25,
        box.z1 - 0.2,
        box.z1 + h,
        P.frame,
        P.frameD,
      );
    mkBox(
      faces,
      x - 0.9 - 0.4 * d.size,
      x + 0.5,
      -w,
      w,
      box.z1 + h,
      box.z1 + h + 0.4,
      P.hullB,
      P.hullD,
    );
  },
  bullBar(faces, d, a, P) {
    const box = a.front || a.nose;
    if (!box) return;
    const x = box.x1 + 0.5;
    const w = (box.y1 - box.y0) / 2 - 0.4;
    mkBox(faces, x, x + 0.45, -w, w, box.z0 + 0.4, box.z0 + 0.9, P.gun, P.gunD);
    mkBox(faces, x, x + 0.45, -w, w, box.z1 - 0.5, box.z1, P.gun, P.gunD);
    for (const fy of [-0.55, 0, 0.55])
      mkBox(faces, x, x + 0.45, fy * w - 0.22, fy * w + 0.22, box.z0 + 0.4, box.z1, P.gun, P.gunD);
  },
  sideFins(faces, d, a, P) {
    const box = a.side || a.wingR || a.shoulder || a.all;
    if (!box) return;
    for (const s of [1, -1]) {
      if (d.asym && s !== d.asym) continue;
      const y = s > 0 ? (a.all ? a.all.y1 : box.y1) : a.all ? a.all.y0 : box.y0;
      for (let i = 0; i < d.count; i++) {
        const x = box.x0 + (box.x1 - box.x0) * (0.25 + 0.3 * i);
        mkBlade(
          faces,
          x,
          y + s * 0.2,
          box.z0 + 0.4,
          1.6 * d.size,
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
    const box = a.nose || a.front;
    if (!box) return;
    const x = box.x0 + (box.x1 - box.x0) * 0.35;
    for (const s of [1, -1]) {
      if (d.asym && s !== d.asym) continue;
      const y0 = s > 0 ? box.y1 - 0.3 : box.y0 + 0.3;
      mkBox(
        faces,
        x - 0.8 * d.size,
        x + 0.8 * d.size,
        y0,
        y0 + s * (2.4 + 1.6 * d.size),
        (box.z0 + box.z1) / 2,
        (box.z0 + box.z1) / 2 + 0.28,
        P.hullB,
        P.hullD,
      );
    }
  },
  wingBlades(faces, d, a, P, fx) {
    for (const key of ['wingR', 'wingL']) {
      const box = a[key];
      if (!box) continue;
      const s = key === 'wingR' ? 1 : -1;
      if (d.asym && s !== d.asym) continue;
      const cx = (box.x0 + box.x1) / 2;
      mkBlade(
        faces,
        cx,
        s > 0 ? box.y1 : box.y0,
        box.z1 - 0.1,
        (box.x1 - box.x0) * 0.55,
        1.8 + 1.6 * d.size,
        0.18,
        d.sweep,
        d.glowy ? fx.glow : P.hullB,
        P.hullD,
      );
    }
  },
  dorsalFin(faces, d, a, P, fx) {
    const box = a.dorsal || a.roof || a.head;
    if (!box) return;
    mkBlade(
      faces,
      (box.x0 + box.x1) / 2 - 1,
      (box.y0 + box.y1) / 2,
      box.z1 - 0.1,
      (box.x1 - box.x0) * 0.8 + 1,
      2.4 + 2.2 * d.size,
      0.26,
      -0.4 - 0.4 * Math.max(0, d.sweep),
      d.glowy ? fx.glow : P.hullB,
      P.hullD,
    );
  },
  noseProbe(faces, d, a, P, fx) {
    const box = a.nose || a.front || a.head;
    if (!box) return;
    const cz = (box.z0 + box.z1) / 2 + 0.4;
    mkSpike(
      faces,
      [box.x1, (box.y0 + box.y1) / 2 + d.asym * 0.8, cz],
      [1, 0, 0.04],
      2.6 + 2.4 * d.size,
      0.3,
      P.gun,
      P.gunD,
    );
    mkBox(
      faces,
      box.x1 + 2.6 + 2.4 * d.size - 0.2,
      box.x1 + 2.6 + 2.4 * d.size + 0.2,
      (box.y0 + box.y1) / 2 - 0.2 + d.asym * 0.8,
      (box.y0 + box.y1) / 2 + 0.2 + d.asym * 0.8,
      cz - 0.2,
      cz + 0.2,
      d.glowy ? fx.glow : P.light,
      P.frameD,
    );
  },
  hullBlisters(faces, d, a, P) {
    const box = a.all;
    if (!box) return;
    for (const s of [1, -1]) {
      if (d.asym && s !== d.asym) continue;
      for (let i = 0; i < 1 + d.count; i++) {
        const x = box.x0 + (box.x1 - box.x0) * (0.3 + (0.4 * i) / (1 + d.count));
        const y = s * (box.y1 - 1.5);
        mkBox(
          faces,
          x - 0.7 * d.size,
          x + 0.7 * d.size,
          y - 0.5,
          y + 0.5,
          box.z1 * 0.45,
          box.z1 * 0.45 + 0.8 * d.size,
          P.hullT,
          P.hullD,
        );
      }
    }
  },
  bannerMast(faces, d, a, P, fx) {
    const box = a.back || a.rear || a.tail || a.all;
    if (!box) return;
    const x = box.x0 + 0.4,
      y = (box.y0 + box.y1) / 2 + d.asym * 1.2;
    const h = 4.5 + 3 * d.size;
    mkBox(faces, x - 0.14, x + 0.14, y - 0.14, y + 0.14, box.z1, box.z1 + h, P.frame, P.frameD);
    mkBox(
      faces,
      x - 0.06,
      x + 1.7 + d.size,
      y - 0.05,
      y + 0.05,
      box.z1 + h - 1.6,
      box.z1 + h - 0.1,
      d.glowy ? fx.glow : P.hullB,
      P.hullD,
    );
  },
};

// append the genome's detail loadout for a form onto a live face list
export function emitDetails(faces, form, spec) {
  const list = spec && spec.details && spec.details[form];
  if (!list || !list.length) return faces;
  const a = anchorsFor(form, faces);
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
  for (const f of faces)
    for (const p of f.p) {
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
