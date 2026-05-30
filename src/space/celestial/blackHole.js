// ─────────────────────────────────────────────────────────────
// Black hole (exotic class, IN TUNING) - deep pass
//
// Emissive, no external light. Per pixel:
//   - event-horizon shadow (opaque, occludes what's behind),
//   - photon ring: brilliant, brighter on the Doppler-approaching
//     side, shimmering with rotation,
//   - accretion disk: tilted ellipse with a white-hot inner edge,
//     spiral filaments, fbm turbulence, KEPLERIAN differential
//     rotation (inner swirls faster), and Doppler that shifts both
//     brightness AND color (approaching side bluer/hotter),
//   - lensed secondary image: the disk's far side bent into arcs
//     over the top and under the bottom of the shadow.
// Front disk (dy>0) draws over the shadow; back disk + lensed image
// show beyond the silhouette. blackHoleConfig is pure. See
// [[Celestial Bodies]].
// ─────────────────────────────────────────────────────────────

import { fbm, randSeed } from './noise.js';
import { BH_DISK_RAMP_RGB } from './palette.js';
import { varyTuning } from './vary.js';

/** Black-hole look (baseline = center of variation). */
export const BLACKHOLE_TUNING = {
  VARIANCE: 0.5,
  NATIVE: 96,
  SHADOW: 0.3, // event-horizon radius (fraction of native/2)
  TILT: 0.32, // disk foreshorten (low = edge-on, high = face-on)
  DISK_IN: 1.12, // inner disk radius (shadow radii)
  DISK_OUT: 2.7, // outer disk radius
  PHOTON: 0.045, // photon-ring thickness (fraction of native/2)
  DOPPLER: 0.7, // approaching-side brightening
  SWIRL: 1.0, // rotation rate factor
  SPIRAL: 2.6, // spiral-filament tightness
  INNER: 1.0, // hot inner-edge boost
  LENS: 0.9, // lensed secondary-image strength
  ROT_SPEED: 0.6,
};

const BH_VARY = [
  { key: 'SHADOW', lo: 0.24, hi: 0.38, spread: 0.5 },
  { key: 'TILT', lo: 0.14, hi: 0.6, spread: 0.7 },
  { key: 'DISK_OUT', lo: 2.2, hi: 3.1, spread: 0.5 },
  { key: 'DOPPLER', lo: 0.4, hi: 0.95, spread: 0.6 },
  { key: 'SPIRAL', lo: 1.2, hi: 4.0, spread: 0.6 },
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
  const dWidth = Math.max(1, diskOut - diskIn);

  // Disk emission at disk-plane radius rp / angle ang. Returns brightness.
  function diskEmission(rp, ang, mat) {
    const tr = (rp - diskIn) / dWidth; // 0 inner .. 1 outer
    if (tr < -0.05 || tr > 1) return 0;
    // hot inner edge + outward falloff
    const radial = Math.pow(clamp01(1 - tr), 0.7) * (0.55 + T.INNER * 0.5 * Math.exp(-tr * 3.5));
    // Keplerian differential rotation (inner spins faster).
    const kep = rot * T.SWIRL * Math.pow(diskIn / Math.max(diskIn, rp), 1.5) * 4;
    // logarithmic spiral filaments
    const spiral = 0.78 + 0.22 * Math.sin(ang * 2 - Math.log(Math.max(0.5, rp)) * T.SPIRAL + kep);
    // fine granular plasma (two scales) to match the surface fidelity bar
    const turb = fbm(Math.cos(ang + kep) * 6 + tr * 9, Math.sin(ang + kep) * 6 + mat, seed + 11, 4);
    const fine = fbm(Math.cos(ang + kep) * 14, Math.sin(ang + kep) * 14 + tr * 18, seed + 41, 2);
    const tex = clamp01((turb - 0.05) * 2.3) * 0.7 + clamp01((fine - 0.05) * 2.3) * 0.3;
    return radial * (0.35 + 0.85 * tex) * spiral;
  }

  for (let py = 0; py < N; py++) {
    for (let px = 0; px < N; px++) {
      const dx = px - cx;
      const dy = py - cy;
      const distC = Math.sqrt(dx * dx + dy * dy);
      const o = (py * N + px) * 4;

      const rp = Math.sqrt(dx * dx + (dy / tilt) * (dy / tilt));
      const ang = Math.atan2(dy / tilt, dx);
      const inBand = rp >= diskIn - 0.5 && rp <= diskOut;
      const front = dy > 0;
      // Doppler from horizontal velocity component.
      const dnorm = Math.max(-1, Math.min(1, dx / diskOut)) * cfg.dopplerSign;

      let c = null;
      let a = 0;

      const writeDisk = (bRaw, dim) => {
        let b = bRaw * (1 + T.DOPPLER * dnorm); // approaching side brighter (smooth, no seam)
        if (dim) b *= 0.6;
        const idx = Math.round(clamp01(b) * 5);
        c = ramp[Math.max(0, Math.min(5, idx))];
        a = 255;
      };

      // 1) photon ring: a thin brilliant ring hugging the shadow, complete all the
      // way around, brighter on the approaching side - drawn in front of the disk.
      if (distC > shadowR - 0.5 && distC <= shadowR + photonW) {
        const rAng = Math.atan2(dy, dx);
        const rd = Math.cos(rAng) * cfg.dopplerSign;
        const shimmer = 0.9 + 0.1 * Math.sin(rAng * 10 + rot * 4);
        const pb = clamp01((0.8 + 0.45 * rd * T.DOPPLER) * shimmer);
        c = pb > 0.72 ? [255, 252, 240] : ramp[5];
        a = 255;
      }

      // 2) event-horizon shadow
      if (!c && distC <= shadowR) {
        c = [4, 4, 8];
        a = 255;
      }

      // 3) front disk (dy > 0)
      if (!c && front && inBand) {
        const b = diskEmission(rp, ang, 0);
        if (b > 0.05) writeDisk(b, false);
      }

      // 4) back disk + lensed secondary image beyond the silhouette
      if (!c) {
        let b = 0;
        let dim = true;
        if (inBand) b = diskEmission(rp, ang, 0);
        const lt = (distC - shadowR) / Math.max(1, shadowR * 1.1);
        if (lt >= 0 && lt < 1) {
          const verticality = Math.abs(dy) / (distC + 0.001);
          const lAng = Math.atan2(dy, dx);
          const lkep = rot * T.SWIRL * 1.4;
          const lturb =
            0.5 + 0.5 * fbm(Math.cos(lAng + lkep) * 5, Math.sin(lAng + lkep) * 5, seed + 23, 3);
          const lb = T.LENS * Math.pow(1 - lt, 1.2) * (0.45 + 0.55 * lturb) * verticality;
          if (lb > b) {
            b = lb;
            dim = false;
          }
        }
        if (b > 0.06) writeDisk(b, dim);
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
