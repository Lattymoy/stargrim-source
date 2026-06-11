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
const rf = (r, a, b) => a + r() * (b - a);
const ri = (r, a, b) => (a + r() * (b - a + 1)) | 0;
const pick = (r, arr) => arr[(r() * arr.length) | 0];
const chance = (r, p) => r() < p;
const mixc = (a, b, t) => [
  (a[0] + (b[0] - a[0]) * t + 0.5) | 0,
  (a[1] + (b[1] - a[1]) * t + 0.5) | 0,
  (a[2] + (b[2] - a[2]) * t + 0.5) | 0,
];

// ── BUGGY BODY GENOME ────────────────────────────────────────────────────────
// Profile families: each authors the hull's SILHOUETTE as parametric loft
// stations [x, halfWidth, zBottom, zTop] plus a cross-section character.
export const BUGGY_FAMILIES = ['SCARAB', 'WEDGE', 'BRICK', 'SKIFF'];

export function rollBuggyBody(r, archetypeId, tier) {
  // family bias by archetype voice
  const fam =
    {
      VANGUARD: ['SCARAB', 'BRICK'],
      DUNERUNNER: ['SKIFF', 'SCARAB'],
      RAZORWING: ['WEDGE', 'SKIFF'],
      IRONCLAD: ['BRICK', 'SCARAB'],
      SPECTRE: ['WEDGE', 'SKIFF'],
      CORSAIR: ['SKIFF', 'BRICK'],
      AURELIAN: ['SCARAB', 'WEDGE'],
      TIDEBREAKER: ['SCARAB', 'BRICK'],
      EMBERWORN: ['BRICK', 'SCARAB'],
      NULLDRIFT: ['WEDGE', 'SCARAB'],
    }[archetypeId] || BUGGY_FAMILIES;
  const family = pick(r, fam);
  // overall stance
  const len = rf(r, 11, 14.5); // half-length (locked is 13)
  const wid = rf(r, 5.0, 6.6); // peak half-width (locked 6.0)
  const hgt = rf(r, 5.2, 7.2); // hull crown z (locked ~5.8)
  const belly = rf(r, 0.7, 1.3);
  // wheels: count by family/archetype weight, geometry from stance
  const heavySet = archetypeId === 'IRONCLAD' || archetypeId === 'DUNERUNNER' || family === 'BRICK';
  const count = heavySet
    ? pick(r, [6, 6, 8])
    : family === 'WEDGE' || family === 'SKIFF'
      ? pick(r, [4, 4, 6])
      : pick(r, [4, 6, 6]);
  const R = rf(r, 2.1, heavySet ? 3.3 : 2.9);
  const TY = wid + rf(r, -0.4, 0.6);
  const HW = rf(r, 1.0, 1.6);
  // cross-section character: belly / shoulder / top width ratios
  const sect =
    family === 'BRICK'
      ? { Wb: rf(r, 0.78, 0.9), Ws: rf(r, 0.95, 1.0), Wt: rf(r, 0.72, 0.86) }
      : family === 'WEDGE'
        ? { Wb: rf(r, 0.5, 0.62), Ws: rf(r, 0.8, 0.9), Wt: rf(r, 0.3, 0.46) }
        : family === 'SKIFF'
          ? { Wb: rf(r, 0.66, 0.78), Ws: rf(r, 0.86, 0.94), Wt: rf(r, 0.5, 0.66) }
          : { Wb: rf(r, 0.56, 0.66), Ws: rf(r, 0.82, 0.9), Wt: rf(r, 0.46, 0.56) }; // SCARAB
  const canopy = pick(
    r,
    family === 'SKIFF'
      ? ['NONE', 'VISOR']
      : family === 'WEDGE'
        ? ['VISOR', 'BUBBLE']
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
  // paint LAYOUT (not hue -- the scheme): how accent/trim land on the hull
  const paint = pick(r, ['SOLID', 'STRIPE', 'TWOTONE', 'PANELS', 'NOSE']);
  return {
    family,
    len: +len.toFixed(2),
    wid: +wid.toFixed(2),
    hgt: +hgt.toFixed(2),
    belly: +belly.toFixed(2),
    wheels: { count, r: +R.toFixed(2), ty: +TY.toFixed(2), hw: +HW.toFixed(2) },
    sect: { Wb: +sect.Wb.toFixed(2), Ws: +sect.Ws.toFixed(2), Wt: +sect.Wt.toFixed(2) },
    canopy,
    kit,
    paint,
    v: r(),
  };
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
      E.quadN(A[i], A[j], B[j], B[i], painter(s, tn, (za[0] + zb[0]) / 2), ref);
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
  const base = (tn) => (tn > 0.3 ? top : tn > 0.12 ? belt : dark);
  switch (body.paint) {
    case 'STRIPE': {
      const x0 = -len * 0.25 + body.v * len * 0.3,
        x1 = x0 + len * 0.35;
      return (s, tn, x) => (x > x0 && x < x1 && tn > 0.3 ? belt : base(tn));
    }
    case 'TWOTONE':
      return (s, tn) => (tn > 0.46 ? top : tn > 0.12 ? dark : dark);
    case 'PANELS':
      return (s, tn) => (tn > 0.3 ? (s % 2 ? top : mixc(top, belt, 0.45)) : base(tn));
    case 'NOSE': {
      const xN = len * 0.55;
      return (s, tn, x) => (x > xN && tn > 0.12 ? belt : base(tn));
    }
    default:
      return (s, tn) => base(tn);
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

// ── canopy + kit dressers (built from the same primitives) ──────────────────
function addCanopy(E, C, body) {
  const H = body.hgt,
    L = body.len;
  if (body.canopy === 'NONE') {
    // open frame: rollcage hoops
    for (const x of [L * 0.25, -L * 0.05])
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
    E.box(L * 0.25 - 0.2, L * 0.25 + 0.2, -1.9, 1.9, H + 1.3, H + 1.55, C.frame, C.frameD);
    E.box(-L * 0.05 - 0.2, -L * 0.05 + 0.2, -1.9, 1.9, H + 1.3, H + 1.55, C.frame, C.frameD);
    return;
  }
  if (body.canopy === 'VISOR') {
    const x0 = L * 0.18,
      x1 = L * 0.52;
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
  const pods = body.canopy === 'TANDEM' ? [L * 0.34, -L * 0.02] : [L * 0.22];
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

// ── THE BODY: a complete procedural buggy from the genome ────────────────────
export function buildProcBuggy(C, spec) {
  const body = spec.body && spec.body.buggy;
  const faces = [];
  if (!body) return faces;
  const E = mkEmitter(faces);
  const painter = makePainter(C, body, body.len);
  // hull
  hullLoft(E, familyStations(body), body.sect, painter, C.hullT);
  // tucked belly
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
  let tag = 0;
  for (let i = 0; i < n2; i++) {
    const wx = n2 === 1 ? 0 : span - (2 * span * i) / (n2 - 1);
    for (const sgn of [-1, 1]) {
      E.wheelWell(C, wx, sgn * W.ty, W.r, W.r, W.hw);
      E.setWheelTag(tag++);
      E.wheel(C, wx, sgn * W.ty, W.r, W.r, W.hw);
      E.setWheelTag(null);
    }
  }
  // canopy + kit + standard fittings
  addCanopy(E, C, body);
  addKit(E, C, body);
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
  return faces;
}
