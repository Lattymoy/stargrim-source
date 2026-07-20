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
  function _lerp3(a, b, t) {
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
    // NORMALIZE flipped bounds (sy() callers on the -y side): the face
    // normals below are hardcoded for sorted bounds -- flipped input gave
    // the -y side inward-pointing normals, so its outer faces CULLED from
    // outside views (Mac's missing fin backs) and lit wrong.
    if (x0 > x1) {
      const t = x0;
      x0 = x1;
      x1 = t;
    }
    if (y0 > y1) {
      const t = y0;
      y0 = y1;
      y1 = t;
    }
    if (z0 > z1) {
      const t = z0;
      z0 = z1;
      z1 = t;
    }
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
  function _cyl(cx, cy0, cy1, cz, r, tread, cap, N) {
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
  function _arch(cx, cyc, cz, r, halfW) {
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
  function _hullLoft(stations, top, belt, bot, cap) {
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
let _zb = null; // renderRoverSprite's reusable per-pixel depth buffer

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
  const nx = x * cp - z * sp;
  let nz = x * sp + z * cp;
  const ny = y * cr - nz * sr;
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
    const nx = x * cp - z * sp;
    let nz = x * sp + z * cp;
    const ny = y * cr - nz * sr;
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
    const nx = x * cp - z * sp;
    let nz = x * sp + z * cp;
    const ny = y * cr - nz * sr;
    nz = y * sr + nz * cr;
    const rx = nx * ch - ny * sh,
      ry = nx * sh + ny * ch;
    return [rx, ry, nz];
  };

  // ── per-pixel z-buffered scanline fill (replaces the mean-depth painter
  // sort). The painter misordered genuinely-separated faces whose depth
  // MEANS crossed under rotation — small proud details popped against big
  // plates (audit: test-harness/capture/morph-occlusion-audit.mjs, 22k /
  // 22k / 58k misordered px per form across a 5-degree sweep, every heading
  // affected). Faces rasterize in emission order; the z-test epsilon keeps
  // the locked 1/128-bucket tiebreak: later-emitted wins EXACT coplanar
  // ties, details over base. Lighting, banding, and the whole post-pass
  // below are unchanged. ──
  const n = bw * bh;
  if (!_zb || _zb.length !== n) _zb = new Float32Array(n);
  _zb.fill(-1e9);
  const id = g.createImageData(bw, bh);
  const a = id.data;
  const pal = [],
    palSeen = new Set();
  const addPal = (c) => {
    const k = (c[0] << 16) | (c[1] << 8) | c[2];
    if (!palSeen.has(k)) {
      palSeen.add(k);
      pal.push(c);
    }
  };
  const ZEPS = 1 / 128;
  for (const f of faces) {
    const N = rot(f.n[0], f.n[1], f.n[2]);
    if (N[1] * ct + N[2] * st < -0.03) continue;
    const lit = Math.max(0, N[0] * sun[0] + N[1] * sun[1] + N[2] * sun[2]);
    let idx = Math.floor(lit * (BANDS - 1));
    if (idx >= BANDS - 1) idx = BANDS - 1;
    const cA = rampColor(f.b, idx / (BANDS - 1));
    addPal(cA);
    const dz = susp && f.w != null ? susp[f.w] : 0;
    const scr = [],
      pd = [];
    let mDep = 0,
      bx0 = 1e9,
      bx1 = -1e9,
      by0 = 1e9,
      by1 = -1e9;
    for (const p of f.p) {
      const R3 = rot(p[0], p[1], p[2] + dz);
      const d = R3[1] * ct + R3[2] * st;
      mDep += d;
      pd.push(d);
      const sx = CX + R3[0] * SC,
        sy = CY + (R3[1] * ct - R3[2] * st) * SC;
      scr.push([sx, sy]);
      if (sx < bx0) bx0 = sx;
      if (sx > bx1) bx1 = sx;
      if (sy < by0) by0 = sy;
      if (sy > by1) by1 = sy;
    }
    mDep /= f.p.length;
    // sub-pixel faces (studs, tips): plot the centroid so they survive the
    // hard-coverage raster the way the old stroke kept them alive
    if (bx1 - bx0 < 1.4 && by1 - by0 < 1.4) {
      const x = ((bx0 + bx1) * 0.5) | 0,
        y = ((by0 + by1) * 0.5) | 0;
      if (x >= 0 && x < bw && y >= 0 && y < bh) {
        const qi = y * bw + x;
        if (mDep >= _zb[qi] - ZEPS) {
          if (mDep > _zb[qi]) _zb[qi] = mDep;
          const k = qi * 4;
          a[k] = cA[0];
          a[k + 1] = cA[1];
          a[k + 2] = cA[2];
          a[k + 3] = 255;
        }
      }
      continue;
    }
    for (let t = 1; t < scr.length - 1; t++) {
      const p0 = scr[0];
      let p1 = scr[t],
        p2 = scr[t + 1];
      const d0 = pd[0];
      let d1 = pd[t],
        d2 = pd[t + 1];
      let area = (p1[0] - p0[0]) * (p2[1] - p0[1]) - (p1[1] - p0[1]) * (p2[0] - p0[0]);
      if (area < 0) {
        const tp = p1;
        p1 = p2;
        p2 = tp;
        const td = d1;
        d1 = d2;
        d2 = td;
        area = -area;
      }
      if (area < 1e-6) continue;
      const inv = 1 / area;
      const x0 = Math.max(0, Math.floor(Math.min(p0[0], p1[0], p2[0])));
      const x1 = Math.min(bw - 1, Math.ceil(Math.max(p0[0], p1[0], p2[0])));
      const y0 = Math.max(0, Math.floor(Math.min(p0[1], p1[1], p2[1])));
      const y1 = Math.min(bh - 1, Math.ceil(Math.max(p0[1], p1[1], p2[1])));
      for (let y = y0; y <= y1; y++) {
        const cy2 = y + 0.5;
        for (let x = x0; x <= x1; x++) {
          const cx2 = x + 0.5;
          const w0 = (p2[0] - p1[0]) * (cy2 - p1[1]) - (p2[1] - p1[1]) * (cx2 - p1[0]);
          if (w0 < 0) continue;
          const w1 = (p0[0] - p2[0]) * (cy2 - p2[1]) - (p0[1] - p2[1]) * (cx2 - p2[0]);
          if (w1 < 0) continue;
          const w2 = area - w0 - w1;
          if (w2 < 0) continue;
          const qi = y * bw + x;
          const pz = (w0 * d0 + w1 * d1 + w2 * d2) * inv;
          if (pz < _zb[qi] - ZEPS) continue;
          if (pz > _zb[qi]) _zb[qi] = pz;
          const k = qi * 4;
          a[k] = cA[0];
          a[k + 1] = cA[1];
          a[k + 2] = cA[2];
          a[k + 3] = 255;
        }
      }
    }
  }
  const al = new Uint8Array(n);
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

// ── WALKER v3: the true transformer ──
// Every bot part has a DONOR PART on the real buggy: the folded keyframe reproduces the buggy's
// actual masses (lofted-hull blocks, belly, roof deck, equipment housing, LIDAR dome, side
// skirts, cargo rack, the three rear thrusters, and all SIX knobby wheels at their real
// positions) in the buggy's own colours -- so the swap from the real model is 1-to-1 and the
// transformation reads as THE BUGGY rearranging: hull sections stack into the torso, the cab
// housing rises into the head (the LIDAR dome becomes the brow), side skirts swing up into
// pauldrons, the cargo rack folds into the backpack, and the wheels migrate -- front pair to the
// HEELS, mid pair to the HIP hubs, rear pair to the SHOULDER hubs. Part colours lerp from donor
// to bot plating through each part's window.
// The bot itself is mecha-proportioned: a slim core (narrow pelvis, dark waist seam, tapered
// chest) carrying the bulk at the extremities (layered pauldrons, oversized forearms + fists,
// flared shins, big two-block feet). Limbs are ORIENTED segments between IK-SOLVED joints (two-
// bone law-of-cosines knees + elbows), so they genuinely bend and swing through the gait AND
// through the unfold. pose: { phase, mov, m }.
// live walker joints (model space, post-scale): the surface view hangs booster flares and ember
// jets off the ANIMATED feet + fists, so the fire rides the tuck/reach of the jump pose.
// two-bone IK in the sagittal (x,z) plane: hip/shoulder H -> target F; bend = +1 knee-forward,
// -1 elbow-back. Returns the mid joint. Optional `stretch` is the IK STRETCH LIMIT: the
// fraction of full reach (l1+l2) the chain may extend to before the target is pulled in.
// Omitted, it keeps the legacy near-full cap (l1+l2-0.02) -- the LEGS depend on riding
// 95-98% of reach at stride extremes (walk 5.3/5.57, sprint 6.3/6.45), so they pass nothing.
export function ik2(H, F, l1, l2, bend, stretch) {
  const dx = F[0] - H[0],
    dz = F[2] - H[2];
  let d = Math.hypot(dx, dz);
  const dMax = stretch ? (l1 + l2) * stretch : l1 + l2 - 0.02,
    dMin = Math.abs(l1 - l2) + 0.02;
  if (d > dMax) d = dMax;
  else if (d < dMin) d = dMin;
  const base = Math.atan2(dz, dx);
  let cosA = (l1 * l1 + d * d - l2 * l2) / (2 * l1 * d);
  if (cosA > 1) cosA = 1;
  else if (cosA < -1) cosA = -1;
  const A = Math.acos(cosA);
  const ang = base + bend * A;
  return [H[0] + Math.cos(ang) * l1, (H[1] + F[1]) / 2, H[2] + Math.sin(ang) * l1];
}
// ── refined-articulation IK additions (frame-detail arc) ──
// full-3D two-bone IK with a POLE VECTOR: the mid joint bends toward `pole` (any direction),
// not just the sagittal plane -- elbows can FLARE OUT through a wide horizontal swing, knees
// can track sideways in a stance. H/F world points, l1/l2 bone lengths, pole a direction
// hint (need not be normalized or perpendicular). Optional stretch as in ik2.
export function ik2Pole(H, F, l1, l2, pole, stretch) {
  const dx = F[0] - H[0],
    dy = F[1] - H[1],
    dz = F[2] - H[2];
  let d = Math.hypot(dx, dy, dz);
  const dMax = stretch ? (l1 + l2) * stretch : l1 + l2 - 0.02,
    dMin = Math.abs(l1 - l2) + 0.02;
  if (d > dMax) d = dMax;
  else if (d < dMin) d = dMin;
  const ux = dx / (d || 1e-4),
    uy = dy / (d || 1e-4),
    uz = dz / (d || 1e-4);
  // pole projected perpendicular to the chain axis = the bend plane's second basis
  const pd = pole[0] * ux + pole[1] * uy + pole[2] * uz;
  let px = pole[0] - pd * ux,
    py = pole[1] - pd * uy,
    pz = pole[2] - pd * uz;
  const pl = Math.hypot(px, py, pz) || 1e-4;
  px /= pl;
  py /= pl;
  pz /= pl;
  let cosA = (l1 * l1 + d * d - l2 * l2) / (2 * l1 * d);
  if (cosA > 1) cosA = 1;
  else if (cosA < -1) cosA = -1;
  const a = Math.acos(cosA);
  const ca = Math.cos(a) * l1,
    sa = Math.sin(a) * l1;
  return [H[0] + ux * ca + px * sa, H[1] + uy * ca + py * sa, H[2] + uz * ca + pz * sa];
}
// orthonormal orientation frame along a limb segment a->b with a TWIST (roll about the limb
// axis, radians): {fwd, side, up} unit vectors. Lets grips, blades, and fists orient with
// real pronation/supination through a swing instead of a fixed alignment.
export function limbFrame(a, b, twist) {
  let fx = b[0] - a[0],
    fy = b[1] - a[1],
    fz = b[2] - a[2];
  const fl = Math.hypot(fx, fy, fz) || 1e-4;
  fx /= fl;
  fy /= fl;
  fz /= fl;
  // reference up = world z unless the limb is near-vertical (then world x)
  const vert = Math.abs(fz) > 0.92;
  let ux = vert ? 1 : 0,
    uy = 0,
    uz = vert ? 0 : 1;
  // side = fwd x up; up = side x fwd (orthonormalized)
  let sx = fy * uz - fz * uy,
    sy = fz * ux - fx * uz,
    sz = fx * uy - fy * ux;
  const sl = Math.hypot(sx, sy, sz) || 1e-4;
  sx /= sl;
  sy /= sl;
  sz /= sl;
  ux = sy * fz - sz * fy;
  uy = sz * fx - sx * fz;
  uz = sx * fy - sy * fx;
  if (twist) {
    const ct = Math.cos(twist),
      st = Math.sin(twist);
    const nsx = sx * ct + ux * st,
      nsy = sy * ct + uy * st,
      nsz = sz * ct + uz * st;
    ux = ux * ct - sx * st;
    uy = uy * ct - sy * st;
    uz = uz * ct - sz * st;
    sx = nsx;
    sy = nsy;
    sz = nsz;
  }
  return { fwd: [fx, fy, fz], side: [sx, sy, sz], up: [ux, uy, uz] };
}
// the ARMS' stretch limit: attack keys and the editor's hand dials can ask for targets at or
// beyond full reach; capped here the elbow always keeps ~25 degrees of bend instead of
// snapping into a hyper-extended ramrod lock at the strike.
export const ARM_MAX_STRETCH = 0.975;
// mid-swing the weapon arm tightens further: the elbow holds ~38 degrees of
// bend through a strike, so the cut reads through lunge + blade, not a
// hyper-reached arm (Mac: "I really don't like the arm stretch on attacks").
export const ATK_ARM_STRETCH = 0.935;
// ── ATTACK CHOREOGRAPHY: keyframe tracks for the weapon swings. Every key
// carries the full body: hand target + blade direction + edge glow + the
// shoulder/hip yaw that loads and releases the cut + chest pitch + a knee
// dip (drops the whole frame through bob) + a forward lunge (exported for
// the renderer: the bot STEPS INTO the strike). Anticipation is slow, the
// strike is fast, the follow-through carries past - never a straight lerp
// between two points. cw = blend back toward the carry stance (the arm
// loop resolves it against its live carry point).
// key: [t, x,y,z, dx,dy,dz, glow, yawSh, pitch, dip, lunge, cw, lift, boost]
//   lift  = booster leap height (the body leaves the ground; feet tuck)
//   boost = booster flame intensity (the plumes fire during the leap)
const ATK_TRACKS = [
  [
    // RISING CUT (0.46s): a DEEP low-back load behind the hip (40% of the
    // move), then the blade whips up-through in 12% -- all the travel lives
    // in the snap -- overshoots high, settles. Contact at t=.52.
    [0.0, 2.5, 5.15, 7.5, 0, 0, 0, 0.25, 0, 0, 0, 0, 1, 0, 0],
    [0.4, -1.7, 5.7, 7.6, -0.55, 0.2, -0.8, 0.45, -0.42, -0.04, 0.6, -0.45, 0, 0, 0],
    [0.52, 5.6, 2.6, 11.8, 0.62, -0.18, 0.77, 1.15, 0.34, -0.06, -0.35, 2.0, 0, 0, 0.35],
    [0.64, 3.6, 1.8, 14.2, 0.2, -0.3, 0.93, 0.5, 0.18, -0.03, -0.15, 0.7, 0.25, 0, 0],
    [1.0, 2.5, 5.15, 7.5, 0, 0, 0, 0.25, 0, 0, 0, 0, 1, 0, 0],
  ],
  [
    // BOOSTER AERIAL CUT (0.52s): crouch-coil with the boosters spooling,
    // LEAP rising, then the descending sweep crosses mid-air in 8% of the
    // move; the landing eats a real dip. Contact at t=.5.
    [0.0, 2.5, 5.15, 7.5, 0, 0, 0, 0.25, 0, 0, 0, 0, 1, 0, 0],
    [0.3, 1.9, 7.2, 9.8, 0.1, 0.62, 0.5, 0.5, -0.3, -0.03, 0.95, -0.4, 0, 0, 0.55],
    [0.42, 0.9, 6.1, 12.6, 0.3, 0.42, 0.72, 0.85, -0.12, 0.06, -0.5, 0.4, 0, 7.5, 1.15],
    [0.5, 5.4, 0.6, 10.4, 0.7, -0.45, -0.3, 1.2, 0.4, 0.14, -0.3, 1.7, 0, 5.8, 0.6],
    [0.66, 3.2, 1.4, 7.2, 0.5, -0.4, -0.5, 0.4, 0.2, 0.08, 1.15, 0.6, 0.25, 0, 0],
    [1.0, 2.5, 5.15, 7.5, 0, 0, 0, 0.25, 0, 0, 0, 0, 1, 0, 0],
  ],
  [
    // BOOSTER SLAM (0.8s, the finisher): ignition + gather rising, an APEX
    // HANG arched tall overhead at full lift, then the CRASH -- the whole
    // descent driven through the target in 10% of the move into the deepest
    // plant in the kit. The scene's hitstop supplies the held impact beat.
    // Contact at t=.55.
    [0.0, 2.5, 5.15, 7.5, 0, 0, 0, 0.25, 0, 0, 0, 0, 1, 0, 0],
    [0.26, 0.2, 5.6, 12.6, 0.1, 0.15, 0.98, 0.75, -0.12, -0.1, -0.5, -0.4, 0, 8.5, 1.2],
    [0.45, -1.6, 6.4, 15.4, 0.02, 0.1, 0.99, 1.3, -0.02, -0.17, -0.75, -0.6, 0, 16.5, 0.95],
    [0.55, 4.1, 3.9, 6.6, 0.78, 0, -0.62, 1.35, 0.12, 0.17, 2.35, 3.4, 0, 0.4, 0.25],
    [1.0, 2.5, 5.15, 7.5, 0, 0, 0, 0.25, 0, 0, 0, 0, 1, 0, 0],
  ],
  [
    // NOVA: the charge raise (body tall, edge burning past white, boosters
    // venting), an apex breath, THE PLANT (the deepest dip in the kit), the rise
    [0.0, 2.5, 5.15, 7.5, 0, 0, 0, 0.3, 0, 0, 0, 0, 1, 0, 0],
    [0.5, 0.9, 4.2, 16.2, 0.04, 0, 1, 1.35, 0, -0.09, -0.65, -0.3, 0, 0, 0.6],
    [0.58, 0.9, 4.2, 16.4, 0.02, 0, 1, 1.4, 0, -0.1, -0.7, -0.3, 0, 0, 0.6],
    [0.7, 2.66, 4.1, 5.77, 0.25, 0, -0.97, 1, 0, 0.2, 2.5, 2.5, 0, 0, 0],
    [0.88, 2.58, 4.1, 6.03, 0.27, 0, -0.96, 0.5, 0, 0.16, 2.2, 2.1, 0, 0, 0],
    [1.0, 2.5, 5.15, 7.5, 0, 0, 0, 0.25, 0, 0, 0, 0, 1, 0, 0],
  ],
];
// ── the SWING SPLINE: non-uniform Catmull-Rom through every track channel ──
// The old sampler eased each segment in/out independently (smoothstep), so the
// hand's velocity hit ZERO at every interior key -- four dead stops inside one
// swing, the stop-motion/robotic read. Here each channel is a cubic Hermite
// whose key tangents are the Catmull-Rom finite differences over the REAL key
// times: motion is C1-continuous straight through the keys (no stalls), the
// tight knot spacing the keys were authored with still carries the snap, and
// the spline's natural carry-past at a steep key IS the follow-through arc
// (a swing that stops dead at impact looks cut off). End tangents are zero:
// every swing eases out of and settles back into the live carry stance.
// ── the shared CHANNEL-SPLINE core (greatsword swings + heavy-bolt cycles):
// cubic Hermite over the real key times with Catmull-Rom finite-difference
// tangents. Channels listed in `damp` get REVERSAL DAMPING: where that
// channel flips sign at a key its tangent is cut to a quarter -- the value
// checks at its apex (a wind-up's top, full recoil) instead of ballooning
// past the keyed extent. Undamped channels keep their whole carry-past.
function buildChannelSpline(TK, damp) {
  const n = TK.length;
  const ch = TK[0].length;
  const tans = [];
  for (let i = 0; i < n; i++) {
    const m = new Array(ch).fill(0);
    if (i > 0 && i < n - 1) {
      const dt = TK[i + 1][0] - TK[i - 1][0] || 1e-4;
      for (let c = 1; c < ch; c++) m[c] = (TK[i + 1][c] - TK[i - 1][c]) / dt;
      for (const c of damp) {
        const s0 = TK[i][c] - TK[i - 1][c],
          s1 = TK[i + 1][c] - TK[i][c];
        if (s0 * s1 < 0) m[c] *= 0.25;
      }
    }
    tans.push(m);
  }
  return { keys: TK, tans };
}
function sampleChannelSpline(S, at) {
  const TK = S.keys;
  at = at == null ? 0 : Math.max(0, Math.min(1, at));
  let i = 0;
  while (i < TK.length - 2 && TK[i + 1][0] < at) i++;
  const k0 = TK[i],
    k1 = TK[i + 1],
    m0 = S.tans[i],
    m1 = S.tans[i + 1];
  const dt = k1[0] - k0[0] || 1e-4;
  const u = Math.max(0, Math.min(1, (at - k0[0]) / dt));
  const u2 = u * u,
    u3 = u2 * u;
  const h00 = 2 * u3 - 3 * u2 + 1,
    h10 = u3 - 2 * u2 + u,
    h01 = -2 * u3 + 3 * u2,
    h11 = u3 - u2;
  const out = new Array(k0.length);
  for (let c = 1; c < k0.length; c++)
    out[c] = h00 * k0[c] + h10 * dt * m0[c] + h01 * k1[c] + h11 * dt * m1[c];
  return out;
}
// the swing splines: channels 1-3 (the hand path) carry the LOCKSTEP damping
const ATK_SPLINES = ATK_TRACKS.map((TK) => buildChannelSpline(TK, [1, 2, 3]));

// ── HEAVY BOLT: a two-hand mechanical repeater cannon (low fire rate).
// Idle is the CLASSIC LOW READY: both hands on the weapon, stock in the
// shoulder pocket, muzzle pitched down ~35 degrees, arms relaxed, head up
// scanning. Combat levels the gun at the target; every shot is an EVENT:
// the gun drives BACK along the bore, the muzzle climbs, the bolt block is
// thrown and slams home, the body rocks and recovers. The CHARGE raises the
// bore to a mortar angle, burns a charge at the muzzle, and LOBS an AOE
// shell -- the deepest rock-back in the kit.
// key: [t, recoil, pitch, bolt, glow, bodyPitch, lunge]
//   recoil: 0..1+ drive back along the bore   pitch: bore delta (+ = climb)
//   bolt:   0..1 block thrown back            glow:  muzzle charge/flash
//   bodyPitch / lunge: the body rocks (exported as atkPitch / atkLunge)
const GUN_TRACKS = [
  [
    // FIRE: hammer beat -> THE SHOT -> the bolt slams home -> settle
    [0, 0, 0, 0, 0, 0, 0],
    [0.1, 0, 0, 0, 0.55, 0, 0],
    [0.16, 1, 0.1, 1, 1, -0.05, -0.45],
    [0.42, 0.22, 0.03, 0.12, 0.12, -0.012, -0.1],
    [1, 0, 0, 0, 0, 0, 0],
  ],
  [
    // LOB (the charge): raise to the mortar angle, the burn, THE SHOT
    // (the deepest rock-back in the kit), the long settle
    [0, 0, 0, 0, 0, 0, 0],
    [0.34, 0, 0.55, 0, 0.7, -0.03, -0.35],
    [0.5, 0, 0.6, 0, 1.35, -0.04, -0.4],
    [0.55, 1.6, 0.78, 1, 1.5, -0.12, -1.25],
    [0.78, 0.5, 0.3, 0.2, 0.3, -0.05, -0.5],
    [1, 0, 0, 0, 0, 0, 0],
  ],
];
// the mechanical channels (recoil / pitch / bolt) check at their apexes
const GUN_SPLINES = GUN_TRACKS.map((TK) => buildChannelSpline(TK, [1, 2, 3]));
// the shot frames: when the damage lands and the muzzle flashes (per mode)
export const GUN_SHOT_AT = [0.16, 0.55];
export function sampleGun(mode, at) {
  const v = sampleChannelSpline(GUN_SPLINES[mode ? 1 : 0], at);
  return { recoil: v[1], pitch: v[2], bolt: v[3], glow: v[4], bodyPitch: v[5], lunge: v[6] };
}
// sample one swing frame: seq picks the track, at is the 0..1 swing clock.
// Returns the full choreography frame buildWalker composes the body from.
export function sampleAttack(seq, at) {
  const v = sampleChannelSpline(ATK_SPLINES[Math.max(0, Math.min(3, seq | 0))], at);
  const dl = Math.hypot(v[4], v[5], v[6]) || 1e-4;
  return {
    pos: [v[1], v[2], v[3]],
    dir: [v[4] / dl, v[5] / dl, v[6] / dl],
    glow: v[7],
    yawSh: v[8],
    pitch: v[9],
    dip: v[10],
    lunge: v[11],
    cw: Math.max(0, Math.min(1, v[12])), // the carry blend never overshoots its bounds
    lift: v[13] || 0, // booster leap height (the body leaves the ground)
    boost: v[14] || 0, // booster flame intensity during the swing
  };
}
export const walkerPose = {
  // ⚠ SHARED SINGLETON: every buildWalker() call overwrites this in place.
  // A caller must read the fields it needs IMMEDIATELY after its own
  // buildWalker() call, before any other build runs. In surface-view the
  // player reads atkLift/blade*/feet/fists right after the player build; the
  // per-enemy builds that follow then clobber it -- so it is NOT safe to read
  // the player's pose after the enemy pass (e.g. post-frame in a probe).
  feet: [
    [0, 0, 0],
    [0, 0, 0],
  ],
  fists: [
    [0, 0, 0],
    [0, 0, 0],
  ],
  fistFrames: [null, null], // wrist orientation frames ({fwd, side, up}) per fist, per build
  // weapon outputs (written only when pose.weapon is set)
  bladeTip: [0, 0, 0],
  bladeBase: [0, 0, 0], // the blade root above the guard (trail ribbon anchor)
  bladeGlow: 0,
  // heavy-bolt exports (written only when pose.weapon === 'heavybolt')
  muzzle: [0, 0, 0], // the bore's mouth (flash / lob spawn anchor)
  gunRear: [0, 0, 0], // the receiver (shell-eject anchor)
  gunGlow: 0,
  atkPitch: 0, // chest pitch into the active swing (renderer applies as o.pitch)
  atkLunge: 0, // forward step into the strike (model units, pre-scale)
  atkLift: 0, // booster leap height (renderer raises the whole sprite, shadow stays)
  atkBoost: 0, // booster flame intensity during a swing (renderer fires the plumes)
};
// ── ANATOMY (PROC genome hook): a per-region remap of the walker's BODY
// targets. The spine stretches in zones (legs / pelvis / chest / head),
// widths scale per band (hips / chest / shoulders), and the IK absorbs the
// rest -- the locked choreography (gait cadence Shalf/SFRAC, weapon
// choreography, the weld) is never touched. dims absent = mapper absent =
// the locked bot byte-for-byte.
export function mkAnatomy(d) {
  const legL = d.legL || 1,
    torsoH = d.torsoH || 1,
    headS = d.headS || 1,
    hipW = d.hipW || 1,
    chestW = d.chestW || 1,
    shoW = d.shoW || 1;
  // spine zones: [z0, z1, scale] -- cumulative piecewise stretch about z=0
  const Z = [
    [0, 8.0, legL],
    [8.0, 9.6, 1],
    [9.6, 14.6, torsoH],
    [14.6, 40, headS],
  ];
  const zMap = (z) => {
    let out = 0;
    const v = z;
    for (const [a, b, k] of Z) {
      if (v <= a) break;
      out += (Math.min(v, b) - a) * k;
    }
    return v < 0 ? v : out;
  };
  const yMap = (y, zMid) => {
    const k = zMid < 9.6 ? hipW : zMid < 14.6 ? (Math.abs(y) > 3 ? shoW : chestW) : headS;
    return y * k;
  };
  return {
    legL,
    legT: d.legT || 1,
    thighL: d.thighL || 1,
    shinL: d.shinL || 1,
    footL: d.footL || 1,
    footW: d.footW || 1,
    hipW,
    legSpread: d.legSpread || 1, // leg lateral spread multiplier (1 = the rig's baked 0.74 spacing); the leg-wheels follow it
    armL: d.armL || 1,
    armT: d.armT || 1,
    shoW,
    z: zMap,
    hipZ: 8.0 * legL,
    box(D) {
      const zMid = (D[4] + D[5]) / 2;
      return [D[0], D[1], yMap(D[2], zMid), yMap(D[3], zMid), zMap(D[4]), zMap(D[5])];
    },
    pt(p) {
      return [p[0], yMap(p[1], p[2]), zMap(p[2])];
    },
  };
}

export function buildWalker(C, pose, dims, topo) {
  const HT = (topo && topo.head) || 'LOCKED'; // head topology (no-two-alike)
  const BT = (topo && topo.back) || 'LOCKED'; // back topology
  const PAS = (topo && topo.pauldronAsym) || 0; // cosmetic shoulder asymmetry
  const A = dims ? mkAnatomy(dims) : null;
  const faces = [];
  function face(pts, base, n) {
    faces.push({ p: pts, b: base, n, w: null });
  }
  function box(x0, x1, y0, y1, z0, z1, top, side, bot) {
    // NORMALIZE flipped bounds (sy() callers on the -y side): the face
    // normals below are hardcoded for sorted bounds -- flipped input gave
    // the -y side inward-pointing normals, so its outer faces CULLED from
    // outside views (Mac's missing fin backs) and lit wrong.
    if (x0 > x1) {
      const t = x0;
      x0 = x1;
      x1 = t;
    }
    if (y0 > y1) {
      const t = y0;
      y0 = y1;
      y1 = t;
    }
    if (z0 > z1) {
      const t = z0;
      z0 = z1;
      z1 = t;
    }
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
  const W = (a, b) => {
    let t = (m - a) / (b - a);
    if (t < 0) t = 0;
    else if (t > 1) t = 1;
    return t * t * (3 - 2 * t);
  };
  const L = (a, b, t) => a + (b - a) * t;
  const LP = (a, b, t) => [L(a[0], b[0], t), L(a[1], b[1], t), L(a[2], b[2], t)];
  const LC = (a, b, t) => [
    (L(a[0], b[0], t) + 0.5) | 0,
    (L(a[1], b[1], t) + 0.5) | 0,
    (L(a[2], b[2], t) + 0.5) | 0,
  ];
  // keyed box part: bounds AND colours lerp from the buggy donor to the bot plate
  function part(F, D, w, cF, cD, csF, csD) {
    if (A) D = A.box(D);
    box(
      L(F[0], D[0], w),
      L(F[1], D[1], w),
      L(F[2], D[2], w),
      L(F[3], D[3], w),
      L(F[4], D[4], w),
      L(F[5], D[5], w),
      LC(cF, cD, w),
      LC(csF != null ? csF : cF, csD != null ? csD : cD, w),
    );
  }
  // oriented limb segment between two joints: a prism whose long axis follows a -> b
  // ── de-box primitives (frame-detail pass): tapered forms that keep the box topology ──
  // two-ended tapered box: TOP face insets by insT [ix0,ix1,iy0,iy1], BOTTOM by insB
  // (negative inset = expansion; positive clamped against inversion)
  function tbox2(x0, x1, y0, y1, z0, z1, insT, insB, top, side, bot) {
    // NORMALIZE flipped bounds, swapping the per-edge inset pairs so the
    // authored taper mirrors exactly. Flipped y made (y1-y0)*0.46 negative,
    // corrupting every inset clamp on the -y side AND inverting normals.
    if (x0 > x1) {
      const t = x0;
      x0 = x1;
      x1 = t;
      insT = [insT[1], insT[0], insT[2], insT[3]];
      insB = [insB[1], insB[0], insB[2], insB[3]];
    }
    if (y0 > y1) {
      const t = y0;
      y0 = y1;
      y1 = t;
      insT = [insT[0], insT[1], insT[3], insT[2]];
      insB = [insB[0], insB[1], insB[3], insB[2]];
    }
    if (z0 > z1) {
      const t = z0;
      z0 = z1;
      z1 = t;
      const ti = insT;
      insT = insB;
      insB = ti;
      const tc = top;
      top = bot || side;
      bot = tc;
    }
    bot = bot || side;
    const mx = (x1 - x0) * 0.46,
      my = (y1 - y0) * 0.46;
    const cl = (v, m2) => Math.min(m2, v);
    const tx0 = x0 + cl(insT[0], mx),
      tx1 = x1 - cl(insT[1], mx),
      ty0 = y0 + cl(insT[2], my),
      ty1 = y1 - cl(insT[3], my);
    const bx0 = x0 + cl(insB[0], mx),
      bx1 = x1 - cl(insB[1], mx),
      by0 = y0 + cl(insB[2], my),
      by1 = y1 - cl(insB[3], my);
    const c = [
      [bx0, by0, z0],
      [bx1, by0, z0],
      [bx1, by1, z0],
      [bx0, by1, z0],
      [tx0, ty0, z1],
      [tx1, ty0, z1],
      [tx1, ty1, z1],
      [tx0, ty1, z1],
    ];
    face([c[4], c[5], c[6], c[7]], top, [0, 0, 1]);
    face([c[3], c[2], c[1], c[0]], bot, [0, 0, -1]);
    face([c[1], c[2], c[6], c[5]], side, [1, 0, 0.25]);
    face([c[0], c[4], c[7], c[3]], side, [-1, 0, 0.25]);
    face([c[3], c[7], c[6], c[2]], side, [0, 1, 0.25]);
    face([c[0], c[1], c[5], c[4]], side, [0, -1, 0.25]);
  }
  // oriented TAPERED segment between joints: width/depth at `a` vs at `b` (muscle read:
  // thick at the parent joint, slim toward the child)
  function otaper(a, b, wa, da, wb, db, colT, colS) {
    let ux = b[0] - a[0],
      uy = b[1] - a[1],
      uz = b[2] - a[2];
    const ul = Math.hypot(ux, uy, uz) || 1e-4;
    ux /= ul;
    uy /= ul;
    uz /= ul;
    let fx = -uz,
      fz = ux;
    const fl = Math.hypot(fx, fz) || 1e-4;
    fx /= fl;
    fz /= fl;
    const P = (e, hw, hd, sy, sf) => [e[0] + sf * fx * hd, e[1] + sy * hw, e[2] + sf * fz * hd];
    const c = [
      P(a, wa / 2, da / 2, -1, -1),
      P(a, wa / 2, da / 2, -1, 1),
      P(a, wa / 2, da / 2, 1, 1),
      P(a, wa / 2, da / 2, 1, -1),
      P(b, wb / 2, db / 2, -1, -1),
      P(b, wb / 2, db / 2, -1, 1),
      P(b, wb / 2, db / 2, 1, 1),
      P(b, wb / 2, db / 2, 1, -1),
    ];
    face([c[1], c[2], c[6], c[5]], colT, [fx, 0, fz]);
    face([c[0], c[4], c[7], c[3]], colS, [-fx, 0, -fz]);
    face([c[3], c[2], c[6], c[7]], colS, [0, 1, 0]);
    face([c[0], c[1], c[5], c[4]], colS, [0, -1, 0]);
    face([c[4], c[5], c[6], c[7]], colT, [ux, uy, uz]);
  }
  // part that deploys INTO a sculpted taper: folded it is a pure box hidden in the buggy;
  // the insets scale with the window weight, so the unfold itself shapes the part
  function partT(F, D, w, insT, insB, cF, cD, csF, csD) {
    if (A) D = A.box(D);
    tbox2(
      L(F[0], D[0], w),
      L(F[1], D[1], w),
      L(F[2], D[2], w),
      L(F[3], D[3], w),
      L(F[4], D[4], w),
      L(F[5], D[5], w),
      insT.map((v) => v * w),
      insB.map((v) => v * w),
      LC(cF, cD, w),
      LC(csF != null ? csF : cF, csD != null ? csD : cD, w),
    );
  }
  function obox(a, b, w, d, colT, colS) {
    let ux = b[0] - a[0],
      uy = b[1] - a[1],
      uz = b[2] - a[2];
    const ul = Math.hypot(ux, uy, uz) || 1e-4;
    ux /= ul;
    uy /= ul;
    uz /= ul;
    // lateral = world Y (limbs swing in the sagittal plane); forward = u x lat
    let fx = -uz,
      fz = ux; // cross([0,1,0], u) restricted to xz
    const fl = Math.hypot(fx, fz) || 1e-4;
    fx /= fl;
    fz /= fl;
    const hw = w / 2,
      hd = d / 2;
    const P = (e, sy, sf) => [e[0] + sy * 0 + sf * fx * hd, e[1] + sy * hw, e[2] + sf * fz * hd];
    const c = [
      P(a, -1, -1),
      P(a, -1, 1),
      P(a, 1, 1),
      P(a, 1, -1),
      P(b, -1, -1),
      P(b, -1, 1),
      P(b, 1, 1),
      P(b, 1, -1),
    ];
    face([c[1], c[2], c[6], c[5]], colT, [fx, 0, fz]); // forward face (catches the light)
    face([c[0], c[4], c[7], c[3]], colS, [-fx, 0, -fz]);
    face([c[2], c[3], c[7], c[6]], colS, [0, 1, 0]);
    face([c[0], c[1], c[5], c[4]], colS, [0, -1, 0]);
    face([c[4], c[5], c[6], c[7]], colT, [ux, uy, uz]);
    face([c[3], c[2], c[1], c[0]], colS, [-ux, -uy, -uz]);
  }
  // octagonal wheel: knobby tread ring + caps + outer rim/hub disks (a transforming part)
  function wheelP(cx, cy, cz, r, halfW, outSgn, rot) {
    const N = 10,
      TAU = Math.PI * 2;
    rot = rot || 0; // tread rotation: the wheels visibly SPIN as they migrate
    const y0 = cy - halfW,
      y1 = cy + halfW;
    for (let i = 0; i < N; i++) {
      const a0 = ((i + rot) / N) * TAU,
        a1 = ((i + 1 + rot) / N) * TAU,
        am = (a0 + a1) / 2;
      face(
        [
          [cx + Math.cos(a0) * r, y0, cz + Math.sin(a0) * r],
          [cx + Math.cos(a1) * r, y0, cz + Math.sin(a1) * r],
          [cx + Math.cos(a1) * r, y1, cz + Math.sin(a1) * r],
          [cx + Math.cos(a0) * r, y1, cz + Math.sin(a0) * r],
        ],
        i % 2 ? C.tire : C.tireD,
        [Math.cos(am), 0, Math.sin(am)],
      );
    }
    const ring = (y) => {
      const p = [];
      for (let i = 0; i < N; i++) {
        const a = (i / N) * TAU;
        p.push([cx + Math.cos(a) * r, y, cz + Math.sin(a) * r]);
      }
      return p;
    };
    face(ring(y1), C.tire, [0, 1, 0]);
    face(ring(y0).reverse(), C.tire, [0, -1, 0]);
    const yo = outSgn > 0 ? y1 + 0.06 : y0 - 0.06;
    const rim = [],
      hub = [];
    for (let i = 0; i < N; i++) {
      const a = (i / N) * TAU;
      rim.push([cx + Math.cos(a) * r * 0.62, yo, cz + Math.sin(a) * r * 0.62]);
      hub.push([cx + Math.cos(a) * r * 0.26, yo + outSgn * 0.05, cz + Math.sin(a) * r * 0.26]);
    }
    if (outSgn < 0) {
      rim.reverse();
      hub.reverse();
    }
    face(rim, C.rim, [0, outSgn, 0]);
    face(hub, C.hub, [0, outSgn, 0]);
  }

  const ph = pose.phase || 0;
  const mov = pose.mov || 0;
  const gm = W(0.85, 1) * mov; // the gait fades in only once the legs lock
  const rdy = W(0.85, 1) * (1 - mov); // ready-stance weight: full at idle, fades into the walk
  const idT = pose.t || 0;
  const breath = Math.sin(idT * 1.6) * 0.22 * rdy; // slow breathing sway at idle
  // SPRINT: above walking pace the bot commits -- body drops into a crouch, the lean goes
  // aggressive, strides stretch, arms pump high. Blends in smoothly with speed (pose.run 0..1).
  const runW = (pose.run || 0) * W(0.85, 1);
  // ── ATTACK: the sampled swing frame for this build. Choreography lives in
  // ATK_TRACKS at module scope; sampleAttack runs the Catmull-Rom swing
  // spline through the keys (see the SWING SPLINE notes above buildWalker).
  const ATK =
    pose.weapon === 'greatsword' && pose.atk ? sampleAttack(pose.atk.seq, pose.atk.t) : null;
  const atkDip = ATK ? ATK.dip : 0;
  const atkLift = ATK ? ATK.lift : 0;
  const _atkBoost = ATK ? ATK.boost : 0;
  const atkYawSh = ATK ? ATK.yawSh : 0;
  // the HIPS LEAD: the pelvis samples the swing a beat AHEAD of the shoulders
  // (soft-spine overlap -- the body's twist starts at the ground and travels
  // up; the head then leads past the shoulders via atkHead). Scaled under the
  // shoulders as before.
  const atkYawHip = ATK
    ? sampleAttack(pose.atk.seq, (pose.atk.t == null ? 0 : pose.atk.t) + 0.025).yawSh * 0.45
    : 0;
  // weighty bob with a SHARP dip at each plant; the sprint crouch drops the whole upper body
  // (legs IK-bend automatically beneath it)
  // the bob IS the stride arc (peaks mid-flight, dips at each plant); at the bound it grows
  // into a real ballistic hop -- rounder (lower exponent) and much taller
  // stance defaults = MAC'S LOCK (2026-06-11, tuned in the editor and copied back).
  // pose.stance overrides per field; omitted fields read the lock.
  const MAC_STANCE_LOCK = {
    idleX: 1.3,
    idleZ: 0.2,
    spread: 0.7,
    guardX: 0.2,
    guardZ: -2,
    lead: 0,
    crouch: 0,
    padRide: 0.9,
    restTwist: 0,
    carrySway: 0,
    hbBore: 0,
    hbRearX: 1,
    hbRearZ: 1,
    hbForeD: 0.8,
    hbForeDrop: -0.5,
    hbCrouchK: 1,
    hbLean: 1,
    hbKick: 1,
    hbRearY: -0.4,
    hbForeY: -0.9,
    hbElbR: 1,
    hbElbL: 1,
  };
  const ST = Object.assign({}, MAC_STANCE_LOCK, pose.stance || {});
  const padRide = ST.padRide == null ? 1 : ST.padRide; // shoulder-armour ride gain
  // heavy-bolt aim crouch: leveling the cannon BRACES the body down (knees bend via leg IK)
  const hbAimPre =
    pose.weapon === 'heavybolt' && pose.gun && pose.gun.aim ? Math.min(1, pose.gun.aim) : 0;
  const gaitBob = Math.pow(Math.abs(Math.sin(ph)), 1.5 - 0.5 * runW) * 0.95 * gm * (1 + 1.4 * runW);
  const bob =
    gaitBob +
    breath -
    0.75 * runW -
    atkDip -
    hbAimPre * 0.55 * (ST.hbCrouchK == null ? 1 : ST.hbCrouchK) * (1 - mov * 0.4) -
    (ST.crouch || 0) * rdy;
  const lean = 0.8 * gm + 1.9 * runW; // walking lean -> full sprint attack angle
  // ── action-figure body mechanics ──
  // hips rotate toward the leading leg; shoulders COUNTER-rotate; the head stays composed.
  // The torso twists smoothly between the two (applied as a point pass below), and the whole
  // upper body shifts laterally over the planted foot. At idle the bot weight-shifts slowly
  // and the head scans -- alive, never a statue.
  // airborne pose: tuck on the ascent, reach for the ground on the descent, arms out for balance
  const airW = (pose.air || 0) * W(0.85, 1); // only the locked bot strikes the air pose
  const fall = pose.fall || 0;
  const tuck = airW * (1 - fall);
  const reach = airW * fall;
  const twK = 1 + 0.45 * runW; // the frame twists harder at a sprint
  const hipYaw = Math.sin(ph) * 0.11 * gm * twK + Math.sin(idT * 0.7) * 0.03 * rdy + atkYawHip;
  const shYaw = -Math.sin(ph) * 0.17 * gm * twK + Math.sin(idT * 0.9 + 0.8) * 0.05 * rdy + atkYawSh;
  // the head stays composed through the gait -- but INTO A CUT it leads the
  // strike, turning with (and slightly past) the shoulders: eyes on the target
  const atkHead = ATK ? ATK.yawSh * 0.55 : 0;
  const headYaw = -Math.sin(ph) * 0.05 * gm + Math.sin(idT * 0.5) * 0.09 * rdy + atkHead; // composed / scanning / striking
  const swayY = Math.sin(ph) * 0.55 * gm + Math.sin(idT * 0.8) * 0.3 * rdy; // weight over the planted foot
  const hipRoll = Math.sin(ph) * 0.055 * gm; // the unweighted hip DROPS each stride (pelvic roll)
  const headNod = Math.sin(ph * 2 + 0.7) * 0.17 * gm; // the head rides the gait on its own beat

  // ── choreography windows ──
  const wHull = W(0.05, 0.5); // hull sections stack into the torso
  const wBelly = W(0.1, 0.52);
  const wPack = W(0.12, 0.55); // cargo rack folds up into the backpack
  const wLegs = W(0.18, 0.62); // legs unfold beneath, feet plant
  const wWMid = W(0.15, 0.55); // mid wheels ride up to the hips
  const wWFront = W(0.2, 0.64); // front wheels become the heels
  const wChest = W(0.3, 0.7); // nose sets as the chest core
  const wDeck = W(0.3, 0.7);
  const _wPad = W(0.45, 0.8); // side skirts swing up into pauldrons
  const wWRear = W(0.45, 0.8); // rear wheels rise to the shoulders
  const wArms = W(0.5, 0.85); // arms deploy from the side rails
  const wHead = W(0.62, 0.95); // the cab housing rises into the head
  const wAnt = W(0.88, 1); // antenna locks last

  // ── LEGS: IK-articulated, joints lerped folded -> gait pose. Long, deliberate strides; at
  // idle the stance is READY: feet staggered (lead foot forward), knees loaded ──
  // HALF-stride near the legs' full reach (walk 5.3 vs 5.57 reachable; sprint 6.3 vs 6.45
  // crouched) -- long strides. The cadence lock in surface-view derives from this.
  const Shalf = (5.3 + 1.0 * runW) * gm;
  for (const side of [1, -1]) {
    const phl = ph + (side > 0 ? 0 : Math.PI);
    // leg lateral spacing baked to 0.74x (Mac's spec). The live game builds the walker with NO
    // dims (A is null), so it reads these base constants directly -- the 0.74 must live HERE to
    // reach the game. legSpread (default 1) is a neutral tuner on top, and the leg-wheels follow it.
    const hipD = [0, side * 1.443 * (A ? A.hipW * A.legSpread : 1), (A ? A.hipZ : 8.0) + bob]; // 0.74 baked (was 1.95)
    const stanceX = (side > 0 ? 1.5 : -1.1) * rdy; // staggered ready stance
    // ── RECTIFIED GAIT: no foot sliding, ever ──
    // During STANCE (62% of the cycle) the foot sweeps backward LINEARLY -- paired with the
    // matched cadence in surface-view, its world position is pinned to the ground. During SWING
    // it returns fast with an arc of lift. (A cosine stride drags the feet across the ground:
    // that is the skating/moonwalk read.)
    // stance fraction shrinks as the run builds: the sprint becomes a BOUNDING run -- long
    // dual-flight leaps between plants. Uses pose.run raw (not gm-gated) to mirror the cadence
    // lock in surface-view EXACTLY -- keep the formula in sync.
    const SFRAC = 0.52 - 0.14 * (pose.run || 0);
    const TAU2 = Math.PI * 2;
    const fn = (((phl % TAU2) + TAU2) % TAU2) / TAU2; // normalised cycle position 0..1
    let footX, lift;
    if (fn < SFRAC) {
      const u = fn / SFRAC;
      footX = Shalf * (1 - 2 * u); // planted: linear front -> back at world speed
      lift = 0;
    } else {
      const u = (fn - SFRAC) / (1 - SFRAC);
      footX = Shalf * (2 * u - 1); // swing: return forward
      lift = Math.pow(Math.sin(u * Math.PI), 0.8) * (3.0 + 1.7 * runW) * gm; // arc of lift, quick up
    }
    const footD = [footX + 0.3 + stanceX, side * 1.924 * (A ? A.legSpread : 1), 0.55 + lift]; // 0.74 baked (was 2.6)
    if (airW > 0.001) {
      // ascent: knees tucked high; descent: legs extend down, feet reaching for the landing
      footD[0] = L(footD[0], -0.9 * tuck + 0.5 * reach, airW);
      footD[2] = L(footD[2], 0.55 + 3.4 * tuck + 0.1 * reach, airW);
    }
    if (atkLift > 0.05) {
      // a BOOSTER LEAP tucks the feet up under the body (legs fold, never
      // dangle) -- clamped so the feet stay below the hips
      footD[2] += Math.min(atkLift * 0.5, 5.5);
      footD[0] -= Math.min(atkLift * 0.12, 2.2);
    }
    // LONGER segments than the hip height (9.3 reach vs 8.0 stand): the knees carry PERMANENT
    // deep flexion -- the legs are never geometrically forced straight, so every pose (stand,
    // walk, sprint crouch, air tuck) keeps a real bent-knee mech silhouette
    const kneeD = ik2(
      hipD,
      footD,
      4.8 * (A ? A.legL * A.thighL : 1),
      4.5 * (A ? A.legL * A.shinL : 1),
      1,
    ); // knee bends forward
    // folded: thigh points back under the hull, shin folds forward (Z-fold), foot tucked mid
    const hip = LP([-2.6, side * 1.48 * (A ? A.legSpread : 1), 2.5], hipD, wLegs); // 0.74 baked (was 2.0)
    const knee = LP([-8.2, side * 1.48 * (A ? A.legSpread : 1), 2.3], kneeD, wLegs); // 0.74 baked (was 2.0)
    const foot = LP([-2.2, side * 1.813 * (A ? A.legSpread : 1), 1.5], footD, wLegs); // 0.74 baked (was 2.45)
    walkerPose.feet[side > 0 ? 0 : 1] = foot;
    // hip pivot block: the articulation visibly hangs off a joint piece, not bare geometry
    box(
      hip[0] - 0.85,
      hip[0] + 0.85,
      hip[1] - 0.8,
      hip[1] + 0.8,
      hip[2] - 0.8,
      hip[2] + 0.75,
      C.frameD,
      C.frameD,
    );
    const lT = A ? A.legT : 1;
    otaper(
      hip,
      knee,
      L(1.1, 1.55 * lT, wLegs),
      L(1.3, 2.0 * lT, wLegs),
      L(1.05, 1.05 * lT, wLegs),
      L(1.25, 1.35 * lT, wLegs),
      C.frame,
      C.frameD,
    ); // thigh: thick at the hip, slims to the knee
    otaper(
      knee,
      foot,
      L(1.2, 1.3 * lT, wLegs),
      L(1.5, 1.7 * lT, wLegs),
      L(1.2, 2.25 * lT, wLegs),
      L(1.5, 3.0 * lT, wLegs),
      C.gun,
      C.gunD,
    ); // greave: slim at the knee, FLARES down over the ankle
    // knee cap: a real armour plate riding the joint, big enough to READ the bend
    box(
      knee[0] + 0.25,
      knee[0] + 1.6,
      knee[1] - 0.95,
      knee[1] + 0.95,
      knee[2] - 0.85,
      knee[2] + 0.95,
      C.hullB,
      C.hullD,
    );
    // foot: ARTICULATED ankle once the legs lock -- a heel->toe slab pitched by the gait
    // (heel-strike lands toes-up, toe-off pushes the heel high) and by the air (toes point on
    // the rise, flex up to meet the landing). During the morph the foot stays a keyed block.
    const fL = A ? A.footL : 1,
      fW = A ? A.footW : 1; // foot length / width tuners (1 = unchanged)
    if (wLegs > 0.999) {
      const gaitHeel =
        fn < SFRAC ? Math.pow(Math.max(0, (fn / SFRAC - 0.68) / 0.32), 1.2) * 1.0 * gm : 0; // toe-off: heel drives up late in stance
      const gaitToe =
        fn >= SFRAC ? Math.max(0, ((fn - SFRAC) / (1 - SFRAC) - 0.55) / 0.45) * 0.6 * gm : 0; // toes up to meet the ground late in swing
      const airToe = -1.05 * tuck + 0.7 * reach; // point ballistic, flex for the ground
      const heelP = [foot[0] - 1.8 * fL, foot[1], foot[2] + gaitHeel];
      const toeP = [
        foot[0] + 2.5 * fL,
        foot[1],
        Math.max(foot[2] - 0.45, foot[2] + gaitToe + airToe),
      ];
      otaper(heelP, toeP, 2.55 * fW, 1.5, 1.9 * fW, 1.0, C.gun, C.gunD); // the foot: heel block tapering to the toe, pitched at the ankle
      box(
        heelP[0] - 0.4 * fL,
        heelP[0] + 0.9 * fL,
        foot[1] - 1.0 * fW,
        foot[1] + 1.0 * fW,
        heelP[2],
        heelP[2] + 1.3,
        C.gunD,
        C.frameD,
      ); // heel block
    } else {
      box(
        foot[0] - 2.0 * fL,
        foot[0] + 0.7 * fL,
        foot[1] - 1.25 * fW,
        foot[1] + 1.25 * fW,
        foot[2] - 0.55,
        foot[2] + 0.85,
        C.gun,
        C.gunD,
      );
      box(
        foot[0] + 0.5 * fL,
        foot[0] + 2.7 * fL,
        foot[1] - 1.1 * fW,
        foot[1] + 1.1 * fW,
        foot[2] - 0.55,
        foot[2] + 0.45,
        C.gun,
        C.gunD,
      );
    }
    // FRONT wheel -> heel hub (rides the foot joint)
    const wf = LP(
      [8, side * 6, 2.7],
      [foot[0] - 1.3, side * 2.257 * (A ? A.legSpread : 1), foot[2] + 0.5], // 0.74 baked (was 3.05)
      wWFront,
    );
    wheelP(wf[0], wf[1], wf[2], L(2.7, 1.4, wWFront), L(1.35, 0.6, wWFront), side, wWFront * 7);
    // MID wheel -> hip hub
    const wm = LP([0, side * 6, 2.7], [0, side * 2.183 * (A ? A.legSpread : 1), 8.0 + bob], wWMid); // 0.74 baked (was 2.95)
    wheelP(wm[0], wm[1], wm[2], L(2.7, 1.5, wWMid), L(1.35, 0.62, wWMid), side, wWMid * 6);
    // REAR wheel -> shoulder hub
    const wr = LP([-8, side * 6, 2.7], [-1.1, side * 4.7, 13.4 + bob], wWRear);
    wheelP(wr[0], wr[1], wr[2], L(2.7, 1.65, wWRear), L(1.35, 0.66, wWRear), side, wWRear * 8);
  }

  // ── TORSO: the hull sections stack (slim core: narrow pelvis, dark waist, tapered chest) ──
  partT(
    [-12.8, -5.2, -4.6, 4.6, 1.7, 3.1],
    [-1.5, 1.5, -1.9, 1.9, 7.5 + bob, 8.9 + bob],
    wHull,
    [0, 0, 0.45, 0.45],
    [0.05, 0.05, 0.12, 0.12],
    C.hullT,
    C.hullT,
    C.hullB,
    C.hullB,
  ); // rear hull -> pelvis (sculpted)
  part(
    [-10, 10, -3.8, 3.8, 0.8, 1.7],
    [-1.4, 1.4, -1.7, 1.7, 7.0 + bob, 7.6 + bob],
    wBelly,
    C.hullD,
    C.hullD,
    C.frameD,
    C.frameD,
  ); // belly -> pelvis underside
  part(
    [-3.6, 1.6, -2.2, 2.2, 5.5, 5.9],
    [-1.3, 1.5, -1.6, 1.6, 8.9 + bob, 9.6 + bob],
    wDeck,
    C.gun,
    C.frameD,
    C.gunD,
    C.frameD,
  ); // roof deck -> waist seam
  part(
    [-5.2, 4.0, -6.0, 6.0, 1.8, 3.3],
    [-1.9, 2.2, -2.5, 2.5, 9.6 + bob, 11.8 + bob],
    wHull,
    C.hullT,
    C.hullT,
    C.hullB,
    C.hullT,
  ); // mid hull -> lower chest (white armour)
  // ── upper chest: a faceted angular composition (no single box) ──
  // center core: a narrow keel rising between the pectorals
  partT(
    [8.2, 10.8, -1.6, 1.6, 1.9, 3.2],
    [-2.0, 2.5, -1.5, 1.5, 11.9 + bob, 14.2 + bob],
    wHull,
    [0.25, 0.1, 0.3, 0.3],
    [0.1, 0.1, 0.4, 0.4],
    C.hullT,
    C.hullT,
    C.hullB,
    C.hullT,
  ); // chest keel (center facet)
  // pectoral plates: per side, an angled facet sloping down-and-outward off the keel
  partT(
    [8.0, 10.6, 1.3, 4.9, 1.9, 3.15],
    [-1.9, 2.4, 1.2, 3.35, 12.4 + bob, 14.55 + bob],
    wHull,
    [0.25, 0.12, 0.1, 1.35],
    [0.12, 0.12, 0.45, 0.25],
    C.hullT,
    C.hullT,
    C.hullB,
    C.hullT,
  ); // right pectoral plate (angled facet)
  partT(
    [8.0, 10.6, -4.9, -1.3, 1.9, 3.15],
    [-1.9, 2.4, -3.35, -1.2, 12.4 + bob, 14.55 + bob],
    wHull,
    [0.25, 0.12, 1.35, 0.1],
    [0.12, 0.12, 0.25, 0.45],
    C.hullT,
    C.hullT,
    C.hullB,
    C.hullT,
  ); // left pectoral plate (angled facet)
  // collar bar: a thin angular clavicle crest closing the composition at the top
  partT(
    [4.3, 7.0, -2.3, 2.3, 3.0, 3.3],
    [-1.5, 1.8, -2.15, 2.15, 14.45 + bob, 15.05 + bob],
    wHull,
    [0.4, 0.25, 0.85, 0.85],
    [0.05, 0.05, 0.1, 0.1],
    C.frameD,
    C.hullB,
    C.frameD,
    C.frameD,
  ); // collar crest (blue trim)
  // waist wedge: a hard V cut between the chest facets and the pelvis
  partT(
    [4.2, 6.8, -2.6, 2.6, 1.85, 2.45],
    [-1.4, 1.9, -2.0, 2.0, 10.9 + bob, 12.3 + bob],
    wHull,
    [0.05, 0.05, 0.15, 0.15],
    [0.2, 0.2, 0.85, 0.85],
    C.gunD,
    C.frameD,
    C.gunD,
    C.frameD,
  ); // waist wedge (dark seam, sharp V)
  part(
    [11.0, 13.0, -1.8, 1.8, 1.6, 2.85],
    [2.1, 2.9, -1.0, 1.0, 11.1 + bob, 12.6 + bob],
    wChest,
    C.hullT,
    C.hullB,
    C.hullD,
    C.hullD,
  ); // nose -> chest core (narrow: white armour frames it)
  part(
    [7.6, 8.4, -3.0, 3.0, 4.35, 4.62],
    [-1.6, 2.0, -3.0, 3.0, 13.7 + bob, 14.15 + bob],
    wDeck,
    C.frameD,
    C.gunD,
    C.frameD,
    C.frameD,
  ); // light bar -> collar vent
  // glacis headlights -> chest lamps (the glow emitters sit on these)
  part(
    [11.4, 12.2, -2.4, -1.3, 2.9, 3.6],
    [2.6, 3.1, -2.0, -1.0, 11.4 + bob, 12.2 + bob],
    wChest,
    C.light,
    C.light,
  );
  part(
    [11.4, 12.2, 1.3, 2.4, 2.9, 3.6],
    [2.6, 3.1, 1.0, 2.0, 11.4 + bob, 12.2 + bob],
    wChest,
    C.light,
    C.light,
  );

  // ── BACKPACK: the cargo rack folds up; the buggy's three rear thrusters become the bot's.
  // TOPOLOGY (no-two-alike): the same sources carry alternate destinations
  // -- exhaust STACKS (the thrusters rise as chimneys, tips igniting on the
  // antenna's lock-last window), a cargo HUMP, or a WINGPACK (the outboard
  // strips become stub wings, the center one a spine fin). LOCKED verbatim. ──
  if (BT === 'STACKS') {
    partT(
      [-9.4, -4.8, -2.6, 2.6, 4.95, 6.0],
      [-3.5, -2.3, -2.0, 2.0, 10.4 + bob, 13.0 + bob],
      wPack,
      [0.3, 0.16, 0.26, 0.26],
      [0.04, 0.04, 0.06, 0.06],
      C.gun,
      C.gun,
      C.gunD,
      C.gunD,
    ); // rack -> the slimmer pack core
    for (let i = -1; i <= 1; i++) {
      partT(
        [-13.2, -12.6, i * 1.6 - 0.6, i * 1.6 + 0.6, 2.5, 3.6],
        [-3.85, -3.2, i * 1.5 - 0.5, i * 1.5 + 0.5, 11.5 + bob, 16.0 + bob + (i === 0 ? 0.7 : 0)],
        wPack,
        [0.22, 0.18, 0.2, 0.2],
        [0, 0, 0.04, 0.04],
        C.gunD,
        C.gunD,
        C.frameD,
        C.frameD,
      ); // thruster -> exhaust CHIMNEY (center stack runs taller)
      partT(
        [-13.0, -12.8, i * 1.6 - 0.2, i * 1.6 + 0.2, 3.3, 3.55],
        [
          -3.78,
          -3.27,
          i * 1.5 - 0.42,
          i * 1.5 + 0.42,
          15.96 + bob + (i === 0 ? 0.7 : 0),
          16.35 + bob + (i === 0 ? 0.7 : 0),
        ],
        W(0.88, 1.0),
        [0.06, 0.06, 0.06, 0.06],
        [0, 0, 0, 0],
        C.light,
        C.light,
      ); // the tip IGNITES as the stack completes (lock-last, like the antenna)
    }
  } else if (BT === 'HUMP') {
    partT(
      [-9.4, -4.8, -2.6, 2.6, 4.95, 6.0],
      [-3.9, -1.9, -2.6, 2.6, 10.2 + bob, 14.2 + bob],
      wPack,
      [0.45, 0.4, 0.5, 0.5],
      [0, 0.1, 0.12, 0.12],
      C.gun,
      C.gun,
      C.gunD,
      C.gunD,
    ); // rack -> the rounded cargo shell: the turtle-back
    for (let i = -1; i <= 1; i++)
      partT(
        [-13.2, -12.6, i * 1.6 - 0.6, i * 1.6 + 0.6, 2.5, 3.6],
        [-4.0, -3.6, i * 1.4 - 0.5, i * 1.4 + 0.5, 10.7 + bob, 11.4 + bob],
        wPack,
        [0.14, 0.1, 0.12, 0.12],
        [0.03, 0.03, 0.03, 0.03],
        C.gunD,
        C.gunD,
        C.frameD,
        C.frameD,
      ); // thrusters -> low vents under the shell
  } else if (BT === 'WINGPACK') {
    partT(
      [-9.4, -4.8, -2.6, 2.6, 4.95, 6.0],
      [-3.4, -2.4, -3.2, 3.2, 11.0 + bob, 13.2 + bob],
      wPack,
      [0.3, 0.16, 0.26, 0.26],
      [0.04, 0.04, 0.06, 0.06],
      C.gun,
      C.gun,
      C.gunD,
      C.gunD,
    ); // rack -> the wide mounting plate
    for (let i = -1; i <= 1; i++)
      partT(
        [-13.2, -12.6, i * 1.6 - 0.6, i * 1.6 + 0.6, 2.5, 3.6],
        i === 0
          ? [-3.9, -3.3, -0.3, 0.3, 13.16 + bob, 15.6 + bob]
          : [
              -3.8,
              -2.6,
              i * 2.7 - 0.45 + i * 1.55,
              i * 2.7 + 0.45 + i * 1.55,
              11.6 + bob,
              12.55 + bob,
            ],
        wPack,
        [0.28, 0.2, 0.1, 0.1],
        [0.04, 0.04, 0, 0],
        C.gunD,
        i === 0 ? C.hullB : C.hullB,
        C.frameD,
        C.frameD,
      ); // outboard thrusters -> stub wings; the center one -> the spine fin
  } else {
    partT(
      [-9.4, -4.8, -2.6, 2.6, 4.95, 6.0],
      [-3.6, -2.2, -2.4, 2.4, 10.4 + bob, 13.4 + bob],
      wPack,
      [0.3, 0.16, 0.26, 0.26],
      [0.04, 0.04, 0.06, 0.06],
      C.gun,
      C.gun,
      C.gunD,
      C.gunD,
    );
    // the buggy's three thrusters are NOT the bot's boosters (those live in the feet + gauntlets):
    // they fold FLAT into the pack as recessed vent strips
    for (let i = -1; i <= 1; i++)
      partT(
        [-13.2, -12.6, i * 1.6 - 0.6, i * 1.6 + 0.6, 2.5, 3.6],
        [-3.95, -3.5, i * 1.5 - 0.58, i * 1.5 + 0.58, 11.3 + bob, 12.1 + bob],
        wPack,
        [0.14, 0.1, 0.12, 0.12],
        [0.03, 0.03, 0.03, 0.03],
        C.gunD,
        C.gunD,
        C.frameD,
        C.frameD,
      );
  }

  // ── PAULDRONS: the side skirts swing up into layered shoulder armour (clear of the chest) ──
  // SHOULDER DRIVE: the armour ROTATES about the shoulder with the arm (a pivot, not a
  // slide) -- pitching forward through the swing's front arc, tipping BACK on the greatsword
  // wind-up coil, committing with the strike, and pitching into the heavy-bolt brace.
  const padDrive = (side) => {
    const pha = ph + (side > 0 ? Math.PI : 0) - 0.12; // mirrors the arms' phase exactly
    const sw = Math.cos(pha) * (2.7 + 1.9 * runW) * gm;
    let ang = sw * 0.055;
    if (ATK && pose.weapon === 'greatsword' && side > 0) {
      ang -= Math.max(0, -ATK.lunge) * 0.3; // the loaded wind-up tips the pad BACK
      ang += Math.max(0, ATK.lunge) * 0.18; // the strike rotates it through
    }
    if (pose.weapon === 'heavybolt') ang += hbAimPre * 0.14; // pitched into the brace
    return ang * padRide;
  };
  // rotate a face range about a shoulder pivot in the x-z plane (the pad's pitch arc)
  const padPivot = (i0, ang, px, pz) => {
    if (Math.abs(ang) < 1e-4) return;
    const ca = Math.cos(ang),
      sa = Math.sin(ang);
    for (let fi = i0; fi < faces.length; fi++) {
      const pts = faces[fi].p;
      for (let pi = 0; pi < pts.length; pi++) {
        const dx = pts[pi][0] - px,
          dz = pts[pi][2] - pz;
        pts[pi][0] = px + dx * ca - dz * sa;
        pts[pi][2] = pz + dx * sa + dz * ca;
      }
    }
  };
  const wPadIn = W(0.42, 0.74); // inner mounts lead, outer slabs follow: layered shoulder motion
  for (const side of [1, -1]) {
    const padAng = padDrive(side);
    const padI0 = faces.length; // the armor pieces emitted below rotate about the shoulder
    const yF = side > 0 ? [5.3, 5.75] : [-5.75, -5.3];
    const yD = side > 0 ? [3.7, 5.6] : [-5.6, -3.7];
    const yDi = side > 0 ? [3.4, 4.5] : [-4.5, -3.4];
    partT(
      [2.4, 5.2, yF[0], yF[1], 3.1, 4.0],
      [-1.8, 2.1, yD[0], yD[1], 12.5 + bob, 14.8 + bob],
      W(0.5, 0.84),
      side > 0 ? [0.2, 0.2, 0.55, 0.05] : [0.2, 0.2, 0.05, 0.55],
      side > 0 ? [0.3, 0.3, 0.05, 0.7] : [0.3, 0.3, 0.7, 0.05],
      C.hullD,
      C.hullT,
      C.frameD,
      C.hullB,
    ); // pauldron: angled pad (outer-lower chamfer, inner-top taper), blue trim
    // cap plate: a second, steeper armor layer overlapping the pad's crown (layered read)
    partT(
      [2.9, 4.7, yF[0] + side * 0.06, yF[1] - side * 0.06, 3.55, 3.95],
      [
        -1.2,
        1.5,
        side > 0 ? yD[0] + 0.7 : yD[0] - 0.02,
        side > 0 ? yD[1] + 0.02 : yD[1] - 0.7,
        14.1 + bob,
        15.15 + bob,
      ],
      W(0.55, 0.88),
      side > 0 ? [0.35, 0.2, 0.15, 1.0] : [0.35, 0.2, 1.0, 0.15],
      side > 0 ? [0.1, 0.1, 0.05, 0.35] : [0.1, 0.1, 0.35, 0.05],
      C.hullT,
      C.hullT,
      C.hullB,
      C.hullD,
    ); // pauldron cap plate (steep overlapping layer)
    // edge blade: a thin canted trim plate riding the pad's outer face (blue accent)
    partT(
      [2.6, 5.0, side > 0 ? yF[1] - 0.18 : yF[0], side > 0 ? yF[1] : yF[0] + 0.18, 3.2, 3.9],
      [
        -1.55,
        1.85,
        side > 0 ? yD[1] - 0.12 : yD[0] - 0.32,
        side > 0 ? yD[1] + 0.32 : yD[0] + 0.12,
        12.7 + bob,
        14.45 + bob,
      ],
      W(0.52, 0.86),
      [0.85, 0.25, 0, 0],
      [0.1, 0.6, 0, 0],
      C.hullB,
      C.hullB,
      C.hullD,
      C.hullD,
    ); // pauldron edge blade (canted blue trim)
    padPivot(padI0, padAng, 0.2, 13.0 + bob); // the armor PIVOTS about the shoulder
    part(
      [-1.4, 1.0, yF[0], yF[1], 3.0, 3.9],
      [-1.0, 1.4, yDi[0], yDi[1], 11.6 + bob, 12.6 + bob],
      wPadIn,
      C.hullD,
      C.frameD,
      C.frameD,
      C.frameD,
    );
    // ── PAULDRON ASYMMETRY (no-two-alike, cosmetic): one shoulder carries
    // the mass. A uniform inflate of every armor face about the SHOULDER
    // PIVOT (the same anchor padPivot rotates around), so the grown pad
    // still swings true through the gait and the weapon drives. The arms
    // beneath are untouched -- both stay locked to the HB brace. ──
    if (PAS !== 0) {
      const pSc = side === PAS ? 1.26 : 0.9;
      const py = side * 4.6,
        pz = 13.0 + bob,
        px = 0.15;
      const seen = new Set();
      for (let i = padI0; i < faces.length; i++)
        for (const p of faces[i].p) {
          if (seen.has(p)) continue;
          seen.add(p);
          p[0] = px + (p[0] - px) * pSc;
          p[1] = py + (p[1] - py) * pSc;
          p[2] = pz + (p[2] - pz) * pSc;
        }
    }
  }

  // ── HEAVY BOLT frame: one bore axis drives BOTH hands. pose.gun.aim blends
  // the CLASSIC LOW READY (muzzle down ~35 deg, arms relaxed, stock in the
  // shoulder pocket) up to the leveled firing hold (support elbow down, the
  // gun driven at the target). The live cycle (fire / lob) adds recoil along
  // the bore, muzzle climb, the thrown bolt block, and the body rock. Both
  // hand targets are DESIGNED inside the arms' honest reach across the whole
  // envelope (the lockstep rule, applied from day one). ──
  let HB = null;
  if (pose.weapon === 'heavybolt') {
    const G = pose.gun || {};
    const F = G.fire ? sampleGun(0, G.fire.t) : G.lob ? sampleGun(1, G.lob.t) : null;
    const aim = G.aim == null ? 0 : Math.max(0, Math.min(1, G.aim));
    const bore = -0.62 + (ST.hbBore || 0) + 0.62 * aim + (F ? F.pitch : 0); // low ready -> level (+ the cycle's climb)
    const ad = [Math.cos(bore), 0, Math.sin(bore)];
    // a GIANT cannon: heavier recoil drive, and the mass reads in the whole body --
    // counterweight back-lean at the low carry, a braced forward lean at full aim
    const kickK = ST.hbKick == null ? 1 : ST.hbKick;
    const rec = (F ? F.recoil : 0) * 0.8 * kickK;
    // THE WELD (the sword's proven principle, adapted): gait enters at the REAR target.
    // fore = rear + bore-frame offsets, so perturbing rear alone translates gun + BOTH
    // grips as one rigid mass -- the cannon rides the mech instead of hanging in world
    // space while the body bounces around it. Bob slightly damped (heavy mass lags a
    // touch); a gentle stride sway works the carry with the gait.
    const hbRide = bob * 0.85;
    const hbSway = Math.cos(ph) * gm * (0.35 + 0.3 * runW);
    const rear = [
      1.55 + (ST.hbRearX || 0) + 0.55 * aim - ad[0] * rec + breath * 0.08 + hbSway,
      1.8 + (ST.hbRearY || 0),
      9.9 + (ST.hbRearZ || 0) + 0.9 * aim - ad[2] * rec + breath * 0.22 + hbRide,
    ];
    const up0 = [-ad[2], 0, ad[0]];
    // support hand on the UNDER-BARREL fore grip (down off the bore: the classic heavy hold)
    const foreD = 2.8 + (ST.hbForeD || 0),
      foreDrop = -0.7 + (ST.hbForeDrop || 0);
    const fore = [
      rear[0] + ad[0] * foreD + up0[0] * foreDrop,
      0.55 + (ST.hbForeY || 0),
      rear[2] + ad[2] * foreD + up0[2] * foreDrop,
    ];
    HB = {
      ad,
      rear,
      fore,
      rec,
      bolt: F ? F.bolt : 0,
      glow: F ? F.glow : 0.12, // the pilot simmer at rest
      bodyPitch:
        (F ? F.bodyPitch * 1.5 * kickK : 0) +
        (0.04 * (1 - aim) - 0.045 * aim) * (ST.hbLean == null ? 1 : ST.hbLean),
      lunge: F ? F.lunge * 1.25 * kickK : 0,
    };
  }
  // ── ARMS: IK elbows (bend back), slim upper arm, OVERSIZED forearm, heavy fist ──
  for (const side of [1, -1]) {
    const pha = ph + (side > 0 ? Math.PI : 0) - 0.12; // a TIGHT trail behind the legs
    // STRONG arm carriage: a compact, punchy arc (not a long loose pendulum), hands carried
    // high on bent elbows, crisp snap on the drive
    const sw = Math.cos(pha) * (2.7 + 1.9 * runW) * gm;
    const pump = Math.pow(Math.max(0, Math.sin(pha)), 0.65) * (1.6 + 0.9 * runW) * gm;
    const tuckA = Math.max(0, -Math.sin(pha)) * 0.5 * gm; // and tuck low on the back-swing
    // the weapon-side shoulder COILS on the wind-up (wind-up keys carry
    // negative lunge): it rises as the body loads, drops through the release.
    // Gated by (1 - cw): the coil belongs to the LOADED wind-up -- at the
    // carry seam it dies, so the shoulder never lifts away from a hand that
    // is still at rest (the entry-blend overreach transient).
    const coil =
      ATK && pose.weapon === 'greatsword' && side > 0
        ? Math.max(0, -ATK.lunge) * 1.1 * (1 - ATK.cw)
        : 0;
    const shD = [0.2, side * 4.2 * (A ? A.shoW : 1), (A ? A.z(12.7) : 12.7) + bob + coil];
    // idle guard: fists raised and forward, lead hand higher, micro-circling with the breath
    const guardX = (2.1 + (ST.guardX || 0) + Math.sin(idT * 1.3 + side) * 0.16) * rdy,
      guardZ =
        ((side > 0 ? 3.4 + (ST.lead || 0) : 2.6) +
          (ST.guardZ || 0) +
          Math.cos(idT * 1.1 + side * 0.7) * 0.13) *
          rdy +
        breath * 0.4;
    // forward swing pulls slightly CROSS-BODY (follow-through), back-swing flares out
    let handY = side * (4.45 + (ST.spread || 0)) - sw * 0.07 * side; // barely any cross-body drift
    let handD = [
      sw + guardX + (ST.idleX || 0) * (1 - rdy),
      handY,
      7.8 + (ST.idleZ || 0) * (1 - rdy) + 1.1 * runW + pump - tuckA + guardZ,
    ]; // fists carried HIGH on bent elbows
    if (airW > 0.001 && !HB) {
      // airborne: arms flare up and OUT for balance (higher on the ascent).
      // A held two-hander never flares: the grip is the grip.
      handY = side * (4.45 + 0.9 * airW);
      handD = [L(handD[0], 1.2, airW), handY, L(handD[2], 9.6 + 1.6 * tuck, airW)];
    }
    if (HB) {
      // TWO-HAND HOLD: firing hand on the rear grip, support hand crossed to
      // the foregrip under the bore. The gait swing dies entirely -- a held
      // two-hander is carried by the body, not pumped by the arms.
      handD =
        side > 0
          ? [HB.rear[0], side * HB.rear[1], HB.rear[2]]
          : [HB.fore[0], HB.fore[1], HB.fore[2]];
      handY = handD[1];
    }
    if (ATK && pose.weapon === 'greatsword' && side < 0) {
      // OFF-ARM COUNTERBALANCE: the free arm works AGAINST the strike --
      // sweeping back as the body lunges in, riding up a touch on the
      // committed hit. Real swings are whole-body: the empty hand is never
      // just a passenger.
      handD = [
        handD[0] - ATK.lunge * 0.55,
        handD[1] - side * Math.abs(ATK.yawSh) * 1.4,
        handD[2] + Math.max(0, ATK.lunge) * 0.45,
      ];
      handY = handD[1];
    }
    // ── WEAPON ARM (optional; absent pose.weapon leaves everything above untouched) ──
    // The RIGHT arm stops gait-swinging and HOLDS the weapon STEADY: a heavy
    // one-hand low carry (tip trailing, breathing at rest, no gait sway -- the
    // blade does not wobble with the stride). During an attack the sampled ATK
    // frame drives the hand target + blade direction, blended back to the live
    // carry through its cw channel - so every swing leaves from and returns to
    // the true stance.
    let bladeDir = null; // unit vector hand -> tip while a weapon is held
    let carryWeld = null; // rest target + dial dir: resolved against the live forearm post-IK
    let bladeGlow = 0;
    let gripC = null; // the palm point the weapon is gripped at
    if (pose.weapon === 'greatsword' && side > 0) {
      const NRM = (v) => {
        const l = Math.hypot(v[0], v[1], v[2]) || 1e-4;
        return [v[0] / l, v[1] / l, v[2] / l];
      };
      // the carry is MAC'S DIAL: pose.carry = { dir:[x,y,z], pos:[x,z] }
      // overrides orientation + hand placement live from the editor sliders
      // (y in dir is authored for the right side; pos keeps the side lane).
      // Defaults: MAC'S LOCKED carry (eye-tuned 2026-06-11): low-forward
      // blade, pitch 21 / yaw 9, hand at fwd 2.3 / height 7.7. Breath sway
      // + gait ride either way.
      const cv = pose.carry;
      const swayK = (ST.carrySway == null ? 1 : ST.carrySway) * rdy;
      // idle sword life: the figure-8 drift (two incommensurate rates over
      // ~9s) rides the HAND TARGET, so the arm IK carries the sway and the
      // blade stays rigid in the grip -- weapon + arm move as ONE. (Was a
      // blade-direction wobble the forearm never followed.)
      // anatomy-relative carry: the dial's hand placement is authored
      // against the LOCKED shoulder [0.2, 4.2, 12.7]; under genome dims the
      // same RELATIVE stance rides the live shoulder, scaled by the arm --
      // so every anatomy carries the sword at Mac's locked read. dims
      // absent = the authored absolutes verbatim.
      const cAL = A ? A.armL : 1;
      const cbx = A
        ? 0.2 + ((cv && cv.pos ? cv.pos[0] : 2.3) - 0.2) * cAL
        : cv && cv.pos
          ? cv.pos[0]
          : 2.3;
      const cby = A ? 4.2 * A.shoW + (5.15 - 4.2) * cAL : 5.15;
      const cbz = A
        ? A.z(12.7) + ((cv && cv.pos ? cv.pos[1] : 7.7) - 12.7) * cAL
        : cv && cv.pos
          ? cv.pos[1]
          : 7.7;
      // ── WALK STANCE: a second carry eased in by mov. At a standstill (mov 0)
      // it contributes nothing -- the rest carry is the LOCKED hold byte-for-
      // byte; pushing the stick eases the hand + blade to the walk pose, easing
      // off returns to the hold. The default IS MAC'S LOCK (walk pitch -29 /
      // yaw -1 / hand -3.0 / height 10.9, captured 2026-06-16); the editor
      // overrides via pose.carryWalk while tuning.
      let bx = cbx,
        bz = cbz;
      let cd0 =
        cv && cv.dir ? [cv.dir[0], side * cv.dir[1], cv.dir[2]] : [0.9221, side * 0.146, 0.3584];
      const cw = pose.carryWalk;
      if (mov > 0.0001) {
        const wp0 = cw && cw.pos ? cw.pos[0] : -3;
        const wp1 = cw && cw.pos ? cw.pos[1] : 10.9;
        const wfx = A ? 0.2 + (wp0 - 0.2) * cAL : wp0;
        const wfz = A ? A.z(12.7) + (wp1 - 12.7) * cAL : wp1;
        bx = L(cbx, wfx, mov);
        bz = L(cbz, wfz, mov);
        const wd =
          cw && cw.dir
            ? [cw.dir[0], side * cw.dir[1], cw.dir[2]]
            : [0.8745, side * -0.0153, -0.4848];
        cd0 = LP(cd0, wd, mov);
      }
      const carry = [
        bx + Math.sin(idT * 1.15) * 0.14 * rdy + Math.sin(idT * 0.83) * 0.26 * swayK,
        side * cby + Math.cos(idT * 0.61 + 0.9) * 0.18 * swayK,
        bz + breath * 0.5 + Math.sin(idT * 0.47 + 2.1) * 0.1 * swayK,
      ];
      // the dial direction is authored at the REST pose; the weld below
      // re-expresses it against the live forearm every frame
      const carryDir = NRM(cd0);
      carryWeld = {
        rest: [bx, side * cby, bz], // MIRROR the live carry base (anatomy-true)
        dir: carryDir,
      };
      if (ATK) {
        handD = LP(ATK.pos, carry, ATK.cw);
        // CHARGE TREMBLE: past full burn (the nova raise) the weapon hand
        // quivers under the load -- a fine deterministic shiver, never noise
        const over = Math.max(0, ATK.glow - 1.2);
        if (over > 0) {
          handD = [
            handD[0] + Math.sin(idT * 47) * 0.09 * over,
            handD[1],
            handD[2] + Math.sin(idT * 53 + 1.7) * 0.09 * over,
          ];
        }
        // the blade is RIGIDLY GRIPPED: its direction is this frame's
        // choreography, never a lagged sample -- a held sword cannot trail
        // its own wrist. The follow-through read belongs to the smear.
        bladeDir = NRM(LP(ATK.dir, carryDir, ATK.cw));
        bladeGlow = ATK.glow;
      } else {
        handD = carry;
        bladeDir = carryDir;
        bladeGlow = 0.25;
      }
      handY = handD[1];
    }
    // the IK STRETCH LIMIT rides the WEAPON ARM only: attack keys + the editor
    // hand dials can ask for targets at or past full reach, and the cap keeps
    // the elbow off ramrod-lock there. The bare gait arms stay legacy -- the
    // sprint pump is TUNED to throw the hands to ~98% reach and must not change.
    // DURING A SWING the cap tightens further (ATK_ARM_STRETCH, eased back to
    // the carry cap through cw): the strike reads through the body's lunge and
    // the blade, never through a hyper-reached arm.
    const wepCap = ATK
      ? ATK_ARM_STRETCH + (ARM_MAX_STRETCH - ATK_ARM_STRETCH) * ATK.cw
      : ARM_MAX_STRETCH;
    if (HB) {
      // REACH CLAMP (audit 2026-06-11): the HB grips are DIAL-driven; at dynamic extremes
      // (recoil + gait + aim stacking) a target can exit the arm's honest planar reach and
      // the drawn forearm would rubber-stretch. Project the target back toward the shoulder
      // in ik2's own plane; in-reach poses (everything Mac tuned) are byte-identical.
      const rdx = handD[0] - shD[0],
        rdz = handD[2] - shD[2];
      const rd = Math.hypot(rdx, rdz),
        rCap = (3.0 + 3.5) * ARM_MAX_STRETCH;
      if (rd > rCap) {
        const rk = rCap / rd;
        handD[0] = shD[0] + rdx * rk;
        handD[2] = shD[2] + rdz * rk;
      }
    }
    const aL = A ? A.armL : 1;
    let elbD = ik2(
      shD,
      handD,
      3.0 * aL,
      3.5 * aL,
      -1,
      bladeDir ? wepCap : HB ? ARM_MAX_STRETCH : undefined,
    );
    // HB elbow FLARE dials: blend the elbow's pole from its empirical sagittal direction
    // toward pure outward -- the arm's last positional degree of freedom, per side
    if (HB) {
      const fk = Math.max(0, Math.min(1, (side > 0 ? ST.hbElbR : ST.hbElbL) || 0));
      if (fk > 0.001) {
        const mid = [(shD[0] + handD[0]) / 2, (shD[1] + handD[1]) / 2, (shD[2] + handD[2]) / 2];
        const pole = [
          (elbD[0] - mid[0]) * (1 - fk),
          (elbD[1] - mid[1]) * (1 - fk) + side * 2.2 * fk,
          (elbD[2] - mid[2]) * (1 - fk),
        ];
        elbD = ik2Pole(shD, handD, 3.0, 3.5, pole, ARM_MAX_STRETCH);
      }
    }
    if (carryWeld) {
      // ── WELD the carry to the FOREARM. The dial direction is authored at
      // the rest pose; rotating it by the forearm's rest->live swing means
      // every arm motion (breath, sway, gait, tremble) carries the sword with
      // it. The sword NEVER animates on its own -- it is always driven by the
      // arm (Mac, 2026-06-11). ──
      // the REST pose is the authoring pose: static shoulder (MIRRORS shD's
      // base [0.2, side*4.2, 12.7] with bob/coil zeroed) + the pure dial hand
      const rSh = [0.2, side * 4.2 * (A ? A.shoW : 1), A ? A.z(12.7) : 12.7]; // MIRROR shD base, anatomy-true
      const rEl = ik2(rSh, carryWeld.rest, 3.0 * aL, 3.5 * aL, -1, ARM_MAX_STRETCH); // MIRROR elbD segment lengths
      let rfx = carryWeld.rest[0] - rEl[0],
        rfy = carryWeld.rest[1] - rEl[1],
        rfz = carryWeld.rest[2] - rEl[2];
      const rfl = Math.hypot(rfx, rfy, rfz) || 1e-4;
      rfx /= rfl;
      rfy /= rfl;
      rfz /= rfl;
      // the live forearm reference drops the oscillating GAIT bob (gaitBob), so
      // the stride never rotates the blade -- the sword no longer wobbles with
      // each step (and worse at a run). breath / sprint offset / attack coil all
      // remain in shD, so the rest hold and the swing are unchanged.
      const shStable = [shD[0], shD[1], shD[2] - gaitBob];
      const lEl = ik2(shStable, handD, 3.0 * aL, 3.5 * aL, -1, ARM_MAX_STRETCH);
      let lfx = handD[0] - lEl[0],
        lfy = handD[1] - lEl[1],
        lfz = handD[2] - lEl[2];
      const lfl = Math.hypot(lfx, lfy, lfz) || 1e-4;
      lfx /= lfl;
      lfy /= lfl;
      lfz /= lfl;
      // Rodrigues: rotate the dial dir by the swing taking the rest forearm to the live one
      let ax = rfy * lfz - rfz * lfy,
        ay = rfz * lfx - rfx * lfz,
        az = rfx * lfy - rfy * lfx;
      const sA = Math.hypot(ax, ay, az);
      const cA = Math.max(-1, Math.min(1, rfx * lfx + rfy * lfy + rfz * lfz));
      let wd = carryWeld.dir;
      if (sA > 1e-5) {
        ax /= sA;
        ay /= sA;
        az /= sA;
        const d = carryWeld.dir;
        const k = ax * d[0] + ay * d[1] + az * d[2];
        wd = [
          d[0] * cA + (ay * d[2] - az * d[1]) * sA + ax * k * (1 - cA),
          d[1] * cA + (az * d[0] - ax * d[2]) * sA + ay * k * (1 - cA),
          d[2] * cA + (ax * d[1] - ay * d[0]) * sA + az * k * (1 - cA),
        ];
      }
      if (ATK) {
        const bx = L(ATK.dir[0], wd[0], ATK.cw),
          by = L(ATK.dir[1], wd[1], ATK.cw),
          bz = L(ATK.dir[2], wd[2], ATK.cw);
        const bl = Math.hypot(bx, by, bz) || 1e-4;
        bladeDir = [bx / bl, by / bl, bz / bl];
      } else {
        bladeDir = wd;
      }
    }
    const sh = LP([2.2, side * 4.7, 2.7], shD, wArms);
    const elb = LP([6.6, side * 4.7, 2.5], elbD, wArms);
    const hand = LP([10.4, side * 4.5, 2.4], handD, wArms);
    walkerPose.fists[side > 0 ? 0 : 1] = hand;
    walkerPose.fistFrames[side > 0 ? 0 : 1] = limbFrame(elb, hand, 0); // wrist orientation export
    box(
      sh[0] - 0.9,
      sh[0] + 0.9,
      sh[1] - 0.85,
      sh[1] + 0.85,
      sh[2] - 0.85,
      sh[2] + 0.8,
      C.frameD,
      C.frameD,
    ); // shoulder pivot
    const aT = A ? A.armT : 1;
    otaper(
      sh,
      elb,
      L(1.0, 1.5 * aT, wArms),
      L(1.1, 1.8 * aT, wArms),
      L(1.0, 0.95 * aT, wArms),
      L(1.1, 1.1 * aT, wArms),
      C.frame,
      C.frameD,
    ); // upper arm: deltoid mass slimming into the elbow
    box(
      elb[0] - 0.75,
      elb[0] + 0.85,
      elb[1] - 0.75,
      elb[1] + 0.75,
      elb[2] - 0.7,
      elb[2] + 0.7,
      C.gunD,
      C.frameD,
    ); // elbow pad
    otaper(
      elb,
      hand,
      L(1.2, 1.3 * aT, wArms),
      L(1.4, 1.6 * aT, wArms),
      L(1.2, 2.3 * aT, wArms),
      L(1.4, 2.95 * aT, wArms),
      C.gun,
      C.gunD,
    ); // gauntlet: slim at the elbow, BELLING over the wrist
    if (bladeDir && wArms > 0.999) {
      // ── the GRIPPING HAND, modeled like an actual grip. The FIST belongs to
      // the ARM (its mass continues the forearm line); the BAR CROSSES it. The
      // grip sits in FRONT of the palm - offset off the wrist line, the way a
      // handle sits across a real hand - with the pommel jutting out the pinky
      // side, finger straps wrapped OVER the bar, and a thumb nub locking it
      // toward the guard. The blade hangs from the HAND, never from the
      // forearm's centerline, and a hard wrist-cock floor keeps the blade at
      // least ~20 degrees off the forearm axis so no animation frame can ever
      // collapse into a welded straight line. ──
      let fdx = hand[0] - elb[0],
        fdy = hand[1] - elb[1],
        fdz = hand[2] - elb[2];
      const fdl = Math.hypot(fdx, fdy, fdz) || 1e-4;
      fdx /= fdl;
      fdy /= fdl;
      fdz /= fdl;
      // wrist-cock floor: rotate the blade away from the forearm axis if the
      // authored direction drifts too close to it
      {
        const MINCOS = 0.94; // ~20 degrees
        const dt0 = bladeDir[0] * fdx + bladeDir[1] * fdy + bladeDir[2] * fdz;
        if (Math.abs(dt0) > MINCOS) {
          let px = bladeDir[0] - fdx * dt0,
            py = bladeDir[1] - fdy * dt0,
            pz = bladeDir[2] - fdz * dt0;
          let pl = Math.hypot(px, py, pz);
          if (pl < 1e-4) {
            px = -fdz;
            py = 0;
            pz = fdx; // degenerate: pick any perpendicular in the sagittal plane
            pl = Math.hypot(px, py, pz) || 1e-4;
          }
          px /= pl;
          py /= pl;
          pz /= pl;
          const sgn = dt0 >= 0 ? 1 : -1;
          const sinm = Math.sqrt(1 - MINCOS * MINCOS);
          bladeDir = [
            fdx * MINCOS * sgn + px * sinm,
            fdy * MINCOS * sgn + py * sinm,
            fdz * MINCOS * sgn + pz * sinm,
          ];
        }
      }
      const d3 = bladeDir;
      // hand frame: lateral n = blade x forearm; palm-forward p = n x forearm
      let nx = d3[1] * fdz - d3[2] * fdy,
        ny = d3[2] * fdx - d3[0] * fdz,
        nz = d3[0] * fdy - d3[1] * fdx;
      const nl = Math.hypot(nx, ny, nz) || 1e-4;
      nx /= nl;
      ny /= nl;
      nz /= nl;
      let px2 = ny * fdz - nz * fdy,
        py2 = nz * fdx - nx * fdz,
        pz2 = nx * fdy - ny * fdx;
      const pl2 = Math.hypot(px2, py2, pz2) || 1e-4;
      px2 /= pl2;
      py2 /= pl2;
      pz2 /= pl2;
      // keep palm-forward on the blade's side of the arm (the grip sits where the blade leaves)
      if (px2 * d3[0] + py2 * d3[1] + pz2 * d3[2] < 0) {
        px2 = -px2;
        py2 = -py2;
        pz2 = -pz2;
      }
      // wrist block caps the forearm; the fist mass CONTINUES THE ARM
      obox(
        hand,
        [hand[0] + fdx * 0.7, hand[1] + fdy * 0.7, hand[2] + fdz * 0.7],
        1.55,
        1.65,
        C.frameD,
        C.frameD,
      );
      const palmC = [hand[0] + fdx * 1.5, hand[1] + fdy * 1.5, hand[2] + fdz * 1.5];
      obox(
        [palmC[0] - fdx * 0.85, palmC[1] - fdy * 0.85, palmC[2] - fdz * 0.85],
        [palmC[0] + fdx * 0.85, palmC[1] + fdy * 0.85, palmC[2] + fdz * 0.85],
        2.15,
        2.2,
        C.gunD,
        C.frameD,
      );
      // THE BAR CROSSES THE HAND: the grip point sits a half-fist in FRONT of the palm
      const gripP = [palmC[0] + px2 * 1.0, palmC[1] + py2 * 1.0, palmC[2] + pz2 * 1.0];
      const at3 = (p, k) => [p[0] + d3[0] * k, p[1] + d3[1] * k, p[2] + d3[2] * k];
      // finger straps: two bands wrapping from the fist face OVER the bar
      for (const fk of [-0.55, 0.45])
        obox(
          [
            palmC[0] + px2 * 0.55 + d3[0] * fk,
            palmC[1] + py2 * 0.55 + d3[1] * fk,
            palmC[2] + pz2 * 0.55 + d3[2] * fk,
          ],
          [
            gripP[0] + px2 * 0.45 + d3[0] * fk,
            gripP[1] + py2 * 0.45 + d3[1] * fk,
            gripP[2] + pz2 * 0.45 + d3[2] * fk,
          ],
          1.1,
          0.85,
          C.gunD,
          C.frameD,
        );
      // thumb: locks the bar from the guard side
      obox(
        at3([palmC[0] + px2 * 0.5, palmC[1] + py2 * 0.5, palmC[2] + pz2 * 0.5], 0.9),
        at3(gripP, 1.05),
        0.75,
        0.75,
        C.gun,
        C.gunD,
      );
      walkerPose.fists[0] = palmC; // the plume anchor rides the true hand
      gripC = gripP;
    } else {
      // the fist, CONTINUOUS through the morph (audit fix 2026-06-11): it was a keyed
      // world-aligned block that SNAPPED to a wrist-aligned box the instant wArms crossed
      // 0.999 (a one-frame 5-unit pop at m~0.845). Now one oriented box whose direction
      // blends from the keyed downward read into the forearm's line over the window's last
      // 3% -- the fist visibly swivels and LOCKS into the wrist as the arm finishes.
      const fdx = hand[0] - elb[0],
        fdy = hand[1] - elb[1],
        fdz = hand[2] - elb[2];
      const fdl = Math.hypot(fdx, fdy, fdz) || 1e-4;
      const bk = Math.max(0, Math.min(1, (wArms - 0.97) / 0.03)); // 0 keyed -> 1 wrist-locked
      const dx2 = (fdx / fdl) * bk,
        dy2 = (fdy / fdl) * bk,
        dz2 = (fdz / fdl) * bk - (1 - bk);
      const dl2 = Math.hypot(dx2, dy2, dz2) || 1e-4;
      const fEnd = [
        hand[0] + (dx2 / dl2) * 1.9,
        hand[1] + (dy2 / dl2) * 1.9,
        hand[2] + (dz2 / dl2) * 1.9,
      ];
      obox(hand, fEnd, 2.05 + 0.25 * (1 - bk), 2.15 + 0.05 * (1 - bk), C.gunD, C.frameD); // heavy fist
    }
    // ── PLASMA GREATSWORD: one-handed, immense mechanical power. A dark
    // industrial spine with a live plasma channel down the cutting edge; the
    // channel simmers at idle, runs HOT through a swing's strike frame, and
    // charges past white through the nova raise. Built on the wrist so it
    // rides every IK frame with zero drift. ──
    if (bladeDir && gripC && wArms > 0.999) {
      const d3 = bladeDir;
      const at3 = (p, k) => [p[0] + d3[0] * k, p[1] + d3[1] * k, p[2] + d3[2] * k];
      const bladeI0 = faces.length; // everything emitted below twists as one rigid piece
      // strike flare: rides the existing glow key -- only the hot peak widens the blade
      const flareK = 1 + 0.16 * Math.max(0, Math.min(1, (bladeGlow - 0.75) / 0.45));
      // edge-normal: perpendicular to the blade in its swing plane
      let ex = -d3[2],
        ez = d3[0];
      const el2 = Math.hypot(ex, ez) || 1e-4;
      ex /= el2;
      ez /= el2;
      const PLASMA = C.plasma || [125, 232, 243]; // genome hook (morphgen); default = the locked cyan
      const PLASMA_HOT = C.plasmaHot || [235, 252, 255];
      const g = Math.max(0, Math.min(1.4, bladeGlow));
      const edgeCol = [
        Math.min(255, (PLASMA[0] + (PLASMA_HOT[0] - PLASMA[0]) * Math.min(1, g) + 0.5) | 0),
        Math.min(255, (PLASMA[1] + (PLASMA_HOT[1] - PLASMA[1]) * Math.min(1, g) + 0.5) | 0),
        Math.min(255, (PLASMA[2] + (PLASMA_HOT[2] - PLASMA[2]) * Math.min(1, g) + 0.5) | 0),
      ];
      // the bar passes THROUGH the fist: pommel well below it, guard well above
      const pommel = at3(gripC, -2.3);
      const guardC = at3(gripC, 1.5);
      obox(pommel, guardC, 0.8, 0.85, C.gunD, C.frameD); // the grip bar (slimmer than the fist)
      obox(at3(gripC, -2.5), at3(gripC, -2.0), 1.2, 1.25, C.gun, C.gunD); // pommel counterweight cap
      // crossguard: a heavy transverse block with vent cheeks
      obox(
        [guardC[0] - ex * 1.7, guardC[1], guardC[2] - ez * 1.7],
        [guardC[0] + ex * 1.7, guardC[1], guardC[2] + ez * 1.7],
        1.05,
        1.1,
        C.gun,
        C.gunD,
      );
      obox(at3(guardC, 0.15), at3(guardC, 0.85), 1.5, 0.7, edgeCol, C.frameD); // ricasso energy vent
      // ── the blade, FORGED: flowing tapered segments to a true point. The spine flats
      // carry the armour metals (they catch light like the hull, so the sword reads as a
      // physical object at every angle), with bright bevel catch-lines down both flats. ──
      const b1 = at3(guardC, 0.7),
        b2 = at3(guardC, 6.2),
        b3 = at3(guardC, 9.4),
        tip = at3(guardC, 10.8);
      otaper(b1, b2, 0.62 * flareK, 2.6 * flareK, 0.55 * flareK, 2.05 * flareK, C.hullD, C.frame); // lower: broad forged flat
      otaper(b2, b3, 0.55 * flareK, 2.05 * flareK, 0.46 * flareK, 1.4 * flareK, C.hullD, C.frame); // upper: the flowing taper
      otaper(b3, tip, 0.46, 1.4, 0.1, 0.16, C.hullT, C.gunD); // the POINT
      // bevel catch-lines: thin bright strips riding both flats (the light readers)
      otaper(
        [b1[0], b1[1] + 0.36, b1[2]],
        [b3[0], b3[1] + 0.29, b3[2]],
        0.09,
        1.45,
        0.09,
        1.05,
        C.hullT,
        C.hullD,
      );
      otaper(
        [b1[0], b1[1] - 0.36, b1[2]],
        [b3[0], b3[1] - 0.29, b3[2]],
        0.09,
        1.45,
        0.09,
        1.05,
        C.hullT,
        C.hullD,
      );
      // plasma channel proud of the cutting edge, WRAPPING through the tip point so the
      // blade keeps a live line of light all the way out
      const eo = 1.18; // edge offset off the spine
      obox(
        [b1[0] + ex * eo, b1[1], b1[2] + ez * eo],
        [b3[0] + ex * eo * 0.78, b3[1], b3[2] + ez * eo * 0.78],
        0.34 * flareK,
        0.62 * flareK,
        edgeCol,
        edgeCol,
      );
      otaper(
        [b3[0] + ex * eo * 0.78, b3[1], b3[2] + ez * eo * 0.78],
        at3(guardC, 10.55),
        0.3,
        0.5,
        0.08,
        0.1,
        edgeCol,
        edgeCol,
      ); // the tip run
      // back seam: a dim emissive line down the spine's back -- edge-on from behind, the
      // sword never fully disappears
      const seamCol = [
        (edgeCol[0] * 0.42 + 28 + 0.5) | 0,
        (edgeCol[1] * 0.42 + 30 + 0.5) | 0,
        (edgeCol[2] * 0.42 + 34 + 0.5) | 0,
      ];
      obox(
        [b1[0] - ex * 0.92, b1[1], b1[2] - ez * 0.92],
        [b3[0] - ex * 0.7, b3[1], b3[2] - ez * 0.7],
        0.13,
        0.4,
        seamCol,
        seamCol,
      );
      // ── the TWIST: the blade pronates through the swing. At the carry and through the
      // wind-up the flats face out (a resting blade); into the strike it rotates
      // EDGE-LEADING through the arc. Rodrigues rotation about the blade axis at the grip. ──
      let tw = ST.restTwist == null ? -0.3 : ST.restTwist; // carry rest rotation (STANCE dial)
      if (ATK) {
        tw += Math.max(0, -ATK.lunge) * -0.25; // the wind-up lays it flatter still
        tw += Math.max(0, ATK.lunge) * 0.62; // the strike rolls it edge-first through the cut
      }
      if (Math.abs(tw) > 1e-3) {
        const ca2 = Math.cos(tw),
          sa2 = Math.sin(tw),
          k1 = 1 - ca2;
        const ax = d3[0],
          ay = d3[1],
          az = d3[2];
        for (let fi = bladeI0; fi < faces.length; fi++) {
          const pts = faces[fi].p;
          for (let pi = 0; pi < pts.length; pi++) {
            const vx = pts[pi][0] - gripC[0],
              vy = pts[pi][1] - gripC[1],
              vz = pts[pi][2] - gripC[2];
            const dot = ax * vx + ay * vy + az * vz;
            const cx = ay * vz - az * vy,
              cy = az * vx - ax * vz,
              cz = ax * vy - ay * vx;
            pts[pi][0] = gripC[0] + vx * ca2 + cx * sa2 + ax * dot * k1;
            pts[pi][1] = gripC[1] + vy * ca2 + cy * sa2 + ay * dot * k1;
            pts[pi][2] = gripC[2] + vz * ca2 + cz * sa2 + az * dot * k1;
          }
        }
      }
      // (bladeTip/bladeBase lie ON the twist axis -- rotation-invariant, exported as-is)
      walkerPose.bladeTip = tip;
      walkerPose.bladeBase = b1;
      walkerPose.bladeGlow = g;
    }
    if (HB && side > 0 && wArms > 0.999) {
      const hbF0 = faces.length; // every face from here is the rigid cannon
      // ── the HEAVY BOLT itself: built once on the bore axis, anchored to the
      // rear grip so it rides every IK frame with zero drift. A fat stock pad
      // in the shoulder pocket, a chunky receiver with the side ammo drum,
      // the long sleeved barrel into a muzzle brake, and the reciprocating
      // BOLT BLOCK riding the top rail -- thrown back on the shot, slammed
      // home on the recovery (the visible mechanical repeater action). ──
      const ad = HB.ad;
      const up = [-ad[2], 0, ad[0]]; // in-plane perpendicular: the bore's "up"
      const R3 = [HB.rear[0], side * HB.rear[1], HB.rear[2]];
      const at3 = (p2, k, uk) => [
        p2[0] + ad[0] * k + up[0] * (uk || 0),
        p2[1],
        p2[2] + ad[2] * k + up[2] * (uk || 0),
      ];
      // ══ THE GIANT MECHANICAL BOLT GUN (Mac: not a wittle wifle) ══
      // ~13.5 units stock-to-muzzle on a 16.5-tall bot: a cannon, not a rifle. Massive
      // shoulder pad fed by a HYDRAULIC RECOIL RAM that visibly compresses on the shot, a
      // chest-class faceted receiver with side vents and a big flank DRUM, a ribbed heat
      // jacket over the bore, a flaring muzzle brake, the reciprocating bolt on a top rail,
      // an under-barrel fore grip the support hand actually holds, and a rear optic.
      // shoulder pad: massive, planted in the pocket
      obox(at3(R3, -2.3, 0.35), at3(R3, -1.5, 0.3), 2.0, 2.6, C.frameD, C.frameD);
      // recoil ram: the outer sleeve COMPRESSES with the shot (rec drives it home)
      obox(at3(R3, -1.5, 0.32), at3(R3, -0.2, 0.32), 0.55, 0.6, C.gunD, C.frameD); // inner rod
      otaper(
        at3(R3, -1.5, 0.32),
        at3(R3, -0.7 - 0.4 * HB.rec, 0.32),
        0.95,
        1.0,
        0.8,
        0.85,
        C.frame,
        C.frameD,
      ); // outer sleeve (telescopes)
      // receiver: the heavy heart (chest-class block + a faceted top cowl)
      obox(at3(R3, -0.7, 0.2), at3(R3, 2.6, 0.2), 2.45, 3.05, C.gun, C.gunD);
      otaper(at3(R3, -0.4, 1.75), at3(R3, 2.3, 1.75), 2.0, 1.6, 1.4, 1.1, C.gunD, C.frameD); // cowl
      // side vent slats on the right flank
      for (let vk = 0; vk < 3; vk++) {
        const v0 = at3(R3, 0.2 + vk * 0.75, 0.55);
        obox(
          [v0[0], v0[1] - 1.58, v0[2]],
          [v0[0] + 0.4, v0[1] - 1.58, v0[2]],
          0.16,
          1.3,
          C.frameD,
          C.frameD,
        );
      }
      // the DRUM: a big rotary magazine slung on the LEFT flank
      {
        const d0 = at3(R3, 0.6, 0.1),
          d1 = at3(R3, 2.2, 0.1);
        obox([d0[0], d0[1] + 1.9, d0[2]], [d1[0], d1[1] + 1.9, d1[2]], 1.5, 2.3, C.gunD, C.frameD);
        const h0 = at3(R3, 1.3, 0.1);
        obox(
          [h0[0], h0[1] + 2.68, h0[2]],
          [h0[0] + 0.5, h0[1] + 2.68, h0[2]],
          0.6,
          0.9,
          C.hullB,
          C.hullD,
        ); // hub plate
      }
      // top rail + the reciprocating BOLT (thrown back on the shot, slammed home after)
      obox(at3(R3, -0.5, 1.55), at3(R3, 2.9, 1.55), 0.5, 0.4, C.frameD, C.frameD);
      {
        const bt = at3(R3, 2.1 - 1.4 * HB.bolt, 1.55);
        obox(
          at3([bt[0], bt[1], bt[2]], -0.6),
          at3([bt[0], bt[1], bt[2]], 0.6),
          1.05,
          1.0,
          C.frame,
          C.frameD,
        );
      }
      // rear optic: an angular sight block with a glass face
      obox(at3(R3, -0.3, 2.2), at3(R3, 0.5, 2.2), 0.75, 0.7, C.gunD, C.frameD);
      obox(at3(R3, 0.42, 2.2), at3(R3, 0.52, 2.2), 0.5, 0.45, C.glass, C.glass);
      // the BORE: a thick jacketed barrel with heat-sleeve rib rings
      obox(at3(R3, 2.6, 0.35), at3(R3, 9.6, 0.35), 1.25, 1.5, C.frame, C.frameD);
      for (let rk = 0; rk < 3; rk++)
        obox(
          at3(R3, 3.3 + rk * 1.5, 0.35),
          at3(R3, 3.9 + rk * 1.5, 0.35),
          1.6,
          1.9,
          C.gunD,
          C.frameD,
        );
      // under-barrel FORE GRIP: a post + handle where the support hand holds
      obox(at3(R3, 2.8, -0.35), at3(R3, 2.8, -1.3), 0.6, 0.7, C.frameD, C.frameD);
      obox(at3(R3, 2.45, -1.45), at3(R3, 3.25, -1.45), 0.65, 0.75, C.gunD, C.frameD);
      // MUZZLE BRAKE: a flaring compensator over a dark slotted core
      otaper(at3(R3, 9.6, 0.35), at3(R3, 10.9, 0.35), 1.3, 1.55, 2.0, 2.35, C.gun, C.gunD);
      obox(at3(R3, 10.3, 0.35), at3(R3, 11.0, 0.35), 0.85, 0.95, C.frameD, C.frameD);
      // the muzzle vent: simmers at rest, burns through a cycle's glow
      {
        const g = Math.max(0, Math.min(1.5, HB.glow));
        const AMB = [255, 176, 84],
          AMB_HOT = [255, 244, 214];
        const k = Math.min(1, g);
        const vc = [
          (AMB[0] + (AMB_HOT[0] - AMB[0]) * k + 0.5) | 0,
          (AMB[1] + (AMB_HOT[1] - AMB[1]) * k + 0.5) | 0,
          (AMB[2] + (AMB_HOT[2] - AMB[2]) * k + 0.5) | 0,
        ];
        if (g > 0.04) obox(at3(R3, 10.35, 0.35), at3(R3, 10.85, 0.35), 0.95, 1.05, vc, vc);
        walkerPose.gunGlow = g;
      }
      walkerPose.muzzle = at3(R3, 11.1, 0.35);
      walkerPose.gunRear = at3(R3, 1.2, 0.2);
      for (let i = hbF0; i < faces.length; i++) faces[i].hb = 1; // rigid-mass tag
    }
    if (side > 0) {
      // body-dynamics exports for the renderer: the chest pitch into the cut
      // (or the gun cycle's rock) and the forward step / rock-back (callers
      // apply o.pitch + a model-space x lunge so the bot visibly COMMITS)
      walkerPose.atkPitch = ATK ? ATK.pitch : HB ? HB.bodyPitch : 0;
      walkerPose.atkLunge = ATK ? ATK.lunge : HB ? HB.lunge : 0;
      walkerPose.atkLift = ATK ? ATK.lift : 0;
      walkerPose.atkBoost = ATK ? ATK.boost : 0;
    }
  }

  // ── HEAD: the cab equipment housing rises; the LIDAR dome becomes the brow.
  // TOPOLOGY (no-two-alike): the same five fold SOURCES carry alternate
  // destinations -- a dome, a visor slab, twin horns, or a headless chest
  // cluster -- so every architecture unfolds with the locked choreography.
  // LOCKED is the authored head verbatim. All variants stay inside the
  // twist pass's composed-head band (yaw blends above z 13.8). ──
  if (HT === 'DOME') {
    partT(
      [5.2, 6.2, -0.7, 0.7, 4.5, 4.95],
      [-0.1, 0.9, -0.65, 0.65, 13.95 + bob, 14.45 + bob],
      wHead,
      [0.14, 0.14, 0.12, 0.12],
      [0, 0, 0, 0],
      C.frameD,
      C.frameD,
    ); // neck post
    partT(
      [3.8, 7.6, -2.5, 2.5, 4.3, 5.0],
      [-1.2, 1.5, -1.5, 1.5, 14.3 + bob, 16.6 + bob],
      wHead,
      [0.55, 0.5, 0.6, 0.6],
      [0, 0.1, 0.12, 0.12],
      C.gun,
      C.hullT,
      C.gunD,
      C.gun,
    ); // housing -> the rounded dome
    partT(
      [6.9, 7.5, -1.9, 1.9, 4.4, 4.9],
      [0.95, 1.5, -0.55, 0.55, 15.05 + bob, 15.8 + bob],
      wHead,
      [0.05, 0.02, 0.07, 0.07],
      [0.02, 0.05, 0.03, 0.03],
      C.gunD,
      C.glass,
      C.gunD,
      C.glass,
    ); // hidden slit -> the MONO EYE
    partT(
      [-1.4, 1.0, -1.0, 1.0, 5.85, 6.6],
      [0.7, 1.0, -0.85, 0.85, 14.9 + bob, 15.95 + bob],
      wHead,
      [0.05, 0.02, 0.07, 0.07],
      [0.02, 0.05, 0.03, 0.03],
      C.frame,
      C.hullB,
      C.frameD,
      C.hullD,
    ); // LIDAR dome -> the eye's proud ring plate
    partT(
      [-3.3, -3.0, 1.3, 1.7, 5.85, 7.6],
      [-0.45, -0.05, -0.2, 0.2, 16.46 + bob, L(16.68, 17.3, wAnt) + bob],
      W(0.62, 0.95),
      [0.26, 0.2, 0.14, 0.14],
      [0, 0, 0, 0],
      C.frameD,
      C.frameD,
    ); // antenna -> a short crown stub
  } else if (HT === 'SLAB') {
    partT(
      [5.2, 6.2, -0.7, 0.7, 4.5, 4.95],
      [-0.1, 0.9, -0.65, 0.65, 13.95 + bob, 14.45 + bob],
      wHead,
      [0.14, 0.14, 0.12, 0.12],
      [0, 0, 0, 0],
      C.frameD,
      C.frameD,
    ); // neck post
    partT(
      [3.8, 7.6, -2.5, 2.5, 4.3, 5.0],
      [-1.2, 1.5, -2.1, 2.1, 14.3 + bob, 15.7 + bob],
      wHead,
      [0.2, 0.15, 0.25, 0.25],
      [0, 0.08, 0.1, 0.1],
      C.gun,
      C.hullT,
      C.gunD,
      C.gun,
    ); // housing -> the wide flat slab
    partT(
      [6.9, 7.5, -1.9, 1.9, 4.4, 4.9],
      [1.3, 1.7, -1.8, 1.8, 14.75 + bob, 15.35 + bob],
      wHead,
      [0.05, 0.02, 0.07, 0.07],
      [0.02, 0.05, 0.03, 0.03],
      C.gunD,
      C.glass,
      C.gunD,
      C.glass,
    ); // hidden slit -> the FULL-WIDTH visor band
    partT(
      [-1.4, 1.0, -1.0, 1.0, 5.85, 6.6],
      [-0.2, 1.8, -2.2, 2.2, 15.67 + bob, 16.15 + bob],
      wHead,
      [0.24, 0.1, 0.18, 0.18],
      [0.05, 0.05, 0.05, 0.05],
      C.frame,
      C.hullB,
      C.frameD,
      C.hullD,
    ); // LIDAR dome -> the overhanging cap
    partT(
      [-3.3, -3.0, 1.3, 1.7, 5.85, 7.6],
      [-0.6, 0.2, 0.9, 1.3, 15.74 + bob, L(15.94, 16.6, wAnt) + bob],
      W(0.62, 0.95),
      [0.26, 0.2, 0.14, 0.14],
      [0, 0, 0, 0],
      C.frameD,
      C.frameD,
    ); // antenna -> a low side blade
  } else if (HT === 'TWINHORN') {
    partT(
      [5.2, 6.2, -0.7, 0.7, 4.5, 4.95],
      [-0.1, 0.9, -0.65, 0.65, 13.95 + bob, 14.45 + bob],
      wHead,
      [0.14, 0.14, 0.12, 0.12],
      [0, 0, 0, 0],
      C.frameD,
      C.frameD,
    ); // neck post
    partT(
      [3.8, 7.6, -2.5, 2.5, 4.3, 5.0],
      [-0.9, 1.2, -1.05, 1.05, 14.3 + bob, 16.7 + bob],
      wHead,
      [0.3, 0.2, 0.32, 0.32],
      [0, 0.08, 0.1, 0.1],
      C.gun,
      C.hullT,
      C.gunD,
      C.gun,
    ); // housing -> the tall narrow helm
    partT(
      [6.9, 7.5, -1.9, 1.9, 4.4, 4.9],
      [1.05, 1.45, -0.5, 0.5, 15.2 + bob, 15.85 + bob],
      wHead,
      [0.05, 0.02, 0.07, 0.07],
      [0.02, 0.05, 0.03, 0.03],
      C.gunD,
      C.glass,
      C.gunD,
      C.glass,
    ); // hidden slit -> the narrow slit eye
    partT(
      [-1.4, 1.0, -1.0, 1.0, 5.85, 6.6],
      [0.0, 0.55, 0.7, 1.2, 16.5 + bob, 18.0 + bob],
      wHead,
      [0.3, 0.24, 0.3, 0.3],
      [0, 0, 0.04, 0.04],
      C.frame,
      C.hullB,
      C.frameD,
      C.hullD,
    ); // LIDAR dome -> the STARBOARD horn
    partT(
      [-3.3, -3.0, 1.3, 1.7, 5.85, 7.6],
      [0.0, 0.5, -1.2, -0.7, 16.5 + bob, L(17.0, 18.2, wAnt) + bob],
      W(0.62, 0.95),
      [0.3, 0.24, 0.3, 0.3],
      [0, 0, 0.04, 0.04],
      C.frameD,
      C.frameD,
    ); // antenna -> the PORT horn (the masts cross mid-fold: a swirl)
  } else if (HT === 'HEADLESS') {
    partT(
      [5.2, 6.2, -0.7, 0.7, 4.5, 4.95],
      [-0.4, 1.0, -0.9, 0.9, 13.52 + bob, 13.92 + bob],
      wHead,
      [0.14, 0.14, 0.12, 0.12],
      [0, 0, 0, 0],
      C.frameD,
      C.frameD,
    ); // neck post -> a flush collar
    partT(
      [3.8, 7.6, -2.5, 2.5, 4.3, 5.0],
      [-1.1, 1.3, -1.6, 1.6, 13.43 + bob, 14.62 + bob],
      wHead,
      [0.18, 0.12, 0.2, 0.2],
      [0, 0.06, 0.08, 0.08],
      C.gun,
      C.hullT,
      C.gunD,
      C.gun,
    ); // housing -> the embedded sensor block: the hunch
    partT(
      [6.9, 7.5, -1.9, 1.9, 4.4, 4.9],
      [1.2, 1.55, -1.1, 1.1, 13.73 + bob, 14.22 + bob],
      wHead,
      [0.05, 0.02, 0.07, 0.07],
      [0.02, 0.05, 0.03, 0.03],
      C.gunD,
      C.glass,
      C.gunD,
      C.glass,
    ); // hidden slit -> the chest slit eye
    partT(
      [-1.4, 1.0, -1.0, 1.0, 5.85, 6.6],
      [-0.6, 1.5, -1.7, 1.7, 14.66 + bob, 15.03 + bob],
      wHead,
      [0.24, 0.1, 0.18, 0.18],
      [0.05, 0.05, 0.05, 0.05],
      C.frame,
      C.hullB,
      C.frameD,
      C.hullD,
    ); // LIDAR dome -> the low cowl plate
    partT(
      [-3.3, -3.0, 1.3, 1.7, 5.85, 7.6],
      [-2.8, -2.4, 1.6, 2.0, 14.43 + bob, L(15.43, 17.62, wAnt) + bob],
      W(0.62, 0.95),
      [0.26, 0.2, 0.14, 0.14],
      [0, 0, 0, 0],
      C.frameD,
      C.frameD,
    ); // antenna -> the shoulder whip
  } else {
    partT(
      [5.2, 6.2, -0.7, 0.7, 4.5, 4.95],
      [-0.1, 0.9, -0.65, 0.65, 13.95 + bob, 14.45 + bob],
      wHead,
      [0.14, 0.14, 0.12, 0.12],
      [0, 0, 0, 0],
      C.frameD,
      C.frameD,
    ); // neck post (hidden in the housing when folded)
    partT(
      [3.8, 7.6, -2.5, 2.5, 4.3, 5.0],
      [-1.0, 1.4, -1.4, 1.4, 14.3 + bob, 16.4 + bob],
      wHead,
      [0.32, 0.18, 0.42, 0.42],
      [0, 0.08, 0.1, 0.1],
      C.gun,
      C.hullT,
      C.gunD,
      C.gun,
    ); // housing -> head (the crown tapers: a sculpted helm)
    partT(
      [6.9, 7.5, -1.9, 1.9, 4.4, 4.9],
      [1.35, 1.75, -1.1, 1.1, 15.0 + bob, 16.0 + bob],
      wHead,
      [0.05, 0.02, 0.07, 0.07],
      [0.02, 0.05, 0.03, 0.03],
      C.gunD,
      C.glass,
      C.gunD,
      C.glass,
    ); // hidden slit -> visor
    partT(
      [-1.4, 1.0, -1.0, 1.0, 5.85, 6.6],
      [0.2, 1.7, -1.4, 1.4, 16.2 + bob, 16.8 + bob],
      wHead,
      [0.24, 0.1, 0.18, 0.18],
      [0.05, 0.05, 0.05, 0.05],
      C.frame,
      C.hullB,
      C.frameD,
      C.hullD,
    ); // LIDAR dome -> brow plate
    // antenna masts -> the bot's antenna, locking last (tapered to a tip)
    partT(
      [-3.3, -3.0, 1.3, 1.7, 5.85, 7.6],
      [-0.15, 0.35, -0.25, 0.25, 16.6 + bob, L(16.9, 18.2, wAnt) + bob],
      W(0.62, 0.95),
      [0.26, 0.2, 0.14, 0.14],
      [0, 0, 0, 0],
      C.frameD,
      C.frameD,
    );
  }

  // ── body-mechanics passes: a smooth TWIST runs up the frame (hip yaw at the legs blending to
  // the counter-rotated shoulder yaw through the chest, easing back toward the composed head
  // above the neck), and the upper body SHIFTS laterally over the planted foot. These bend every
  // part -- torso plates, pauldrons, the wheels riding the shoulders, the swinging arms -- as one
  // coherent machine instead of a stack of independent boxes.
  if (gm > 0.001 || rdy > 0.001 || ATK) {
    const cosz = Math.cos,
      sinz = Math.sin;
    // ── the HEAVY BOLT is a RIGID MASS: the per-point height-blended twist
    // (hips -> shoulders -> head) SHEARS anything long enough to span the
    // blend -- at low ready the muzzle hangs at hip height (full hip yaw)
    // while the stock sits near the shoulders (counter-rotated), so every
    // stride scissored the gun about its own length and the pelvic roll
    // bobbed the muzzle out of phase with the stock: the walking wiggle.
    // The whole cannon now takes ONE transform sampled at its stock anchor
    // -- it still rides the body's twist/sway/roll, but as one piece. ──
    let hbC = 1,
      hbS = 0,
      hbSk = 0,
      hbRw = 0;
    if (HB) {
      let k = (HB.rear[2] - 7.5) / 5.0;
      if (k < 0) k = 0;
      else if (k > 1) k = 1;
      const a = hipYaw + (shYaw - hipYaw) * k;
      hbC = cosz(a);
      hbS = sinz(a);
      hbSk = Math.max(0, Math.min(1, (HB.rear[2] - 6) / 5));
      hbRw = Math.max(0, Math.min(1, 1 - (HB.rear[2] - 6) / 4.5));
    }
    for (const f of faces)
      f.p = f.p.map((p) => {
        if (f.hb)
          return [
            p[0] * hbC - p[1] * hbS,
            p[0] * hbS + p[1] * hbC + swayY * hbSk,
            p[2] + p[1] * hipRoll * hbRw,
          ];
        let k = (p[2] - 7.5) / 5.0;
        if (k < 0) k = 0;
        else if (k > 1) k = 1;
        let ang = hipYaw + (shYaw - hipYaw) * k;
        if (p[2] > 13.8) {
          let hk = (p[2] - 13.8) / 1.6;
          if (hk > 1) hk = 1;
          ang += (headYaw - ang) * hk; // the head stays composed / scans on its own
        }
        const c = cosz(ang),
          s2 = sinz(ang);
        let sk = (p[2] - 6) / 5;
        if (sk < 0) sk = 0;
        else if (sk > 1) sk = 1;
        // pelvic roll: strongest at the hips, fading up the torso; head nod above the neck
        let rw = 1 - (p[2] - 6) / 4.5;
        if (rw < 0) rw = 0;
        else if (rw > 1) rw = 1;
        let dz = p[1] * hipRoll * rw;
        if (p[2] > 13.8) {
          let hk2 = (p[2] - 13.8) / 1.6;
          if (hk2 > 1) hk2 = 1;
          dz += headNod * hk2;
        }
        return [p[0] * c - p[1] * s2, p[0] * s2 + p[1] * c + swayY * sk, p[2] + dz];
      });
    if (HB) {
      // the flash / shell-eject anchors ride the same rigid transform as the
      // drawn cannon -- glued, never drifting off the bore mid-stride
      const tf = (p) => [
        p[0] * hbC - p[1] * hbS,
        p[0] * hbS + p[1] * hbC + swayY * hbSk,
        p[2] + p[1] * hipRoll * hbRw,
      ];
      walkerPose.muzzle = tf(walkerPose.muzzle);
      walkerPose.gunRear = tf(walkerPose.gunRear);
    }
  }
  // stride lean: everything above the waist shears forward with movement, so the whole upper
  // body (chest, head, pauldrons, the swinging arms) leans into the walk as one mass
  if (lean > 0.001) {
    // the cannon spans the z>9 lean gate AND bobs across it every stride
    // (hbRide), so the sheared fraction of a per-point lean OSCILLATES -- a
    // kink crawling along the barrel. The rigid mass takes the lean as ONE
    // anchor-sampled translation instead.
    const hbLeanX = HB ? Math.max(0, HB.rear[2] - 9) * 0.14 * lean : 0;
    for (const f of faces)
      f.p = f.p.map((p) =>
        f.hb
          ? [p[0] + hbLeanX, p[1], p[2]]
          : p[2] > 9
            ? [p[0] + (p[2] - 9) * 0.14 * lean, p[1], p[2]]
            : p,
      );
    if (HB) {
      walkerPose.muzzle[0] += hbLeanX;
      walkerPose.gunRear[0] += hbLeanX;
    }
  }
  // scale: folded is EXACTLY buggy-sized (1-to-1 with the real model); the machine grows to its
  // full bot stature through the transformation (mass shifts as the frame extends)
  const K = L(1, 1.25, W(0.05, 0.9));
  for (const f of faces) f.p = f.p.map((p) => [p[0] * K, p[1] * K, p[2] * K]);
  walkerPose.feet = walkerPose.feet.map((p) => [p[0] * K, p[1] * K, p[2] * K]);
  walkerPose.fists = walkerPose.fists.map((p) => [p[0] * K, p[1] * K, p[2] * K]);
  walkerPose.bladeTip = [
    walkerPose.bladeTip[0] * K,
    walkerPose.bladeTip[1] * K,
    walkerPose.bladeTip[2] * K,
  ];
  walkerPose.bladeBase = [
    walkerPose.bladeBase[0] * K,
    walkerPose.bladeBase[1] * K,
    walkerPose.bladeBase[2] * K,
  ];
  walkerPose.muzzle = [
    walkerPose.muzzle[0] * K,
    walkerPose.muzzle[1] * K,
    walkerPose.muzzle[2] * K,
  ];
  walkerPose.gunRear = [
    walkerPose.gunRear[0] * K,
    walkerPose.gunRear[1] * K,
    walkerPose.gunRear[2] * K,
  ];
  walkerPose.atkLunge = walkerPose.atkLunge * K;
  walkerPose.atkLift = walkerPose.atkLift * K;
  return faces;
}

// ── SHIP (the third Morpher form) ────────────────────────────────────────────
// The buggy unfolds into a low swept interceptor. Family law: every ship part
// has a donor part on the buggy, and the staged windows make the unfold
// readable both ways (fold-up plays in reverse):
//   hull sections      -> fuselage loft (aft engine block, waist, forward taper)
//   belly / roof deck  -> ventral keel / dorsal spine
//   REAR wheels        -> swing up+back into the outboard nacelle rings (they
//                         visibly spin as they migrate, like the walker's)
//   side hatch+vent mass -> swept main wings (two-segment swing per side)
//   nose block         -> stretches + sharpens into the wedge nose; the glacis
//                         headlights ride out to the cheeks as nav lamps
//   MID wheels         -> fold flat under the keel as landing-gear discs
//                         (pose.gear extends them down for touchdown)
//   rear thruster vents -> unfold aft into the main nozzle trio (inner faces
//                         lerp toward light with pose.thrust)
//   cargo rack + crates -> split + rise into twin canted tail fins
//   FRONT wheels       -> tuck inward as RCS discs in the nose cheeks
//   LIDAR dome + light bar -> slide forward into the canopy bubble + sill
//   antenna masts      -> lie back along the spine and lock LAST
// pose: { s (0 buggy .. 1 ship), t (sec), gear (0 up .. 1 down), thrust (0..1) }
// shipPose: nozzle / wingtip / gear-pad anchors (model units, post-scale) for
// the caller's plumes, nav lamps, and ground-contact logic.
// ── SHIP FRAME (PROC genome hook): a per-zone remap of the ship's BODY
// targets, the buildWalker anatomy mapper's sibling. The long axis
// stretches in zones (nose cone / fixed mid / boat-tail), widths band at
// the wing seam (fuselage vs span), height scales whole. Wing SWEEP is a
// fold-weighted shear applied as a final pass. dims absent = mapper absent
// = the locked ship byte-for-byte. All coordinates are PRE-K (the global
// fold grow multiplies afterward, unchanged).
export function mkShipFrame(d) {
  const noseL = d.noseL || 1,
    tailL = d.tailL || 1,
    fusW = d.fusW || 1,
    fusH = d.fusH || 1,
    span = d.span || 1;
  const xMap = (x) => (x > 12.5 ? 12.5 + (x - 12.5) * noseL : x < -14 ? -14 + (x + 14) * tailL : x);
  const SEAM = 3.4;
  const yMap = (y) => {
    const a = Math.abs(y);
    return a <= SEAM ? y * fusW : Math.sign(y) * (SEAM * fusW + (a - SEAM) * span);
  };
  const zMap = (z) => z * fusH;
  return {
    seam: SEAM * fusW,
    sweep: d.sweep || 0,
    x: xMap,
    y: yMap,
    z: zMap,
    box(D) {
      return [xMap(D[0]), xMap(D[1]), yMap(D[2]), yMap(D[3]), zMap(D[4]), zMap(D[5])];
    },
  };
}

export const shipPose = {
  nozzles: [
    [0, 0, 0],
    [0, 0, 0],
    [0, 0, 0],
  ],
  wingtips: [
    [0, 0, 0],
    [0, 0, 0],
  ],
  gear: [
    [0, 0, 0],
    [0, 0, 0],
  ],
};
export function buildShip(C, pose, dims, topo) {
  const WP = (topo && topo.wingPlan) || 'LOCKED'; // wing plan (no-two-alike)
  const TT = (topo && topo.tail) || 'LOCKED'; // tail architecture
  const ENG = (topo && topo.engines) || 3; // engine count
  const A = dims ? mkShipFrame(dims) : null;
  const faces = [];
  function face(pts, base, n) {
    faces.push({ p: pts, b: base, n, w: null });
  }
  function box(x0, x1, y0, y1, z0, z1, top, side, bot) {
    // NORMALIZE flipped bounds (sy() callers on the -y side): the face
    // normals below are hardcoded for sorted bounds -- flipped input gave
    // the -y side inward-pointing normals, so its outer faces CULLED from
    // outside views (Mac's missing fin backs) and lit wrong.
    if (x0 > x1) {
      const t = x0;
      x0 = x1;
      x1 = t;
    }
    if (y0 > y1) {
      const t = y0;
      y0 = y1;
      y1 = t;
    }
    if (z0 > z1) {
      const t = z0;
      z0 = z1;
      z1 = t;
    }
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
  const s = pose.s == null ? 1 : pose.s;
  const gear = pose.gear == null ? 1 : pose.gear;
  const thrust = pose.thrust || 0;
  const bank = pose.bank || 0; // optional: elevons deflect with the banking roll
  const W = (a, b) => {
    let t = (s - a) / (b - a);
    if (t < 0) t = 0;
    else if (t > 1) t = 1;
    return t * t * (3 - 2 * t);
  };
  const L = (a, b, t) => a + (b - a) * t;
  const LP = (a, b, t) => [L(a[0], b[0], t), L(a[1], b[1], t), L(a[2], b[2], t)];
  const LC = (a, b, t) => [
    (L(a[0], b[0], t) + 0.5) | 0,
    (L(a[1], b[1], t) + 0.5) | 0,
    (L(a[2], b[2], t) + 0.5) | 0,
  ];
  function part(F, D, w, cF, cD, csF, csD) {
    if (A) D = A.box(D);
    box(
      L(F[0], D[0], w),
      L(F[1], D[1], w),
      L(F[2], D[2], w),
      L(F[3], D[3], w),
      L(F[4], D[4], w),
      L(F[5], D[5], w),
      LC(cF, cD, w),
      LC(csF != null ? csF : cF, csD != null ? csD : cD, w),
    );
  }
  // ── de-box primitives (frame-detail pass) ──
  // x-axis two-ended taper: FORE (x1) face insets by insF [y0,y1,z0,z1], AFT (x0) by insA
  // (negative = expansion; positive clamped against inversion)
  function xtaper(x0, x1, y0, y1, z0, z1, insA, insF, top, side, bot) {
    bot = bot || side;
    const my = (y1 - y0) * 0.46,
      mz = (z1 - z0) * 0.46;
    const cl = (v, m2) => Math.min(m2, v);
    const fy0 = y0 + cl(insF[0], my),
      fy1 = y1 - cl(insF[1], my),
      fz0 = z0 + cl(insF[2], mz),
      fz1 = z1 - cl(insF[3], mz);
    const ay0 = y0 + cl(insA[0], my),
      ay1 = y1 - cl(insA[1], my),
      az0 = z0 + cl(insA[2], mz),
      az1 = z1 - cl(insA[3], mz);
    const c = [
      [x0, ay0, az0],
      [x1, fy0, fz0],
      [x1, fy1, fz0],
      [x0, ay1, az0],
      [x0, ay0, az1],
      [x1, fy0, fz1],
      [x1, fy1, fz1],
      [x0, ay1, az1],
    ];
    face([c[4], c[5], c[6], c[7]], top, [0, 0, 1]);
    face([c[3], c[2], c[1], c[0]], bot, [0, 0, -1]);
    face([c[1], c[2], c[6], c[5]], side, [1, 0, 0.2]);
    face([c[0], c[4], c[7], c[3]], side, [-1, 0, 0.2]);
    face([c[3], c[7], c[6], c[2]], side, [0, 1, 0.2]);
    face([c[0], c[1], c[5], c[4]], side, [0, -1, 0.2]);
  }
  // z-axis tapered box for the ship (fins, canopy): TOP face insets by insT, BOTTOM by insB
  function tbox2(x0, x1, y0, y1, z0, z1, insT, insB, top, side, bot) {
    // NORMALIZE flipped bounds, swapping the per-edge inset pairs so the
    // authored taper mirrors exactly. Flipped y made (y1-y0)*0.46 negative,
    // corrupting every inset clamp on the -y side AND inverting normals.
    if (x0 > x1) {
      const t = x0;
      x0 = x1;
      x1 = t;
      insT = [insT[1], insT[0], insT[2], insT[3]];
      insB = [insB[1], insB[0], insB[2], insB[3]];
    }
    if (y0 > y1) {
      const t = y0;
      y0 = y1;
      y1 = t;
      insT = [insT[0], insT[1], insT[3], insT[2]];
      insB = [insB[0], insB[1], insB[3], insB[2]];
    }
    if (z0 > z1) {
      const t = z0;
      z0 = z1;
      z1 = t;
      const ti = insT;
      insT = insB;
      insB = ti;
      const tc = top;
      top = bot || side;
      bot = tc;
    }
    bot = bot || side;
    const mx = (x1 - x0) * 0.46,
      my = (y1 - y0) * 0.46;
    const cl = (v, m2) => Math.min(m2, v);
    const c = [
      [x0 + cl(insB[0], mx), y0 + cl(insB[2], my), z0],
      [x1 - cl(insB[1], mx), y0 + cl(insB[2], my), z0],
      [x1 - cl(insB[1], mx), y1 - cl(insB[3], my), z0],
      [x0 + cl(insB[0], mx), y1 - cl(insB[3], my), z0],
      [x0 + cl(insT[0], mx), y0 + cl(insT[2], my), z1],
      [x1 - cl(insT[1], mx), y0 + cl(insT[2], my), z1],
      [x1 - cl(insT[1], mx), y1 - cl(insT[3], my), z1],
      [x0 + cl(insT[0], mx), y1 - cl(insT[3], my), z1],
    ];
    face([c[4], c[5], c[6], c[7]], top, [0, 0, 1]);
    face([c[3], c[2], c[1], c[0]], bot, [0, 0, -1]);
    face([c[1], c[2], c[6], c[5]], side, [1, 0, 0.25]);
    face([c[0], c[4], c[7], c[3]], side, [-1, 0, 0.25]);
    face([c[3], c[7], c[6], c[2]], side, [0, 1, 0.25]);
    face([c[0], c[1], c[5], c[4]], side, [0, -1, 0.25]);
  }
  // y-axis two-ended taper: the SPANWISE one, which the ship had no primitive for.
  // OUTBOARD (y1) face insets by insO [x0,x1,z0,z1], INBOARD (y0) by insI. Wings span on
  // y and take their chord on x, so this is what shrinks a panel's chord and thickness
  // toward the tip instead of terminating it in a square slab end.
  //
  // The mirror is the trap here, worse than it is for tbox2: y is the axis the wing
  // mirrors across (sy(v) = side * v), so on the -y side the bounds arrive flipped AND
  // inboard/outboard swap. Normalise, then swap the inset PAIR, or the port wing tapers
  // the wrong way round. See tbox2's note -- same class, one axis over.
  function ytaper(x0, x1, y0, y1, z0, z1, insI, insO, top, side, bot) {
    bot = bot || side;
    if (x0 > x1) {
      const t = x0;
      x0 = x1;
      x1 = t;
      insI = [insI[1], insI[0], insI[2], insI[3]];
      insO = [insO[1], insO[0], insO[2], insO[3]];
    }
    if (z0 > z1) {
      const t = z0;
      z0 = z1;
      z1 = t;
      insI = [insI[0], insI[1], insI[3], insI[2]];
      insO = [insO[0], insO[1], insO[3], insO[2]];
    }
    if (y0 > y1) {
      const t = y0;
      y0 = y1;
      y1 = t;
      const ti = insI;
      insI = insO;
      insO = ti; // inboard/outboard swap with the span
    }
    const mx = (x1 - x0) * 0.46,
      mz = (z1 - z0) * 0.46;
    const cl = (v, m2) => Math.min(m2, v);
    const ox0 = x0 + cl(insO[0], mx),
      ox1 = x1 - cl(insO[1], mx),
      oz0 = z0 + cl(insO[2], mz),
      oz1 = z1 - cl(insO[3], mz);
    const ix0 = x0 + cl(insI[0], mx),
      ix1 = x1 - cl(insI[1], mx),
      iz0 = z0 + cl(insI[2], mz),
      iz1 = z1 - cl(insI[3], mz);
    const c = [
      [ix0, y0, iz0],
      [ix1, y0, iz0],
      [ox1, y1, oz0],
      [ox0, y1, oz0],
      [ix0, y0, iz1],
      [ix1, y0, iz1],
      [ox1, y1, oz1],
      [ox0, y1, oz1],
    ];
    face([c[4], c[5], c[6], c[7]], top, [0, 0, 1]);
    face([c[3], c[2], c[1], c[0]], bot, [0, 0, -1]);
    face([c[1], c[2], c[6], c[5]], side, [1, 0, 0.2]);
    face([c[0], c[4], c[7], c[3]], side, [-1, 0, 0.2]);
    face([c[3], c[7], c[6], c[2]], side, [0, 1, 0.2]);
    face([c[0], c[1], c[5], c[4]], side, [0, -1, 0.2]);
  }
  // fold-aware wrapper for ytaper, mirroring partX / partT.
  function partY(F, D, w, insI, insO, cF, cD, csF, csD) {
    if (A) D = A.box(D);
    ytaper(
      L(F[0], D[0], w),
      L(F[1], D[1], w),
      L(F[2], D[2], w),
      L(F[3], D[3], w),
      L(F[4], D[4], w),
      L(F[5], D[5], w),
      insI.map((v) => v * w),
      insO.map((v) => v * w),
      LC(cF, cD, w),
      LC(csF != null ? csF : cF, csD != null ? csD : cD, w),
    );
  }
  function partX(F, D, w, insA, insF, cF, cD, csF, csD) {
    if (A) D = A.box(D);
    xtaper(
      L(F[0], D[0], w),
      L(F[1], D[1], w),
      L(F[2], D[2], w),
      L(F[3], D[3], w),
      L(F[4], D[4], w),
      L(F[5], D[5], w),
      insA.map((v) => v * w),
      insF.map((v) => v * w),
      LC(cF, cD, w),
      LC(csF != null ? csF : cF, csD != null ? csD : cD, w),
    );
  }
  function partT(F, D, w, insT, insB, cF, cD, csF, csD) {
    if (A) D = A.box(D);
    tbox2(
      L(F[0], D[0], w),
      L(F[1], D[1], w),
      L(F[2], D[2], w),
      L(F[3], D[3], w),
      L(F[4], D[4], w),
      L(F[5], D[5], w),
      insT.map((v) => v * w),
      insB.map((v) => v * w),
      LC(cF, cD, w),
      LC(csF != null ? csF : cF, csD != null ? csD : cD, w),
    );
  }
  // wheel keyed between donor and destination (spins while migrating)
  function wheelP(cx, cy, cz, r, halfW, rot) {
    const N = 10,
      TAU = Math.PI * 2;
    rot = rot || 0;
    const y0 = cy - halfW,
      y1 = cy + halfW;
    for (let i = 0; i < N; i++) {
      const a0 = ((i + rot) / N) * TAU,
        a1 = ((i + 1 + rot) / N) * TAU;
      const p00 = [cx + Math.cos(a0) * r, y0, cz + Math.sin(a0) * r];
      const p01 = [cx + Math.cos(a1) * r, y0, cz + Math.sin(a1) * r];
      const p10 = [cx + Math.cos(a0) * r, y1, cz + Math.sin(a0) * r];
      const p11 = [cx + Math.cos(a1) * r, y1, cz + Math.sin(a1) * r];
      const am = (a0 + a1) / 2;
      const tread = i % 2 === 0 ? C.tire : C.tireD;
      face([p00, p01, p11, p10], tread, [Math.cos(am), 0, Math.sin(am)]);
    }
    // caps: sidewall ring + rim + hub (flat fans read fine at this scale)
    for (const [yy, sgn] of [
      [y0, -1],
      [y1, 1],
    ]) {
      const ring = (rr, col) => {
        const pts = [];
        for (let i = 0; i < N; i++) {
          const a = ((i + rot) / N) * TAU;
          pts.push([cx + Math.cos(a) * rr, yy, cz + Math.sin(a) * rr]);
        }
        face(sgn > 0 ? pts : pts.slice().reverse(), col, [0, sgn, 0]);
      };
      ring(r, C.tireD);
      ring(r * 0.62, C.rim);
      ring(r * 0.3, C.hub);
    }
  }

  // ── staging windows (the choreography) ──
  const wBody = W(0.04, 0.38);
  const wWRear = W(0.12, 0.42);
  const wWings = W(0.28, 0.6);
  const wNose = W(0.34, 0.64);
  const wGearM = W(0.4, 0.68);
  const wNoz = W(0.45, 0.74);
  const wFins = W(0.55, 0.84);
  const wWFront = W(0.58, 0.86);
  const wCanopy = W(0.7, 0.94);
  const wAnt = W(0.86, 1.0);

  // ── FUSELAGE: the hull sections loft long + low ──
  partX(
    [-12.8, -5.2, -4.6, 4.6, 1.7, 3.1],
    [-14.6, -5.0, -3.4, 3.4, 1.8, 4.4],
    wBody,
    [0.7, 0.7, 0.12, 0.55],
    [0, 0, 0, 0],
    C.hullT,
    C.hullT,
    C.hullB,
    C.hullB,
  ); // rear hull -> aft engine block (boat-tailed into the bells)
  part(
    [-5.2, 4.0, -6.0, 6.0, 1.8, 3.3],
    [-5.0, 4.5, -2.9, 2.9, 1.9, 4.1],
    wBody,
    C.hullT,
    C.hullT,
    C.hullB,
    C.hullT,
  ); // mid hull -> waist
  partX(
    [4.0, 11.0, -5.4, 5.4, 1.9, 3.2],
    [4.5, 13.6, -2.5, 2.5, 2.0, 3.8],
    wBody,
    [0, 0, 0, 0],
    [1.75, 1.75, 0.5, 0.95],
    C.hullT,
    C.hullT,
    C.hullB,
    C.hullT,
  ); // fore hull -> the PROW: the nose tapers to a blunt point
  part(
    [-10, 10, -3.8, 3.8, 0.8, 1.7],
    [-13.5, 13.0, -2.2, 2.2, 1.2, 1.9],
    wBody,
    C.hullD,
    C.hullD,
    C.frameD,
    C.frameD,
  ); // belly -> ventral keel
  // the MAKO belt carries onto the ship: a blue chine stripe along each waist flank
  part(
    [-5.0, 4.0, -5.95, -5.6, 2.3, 2.75],
    [-6.5, 6.0, -3.05, -2.8, 2.6, 3.15],
    wBody,
    C.hullB,
    C.hullB,
  );
  part(
    [-5.0, 4.0, 5.6, 5.95, 2.3, 2.75],
    [-6.5, 6.0, 2.8, 3.05, 2.6, 3.15],
    wBody,
    C.hullB,
    C.hullB,
  );
  part(
    [-3.6, 1.6, -2.2, 2.2, 5.5, 5.9],
    [-9.5, 7.0, -1.5, 1.5, 4.1, 4.7],
    wBody,
    C.gun,
    C.gunD,
    C.gunD,
    C.frameD,
  ); // roof deck -> dorsal spine

  // ── NOSE: the block stretches forward + sharpens to the wedge ──
  // It used to say that and not do it. The prow was two stacked boxes -- a slab at
  // half-width 1.5 running to x 19.5, then a second slab at 0.6 starting at 18.0 --
  // so the "sharpening" was a STEP down, not a taper, and every edge of the most-seen
  // part of the ship met at a right angle. partX was already in scope and the fuselage
  // immediately behind it already used it.
  //
  // Now the block draws in as it runs forward and the tip wedge carries that same line
  // out to a near-point, so the prow reads as one continuous wedge. Insets scale with
  // the fold weight, so the folded buggy state is untouched.
  partX(
    [11.0, 13.0, -1.8, 1.8, 1.6, 2.85],
    [12.5, 19.5, -1.5, 1.5, 1.9, 3.0],
    wNose,
    [0, 0, 0, 0],
    [0.85, 0.85, 0.22, 0.34],
    C.hullT,
    C.hullT,
    C.hullB,
    C.hullD,
  );
  partX(
    [12.8, 13.0, -1.2, 1.2, 1.8, 2.5],
    [18.0, 20.6, -0.6, 0.6, 2.0, 2.6],
    wNose,
    [0, 0, 0, 0],
    [0.5, 0.5, 0.24, 0.24],
    C.hullB,
    C.hullD,
  ); // tip wedge, drawn to a near-point
  // glacis headlights -> cheek nav lamps (raked back into the cheek line)
  partX(
    [11.4, 12.2, -2.4, -1.3, 2.9, 3.6],
    [13.6, 15.2, -2.3, -1.6, 2.2, 2.9],
    wNose,
    [0.12, 0.02, 0.08, 0.08],
    [0.24, 0.06, 0.14, 0.14],
    C.light,
    C.light,
  );
  partX(
    [11.4, 12.2, 1.3, 2.4, 2.9, 3.6],
    [13.6, 15.2, 1.6, 2.3, 2.2, 2.9],
    wNose,
    [0.02, 0.12, 0.08, 0.08],
    [0.06, 0.24, 0.14, 0.14],
    C.light,
    C.light,
  );

  // ── WINGS: the side mass swings out in two segments and sweeps back ──
  for (const side of [-1, 1]) {
    const sy = (v) => side * v;
    // TOPOLOGY (no-two-alike): the same seven fold sources per side carry
    // alternate destinations -- CANARD (fore-planes + an aft main delta),
    // TRIFIN (stub wings + canted vertical side fins joining the tail
    // pair), LIFTBODY (the panels collapse into hull chines: the wingless
    // body). Every plan keeps the banking elevon, and the wingtip pose ref
    // rides each plan's true tip so trails and the sweep shear stay welded.
    const elv = -sy(1) * bank * 1.6 * wWings;
    // ── STRAIGHT-EDGE WING CONSTRUCTION (2026-07-19, Mac: the wings should be
    // completely angled straight, not blocky). Every plan below builds its
    // surfaces from LINES rather than stacked rectangles.
    //
    // The old construction laid each panel down as an axis-aligned box, so an
    // edge ran parallel to the fuselage inside a panel and jumped at the seam:
    // swept in aggregate, a staircase up close. Three taper primitives fix it,
    // one per dominant axis, and each plan uses the one its surfaces run along:
    //
    //   spanwise surfaces (LOCKED, SWEPT, CANARD delta)  -> partY
    //   vertical surfaces (TRIFIN fins)                  -> partT
    //   fore-aft surfaces (LIFTBODY chines)              -> partX
    //
    // `lines` builds the four edge functions for a spanwise surface, and `segY`
    // places a segment's ends exactly on them. Consecutive segments share a
    // boundary station, so seams meet on the line instead of stepping.
    const lines = (yR, yT, leR, leT, teR, teT, zbR, zbT, ztR, ztT) => {
      const f = (a, b) => (y) => a + ((y - yR) * (b - a)) / (yT - yR);
      return { yR, yT, LE: f(leR, leT), TE: f(teR, teT), ZB: f(zbR, zbT), ZT: f(ztR, ztT) };
    };
    const segY = (Ln, F, ya, yb, cF, cD, csF, csD) => {
      const x0 = Math.min(Ln.TE(ya), Ln.TE(yb)),
        x1 = Math.max(Ln.LE(ya), Ln.LE(yb));
      const z0 = Math.min(Ln.ZB(Ln.yR), Ln.ZB(Ln.yT)),
        z1 = Math.max(Ln.ZT(Ln.yR), Ln.ZT(Ln.yT));
      partY(
        F,
        [x0, x1, sy(ya), sy(yb), z0, z1],
        wWings,
        [Ln.TE(ya) - x0, x1 - Ln.LE(ya), Ln.ZB(ya) - z0, z1 - Ln.ZT(ya)],
        [Ln.TE(yb) - x0, x1 - Ln.LE(yb), Ln.ZB(yb) - z0, z1 - Ln.ZT(yb)],
        cF,
        cD,
        csF,
        csD,
      );
    };
    if (WP === 'CANARD') {
      // Two straight surfaces: a short fore-plane and the aft main delta. The
      // delta's leading edge rakes hard (that IS the delta read) and both edges
      // are single lines, where before they stepped -5.2 / -6.0 / -8.5.
      const CN = lines(2.6, 5.4, 10.5, 8.6, 6.5, 5.9, 2.85, 2.8, 3.25, 3.18);
      segY(
        CN,
        [-2.0, 3.5, sy(3.8), sy(5.6), 2.0, 2.7],
        2.6,
        5.4,
        C.hullT,
        C.hullT,
        C.hullB,
        C.hullB,
      );
      const DL = lines(3.0, 12.6, -5.2, -8.5, -9.8, -14.4, 2.85, 2.5, 3.38, 3.0);
      segY(
        DL,
        [-4.6, -0.6, sy(5.5), sy(5.85), 2.0, 2.55],
        3.0,
        7.2,
        C.hullT,
        C.hullT,
        C.hullB,
        C.hullB,
      );
      segY(
        DL,
        [-3.8, 0.2, sy(4.6), sy(5.9), 2.0, 2.6],
        7.2,
        10.2,
        C.hullT,
        C.hullT,
        C.hullB,
        C.hullD,
      );
      segY(
        DL,
        [-2.6, 1.5, sy(4.85), sy(5.9), 2.0, 2.55],
        10.2,
        12.6,
        C.hullT,
        C.hullT,
        C.hullB,
        C.hullD,
      );
      partY(
        [-4.4, -3.85, sy(4.7), sy(5.8), 2.05, 2.5],
        [DL.TE(11.6), DL.TE(11.6) + 1.1, sy(7.4), sy(11.6), 2.62 + elv, 3.02 + elv],
        wWings,
        [0, 0, 0, 0],
        [0.15, 0.4, 0.05, 0.05],
        C.hullB,
        C.hullD,
      ); // elevon on the delta's trailing edge
      partY(
        [-2.2, -0.4, sy(5.6), sy(5.9), 2.15, 2.5],
        [CN.LE(5.5) - 1.6, CN.LE(4.6), sy(4.6), sy(5.5), 2.95, 3.3],
        wWings,
        [0, 0, 0, 0],
        [0.7, 0.4, 0.03, 0.03],
        C.hullB,
        C.hullD,
      ); // strake laid ALONG the canard's leading edge
      partY(
        [-1.5, 0.5, sy(5.6), sy(5.9), 2.1, 2.5],
        [DL.TE(12.6) + 0.4, DL.TE(12.6) + 2.1, sy(11.9), sy(12.6), 2.5, 3.1],
        wWings,
        [0, 0, 0, 0],
        [0.45, 0.45, 0.06, 0.06],
        C.gunD,
        C.frameD,
      ); // tip fairing tapered off the delta point
      shipPose.wingtips[side > 0 ? 0 : 1] = [
        L(-0.5, A ? A.x(-13.0) : -13.0, wWings),
        sy(L(5.75, A ? A.y(12.25) : 12.25, wWings)),
        L(2.3, A ? A.z(2.8) : 2.8, wWings),
      ];
    } else if (WP === 'TRIFIN') {
      // The stub wing is spanwise; the FIN is vertical, so its taper runs on z
      // (partT) instead of stacking three boxes up a staircase. The fin now
      // narrows in chord as it rises and leans to a raked tip.
      const ST2 = lines(2.8, 6.4, 2.0, 1.2, -2.5, -3.4, 2.7, 2.72, 3.3, 3.16);
      segY(
        ST2,
        [-2.0, 3.5, sy(3.8), sy(5.6), 2.0, 2.7],
        2.8,
        6.4,
        C.hullT,
        C.hullT,
        C.hullB,
        C.hullB,
      );
      partT(
        [-4.6, -0.6, sy(5.5), sy(5.85), 2.0, 2.55],
        [-6.5, -3.5, sy(4.6), sy(5.6), 2.8, 4.4],
        wWings,
        [0.5, 0.2, 0.1, 0.1],
        [0, 0, 0, 0],
        C.hullT,
        C.hullT,
        C.hullB,
        C.hullB,
      ); // fin root pylon: already drawing in as it rises
      partT(
        [-3.8, 0.2, sy(4.6), sy(5.9), 2.0, 2.6],
        [-7.0, -3.9, sy(4.85), sy(5.65), 4.4, 7.4],
        wWings,
        [1.1, 0.5, 0.12, 0.12],
        [0.15, 0.1, 0, 0],
        C.hullT,
        C.hullT,
        C.hullB,
        C.hullD,
      ); // the SIDE FIN: chord narrows straight as it climbs
      partT(
        [-2.6, 1.5, sy(4.85), sy(5.9), 2.0, 2.55],
        [-6.6, -4.4, sy(4.95), sy(5.55), 7.4, 9.3],
        wWings,
        [0.9, 0.45, 0.14, 0.14],
        [0.1, 0.05, 0, 0],
        C.hullT,
        C.hullT,
        C.hullB,
        C.hullD,
      ); // upper taper carries the same rake to the tip
      partY(
        [-4.4, -3.85, sy(4.7), sy(5.8), 2.05, 2.5],
        [-3.4, -2.3, sy(3.2), sy(6.2), 2.62 + elv, 3.02 + elv],
        wWings,
        [0, 0, 0, 0],
        [0.2, 0.35, 0.05, 0.05],
        C.hullB,
        C.hullD,
      ); // stub-wing trailing flap
      partT(
        [-2.2, -0.4, sy(5.6), sy(5.9), 2.15, 2.5],
        [-4.9, -3.8, sy(4.98), sy(5.6), 4.4, 8.8],
        wWings,
        [0.75, 0.3, 0.05, 0.05],
        [0, 0, 0, 0],
        C.hullB,
        C.hullD,
      ); // leading accent riding the fin's straight edge
      part(
        [-1.5, 0.5, sy(5.6), sy(5.9), 2.1, 2.5],
        [-6.2, -5.1, sy(5.0), sy(5.5), 9.1, 9.5],
        wWings,
        C.gunD,
        C.frameD,
      ); // tip cap
      shipPose.wingtips[side > 0 ? 0 : 1] = [
        L(-0.5, A ? A.x(-5.6) : -5.6, wWings),
        sy(L(5.75, A ? A.y(5.3) : 5.3, wWings)),
        L(2.3, A ? A.z(9.1) : 9.1, wWings),
      ];
    } else if (WP === 'LIFTBODY') {
      // Chines run FORE-AFT at near-constant span, so their taper is on x
      // (partX). Before, four boxes stepped along the body; now each chine
      // draws to a point and they read as one continuous edge down the hull.
      partX(
        [-2.0, 3.5, sy(3.8), sy(5.6), 2.0, 2.7],
        [-2.0, 4.8, sy(3.4), sy(5.0), 2.5, 3.2],
        wWings,
        [0.35, 0.15, 0.1, 0.1],
        [0.9, 0.4, 0.12, 0.12],
        C.hullT,
        C.hullT,
        C.hullB,
        C.hullB,
      ); // forward chine, drawn to a point at the nose end
      partX(
        [-4.6, -0.6, sy(5.5), sy(5.85), 2.0, 2.55],
        [-8.2, -1.8, sy(3.5), sy(5.1), 2.55, 3.25],
        wWings,
        [0.3, 0.12, 0.08, 0.08],
        [0.3, 0.12, 0.08, 0.08],
        C.hullT,
        C.hullT,
        C.hullB,
        C.hullB,
      ); // mid chine
      partX(
        [-3.8, 0.2, sy(4.6), sy(5.9), 2.0, 2.6],
        [-13.2, -7.6, sy(3.3), sy(4.8), 2.6, 3.2],
        wWings,
        [0.55, 0.2, 0.1, 0.1],
        [0.25, 0.1, 0.06, 0.06],
        C.hullT,
        C.hullT,
        C.hullB,
        C.hullD,
      ); // aft chine
      partX(
        [-2.6, 1.5, sy(4.85), sy(5.9), 2.0, 2.55],
        [-15.2, -12.6, sy(2.8), sy(4.0), 2.65, 3.1],
        wWings,
        [1.15, 0.45, 0.16, 0.16],
        [0.2, 0.1, 0.05, 0.05],
        C.hullT,
        C.hullT,
        C.hullB,
        C.hullD,
      ); // tail taper: the chine runs out to a point
      partX(
        [-4.4, -3.85, sy(4.7), sy(5.8), 2.05, 2.5],
        [-15.7, -14.6, sy(2.6), sy(4.4), 2.62 + elv, 3.02 + elv],
        wWings,
        [0.4, 0.15, 0.05, 0.05],
        [0, 0, 0, 0],
        C.hullB,
        C.hullD,
      ); // body flap
      partX(
        [-2.2, -0.4, sy(5.6), sy(5.9), 2.15, 2.5],
        [-1.5, 4.2, sy(4.7), sy(5.08), 2.8, 3.15],
        wWings,
        [0.2, 0.08, 0.03, 0.03],
        [0.85, 0.35, 0.05, 0.05],
        C.hullB,
        C.hullD,
      ); // leading accent, pointed at the bow end
      part(
        [-1.5, 0.5, sy(5.6), sy(5.9), 2.1, 2.5],
        [-9.5, -7.0, sy(4.75), sy(5.12), 2.6, 3.05],
        wWings,
        C.gunD,
        C.frameD,
      ); // chine edge light
      shipPose.wingtips[side > 0 ? 0 : 1] = [
        L(-0.5, A ? A.x(-8.0) : -8.0, wWings),
        sy(L(5.75, A ? A.y(4.9) : 4.9, wWings)),
        L(2.3, A ? A.z(2.85) : 2.85, wWings),
      ];
    } else {
      // LOCKED and SWEPT are the SAME construction at two rakes. LOCKED keeps
      // the authored planform's own root and tip stations, straightened; SWEPT
      // pulls the tip much further aft for a hard-raked delta read. Both put
      // their edges on single lines root to tip.
      const hard = WP === 'SWEPT';
      const Ln = hard
        ? lines(2.8, 13.2, 3.0, -10.5, -3.5, -15.2, 2.7, 2.42, 3.3, 2.9)
        : lines(2.8, 13.2, 3.0, -6.5, -3.5, -12.8, 2.7, 2.5, 3.3, 3.0);
      segY(
        Ln,
        [-2.0, 3.5, sy(3.8), sy(5.6), 2.0, 2.7],
        2.8,
        6.4,
        C.hullT,
        C.hullT,
        C.hullB,
        C.hullB,
      );
      segY(
        Ln,
        [-4.6, -0.6, sy(5.5), sy(5.85), 2.0, 2.55],
        6.4,
        9.0,
        C.hullT,
        C.hullT,
        C.hullB,
        C.hullB,
      );
      segY(
        Ln,
        [-3.8, 0.2, sy(4.6), sy(5.9), 2.0, 2.6],
        9.0,
        11.2,
        C.hullT,
        C.hullT,
        C.hullB,
        C.hullD,
      );
      segY(
        Ln,
        [-2.6, 1.5, sy(4.85), sy(5.9), 2.0, 2.55],
        11.2,
        13.2,
        C.hullT,
        C.hullT,
        C.hullB,
        C.hullD,
      );
      // ELEVON: unchanged in behaviour, still deflects with the banking roll.
      partY(
        [-4.4, -3.85, sy(4.7), sy(5.8), 2.05, 2.5],
        [Ln.TE(12.2), Ln.TE(12.2) + 1.15, sy(8.0), sy(12.2), 2.62 + elv, 3.02 + elv],
        wWings,
        [0, 0, 0, 0],
        [0.15, 0.45, 0.05, 0.05],
        C.hullB,
        C.hullD,
      );
      partY(
        [-2.2, -0.4, sy(5.6), sy(5.9), 2.15, 2.5],
        [Ln.LE(9.2) - 1.5, Ln.LE(6.0), sy(6.0), sy(9.2), 2.98, 3.24],
        wWings,
        [0, 0, 0, 0],
        [0.9, 0.5, 0.03, 0.03],
        C.hullB,
        C.hullD,
      ); // strake along the straight leading edge
      partY(
        [-1.5, 0.5, sy(5.6), sy(5.9), 2.1, 2.5],
        [
          Ln.TE(13.2) + 0.4,
          Ln.TE(13.2) + 2.2,
          sy(12.5),
          sy(13.2),
          Ln.ZB(12.9) + 0.05,
          Ln.ZT(12.9) - 0.05,
        ],
        wWings,
        [0, 0, 0, 0],
        [0.45, 0.45, 0.06, 0.06],
        C.light,
        C.light,
      ); // wingtip light
      shipPose.wingtips[side > 0 ? 0 : 1] = [
        L(-0.5, A ? A.x(Ln.TE(13.2) + 1.3) : Ln.TE(13.2) + 1.3, wWings),
        sy(L(5.75, A ? A.y(12.85) : 12.85, wWings)),
        L(2.3, A ? A.z(2.8) : 2.8, wWings),
      ];
    }

    // REAR wheel -> outboard nacelle ring (swings up + back, spinning)
    const wr = LP([-8, sy(6), 2.7], [-11.4, sy(7.9), 4.0], wWRear);
    wheelP(wr[0], wr[1], wr[2], L(2.7, 1.9, wWRear), L(1.35, 1.0, wWRear), wWRear * 7);
    // nacelle body grows around the ring as it locks, on a PYLON tying it into the wing
    {
      // the nacelle GROWS around its ring rather than appearing at wWRear > 0.55,
      // which added 24 faces in one step at s = 0.29. nk runs 0 -> 1 across the same
      // window, so at full deploy the box is identical to the authored one.
      const nk = Math.max(0, Math.min(1, (wWRear - 0.15) / 0.85));
      box(
        wr[0] - 2.6 * nk,
        wr[0] + 2.2 * nk,
        wr[1] - 0.9 * nk,
        wr[1] + 0.9 * nk,
        wr[2] - 1.4 * nk,
        wr[2] + 1.4 * nk,
        C.hullB,
        C.hullD,
      );
      box(
        wr[0] - 1.5,
        wr[0] + 0.9,
        // the pylon reaches the wing assembly that ACTUALLY exists: on
        // LIFTBODY and TRIFIN the locked wing surface at 6.2 is gone, so
        // the pylon runs inboard to the chine / stub instead of floating
        Math.min(wr[1], sy(WP === 'LIFTBODY' || WP === 'TRIFIN' ? 3.9 : 6.2)),
        Math.max(wr[1], sy(WP === 'LIFTBODY' || WP === 'TRIFIN' ? 3.9 : 6.2)),
        2.95,
        wr[2] + 0.3,
        C.frameD,
        C.frameD,
      );
    }

    // MID wheel -> belly gear disc (folds flat; pose.gear drops it for touchdown)
    const gz = L(2.7, A ? A.z(1.7) : 1.7, wGearM) - 1.1 * gear * wGearM;
    const wm = LP([0, sy(6), 2.7], [1.5, sy(A ? A.y(2.6) : 2.6), gz], wGearM);
    wheelP(wm[0], wm[1], wm[2], L(2.7, 1.15, wGearM), L(1.35, 0.55, wGearM), wGearM * 5);
    shipPose.gear[side > 0 ? 0 : 1] = wm;

    // FRONT wheel -> RCS disc tucked into the nose cheek
    const wf = LP([8, sy(6), 2.7], [9.5, sy(3.2), 2.4], wWFront);
    wheelP(wf[0], wf[1], wf[2], L(2.7, 1.0, wWFront), L(1.35, 0.5, wWFront), wWFront * 6);

    // CARGO RACK crates -> twin tail fins (rise + cant slightly outward).
    // TOPOLOGY (no-two-alike): the same three sources per side carry
    // alternate destinations -- VEE (the pieces step OUTWARD as they rise)
    // or HIGHBOOM (both sides crowd the centerline into one tall boom).
    if (TT === 'VEE') {
      partT(
        [-9.0, -7.0, sy(0.2), sy(2.1), 5.18, 6.0],
        [-13.8, -10.8, sy(1.6), sy(2.7), 4.4, 6.7],
        wFins,
        [1.1, 0.2, 0.2, 0.2],
        [0, 0, 0, 0],
        C.hullT,
        C.hullT,
        C.hullB,
        C.hullB,
      ); // fin -> the lower V segment
      part(
        [-8.6, -7.4, sy(0.5), sy(1.8), 5.3, 5.8],
        [-13.2, -11.0, sy(2.9), sy(3.9), 6.4, 8.5],
        wFins,
        C.gunD,
        C.hullD,
      ); // cap -> the upper segment, STEPPED OUTBOARD
      part(
        [-7.9, -7.6, sy(1.45), sy(1.75), 5.62, 5.74],
        [-12.4, -11.6, sy(3.6), sy(4.05), 8.35, 8.62],
        wFins,
        C.light,
        C.light,
      ); // nav light at the outer tip
    } else if (TT === 'HIGHBOOM') {
      partT(
        [-9.0, -7.0, sy(0.2), sy(2.1), 5.18, 6.0],
        [-14.0, -11.2, sy(0.22), sy(0.85), 4.4, 9.6],
        wFins,
        [1.3, 0.2, 0.15, 0.15],
        [0, 0, 0, 0],
        C.hullT,
        C.hullT,
        C.hullB,
        C.hullB,
      ); // fin -> a boom half: the pair fuses into one tall tail
      part(
        [-8.6, -7.4, sy(0.5), sy(1.8), 5.3, 5.8],
        [-13.3, -11.7, sy(0.28), sy(0.8), 9.4, 10.8],
        wFins,
        C.gunD,
        C.hullD,
      ); // cap -> the upper boom
      part(
        [-7.9, -7.6, sy(1.45), sy(1.75), 5.62, 5.74],
        [-12.7, -12.0, sy(0.2), sy(0.62), 10.7, 11.05],
        wFins,
        C.light,
        C.light,
      ); // beacon at the boom head
    } else {
      partT(
        [-9.0, -7.0, sy(0.2), sy(2.1), 5.18, 6.0],
        [-14.2, -10.8, sy(1.7), sy(2.6), 4.4, 8.6],
        wFins,
        [1.6, 0.25, 0.22, 0.22],
        [0, 0, 0, 0],
        C.hullT,
        C.hullT,
        C.hullB,
        C.hullB,
      ); // fin: sweeps back to a thin tapered tip (sides hold the accent --
      // hullD blades vanished against the dark at rear-quarter angles)
      part(
        [-8.6, -7.4, sy(0.5), sy(1.8), 5.3, 5.8],
        [-13.4, -11.4, sy(1.9), sy(2.4), 7.8, 8.9],
        wFins,
        C.gunD,
        C.hullD,
      ); // fin cap
      part(
        [-7.9, -7.6, sy(1.45), sy(1.75), 5.62, 5.74],
        [-12.0, -11.5, sy(1.95), sy(2.35), 8.66, 8.9],
        wFins,
        C.light,
        C.light,
      ); // fin NAV LIGHT: both fins read at any angle, any palette
    }
  }
  // rack base -> fin root fairing
  part(
    [-9.6, -4.6, -2.7, 2.7, 4.95, 5.18],
    [-14.6, -9.8, -2.8, 2.8, 4.2, 4.8],
    wFins,
    C.frameD,
    C.frameD,
  );

  // ── NOZZLES: the three rear vents unfold aft and open into the main trio.
  // TOPOLOGY (no-two-alike): the engine COUNT branches -- TWINS (the center
  // source folds to a flush tail vent between two big bells) or a QUAD ROW
  // (the center source SPLITS to feed the inner pair). The locked trio with
  // its flagship two-step main bell stays verbatim. shipPose.nozzles is
  // rebuilt per count; the editor iterates it generically. ──
  const nozGlow = LC(C.gunD, C.light, Math.min(1, thrust * 1.4));
  if (ENG === 2) {
    shipPose.nozzles.length = 0;
    // the center vent's fold target: a flush tail vent between the twins
    partX(
      [-13.2, -12.6, -0.6, 0.6, 2.5, 3.6],
      [-15.3, -14.5, -0.5, 0.5, 2.75, 3.55],
      wNoz,
      [0, 0, 0, 0],
      [0.18, 0.18, 0.14, 0.14],
      C.gunD,
      C.frameD,
      C.frameD,
      C.frameD,
    );
    for (const i of [-1, 1]) {
      const ny = i * L(1.6, A ? A.y(3.3) : 3.3, wNoz);
      partX(
        [-13.2, -12.6, i * 1.6 - 0.55, i * 1.6 + 0.55, 2.5, 3.6],
        [-16.7, -14.3, ny - 1.18, ny + 1.18, 2.2, 4.25],
        wNoz,
        [0, 0, 0, 0],
        [0.5, 0.5, 0.35, 0.35],
        C.gun,
        C.gunD,
        C.gunD,
        C.frameD,
      ); // the BIG twin bell: flares aft to the exit, narrows into the hull
      {
        // grows out of the twin housing's LIVE aft face (-13.2 -> -16.7 under wNoz)
        // rather than appearing at a threshold. Same rule as the main bell.
        const tx = L(-13.2, A ? A.x(-16.7) : -16.7, wNoz);
        box(
          L(tx, A ? A.x(-17.05) : -17.05, wNoz),
          L(tx, A ? A.x(-16.65) : -16.65, wNoz),
          ny - 0.92 * wNoz,
          ny + 0.92 * wNoz,
          L(L(2.5, A ? A.z(2.2) : 2.2, wNoz), A ? A.z(2.5) : 2.5, wNoz),
          L(L(3.6, A ? A.z(4.25) : 4.25, wNoz), A ? A.z(3.95) : 3.95, wNoz),
          nozGlow,
          nozGlow,
        );
      }
      shipPose.nozzles.push([
        L(-12.9, A ? A.x(-17.2) : -17.2, wNoz),
        ny,
        L(3.05, A ? A.z(3.2) : 3.2, wNoz),
      ]);
    }
  } else if (ENG === 4) {
    shipPose.nozzles.length = 0;
    for (const q of [-1.5, -0.5, 0.5, 1.5]) {
      const ny = q * L(1.1, A ? A.y(1.95) : 1.95, wNoz);
      // inner pair shares the center source (it SPLITS); outers keep theirs
      const srcY = Math.abs(q) < 1 ? [-0.6, 0.6] : [q * 1.07 - 0.55, q * 1.07 + 0.55];
      partX(
        [-13.2, -12.6, srcY[0], srcY[1], 2.5, 3.6],
        [-15.8, -14.4, ny - 0.68, ny + 0.68, 2.5, 3.9],
        wNoz,
        [0, 0, 0, 0],
        [0.28, 0.28, 0.22, 0.22],
        C.gun,
        C.gunD,
        C.gunD,
        C.frameD,
      ); // one of the quad row, each flaring aft
      {
        // grows out of the quad housing's LIVE aft face (-13.2 -> -15.8 under wNoz)
        const qx = L(-13.2, A ? A.x(-15.8) : -15.8, wNoz);
        box(
          L(qx, A ? A.x(-16.1) : -16.1, wNoz),
          L(qx, A ? A.x(-15.75) : -15.75, wNoz),
          ny - 0.5 * wNoz,
          ny + 0.5 * wNoz,
          L(L(2.5, A ? A.z(2.5) : 2.5, wNoz), A ? A.z(2.72) : 2.72, wNoz),
          L(L(3.6, A ? A.z(3.9) : 3.9, wNoz), A ? A.z(3.68) : 3.68, wNoz),
          nozGlow,
          nozGlow,
        );
      }
      shipPose.nozzles.push([
        L(-12.9, A ? A.x(-16.3) : -16.3, wNoz),
        ny,
        L(3.05, A ? A.z(3.2) : 3.2, wNoz),
      ]);
    }
  } else {
    // the singleton guard: a prior 2- or 4-engine build leaves nozzles at
    // the wrong length, and the indexed writes below never truncate -- a
    // ghost nozzle would keep a stale plume alive in the editor
    shipPose.nozzles.length = 3;
    for (let i = -1; i <= 1; i++) {
      const main = i === 0; // the CENTER is the MAIN BOOSTER: a real two-step bell
      const ny = i * L(1.6, A ? A.y(2.85) : 2.85, wNoz);
      if (main) {
        // housing -> throat -> flared lip: a proper engine bell, dominant at the tail
        partX(
          [-13.2, -12.6, -0.6, 0.6, 2.5, 3.6],
          [-15.6, -14.2, -1.5, 1.5, 1.85, 4.6],
          wNoz,
          [0, 0, 0, 0],
          [0.45, 0.45, 0.4, 0.4],
          C.gun,
          C.gunD,
          C.gunD,
          C.frameD,
        ); // housing block, drawing in where it meets the hull
        {
          // THE BELL GROWS, it does not appear. This was gated behind `wNoz > 0.5`,
          // which is a hard threshold inside a continuous fold: measured across the
          // whole transformation, 30 faces and 4.44 units of ship length arrived in a
          // single 0.01 step at s = 0.60, where wNoz crosses 0.5. Every coordinate now
          // lerps out of the housing's own aft face (x -15.6, y +-1.5, z 1.85..4.6), so
          // the bell telescopes out of the housing instead. At wNoz = 1 each value is
          // identical to the authored one, so the deployed ship is byte-for-byte
          // unchanged -- only the journey to it is continuous.
          //
          // The collapse target must be the housing's LIVE aft face, not its deployed
          // one. Collapsing to the deployed face (-15.6) left the bell protruding from
          // the folded buggy and broke the family law: folded length went 26.20 -> 29.00.
          // The housing itself lerps [-13.2,-12.6, +-0.6, 2.5..3.6] -> [-15.6,-14.2,
          // +-1.5, 1.85..4.6] under wNoz, so the bell has to ride that same lerp.
          const hx = L(-13.2, A ? A.x(-15.6) : -15.6, wNoz);
          const hy = L(0.6, A ? A.y(1.5) : 1.5, wNoz);
          const hz0 = L(2.5, A ? A.z(1.85) : 1.85, wNoz);
          const hz1 = L(3.6, A ? A.z(4.6) : 4.6, wNoz);
          const gx = (f, t) => L(hx, A ? A.x(t) : t, wNoz);
          const gy = (f, t) => L(Math.sign(f) * hy, A ? A.y(t) : t, wNoz);
          const gz = (f, t) => L(f < 3 ? hz0 : hz1, A ? A.z(t) : t, wNoz);
          xtaper(
            gx(-15.6, -17.0),
            gx(-15.6, -15.5),
            gy(-1.5, -1.45),
            gy(1.5, 1.45),
            gz(1.85, 2.05),
            gz(4.6, 4.4),
            [0.1, 0.1, 0.05, 0.05],
            [-0.1, -0.1, -0.1, -0.1],
            C.gunD,
            C.frameD,
          ); // throat: widening aft
          xtaper(
            gx(-15.6, -18.1),
            gx(-15.6, -16.9),
            gy(-1.5, -1.55),
            gy(1.5, 1.55),
            gz(1.85, 1.95),
            gz(4.6, 4.5),
            [-0.4, -0.4, -0.35, -0.35],
            [0, 0, 0, 0],
            C.gunD,
            C.gunD,
          ); // the bell LIP: a true frustum flare
          // the burning throat face rides the same growth, so it never appears
          // detached from a bell that is still telescoping out
          box(
            gx(-15.6, -18.25),
            gx(-15.6, -17.95),
            gy(-1.5, -1.55),
            gy(1.5, 1.55),
            gz(1.85, 1.95),
            gz(4.6, 4.5),
            nozGlow,
            nozGlow,
          );
          // glowing rim ring around the lip under thrust
          if (thrust > 0.05) {
            const rim = LC(C.frameD, C.light, Math.min(1, thrust));
            const rx0 = A ? A.x(-18.2) : -18.2,
              rx1 = A ? A.x(-17.6) : -17.6,
              ry = A ? A.y(2.05) : 2.05;
            box(rx0, rx1, -ry, ry, A ? A.z(1.5) : 1.5, A ? A.z(1.78) : 1.78, rim, rim);
            box(rx0, rx1, -ry, ry, A ? A.z(4.68) : 4.68, A ? A.z(4.96) : 4.96, rim, rim);
          }
        }
        shipPose.nozzles[1] = [
          L(-12.9, A ? A.x(-18.4) : -18.4, wNoz),
          0,
          L(3.05, A ? A.z(3.2) : 3.2, wNoz),
        ];
      } else {
        // outboard pair: slim auxiliary nozzles flanking the main bell
        partX(
          [-13.2, -12.6, i * 1.6 - 0.55, i * 1.6 + 0.55, 2.5, 3.6],
          [-16.0, -14.4, ny - 0.78, ny + 0.78, 2.45, 3.95],
          wNoz,
          [0, 0, 0, 0],
          [0.3, 0.3, 0.25, 0.25],
          C.gun,
          C.gunD,
          C.gunD,
          C.frameD,
        );
        // same growth rule as the main bell: the aux glow face telescopes out of its
        // own housing aft face rather than appearing when wNoz crosses a threshold
        {
          // same rule: collapse to the aux housing's LIVE aft face, which itself
          // lerps -13.2 -> -16.0 under wNoz
          const ax = L(-13.2, A ? A.x(-16.0) : -16.0, wNoz);
          box(
            L(ax, A ? A.x(-16.3) : -16.3, wNoz),
            L(ax, A ? A.x(-15.95) : -15.95, wNoz),
            ny - 0.55 * wNoz,
            ny + 0.55 * wNoz,
            L(L(2.5, A ? A.z(2.45) : 2.45, wNoz), A ? A.z(2.7) : 2.7, wNoz),
            L(L(3.6, A ? A.z(3.95) : 3.95, wNoz), A ? A.z(3.7) : 3.7, wNoz),
            nozGlow,
            nozGlow,
          );
        }
        shipPose.nozzles[i + 1] = [
          L(-12.9, A ? A.x(-16.5) : -16.5, wNoz),
          ny,
          L(3.05, A ? A.z(3.2) : 3.2, wNoz),
        ];
      }
    }
  }

  // ── CANOPY: the LIDAR dome slides forward into the bubble; light bar -> sill ──
  const cux = L(-0.2, 8.2, wCanopy);
  part(
    [cux - 1.6, cux + 1.4, -1.15, 1.15, 5.55, 6.05],
    [cux - 2.4, cux + 3.4, -1.5, 1.5, 3.8, 5.5],
    wCanopy,
    C.glass,
    C.glass,
    C.frameD,
    C.frameD,
  );
  part(
    [7.6, 8.4, -3.0, 3.0, 4.35, 4.62],
    [5.4, 6.4, -1.8, 1.8, 3.6, 4.2],
    wCanopy,
    C.frameD,
    C.gunD,
  ); // light bar -> sill
  // canopy frame rails
  part(
    [-1.8, 1.6, -1.3, -1.05, 5.5, 5.9],
    [5.6, 11.8, -1.65, -1.4, 3.7, 4.3],
    wCanopy,
    C.frame,
    C.frameD,
  );
  part(
    [-1.8, 1.6, 1.05, 1.3, 5.5, 5.9],
    [5.6, 11.8, 1.4, 1.65, 3.7, 4.3],
    wCanopy,
    C.frame,
    C.frameD,
  );

  // ── ANTENNAE: the masts lie back along the spine and lock last ──
  part(
    [-3.3, -3.0, 1.3, 1.7, 5.85, 7.6],
    [-8.8, -4.4, 1.1, 1.45, 4.5, 4.85],
    wAnt,
    C.frameD,
    C.frameD,
  );
  part(
    [-3.3, -3.0, -1.7, -1.3, 5.85, 7.0],
    [-8.2, -4.4, -1.45, -1.1, 4.5, 4.8],
    wAnt,
    C.frameD,
    C.frameD,
  );
  part(
    [0.8, 1.5, -1.9, 1.9, 5.9, 6.4],
    [-3.8, -1.6, -1.4, 1.4, 4.45, 4.95],
    wAnt,
    C.gunD,
    C.frameD,
  ); // comms panel folds flat

  // family scale law: the unfolded form is bigger than the folded mass
  // ── WING SWEEP (PROC genome): a shear on everything outboard of the wing
  // seam, fold-weighted so the sweep GROWS as the wings deploy. Each unique
  // point shears exactly once (corner arrays are shared between faces). The
  // wingtip pose refs ride the same shear so plumes and trails stay welded.
  if (A && A.sweep) {
    const sK = A.sweep * W(0.3, 0.9);
    const seen = new Set();
    for (const f of faces)
      for (const p of f.p) {
        if (seen.has(p)) continue;
        seen.add(p);
        const a = Math.abs(p[1]);
        if (a > A.seam) p[0] -= sK * (a - A.seam);
      }
    for (const t of shipPose.wingtips) {
      const a = Math.abs(t[1]);
      if (a > A.seam) t[0] -= sK * (a - A.seam);
    }
  }

  const K = L(1, 1.18, W(0.05, 0.9));
  for (const f of faces) f.p = f.p.map((p) => [p[0] * K, p[1] * K, p[2] * K]);
  shipPose.nozzles = shipPose.nozzles.map((p) => [p[0] * K, p[1] * K, p[2] * K]);
  shipPose.wingtips = shipPose.wingtips.map((p) => [p[0] * K, p[1] * K, p[2] * K]);
  shipPose.gear = shipPose.gear.map((p) => [p[0] * K, p[1] * K, p[2] * K]);
  return faces;
}
