// Nebula field — the shared DNA behind the map backgrounds (universe / galaxy /
// system), so all three views draw the same clouds. The look was tuned + locked in
// `prototypes/nebula-field.html`; this module is the game-side source of truth.
//
// A worldspace scatter of localized nebula clouds (cell grid + jitter), each a
// domain-warped fbm cloud with ridged filaments, a smoothstep emission boundary, a
// cool→warm palette ramp, hot cores, dust lanes, and a noise-ragged edge. Clouds are
// emissive: `shadeCloud` returns [r,g,b,alpha] where alpha is emission, and callers
// add `color*alpha` over the deep-space base (additive, matching the harness's
// `lighter` blit). `sampleNebula` accumulates every cloud covering a worldspace point.

import { fbm, randSeed } from '../celestial/noise.js';
import { NEBULA_PALETTES } from '../celestial/palette.js';

const PAL_KEYS = Object.keys(NEBULA_PALETTES);

/**
 * Locked universe-scale tuning (Mac, 2026-06-18). Look params (freq..bri) define a
 * cloud; scatter params (count/cell/smin/smax/palette/palRand) define the field.
 */
export const NEBULA_TUNING = {
  palette: 'emberveil',
  palRand: true,
  count: 0.6, // spawn probability per cell
  cell: 900, // worldspace units between cells
  smin: 210, // cloud radius range (worldspace units)
  smax: 595,
  freq: 0.8, // base noise frequency across a cloud
  warp: 0.75, // domain warp
  warp2: 0, // second (folded) warp
  ridge: 1.1, // ridged-filament amount
  filf: 3.1, // filament frequency
  dust: 1.2, // dust-lane darkening
  hot: 0.66, // hot-core brightness
  wisp: 0.26, // ragged-edge amount
  dens: 1.3, // density / emission gain
  thr: 0.36, // emission threshold
  soft: 0.4, // emission softness
  fall: 4, // edge falloff power
  bri: 1.38, // brightness
};

/** Deterministic per-cell seed (cell grid coords + field seed). */
export function cellSeed(gx, gy, fieldSeed) {
  return (((gx * 73856093) ^ (gy * 19349663) ^ (fieldSeed * 83492791)) >>> 0) % 1000000;
}

/**
 * Emission at a point inside one cloud, in the cloud's local frame (u,v in [-1,1]
 * across the diameter). Returns [r,g,b,alpha] (alpha = emission), or null outside.
 * Verbatim of the locked harness shader.
 * @param {number} u
 * @param {number} v
 * @param {number} seed
 * @param {number[][]} cols  three [r,g,b] palette layers
 * @param {typeof NEBULA_TUNING} T
 */
export function shadeCloud(u, v, seed, cols, T) {
  const rr = Math.hypot(u, v);
  if (rr > 1.1) return null;
  const px = u * T.freq,
    py = v * T.freq;
  const q1 = fbm(px * 0.75, py * 0.75, seed + 1, 3),
    q2 = fbm(px * 0.75 + 5, py * 0.75 + 9, seed + 2, 3);
  let wx = px + T.warp * q1,
    wy = py + T.warp * q2;
  const r1 = fbm(wx * 0.9 + 3, wy * 0.9 + 7, seed + 3, 3),
    r2 = fbm(wx * 0.9 + 8, wy * 0.9 + 2, seed + 4, 3);
  wx += T.warp2 * r1;
  wy += T.warp2 * r2;
  const base = fbm(wx, wy, seed + 10, 5);
  const rn = fbm(wx * T.filf + 4, wy * T.filf + 6, seed + 20, 5);
  const fil = Math.pow(1 - Math.abs(2 * rn - 1), 3); // sharp filament threads
  const dens = base + T.ridge * 0.6 * fil;
  let e = (dens - T.thr) / Math.max(0.02, T.soft);
  e = Math.max(0, Math.min(1, e));
  e = e * e * (3 - 2 * e); // smoothstep emission boundary
  let inten = e * T.dens;
  const du = fbm(wx * 0.8 + 15, wy * 0.8 + 25, seed + 40, 4); // dust lanes
  inten *= Math.max(0, 1 - Math.max(0, du - 0.52) * T.dust * 7);
  const tt = Math.min(1, inten / 0.9); // colour ramp through the palette
  let cr, cg, cb;
  if (tt < 0.5) {
    const k = tt / 0.5;
    cr = cols[0][0] + (cols[1][0] - cols[0][0]) * k;
    cg = cols[0][1] + (cols[1][1] - cols[0][1]) * k;
    cb = cols[0][2] + (cols[1][2] - cols[0][2]) * k;
  } else {
    const k = (tt - 0.5) / 0.5;
    cr = cols[1][0] + (cols[2][0] - cols[1][0]) * k;
    cg = cols[1][1] + (cols[2][1] - cols[1][1]) * k;
    cb = cols[1][2] + (cols[2][2] - cols[1][2]) * k;
  }
  const h = Math.max(0, inten - 0.7) * T.hot; // hot cores -> warm white
  cr += (255 - cr) * h;
  cg += (245 - cg) * h;
  cb += (225 - cb) * h;
  const en = fbm(wx * 0.6 + 30, wy * 0.6 + 40, seed + 50, 3);
  const edge = 1 - rr + T.wisp * (en - 0.5); // noise-ragged edge
  const fall = Math.max(0, Math.min(1, edge / 0.45));
  const a = Math.pow(fall, T.fall) * inten * T.bri;
  return [cr, cg, cb, Math.min(1, a)];
}

/** Resolve a cloud's palette (varied per cloud when palRand). */
function cloudPalette(s, T) {
  return T.palRand
    ? NEBULA_PALETTES[PAL_KEYS[Math.floor(randSeed(s, 5) * PAL_KEYS.length)]]
    : NEBULA_PALETTES[T.palette];
}

/**
 * Accumulate nebula emission at a worldspace point: finds every cloud whose disk
 * covers (wx,wy) and sums color*alpha (additive, like the `lighter` blit). Returns
 * the [r,g,b] contribution to add over the deep-space base. Bounded cost: only the
 * 3x3 cell neighbourhood is checked (cloud radius <= one cell), so per-pixel work is
 * a handful of cheap gates plus the rare in-cloud shade.
 * @param {number} wx
 * @param {number} wy
 * @param {number} fieldSeed
 * @param {typeof NEBULA_TUNING} T
 * @returns {[number, number, number]}
 */
export function sampleNebula(wx, wy, fieldSeed, T) {
  const cell = T.cell;
  const gx0 = Math.floor((wx - T.smax) / cell),
    gx1 = Math.floor((wx + T.smax) / cell),
    gy0 = Math.floor((wy - T.smax) / cell),
    gy1 = Math.floor((wy + T.smax) / cell);
  let R = 0,
    G = 0,
    B = 0;
  for (let gy = gy0; gy <= gy1; gy++) {
    for (let gx = gx0; gx <= gx1; gx++) {
      const s = cellSeed(gx, gy, fieldSeed);
      if (randSeed(s, 0) > T.count) continue;
      const nx = (gx + randSeed(s, 1)) * cell,
        ny = (gy + randSeed(s, 2)) * cell;
      const size = T.smin + randSeed(s, 3) * Math.max(0, T.smax - T.smin);
      const u = (wx - nx) / size,
        v = (wy - ny) / size;
      if (u * u + v * v > 1.1 * 1.1) continue;
      const px = shadeCloud(u, v, s, cloudPalette(s, T), T);
      if (!px) continue;
      R += px[0] * px[3];
      G += px[1] * px[3];
      B += px[2] * px[3];
    }
  }
  return [R, G, B];
}
