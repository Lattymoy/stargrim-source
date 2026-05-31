// ─────────────────────────────────────────────────────────────
// Deep-space backdrop (asset)
//
// A seeded, reusable background: a faint space gradient, layered
// nebula clouds (domain-warped fbm, three tinted layers, wispy via
// thresholding against fbm's real range), a galactic dust band, and
// three depth-layers of stars (far dim -> near bright, color-varied,
// glints on the brightest). Rendered once to an offscreen canvas the
// caller blits each frame. backdropConfig is pure. Used by the tuner
// and (later) the flight view. See [[Celestial Bodies]].
// ─────────────────────────────────────────────────────────────

import { fbm, hash2, randSeed } from './noise.js';
import { NEBULA_PALETTES, STAR_RAMPS } from './palette.js';

const PAL_KEYS = Object.keys(NEBULA_PALETTES);

// Map a galaxy type → a small set of nebula palettes that suit its character,
// so the flight sky reflects the galaxy you're in (warm ellipticals, cool
// spirals, etc.). Keys are the real NEBULA_PALETTES (emberveil/oxide/auric/abyss).
const GALAXY_NEBULA_SETS = {
  spiral: ['abyss', 'auric'],
  barred: ['abyss', 'oxide'],
  elliptical: ['emberveil', 'oxide'],
  lenticular: ['oxide', 'auric'],
  irregular: ['auric', 'emberveil'],
  ring: ['abyss', 'auric'],
};
function nebulaForGalaxy(galaxy) {
  const set = GALAXY_NEBULA_SETS[galaxy.type] || PAL_KEYS;
  return set[Math.floor(randSeed(galaxy.seed >>> 0, 0x6a1) * set.length)];
}
// Star color for a class = the bright end of its STAR_RAMP (hex → rgb).
function starClassRgb(cls) {
  const ramp = STAR_RAMPS[cls] || STAR_RAMPS.yellow_dwarf;
  const hex = ramp[ramp.length - 1];
  return [
    parseInt(hex.slice(1, 3), 16),
    parseInt(hex.slice(3, 5), 16),
    parseInt(hex.slice(5, 7), 16),
  ];
}

/**
 * Seeded backdrop configuration (pure).
 * @param {number} seed
 * @returns {{ palette: string, bandAngle: number, bandStrength: number, density: number }}
 */
export function backdropConfig(seed) {
  const palette = PAL_KEYS[Math.floor(randSeed(seed, 901) * PAL_KEYS.length)];
  const bandAngle = (randSeed(seed, 902) - 0.5) * Math.PI; // -90..90 deg
  const bandStrength = 0.4 + randSeed(seed, 903) * 0.6;
  const density = 0.7 + randSeed(seed, 904) * 0.8;
  return { palette, bandAngle, bandStrength, density };
}

const STAR_TINTS = [
  [255, 255, 255],
  [255, 255, 255],
  [200, 218, 255], // blue-white
  [255, 240, 210], // warm
  [255, 210, 170], // orange
  [255, 180, 170], // red
];

/**
 * Render a deep-space backdrop to an offscreen canvas.
 * @param {number} W
 * @param {number} H
 * @param {number} seed
 * @returns {HTMLCanvasElement}
 */
export function renderBackdrop(W, H, seed) {
  const cfg = backdropConfig(seed);
  const cols = NEBULA_PALETTES[cfg.palette];
  const main = document.createElement('canvas');
  main.width = W;
  main.height = H;
  const ctx = /** @type {CanvasRenderingContext2D} */ (main.getContext('2d'));

  // Base gradient.
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#04050d');
  g.addColorStop(1, '#020308');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);

  // Nebula at 1/3 res, then upscaled smoothly.
  const sc = 3;
  const nw = Math.max(2, Math.ceil(W / sc));
  const nh = Math.max(2, Math.ceil(H / sc));
  const neb = document.createElement('canvas');
  neb.width = nw;
  neb.height = nh;
  const nctx = /** @type {CanvasRenderingContext2D} */ (neb.getContext('2d'));
  const nimg = nctx.createImageData(nw, nh);
  const nd = nimg.data;
  const ar = nh / nw;
  const ba = cfg.bandAngle;
  const bx = Math.cos(ba);
  const by = Math.sin(ba);

  for (let y = 0; y < nh; y++) {
    for (let x = 0; x < nw; x++) {
      const fx = (x / nw) * 4.5;
      const fy = (y / nh) * 4.5 * ar;
      // domain warp for wispiness
      const wx = fx + 1.6 * fbm(fx * 0.8, fy * 0.8, seed + 1, 3);
      const wy = fy + 1.6 * fbm(fx * 0.8 + 5, fy * 0.8 + 5, seed + 2, 3);
      let r = 4;
      let gg = 5;
      let b = 13;
      for (let li = 0; li < 3; li++) {
        const n = fbm(wx * (0.8 + li * 0.45), wy * (0.8 + li * 0.45), seed + 10 + li * 7, 4);
        const m = Math.max(0, (n - 0.3) / 0.16);
        const inten = Math.min(1, Math.pow(m, 1.5)) * (0.5 - li * 0.1) * cfg.density;
        r += cols[li][0] * inten;
        gg += cols[li][1] * inten;
        b += cols[li][2] * inten;
      }
      // Galactic band: brighten near a line through center.
      const ndx = (x / nw - 0.5) * 2;
      const ndy = (y / nh - 0.5) * 2;
      const dLine = Math.abs(ndx * by - ndy * bx);
      const band = Math.exp(-(dLine * dLine) / 0.06) * cfg.bandStrength;
      r += 30 * band;
      gg += 28 * band;
      b += 40 * band;
      const o = (y * nw + x) * 4;
      nd[o] = Math.min(255, r);
      nd[o + 1] = Math.min(255, gg);
      nd[o + 2] = Math.min(255, b);
      nd[o + 3] = 255;
    }
  }
  nctx.putImageData(nimg, 0, 0);
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(neb, 0, 0, W, H);

  // Star layers (far -> near).
  const layers = [
    { n: Math.round(W * H * 0.0012 * cfg.density), size: 1, lo: 30, hi: 90, glint: false },
    { n: Math.round(W * H * 0.0004 * cfg.density), size: 1, lo: 90, hi: 170, glint: false },
    { n: Math.round(W * H * 0.00009 * cfg.density), size: 2, lo: 170, hi: 255, glint: true },
  ];
  let si = 0;
  for (const ly of layers) {
    for (let i = 0; i < ly.n; i++) {
      si++;
      const sx = Math.floor(randSeed(si * 13 + 1, seed + 700) * W);
      const sy = Math.floor(randSeed(si * 13 + 2, seed + 800) * H);
      const tint = STAR_TINTS[Math.floor(randSeed(si * 13 + 4, seed + 900) * STAR_TINTS.length)];
      const br = ly.lo + randSeed(si * 13 + 5, seed + 950) * (ly.hi - ly.lo);
      const f = br / 255;
      ctx.fillStyle = `rgb(${Math.round(tint[0] * f)},${Math.round(tint[1] * f)},${Math.round(tint[2] * f)})`;
      ctx.fillRect(sx, sy, ly.size, ly.size);
      if (ly.glint && br > 220) {
        ctx.globalAlpha = 0.5;
        ctx.fillRect(sx - 1, sy, 1, 1);
        ctx.fillRect(sx + ly.size, sy, 1, 1);
        ctx.fillRect(sx, sy - 1, 1, 1);
        ctx.fillRect(sx, sy + ly.size, 1, 1);
        ctx.globalAlpha = 1;
      }
    }
  }

  return main;
}

// ── Seamless panorama (for the rotating flight view) ──
// Tiling value noise: the X lattice wraps at period P, so the strip
// joins seamlessly when the camera yaws past the seam.
function tHash(ix, iy, seed, P) {
  const wx = ((ix % P) + P) % P;
  return hash2(wx, iy, seed);
}
function tVnoise(x, y, seed, P) {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const a = tHash(ix, iy, seed, P);
  const b = tHash(ix + 1, iy, seed, P);
  const c = tHash(ix, iy + 1, seed, P);
  const d = tHash(ix + 1, iy + 1, seed, P);
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);
  return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
}

/**
 * fbm that tiles seamlessly in u (period 1): tileFbmX(0,y) === tileFbmX(1,y).
 * @param {number} u  normalized longitude (wraps at 1)
 * @param {number} y  vertical coord (does not wrap)
 * @param {number} seed
 * @param {number} oct
 * @param {number} baseCells  integer lattice cells around the full circle
 * @returns {number}
 */
export function tileFbmX(u, y, seed, oct, baseCells) {
  let f = 0;
  let amp = 0.5;
  let frq = 1;
  let norm = 0;
  for (let i = 0; i < oct; i++) {
    const P = baseCells * frq;
    f += amp * tVnoise(u * P, y, seed + i * 1013, P);
    norm += amp;
    amp *= 0.5;
    frq *= 2;
  }
  return f / norm;
}

/**
 * Render a seamless 360 degree panorama strip (wraps in X). Bake once;
 * the caller blits a yaw-offset slice each frame with drawPanoramaSlice.
 * @param {number} panoW  strip width (full 360 deg)
 * @param {number} panoH  strip height (= screen height)
 * @param {number} seed
 * @returns {HTMLCanvasElement}
 */
export function renderPanorama(panoW, panoH, seed, opts = {}) {
  const cfg = backdropConfig(seed);
  // When a galaxy is provided, the nebula clouds reflect ITS character (palette
  // chosen by galaxy type/seed) instead of the arbitrary sky seed.
  const cols = opts.galaxy
    ? NEBULA_PALETTES[nebulaForGalaxy(opts.galaxy)]
    : NEBULA_PALETTES[cfg.palette];
  const main = document.createElement('canvas');
  main.width = panoW;
  main.height = panoH;
  const ctx = /** @type {CanvasRenderingContext2D} */ (main.getContext('2d'));

  const g = ctx.createLinearGradient(0, 0, 0, panoH);
  g.addColorStop(0, '#04050d');
  g.addColorStop(1, '#020308');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, panoW, panoH);

  const sc = 4;
  const nw = Math.max(2, Math.ceil(panoW / sc));
  const nh = Math.max(2, Math.ceil(panoH / sc));
  const neb = document.createElement('canvas');
  neb.width = nw;
  neb.height = nh;
  const nctx = /** @type {CanvasRenderingContext2D} */ (neb.getContext('2d'));
  const nimg = nctx.createImageData(nw, nh);
  const nd = nimg.data;
  const bandCenter = 0.42 + (randSeed(seed, 905) - 0.5) * 0.24;

  for (let y = 0; y < nh; y++) {
    for (let x = 0; x < nw; x++) {
      const u = x / nw;
      const fy = y / nh;
      const wu = u + 0.14 * (tileFbmX(u, fy * 3, seed + 1, 3, 5) - 0.5);
      const wy = fy * 3 + 1.2 * (tileFbmX(u, fy * 3 + 5, seed + 2, 3, 5) - 0.5);
      let r = 4;
      let gg = 5;
      let b = 13;
      for (let li = 0; li < 3; li++) {
        const n = tileFbmX(wu, wy * (0.8 + li * 0.4), seed + 10 + li * 7, 4, 4 + li * 2);
        const m = Math.max(0, (n - 0.3) / 0.16);
        const inten = Math.min(1, Math.pow(m, 1.5)) * (0.5 - li * 0.1) * cfg.density;
        r += cols[li][0] * inten;
        gg += cols[li][1] * inten;
        b += cols[li][2] * inten;
      }
      const bandY = bandCenter + 0.06 * (tileFbmX(u, 7, seed + 3, 2, 3) - 0.5);
      const band = Math.exp(-((fy - bandY) * (fy - bandY)) / 0.01) * cfg.bandStrength;
      r += 28 * band;
      gg += 26 * band;
      b += 40 * band;
      const o = (y * nw + x) * 4;
      nd[o] = Math.min(255, r);
      nd[o + 1] = Math.min(255, gg);
      nd[o + 2] = Math.min(255, b);
      nd[o + 3] = 255;
    }
  }
  nctx.putImageData(nimg, 0, 0);
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(neb, 0, 0, panoW, panoH);

  // Stars by longitude (periodic in X, so they wrap with the slice).
  const layers = [
    { n: Math.round(panoW * panoH * 0.0011 * cfg.density), size: 1, lo: 30, hi: 90, glint: false },
    {
      n: Math.round(panoW * panoH * 0.00038 * cfg.density),
      size: 1,
      lo: 90,
      hi: 170,
      glint: false,
    },
    {
      n: Math.round(panoW * panoH * 0.00009 * cfg.density),
      size: 2,
      lo: 170,
      hi: 255,
      glint: true,
    },
  ];
  let si = 0;
  for (const ly of layers) {
    for (let i = 0; i < ly.n; i++) {
      si++;
      const sx = Math.floor(randSeed(si * 13 + 1, seed + 700) * panoW);
      const sy = Math.floor(randSeed(si * 13 + 2, seed + 800) * panoH);
      const tint = STAR_TINTS[Math.floor(randSeed(si * 13 + 4, seed + 900) * STAR_TINTS.length)];
      const br = ly.lo + randSeed(si * 13 + 5, seed + 950) * (ly.hi - ly.lo);
      const f = br / 255;
      ctx.fillStyle = `rgb(${Math.round(tint[0] * f)},${Math.round(tint[1] * f)},${Math.round(tint[2] * f)})`;
      ctx.fillRect(sx, sy, ly.size, ly.size);
      if (ly.glint && br > 220) {
        ctx.globalAlpha = 0.5;
        ctx.fillRect(sx - 1, sy, 1, 1);
        ctx.fillRect(sx + ly.size, sy, 1, 1);
        ctx.fillRect(sx, sy - 1, 1, 1);
        ctx.fillRect(sx, sy + ly.size, 1, 1);
        ctx.globalAlpha = 1;
      }
    }
  }
  // ── Real neighbour systems as stars (the galaxy you're in) ──────────────
  // Each node is placed by its DIRECTION from the viewer (azimuth → panorama x,
  // periodic) and its DISTANCE (→ brightness + size; near systems bright, far
  // ones faint). Colour comes from the system's star class. This is what makes
  // the sky show the actual nearby + farther stars of the galaxy.
  if (opts.galaxy && Array.isArray(opts.neighbors) && opts.neighbors.length) {
    const vx = opts.viewerPos ? opts.viewerPos.x : 0;
    const vy = opts.viewerPos ? opts.viewerPos.y : 0;
    // normalise distance over the spread so the nearest reads bright, the
    // farthest faint, regardless of the galaxy's absolute scale.
    let maxD = 1e-6;
    for (const n of opts.neighbors) {
      const d = Math.hypot(n.x - vx, n.y - vy);
      if (d > maxD) maxD = d;
    }
    const bandY = panoH * (0.3 + randSeed(seed, 906) * 0.18);
    for (let i = 0; i < opts.neighbors.length; i++) {
      const n = opts.neighbors[i];
      const dx = n.x - vx;
      const dy = n.y - vy;
      const d = Math.hypot(dx, dy);
      if (d < 1e-5) continue; // that's us
      const az = Math.atan2(dy, dx); // -π..π
      const px = Math.floor(((((az / (Math.PI * 2)) % 1) + 1) % 1) * panoW);
      // nearer → brighter + bigger; vertical scatter by a per-node hash so they
      // don't all sit on one line (galactic latitude stand-in).
      const near = 1 - d / maxD; // 0 (far) .. 1 (near)
      const py = Math.floor(bandY + (randSeed(i * 7 + 3, (seed + 511) >>> 0) - 0.5) * panoH * 0.5);
      const [cr, cg, cb] = starClassRgb(n.starClass);
      const f = 0.32 + near * 0.68; // brightness floor so far ones still register
      const size = near > 0.66 ? 2 : 1;
      ctx.fillStyle = `rgb(${Math.round(cr * f)},${Math.round(cg * f)},${Math.round(cb * f)})`;
      ctx.fillRect(px, Math.max(0, Math.min(panoH - 1, py)), size, size);
      if (near > 0.8) {
        // glint on the closest neighbours
        ctx.globalAlpha = 0.5;
        ctx.fillRect(px - 1, py, 1, 1);
        ctx.fillRect(px + size, py, 1, 1);
        ctx.fillRect(px, py - 1, 1, 1);
        ctx.fillRect(px, py + size, 1, 1);
        ctx.globalAlpha = 1;
      }
    }
  }
  return main;
}

/**
 * Blit the slice of a panorama the camera is looking at, wrapping at
 * the seam. The visible width W maps to W panorama px (FOV = 360*W/PW).
 * @param {CanvasRenderingContext2D} ctx
 * @param {HTMLCanvasElement} pano
 * @param {number} camAngle  yaw in radians
 * @param {number} W
 * @param {number} H
 */
export function drawPanoramaSlice(ctx, pano, camAngle, W, H) {
  const PW = pano.width;
  const PH = pano.height;
  let ox = ((camAngle / (Math.PI * 2)) * PW) % PW;
  ox = ((ox % PW) + PW) % PW;
  ctx.imageSmoothingEnabled = false;
  const first = Math.min(W, PW - ox);
  ctx.drawImage(pano, ox, 0, first, PH, 0, 0, first, H);
  let destX = first;
  let rem = W - first;
  while (rem > 0) {
    const w = Math.min(rem, PW);
    ctx.drawImage(pano, 0, 0, w, PH, destX, 0, w, H);
    destX += w;
    rem -= w;
  }
}
