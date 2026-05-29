// ─────────────────────────────────────────────────────────────
// Black hole (exotic class, IN TUNING)
//
// Emissive, no external light. Composited per pixel:
//   - event-horizon shadow (opaque black disc, occludes everything
//     behind it),
//   - photon ring: a brilliant near-white ring hugging the shadow,
//   - accretion disk: a tilted (foreshortened) ellipse with a hot
//     radial profile, swirling turbulence (rotates), and Doppler
//     beaming (the approaching side brightens),
//   - lensed halo: the disk's light bent up and over, an arc glowing
//     above (and below) the shadow.
// Front half of the disk (dy>0) draws over the shadow; the back half
// shows beyond the silhouette. blackHoleConfig is pure. Browser
// render. See [[Celestial Bodies]].
// ─────────────────────────────────────────────────────────────

import { fbm, randSeed } from './noise.js';
import { BH_DISK_RAMP_RGB } from './palette.js';
import { varyTuning } from './vary.js';

/** Black-hole look (baseline = center of variation). */
export const BLACKHOLE_TUNING = {
  VARIANCE: 0.5,
  NATIVE: 96,
  SHADOW: 0.32, // event-horizon radius (fraction of native/2)
  TILT: 0.34, // disk foreshorten (low = edge-on, high = face-on)
  DISK_IN: 1.15, // inner disk radius (shadow radii)
  DISK_OUT: 2.55, // outer disk radius
  PHOTON: 0.05, // photon-ring thickness (fraction of native/2)
  DOPPLER: 0.6, // approaching-side brightening
  SWIRL: 1.0, // turbulence rotation rate factor
  HALO: 0.85, // lensed over-top arc strength
  ROT_SPEED: 0.5,
};

const BH_VARY = [
  { key: 'SHADOW', lo: 0.24, hi: 0.4, spread: 0.5 },
  { key: 'TILT', lo: 0.16, hi: 0.62, spread: 0.7 },
  { key: 'DISK_OUT', lo: 2.1, hi: 3.0, spread: 0.5 },
  { key: 'DOPPLER', lo: 0.3, hi: 0.85, spread: 0.6 },
];

const BH_STYLES = Object.keys(BH_DISK_RAMP_RGB);

function clamp01(v) {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

/**
 * Discrete per-black-hole picks (pure, deterministic).
 * @param {number} seed
 * @returns {{ style: string, dopplerSign: number }}
 */
export function blackHoleConfig(seed) {
  const style = BH_STYLES[Math.floor(randSeed(seed, 511) * BH_STYLES.length)];
  const dopplerSign = randSeed(seed, 512) < 0.5 ? 1 : -1;
  return { style, dopplerSign };
}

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
 * Render a black hole to a native-resolution offscreen canvas.
 * @param {object} spec { seed, rotation?, variant?, tuning? }
 * @returns {{ canvas: HTMLCanvasElement, N: number, surfaceR: number }}
 */
export function renderBlackHole(spec) {
  const base = spec.tuning || BLACKHOLE_TUNING;
  const seed = spec.seed >>> 0;
  const T = varyTuning(seed, base, BH_VARY);
  const cfg = blackHoleConfig(seed);
  const style = spec.variant != null ? BH_STYLES[spec.variant % BH_STYLES.length] : cfg.style;
  const ramp = BH_DISK_RAMP_RGB[style];
  const rot = spec.rotation || 0;

  const N = Math.max(32, Math.round(T.NATIVE));
  const cctx = ensureCanvas();
  _canvas.width = N;
  _canvas.height = N;
  const img = cctx.createImageData(N, N);
  const data = img.data;

  const cx = (N - 1) / 2;
  const cy = (N - 1) / 2;
  const half = N / 2;
  const shadowR = half * T.SHADOW;
  const tilt = Math.max(0.1, T.TILT);
  const diskIn = T.DISK_IN * shadowR;
  const diskOut = Math.min(half - 1, T.DISK_OUT * shadowR);
  const photonW = Math.max(1, T.PHOTON * half);

  function diskBright(dx, dy, rp, ang, dim) {
    const rr = 1 - (rp - diskIn) / (diskOut - diskIn);
    const sw = rot * T.SWIRL;
    const turb =
      0.62 + 0.6 * fbm(Math.cos(ang + sw) * 3 + rp * 0.15, Math.sin(ang + sw) * 3, seed + 11, 3);
    const dopp = 1 + T.DOPPLER * cfg.dopplerSign * Math.max(-1, Math.min(1, dx / diskOut));
    let b = Math.pow(Math.max(0, rr), 0.6) * turb * dopp;
    if (dim) b *= 0.62;
    return clamp01(b);
  }

  for (let py = 0; py < N; py++) {
    for (let px = 0; px < N; px++) {
      const dx = px - cx;
      const dy = py - cy;
      const distC = Math.sqrt(dx * dx + dy * dy);
      const o = (py * N + px) * 4;

      const rp = Math.sqrt(dx * dx + (dy / tilt) * (dy / tilt));
      const ang = Math.atan2(dy / tilt, dx);
      const inBand = rp >= diskIn && rp <= diskOut;
      const front = dy > 0;

      let c = null;
      let a = 0;
      if (front && inBand) {
        const b = diskBright(dx, dy, rp, ang, false);
        c = ramp[Math.round(b * 5)];
        a = 255;
      } else if (distC <= shadowR) {
        c = [4, 4, 8]; // event horizon
        a = 255;
      } else if (distC <= shadowR + photonW) {
        c = [255, 250, 235]; // photon ring
        a = 255;
      } else if (inBand) {
        const b = diskBright(dx, dy, rp, ang, true); // back half (dimmer)
        c = ramp[Math.round(b * 5)];
        a = 255;
      } else {
        // Lensed halo arc, strongest just above the shadow.
        const hd = (distC - shadowR) / (shadowR * 0.85);
        if (hd < 1) {
          const topw = Math.max(0, -dy / (distC + 0.001));
          const hb = T.HALO * (1 - hd) * (0.32 + 0.68 * topw);
          if (hb > 0.08) {
            c = ramp[Math.max(0, Math.min(5, Math.round(hb * 5)))];
            a = Math.min(255, Math.round(hb * 255));
          }
        }
      }

      if (c) {
        data[o] = c[0];
        data[o + 1] = c[1];
        data[o + 2] = c[2];
        data[o + 3] = a;
      } else {
        data[o + 3] = 0;
      }
    }
  }

  cctx.putImageData(img, 0, 0);
  return { canvas: _canvas, N, surfaceR: shadowR };
}
