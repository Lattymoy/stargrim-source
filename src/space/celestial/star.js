// ─────────────────────────────────────────────────────────────
// Star (celestial body #1, LOCKED 2026-05-29)
//
// Emissive pixel-art disc: it IS the light, so it ignores external
// lighting and renders limb darkening + fbm granulation + sparse
// flares + a dithered pixel corona, on a fake-sphere lon/lat so the
// surface scrolls as it rotates. Deterministic from seed + class.
//
// renderStar returns the BODY canvas only (surface + corona). The
// soft radial bloom is a scene-scale effect the caller owns (the
// flight view draws the glow halo), so the body stays a tight disc.
//
// See [[Celestial Bodies]]. Browser-only (uses an offscreen canvas).
// ─────────────────────────────────────────────────────────────

import { fbm, hash2 } from './noise.js';
import { STAR_RAMP_RGB } from './palette.js';
import { varyTuning } from './vary.js';

/** Locked star look. Shared across all classes; class swaps the ramp. */
export const STAR_TUNING = {
  VARIANCE: 0.6, // 0 = exact baseline; >0 spreads instances by seed
  NATIVE: 56, // native render diameter (px)
  SURFACE: 0.72, // surface disc radius as fraction of native/2
  LIMB: 0.55, // limb darkening exponent
  GRAN_FREQ: 5.5, // granulation noise frequency
  GRAN_OCT: 3, // granulation octaves
  GRAN_LO: 0.62, // granulation brightness floor
  FLARE_FREQ: 4.0, // flare noise frequency
  FLARE_THRESH: 0.74, // higher = sparser flares
  FLARE_BOOST: 0.35, // brightness add at a flare
  CORONA: 0.98, // corona outer radius as fraction of native/2
  CORONA_DENSITY: 0.5, // dithered corona density
  ROT_SPEED: 0.22, // rotation rad/s (scene-driven; default for ambient spin)
};

let _canvas = null;
let _ctx = null;
function ensureCanvas() {
  if (!_canvas) {
    _canvas = document.createElement('canvas');
    _ctx = /** @type {CanvasRenderingContext2D} */ (_canvas.getContext('2d'));
  }
  return _ctx;
}

/**
 * Render a star body to a native-resolution offscreen canvas.
 * @param {object} spec
 * @param {string} spec.classId   star class id (key of STAR_RAMPS)
 * @param {number} spec.seed       deterministic surface seed
 * @param {number} [spec.rotation] rotation in radians
 * @param {object} [spec.tuning]   override of STAR_TUNING (for the tuner)
 * @returns {{ canvas: HTMLCanvasElement, N: number, surfaceR: number }}
 */
export function renderStar(spec) {
  const STAR_VARY = [
    { key: 'GRAN_FREQ', lo: 3, hi: 9, spread: 0.5 },
    { key: 'FLARE_THRESH', lo: 0.6, hi: 0.85, spread: 0.5 },
    { key: 'GRAN_LO', lo: 0.5, hi: 0.75, spread: 0.4 },
  ];

  const base = spec.tuning || STAR_TUNING;
  const classId = spec.classId;
  const seed = spec.seed >>> 0;
  const T = varyTuning(seed, base, STAR_VARY);
  const rotation = spec.rotation || 0;
  const ramp = STAR_RAMP_RGB[classId] || STAR_RAMP_RGB.yellow_dwarf;

  const N = Math.max(8, Math.round(T.NATIVE));
  const cctx = ensureCanvas();
  _canvas.width = N;
  _canvas.height = N;
  const img = cctx.createImageData(N, N);
  const data = img.data;

  const cx = (N - 1) / 2;
  const cy = (N - 1) / 2;
  const half = N / 2;
  const surfaceR = half * T.SURFACE;
  const coronaR = half * Math.max(T.SURFACE + 0.02, T.CORONA);

  for (let py = 0; py < N; py++) {
    for (let px = 0; px < N; px++) {
      const dx = px - cx;
      const dy = py - cy;
      const dist = Math.sqrt(dx * dx + dy * dy);
      const o = (py * N + px) * 4;

      if (dist <= surfaceR) {
        // fake-sphere lon/lat so granulation wraps + rotates
        const nx = dx / surfaceR;
        const ny = dy / surfaceR;
        const d2 = Math.min(1, nx * nx + ny * ny);
        const z = Math.sqrt(1 - d2);
        const lon = Math.atan2(nx, z) + rotation;
        const lat = Math.asin(Math.max(-1, Math.min(1, ny)));

        const ld = Math.pow(z, T.LIMB);
        const g = fbm(lon * T.GRAN_FREQ, lat * T.GRAN_FREQ, seed, T.GRAN_OCT);
        let b = ld * (T.GRAN_LO + (1 - T.GRAN_LO) * g);
        const fl = fbm(lon * T.FLARE_FREQ + 19.3, lat * T.FLARE_FREQ - 7.1, seed ^ 0x9e37, 2);
        if (fl > T.FLARE_THRESH) b += T.FLARE_BOOST * ld;
        b = Math.max(0, Math.min(1, b));

        const idx = Math.max(0, Math.min(5, Math.round(b * 5)));
        const c = ramp[idx];
        data[o] = c[0];
        data[o + 1] = c[1];
        data[o + 2] = c[2];
        data[o + 3] = 255;
      } else if (dist <= coronaR) {
        const t = (coronaR - dist) / (coronaR - surfaceR);
        const ang = Math.atan2(dy, dx);
        const streak = fbm(Math.cos(ang) * 3 + 50, Math.sin(ang) * 3 - 30, seed + 5, 2);
        const dens = T.CORONA_DENSITY * t * (0.6 + 0.8 * streak);
        if (hash2(px, py, seed + 999) < dens) {
          const idx = t > 0.6 ? 2 : t > 0.3 ? 1 : 0;
          const c = ramp[idx];
          data[o] = c[0];
          data[o + 1] = c[1];
          data[o + 2] = c[2];
          data[o + 3] = Math.round(120 + 135 * t);
        } else {
          data[o + 3] = 0;
        }
      } else {
        data[o + 3] = 0;
      }
    }
  }

  cctx.putImageData(img, 0, 0);
  return { canvas: _canvas, N, surfaceR };
}
