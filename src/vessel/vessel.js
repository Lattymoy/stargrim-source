// THE VESSEL — the authored player mothership: geometry, paint genome,
// booster plumes, and the z-buffered pixel renderer. Extracted from
// prototypes/vessel-editor.html (now a thin shell over this module) so the
// runtime VesselScene and the editor share one source of truth.
//
// renderVesselInto(target, cam, tSec, burnT): full pipeline into the given
// half-res buffer set — raster + post + plumes + putImageData. The caller
// owns compositing (background, bodies, blit).
//   target: { bctx, id, zbuf, BW, BH }
//   cam: { yawRad, pitchRad, scale, sunAngleDeg, cx, cy, headingRad? }
//        headingRad (optional): rotate the MODEL about its vertical to face a
//        travel direction (the scene flies the ship); omit for the display
//        turntable (editor) — identity, unchanged.

function mulberry32(seed) {
  return function () {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function ihash(a, b, c) {
  let h = (a * 1619 + b * 31337 + c * 6271) | 0;
  h ^= h >>> 13;
  h = Math.imul(h, 0x9e3779b9);
  h ^= h >>> 11;
  return (h >>> 0) / 4294967296;
}
function lerpRGB(a, b, t) {
  return [
    (a[0] + (b[0] - a[0]) * t) | 0,
    (a[1] + (b[1] - a[1]) * t) | 0,
    (a[2] + (b[2] - a[2]) * t) | 0,
  ];
}
function rampColor(ramp, t) {
  const n = ramp.length - 1;
  const i = Math.min(n - 1, Math.floor(t * n));
  return lerpRGB(ramp[i], ramp[i + 1], t * n - i);
}

// ── PALETTE ──────────────────────────────────────────────────────────────
const STEEL = [
  [24, 24, 28],
  [44, 45, 50],
  [70, 72, 78],
  [105, 108, 114],
  [150, 153, 158],
];
const DARK = [
  [12, 12, 15],
  [20, 21, 25],
  [33, 34, 40],
  [50, 52, 60],
  [72, 75, 84],
];
const RUST = [
  [96, 42, 22],
  [140, 62, 30],
  [185, 88, 40],
  [220, 122, 58],
  [245, 165, 95],
];
const WINDOW = [
  [120, 80, 30],
  [180, 120, 45],
  [230, 165, 70],
  [255, 205, 110],
  [255, 235, 170],
];
const EGLOW = [
  [150, 60, 20],
  [200, 95, 35],
  [240, 140, 55],
  [255, 185, 95],
  [255, 225, 160],
];
const BAYDK = [
  [8, 8, 11],
  [14, 14, 18],
  [22, 23, 28],
  [34, 36, 42],
  [50, 53, 60],
];
const C_OLV = [
  [28, 32, 20],
  [48, 55, 34],
  [72, 82, 52],
  [102, 114, 76],
  [138, 150, 108],
];
const C_SLT = [
  [20, 26, 34],
  [36, 46, 58],
  [56, 70, 86],
  [84, 100, 118],
  [118, 136, 154],
];
const C_RED = [
  [42, 20, 18],
  [70, 32, 28],
  [102, 48, 40],
  [140, 70, 58],
  [178, 100, 84],
];
const NGLOW = [
  [20, 38, 78],
  [38, 74, 150],
  [70, 120, 215],
  [120, 170, 250],
  [195, 220, 255],
];

// ── GEOMETRY HELPERS ─────────────────────────────────────────────────────
export const faces = [];
// every face records its SOURCE ramp + panel jitter + centroid Y, so the
// paint layer can remap ramps by identity and restore the authored
// baseline byte-for-byte (seed 0 = BASE, the morphgen contract).
const F = (p, n, b, emit = 0, src = b, jit = 0) => {
  let cy = 0;
  for (const v of p) cy += v[1];
  faces.push({ p, n, b, emit, src, jit, cy: cy / p.length });
};

function box(x0, y0, z0, x1, y1, z1, ramp, emit = 0) {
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
  F([c[4], c[5], c[6], c[7]], [0, 0, 1], ramp, emit);
  F([c[0], c[3], c[2], c[1]], [0, 0, -1], ramp, emit);
  F([c[0], c[1], c[5], c[4]], [0, -1, 0], ramp, emit);
  F([c[2], c[3], c[7], c[6]], [0, 1, 0], ramp, emit);
  F([c[0], c[4], c[7], c[3]], [-1, 0, 0], ramp, emit);
  F([c[1], c[2], c[6], c[5]], [1, 0, 0], ramp, emit);
}

function panel(p0, p1, p2, p3, nx, ny, nz, ramp, divU, divV, sd) {
  for (let u = 0; u < divU; u++)
    for (let v = 0; v < divV; v++) {
      const g = 0.012,
        u0 = u / divU + g,
        u1 = (u + 1) / divU - g,
        v0 = v / divV + g,
        v1 = (v + 1) / divV - g;
      const L = (t, s) => {
        const ab = [
          p0[0] + (p1[0] - p0[0]) * t,
          p0[1] + (p1[1] - p0[1]) * t,
          p0[2] + (p1[2] - p0[2]) * t,
        ];
        const cd = [
          p3[0] + (p2[0] - p3[0]) * t,
          p3[1] + (p2[1] - p3[1]) * t,
          p3[2] + (p2[2] - p3[2]) * t,
        ];
        return [
          ab[0] + (cd[0] - ab[0]) * s,
          ab[1] + (cd[1] - ab[1]) * s,
          ab[2] + (cd[2] - ab[2]) * s,
        ];
      };
      const jit = (ihash(u + sd * 7, v + sd * 13, sd + 3) - 0.5) * 0.13;
      const jr = ramp.map((c) => c.map((ch) => Math.max(0, Math.min(255, (ch * (1 + jit)) | 0))));
      F([L(u0, v0), L(u1, v0), L(u1, v1), L(u0, v1)], [nx, ny, nz], jr, 0, ramp, jit);
    }
}

function pbox(x0, y0, z0, x1, y1, z1, ramp, sd, du = 3, dv = 2) {
  panel([x0, y1, z1], [x1, y1, z1], [x1, y0, z1], [x0, y0, z1], 0, 0, 1, ramp, du, dv, sd);
  panel([x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0], 0, 0, -1, ramp, du, dv, sd + 1);
  panel([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], 0, -1, 0, ramp, du, dv, sd + 2);
  panel([x1, y1, z0], [x0, y1, z0], [x0, y1, z1], [x1, y1, z1], 0, 1, 0, ramp, du, dv, sd + 3);
  panel([x0, y1, z0], [x0, y0, z0], [x0, y0, z1], [x0, y1, z1], -1, 0, 0, ramp, du, dv, sd + 4);
  panel([x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1], 1, 0, 0, ramp, du, dv, sd + 5);
}

function prismY(cx, cz, r, y0, y1, segs, ramp, caps = 3) {
  for (let s = 0; s < segs; s++) {
    const a0 = (s / segs) * Math.PI * 2,
      a1 = ((s + 1) / segs) * Math.PI * 2;
    const x0 = cx + Math.cos(a0) * r,
      z0 = cz + Math.sin(a0) * r;
    const x1 = cx + Math.cos(a1) * r,
      z1 = cz + Math.sin(a1) * r;
    const nx = (Math.cos(a0) + Math.cos(a1)) * 0.5,
      nz = (Math.sin(a0) + Math.sin(a1)) * 0.5;
    const m = Math.hypot(nx, nz) || 1;
    F(
      [
        [x0, y0, z0],
        [x1, y0, z1],
        [x1, y1, z1],
        [x0, y1, z0],
      ],
      [nx / m, 0, nz / m],
      ramp,
    );
    if (caps & 1)
      F(
        [
          [cx, y1, cz],
          [x0, y1, z0],
          [x1, y1, z1],
        ],
        [0, 1, 0],
        ramp,
      );
    if (caps & 2)
      F(
        [
          [cx, y0, cz],
          [x1, y0, z1],
          [x0, y0, z0],
        ],
        [0, -1, 0],
        ramp,
      );
  }
}

// dish: shallow cone fan facing dir (+y fore / -z ventral etc), simple read
function dish(cx, cy, cz, r, fwd, ramp) {
  const segs = 12,
    d = 2.5;
  for (let s = 0; s < segs; s++) {
    const a0 = (s / segs) * Math.PI * 2,
      a1 = ((s + 1) / segs) * Math.PI * 2;
    let p0, p1, c;
    if (fwd === '+y') {
      c = [cx, cy + d, cz];
      p0 = [cx + Math.cos(a0) * r, cy, cz + Math.sin(a0) * r * 0.8];
      p1 = [cx + Math.cos(a1) * r, cy, cz + Math.sin(a1) * r * 0.8];
      F([c, p0, p1], [0, 1, 0.15], ramp);
    } else if (fwd === '-z') {
      c = [cx, cy, cz - d];
      p0 = [cx + Math.cos(a0) * r, cy + Math.sin(a0) * r * 0.8, cz];
      p1 = [cx + Math.cos(a1) * r, cy + Math.sin(a1) * r * 0.8, cz];
      F([c, p0, p1], [0, 0.15, -1], ramp);
    } else {
      c = [cx, cy, cz + d];
      p0 = [cx + Math.cos(a0) * r, cy + Math.sin(a0) * r * 0.8, cz];
      p1 = [cx + Math.cos(a1) * r, cy + Math.sin(a1) * r * 0.8, cz];
      F([c, p0, p1], [0, 0.15, 1], ramp);
    }
  }
}

// ════════════════════════════════════════════════════════════════════════
// BUILD — fore to aft
// ════════════════════════════════════════════════════════════════════════

// ── A. FORE COMMAND MODULE (y 98..146): blunt block, bridge faces FORWARD ─
pbox(-16, 98, -14, 16, 146, 14, STEEL, 1, 4, 3);
// forward face repanel (the ship's face)
panel([-16, 146, -14], [16, 146, -14], [16, 146, 14], [-16, 146, 14], 0, 1, 0, STEEL, 4, 3, 30);
// BRIDGE WINDOW STRIP — forward face, upper band: it looks where it flies
for (let i = 0; i < 6; i++) box(-13 + i * 4.4, 146.0, 6, -10.6 + i * 4.4, 146.7, 8.4, WINDOW, 1);
// second window row, smaller (crew deck)
for (let i = 0; i < 4; i++) box(-8 + i * 4.4, 146.0, 1.5, -6.2 + i * 4.4, 146.6, 3.2, WINDOW, 1);
// DOCKING COLLAR — dead center of the nose, ringed in glow
prismY(0, -6, 6.5, 146, 153, 8, DARK, 1);
for (let s = 0; s < 8; s++) {
  const a0 = (s / 8) * Math.PI * 2,
    a1 = ((s + 1) / 8) * Math.PI * 2;
  F(
    [
      [Math.cos(a0) * 6.8, 152.2, -6 + Math.sin(a0) * 6.8],
      [Math.cos(a1) * 6.8, 152.2, -6 + Math.sin(a1) * 6.8],
      [Math.cos(a1) * 5.2, 153.0, -6 + Math.sin(a1) * 5.2],
      [Math.cos(a0) * 5.2, 153.0, -6 + Math.sin(a0) * 5.2],
    ],
    [0, 1, 0],
    WINDOW,
    1,
  );
}
// sensor cheek pods (port/stbd of the face)
box(-19, 132, -4, -16, 144, 5, DARK);
box(16, 132, -4, 19, 144, 5, DARK);
box(-18.6, 143.2, -1, -16.4, 144.6, 2, RUST);
// rust collar band around the module
box(-16.3, 104, -14.3, 16.3, 108, 14.3, RUST);
// DORSAL antenna masts (3, varied)
box(-9, 118, 14, -7.8, 119.2, 34, DARK);
box(4, 110, 14, 4.9, 110.9, 27, DARK);
box(10, 126, 14, 10.8, 126.8, 23, DARK);
box(-8.9, 118.1, 34, -7.9, 119.1, 35.4, WINDOW, 1); // beacon
box(-12, 118.3, 29, -4.5, 119.0, 30, DARK); // crossbar
// VENTRAL mast + VENTRAL main dish on a pylon — mass hangs below
box(-2, 112, -22, -0.8, 113.2, -14, DARK);
box(6, 124, -19, 8, 128, -14, DARK); // dish pylon
dish(7, 126, -24, 8, '-z', STEEL);
box(6.6, 125.6, -27, 7.4, 126.4, -22, DARK); // feed horn
// dorsal small dish
dish(-11, 134, 17, 4, '+z', STEEL);

// ── B. NECK (y 86..98): step from command module into the spine ─────────
pbox(-9, 86, -9, 9, 98, 9, DARK, 40, 2, 2);
box(-9.4, 90, -9.4, 9.4, 93, 9.4, RUST);

// ── C. TRUSS SPINE (y -38..86): exposed lattice, cargo clamped RADIALLY ──
// central spine girder
pbox(-5, -38, -5, 5, 86, 5, DARK, 50, 6, 1);
// ring frames every ~15: posts + rungs above AND below (the lattice read)
for (let i = 0; i < 8; i++) {
  const y = 80 - i * 15.5;
  box(-6.4, y, -13, -5.0, y + 1.4, 13, DARK); // port post
  box(5.0, y, -13, 6.4, y + 1.4, 13, DARK); // stbd post
  box(-6.4, y, 11.6, 6.4, y + 1.4, 13, DARK); // top rung
  box(-6.4, y, -13, 6.4, y + 1.4, -11.6, DARK); // bottom rung
}
// longitudinal truss chords (4 corners)
box(-6.2, -38, 11.8, -5.0, 86, 13, DARK);
box(5.0, -38, 11.8, 6.2, 86, 13, DARK);
box(-6.2, -38, -13, -5.0, 86, -11.8, DARK);
box(5.0, -38, -13, 6.2, 86, -11.8, DARK);

// CARGO clamped around the spine — dorsal, VENTRAL, port, stbd racks.
// (no gravity: the stacking is radial, some slots deliberately empty)
/** @type {Array<[number, number, number, number, number[][]] | null>} */
const CONT = [
  // dorsal row (z 13..19)
  [-9, 62, 13, 18, C_OLV],
  [-9, 42, 13, 18, C_SLT],
  [-9, 4, 13, 18, C_RED],
  [-9, -16, 13, 18, C_OLV],
  // ventral row (z -19..-13) — hangs
  [-9, 52, -19, 18, C_RED],
  [-9, 32, -19, 18, C_OLV],
  [-9, -6, -19, 18, C_SLT],
  [-9, -26, -19, 18, C_SLT],
  // port row (x -17..-7)
  null,
  null,
  // stbd row (x 7..17)
  null,
  null,
];
for (const c of CONT) {
  if (!c) continue;
  const [x, y, z, l, r] = c;
  box(x, y, z, x + 18, y + l, z + 6, r);
}
// port flank containers (rotated orientation: long axis along y)
box(-17, 48, -8, -7, 66, -2, C_SLT);
box(-17, 48, 2, -7, 66, 8, C_OLV);
box(-17, 10, -3, -7, 28, 3, C_RED);
// stbd flank containers (one fewer — asymmetry)
box(7, 38, -8, 17, 56, -2, C_OLV);
box(7, -2, -3, 17, 16, 3, C_SLT);

// SLUNG FUEL TANKS on the truss — port pair, stbd single
prismY(-22, 3, 6, 18, 58, 10, DARK);
prismY(-22, 3, 6, -30, 8, 10, DARK);
box(-23.4, 34, -3.5, -20.6, 39, 9.5, STEEL); // saddle band
prismY(21, -3, 4.6, -16, 30, 10, DARK);
box(-17.5, 36, 1.5, -7, 38.5, 4, DARK); // tank-to-spine struts
box(-17.5, -8, 1.5, -7, -5.5, 4, DARK);
box(7, 6, -4.5, 16.5, 8.5, -2, DARK);

// MANIPULATOR ARM on the dorsal truss (fore end) — the working claw
box(3, 74, 13, 6, 77, 24, DARK); // shoulder post
box(3, 64, 22, 5.8, 75, 24.4, DARK); // upper arm (reaches aft)
box(3.2, 62, 15, 5.6, 65, 23, DARK); // forearm (drops)
box(2.6, 60.5, 13.5, 6.2, 63.5, 16, RUST); // claw block
// pipe runs along the spine
box(-4.2, -38, 5.2, -2.8, 86, 6.4, RUST);
box(2.8, -38, -6.4, 4.2, 86, -5.2, DARK);

// ── D. ENGINEERING BLOCK (y -112..-38): the dense mass aft of the truss ──
pbox(-22, -112, -18, 22, -38, 16, STEEL, 60, 5, 4);
// truss-to-block collar
box(-8, -40, -8, 8, -36, 8, DARK);
// HANGAR DOOR — stbd flank, big, closed: dark slab + rust frame + seam glow
box(22.0, -100, -12, 22.5, -52, 10, BAYDK);
box(22.5, -101, -13, 22.9, -51, -12, RUST);
box(22.5, -101, 10, 22.9, -51, 11, RUST);
box(22.5, -101, -13, 22.9, -100, 11, RUST);
box(22.5, -52, -13, 22.9, -51, 11, RUST);
box(22.55, -97, -11.5, 22.75, -55, -10.8, WINDOW, 1); // light bleeding at the sill
for (let i = 0; i < 5; i++) box(22.5, -95 + i * 9.4, -10.5, 22.65, -94 + i * 9.4, 9, DARK); // ribs
// HANGAR DOOR — port flank, the mirror bay: one hangar runs through the
// hull, the morph launches and returns through either side
box(-22.5, -100, -12, -22.0, -52, 10, BAYDK);
box(-22.9, -101, -13, -22.5, -51, -12, RUST);
box(-22.9, -101, 10, -22.5, -51, 11, RUST);
box(-22.9, -101, -13, -22.5, -100, 11, RUST);
box(-22.9, -52, -13, -22.5, -51, 11, RUST);
box(-22.75, -97, -11.5, -22.55, -55, -10.8, WINDOW, 1); // sill light
for (let i = 0; i < 5; i++) box(-22.65, -95 + i * 9.4, -10.5, -22.5, -94 + i * 9.4, 9, DARK); // ribs
// RADIATOR PANELS — dorsal pair AND ventral pair (radiating, not nautical fins)
box(-1.4, -68, 16, 1.4, -50, 38, DARK);
box(-1.4, -96, 16, 1.4, -78, 34, DARK);
box(-1.6, -68, 37.2, 1.6, -50, 38.4, RUST);
box(-1.6, -96, 33.2, 1.6, -78, 34.4, RUST);
box(-1.4, -68, -40, 1.4, -50, -18, DARK);
box(-1.4, -96, -36, 1.4, -78, -18, DARK);
box(-1.6, -68, -41.4, 1.6, -50, -40.2, RUST);
box(-1.6, -96, -37.4, 1.6, -78, -36.2, RUST);
// side radiators (smaller, port/stbd) — clear of both hangar apertures:
// fore of the doors and aft on the port engine margin
box(-32, -47, -2, -22, -44.5, 12, DARK);
box(-32, -109, -2, -22, -106.5, 12, DARK);
box(22, -47, -2, 32, -44.5, 12, DARK);
// REACTOR BULGE — dorsal hump with collar
box(-9, -76, 16, 9, -58, 25, STEEL);
box(-7, -74, 25, 7, -60, 29, DARK);
box(-9.4, -68, 16, 9.4, -65, 26, RUST);
// heat stacks + ventral gear
box(12, -70, 16, 16.5, -65, 30, DARK);
box(12.4, -66, 30, 16.1, -65.4, 31.2, RUST);
box(-16, -60, -24, -10, -48, -18, DARK); // ventral equipment pod
box(-0.6, -104, -25, 0.6, -102.8, -18, DARK); // ventral antenna
// flank pipes + livery
box(-23.2, -108, 12.5, -22.2, -40, 13.9, DARK); // conduit above the lintel
box(22.2, -46, 0, 22.5, -40, 14, RUST); // stbd livery patch
box(-22.5, -110, -16, -22.2, -42, -13, RUST); // port belly stripe

// ── E. ENGINE CLUSTER (y -152..-112): the biggest mass on the ship ──────
// mount block flares WIDER than engineering — engines dominate the stern
pbox(-26, -126, -22, 26, -112, 20, DARK, 80, 4, 3);
F(
  [
    [-22, -112, 16],
    [22, -112, 16],
    [26, -112, 20],
    [-26, -112, 20],
  ],
  [0, 1, 0.5],
  DARK,
);
F(
  [
    [-26, -112, -22],
    [26, -112, -22],
    [22, -112, -18],
    [-22, -112, -18],
  ],
  [0, 1, -0.5],
  DARK,
);
// THREE BIG BELLS + one small offset (asymmetric, stbd-high)
export const NOZ = [
  [-13, -2, 11.5],
  [13, -2, 11.5],
  [0, 11, 7.5],
  [17, 13, 4.2],
];
// EXHAUST: per-design plume emitters [x, y, z, r] -- where renderVesselInto's
// booster plumes spawn so the trails actually fit each hull. The freighter's
// emit at its bell mouths (y -152.2); the destroyer's at its four aft bells;
// the compact's at its two nacelle mouths. selectDesign() swaps curExhaust.
const FREIGHTER_EXHAUST = NOZ.map(([nx, nz, nr]) => [nx, -152.2, nz, nr]);
// the dreadnought's engine bank: four heavy mains inboard, two trim units out on
// the wing roots. Authored in final coordinates like the combat hull.
const DREADNOUGHT_EXHAUST = [
  [-30, -154, 8, 8],
  [30, -154, 8, 8],
  [-30, -154, -8, 8],
  [30, -154, -8, 8],
  [-72, -134, 0, 5],
  [72, -134, 0, 5],
];
const COMBAT_EXHAUST = [
  [-10, -118, 8, 4.6],
  [10, -118, 8, 4.6],
  [-10, -118, -8, 4.6],
  [10, -118, -8, 4.6],
];
// the compact hull is authored small; enlarge it uniformly toward the fleet's
// size. ONE factor scales the geometry (in buildCompact) AND its exhaust, so the
// boosters stay fitted at any size. Tune this one number.
const COMPACT_SCALE = 2.2;
// Drive-pod placement, in authored units, shared by the GEOMETRY and the EXHAUST.
// These were duplicated by hand before: the scale was shared but the positions
// were not, so moving the pods left the plumes behind at the old coordinates.
// Anything that moves a pod must move its flame, so both read the same constants.
const COMPACT_POD_X = 17.5; // flank offset, port/starboard
const COMPACT_POD_Z = 4; // height on the flank
const COMPACT_POD_AFT_Y = -40.5; // aft face, where the bell sits
const COMPACT_POD_R = 3.4; // bell radius
const COMPACT_EXHAUST = [
  [-COMPACT_POD_X, COMPACT_POD_AFT_Y, COMPACT_POD_Z, COMPACT_POD_R],
  [COMPACT_POD_X, COMPACT_POD_AFT_Y, COMPACT_POD_Z, COMPACT_POD_R],
].map(([x, y, z, r]) => [
  x * COMPACT_SCALE,
  y * COMPACT_SCALE,
  z * COMPACT_SCALE,
  r * COMPACT_SCALE,
]);
let curExhaust = FREIGHTER_EXHAUST;
for (const [nx, nz, nr] of NOZ) {
  prismY(nx, nz, nr * 0.8, -146, -126, 10, DARK, 0); // housing
  const segs = 10;
  for (let s = 0; s < segs; s++) {
    const a0 = (s / segs) * Math.PI * 2,
      a1 = ((s + 1) / segs) * Math.PI * 2;
    const xa0 = nx + Math.cos(a0) * nr * 0.8,
      za0 = nz + Math.sin(a0) * nr * 0.8;
    const xa1 = nx + Math.cos(a1) * nr * 0.8,
      za1 = nz + Math.sin(a1) * nr * 0.8;
    const xb0 = nx + Math.cos(a0) * nr,
      zb0 = nz + Math.sin(a0) * nr;
    const xb1 = nx + Math.cos(a1) * nr,
      zb1 = nz + Math.sin(a1) * nr;
    F(
      [
        [xa0, -146, za0],
        [xa1, -146, za1],
        [xb1, -152, zb1],
        [xb0, -152, zb0],
      ],
      [Math.cos((a0 + a1) / 2) * 0.6, -0.8, Math.sin((a0 + a1) / 2) * 0.6],
      EGLOW,
      0,
    );
  }
  for (let s = 0; s < segs; s++) {
    const a0 = (s / segs) * Math.PI * 2,
      a1 = ((s + 1) / segs) * Math.PI * 2;
    F(
      [
        [nx, -151.4, nz],
        [nx + Math.cos(a0) * nr * 0.92, -151.4, nz + Math.sin(a0) * nr * 0.92],
        [nx + Math.cos(a1) * nr * 0.92, -151.4, nz + Math.sin(a1) * nr * 0.92],
      ],
      [0, -1, 0],
      BAYDK,
      0,
    );
  }
}
// cross-brace gantry between the big bells
box(-13, -134, -16, 13, -131, -13, DARK);
box(-13, -134, 8, 13, -131, 11, DARK);
// fuel feed pipes from the truss tanks: belly route under the keel
// line so neither hangar aperture is crossed
box(-18, -120, -19.5, -16.6, -40, -18, DARK);
box(16.6, -118, -19.5, 18, -16, -18, DARK);
// stern running lights
box(-26.4, -120, 18, -25, -118, 19.6, RUST, 1);
box(25, -120, 18, 26.4, -118, 19.6, WINDOW, 1);
box(-26.4, -120, -21.6, -25, -118, -20, WINDOW, 1);
box(25, -120, -21.6, 26.4, -118, -20, RUST, 1);

// snapshot the authored freighter (design #1) so selectDesign() can rebuild it
// after a switch to a combat/compact hull cleared the shared `faces` buffer.
const FREIGHTER_FACES = faces.slice();

// ════════════════════════════════════════════════════════════════════════
// PAINT GENOME — the geometry above is LOCKED; paint is the generated
// layer over it (the morphgen contract). One seed = one full coat:
// hull class + livery layout + booster flame. Seed 0 = BASE, restoring
// the authored ramps byte-for-byte via each face's stored src + jit.
// Hull classes follow the locked morphgen round-2 model: the rolled hue
// identity lives in the ACCENT; the hull goes neutral or deep; pastel is
// structurally impossible. Windows stay warm (function light), boosters
// stay vivid (light is functional on a working ship).
// ════════════════════════════════════════════════════════════════════════

function hsl2rgb(h, s, l) {
  const k = (n) => (n + h * 12) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = (n) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  return [(f(0) * 255) | 0, (f(8) * 255) | 0, (f(4) * 255) | 0];
}
// 5-stop ramp dark->bright; saturation eases down toward the bright end
function mkRamp(h, s, l0, l1, whiten = 0.18) {
  const out = [];
  for (let i = 0; i < 5; i++) {
    const t = i / 4;
    out.push(hsl2rgb(h, s * (1 - whiten * t), l0 + (l1 - l0) * t));
  }
  return out;
}
function pickW(r, pairs) {
  let tot = 0;
  for (const [, w] of pairs) tot += w;
  let v = r() * tot;
  for (const [name, w] of pairs) {
    v -= w;
    if (v <= 0) return name;
  }
  return pairs[pairs.length - 1][0];
}

const HULL_CLASSES = [
  ['LIGHT', 4],
  ['DARK', 3],
  ['GREY', 2],
  ['RICH', 2],
];
const FLAMES = [
  ['CLASSIC', 4],
  ['HOT', 2],
  ['EMBER', 2],
  ['RADIANT', 1],
  ['EXOTIC', 1],
];
const FLAME_HUE = { CLASSIC: 0.055, HOT: 0.58, EMBER: 0.015, RADIANT: 0.46, EXOTIC: 0.79 };
const LAYOUTS = [
  ['STANDARD', 3],
  ['NOSEBAND', 2],
  ['ENGINEBAND', 2],
  ['TAILBAND', 2],
  ['MINIMAL', 1],
];
const LAYOUT_BAND = { NOSEBAND: [118, 128], ENGINEBAND: [-52, -44], TAILBAND: [-112, -103] };

export function genPaint(seed) {
  const r = mulberry32(Math.imul(seed, 2654435761) ^ 0x9e37);
  const hue = r();
  const cls = pickW(r, HULL_CLASSES);
  let hull, dark;
  if (cls === 'LIGHT') {
    hull = mkRamp(hue, 0.06, 0.3, 0.88);
    dark = mkRamp(hue, 0.08, 0.07, 0.36);
  } else if (cls === 'DARK') {
    hull = mkRamp(hue, 0.1, 0.06, 0.34);
    dark = mkRamp(hue, 0.1, 0.04, 0.22);
  } else if (cls === 'GREY') {
    hull = mkRamp(hue, 0.03, 0.12, 0.62);
    dark = mkRamp(hue, 0.04, 0.05, 0.32);
  } else /* RICH */ {
    hull = mkRamp(hue, 0.45, 0.1, 0.52);
    dark = mkRamp(hue, 0.3, 0.05, 0.28);
  }
  const accHue = cls === 'RICH' ? (hue + 0.45) % 1 : hue;
  const accent = mkRamp(accHue, 0.82, 0.16, 0.8, 0.1);
  const trim = mkRamp(hue, 0.1, 0.14, 0.4);
  const bay = dark.map((c) => c.map((ch) => (ch * 0.6) | 0));
  const flame = pickW(r, FLAMES);
  const eglow = mkRamp(FLAME_HUE[flame], 0.92, 0.22, 0.93, 0.42);
  const layout = pickW(r, LAYOUTS);
  return {
    hull,
    dark,
    accent,
    trim,
    bay,
    eglow,
    band: LAYOUT_BAND[layout] || null,
    info: { cls, layout, flame },
  };
}

function jitRamp(rmp, jit) {
  if (jit === 0) return rmp;
  return rmp.map((c) => c.map((ch) => Math.max(0, Math.min(255, (ch * (1 + jit)) | 0))));
}

export let curPaint = { eglow: EGLOW };
export let paintInfo = { cls: 'BASE', layout: 'BASE', flame: 'CLASSIC' };

export function applyPaint(seed) {
  if (seed === 0) {
    // BASE: restore the authored coat exactly (src + recorded jitter)
    for (const f of faces) f.b = jitRamp(f.src, f.jit);
    curPaint = { eglow: EGLOW };
    paintInfo = { cls: 'BASE', layout: 'BASE', flame: 'CLASSIC' };
    return;
  }
  const P = genPaint(seed);
  curPaint = P;
  paintInfo = P.info;
  for (const f of faces) {
    const s = f.src;
    let m;
    if (s === WINDOW)
      m = WINDOW; // function light: always warm
    else if (s === EGLOW)
      m = P.eglow; // booster color
    else if (s === BAYDK) m = P.bay;
    else if (s === RUST) {
      // MINIMAL strips livery to trim, but the hangar safety frame
      // keeps its accent on every coat (it marks a working door).
      const safety = f.cy > -102 && f.cy < -50;
      m = P.info.layout === 'MINIMAL' && !safety ? P.trim : P.accent;
    } else if (s === STEEL) {
      m = P.band && f.cy > P.band[0] && f.cy < P.band[1] ? P.accent : P.hull;
    } else if (s === DARK) m = P.dark;
    else m = s; // cargo containers: not ship paint
    f.b = jitRamp(m, f.jit);
  }
}

function seedFlame(seed) {
  const r = mulberry32((Math.imul(seed >>> 0, 40503) ^ 0x5bd1) >>> 0);
  return pickW(r, FLAMES);
}
// The hull keeps its authored coat; ONLY the booster flame is seed-random. The
// jet trail colour still varies (per system seed) while the hull livery is
// fixed -- the game uses this instead of applyPaint() so there are no random
// hull color schemes but the trails stay colourful.
export function paintBaseFlame(seed) {
  const flame = seed >>> 0 ? seedFlame(seed) : 'CLASSIC';
  const eglow = flame === 'CLASSIC' ? EGLOW : mkRamp(FLAME_HUE[flame], 0.92, 0.22, 0.93, 0.42);
  for (const f of faces) f.b = f.src === EGLOW ? jitRamp(eglow, f.jit) : jitRamp(f.src, f.jit);
  curPaint = { eglow };
  paintInfo = { cls: 'BASE', layout: 'BASE', flame };
}

// ════════════════════════════════════════════════════════════════════════
// RENDERER (rover.js pipeline)
// ════════════════════════════════════════════════════════════════════════
const TILT = 0.92;

// ── MODEL-LOCKED HULL TEXTURE ────────────────────────────────────────────
// Per-pixel value noise keyed to MODEL coordinates, so plating grain
// sticks to the geometry under rotation (the terrain's world-locked
// grain, applied to a hull). Two octaves: fine grain + broad patch
// mottle, each quantized to 3 steps so it reads as pixel dither, not
// gradient. The fine octave fades at far zoom (sub-pixel cells would
// shimmer during orbit). Emissive faces stay clean.
const TX_F1 = 1.15,
  TX_F2 = 0.21,
  TX_PATCH = 0.1,
  TX_FINE = 0.14;

function rasterTri(a, zbuf, BW, BH, scr, mv, pd, i0, i1, i2, rgb, emit, fineA) {
  const p0 = scr[i0];
  let p1 = scr[i1],
    p2 = scr[i2];
  const m0 = mv[i0];
  let m1 = mv[i1],
    m2 = mv[i2];
  const d0 = pd[i0];
  let d1 = pd[i1],
    d2 = pd[i2];
  let area = (p1[0] - p0[0]) * (p2[1] - p0[1]) - (p1[1] - p0[1]) * (p2[0] - p0[0]);
  if (area < 0) {
    const tp = p1;
    p1 = p2;
    p2 = tp;
    const tm = m1;
    m1 = m2;
    m2 = tm;
    const td = d1;
    d1 = d2;
    d2 = td;
    area = -area;
  }
  if (area < 1e-6) return;
  const inv = 1 / area;
  const x0 = Math.max(0, Math.floor(Math.min(p0[0], p1[0], p2[0])));
  const x1 = Math.min(BW - 1, Math.ceil(Math.max(p0[0], p1[0], p2[0])));
  const y0 = Math.max(0, Math.floor(Math.min(p0[1], p1[1], p2[1])));
  const y1 = Math.min(BH - 1, Math.ceil(Math.max(p0[1], p1[1], p2[1])));
  for (let y = y0; y <= y1; y++) {
    const cyp = y + 0.5;
    for (let x = x0; x <= x1; x++) {
      const cxp = x + 0.5;
      const w0 = (p2[0] - p1[0]) * (cyp - p1[1]) - (p2[1] - p1[1]) * (cxp - p1[0]);
      if (w0 < 0) continue;
      const w1 = (p0[0] - p2[0]) * (cyp - p2[1]) - (p0[1] - p2[1]) * (cxp - p2[0]);
      if (w1 < 0) continue;
      const w2 = area - w0 - w1;
      if (w2 < 0) continue;
      const l0 = w0 * inv,
        l1 = w1 * inv,
        l2 = w2 * inv;
      // per-pixel depth: true hidden-surface removal. The epsilon lets a
      // later-emitted face win an EXACT coplanar tie (the locked
      // details-over-base rule) without letting genuinely-behind
      // geometry (proud offsets are >= 0.2 units) bleed through.
      const qi = y * BW + x;
      const pz = l0 * d0 + l1 * d1 + l2 * d2;
      if (pz < zbuf[qi] - 0.012) continue;
      if (pz > zbuf[qi]) zbuf[qi] = pz;
      let r = rgb[0],
        g = rgb[1],
        bl = rgb[2];
      if (!emit) {
        const mx = l0 * m0[0] + l1 * m1[0] + l2 * m2[0];
        const my = l0 * m0[1] + l1 * m1[1] + l2 * m2[1];
        const mz = l0 * m0[2] + l1 * m1[2] + l2 * m2[2];
        const h1 = ihash(Math.floor(mx * TX_F1), Math.floor(my * TX_F1), Math.floor(mz * TX_F1));
        const h2 = ihash(
          Math.floor(mx * TX_F2) + 97,
          Math.floor(my * TX_F2) + 31,
          Math.floor(mz * TX_F2),
        );
        const v = (((h1 * 3) | 0) * 0.5 - 0.5) * fineA + (((h2 * 3) | 0) * 0.5 - 0.5) * TX_PATCH;
        r = Math.max(0, Math.min(255, r * (1 + v)));
        g = Math.max(0, Math.min(255, g * (1 + v)));
        bl = Math.max(0, Math.min(255, bl * (1 + v)));
      }
      const k = qi * 4;
      a[k] = r;
      a[k + 1] = g;
      a[k + 2] = bl;
      a[k + 3] = 255;
    }
  }
}

export function renderVesselInto(target, cam, tSec, burnT) {
  const { bctx, id, zbuf, BW, BH } = target;
  const cy = Math.cos(cam.yawRad),
    sy = Math.sin(cam.yawRad);
  const cp = Math.cos(cam.pitchRad),
    sp = Math.sin(cam.pitchRad);
  const ct = Math.cos(TILT),
    stilt = Math.sin(TILT);
  // Optional HEADING: a true rotation of the model about its OWN vertical
  // axis (Z) BEFORE the view transform, so the ship turns rigidly in 3D to
  // face a travel direction (the scene flies it). Applied identically to
  // vertices and normals, so lighting + occlusion stay correct. Omitted by
  // the editor (no headingRad) → identity, byte-for-byte unchanged there.
  // This is the right fix for "fly the ship": heading turns the MODEL in
  // world space; yaw/pitch remain the CAMERA. Conflating the two (spinning
  // the camera-yaw to fake heading) collapsed the long axis — the smear.
  const hasHeading = cam.headingRad != null && cam.headingRad !== 0;
  const ch = hasHeading ? Math.cos(cam.headingRad) : 1,
    sh = hasHeading ? Math.sin(cam.headingRad) : 0;
  const sa = (cam.sunAngleDeg * Math.PI) / 180;
  const sun = [Math.cos(sa) * 0.65, Math.sin(sa) * 0.45, 0.62];
  const sl = Math.hypot(sun[0], sun[1], sun[2]);
  sun[0] /= sl;
  sun[1] /= sl;
  sun[2] /= sl;
  const BANDS = 5;
  const rot = (x, y, z) => {
    // 1) HEADING: yaw the MODEL about its own Z (vertical), turning the nose
    //    (+Y) toward the travel direction — a rigid in-world turn.
    let hx = x,
      hy = y;
    if (hasHeading) {
      hx = x * ch - y * sh;
      hy = x * sh + y * ch;
    }
    // 2) CAMERA yaw (about Z), then 3) CAMERA pitch (about X).
    const rx = hx * cy - hy * sy,
      ry = hx * sy + hy * cy;
    const ry2 = ry * cp - z * sp,
      rz2 = ry * sp + z * cp;
    return [rx, ry2, rz2];
  };
  const CX = cam.cx != null ? cam.cx : BW / 2,
    CYs = cam.cy != null ? cam.cy : BH * 0.52;
  // Keep the ship visually centered on (CX, CYs) at ANY heading: rotating a long
  // hull about the model origin makes its projected mass swing off to one side
  // (reads as the ship sliding left/right when you turn the camera). Compute the
  // model's projected centroid and offset by it so the ship pivots in place.
  let cenX = 0,
    cenY = 0,
    cenN = 0;
  for (const f of faces) {
    for (const p of f.p) {
      const R = rot(p[0], p[1], p[2]);
      cenX += R[0] * cam.scale;
      cenY += (R[1] * ct - R[2] * stilt) * cam.scale;
      cenN++;
    }
  }
  const offX = cenN ? cenX / cenN : 0,
    offY = cenN ? cenY / cenN : 0;
  const draw = [];
  for (const f of faces) {
    const N = rot(f.n[0], f.n[1], f.n[2]);
    if (N[1] * ct + N[2] * stilt < -0.04) continue;
    const lit = Math.max(0, N[0] * sun[0] + N[1] * sun[1] + N[2] * sun[2]);
    const t = Math.min(1, lit + (f.emit ? 0.55 : 0));
    const idx = Math.floor(t * (BANDS - 1));
    const cA = rampColor(f.b, idx / (BANDS - 1));
    let dep = 0;
    const scr = [],
      pd = [];
    for (const p of f.p) {
      const R = rot(p[0], p[1], p[2]);
      const d = R[1] * ct + R[2] * stilt;
      dep += d;
      pd.push(d);
      scr.push([CX + R[0] * cam.scale - offX, CYs + (R[1] * ct - R[2] * stilt) * cam.scale - offY]);
    }
    draw.push({ dep: dep / f.p.length, rgb: cA, scr, pd, mv: f.p, emit: f.emit });
  }
  // no painter sort: the rasterizer z-tests per pixel, so occlusion is
  // exact at every rotation (mean-depth sorting popped small proud
  // details against the big hull faces as the angle moved their means
  // across each other). Emission order survives as the coplanar
  // tiebreak via the z-test epsilon.

  const a = id.data;
  a.fill(0);
  zbuf.fill(-1e9);
  const fineA = TX_FINE * Math.min(1, Math.max(0, (cam.scale - 0.4) * 1.6));
  for (const d of draw) {
    let bx0 = 1e9,
      bx1 = -1e9,
      by0 = 1e9,
      by1 = -1e9;
    for (const s of d.scr) {
      if (s[0] < bx0) bx0 = s[0];
      if (s[0] > bx1) bx1 = s[0];
      if (s[1] < by0) by0 = s[1];
      if (s[1] > by1) by1 = s[1];
    }
    // sub-pixel faces (beacons, window slivers at far zoom): plot centroid
    if (bx1 - bx0 < 1.4 && by1 - by0 < 1.4) {
      const x = ((bx0 + bx1) * 0.5) | 0,
        y = ((by0 + by1) * 0.5) | 0;
      if (x >= 0 && x < BW && y >= 0 && y < BH) {
        const qi = y * BW + x;
        if (d.dep >= zbuf[qi] - 0.012) {
          if (d.dep > zbuf[qi]) zbuf[qi] = d.dep;
          const k = qi * 4;
          a[k] = d.rgb[0];
          a[k + 1] = d.rgb[1];
          a[k + 2] = d.rgb[2];
          a[k + 3] = 255;
        }
      }
      continue;
    }
    for (let t2 = 1; t2 < d.scr.length - 1; t2++)
      rasterTri(a, zbuf, BW, BH, d.scr, d.mv, d.pd, 0, t2, t2 + 1, d.rgb, d.emit, fineA);
  }

  const n = BW * BH,
    al = new Uint8Array(n);
  let ymin = BH,
    ymax = 0;
  for (let q = 0; q < n; q++) {
    if (a[q * 4 + 3] >= 128) {
      al[q] = 1;
      a[q * 4 + 3] = 255;
      const yy = (q / BW) | 0;
      if (yy < ymin) ymin = yy;
      if (yy > ymax) ymax = yy;
    } else a[q * 4 + 3] = 0;
  }
  const sp2 = new Uint8ClampedArray(a);
  const LINE = [30, 32, 40],
    HL = [226, 228, 222],
    TH = 60;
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
  for (let y = 0; y < BH; y++)
    for (let x = 0; x < BW; x++) {
      const q = y * BW + x;
      if (!al[q]) continue;
      const k = q * 4;
      if (x < BW - 1 && al[q + 1]) {
        const j = (q + 1) * 4;
        if (md3(k, j) > TH) ink(lum(k) <= lum(j) ? k : j);
      }
      if (y < BH - 1 && al[q + BW]) {
        const j = (q + BW) * 4;
        if (md3(k, j) > TH) {
          const dk = lum(k) <= lum(j) ? k : j,
            lt = dk === k ? j : k;
          ink(dk);
          if (lum(lt) > 150) lite(lt);
        }
      }
    }
  const yr = ymax > ymin ? ymax - ymin : 1;
  for (let y = 0; y < BH; y++)
    for (let x = 0; x < BW; x++) {
      const q = y * BW + x;
      if (!al[q]) continue;
      const t2 = (y - ymin) / yr;
      if (t2 <= 0.5) continue;
      const f2 = 1 - 0.16 * ((t2 - 0.5) / 0.5);
      const k = q * 4;
      a[k] *= f2;
      a[k + 1] *= f2;
      a[k + 2] *= f2;
    }
  const DKe = [12, 13, 19];
  for (let y = 0; y < BH; y++)
    for (let x = 0; x < BW; x++) {
      const q = y * BW + x;
      if (!al[q]) continue;
      const top = y === 0 || !al[q - BW],
        bot = y === BH - 1 || !al[q + BW];
      const le = x === 0 || !al[q - 1],
        re = x === BW - 1 || !al[q + 1];
      if (!(top || bot || le || re)) continue;
      const k = q * 4;
      if (top && !bot && lum(k) > 130) {
        a[k] = HL[0];
        a[k + 1] = HL[1];
        a[k + 2] = HL[2];
      } else {
        a[k] = DKe[0];
        a[k + 1] = DKe[1];
        a[k + 2] = DKe[2];
      }
    }
  bctx.putImageData(id, 0, 0);
  // ── BOOSTER PLUMES: the locked aft-burn language (the morpher editor's
  // nozzle streaks, ported 1:1) — additive radial-gradient blobs chained
  // along the exhaust axis, white-hot core to cool tail off the LIVE
  // eglow ramp, MIRROR-stack per-frame flicker, 'lighter' compositing.
  // Drawn into the half-res buffer so the glow pixels stay chunky after
  // the blit. Alpha fades with exhaust facing so the chain never paints
  // over the hull when the stern points away from the camera. ──
  {
    const Pe = curPaint.eglow;
    const c0 = Pe[4].join(','),
      c1 = Pe[3].join(','),
      c2 = Pe[2].join(','),
      c3 = Pe[1].join(',');
    const Re = rot(0, -1, 0); // exhaust axis through the body pose
    const edx = Re[0],
      edy = Re[1] * ct - Re[2] * stilt;
    const em = Math.hypot(edx, edy);
    // + = exhaust toward the viewer (matches the cull convention:
    // positive transformed-normal depth faces the camera) -> plume fully
    // visible; negative = nose-on, plume hidden behind the hull.
    const facing = Re[1] * ct + Re[2] * stilt;
    // full strength from toward-viewer through side-on; fades only as the
    // view goes nose-on (facing < -0.15, fully hidden by -0.7)
    const vis = Math.max(0, Math.min(1, (facing + 0.7) / 0.55));
    if (vis > 0.02 && em > 1e-4) {
      // raw projected axis (not normalized): offsets foreshorten
      // naturally as the exhaust turns into the screen
      bctx.save();
      bctx.globalCompositeOperation = 'lighter';
      const slowPulse = 0.5 + 0.5 * Math.sin(tSec * 2.1);
      const tt = (0.38 + 0.3 * slowPulse) * (1 - burnT) + burnT; // idle breath -> full burn
      // MIRROR-stack geometry: blob offsets in spacing units that exceed
      // the blob radii (0.3 / 1.4 / 2.8 / 4.4 ...), radii swelling then
      // tapering (0.55 / 1.0 / 0.8 / ...) — the separation is what makes
      // the chain read as a comet streak instead of a saturated ball.
      /** @type {Array<[number, number, number, string]>} */
      const STACK = [
        [0.3, 0.55, 0.9, c0],
        [1.1, 1.0, 0.75, c1],
        [2.0, 0.92, 0.62, c1],
        [3.0, 0.82, 0.5, c2],
        [4.1, 0.7, 0.39, c2],
        [5.3, 0.58, 0.3, c3],
        [6.6, 0.47, 0.22, c3],
        [8.0, 0.38, 0.16, c3],
        [9.5, 0.3, 0.11, c3],
      ];
      const nBlobs = burnT > 0.3 ? 9 : 4;
      for (let i = 0; i < curExhaust.length; i++) {
        const [nx, ny, nz, nr] = curExhaust[i];
        const R = rot(nx, ny, nz);
        // Subtract the SAME recentering offset the hull uses (see offX/offY above).
        // Without it the plume sits at the un-recentered position while the hull is
        // shifted to pivot in place, so the trail floats off the nozzles -- and
        // because the offset is the projected centroid, the gap moves as the ship
        // turns. Any point drawn in this space has to use the hull's offset.
        const bx = CX + R[0] * cam.scale - offX;
        const by = CYs + (R[1] * ct - R[2] * stilt) * cam.scale - offY;
        const flick = 1 - 0.15 + Math.random() * 0.3; // MIRROR flame stack
        const U = nr * cam.scale * ((1 - burnT) * 0.34 + burnT * 0.78) * flick; // spacing unit
        const W = nr * cam.scale * (0.62 + 0.42 * burnT); // blob size base
        for (let s = 0; s < nBlobs; s++) {
          const [off, rad, a, col] = STACK[s];
          const gx = bx + edx * off * U,
            gy = by + edy * off * U;
          const r2 = Math.max(1.2, rad * W);
          const al = a * tt * vis;
          if (al <= 0.012) continue;
          const g = bctx.createRadialGradient(gx, gy, 0, gx, gy, r2);
          g.addColorStop(0, 'rgba(' + col + ',' + al.toFixed(3) + ')');
          g.addColorStop(1, 'rgba(' + col + ',0)');
          bctx.fillStyle = g;
          bctx.beginPath();
          bctx.arc(gx, gy, r2, 0, 6.283);
          bctx.fill();
        }
      }
      bctx.restore();
    }
  }
}

// ════════════════════════════════════════════════════════════════════════
// COMBAT VESSEL -- a destroyer-class warship, an alternate player hull. Built
// into the shared `faces` buffer on demand via buildCombat() (the freighter
// occupies it by default at load). Same toolkit + paint pipeline. Solid armored
// hull, spinal cannon, dorsal + ventral main turrets, side sponsons, a stepped
// command tower, a dorsal fin, and a heavy four-nozzle drive.
// ════════════════════════════════════════════════════════════════════════
export function buildCombat() {
  faces.length = 0; // replace the freighter geometry in the shared buffer

  // ── A. SPINAL CANNON: signature forward gun, on the centerline ──
  box(-6.5, 68, -6.5, 6.5, 88, 6.5, DARK); // breech base / gun mount
  prismY(0, 0, 6.6, 76, 92, 12, DARK); // breech housing
  for (let i = 0; i < 3; i++) box(-6.9, 79 + i * 3.4, -7, 6.9, 80.4 + i * 3.4, 7, STEEL); // breech bands
  prismY(0, 0, 4.7, 90, 120, 12, STEEL); // barrel
  prismY(0, 0, 5.6, 116, 124, 12, DARK); // muzzle brake
  box(-2.4, 122, -2.4, 2.4, 130, 2.4, EGLOW, 1); // muzzle glow
  box(-11, 82, -1.5, -8.4, 102, 1.5, DARK); // port secondary barrel
  box(8.4, 82, -1.5, 11, 102, 1.5, DARK); // stbd secondary barrel

  // ── B. WEDGE PROW: armored nose stepping narrower, with a ventral ram ──
  pbox(-16, 48, -11, 16, 70, 11, STEEL, 101, 4, 3); // prow base (widest)
  pbox(-12, 64, -9, 12, 82, 9, STEEL, 107, 3, 2); // mid prow
  pbox(-8, 78, -7, 8, 92, 7, STEEL, 111, 2, 2); // fore prow (around the gun)
  box(-16.4, 52, -11.3, 16.4, 56, 11.3, RUST); // rust band
  box(-16.7, 58, -8, -15.6, 67, 6, STEEL); // port armor plate
  box(15.6, 58, -8, 16.7, 67, 6, STEEL); // stbd armor plate
  box(-5, 58, -15, 5, 80, -10, DARK); // ventral ram block
  box(-2.6, 74, -16, 2.6, 88, -11.5, STEEL); // ram tip

  // ── C. FORWARD HULL + COMMAND TOWER ──
  pbox(-18, 10, -13, 18, 50, 14, STEEL, 115, 4, 3); // forward hull
  box(-18.4, 16, -13.3, 18.4, 20, 14.3, RUST); // rust band
  for (let i = 0; i < 4; i++) {
    box(-18.6, 28 + i * 5, 3, -18.0, 29.6 + i * 5, 5.4, WINDOW, 1); // port portholes
    box(18.0, 28 + i * 5, 3, 18.6, 29.6 + i * 5, 5.4, WINDOW, 1); // stbd portholes
  }
  pbox(-9, 18, 14, 9, 42, 21, STEEL, 119, 3, 2); // tower base
  pbox(-6, 22, 21, 6, 38, 27, STEEL, 123, 2, 2); // tower upper
  box(-5, 32, 27, 5, 37, 28.2, WINDOW, 1); // bridge window strip
  box(-12, 24, 14, -7, 26, 19, DARK); // dorsal sensor block
  box(-0.8, 28, 27, 0.8, 28.8, 37, DARK); // main sensor mast
  box(-1.3, 35.6, 27, 1.3, 36.6, 38.4, WINDOW, 1); // mast beacon
  dish(-4, 35, 24, 3, '+z', STEEL); // dorsal dish
  box(3.5, 24, 27, 4.5, 25, 33, DARK); // dorsal antenna

  // ── D. MID HULL CORE + MAIN BATTERY ──
  pbox(-20, -28, -15, 20, 10, 16, STEEL, 127, 5, 3); // mid hull core (widest/tallest)
  box(-20.4, -10, -15.3, 20.4, -4, 16.3, RUST); // rust band
  box(-6.5, -6, 16, 6.5, 4, 23, STEEL); // dorsal turret housing
  box(-6.5, 2, 18, 6.5, 6, 22, DARK); // dorsal mantlet
  box(-3.6, 4, 19, -1.4, 16, 21, DARK); // dorsal barrel A
  box(1.4, 4, 19, 3.6, 16, 21, DARK); // dorsal barrel B
  box(-6.5, -6, -23, 6.5, 4, -15.3, STEEL); // ventral turret housing
  box(-3.6, 4, -21, -1.4, 16, -19, DARK); // ventral barrel A
  box(1.4, 4, -21, 3.6, 16, -19, DARK); // ventral barrel B
  box(-27, -8, -7, -20, 6, 7, STEEL); // port sponson pod
  box(-25, 6, -3, -22, 18, -1, DARK); // port sponson barrel A
  box(-25, 6, 1, -22, 18, 3, DARK); // port sponson barrel B
  box(20, -8, -7, 27, 6, 7, STEEL); // stbd sponson pod
  box(22, 6, -3, 25, 18, -1, DARK); // stbd sponson barrel A
  box(22, 6, 1, 25, 18, 3, DARK); // stbd sponson barrel B
  for (let r = 0; r < 2; r++)
    for (let c = 0; c < 3; c++)
      box(-6 + c * 4, -22 + r * 5, 16, -3.2 + c * 4, -18 + r * 5, 18.5, DARK); // VLS cell
  box(-6.5, -23, 15.6, 6.5, -10, 16.4, DARK); // missile rack base

  // ── E. DORSAL FIN: vertical stabilizer aft (silhouette) ──
  box(-0.9, -52, 16, 0.9, -30, 31, STEEL); // fin
  box(-0.9, -52, 28, 0.9, -44, 31, DARK); // fin trailing tip
  box(-1.1, -50, 30, 1.1, -47, 31.4, WINDOW, 1); // fin beacon

  // ── F. AFT HULL + ENGINEERING ──
  pbox(-17, -68, -13, 17, -28, 14, STEEL, 131, 4, 3); // aft hull
  for (let i = 0; i < 5; i++) box(-14 + i * 6, -50, 14, -10 + i * 6, -36, 15.4, DARK); // dorsal heat-vent slats
  box(-17.4, -44, -13.3, 17.4, -40, 14.3, RUST); // rust band
  box(-19, -56, -3, -17, -34, 5, DARK); // port pipe run
  box(17, -56, -3, 19, -34, 5, DARK); // stbd pipe run

  // ── G. ENGINE CLUSTER + NOZZLES: heavy warship drives ──
  pbox(-19, -100, -15, 19, -68, 16, DARK, 135, 4, 3); // engine block
  box(-19.3, -96, -15.3, 19.3, -90, 16.3, RUST); // rust band
  for (const [nx, nz] of [
    [-10, 8],
    [10, 8],
    [-10, -8],
    [10, -8],
  ]) {
    prismY(nx, nz, 5.2, -114, -100, 10, DARK); // nozzle bell
    prismY(nx, nz, 3.6, -117, -109, 10, EGLOW, 1); // nozzle glow
  }
  for (const [sx, sz] of [
    [-18, 14],
    [18, 14],
    [-18, -14],
    [18, -14],
  ])
    box(sx - 1.5, -74, sz - 1.5, sx + 1.5, -70, sz + 1.5, EGLOW, 1); // maneuvering thruster

  curExhaust = COMBAT_EXHAUST;
}

export function buildCompact() {
  faces.length = 0; // replace the previous geometry in the shared buffer

  // ── COURIER HULL ────────────────────────────────────────────────────────
  // ONE continuous stepped wedge. There is deliberately no saucer, no neck and
  // no separate secondary hull: that three-part arrangement, with a dish on the
  // front of the lower hull and paired drives out on swept pylons, is the
  // Constitution-class silhouette and is not ours to ship. This reads as a small
  // fast hauler instead -- broad aft, tapering forward, everything faired in.
  pbox(-17, -34, 0, 17, -8, 11, STEEL, 201, 4, 3); // aft body, widest
  pbox(-14, -8, 1, 14, 12, 12, STEEL, 211, 4, 3); // midbody
  pbox(-10, 12, 2, 10, 28, 11.5, STEEL, 221, 3, 3); // forward body
  pbox(-5.5, 28, 3, 5.5, 38, 9.5, STEEL, 231, 3, 2); // nose block
  box(-3.5, 38, 4, 3.5, 42, 8.5, DARK); // nose cap

  // ── DORSAL SPINE ────────────────────────────────────────────────────────
  // A low running spine with inset sensor blocks. Not a domed bridge on a
  // circular hull; the profile stays flat from any angle.
  box(-3, -26, 11.5, 3, 26, 14.5, DARK);
  box(-4.5, 4, 14, 4.5, 10, 16, STEEL); // forward sensor block
  box(-4.5, -14, 14, 4.5, -8, 16, STEEL); // aft sensor block
  box(-1, 26, 12, 1, 30, 13, DARK); // spine fairing into the nose

  // ── GLASS ───────────────────────────────────────────────────────────────
  box(-5, 30, 8.6, 5, 37, 10.4, WINDOW, 1); // forward canopy, set into the nose
  for (let i = 0; i < 5; i++) {
    const y0 = -24 + i * 9;
    box(-14.4, y0, 5, -13.6, y0 + 4, 7.5, WINDOW, 1); // port row
    box(13.6, y0, 5, 14.4, y0 + 4, 7.5, WINDOW, 1); // starboard row
  }

  // ── WEATHERING ──────────────────────────────────────────────────────────
  box(-17.3, -22, 0, 17.3, -18, 11, RUST); // aft band
  box(-14.3, 0, 1, 14.3, 3, 12, RUST); // midbody band

  // ── DRIVE PODS ──────────────────────────────────────────────────────────
  // Faired LOW along the flanks and hard against the hull. Not raised, not aft
  // of the body, and not carried on pylons -- the pylon-and-nacelle arrangement
  // is the part that reads as somebody else's ship.
  for (const side of [-1, 1]) {
    const px = side * COMPACT_POD_X;
    const pz = COMPACT_POD_Z;
    const aft = COMPACT_POD_AFT_Y;
    prismY(px, pz, 5.5, aft + 4.5, 6, 8, STEEL); // pod body, hexagonal, low on the flank
    box(px - 5.8, aft + 10.5, pz - 0.6, px + 5.8, -6, pz + 0.6, DARK); // intake channel
    const gx0 = px + side * 4.4,
      gx1 = px + side * 5.6;
    box(Math.min(gx0, gx1), aft + 10.5, pz - 1.4, Math.max(gx0, gx1), -8, pz + 1.4, NGLOW, 1); // drive strip
    prismY(px, pz, 4.4, aft, aft + 4.5, 8, DARK); // aft cap
    // exhaust bell -- flares OPEN aft, apex forward, so the rim plane is exactly
    // the emitter plane and the plume leaves the nozzle mouth rather than starting
    // inside a closed cone.
    for (let s = 0; s < 8; s++) {
      const a0 = (s / 8) * Math.PI * 2,
        a1 = ((s + 1) / 8) * Math.PI * 2;
      F(
        [
          [px, aft + 2, pz],
          [px + Math.cos(a0) * COMPACT_POD_R, aft, pz + Math.sin(a0) * COMPACT_POD_R],
          [px + Math.cos(a1) * COMPACT_POD_R, aft, pz + Math.sin(a1) * COMPACT_POD_R],
        ],
        [0, -1, 0],
        EGLOW,
        1,
      );
    }
  }

  // ── CARGO SPINE (what a courier is FOR) ─────────────────────────────────
  box(-9, -32, -3.5, 9, -2, 0.5, DARK); // ventral pannier
  box(-8.4, -28, -4.2, -6.4, -6, -3.2, STEEL); // rib port
  box(6.4, -28, -4.2, 8.4, -6, -3.2, STEEL); // rib starboard

  // enlarge uniformly toward the fleet's size (the hull is authored small).
  // Build NEW scaled vertex arrays -- vertices are shared across faces, so
  // mutating in place would scale a shared vertex once per face. Normals are
  // scale-invariant under a UNIFORM scale so they stay.
  for (const f of faces) {
    f.p = f.p.map((v) => [v[0] * COMPACT_SCALE, v[1] * COMPACT_SCALE, v[2] * COMPACT_SCALE]);
    f.cy *= COMPACT_SCALE;
  }

  curExhaust = COMPACT_EXHAUST;
  applyPaint(0);
}

// ════════════════════════════════════════════════════════════════════════
// DREADNOUGHT -- the capital hull. Big, slow-looking, and defined by its WINGS:
// a pair of swept delta planes carried at the midline that make the silhouette
// read wide rather than long. Everything else hangs off a heavy armoured keel.
// Authored at full scale (like the combat hull), so no scale pass at the end.
// ════════════════════════════════════════════════════════════════════════
export function buildDreadnought() {
  faces.length = 0;

  // ── KEEL ────────────────────────────────────────────────────────────────
  pbox(-24, -150, -14, 24, 54, 18, STEEL, 301, 5, 4); // engineering body
  pbox(-18, 54, -10, 18, 116, 14, STEEL, 311, 4, 4); // midships
  pbox(-11, 116, -6, 11, 152, 9, STEEL, 321, 4, 3); // forward hull
  box(-6, 152, -3, 6, 166, 6, DARK); // prow ram
  box(-24.4, -96, -14, 24.4, -84, 18, RUST); // weathering band
  box(-18.4, 70, -10, 18.4, 78, 14, RUST);

  // ── WINGS ───────────────────────────────────────────────────────────────
  // Six spanwise panels per side, each stepping outboard while sweeping AFT and
  // thinning toward the tip. Built from the root outward so the leading edge is
  // one continuous rake rather than a stack of blocks.
  for (const side of [-1, 1]) {
    for (let i = 0; i < 6; i++) {
      const x0 = side * (24 + i * 15);
      const x1 = side * (24 + (i + 1) * 15);
      const lead = 34 - i * 21; // leading edge sweeps back
      const trail = -78 - i * 6; // trailing edge rakes out
      const th = 7 - i * 0.9; // thins outboard
      box(Math.min(x0, x1), trail, -th, Math.max(x0, x1), lead, th, STEEL);
    }
    // leading-edge cap, dark so the rake reads against the hull
    for (let i = 0; i < 6; i++) {
      const x0 = side * (24 + i * 15);
      const x1 = side * (24 + (i + 1) * 15);
      const lead = 34 - i * 21;
      box(
        Math.min(x0, x1),
        lead - 3,
        -(6.4 - i * 0.9),
        Math.max(x0, x1),
        lead,
        6.4 - i * 0.9,
        DARK,
      );
    }
    // wing-root trim engine
    const rx = side * 72;
    prismY(rx, 0, 6, -132, -104, 8, STEEL);
    prismY(rx, 0, 4.6, -134, -132, 8, DARK);
    for (let s = 0; s < 8; s++) {
      const a0 = (s / 8) * Math.PI * 2,
        a1 = ((s + 1) / 8) * Math.PI * 2;
      F(
        [
          [rx, -130, 0],
          [rx + Math.cos(a0) * 5, -134, Math.sin(a0) * 5],
          [rx + Math.cos(a1) * 5, -134, Math.sin(a1) * 5],
        ],
        [0, -1, 0],
        EGLOW,
        1,
      );
    }
    // hardpoint pods slung under the mid wing
    for (let i = 0; i < 3; i++) {
      const hx = side * (48 + i * 26);
      box(hx - 5, -46 - i * 12, -12, hx + 5, -10 - i * 12, -6, DARK);
      box(hx - 2.5, -10 - i * 12, -11, hx + 2.5, 2 - i * 12, -7, NGLOW, 1);
    }
  }

  // ── COMMAND TOWER ───────────────────────────────────────────────────────
  pbox(-13, -6, 18, 13, 34, 40, STEEL, 331, 3, 4);
  pbox(-9, 2, 40, 9, 26, 52, STEEL, 341, 3, 3);
  box(-9.5, 30, 22, 9.5, 33, 38, WINDOW, 1); // bridge band, forward
  box(-9.5, 4, 42, 9.5, 24, 50, WINDOW, 1); // upper observation
  box(-2, -6, 52, 2, 10, 62, DARK); // mast
  box(-4, 8, 62, 4, 12, 65, STEEL); // sensor head

  // ── ENGINE BANK ─────────────────────────────────────────────────────────
  for (const side of [-1, 1]) {
    for (const zc of [8, -8]) {
      const ex = side * 30;
      prismY(ex, zc, 9, -154, -118, 10, STEEL); // housing
      // A COLLAR at the mouth, not a cap behind it. A cap aft of the bell rim puts
      // solid geometry between the emitter and the viewer, so the mains fire from
      // inside their own housings. This sits flush with the rim instead, leaving
      // the rim plane as the aft-most surface and the emitter unobstructed.
      prismY(ex, zc, 9.6, -154, -150, 10, DARK); // mouth collar
      for (let s = 0; s < 10; s++) {
        const a0 = (s / 10) * Math.PI * 2,
          a1 = ((s + 1) / 10) * Math.PI * 2;
        F(
          [
            [ex, -150, zc],
            [ex + Math.cos(a0) * 8, -154, zc + Math.sin(a0) * 8],
            [ex + Math.cos(a1) * 8, -154, zc + Math.sin(a1) * 8],
          ],
          [0, -1, 0],
          EGLOW,
          1,
        );
      }
    }
  }

  // ── HANGAR + GLASS ──────────────────────────────────────────────────────
  box(-14, -150, -13, 14, -140, -5, BAYDK); // ventral hangar mouth
  box(-13, -149, -12.6, 13, -141, -12.2, NGLOW, 1); // approach lighting
  for (let i = 0; i < 9; i++) {
    const y0 = -74 + i * 16;
    box(-24.4, y0, 2, -23.6, y0 + 7, 8, WINDOW, 1); // port row
    box(23.6, y0, 2, 24.4, y0 + 7, 8, WINDOW, 1); // starboard row
  }
  for (let i = 0; i < 5; i++) {
    const y0 = 92 + i * 11;
    box(-18.4, y0, 0, -17.6, y0 + 5, 5, WINDOW, 1);
    box(17.6, y0, 0, 18.4, y0 + 5, 5, WINDOW, 1);
  }

  // ── SPINAL BATTERY ──────────────────────────────────────────────────────
  box(-7, 96, 14, 7, 140, 20, DARK);
  box(-3.5, 140, 15.5, 3.5, 158, 18.5, STEEL);
  box(-2, 158, 16.2, 2, 162, 17.8, NGLOW, 1);

  curExhaust = DREADNOUGHT_EXHAUST;
  applyPaint(0);
}

// ════════════════════════════════════════════════════════════════════════
// DESIGN DISPATCH -- the player hull is one of three. buildFreighter() rebuilds
// the authored freighter (design #1) from its snapshot; selectDesign(id) swaps
// the shared `faces` + curExhaust to any hull. The game picks one at startup.
// ════════════════════════════════════════════════════════════════════════
export const DESIGNS = ['freighter', 'combat', 'compact', 'dreadnought'];
export function buildFreighter() {
  faces.length = 0;
  for (const f of FREIGHTER_FACES) {
    f.b = f.src; // restore the authored coat
    faces.push(f);
  }
  curExhaust = FREIGHTER_EXHAUST;
}
export function selectDesign(id) {
  if (id === 'combat') buildCombat();
  else if (id === 'compact') buildCompact();
  else if (id === 'dreadnought') buildDreadnought();
  else buildFreighter();
}
