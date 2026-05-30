// ─────────────────────────────────────────────────────────────
// Star (celestial body #1, re-opened 2026-05-30 for the 3-state redesign)
//
// Emissive pixel-art disc on a fake-sphere lon/lat: limb darkening +
// fbm granulation + flares + a dithered pixel corona, scrolling as it
// rotates. Deterministic from seed + state + time.
//
// ONE baseline colour ramp. The three STATES (overactive / active /
// dying) differ by BEHAVIOUR, not hue - that reads danger far more
// honestly than colour. The corona has its own clock (independent of
// spin): Active breathes slow and even, Overactive thrashes, Dying
// barely stirs and comes apart in broken arcs. Per-state knobs live in
// STAR_STATES; features layer on one at a time (corona, flares,
// sunspots, dying pulse, OA streaks).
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

/** Shared surface look. The 3 states bend away from this baseline. */
export const STAR_TUNING = {
  VARIANCE: 0.6, // 0 = exact baseline; >0 spreads instances by seed
  NATIVE: 56, // native render diameter (px)
  SURFACE: 0.72, // surface disc radius as fraction of native/2
  LIMB: 0.55, // limb darkening exponent
  GRAN_FREQ: 5.5, // granulation noise frequency
  GRAN_OCT: 3, // granulation octaves
  GRAN_LO: 0.62, // granulation brightness floor
  FLARE_FREQ: 4.0, // surface flare noise frequency
  FLARE_THRESH: 0.74, // higher = sparser surface flares
  FLARE_BOOST: 0.35, // brightness add at a surface flare
  CORONA: 0.98, // baseline corona outer radius (fraction of native/2)
  CORONA_DENSITY: 0.5, // baseline dithered corona density
  ROT_SPEED: 0.22, // rotation rad/s (scene-driven)
};

// ── The three states ──
// Behaviour-only differentiators. Each knob is read by renderStar; knobs
// for features not yet built are present so the shape stays stable as we
// layer them in. Tuned with Mac on-device, not locked.
export const STAR_STATES = {
  // Too much: oversized corona that thrashes (no calm breath), churns
  // fast, edge writhing. (Flares / streaks / blown core land next.)
  overactive: {
    rotMul: 1.3,
    coronaReach: 1.14,
    coronaDensity: 0.85,
    coronaBreathAmp: 0.0,
    coronaBreathRate: 0.0,
    coronaDrift: 2.6, // angular churn speed
    coronaWrithe: 0.55, // per-angle radius wobble (thrash)
    coronaBroken: 0,
    arcThresh: 0,
  },
  // Prime: slow, even corona breath. The reference the others bend from.
  active: {
    rotMul: 1.0,
    coronaReach: 0.98,
    coronaDensity: 0.5,
    coronaBreathAmp: 0.1,
    coronaBreathRate: 0.55,
    coronaDrift: 0.22,
    coronaWrithe: 0.0,
    coronaBroken: 0,
    arcThresh: 0,
  },
  // Going out: corona nearly gone, what's left is a couple of ragged arcs
  // clinging to one side, faint and barely stirring. (Pulse / sunspots /
  // rim-cool land next; the pulse will let the arcs wink out at the trough.)
  dying: {
    rotMul: 0.6,
    coronaReach: 0.84,
    coronaDensity: 0.16,
    coronaBreathAmp: 0.05,
    coronaBreathRate: 0.18,
    coronaDrift: 0.08,
    coronaWrithe: 0.0,
    coronaBroken: 1,
    arcThresh: 0.3, // only fbm-arcs above this survive (fbm tops out ~0.46)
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
 * @param {string} spec.classId   star STATE id (key of STAR_STATES)
 * @param {number} spec.seed       deterministic surface seed
 * @param {number} [spec.rotation] rotation in radians
 * @param {number} [spec.time]     animation clock in seconds (corona/pulse)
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
  const seed = spec.seed >>> 0;
  const T = varyTuning(seed, base, STAR_VARY);
  const S = STAR_STATES[spec.classId] || STAR_STATES.active;
  const time = spec.time || 0;
  const rotation = (spec.rotation || 0) * S.rotMul;
  const ramp = STAR_RAMP_RGB;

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

  // Corona's own clock: slow even breath (active), or none (overactive
  // thrashes instead), or a faint stir (dying).
  const breath = 1 + S.coronaBreathAmp * Math.sin(time * S.coronaBreathRate * TWO_PI);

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
        continue;
      }

      // ── animated corona ──
      const ang = Math.atan2(dy, dx);
      // per-angle outer reach: breath (active) + thrash writhe (overactive)
      let reach = S.coronaReach * breath;
      if (S.coronaWrithe > 0) {
        const w = fbm(Math.cos(ang) * 4, Math.sin(ang) * 4 + time * S.coronaDrift, seed + 13, 2);
        reach *= 1 + S.coronaWrithe * (w - 0.245); // fbm mean ~0.245
      }
      const coronaR = half * Math.max(T.SURFACE + 0.02, reach);

      if (dist <= coronaR) {
        const t = (coronaR - dist) / (coronaR - surfaceR);
        // angular streaking drifts on the corona clock (independent of spin)
        const streak = fbm(
          Math.cos(ang) * 3 + 50 + time * S.coronaDrift,
          Math.sin(ang) * 3 - 30,
          seed + 5,
          2,
        );
        let dens = S.coronaDensity * t * (0.6 + 0.8 * streak) * breath;
        // dying: only a couple of ragged arcs survive
        if (S.coronaBroken) {
          const arc = fbm(Math.cos(ang) * 1.5, Math.sin(ang) * 1.5, seed + 7, 2);
          if (arc < S.arcThresh) dens = 0;
        }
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
