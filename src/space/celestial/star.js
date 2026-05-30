// ─────────────────────────────────────────────────────────────
// Star (celestial body #1)
//
// Emissive pixel-art disc on a fake-sphere lon/lat: limb darkening +
// fbm granulation + sparse flares + a dithered pixel corona, scrolling
// as it rotates. Deterministic from seed + class.
//
// COLOUR is the thermostat (the ramp per class). CHARACTER is layered on
// top per class (STAR_CHARACTER): dimness, brightness, a pulse, and
// surface/shape irregularity, so a red giant breathes and looks lumpy
// while a white dwarf sits dim, smooth and dead - without touching the
// shared surface model. Animation rides spec.time (a clock, not spin).
//
// renderStar returns the BODY canvas only (surface + corona). The soft
// radial bloom is a scene-scale effect the caller owns.
//
// See [[Celestial Bodies]]. Browser-only (uses an offscreen canvas).
// ─────────────────────────────────────────────────────────────

import { fbm, hash2 } from './noise.js';
import { STAR_RAMP_RGB } from './palette.js';
import { varyTuning } from './vary.js';

const TWO_PI = Math.PI * 2;

/** Locked shared surface look. Class swaps the ramp; CHARACTER bends behaviour. */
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

// ── Per-class character (the thermostat made visible) ──
// dim: overall brightness cut (0 none .. 1 black). bright: core blowout toward
// the hot end of the ramp. pulseAmp/pulseRate: slow brightness breathing on the
// time clock. irregular: extra surface turbulence (mottled vs smooth). distort:
// per-angle limb wobble (lumpy outline vs a clean disc). First-pass, tuned with
// Mac on-device.
export const STAR_CHARACTER = {
  // Hottest, violent: blown white-hot core, turbulent face, a fast faint flutter.
  blue_giant: {
    dim: 0.0,
    bright: 0.34,
    pulseAmp: 0.04,
    pulseRate: 0.9,
    irregular: 0.5,
    distort: 0.04,
  },
  // The reference: barely any character, a slow gentle breath.
  yellow_dwarf: {
    dim: 0.0,
    bright: 0.12,
    pulseAmp: 0.05,
    pulseRate: 0.35,
    irregular: 0.15,
    distort: 0.0,
  },
  // Dim, cool, stable: darker overall, calm and round, the faintest slow pulse.
  red_dwarf: {
    dim: 0.34,
    bright: 0.0,
    pulseAmp: 0.03,
    pulseRate: 0.2,
    irregular: 0.12,
    distort: 0.0,
  },
  // Bloated, late-life, unstable: cooler, visibly breathing (these really do
  // pulsate), lumpy convective face + an irregular limb.
  red_giant: {
    dim: 0.18,
    bright: 0.05,
    pulseAmp: 0.18,
    pulseRate: 0.12,
    irregular: 0.42,
    distort: 0.13,
  },
  // Dead ember: very dim, a hard bright pinpoint core, smooth and featureless,
  // no pulse.
  white_dwarf: {
    dim: 0.5,
    bright: 0.45,
    pulseAmp: 0.0,
    pulseRate: 0.0,
    irregular: 0.0,
    distort: 0.0,
  },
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
 * @param {string} spec.classId   star class id (key of STAR_RAMPS / STAR_CHARACTER)
 * @param {number} spec.seed       deterministic surface seed
 * @param {number} [spec.rotation] rotation in radians
 * @param {number} [spec.time]     animation clock in seconds (the pulse)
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
  const time = spec.time || 0;
  const ramp = STAR_RAMP_RGB[classId] || STAR_RAMP_RGB.yellow_dwarf;
  const ch = STAR_CHARACTER[classId] || STAR_CHARACTER.yellow_dwarf;

  // slow brightness breathing (the pulse), shared across the whole disc
  const pulse = 1 + ch.pulseAmp * Math.sin(time * ch.pulseRate * TWO_PI);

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
      const ang = Math.atan2(dy, dx);
      const o = (py * N + px) * 4;

      // per-angle surface radius - a lumpy limb for the irregular classes
      let rEff = surfaceR;
      if (ch.distort > 0) {
        const wob = fbm(Math.cos(ang) * 2, Math.sin(ang) * 2, seed + 71, 2) - 0.245;
        rEff = surfaceR * (1 + ch.distort * wob * 2);
      }

      if (dist <= rEff) {
        // fake-sphere lon/lat so granulation wraps + rotates
        const nx = dx / rEff;
        const ny = dy / rEff;
        const d2 = Math.min(1, nx * nx + ny * ny);
        const z = Math.sqrt(1 - d2);
        const lon = Math.atan2(nx, z) + rotation;
        const lat = Math.asin(Math.max(-1, Math.min(1, ny)));

        const ld = Math.pow(z, T.LIMB);
        const g = fbm(lon * T.GRAN_FREQ, lat * T.GRAN_FREQ, seed, T.GRAN_OCT);
        let b = ld * (T.GRAN_LO + (1 - T.GRAN_LO) * g);
        const fl = fbm(lon * T.FLARE_FREQ + 19.3, lat * T.FLARE_FREQ - 7.1, seed ^ 0x9e37, 2);
        if (fl > T.FLARE_THRESH) b += T.FLARE_BOOST * ld;
        // surface turbulence - mottled for giants, nil for the smooth classes
        if (ch.irregular > 0) {
          const turb = fbm(lon * T.GRAN_FREQ * 2.3, lat * T.GRAN_FREQ * 2.3, seed + 33, 2) - 0.245;
          b += ch.irregular * turb * ld;
        }
        if (ch.bright > 0) b += ch.bright * Math.pow(z, 4); // blown hot core (tight pinpoint)
        b *= 1 - ch.dim; // overall dimness
        b *= pulse; // the breath
        b = Math.max(0, Math.min(1, b));

        const idx = Math.max(0, Math.min(5, Math.round(b * 5)));
        const c = ramp[idx];
        data[o] = c[0];
        data[o + 1] = c[1];
        data[o + 2] = c[2];
        data[o + 3] = 255;
      } else if (dist <= coronaR) {
        const t = (coronaR - dist) / (coronaR - rEff);
        const streak = fbm(Math.cos(ang) * 3 + 50, Math.sin(ang) * 3 - 30, seed + 5, 2);
        const dens = T.CORONA_DENSITY * t * (0.6 + 0.8 * streak) * (1 - ch.dim * 0.6) * pulse;
        if (dens > 0 && hash2(px, py, seed + 999) < dens) {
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
