// ─────────────────────────────────────────────────────────────────────────────
// MORPHBODY — procedural BODIES for the Morpher genome. Where morphgen.js
// dresses and paints, this module builds the machine itself: hull profile
// families lofted from genome-driven stations, parametric cross-sections,
// wheel layouts (count / radius / track / stance), canopy styles, equipment
// kits, and paint ZONES (stripes / two-tone / panel schemes) chosen per face
// while the hull is built.
//
// Contract (MIRROR morphgen): purely additive to the locked Morpher. BASE
// never routes through this module -- the locked buildRover stays the
// baseline. Geometry primitives are MIRRORS of rover.js's buildRover closure
// helpers (face format { p, b, n, w }), kept faithful so proc bodies shade,
// shadow, and suspend exactly like the locked one.
// ─────────────────────────────────────────────────────────────────────────────

function _mulberry(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rf = (r, a, b) => a + r() * (b - a);
const ri = (r, a, b) => (a + r() * (b - a + 1)) | 0;
const pick = (r, arr) => arr[(r() * arr.length) | 0];
const _chance = (r, p) => r() < p;
const mixc = (a, b, t) => [
  (a[0] + (b[0] - a[0]) * t + 0.5) | 0,
  (a[1] + (b[1] - a[1]) * t + 0.5) | 0,
  (a[2] + (b[2] - a[2]) * t + 0.5) | 0,
];

// ── BUGGY BODY GENOME ────────────────────────────────────────────────────────
// Profile families: each authors the hull's SILHOUETTE as parametric loft
// stations [x, halfWidth, zBottom, zTop] plus a cross-section character.
// ── BUGGY BODY GENOME ────────────────────────────────────────────────────────
// Profile families: each authors the hull's SILHOUETTE as parametric loft
// stations [x, halfWidth, zBottom, zTop] plus a cross-section character.
export const BUGGY_FAMILIES = [
  'SCARAB', // rounded survey hull
  'WEDGE', // sharp racer glacis
  'BRICK', // slab-sided hauler
  'SKIFF', // low open runner
  'CRAWLER', // short tall rock-crawler, big rubber, max lift
  'LONGHAUL', // stretched land-train: cab hump + long cargo spine
  'BULLNOSE', // blunt heavy bow, tapered tail
  'MANTIS', // pinched waist, flared nose + tail
  'MULE', // military truck: cab-over volume, hard step, long flat load bed, 6x6
];

// ── CLASS ENVELOPES ─────────────────────────────────────────────────────────
//
// [[Morph Design]] Q2: "the look telegraphs the class -- no dainty Magnum, no tank-like
// Bantam", and the generation order is class -> visual weight -> archetype + seed vary
// details INSIDE that envelope. So class narrows the family pool first and archetype
// picks within it.
//
// Class wins when the two disagree. An IRONCLAD Bantam still has to read as light, or
// the envelope means nothing -- which is why the intersection falls back to the CLASS
// list, not the archetype one.
//
// Measured before writing this (4,000 seeds): the body rolls already span 1.73x in
// length and 2.04x in height, but class had zero influence -- mean length by class was
// 13.2 / 13.3 / 13.1, flat. The range was there and unused, so this biases existing
// rolls rather than reshaping how bodies roll.
const CLASS_BUGGY_FAMILIES = {
  BANTAM: ['WEDGE', 'MANTIS', 'SKIFF', 'SCARAB'], // lean, low, quick-reading
  MAGNUM: ['BRICK', 'MULE', 'LONGHAUL', 'CRAWLER', 'BULLNOSE'], // slab-sided, tall, heavy
  AMALGAM: BUGGY_FAMILIES, // the rare middle is not visually restricted
};
// Height nudge on top of the family choice. Small on purpose: the family does most of
// the telegraphing (1.38x mean height between the poles on families alone), and a large
// multiplier here would fight the family's own stance table rather than reinforce it.
//
// WIDTH IS DELIBERATELY LEFT AT 1.0, and that is a finding rather than a preference.
// Scaling the width band floats details that were placed against the hull -- the genome
// gate caught a VANGUARD bullBar sitting 0.68 off the body. Height scales fine, so this
// is not a general fragility, but detail attachment clearly does not survive a change in
// body WIDTH, and fixing bullBar alone would likely move the problem to the next detail
// rather than solve it. Nominal width is also the least of what carries the silhouette:
// the per-family `sect` ratios already separate a near-vertical MULE (Wb 0.86-0.94) from
// a tapered WEDGE (Wb 0.5-0.62) at identical nominal width.
const CLASS_PROPORTION = {
  BANTAM: { w: 1.0, h: 0.92 },
  MAGNUM: { w: 1.0, h: 1.08 },
  AMALGAM: { w: 1.0, h: 1.0 },
};
// The same envelope for the other two forms. The family names carry their own weight
// already -- JUGGERNAUT and BULWARK are heavy words, SCOUT and STALKER are light ones,
// and a BARGE is not a DART -- so the pools mostly write themselves.
// Spelled out rather than referencing BOT_FAMILIES / SHIP_FAMILIES, which are declared
// several hundred lines below this: a module-level const cannot read them yet.
const CLASS_BOT_FAMILIES = {
  BANTAM: ['SCOUT', 'STALKER'],
  MAGNUM: ['JUGGERNAUT', 'BULWARK', 'WARDEN'],
  AMALGAM: ['WARDEN', 'JUGGERNAUT', 'STALKER', 'SCOUT', 'BULWARK'],
};
const CLASS_SHIP_FAMILIES = {
  BANTAM: ['DART', 'KESTREL'],
  MAGNUM: ['BARGE', 'LANCE', 'MANTA'],
  AMALGAM: ['KESTREL', 'DART', 'MANTA', 'BARGE', 'LANCE'],
};
// Narrow an archetype's pool to a class envelope. Class wins on a disagreement -- an
// IRONCLAD Bantam still has to read as light, or the envelope means nothing.
function narrowToClass(fam0, envelope) {
  if (!envelope) return fam0;
  const hit = fam0.filter((f) => envelope.includes(f));
  return hit.length ? hit : envelope;
}

export function rollBuggyBody(r, archetypeId, _tier, cls) {
  // family bias by archetype voice (every family reachable somewhere)
  const fam0 =
    {
      VANGUARD: ['SCARAB', 'BRICK', 'BULLNOSE', 'MULE'],
      DUNERUNNER: ['SKIFF', 'CRAWLER', 'SCARAB'],
      RAZORWING: ['WEDGE', 'SKIFF', 'MANTIS'],
      IRONCLAD: ['BRICK', 'BULLNOSE', 'LONGHAUL', 'MULE'],
      SPECTRE: ['WEDGE', 'MANTIS', 'SKIFF'],
      CORSAIR: ['SKIFF', 'LONGHAUL', 'CRAWLER'],
      AURELIAN: ['SCARAB', 'WEDGE', 'BULLNOSE'],
      TIDEBREAKER: ['SCARAB', 'LONGHAUL', 'BRICK', 'MULE'],
      EMBERWORN: ['BRICK', 'CRAWLER', 'BULLNOSE', 'MULE'],
      NULLDRIFT: ['WEDGE', 'MANTIS', 'SCARAB'],
    }[archetypeId] || BUGGY_FAMILIES;
  // narrow to the class envelope, then let archetype vary inside it. `pick` draws once
  // whatever the list length, so changing WHAT is picked does not shift the stream and
  // every roll after this stays where it was.
  const fam = narrowToClass(fam0, CLASS_BUGGY_FAMILIES[cls]);
  const family = pick(r, fam);

  // per-family stance tables: length / width / height / wheels / lift band
  const T = {
    SCARAB: {
      L: [11, 14],
      W: [5.0, 6.4],
      H: [5.2, 6.8],
      n: [4, 6, 6],
      R: [2.2, 2.9],
      lift: [0.1, 0.8],
    },
    WEDGE: {
      L: [11.5, 14.5],
      W: [5.0, 6.6],
      H: [4.8, 6.2],
      n: [4, 4, 6],
      R: [2.1, 2.7],
      lift: [0, 0.25],
    },
    BRICK: {
      L: [11, 14],
      W: [5.4, 6.6],
      H: [6.0, 7.4],
      n: [6, 6, 8],
      R: [2.4, 3.2],
      lift: [0.3, 1.0],
    },
    SKIFF: {
      L: [11, 14.5],
      W: [5.0, 6.4],
      H: [4.6, 5.6],
      n: [4, 4, 6],
      R: [2.1, 2.7],
      lift: [0, 0.25],
    },
    CRAWLER: {
      L: [8.5, 11],
      W: [4.6, 5.6],
      H: [6.2, 7.6],
      n: [4, 4, 4],
      R: [3.0, 3.8],
      lift: [0.7, 1.0],
    },
    LONGHAUL: {
      L: [15, 17.5],
      W: [4.8, 6.0],
      H: [5.6, 7.0],
      n: [8, 8, 10],
      R: [2.2, 2.8],
      lift: [0.2, 0.7],
    },
    BULLNOSE: {
      L: [11, 13.5],
      W: [5.4, 6.6],
      H: [5.8, 7.2],
      n: [6, 6, 8],
      R: [2.4, 3.1],
      lift: [0.2, 0.8],
    },
    MANTIS: {
      L: [12, 15],
      W: [5.2, 6.6],
      H: [5.0, 6.4],
      n: [4, 6, 6],
      R: [2.2, 2.9],
      lift: [0.1, 0.5],
    },
    // MULE -- the military truck. 6x6 with no other option: the three-axle
    // stance IS the read, and a 4-wheel version reads as a pickup. Long
    // enough to carry a real bed behind the cab, wide and tall, riding high
    // on big rubber. Lift never drops below 0.55 -- a truck that sits low
    // reads civilian.
    MULE: {
      L: [13.5, 16.5],
      W: [5.8, 6.9],
      H: [6.4, 7.8],
      n: [6, 6, 6],
      R: [2.7, 3.4],
      lift: [0.55, 1.0],
    },
  }[family];
  // Scale the BAND, not the result. Multiplying the rolled width/height afterwards moved
  // the hull out from under the details that had already been placed against it -- the
  // genome gate caught it as a floating bullBar with a 0.68 root gap. Scaling the band
  // keeps every downstream measurement consistent, and rf() draws once whatever the
  // band, so the stream stays aligned.
  const CP = CLASS_PROPORTION[cls] || CLASS_PROPORTION.AMALGAM;
  const len = rf(r, T.L[0], T.L[1]);
  const wid = rf(r, T.W[0] * CP.w, T.W[1] * CP.w);
  const baseH = rf(r, T.H[0] * CP.h, T.H[1] * CP.h);
  const baseBelly = rf(r, 0.7, 1.3);

  // ── LIFT: the suspension stance. liftZ raises the whole hull off the
  // axle line; the gap gets real running gear (axles + struts) and the
  // fender treatment switches from a hugging arch to a body lip when the
  // wheel drops away. DUNERUNNER machines ride taller across the board. ──
  const lift = Math.min(1, rf(r, T.lift[0], T.lift[1]) + (archetypeId === 'DUNERUNNER' ? 0.25 : 0));
  // lift rides the rubber: a crawler on 3.8 tires lifts further than a
  // skiff on 2.2s, so the gap stays readable at every wheel size
  const Rpre = rf(r, T.R[0], T.R[1]);
  const liftZ = +(lift * (1.0 + Rpre * 0.8)).toFixed(2);
  const belly = +(baseBelly + liftZ).toFixed(2);
  const hgt = +(baseH + liftZ).toFixed(2);

  const heavySet =
    archetypeId === 'IRONCLAD' || family === 'BRICK' || family === 'LONGHAUL' || family === 'MULE';
  const count = pick(r, T.n);
  const R = Rpre * (heavySet ? rf(r, 1.0, 1.1) : 1);
  const TY = wid + rf(r, -0.4, 0.6);
  const HW = family === 'CRAWLER' ? rf(r, 1.4, 1.9) : rf(r, 1.0, 1.6);

  // cross-section character: belly / shoulder / top width ratios
  const sect =
    family === 'MULE'
      ? // near-vertical sides: the slab is the point. Wider at the top than any
        // other family, so the body reads as a box on wheels rather than a hull.
        { Wb: rf(r, 0.86, 0.94), Ws: rf(r, 0.97, 1.0), Wt: rf(r, 0.84, 0.93) }
      : family === 'BRICK' || family === 'LONGHAUL' || family === 'BULLNOSE'
        ? { Wb: rf(r, 0.78, 0.9), Ws: rf(r, 0.95, 1.0), Wt: rf(r, 0.72, 0.86) }
        : family === 'WEDGE' || family === 'MANTIS'
          ? { Wb: rf(r, 0.5, 0.62), Ws: rf(r, 0.8, 0.9), Wt: rf(r, 0.3, 0.46) }
          : family === 'SKIFF'
            ? { Wb: rf(r, 0.66, 0.78), Ws: rf(r, 0.86, 0.94), Wt: rf(r, 0.5, 0.66) }
            : { Wb: rf(r, 0.56, 0.66), Ws: rf(r, 0.82, 0.9), Wt: rf(r, 0.46, 0.56) }; // SCARAB / CRAWLER
  const canopy = pick(
    r,
    family === 'SKIFF'
      ? ['NONE', 'VISOR']
      : family === 'WEDGE' || family === 'MANTIS'
        ? ['VISOR', 'BUBBLE']
        : family === 'CRAWLER'
          ? ['NONE', 'BUBBLE', 'VISOR']
          : family === 'MULE'
            ? ['VISOR', 'TANDEM'] // flat glass on a flat cab; a bubble would round it off
            : ['BUBBLE', 'VISOR', 'TANDEM'],
  );
  const kit =
    {
      VANGUARD: 'SENSOR',
      DUNERUNNER: 'CARGO',
      RAZORWING: 'RACER',
      IRONCLAD: 'MIL',
      SPECTRE: 'SENSOR',
      CORSAIR: 'SALVAGE',
      AURELIAN: 'SENSOR',
      TIDEBREAKER: 'CARGO',
      EMBERWORN: 'MIL',
      NULLDRIFT: 'RACER',
    }[archetypeId] || 'SENSOR';

  // ── BUMPER style: the front end is part of the body's voice ──
  const bumper = pick(
    r,
    family === 'BULLNOSE' || family === 'BRICK'
      ? ['PLATE', 'TUBE', 'BLADE']
      : family === 'WEDGE' || family === 'SKIFF' || family === 'MANTIS'
        ? ['NONE', 'BLADE', 'PLATE']
        : ['TUBE', 'PLATE', 'NONE'],
  );

  // ── EXTRAS: a second accessory roll on every body. Affinity-weighted by
  // archetype + lift so the loadout tells the machine's story. ──
  /** @type {[string, number][]} */
  const EXTRA_POOL = [
    ['mudflaps', 1 + lift],
    ['rockSliders', 0.6 + lift * 2],
    ['roofBasket', kit === 'CARGO' ? 2.2 : 0.9],
    ['snorkel', family === 'CRAWLER' ? 2.4 : 0.5 + lift],
    ['winch', bumper === 'NONE' ? 0.3 : 1.4],
    ['fuelCans', kit === 'SALVAGE' || kit === 'CARGO' ? 2 : 0.8],
    ['sidePipes', kit === 'MIL' || kit === 'RACER' ? 1.8 : 0.7],
    ['ladder', hgt > 7 ? 1.8 : 0.5],
    ['beacon', kit === 'SENSOR' ? 2 : 0.8],
  ];
  const nx = ri(r, 1, 3);
  const extras = [];
  const bag = EXTRA_POOL.slice();
  for (let i = 0; i < nx && bag.length; i++) {
    let tot = 0;
    for (const e of bag) tot += e[1];
    let v = r() * tot,
      idx = bag.length - 1;
    for (let k = 0; k < bag.length; k++) {
      v -= bag[k][1];
      if (v <= 0) {
        idx = k;
        break;
      }
    }
    extras.push(bag.splice(idx, 1)[0][0]);
  }

  // paint LAYOUT (not hue -- the scheme): how accent/trim land on the hull
  const paint = pick(r, ['SOLID', 'STRIPE', 'TWOTONE', 'PANELS', 'NOSE']);
  return {
    family,
    len: +len.toFixed(2),
    wid: +wid.toFixed(2),
    hgt,
    belly,
    lift: +lift.toFixed(2),
    liftZ,
    wheels: { count, r: +R.toFixed(2), ty: +TY.toFixed(2), hw: +HW.toFixed(2) },
    sect: { Wb: +sect.Wb.toFixed(2), Ws: +sect.Ws.toFixed(2), Wt: +sect.Wt.toFixed(2) },
    canopy,
    kit,
    bumper,
    extras,
    paint,
    v: r(),
  };
}

// ── BOT BODY GENOME ──────────────────────────────────────────────────────────
// Anatomy families: each authors a SILHOUETTE VOICE as dim centers the seed
// jitters around. The dims feed buildWalker's anatomy mapper (rover.js):
// spine zones stretch, widths scale per band, the IK absorbs the rest. The
// locked choreography contracts (gait cadence, weapon keys, the weld) are
// untouched by construction -- WARDEN at zero jitter IS the locked bot.
export const BOT_FAMILIES = ['WARDEN', 'JUGGERNAUT', 'STALKER', 'SCOUT', 'BULWARK'];

export function rollBotBody(r, archetypeId, tier, cls) {
  const fam =
    {
      VANGUARD: ['WARDEN', 'BULWARK'],
      DUNERUNNER: ['SCOUT', 'STALKER'],
      RAZORWING: ['STALKER', 'SCOUT'],
      IRONCLAD: ['JUGGERNAUT', 'BULWARK'],
      SPECTRE: ['STALKER', 'WARDEN'],
      CORSAIR: ['BULWARK', 'JUGGERNAUT'],
      AURELIAN: ['WARDEN', 'STALKER'],
      TIDEBREAKER: ['BULWARK', 'WARDEN'],
      EMBERWORN: ['JUGGERNAUT', 'BULWARK'],
      NULLDRIFT: ['STALKER', 'SCOUT'],
    }[archetypeId] || BOT_FAMILIES;
  const family = pick(r, narrowToClass(fam, CLASS_BOT_FAMILIES[cls]));
  // dim centers per family voice; jitter widens with tier
  const CTR = {
    WARDEN: {
      legL: 1,
      legT: 1,
      hipW: 1,
      torsoH: 1,
      chestW: 1,
      shoW: 1,
      armL: 1,
      armT: 1,
      headS: 1,
    },
    JUGGERNAUT: {
      legL: 0.9,
      legT: 1.28,
      hipW: 1.12,
      torsoH: 1.04,
      chestW: 1.22,
      shoW: 1.25,
      armL: 0.95,
      armT: 1.3,
      headS: 0.85,
    },
    STALKER: {
      legL: 1.22,
      legT: 0.85,
      hipW: 0.9,
      torsoH: 1.1,
      chestW: 0.88,
      shoW: 0.95,
      armL: 1.18,
      armT: 0.85,
      headS: 0.9,
    },
    SCOUT: {
      legL: 1.14,
      legT: 0.9,
      hipW: 0.92,
      torsoH: 0.94,
      chestW: 0.92,
      shoW: 0.9,
      armL: 1.05,
      armT: 0.9,
      headS: 1.15,
    },
    BULWARK: {
      legL: 0.9,
      legT: 1.15,
      hipW: 1.18,
      torsoH: 1.1,
      chestW: 1.16,
      shoW: 1.12,
      armL: 0.92,
      armT: 1.12,
      headS: 0.95,
    },
  }[family];
  const J = tier === 'EXOTIC' ? 0.1 : tier === 'ALIEN' ? 0.07 : 0.05;
  const dims = {};
  for (const k of Object.keys(CTR)) dims[k] = +(CTR[k] * rf(r, 1 - J, 1 + J)).toFixed(3);
  return { family, dims };
}

// ── SHIP BODY GENOME ─────────────────────────────────────────────────────────
// Frame families: each authors a FLIGHT SILHOUETTE as dim centers for the
// ship frame mapper in rover.js (nose / tail zone stretches, fuselage
// width/height, wing span, fold-weighted sweep). KESTREL at zero jitter IS
// the locked ship; the fold choreography is untouched by construction.
export const SHIP_FAMILIES = ['KESTREL', 'DART', 'MANTA', 'BARGE', 'LANCE'];

export function rollShipBody(r, archetypeId, tier, cls) {
  const fam =
    {
      VANGUARD: ['KESTREL', 'DART'],
      DUNERUNNER: ['KESTREL', 'MANTA'],
      RAZORWING: ['DART', 'LANCE'],
      IRONCLAD: ['BARGE', 'KESTREL'],
      SPECTRE: ['LANCE', 'DART'],
      CORSAIR: ['BARGE', 'MANTA'],
      AURELIAN: ['DART', 'KESTREL'],
      TIDEBREAKER: ['MANTA', 'BARGE'],
      EMBERWORN: ['BARGE', 'LANCE'],
      NULLDRIFT: ['LANCE', 'MANTA'],
    }[archetypeId] || SHIP_FAMILIES;
  const family = pick(r, narrowToClass(fam, CLASS_SHIP_FAMILIES[cls]));
  const CTR = {
    KESTREL: { noseL: 1, tailL: 1, fusW: 1, fusH: 1, span: 1, sweep: 0 },
    DART: { noseL: 1.4, tailL: 1.05, fusW: 0.88, fusH: 0.9, span: 0.82, sweep: 0.45 },
    MANTA: { noseL: 0.78, tailL: 0.95, fusW: 1.08, fusH: 0.92, span: 1.32, sweep: 0.12 },
    BARGE: { noseL: 0.85, tailL: 1.28, fusW: 1.18, fusH: 1.22, span: 0.86, sweep: -0.04 },
    LANCE: { noseL: 1.45, tailL: 1.22, fusW: 0.85, fusH: 0.95, span: 0.95, sweep: 0.28 },
  }[family];
  const J = tier === 'EXOTIC' ? 0.1 : tier === 'ALIEN' ? 0.07 : 0.05;
  const dims = {};
  for (const k of Object.keys(CTR))
    dims[k] =
      k === 'sweep'
        ? +(CTR[k] + rf(r, -J, J) * 0.6).toFixed(3)
        : +(CTR[k] * rf(r, 1 - J, 1 + J)).toFixed(3);
  return { family, dims };
}

// ── geometry primitives (MIRROR rover.js buildRover closure helpers) ────────
function mkEmitter(faces) {
  let _wheelTag = null;
  const face = (pts, base, n) => faces.push({ p: pts, b: base, n, w: _wheelTag });
  function quadN(p0, p1, p2, p3, base, ref) {
    const ux = p1[0] - p0[0],
      uy = p1[1] - p0[1],
      uz = p1[2] - p0[2];
    const vx = p2[0] - p0[0],
      vy = p2[1] - p0[1],
      vz = p2[2] - p0[2];
    let nx = uy * vz - uz * vy,
      ny = uz * vx - ux * vz,
      nz = ux * vy - uy * vx;
    const L = Math.hypot(nx, ny, nz) || 1;
    nx /= L;
    ny /= L;
    nz /= L;
    if (ref) {
      const cx = (p0[0] + p1[0] + p2[0] + p3[0]) / 4;
      const cy = (p0[1] + p1[1] + p2[1] + p3[1]) / 4;
      const cz = (p0[2] + p1[2] + p2[2] + p3[2]) / 4;
      if (nx * (cx - ref[0]) + ny * (cy - ref[1]) + nz * (cz - ref[2]) < 0) {
        nx = -nx;
        ny = -ny;
        nz = -nz;
      }
    }
    face([p0, p1, p2, p3], base, [nx, ny, nz]);
  }
  function box(x0, x1, y0, y1, z0, z1, top, side, bot) {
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
    face([c[4], c[5], c[6], c[7]], top, [0, 0, 1]);
    face([c[3], c[2], c[1], c[0]], bot, [0, 0, -1]);
    face([c[1], c[2], c[6], c[5]], side, [1, 0, 0]);
    face([c[0], c[4], c[7], c[3]], side, [-1, 0, 0]);
    face([c[0], c[1], c[5], c[4]], side, [0, -1, 0]);
    face([c[2], c[3], c[7], c[6]], side, [0, 1, 0]);
  }
  function diskY(cx, cy, cz, r, col, ny, N) {
    const ring = [];
    for (let i = 0; i < N; i++) {
      const a = (i / N) * Math.PI * 2;
      ring.push([cx + Math.cos(a) * r, cy, cz + Math.sin(a) * r]);
    }
    face(ring, col, [0, ny, 0]);
  }
  function wheel(C, cx, cyc, cz, r, halfW) {
    const y0 = cyc - halfW,
      y1 = cyc + halfW,
      N = 16,
      TAU = Math.PI * 2;
    for (let i = 0; i < N; i++) {
      const a0 = (i / N) * TAU,
        a1 = ((i + 1) / N) * TAU,
        am = (a0 + a1) / 2;
      const x0 = cx + Math.cos(a0) * r,
        z0 = cz + Math.sin(a0) * r,
        x1 = cx + Math.cos(a1) * r,
        z1 = cz + Math.sin(a1) * r;
      face(
        [
          [x0, y0, z0],
          [x1, y0, z1],
          [x1, y1, z1],
          [x0, y1, z0],
        ],
        i % 2 ? C.tire : C.tireD,
        [Math.cos(am), 0, Math.sin(am)],
      );
    }
    diskY(cx, y0, cz, r, C.tire, -1, N);
    diskY(cx, y1, cz, r, C.tire, 1, N);
    diskY(cx, y0 - 0.05, cz, r * 0.62, C.rim, -1, N);
    diskY(cx, y1 + 0.05, cz, r * 0.62, C.rim, 1, N);
    diskY(cx, y0 - 0.1, cz, r * 0.26, C.hub, -1, N);
    diskY(cx, y1 + 0.1, cz, r * 0.26, C.hub, 1, N);
  }
  function wheelWell(C, cx, cyc, cz, r, halfW) {
    const N = 9,
      a0 = 0.12,
      a1 = Math.PI - 0.12,
      Ra = r + 0.3,
      y0 = cyc - halfW - 0.12,
      y1 = cyc + halfW + 0.12,
      REF = [cx, cyc, cz];
    for (let k = 0; k < N; k++) {
      const aA = a0 + ((a1 - a0) * k) / N,
        aB = a0 + ((a1 - a0) * (k + 1)) / N;
      const xA = cx + Math.cos(aA) * Ra,
        zA = cz + Math.sin(aA) * Ra,
        xB = cx + Math.cos(aB) * Ra,
        zB = cz + Math.sin(aB) * Ra;
      quadN([xA, y0, zA], [xA, y1, zA], [xB, y1, zB], [xB, y0, zB], C.frameD, REF);
    }
  }
  return {
    face,
    quadN,
    box,
    diskY,
    wheel,
    wheelWell,
    setWheelTag: (t) => (_wheelTag = t),
  };
}

// 8-gon cross-section with genome character (MIRROR hullProfile, ratios free)
function sectionRing(x, hw, z0, z1, S) {
  const zm = z0 + (z1 - z0) * 0.42,
    zt = z0 + (z1 - z0) * 0.78;
  const Wb = hw * S.Wb,
    Wt = hw * S.Wt,
    Ws = hw * S.Ws;
  return [
    [x, -Wb, z0],
    [x, Wb, z0],
    [x, hw, zm],
    [x, Ws, zt],
    [x, Wt, z1],
    [x, -Wt, z1],
    [x, -Ws, zt],
    [x, -hw, zm],
  ];
}

// hull loft with PAINT ZONES: the painter decides each quad's color from its
// station index + height band, so stripes / two-tone / panels are geometry-
// true (they follow the hull, never decals floating over it)
function hullLoft(E, stations, S, painter, capCol) {
  const M = 8;
  const rings = stations.map((st) => sectionRing(st[0], st[1], st[2], st[3], S));
  for (let s = 0; s < rings.length - 1; s++) {
    const A = rings[s],
      B = rings[s + 1],
      za = stations[s],
      zb = stations[s + 1];
    const ref = [(za[0] + zb[0]) / 2, 0, (za[2] + za[3] + zb[2] + zb[3]) / 4];
    const lo = Math.min(za[2], zb[2]),
      hi = Math.max(za[3], zb[3]);
    for (let i = 0; i < M; i++) {
      const j = (i + 1) % M;
      const fz = (A[i][2] + A[j][2] + B[i][2] + B[j][2]) / 4;
      const tn = (fz - lo) / (hi - lo);
      E.quadN(A[i], A[j], B[j], B[i], painter(s, tn, (za[0] + zb[0]) / 2, i), ref);
    }
  }
  E.face(rings[0], capCol, [1, 0, 0]);
  E.face(rings[rings.length - 1].slice().reverse(), capCol, [-1, 0, 0]);
}

// paint zone chooser: SOLID / STRIPE (accent band mid-hull) / TWOTONE (dark
// below the beltline) / PANELS (alternating stations) / NOSE (accent bow)
function makePainter(C, body, len) {
  const top = C.hullT,
    belt = C.hullB,
    dark = C.hullD;
  // ── the TEXTURE layer (every layout wears it) ──
  // rocker grime: the lowest hull band runs dark -- the machine sits IN the
  // world, not on it. Palette-independent darkening so it reads on any hue.
  const grime = mixc(dark, [14, 14, 17], 0.4);
  // panel jitter: a deterministic per-station value step on the hull tones.
  // At sprite scale this IS the texture: adjacent panels never render as one
  // unbroken sheet of color.
  const jit = (s, col) => mixc(col, dark, ((s * 73 + ((body.v * 97) | 0)) % 5) * 0.022);
  const beltline = mixc(top, dark, 0.72); // the trim seam between zones
  const shade = (s, tn, col) => (tn < 0.13 ? grime : jit(s, col));
  const base = (s, tn) => (tn > 0.3 ? shade(s, tn, top) : tn > 0.13 ? jit(s, belt) : grime);
  switch (body.paint) {
    case 'STRIPE':
      // a TRUE racing stripe: the crown quad runs accent the full length of
      // the spine (narrow crowns read as a stripe, slab crowns as a topline)
      return (s, tn, x, i) => (i === 4 && tn > 0.4 ? jit(s, belt) : base(s, tn));
    case 'TWOTONE':
      // hard waistline BY SEGMENT: crown + shoulders clean, mid-sides accent,
      // lower sides dark trim into the rocker. Geometric, so the seam renders
      // on every family (a tn band misses when the quads are coarse).
      return (s, tn, x, i) =>
        i === 3 || i === 4 || i === 5
          ? jit(s, top)
          : i === 2 || i === 6
            ? jit(s, belt)
            : i === 1 || i === 7
              ? beltline
              : grime;
    case 'PANELS':
      // alternating panel bays with a stronger value step -- the workhorse read
      return (s, tn) =>
        tn > 0.3 ? (s % 2 ? jit(s, top) : jit(s, mixc(top, belt, 0.5))) : base(s, tn);
    case 'NOSE': {
      // accent nose cap with a trim ring at the break
      const xN = len * 0.55;
      return (s, tn, x) =>
        x > xN && tn > 0.13 ? jit(s, belt) : x > xN - 1.1 && tn > 0.13 ? beltline : base(s, tn);
    }
    default:
      return (s, tn) => base(s, tn);
  }
}

// per-family loft stations: the silhouette itself, from the genome stance
function addCanopy(E, C, body, dx = 0, topAt = null) {
  // cab-position support: dx shifts the whole canopy cluster; topAt seats
  // it on the LOCAL hull line (a rear cab on a tapered tail sits low).
  // dx 0 with no topAt is the authored path, byte-for-byte.
  const L = body.len;
  const H = topAt ? topAt(L * 0.3 + dx) : body.hgt;
  if (body.canopy === 'NONE') {
    // open frame: rollcage hoops
    for (const x of [L * 0.25 + dx, -L * 0.05 + dx])
      for (const s of [-1, 1])
        E.box(
          x - 0.2,
          x + 0.2,
          s * 1.9 - 0.18,
          s * 1.9 + 0.18,
          H - 0.4,
          H + 1.5,
          C.frame,
          C.frameD,
        );
    E.box(
      L * 0.25 + dx - 0.2,
      L * 0.25 + dx + 0.2,
      -1.9,
      1.9,
      H + 1.3,
      H + 1.55,
      C.frame,
      C.frameD,
    );
    E.box(
      -L * 0.05 + dx - 0.2,
      -L * 0.05 + dx + 0.2,
      -1.9,
      1.9,
      H + 1.3,
      H + 1.55,
      C.frame,
      C.frameD,
    );
    return;
  }
  if (body.canopy === 'VISOR') {
    const x0 = L * 0.18 + dx,
      x1 = L * 0.52 + dx;
    E.quadN(
      [x1, -1.8, H - 0.5],
      [x1, 1.8, H - 0.5],
      [x0, 1.5, H + 1.1],
      [x0, -1.5, H + 1.1],
      C.glass,
      [x0 - 1, 0, H - 1],
    );
    E.box(x0 - 0.9, x0, -1.5, 1.5, H - 0.3, H + 1.15, C.hullD, C.frameD);
    return;
  }
  const pods = body.canopy === 'TANDEM' ? [L * 0.34 + dx, -L * 0.02 + dx] : [L * 0.22 + dx];
  for (const px of pods) {
    const r0 = 1.7;
    E.box(px - r0, px + r0, -r0 * 0.82, r0 * 0.82, H - 0.3, H + 0.45, C.frameD, C.frameD);
    E.box(
      px - r0 * 0.8,
      px + r0 * 0.8,
      -r0 * 0.66,
      r0 * 0.66,
      H + 0.45,
      H + 1.35,
      C.glass,
      mixc(C.glass, [10, 14, 20], 0.45),
    );
    E.box(
      px - r0 * 0.45,
      px + r0 * 0.45,
      -r0 * 0.36,
      r0 * 0.36,
      H + 1.35,
      H + 1.62,
      C.frameD,
      C.frameD,
    );
  }
}

function addKit(E, C, body) {
  const H = body.hgt,
    L = body.len,
    W = body.wid;
  const rear = -L * 0.62;
  switch (body.kit) {
    case 'CARGO':
      E.box(rear - 1.8, rear + 2.6, -W * 0.42, W * 0.42, H - 0.5, H - 0.27, C.frameD, C.frameD);
      E.box(rear - 1.2, rear + 1.0, -W * 0.34, -0.1, H - 0.27, H + 0.7, C.gun, C.gunD);
      E.box(rear + 1.2, rear + 2.4, 0.1, W * 0.36, H - 0.27, H + 0.5, C.gunD, C.frameD);
      break;
    case 'RACER':
      for (const s of [-1, 1])
        E.box(
          L * 0.05,
          L * 0.45,
          s * (W * 0.52),
          s * (W * 0.52 + 0.5),
          H - 1.4,
          H - 0.5,
          C.hullD,
          C.frameD,
        );
      E.box(rear - 0.6, rear + 0.4, -W * 0.3, W * 0.3, H - 0.8, H - 0.45, C.gunD, C.frameD);
      break;
    case 'MIL':
      for (let i = 0; i < 4; i++)
        E.box(
          L * 0.5 - i * 1.5,
          L * 0.5 - i * 1.5 + 0.9,
          -W * 0.55,
          W * 0.55,
          H - 0.45,
          H - 0.2,
          C.gun,
          C.gunD,
        );
      E.box(L * 0.62, L * 0.78, -2.4, 2.4, H - 0.9, H - 0.62, C.frameD, C.frameD);
      break;
    case 'SALVAGE':
      E.box(rear - 1.4, rear + 0.4, -W * 0.36, 0.3, H - 0.4, H + 0.9, C.gunD, C.frameD);
      E.box(rear + 0.6, rear + 1.8, -0.2, W * 0.34, H - 0.4, H + 0.4, C.gun, C.gunD);
      E.box(L * 0.9, L * 1.02, -0.9, 0.9, body.belly + 1.2, body.belly + 1.9, C.frameD, C.frameD);
      break;
    default: {
      // SENSOR: lidar block + masts (echoes the locked survey deck voice)
      E.box(-1.4, 1.0, -0.7, 0.7, H - 0.2, H + 0.55, C.frame, C.frameD);
      E.box(-2.6, -2.3, 1.0, 1.4, H - 0.2, H + 1.6, C.frameD, C.frameD);
      E.box(-2.6, -2.3, -1.4, -1.0, H - 0.2, H + 1.1, C.frameD, C.frameD);
    }
  }
}

// per-family loft stations: the silhouette itself, from the genome stance
function familyStations(body) {
  const L = body.len,
    W = body.wid,
    H = body.hgt,
    B = body.belly + 0.1;
  const zf = (k) => B + (H - B) * k; // height fraction above the belly
  switch (body.family) {
    case 'WEDGE':
      return [
        [L, W * 0.18, zf(0.05), zf(0.3)],
        [L * 0.7, W * 0.55, zf(0.1), zf(0.52)],
        [L * 0.25, W * 0.9, zf(0.16), zf(0.8)],
        [-L * 0.15, W, zf(0.18), zf(1.0)],
        [-L * 0.55, W * 0.95, zf(0.16), zf(0.92)],
        [-L * 0.85, W * 0.7, zf(0.12), zf(0.6)],
        [-L, W * 0.3, zf(0.08), zf(0.34)],
      ];
    case 'BRICK':
      return [
        [L, W * 0.5, zf(0.08), zf(0.55)],
        [L * 0.8, W * 0.92, zf(0.1), zf(0.92)],
        [L * 0.4, W, zf(0.1), zf(1.0)],
        [-L * 0.5, W, zf(0.1), zf(1.0)],
        [-L * 0.85, W * 0.96, zf(0.1), zf(0.95)],
        [-L, W * 0.55, zf(0.08), zf(0.6)],
      ];
    case 'SKIFF':
      return [
        [L, W * 0.22, zf(0.06), zf(0.3)],
        [L * 0.65, W * 0.7, zf(0.08), zf(0.5)],
        [L * 0.2, W, zf(0.1), zf(0.62)],
        [-L * 0.3, W, zf(0.1), zf(0.66)],
        [-L * 0.7, W * 0.85, zf(0.08), zf(0.56)],
        [-L, W * 0.4, zf(0.06), zf(0.36)],
      ];
    case 'CRAWLER':
      // short and TALL: a stubby cabin block riding high over big rubber
      return [
        [L, W * 0.42, zf(0.1), zf(0.5)],
        [L * 0.62, W * 0.88, zf(0.12), zf(0.86)],
        [L * 0.1, W, zf(0.14), zf(1.0)],
        [-L * 0.45, W, zf(0.14), zf(0.98)],
        [-L * 0.8, W * 0.86, zf(0.12), zf(0.78)],
        [-L, W * 0.45, zf(0.1), zf(0.5)],
      ];
    case 'LONGHAUL':
      // cab hump forward, long low cargo spine aft -- the land-train
      return [
        [L, W * 0.4, zf(0.08), zf(0.5)],
        [L * 0.82, W * 0.9, zf(0.1), zf(1.0)],
        [L * 0.55, W * 0.94, zf(0.1), zf(0.98)],
        [L * 0.4, W * 0.9, zf(0.1), zf(0.62)],
        [-L * 0.3, W, zf(0.1), zf(0.6)],
        [-L * 0.85, W, zf(0.1), zf(0.58)],
        [-L, W * 0.55, zf(0.08), zf(0.42)],
      ];
    case 'BULLNOSE':
      // blunt heavy bow tapering to a low tail -- the ram tractor
      return [
        [L, W * 0.82, zf(0.1), zf(0.85)],
        [L * 0.75, W, zf(0.12), zf(1.0)],
        [L * 0.3, W, zf(0.12), zf(0.96)],
        [-L * 0.25, W * 0.9, zf(0.1), zf(0.74)],
        [-L * 0.7, W * 0.7, zf(0.08), zf(0.52)],
        [-L, W * 0.4, zf(0.06), zf(0.34)],
      ];
    case 'MANTIS':
      // flared nose + tail with a pinched waist -- the two-lobe insect
      return [
        [L, W * 0.3, zf(0.06), zf(0.36)],
        [L * 0.66, W * 0.95, zf(0.1), zf(0.82)],
        [L * 0.34, W * 0.8, zf(0.12), zf(0.7)],
        [0, W * 0.55, zf(0.14), zf(0.56)],
        [-L * 0.34, W * 0.82, zf(0.12), zf(0.74)],
        [-L * 0.68, W * 0.96, zf(0.1), zf(0.86)],
        [-L, W * 0.32, zf(0.06), zf(0.4)],
      ];
    // MULE -- the military truck. Two volumes, not one: a cab-over box forward
    // that holds full height right to its back wall, then a HARD STEP down to a
    // long flat load bed running to a squared-off tail. The step is the whole
    // silhouette, and it is what no existing family does -- BRICK is a single
    // slab, LONGHAUL is a stretched hull, BULLNOSE tapers away at the tail.
    // The near-identical x on the two middle stations is deliberate: that tiny
    // run is what makes the drop read as a wall instead of a ramp.
    case 'MULE':
      return [
        [L, W * 0.84, zf(0.06), zf(0.88)], // flat bow face, already near full width
        [L * 0.8, W * 0.96, zf(0.06), zf(1.0)], // cab at full height
        [L * 0.36, W * 0.96, zf(0.06), zf(1.0)], // cab back wall, still full height
        [L * 0.3, W, zf(0.06), zf(0.52)], // the step: deck line
        [-L * 0.5, W, zf(0.06), zf(0.5)], // long flat bed
        [-L * 0.9, W * 0.99, zf(0.06), zf(0.5)], // bed carries full width aft
        [-L, W * 0.92, zf(0.06), zf(0.47)], // squared tail, barely drawn in
      ];
    default: // SCARAB -- the rounded survey hull
      return [
        [L, W * 0.2, zf(0.07), zf(0.42)],
        [L * 0.85, W * 0.57, zf(0.14), zf(0.5)],
        [L * 0.6, W * 0.9, zf(0.18), zf(0.56)],
        [L * 0.23, W, zf(0.2), zf(0.6)],
        [-L * 0.15, W, zf(0.2), zf(0.6)],
        [-L * 0.54, W * 0.93, zf(0.18), zf(0.56)],
        [-L * 0.85, W * 0.57, zf(0.14), zf(0.5)],
        [-L, W * 0.2, zf(0.06), zf(0.46)],
      ];
  }
}

// ── running gear: what the lift reveals. Axles span each wheel pair, a
// suspension strut climbs from every hub into the belly, and the fender
// treatment switches by gap (hugging arch when the wheel fills the well,
// flat body lip when it has dropped away). ──────────────────────────────────
function addRunningGear(E, C, body, wheelXs) {
  const W = body.wheels;
  const clearance = body.belly - 0.2 - W.r; // hull bottom above the AXLE line
  const gap = body.belly - 0.2 - (W.r * 2 + 0.3); // hull bottom vs wheel TOP
  for (const wx of wheelXs) {
    if (clearance > 0.5) {
      // exposed axle across the pair + a strut per wheel into the belly
      E.box(
        wx - 0.3,
        wx + 0.3,
        -W.ty + 0.4,
        W.ty - 0.4,
        W.r - 0.28,
        W.r + 0.28,
        C.frameD,
        C.frameD,
      );
      for (const sgn of [-1, 1])
        E.box(
          wx - 0.22,
          wx + 0.22,
          sgn * (W.ty - 1.4),
          sgn * (W.ty - 0.7),
          W.r,
          body.belly + 0.4,
          C.frame,
          C.frameD,
        );
    }
    for (const sgn of [-1, 1]) {
      if (gap > 0.8) {
        // flat fender lip on the body over the dropped wheel
        E.box(
          wx - W.r * 0.95,
          wx + W.r * 0.95,
          sgn * (W.ty - W.hw - 0.2),
          sgn * (W.ty + W.hw + 0.2),
          body.belly - 0.45,
          body.belly - 0.1,
          C.hullD,
          C.frameD,
        );
      } else {
        E.wheelWell(C, wx, sgn * W.ty, W.r, W.r, W.hw);
      }
    }
  }
}

// ── bumper styles: the front end's voice ────────────────────────────────────
function addBumper(E, C, body) {
  if (body.bumper === 'NONE') return;
  const x = body.len * 1.0,
    z0 = body.belly + 0.1,
    w = body.wid * 0.5;
  if (body.bumper === 'PLATE') {
    E.box(x - 0.1, x + 0.55, -w, w, z0, z0 + 1.5, C.gun, C.gunD);
    E.box(x + 0.2, x + 0.7, -w * 0.5, w * 0.5, z0 + 0.3, z0 + 1.1, C.gunD, C.frameD);
  } else if (body.bumper === 'TUBE') {
    for (const fz of [z0 + 0.2, z0 + 1.1]) E.box(x, x + 0.45, -w, w, fz, fz + 0.4, C.gun, C.gunD);
    for (const fy of [-0.7, 0, 0.7])
      E.box(x, x + 0.45, fy * w - 0.2, fy * w + 0.2, z0 + 0.2, z0 + 1.5, C.gun, C.gunD);
  } else {
    // BLADE: an angled plow wedge
    E.quadN(
      [x - 0.2, -w, z0 + 1.4],
      [x - 0.2, w, z0 + 1.4],
      [x + 1.1, w * 0.7, z0],
      [x + 1.1, -w * 0.7, z0],
      C.gun,
      [x - 1, 0, z0 + 0.5],
    );
    E.box(x - 0.3, x - 0.05, -w, w, z0, z0 + 1.45, C.gunD, C.frameD);
  }
}

// ── extras: the accessory roll. Each piece reads at sprite scale and sits
// ON the body it was rolled for (positions derive from the stance). ─────────
function addExtras(E, C, body, wheelXs) {
  const H = body.hgt,
    L = body.len,
    Wd = body.wid,
    W = body.wheels;
  for (const kind of body.extras) {
    switch (kind) {
      case 'mudflaps':
        for (const wx of wheelXs)
          for (const sgn of [-1, 1])
            E.box(
              wx - W.r - 0.55,
              wx - W.r - 0.3,
              sgn * (W.ty - W.hw),
              sgn * (W.ty + W.hw),
              Math.max(0.5, W.r * 0.4),
              body.belly + 0.1,
              C.tireD,
              C.tireD,
            );
        break;
      case 'rockSliders':
        for (const sgn of [-1, 1])
          E.box(
            -L * 0.4,
            L * 0.42,
            sgn * (Wd * 0.8),
            sgn * (Wd * 0.8 + 0.45),
            body.belly - 0.5,
            body.belly - 0.1,
            C.frame,
            C.frameD,
          );
        break;
      case 'roofBasket': {
        const x0 = -L * 0.55,
          x1 = -L * 0.1,
          wy = Wd * 0.4;
        E.box(x0, x1, -wy, wy, H - 0.25, H - 0.1, C.frameD, C.frameD);
        for (const sgn of [-1, 1])
          E.box(x0, x1, sgn * wy - 0.12, sgn * wy + 0.12, H - 0.1, H + 0.45, C.frame, C.frameD);
        E.box(x0 - 0.12, x0 + 0.12, -wy, wy, H - 0.1, H + 0.45, C.frame, C.frameD);
        E.box(x1 - 0.12, x1 + 0.12, -wy, wy, H - 0.1, H + 0.45, C.frame, C.frameD);
        break;
      }
      case 'snorkel': {
        const sx = L * 0.32,
          sy = Wd * 0.78;
        E.box(
          sx - 0.22,
          sx + 0.22,
          sy - 0.22,
          sy + 0.22,
          body.belly + 1.4,
          H + 1.4,
          C.frameD,
          C.frameD,
        );
        E.box(sx - 0.3, sx + 0.55, sy - 0.3, sy + 0.3, H + 1.4, H + 1.85, C.gunD, C.frameD);
        break;
      }
      case 'winch':
        E.box(L * 0.92, L * 1.04, -1.1, 1.1, body.belly + 0.5, body.belly + 1.25, C.gunD, C.frameD);
        E.box(
          L * 1.04,
          L * 1.12,
          -0.4,
          0.4,
          body.belly + 0.7,
          body.belly + 1.05,
          C.frame,
          C.frameD,
        );
        break;
      case 'fuelCans':
        for (let i = 0; i < 2; i++)
          E.box(
            -L * 0.95 + i * 0.2,
            -L * 0.95 + 0.9 + i * 0.2,
            Wd * 0.18 + i * 1.1 - 1.6,
            Wd * 0.18 + i * 1.1 - 0.7,
            H - 1.6,
            H - 0.2,
            mixc(C.hullB, [40, 40, 40], 0.3),
            C.frameD,
          );
        break;
      case 'sidePipes':
        for (const sgn of [-1, 1]) {
          E.box(
            -L * 0.5,
            L * 0.1,
            sgn * (Wd * 0.86),
            sgn * (Wd * 0.86 + 0.4),
            body.belly + 0.7,
            body.belly + 1.1,
            C.gun,
            C.gunD,
          );
          E.box(
            -L * 0.62,
            -L * 0.5,
            sgn * (Wd * 0.86),
            sgn * (Wd * 0.86 + 0.4),
            body.belly + 0.75,
            body.belly + 1.05,
            C.gunD,
            C.frameD,
          );
        }
        break;
      case 'ladder':
        for (let i = 0; i < 4; i++)
          E.box(
            -L * 0.99,
            -L * 0.93,
            -0.8,
            0.8,
            body.belly + 0.8 + i * ((H - body.belly - 1.2) / 3),
            body.belly + 1.0 + i * ((H - body.belly - 1.2) / 3),
            C.frame,
            C.frameD,
          );
        break;
      case 'beacon':
        E.box(L * 0.12, L * 0.12 + 0.5, -0.25, 0.25, H + 0.45, H + 0.85, C.light, C.frameD);
        break;
    }
  }
}

// ── OPEN-FRAME construction: the machine's skeleton IS the silhouette.
// Two chassis rails carry a cropped family-loft cab pod at one end and an
// exposed powerplant at the other; the negative space between them is the
// read. The family's cross-section survives in the pod, so a SCARAB open
// rig still reads SCARAB. ─────────────────────────────────────────────────

// interpolate the hull's TOP line (z1) at any x along the stations: shifted
// canopies must SEAT on the local hull, not float at the global crown
function stationTopAt(stations, x) {
  for (let i = 0; i < stations.length - 1; i++) {
    const a = stations[i],
      b = stations[i + 1];
    if ((x <= a[0] && x >= b[0]) || (x >= a[0] && x <= b[0])) {
      const t = (x - a[0]) / (b[0] - a[0] || 1e-6);
      return a[3] + (b[3] - a[3]) * t;
    }
  }
  return stations[x > stations[0][0] ? 0 : stations.length - 1][3];
}

// crop the family stations to a span, interpolating the cut planes so the
// pod keeps the family's silhouette curvature at its edges
function cropStations(stations, cx0, cx1) {
  const lerpSt = (a, b, x) => {
    const t = (x - a[0]) / (b[0] - a[0] || 1e-6);
    return [x, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t, a[3] + (b[3] - a[3]) * t];
  };
  const out = [];
  for (let i = 0; i < stations.length; i++) {
    const st = stations[i];
    if (st[0] <= cx1 && st[0] >= cx0) {
      if (!out.length && st[0] < cx1 && i > 0) out.push(lerpSt(stations[i - 1], st, cx1));
      out.push(st);
    } else if (st[0] < cx0) {
      if (out.length) out.push(lerpSt(stations[i - 1], st, cx0));
      break;
    }
  }
  if (out.length < 2) {
    const a = stations[0],
      b = stations[stations.length - 1];
    return [lerpSt(a, b, cx1), lerpSt(a, b, cx0)];
  }
  return out;
}

function buildOpenFrame(E, C, body, painter) {
  const G = body.grammar;
  const L = body.len,
    W = body.wid;
  // a TALL rail web riding the axle line: the skeleton must read between
  // the wheels and under the perched pod (the fin lesson: presence first)
  const railBot = body.belly + 0.1,
    railTop = body.belly + 1.05;
  const ry = W * 0.45;
  for (const sgn of [-1, 1])
    E.box(
      -L * 0.96,
      L * 0.96,
      sgn * (ry - 0.38),
      sgn * (ry + 0.38),
      railBot,
      railTop,
      C.frame,
      C.frameD,
    );
  for (const fx of [-0.72, -0.28, 0.22, 0.7])
    E.box(
      L * fx - 0.3,
      L * fx + 0.3,
      -ry + 0.2,
      ry - 0.2,
      railBot + 0.12,
      railTop - 0.12,
      C.frameD,
      C.frameD,
    );
  // cab pod: the family loft cropped to the cab span and PERCHED on the
  // rails -- the daylight under the pod line is the open-frame read
  const span =
    G.cab === 'FRONT' ? [L * 0.18, L] : G.cab === 'MID' ? [-L * 0.34, L * 0.4] : [-L, -L * 0.14];
  const lift = railTop - body.belly + 0.18;
  const pod = cropStations(
    familyStations(body),
    Math.min(span[0], span[1]),
    Math.max(span[0], span[1]),
  ).map((st) => [st[0], st[1], st[2] + lift, st[3] + lift]);
  hullLoft(E, pod, body.sect, painter, C.hullT);
  // cab floor: a thin sill tying the perched pod to the rail line
  const px0 = Math.min(span[0], span[1]) - 0.1,
    px1 = Math.max(span[0], span[1]) + 0.1;
  E.box(px0, px1, -W * 0.5, W * 0.5, railTop - 0.02, railTop + 0.2, C.hullD, C.frameD);
  // exposed POWERPLANT: hull-channel presence, top glow, upswept stacks
  const pSgn = G.cab === 'REAR' ? 1 : -1;
  const e1 = pSgn * L * 0.92,
    e0 = pSgn * L * 0.34;
  const ex0 = Math.min(e0, e1),
    ex1 = Math.max(e0, e1);
  const eb = railTop + 0.05,
    et = railTop + 2.7 + body.lift * 0.3;
  E.box(ex0 + 0.4, ex1 - 0.4, -W * 0.34, W * 0.34, eb, et - 0.6, C.gun, C.gunD); // block
  E.box(ex0 + 0.8, ex1 - 0.8, -W * 0.4, W * 0.4, et - 0.7, et, C.hullB, C.gunD); // head cover (livery accent)
  E.box(ex0 + 1.1, ex1 - 1.1, -W * 0.09, W * 0.09, et - 0.05, et + 0.25, C.light, C.light); // TOP glow spine
  E.box(ex0 + 1.3, ex1 - 1.6, -W * 0.16, W * 0.16, et + 0.2, et + 0.85, C.frameD, C.frameD); // intake
  // twin upswept exhaust stacks with hot tips
  const sx = pSgn > 0 ? ex1 - 1.0 : ex0 + 1.0;
  for (const sgn of [-1, 1]) {
    E.box(
      sx - 0.26,
      sx + 0.26,
      sgn * (W * 0.34),
      sgn * (W * 0.34 + 0.5),
      eb + 0.6,
      et + 0.6,
      C.gunD,
      C.frameD,
    );
    E.box(
      sx - 0.2,
      sx + 0.2,
      sgn * (W * 0.34 + 0.05),
      sgn * (W * 0.34 + 0.45),
      et + 0.6,
      et + 0.95,
      C.light,
      C.light,
    );
  }
  // radiator face on the engine's outboard end
  const rx = pSgn > 0 ? ex1 - 0.4 : ex0 + 0.4;
  E.box(rx - 0.16, rx + 0.16, -W * 0.3, W * 0.3, eb + 0.3, et - 0.9, C.frameD, C.frameD);
  return { railTop, podSpan: [px0, px1], engineSpan: [ex0, ex1] };
}

// ── FLATBED construction: a working truck. The family loft crops to a cab
// (FRONT or MID), the rest of the chassis is an open steel deck with stake
// posts and a headboard, and the KIT rides the deck as visible cargo --
// re-anchored from the hull crown down to the deck plate. ────────────────

function buildFlatbed(E, C, body, painter) {
  const G = body.grammar;
  const L = body.len,
    W = body.wid,
    H = body.hgt;
  const deckTop = body.belly + 1.35;
  const cabSpan = G.cab === 'MID' ? [-L * 0.14, L * 0.3] : [L * 0.3, L]; // MID stays a CAB, not half the body
  const fam = familyStations(body);
  const cab = cropStations(fam, cabSpan[0], cabSpan[1]);
  hullLoft(E, cab, body.sect, painter, C.hullT);
  // deck plate(s): rear always; MID cabs get a short nose deck too
  const decks = [[-L * 0.97, cabSpan[0] - 0.25]];
  if (G.cab === 'MID') decks.push([cabSpan[1] + 0.25, L * 0.93]);
  for (const [d0, d1] of decks) {
    // PLANKED deck: segments, not one slab. Every window scan needs faces
    // that sit fully inside it to mint seats (one long plate spans past the
    // rear band and the tail loses every real seat -- details then climb
    // the stake posts). The alternating tint is the worn-steel read.
    const nPl = Math.max(2, Math.round((d1 - d0) / 2.4));
    for (let i = 0; i < nPl; i++) {
      const p0 = d0 + ((d1 - d0) * i) / nPl,
        p1 = d0 + ((d1 - d0) * (i + 1)) / nPl;
      const top = i % 2 ? C.frameD : mixc(mixc(C.frameD, C.hullB, 0.4), [128, 134, 148], 0.24); // accent hue + a guaranteed steel lift: the deck is the construction's identity and must read on EVERY palette
      E.box(p0, p1 - 0.06, -W * 0.52, W * 0.52, deckTop - 0.35, deckTop, top, C.hullD);
    }
    // stake posts down both deck edges
    const n = Math.max(2, Math.round((d1 - d0) / 2.6));
    for (let i = 0; i <= n; i++) {
      const px = d0 + ((d1 - d0) * i) / n;
      for (const sgn of [-1, 1])
        E.box(
          px - 0.13,
          px + 0.13,
          sgn * (W * 0.52 - 0.05) - 0.13,
          sgn * (W * 0.52 - 0.05) + 0.13,
          deckTop,
          deckTop + 1.45,
          C.frame,
          C.frameD,
        );
    }
  }
  // headboard: the bulkhead between cab and the rear deck
  E.box(
    cabSpan[0] - 0.25,
    cabSpan[0] - 0.02,
    -W * 0.5,
    W * 0.5,
    deckTop,
    deckTop + 2.1,
    C.frame,
    C.frameD,
  );
  // the KIT rides the rear deck as cargo: emit at its authored crown
  // anchors, then drop roof-anchored mass to the deck plate. Faces whose
  // whole extent sits well below the crown (the bow winch, low skirts'
  // roots) are body-anchored and stay put.
  const sub = [];
  addKit(mkEmitter(sub), C, body);
  const dz = deckTop + 0.5 - H;
  for (const fc of sub) {
    let zMax = -1e9;
    for (const p of fc.p) zMax = Math.max(zMax, p[2]);
    if (zMax >= H - 1.2) fc.p = fc.p.map((p) => [p[0], p[1], p[2] + dz]);
    E.face(fc.p, fc.b, fc.n);
  }
  return { deckTop, cabSpan };
}

// ── SUPERSTRUCTURES: silhouette-breaking mass, not greebles. Cranes,
// towers, tank clusters, and machinery humps mount per construction
// (hull roof / open-frame rails / flatbed deck) and consume superSide --
// the population's first legal asymmetry. Every kind carries an accent or
// a light: presence first. ───────────────────────────────────────────────

function addSuperstructure(E, C, body, mx, mz) {
  const G = body.grammar;
  const kind = G.superstructure;
  if (!kind || kind === 'none') return;
  const W = body.wid;
  const sy = (G.superSide || 0) * W * 0.22; // the asymmetric lateral shift
  const v = G.v || 0.5;
  const boomSgn = G.cab === 'REAR' ? 1 : -1; // the boom reaches away from the cab
  // body-proportional scale: a crane on a land-train is a LAND-TRAIN crane
  const k = Math.max(0.85, W / 6);
  if (kind === 'crane') {
    const postTop = mz + (3.6 + v * 0.9) * k;
    E.box(
      mx - 1.15 * k,
      mx + 1.15 * k,
      sy - 1.15 * k,
      sy + 1.15 * k,
      mz,
      mz + 0.6,
      C.gunD,
      C.frameD,
    ); // pedestal
    E.box(
      mx - 0.5 * k,
      mx + 0.5 * k,
      sy - 0.5 * k,
      sy + 0.5 * k,
      mz + 0.55,
      postTop,
      C.frame,
      C.frameD,
    ); // king post
    E.box(
      mx - boomSgn * 2.8 * k,
      mx - boomSgn * 0.55,
      sy - 0.9 * k,
      sy + 0.9 * k,
      postTop - 1.5,
      postTop - 0.35,
      C.gunD,
      C.frameD,
    ); // counterweight
    E.box(
      Math.min(mx + boomSgn * 0.3, mx + boomSgn * 3.4 * k),
      Math.max(mx + boomSgn * 0.3, mx + boomSgn * 3.4 * k),
      sy - 0.45 * k,
      sy + 0.45 * k,
      postTop - 0.8,
      postTop - 0.15,
      C.frame,
      C.frameD,
    ); // boom segment 1
    const tipX = mx + boomSgn * 7.2 * k;
    E.box(
      Math.min(mx + boomSgn * 3.1 * k, tipX),
      Math.max(mx + boomSgn * 3.1 * k, tipX),
      sy - 0.38 * k,
      sy + 0.38 * k,
      postTop - 0.3,
      postTop + 0.35,
      C.frame,
      C.frameD,
    ); // boom segment 2 (stepped rise)
    E.box(
      tipX - 0.45,
      tipX + 0.45,
      sy - 0.45,
      sy + 0.45,
      postTop + 0.05,
      postTop + 0.6,
      C.light,
      C.light,
    ); // hot tip
    E.box(
      tipX - 0.16,
      tipX + 0.16,
      sy - 0.16,
      sy + 0.16,
      postTop - 2.2,
      postTop + 0.05,
      C.frameD,
      C.frameD,
    ); // cable drop
    E.box(
      tipX - 0.5,
      tipX + 0.5,
      sy - 0.5,
      sy + 0.5,
      postTop - 2.7,
      postTop - 2.2,
      C.gunD,
      C.frameD,
    ); // hook block
  } else if (kind === 'tower') {
    const t1 = mz + 2.6 * k,
      t2 = mz + (4.4 + v * 0.7) * k;
    E.box(mx - 0.8 * k, mx + 0.8 * k, sy - 0.8 * k, sy + 0.8 * k, mz, t1, C.frame, C.frameD);
    E.box(mx - 0.6 * k, mx + 0.6 * k, sy - 0.6 * k, sy + 0.6 * k, t1, t2, C.frame, C.frameD);
    E.box(
      mx - 1.55 * k,
      mx + 1.55 * k,
      sy - 1.55 * k,
      sy + 1.55 * k,
      t2,
      t2 + 0.48,
      C.hullB,
      C.frameD,
    ); // platform (accent)
    E.box(
      mx - 0.55 * k,
      mx + 0.55 * k,
      sy - 0.55 * k,
      sy + 0.55 * k,
      t2 + 0.48,
      t2 + 1.15,
      C.gunD,
      C.frameD,
    ); // head house
    E.box(mx - 0.16, mx + 0.16, sy - 0.16, sy + 0.16, t2 + 1.15, t2 + 1.9, C.frameD, C.frameD); // mast
    E.box(mx - 0.3, mx + 0.3, sy - 0.3, sy + 0.3, t2 + 1.9, t2 + 2.25, C.light, C.light); // beacon head
  } else if (kind === 'tanks') {
    const drum = (cy, half, len, tall) => {
      const z1 = mz + tall;
      E.box(mx - len / 2, mx + len / 2, cy - half, cy + half, mz + 0.12, z1, C.gun, C.gunD);
      E.box(
        mx - len / 2 - 0.14,
        mx - len / 2,
        cy - half * 0.8,
        cy + half * 0.8,
        mz + 0.2,
        z1 - 0.1,
        C.hullB,
        C.hullB,
      ); // end cap
      E.box(
        mx + len / 2,
        mx + len / 2 + 0.14,
        cy - half * 0.8,
        cy + half * 0.8,
        mz + 0.2,
        z1 - 0.1,
        C.hullB,
        C.hullB,
      );
      for (const bx of [-len * 0.22, len * 0.22])
        E.box(
          mx + bx - 0.12,
          mx + bx + 0.12,
          cy - half - 0.05,
          cy + half + 0.05,
          mz + 0.1,
          z1 + 0.05,
          C.frameD,
          C.frameD,
        ); // band rings
    };
    if (G.superSide !== 0) {
      // asymmetric: one BIG drum offset, a small auxiliary opposite
      drum(G.superSide * W * 0.22, 1.15 * k, (5.0 + v) * k, 2.25 * k);
      drum(-G.superSide * W * 0.32, 0.55 * k, 2.6 * k, 1.1 * k);
    } else {
      drum(W * 0.26, 0.85 * k, (4.2 + v * 0.8) * k, 1.7 * k);
      drum(-W * 0.26, 0.85 * k, (4.2 + v * 0.8) * k, 1.7 * k);
    }
  } else if (kind === 'hump') {
    const hl = (2.6 + v * 0.7) * k;
    E.box(mx - hl, mx + hl, sy - W * 0.34, sy + W * 0.34, mz, mz + 1.25, C.hullD, C.frameD); // base
    E.box(
      mx - hl * 0.82,
      mx + hl * 0.82,
      sy - W * 0.24,
      sy + W * 0.24,
      mz + 1.25,
      mz + 2.15,
      C.hullB,
      C.hullD,
    ); // whale-back (accent)
    E.box(mx - hl - 0.7, mx - hl, sy - W * 0.2, sy + W * 0.2, mz, mz + 0.6, C.hullD, C.frameD); // tail taper
    E.box(mx + hl, mx + hl + 0.7, sy - W * 0.2, sy + W * 0.2, mz, mz + 0.6, C.hullD, C.frameD); // nose taper
    E.box(
      mx - 0.5,
      mx + 0.5,
      sy - W * 0.26 - 0.08,
      sy - W * 0.26 + 0.12,
      mz + 0.6,
      mz + 1.9,
      C.frameD,
      C.frameD,
    ); // vent stack
    E.box(mx - 0.9, mx + 0.9, sy - 0.1, sy + 0.1, mz + 2.15, mz + 2.31, C.light, C.light); // spine slit
  }
}

// ── THE BODY: a complete procedural buggy from the genome ────────────────────
export function buildProcBuggy(C, spec) {
  const body = spec.body && spec.body.buggy;
  const faces = [];
  if (!body) return faces;
  const E = mkEmitter(faces);
  const painter = makePainter(C, body, body.len);
  const G = body.grammar || { construction: 'ENCLOSED', cab: 'FRONT', superstructure: 'none' };
  const open = G.construction === 'OPENFRAME';
  const flat = G.construction === 'FLATBED';
  let frame = null,
    bed = null;
  if (open) frame = buildOpenFrame(E, C, body, painter);
  else if (flat) bed = buildFlatbed(E, C, body, painter);
  // hull
  if (!open && !flat) hullLoft(E, familyStations(body), body.sect, painter, C.hullT);
  // tucked belly (the open frame's rails replace it; the flatbed keeps it)
  if (!open)
    E.box(
      -body.len * 0.77,
      body.len * 0.77,
      -body.wid * 0.62,
      body.wid * 0.62,
      body.belly - 0.2,
      body.belly + 0.7,
      C.hullD,
      C.frameD,
    );
  // wheels: count/2 stations spread along the chassis, tagged for suspension
  const W = body.wheels;
  const n2 = W.count / 2;
  const span = body.len * 0.62;
  const wheelXs = [];
  let tag = 0;
  for (let i = 0; i < n2; i++) {
    const wx = n2 === 1 ? 0 : span - (2 * span * i) / (n2 - 1);
    wheelXs.push(wx);
    for (const sgn of [-1, 1]) {
      E.setWheelTag(tag++);
      E.wheel(C, wx, sgn * W.ty, W.r, W.r, W.hw);
      E.setWheelTag(null);
    }
  }
  // running gear (axles / struts / fender treatment by lift gap)
  addRunningGear(E, C, body, wheelXs);
  // cab-position wiring: the canopy cluster targets the cab zone and seats
  // on the LOCAL hull (or the perched pod) -- a fixed anchor floats the
  // moment the cab moves
  const fam = familyStations(body);
  const cabDX = open
    ? G.cab === 'MID'
      ? -body.len * 0.27
      : G.cab === 'REAR'
        ? -body.len * 0.87
        : 0
    : flat
      ? G.cab === 'MID'
        ? -body.len * 0.22
        : body.len * 0.35
      : G.cab === 'MID'
        ? -body.len * 0.24
        : G.cab === 'REAR'
          ? -body.len * 0.55
          : 0;
  const perch = open ? frame.railTop - body.belly + 0.18 : 0;
  const cabTop = cabDX || open || flat ? (x) => stationTopAt(fam, x) + perch : null;
  if (open) {
    // open rigs carry a curated fit-out: the pod takes the canopy, the
    // engine IS the rear feature; wheel- and rail-anchored extras keep.
    addCanopy(E, C, body, cabDX, cabTop);
    if (G.cab === 'FRONT') addBumper(E, C, body);
    const keep = body.extras.filter(
      (k) =>
        ['mudflaps', 'rockSliders', 'beacon'].includes(k) || (k === 'snorkel' && G.cab === 'FRONT'),
    );
    addExtras(E, C, { ...body, extras: keep }, wheelXs);
    // headlights ride the cab end: pod glacis when forward, rail tips otherwise
    if (G.cab === 'FRONT') {
      const hx = body.len * 0.88;
      for (const s of [-1, 1])
        E.box(
          hx - 0.4,
          hx + 0.4,
          s * 1.8 - 0.55,
          s * 1.8 + 0.55,
          body.belly + 1.8,
          body.belly + 2.4,
          C.light,
          C.light,
        );
    } else {
      const hx = body.len * 0.93;
      for (const s of [-1, 1])
        E.box(
          hx - 0.3,
          hx + 0.3,
          s * (body.wid * 0.45) - 0.4,
          s * (body.wid * 0.45) + 0.4,
          frame.railTop + 0.1,
          frame.railTop + 0.62,
          C.light,
          C.light,
        );
    }
  } else if (flat) {
    // the truck fit-out: canopy on the cab, kit already riding the deck
    addCanopy(E, C, body, cabDX, cabTop);
    if (G.cab !== 'MID') addBumper(E, C, body);
    const keep = body.extras.filter(
      (k) =>
        ['mudflaps', 'rockSliders', 'beacon'].includes(k) || (k === 'snorkel' && G.cab !== 'MID'),
    );
    addExtras(E, C, { ...body, extras: keep }, wheelXs);
    const hx = body.len * 0.88;
    if (G.cab !== 'MID') {
      for (const s of [-1, 1])
        E.box(
          hx - 0.4,
          hx + 0.4,
          s * 1.8 - 0.55,
          s * 1.8 + 0.55,
          body.belly + 1.8,
          body.belly + 2.4,
          C.light,
          C.light,
        );
    } else {
      for (const s of [-1, 1])
        E.box(
          hx - 0.3,
          hx + 0.3,
          s * 1.8 - 0.5,
          s * 1.8 + 0.5,
          bed.deckTop + 0.05,
          bed.deckTop + 0.55,
          C.light,
          C.light,
        );
    }
  } else {
    // canopy + kit + bumper + extras + standard fittings
    addCanopy(E, C, body, cabDX, cabTop);
    if (G.cab === 'REAR') {
      // the deck swaps ends: kit mass mirrors to the bow (a true mirror --
      // x negated, winding reversed, normal x flipped -- so lighting holds)
      const sub = [];
      addKit(mkEmitter(sub), C, body);
      for (const fc of sub) {
        fc.p = fc.p
          .slice()
          .reverse()
          .map((p) => [-p[0], p[1], p[2]]);
        fc.n = [-fc.n[0], fc.n[1], fc.n[2]];
        faces.push(fc);
      }
    } else {
      addKit(E, C, body);
    }
    addBumper(E, C, body);
    addExtras(E, C, body, wheelXs);
    // glacis headlights
    const hx = body.len * 0.88;
    for (const s of [-1, 1])
      E.box(
        hx - 0.4,
        hx + 0.4,
        s * 1.8 - 0.55,
        s * 1.8 + 0.55,
        body.belly + 1.8,
        body.belly + 2.4,
        C.light,
        C.light,
      );
  }
  // ── superstructure mount: per-construction footing, clear of the cab,
  // the engine, and the flatbed's cargo zone ──
  if (G.superstructure && G.superstructure !== 'none') {
    let mx, mz;
    if (open) {
      mx =
        G.cab === 'FRONT' ? -body.len * 0.08 : G.cab === 'MID' ? body.len * 0.66 : body.len * 0.1;
      mz = frame.railTop;
    } else if (flat) {
      const cab0 = G.cab === 'MID' ? -body.len * 0.14 : body.len * 0.3;
      mx = cab0 - 2.2;
      mz = bed.deckTop;
    } else {
      mx =
        G.cab === 'FRONT' ? -body.len * 0.38 : G.cab === 'MID' ? -body.len * 0.58 : body.len * 0.38;
      mz = stationTopAt(fam, mx) - 0.12;
    }
    addSuperstructure(E, C, body, mx, mz);
  }
  return faces;
}
