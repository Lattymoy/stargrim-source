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

import { fbm, randSeed } from './noise.js';
import { NEBULA_PALETTES } from './palette.js';

const PAL_KEYS = Object.keys(NEBULA_PALETTES);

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
