// rover.js — faux-3D pixel rover (model + sprite renderer). Shared by prototypes.
// Ported from buggy-modeler.html so surface-view drives the SAME locked vehicle.
// Single source of truth for the traversal vehicle; modeler keeps its own inline
// copy for now (tuning sandbox). Keep in sync when the locked model changes.

const PRESETS = {
  ALLIANCE: {
    hull: [216, 220, 226],
    accent: [46, 98, 164],
    trim: [26, 54, 96],
    metal: [96, 102, 112],
    metalD: [50, 54, 62],
    glass: [120, 182, 212],
    tire: [30, 30, 34],
    hub: [142, 146, 152],
    rim: [92, 96, 102],
    frame: [122, 128, 138],
    frameD: [54, 58, 66],
    light: [255, 236, 170],
  },
  DESERT: {
    hull: [198, 180, 140],
    accent: [128, 100, 62],
    trim: [74, 58, 38],
    metal: [120, 116, 104],
    metalD: [60, 58, 50],
    glass: [150, 176, 150],
    tire: [30, 28, 26],
    hub: [150, 142, 120],
    rim: [100, 94, 76],
    frame: [120, 112, 92],
    frameD: [60, 56, 44],
    light: [255, 236, 170],
  },
  SPECTRE: {
    hull: [60, 62, 70],
    accent: [150, 42, 42],
    trim: [30, 30, 36],
    metal: [96, 98, 104],
    metalD: [44, 46, 52],
    glass: [200, 90, 90],
    tire: [26, 26, 30],
    hub: [120, 120, 126],
    rim: [80, 80, 86],
    frame: [80, 82, 90],
    frameD: [40, 42, 48],
    light: [255, 200, 150],
  },
  CERBERUS: {
    hull: [224, 226, 230],
    accent: [214, 138, 40],
    trim: [96, 62, 18],
    metal: [110, 112, 118],
    metalD: [54, 56, 62],
    glass: [240, 150, 70],
    tire: [28, 28, 30],
    hub: [140, 144, 150],
    rim: [92, 96, 102],
    frame: [120, 124, 132],
    frameD: [54, 58, 66],
    light: [255, 236, 170],
  },
};

// wheel layout (model units) so the physics layer can place/sample each wheel.
export const ROVER = { WX: [8, 0, -8], TY: 6.0, R: 2.7, CZ: 2.7, EXT: 13.0 };

export function makePalette(themeName = 'ALLIANCE') {
  const THEME = { ...PRESETS[themeName] };
  const C = {};
  C.hullT = THEME.hull;
  C.hullB = THEME.accent;
  C.hullD = THEME.trim;
  C.gun = THEME.metal;
  C.gunD = THEME.metalD;
  C.glass = THEME.glass;
  C.tire = THEME.tire;
  C.tireD = [(THEME.tire[0] * 0.6) | 0, (THEME.tire[1] * 0.6) | 0, (THEME.tire[2] * 0.6) | 0];
  C.rim = [120, 124, 130];
  C.hub = [74, 76, 82];
  C.frame = THEME.frame;
  C.frameD = THEME.frameD;
  C.light = THEME.light;
  C.bodyT = THEME.hull;
  C.bodyS = THEME.accent;
  C.bodyD = THEME.trim;
  C.cage = THEME.frame;
  C.deck = THEME.accent;
  return C;
}

// build the face list. Each wheel's faces are tagged f.w = 0..5 for suspension.
export function buildRover(C) {
  const faces = [];
  let _wheelTag = null;
  function face(pts, base, n) {
    faces.push({ p: pts, b: base, n, w: _wheelTag });
  }
  function lerp3(a, b, t) {
    return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
  }
  // arbitrary quad with auto-computed outward normal (ref = interior point)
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
    face([c[3], c[7], c[6], c[2]], side, [0, 1, 0]);
    face([c[0], c[1], c[5], c[4]], side, [0, -1, 0]);
  }
  // cylinder with axle along Y (wheels): tread + caps
  function cyl(cx, cy0, cy1, cz, r, tread, cap, N) {
    N = N || 12;
    for (let i = 0; i < N; i++) {
      const a0 = (i / N) * Math.PI * 2,
        a1 = ((i + 1) / N) * Math.PI * 2;
      const x0 = cx + Math.cos(a0) * r,
        z0 = cz + Math.sin(a0) * r;
      const x1 = cx + Math.cos(a1) * r,
        z1 = cz + Math.sin(a1) * r;
      const am = (a0 + a1) / 2;
      face(
        [
          [x0, cy0, z0],
          [x1, cy0, z1],
          [x1, cy1, z1],
          [x0, cy1, z0],
        ],
        tread,
        [Math.cos(am), 0, Math.sin(am)],
      );
    }
    // caps (filled polys)
    const ring0 = [],
      ring1 = [];
    for (let i = 0; i < N; i++) {
      const a = (i / N) * Math.PI * 2;
      ring0.push([cx + Math.cos(a) * r, cy0, cz + Math.sin(a) * r]);
      ring1.push([cx + Math.cos(a) * r, cy1, cz + Math.sin(a) * r]);
    }
    face(ring1, cap, [0, 1, 0]);
    face(ring0.slice().reverse(), cap, [0, -1, 0]);
  }
  function diskY(cx, cy, cz, r, col, ny, N) {
    const ring = [];
    for (let i = 0; i < N; i++) {
      const a = (i / N) * Math.PI * 2;
      ring.push([cx + Math.cos(a) * r, cy, cz + Math.sin(a) * r]);
    }
    face(ring, col, [0, ny, 0]);
  }
  function wheel(cx, cyc, cz, r, halfW) {
    const y0 = cyc - halfW,
      y1 = cyc + halfW,
      N = 16,
      TAU = Math.PI * 2;
    // knobby tread: alternating dark blocks around the circumference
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
    // sidewall (dark) -> inset rim (grey) -> hub (dark center), nudged outward
    diskY(cx, y0, cz, r, C.tire, -1, N);
    diskY(cx, y0, cz, r, C.tire, 1, N);
    diskY(cx, y1, cz, r, C.tire, 1, N);
    diskY(cx, y1, cz, r, C.tire, -1, N);
    diskY(cx, y0 - 0.05, cz, r * 0.62, C.rim, -1, N);
    diskY(cx, y1 + 0.05, cz, r * 0.62, C.rim, 1, N);
    diskY(cx, y0 - 0.1, cz, r * 0.26, C.hub, -1, N);
    diskY(cx, y1 + 0.1, cz, r * 0.26, C.hub, 1, N);
  }
  // rounded fender arch over a wheel (curved top strip + outer skirt)
  // thin top fender lip over a wheel (hull-coloured strip + dark underside)
  function arch(cx, cyc, cz, r, halfW) {
    const Ra = r + 0.3,
      y0 = cyc - halfW - 0.12,
      y1 = cyc + halfW + 0.12,
      N = 7,
      a0 = 0.34,
      a1 = Math.PI - 0.34,
      REF = [cx, cyc, cz],
      yo = cyc > 0 ? y1 : y0;
    for (let k = 0; k < N; k++) {
      const aA = a0 + ((a1 - a0) * k) / N,
        aB = a0 + ((a1 - a0) * (k + 1)) / N;
      const xA = cx + Math.cos(aA) * Ra,
        zA = cz + Math.sin(aA) * Ra,
        xB = cx + Math.cos(aB) * Ra,
        zB = cz + Math.sin(aB) * Ra;
      quadN([xA, y0, zA], [xA, y1, zA], [xB, y1, zB], [xB, y0, zB], C.hullT, REF);
      const xAi = cx + Math.cos(aA) * (r + 0.02),
        zAi = cz + Math.sin(aA) * (r + 0.02),
        xBi = cx + Math.cos(aB) * (r + 0.02),
        zBi = cz + Math.sin(aB) * (r + 0.02);
      quadN([xA, yo, zA], [xB, yo, zB], [xBi, yo, zBi], [xAi, yo, zAi], C.hullD, REF);
    }
  }
  function ribPoints(x, cz, hw, hh, N) {
    const p = [],
      e = 0.82; // <1 -> rounded with a gently flattened top (armored hull)
    const sp = (v) => Math.sign(v) * Math.pow(Math.abs(v), e);
    for (let i = 0; i < N; i++) {
      const a = (i / N) * Math.PI * 2;
      const px = sp(Math.cos(a)) * hw;
      let pz = sp(Math.sin(a)) * hh;
      if (pz < 0) pz *= 0.7; // flatter underside
      p.push([x, px, cz + pz]);
    }
    return p;
  }
  function loft(rA, rB, cxz, topCol, botCol) {
    const N = rA.length;
    for (let i = 0; i < N; i++) {
      const j = (i + 1) % N;
      const avgZ = (rA[i][2] + rA[j][2] + rB[i][2] + rB[j][2]) / 4;
      const ref = [(rA[i][0] + rB[i][0]) / 2, 0, cxz];
      quadN(rA[i], rA[j], rB[j], rB[i], avgZ > cxz ? topCol : botCol, ref);
    }
  }
  function capRing(rib, col, nx) {
    face(rib.slice(), col, [nx, 0, 0]);
  }
  function lofted(stations, N, topCol, botCol, capCol) {
    let prev = null;
    for (const s of stations) {
      const rib = ribPoints(s[0], s[3], s[1], s[2], N);
      if (prev) loft(prev.rib, rib, (prev.s[3] + s[3]) / 2, topCol, botCol);
      prev = { rib, s };
    }
    const a = stations[0],
      b = stations[stations.length - 1];
    capRing(ribPoints(a[0], a[3], a[1], a[2], N), capCol, 1);
    capRing(ribPoints(b[0], b[3], b[1], b[2], N), capCol, -1);
  }
  // ════════════════════════════════════════════════════════════════════
  // MAKO-INSPIRED: rounded lofted hull, 6 wheels, bubble canopy, top cannon
  // ════════════════════════════════════════════════════════════════════
  // ── faceted armored hull: hard-edged 8-gon cross-section lofted along x ──
  function hullProfile(x, hw, z0, z1) {
    const zm = z0 + (z1 - z0) * 0.42,
      zt = z0 + (z1 - z0) * 0.78;
    const Wb = hw * 0.6,
      Wt = hw * 0.5,
      Ws = hw * 0.86;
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
  function hullLoft(stations, top, belt, bot, cap) {
    const M = 8;
    const rings = stations.map((st) => hullProfile(st[0], st[1], st[2], st[3]));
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
        const col = tn > 0.3 ? top : tn > 0.12 ? belt : bot;
        quadN(A[i], A[j], B[j], B[i], col, ref);
      }
    }
    face(rings[0], cap, [1, 0, 0]);
    face(rings[rings.length - 1].slice().reverse(), cap, [-1, 0, 0]);
  }
  // dark wheel-well arch hugging the wheel top (reads as a fendered arch)
  function wheelWell(cx, cyc, cz, r, halfW) {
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
  function buildBuggy() {
    faces.length = 0;
    const WX = [8.0, 0, -8.0],
      R = 2.7,
      CZ = 2.7,
      HW = 1.35,
      TY = 6.0;
    // ── smooth armored hull: low, wide, long ──
    lofted(
      [
        [13.0, 1.2, 1.0, 2.8],
        [11.0, 3.4, 1.9, 3.0],
        [8.0, 5.4, 2.3, 3.2],
        [3.0, 6.0, 2.5, 3.3],
        [-2.0, 6.0, 2.5, 3.3],
        [-7.0, 5.6, 2.3, 3.2],
        [-11.0, 3.4, 1.9, 3.0],
        [-13.0, 1.2, 1.0, 2.9],
      ],
      14,
      C.hullT,
      C.hullB,
      C.hullD,
      C.hullT,
    );
    // ── tucked belly ──
    box(-10, 10, -3.8, 3.8, 0.8, 1.7, C.hullD, C.frameD);
    // ── dark wheel wells (arches) ──
    for (const wx of WX) for (const sgn of [-1, 1]) wheelWell(wx, sgn * TY, CZ, R, HW);
    // ── roof equipment deck + sensor mast cluster (no weapon) ──
    box(-3.6, 1.6, -2.2, 2.2, 5.5, 5.9, C.gun, C.gunD);
    box(-3.6, 1.6, -2.35, -2.05, 5.4, 5.85, C.frameD, C.frameD);
    box(-3.6, 1.6, 2.05, 2.35, 5.4, 5.85, C.frameD, C.frameD);
    // LIDAR sensor dome
    lofted(
      [
        [-1.4, 0.9, 0.4, 5.85],
        [-0.2, 1.1, 0.7, 5.95],
        [1.0, 0.9, 0.4, 5.85],
      ],
      10,
      C.frame,
      C.frameD,
      C.frameD,
    );
    // antenna masts + comms panel
    box(-3.3, -3.0, 1.3, 1.7, 5.85, 7.6, C.frameD, C.frameD);
    box(-3.3, -3.0, -1.7, -1.3, 5.85, 7.0, C.frameD, C.frameD);
    box(0.8, 1.5, -1.9, 1.9, 5.9, 6.4, C.gunD, C.frameD);
    // ── rear roof cargo rack + crates ──
    box(-9.6, -4.6, -2.7, 2.7, 4.95, 5.18, C.frameD, C.frameD);
    box(-9.0, -7.0, -2.1, -0.2, 5.18, 6.0, C.gun, C.gunD);
    box(-6.8, -5.0, 0.2, 2.1, 5.18, 5.85, C.gun, C.gunD);
    box(-9.0, -7.2, 0.4, 2.0, 5.18, 5.6, C.gunD, C.frameD);
    // ── side access hatches + vents (both sides) ──
    for (const sgn of [-1, 1]) {
      const ys = sgn > 0 ? [5.3, 5.75] : [-5.75, -5.3];
      box(2.4, 5.2, ys[0], ys[1], 3.1, 4.0, C.hullD, C.frameD);
      box(-1.4, 1.0, ys[0], ys[1], 3.0, 3.9, C.hullD, C.frameD);
      for (let v = 0; v < 3; v++)
        box(-4.4 + v * 0.8, -3.9 + v * 0.8, ys[0] + 0.05, ys[1], 3.0, 3.7, C.frameD, C.frameD);
    }
    // ── front light bar ──
    box(7.6, 8.4, -3.0, 3.0, 4.35, 4.62, C.frameD, C.frameD);
    for (let l = -1; l <= 1; l++)
      box(7.7, 8.3, l * 1.7 - 0.6, l * 1.7 + 0.6, 4.4, 4.6, C.light, C.light);
    // ── tow hooks front + rear ──
    box(12.6, 13.2, -1.4, -0.9, 2.3, 2.8, C.frameD, C.frameD);
    box(12.6, 13.2, 0.9, 1.4, 2.3, 2.8, C.frameD, C.frameD);
    box(-13.4, -13.0, -1.2, 1.2, 2.4, 2.9, C.frameD, C.frameD);
    // ── glacis headlights + front sensor ──
    box(11.4, 12.2, -2.4, -1.3, 2.9, 3.6, C.light, C.light);
    box(11.4, 12.2, 1.3, 2.4, 2.9, 3.6, C.light, C.light);
    box(12.4, 13.0, -0.6, 0.6, 2.7, 3.2, C.gunD, C.gunD);
    // ── top seam + rear thrusters ──
    box(-7.0, -6.7, -3.0, 3.0, 4.6, 5.2, C.frameD, C.frameD);
    for (let i = -1; i <= 1; i++)
      box(-13.2, -12.6, i * 1.6 - 0.6, i * 1.6 + 0.6, 2.5, 3.6, C.gunD, C.frameD);
    // ── FRONT: equipment housing (window removed) + sensor pods + mast + grille + winch ──
    box(3.8, 7.6, -2.5, 2.5, 4.3, 5.0, C.gun, C.gunD);
    box(3.8, 7.6, -2.5, -2.2, 4.2, 4.95, C.frameD, C.frameD);
    box(3.8, 7.6, 2.2, 2.5, 4.2, 4.95, C.frameD, C.frameD);
    box(5.4, 7.0, -1.7, -0.5, 5.0, 5.5, C.frame, C.frameD);
    box(5.4, 7.0, 0.5, 1.7, 5.0, 5.5, C.frame, C.frameD);
    box(6.0, 6.4, -0.2, 0.2, 5.0, 6.5, C.frameD, C.frameD);
    box(8.8, 10.4, -1.2, 1.2, 3.3, 4.1, C.frameD, C.frameD);
    box(10.8, 12.4, -0.6, 0.6, 3.1, 3.7, C.gun, C.gunD);
    // ── TOP: solar panels + comms dish ──
    box(-2.0, 1.6, -2.4, -0.7, 5.5, 5.62, C.hullB, C.hullD);
    box(-2.0, 1.6, 0.7, 2.4, 5.5, 5.62, C.hullB, C.hullD);
    box(-0.4, 0.4, -0.4, 0.4, 5.9, 6.6, C.frameD, C.frameD);
    box(-1.0, 1.2, -0.9, 0.9, 6.5, 6.66, C.frame, C.frameD);
    // ── SIDES: fuel cells, equipment boxes, ladder (both sides, in the gaps between wheels) ──
    for (const sgn of [-1, 1]) {
      const y0 = sgn > 0 ? 5.4 : -5.95,
        y1 = sgn > 0 ? 5.95 : -5.4;
      box(3.3, 4.9, y0, y1, 2.4, 3.7, C.gun, C.gunD);
      box(-4.9, -3.3, y0, y1, 2.5, 3.9, C.frameD, C.frameD);
      for (let r2 = 0; r2 < 3; r2++)
        box(4.0, 4.5, y0, y1, 2.5 + r2 * 0.5, 2.64 + r2 * 0.5, C.frameD, C.frameD);
    }
    // ── REAR: cargo container + antennae ──
    box(-12.4, -9.4, -2.5, 2.5, 3.4, 4.9, C.gun, C.gunD);
    box(-12.4, -9.4, -2.5, -2.2, 3.3, 4.85, C.frameD, C.frameD);
    box(-12.4, -9.4, 2.2, 2.5, 3.3, 4.85, C.frameD, C.frameD);
    box(-12.0, -9.8, -1.0, 1.0, 4.3, 4.45, C.frameD, C.frameD);
    box(-9.3, -8.9, 2.2, 2.5, 4.9, 7.0, C.frameD, C.frameD);
    box(-9.3, -8.9, -2.5, -2.2, 4.9, 6.6, C.frameD, C.frameD);
    // ── 6 wheels (tagged for suspension) ──
    let _wi = 0;
    for (const wx of WX) {
      _wheelTag = _wi++;
      wheel(wx, -TY, CZ, R, HW);
      _wheelTag = _wi++;
      wheel(wx, TY, CZ, R, HW);
    }
    _wheelTag = null;
  }
  buildBuggy();
  return faces;
}

function rampColor(base, t) {
  const b = 0.4 + 0.62 * t;
  const warm = (t - 0.5) * 2;
  const r = base[0] * b + warm * 16;
  const g = base[1] * b + warm * 7;
  const bl = base[2] * b - warm * 12 + (1 - t) * 10;
  const cl = (v) => (v < 0 ? 0 : v > 255 ? 255 : v | 0);
  return [cl(r), cl(g), cl(bl)];
}

// Render the rover into an offscreen buffer `buf` (transparent, low-res, 1:1
// with the game frame). Pose: heading (yaw), pitch (nose up+), roll (left up+),
// per-wheel suspension susp[6] (model-z offset). No ground shadow (caller draws it).
const TILT = 0.92;

// Rotate a model-space vector through the rover's current pose (pitch->roll->heading).
// Used to glue light emitters to their exact positions on the body and to test which
// way a lamp faces relative to the camera.
export function roverRotate(o, x, y, z) {
  const ch = Math.cos(o.heading),
    sh = Math.sin(o.heading);
  const pitch = o.pitch || 0,
    roll = o.roll || 0;
  const cp = Math.cos(pitch),
    sp = Math.sin(pitch),
    cr = Math.cos(roll),
    sr = Math.sin(roll);
  let nx = x * cp - z * sp,
    nz = x * sp + z * cp;
  let ny = y * cr - nz * sr;
  nz = y * sr + nz * cr;
  return [nx * ch - ny * sh, nx * sh + ny * ch, nz];
}

// Planar cast shadow: project every vertex onto the ground (z=0) along the sun ray,
// fill each face opaque into `sg` so overlaps merge into one solid silhouette. The
// caller blits the buffer with the desired alpha. Origin (o.ox,o.oy) = wheel contact.
export function renderRoverShadow(sg, faces, o) {
  const ct = Math.cos(TILT);
  const ch = Math.cos(o.heading),
    sh = Math.sin(o.heading);
  const pitch = o.pitch || 0,
    roll = o.roll || 0;
  const cp = Math.cos(pitch),
    sp = Math.sin(pitch),
    cr = Math.cos(roll),
    sr = Math.sin(roll);
  const susp = o.susp || null;
  const SC = o.scale,
    ox = o.ox,
    oy = o.oy;
  const L = o.sunDir;
  const Lz = Math.max(0.32, L[2]); // clamp so low-sun shadows stay finite
  const shx = -L[0] / Lz,
    shy = -L[1] / Lz; // ground offset per unit of height
  const rot = (x, y, z) => {
    let nx = x * cp - z * sp,
      nz = x * sp + z * cp;
    let ny = y * cr - nz * sr;
    nz = y * sr + nz * cr;
    return [nx * ch - ny * sh, nx * sh + ny * ch, nz];
  };
  sg.fillStyle = o.color || '#000';
  for (const f of faces) {
    const dz = susp && f.w != null ? susp[f.w] : 0;
    const P = f.p;
    sg.beginPath();
    for (let i = 0; i < P.length; i++) {
      const R = rot(P[i][0], P[i][1], P[i][2] + dz);
      const gx = R[0] + shx * R[2],
        gy = R[1] + shy * R[2];
      const sx = ox + gx * SC,
        sy = oy + gy * ct * SC;
      if (i === 0) sg.moveTo(sx, sy);
      else sg.lineTo(sx, sy);
    }
    sg.closePath();
    sg.fill();
  }
}

export function renderRoverSprite(buf, faces, C, o) {
  const g = buf.getContext('2d');
  const bw = buf.width,
    bh = buf.height;
  const ct = Math.cos(TILT),
    st = Math.sin(TILT);
  const ch = Math.cos(o.heading),
    sh = Math.sin(o.heading);
  const pitch = o.pitch || 0,
    roll = o.roll || 0;
  const cp = Math.cos(pitch),
    sp = Math.sin(pitch),
    cr = Math.cos(roll),
    sr = Math.sin(roll);
  const susp = o.susp || null;
  const sa = ((o.sun ?? 50) * Math.PI) / 180;
  const sun = [Math.cos(sa) * 0.6, Math.sin(sa) * 0.6, 0.62];
  const sl = Math.hypot(sun[0], sun[1], sun[2]);
  sun[0] /= sl;
  sun[1] /= sl;
  sun[2] /= sl;
  const BANDS = Math.max(2, o.bands || 4);
  const SC = o.scale,
    CX = bw / 2,
    CY = o.anchorY != null ? o.anchorY : bh * 0.6;

  // rotate a vector through pitch (x,z) -> roll (y,z) -> heading (x,y)
  const rot = (x, y, z) => {
    let nx = x * cp - z * sp,
      nz = x * sp + z * cp;
    let ny = y * cr - nz * sr;
    nz = y * sr + nz * cr;
    const rx = nx * ch - ny * sh,
      ry = nx * sh + ny * ch;
    return [rx, ry, nz];
  };

  const draw = [];
  const pal = [],
    palSeen = new Set();
  const addPal = (c) => {
    const k = (c[0] << 16) | (c[1] << 8) | c[2];
    if (!palSeen.has(k)) {
      palSeen.add(k);
      pal.push(c);
    }
  };
  for (const f of faces) {
    const N = rot(f.n[0], f.n[1], f.n[2]);
    if (N[1] * ct + N[2] * st < -0.03) continue;
    const lit = Math.max(0, N[0] * sun[0] + N[1] * sun[1] + N[2] * sun[2]);
    let idx = Math.floor(lit * (BANDS - 1));
    if (idx >= BANDS - 1) idx = BANDS - 1;
    const cA = rampColor(f.b, idx / (BANDS - 1));
    addPal(cA);
    const style = `rgb(${cA[0]},${cA[1]},${cA[2]})`;
    const dz = susp && f.w != null ? susp[f.w] : 0;
    let dep = 0;
    const scr = [];
    for (const p of f.p) {
      const R3 = rot(p[0], p[1], p[2] + dz);
      dep += R3[1] * ct + R3[2] * st;
      scr.push([CX + R3[0] * SC, CY + (R3[1] * ct - R3[2] * st) * SC]);
    }
    draw.push({ dep: dep / f.p.length, style, scr });
  }
  draw.sort((a, b) => a.dep - b.dep);

  g.clearRect(0, 0, bw, bh);
  g.lineWidth = 0.6;
  for (const d of draw) {
    g.fillStyle = d.style;
    g.strokeStyle = d.style;
    g.beginPath();
    g.moveTo(d.scr[0][0], d.scr[0][1]);
    for (let i = 1; i < d.scr.length; i++) g.lineTo(d.scr[i][0], d.scr[i][1]);
    g.closePath();
    g.fill();
    g.stroke();
  }

  const id = g.getImageData(0, 0, bw, bh),
    a = id.data,
    n = bw * bh,
    al = new Uint8Array(n);
  let ymin = bh,
    ymax = 0;
  for (let q = 0; q < n; q++) {
    if (a[q * 4 + 3] >= 128) {
      al[q] = 1;
      a[q * 4 + 3] = 255;
      const yy = (q / bw) | 0;
      if (yy < ymin) ymin = yy;
      if (yy > ymax) ymax = yy;
    } else a[q * 4 + 3] = 0;
  }
  const sp2 = new Uint8ClampedArray(a);
  const LINE = [38, 40, 52],
    HL = [232, 234, 230],
    TH = 68;
  const lum = (i) => sp2[i] * 0.3 + sp2[i + 1] * 0.59 + sp2[i + 2] * 0.11;
  const ink = (i) => {
    a[i] = LINE[0];
    a[i + 1] = LINE[1];
    a[i + 2] = LINE[2];
  };
  const lite = (i) => {
    a[i] = HL[0];
    a[i + 1] = HL[1];
    a[i + 2] = HL[2];
  };
  const md3 = (k, j) =>
    Math.max(
      Math.abs(sp2[k] - sp2[j]),
      Math.abs(sp2[k + 1] - sp2[j + 1]),
      Math.abs(sp2[k + 2] - sp2[j + 2]),
    );
  for (let y = 0; y < bh; y++)
    for (let x = 0; x < bw; x++) {
      const q = y * bw + x;
      if (!al[q]) continue;
      const k = q * 4;
      if (x < bw - 1 && al[q + 1]) {
        const j = (q + 1) * 4;
        if (md3(k, j) > TH) ink(lum(k) <= lum(j) ? k : j);
      }
      if (y < bh - 1 && al[q + bw]) {
        const j = (q + bw) * 4;
        if (md3(k, j) > TH) {
          const dk = lum(k) <= lum(j) ? k : j,
            lt = dk === k ? j : k;
          ink(dk);
          if (lum(lt) > 150) lite(lt);
        }
      }
    }
  const yr = ymax > ymin ? ymax - ymin : 1;
  for (let y = 0; y < bh; y++)
    for (let x = 0; x < bw; x++) {
      const q = y * bw + x;
      if (!al[q]) continue;
      const t = (y - ymin) / yr;
      if (t <= 0.5) continue;
      const f = 1 - 0.14 * ((t - 0.5) / 0.5);
      const k = q * 4;
      a[k] *= f;
      a[k + 1] *= f;
      a[k + 2] *= f;
    }
  const DK = [18, 19, 30];
  for (let y = 0; y < bh; y++)
    for (let x = 0; x < bw; x++) {
      const q = y * bw + x;
      if (!al[q]) continue;
      const top = y === 0 || !al[q - bw],
        bot = y === bh - 1 || !al[q + bw],
        le = x === 0 || !al[q - 1],
        re = x === bw - 1 || !al[q + 1];
      if (!(top || bot || le || re)) continue;
      const k = q * 4;
      if (top && !bot && lum(k) > 142) {
        a[k] = HL[0];
        a[k + 1] = HL[1];
        a[k + 2] = HL[2];
      } else {
        a[k] = DK[0];
        a[k + 1] = DK[1];
        a[k + 2] = DK[2];
      }
    }
  addPal(DK);
  addPal(LINE);
  addPal(HL);
  const PN = pal.length;
  for (let q = 0; q < n; q++) {
    if (!al[q]) continue;
    const k = q * 4,
      r = a[k],
      gg = a[k + 1],
      bl = a[k + 2];
    let bi = 0,
      bd = 1e9;
    for (let pi = 0; pi < PN; pi++) {
      const c = pal[pi],
        dr = r - c[0],
        dg = gg - c[1],
        db = bl - c[2],
        d = dr * dr + dg * dg + db * db;
      if (d < bd) {
        bd = d;
        bi = pi;
      }
    }
    const c = pal[bi];
    a[k] = c[0];
    a[k + 1] = c[1];
    a[k + 2] = c[2];
  }
  g.putImageData(id, 0, 0);
}

// ── WALKER v2: a true transformer ──
// The model is PARAMETRIC over the morph: every part is a box keyed in two layouts -- FOLDED
// (a compact vehicle block: torso lying as the hull, legs tucked under the chassis, arms as side
// skirts, head retracted into a cockpit) and DEPLOYED (the standing mech). Each part unfolds in
// its own staggered window, so the transformation reads as a mechanical SEQUENCE: chassis rises,
// legs extend and plant, pauldrons + arms swing out, then the head emerges and the antenna locks.
// Reverse morph plays the fold-up. pose: { phase, mov (0..1 stride fade), m (0..1 morph) }.
export function buildWalker(C, pose) {
  const faces = [];
  function face(pts, base, n) {
    faces.push({ p: pts, b: base, n, w: null });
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
    face([c[3], c[7], c[6], c[2]], side, [0, 1, 0]);
    face([c[0], c[1], c[5], c[4]], side, [0, -1, 0]);
  }
  const m = pose.m == null ? 1 : pose.m;
  // per-part unfold window: 0 before a, 1 after b, smoothstepped between
  const W = (a, b) => {
    let t = (m - a) / (b - a);
    if (t < 0) t = 0;
    else if (t > 1) t = 1;
    return t * t * (3 - 2 * t);
  };
  const L = (a, b, t) => a + (b - a) * t;
  // a part: box lerped between its folded bounds F and deployed bounds D by its window w
  function part(F, D, w, top, side, bot) {
    box(L(F[0], D[0], w), L(F[1], D[1], w), L(F[2], D[2], w), L(F[3], D[3], w), L(F[4], D[4], w), L(F[5], D[5], w), top, side, bot);
  }
  // bounds of a chunky limb segment between two joints
  function segB(a, b, th) {
    return [
      Math.min(a[0], b[0]) - th / 2,
      Math.max(a[0], b[0]) + th / 2,
      Math.min(a[1], b[1]) - th / 2,
      Math.max(a[1], b[1]) + th / 2,
      Math.min(a[2], b[2]),
      Math.max(a[2], b[2]) + th * 0.35,
    ];
  }
  const ph = pose.phase || 0;
  // the gait only fades in once the legs have locked (the bot finishes transforming, THEN strides)
  const gm = W(0.85, 1) * (pose.mov || 0);
  const bob = Math.abs(Math.sin(ph)) * 0.6 * gm;

  // ── unfold windows (the choreography) ──
  const wTorso = W(0.05, 0.5); // chassis rises first
  const wPack = W(0.1, 0.55);
  const wLegs = W(0.2, 0.62); // legs extend + plant
  const wPad = W(0.45, 0.8); // pauldrons slide out
  const wArms = W(0.5, 0.85); // arms swing down from the skirts
  const wChest = W(0.3, 0.7);
  const wHead = W(0.62, 0.95); // head emerges last

  // ── LEGS: bulky thigh / knee cap / armoured shin / big two-block feet ──
  const STR = 4.4 * gm;
  for (const side of [1, -1]) {
    const phl = ph + (side > 0 ? 0 : Math.PI);
    const hip = [0, side * 2.1, 7.6 + bob];
    const fx = Math.cos(phl) * STR;
    const lift = Math.max(0, Math.sin(phl)) * 2.2 * gm;
    const knee = [fx * 0.45 + 1.2, side * 2.3, L(4.4, 4.9, gm) + lift * 0.5];
    const ankle = [fx, side * 2.4, lift + 0.9];
    // folded: legs tucked flat under the chassis (thigh rear, shin mid, foot at the front axle)
    const yF = side;
    part([-8.5, -2, yF * 1 - 1.3, yF * 3 + 1.3 - 2 * yF, 0.9, 3.1], segB(hip, knee, 2.6), wLegs, C.frame, C.frameD);
    part([-2.5, 4.5, yF * 1 - 1.2, yF * 3 + 1.2 - 2 * yF, 0.9, 2.8], segB(knee, ankle, 2.1), wLegs, C.frame, C.frameD);
    // knee armour cap (accent)
    const kc = segB(knee, knee, 1.4);
    part([-3.4, -1.6, yF * 2 - 1, yF * 2 + 1, 2.6, 3.6], [kc[0] + 0.9, kc[1] + 1.5, kc[2], kc[3], kc[4] + 0.4, kc[5] + 1.2], wLegs, C.hullB, C.hullD);
    // foot: heel block + toe block (big, plants hard)
    part([5, 8.6, yF * 1.1 - 1.2, yF * 3.1 + 1.2 - 2.2 * yF, 0, 2.1], [ankle[0] - 2.0, ankle[0] + 1.0, ankle[1] - 1.6, ankle[1] + 1.6, ankle[2] - 0.9, ankle[2] + 1.0], wLegs, C.gun, C.gunD);
    part([8.4, 10.6, yF * 1.2 - 1.1, yF * 3 + 1.1 - 1.8 * yF, 0, 1.7], [ankle[0] + 0.8, ankle[0] + 3.2, ankle[1] - 1.4, ankle[1] + 1.4, ankle[2] - 0.9, ankle[2] + 0.6], wLegs, C.gun, C.gunD);
  }

  // ── TORSO: pelvis + waist joint + broad chest, lying flat as the hull when folded ──
  part([-11, -2, -4.5, 4.5, 1.5, 5.5], [-2.0, 2.0, -2.5, 2.5, 7.0 + bob, 9.2 + bob], wTorso, C.hullT, C.gun, C.gunD); // pelvis
  part([-2.5, 0.5, -3.5, 3.5, 1.8, 5.2], [-1.5, 1.5, -2.0, 2.0, 9.0 + bob, 9.9 + bob], wTorso, C.frameD, C.frameD); // waist joint (dark seam)
  part([-2, 10, -5, 5, 1.5, 6.2], [-2.7, 3.0, -3.4, 3.4, 9.7 + bob, 13.6 + bob], wTorso, C.hullT, C.hullT, C.gunD); // chest block
  part([9, 11.6, -3, 3, 2, 5.2], [2.8, 3.7, -2.5, 2.5, 10.4 + bob, 12.9 + bob], wChest, C.hullB, C.hullD); // chest plate (forward armour)
  part([8.2, 9.4, -3.4, 3.4, 5.6, 6.4], [-1.8, 2.4, -3.5, 3.5, 13.2 + bob, 13.9 + bob], wChest, C.gunD, C.gunD); // collar vent (dark seam)

  // ── BACKPACK + twin thrusters ──
  part([-13, -10.4, -3.6, 3.6, 2, 6], [-4.3, -2.5, -2.8, 2.8, 9.9 + bob, 13.2 + bob], wPack, C.gun, C.gunD);
  part([-13.2, -11.8, -3.2, -1.4, 4.6, 6.2], [-4.5, -3.3, -2.3, -0.9, 13.0 + bob, 14.6 + bob], wPack, C.gunD, C.frameD);
  part([-13.2, -11.8, 1.4, 3.2, 4.6, 6.2], [-4.5, -3.3, 0.9, 2.3, 13.0 + bob, 14.6 + bob], wPack, C.gunD, C.frameD);

  // ── PAULDRONS: layered shoulder armour (outer accent slab over an inner dark mount) ──
  for (const side of [1, -1]) {
    const yo = side;
    part([-6, 2, yo * 4.5 - 0.4 + 0.4 * yo, yo * 6 + 0.4 - 0.4 * yo, 1.5, 4], [-2.0, 2.4, yo * 3.4 - 0.5 + 0.5 * yo, yo * 5.4 + 0.5 - 0.5 * yo, 12.1 + bob, 14.6 + bob], wPad, C.hullB, C.hullD);
    part([-5, 1, yo * 4.3, yo * 5.6, 2, 3.4], [-1.2, 1.6, yo * 3.2, yo * 4.6, 11.4 + bob, 12.4 + bob], wPad, C.frameD, C.frameD);
  }

  // ── ARMS: shoulder joint -> bulky upper arm -> OVERSIZED forearm -> heavy fist ──
  for (const side of [1, -1]) {
    const pha = ph + (side > 0 ? Math.PI : 0);
    const sw = Math.cos(pha) * 1.7 * gm;
    const yA = side * 4.35;
    const sh = [0.2, yA, 12.2 + bob];
    const elb = [sw * 0.5, yA, 9.6 + bob];
    const wrist = [sw, yA, 6.8 + bob];
    const yF = side;
    part([-1, 4, yF * 4.6 - 0.9 + 0.9 * yF, yF * 6.2 + 0.9 - 0.9 * yF, 1.8, 3.8], segB(sh, elb, 1.9), wArms, C.frame, C.frameD);
    part([4, 9.4, yF * 4.6 - 1.1 + 1.1 * yF, yF * 6.2 + 1.1 - 1.1 * yF, 1.6, 4.0], segB(elb, wrist, 2.7), wArms, C.gun, C.gunD); // bulky forearm
    part([9.2, 11.2, yF * 4.7 - 0.9 + 0.9 * yF, yF * 6 + 0.9 - 0.9 * yF, 1.8, 3.6], [wrist[0] - 1.1, wrist[0] + 1.2, wrist[1] - 1.2, wrist[1] + 1.2, wrist[2] - 1.7, wrist[2] + 0.1], wArms, C.gunD, C.frameD); // fist
  }

  // ── HEAD: emerges from the chest; brow plate, visor, antenna ──
  part([3, 7.4, -2.1, 2.1, 5.0, 7.2], [-1.2, 1.7, -1.55, 1.55, 13.8 + bob, 16.3 + bob], wHead, C.hullT, C.gun, C.gunD);
  part([6.8, 7.6, -1.6, 1.6, 5.6, 6.6], [1.55, 1.95, -1.15, 1.15, 14.5 + bob, 15.6 + bob], wHead, C.glass, C.glass); // visor
  part([5.5, 7.8, -1.9, 1.9, 6.9, 7.5], [0.4, 2.0, -1.5, 1.5, 16.0 + bob, 16.7 + bob], wHead, C.hullB, C.hullD); // brow plate
  part([4, 5, -0.35, 0.35, 7.0, 7.6], [-0.45, 0.45, -0.3, 0.3, 16.3 + bob, L(16.9, 18.2, W(0.9, 1)) + bob], wHead, C.gunD, C.gunD); // antenna locks last

  // uniform scale: the bot stands a full head over the buggy's length
  const K = 1.25;
  for (const f of faces) f.p = f.p.map((p) => [p[0] * K, p[1] * K, p[2] * K]);
  return faces;
}
