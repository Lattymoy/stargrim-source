// ─────────────────────────────────────────────────────────────
// Stargate (built structure, IN TUNING)
//
// The bridge between solar systems. A heavy segmented mechanical ring
// (hull plates, seams, blinking power nodes, lit from the star)
// framing an active portal: a swirling spiral aperture with a dark
// throat, fbm turbulence, a pulsing inner rim glow where the energy
// spills onto the ring. Three energy colorways. stargateConfig is
// pure. See [[Celestial Bodies]].
// ─────────────────────────────────────────────────────────────

import { fbm, randSeed } from './noise.js';
import { STATION_HULL_RGB, STARGATE_ENERGY_RAMP_RGB } from './palette.js';
import { varyTuning } from './vary.js';

/** Stargate look (baseline = center of variation). */
export const STARGATE_TUNING = {
  VARIANCE: 0.4,
  NATIVE: 96,
  RING_OUT: 0.94, // outer ring radius (fraction of native/2)
  RING_IN: 0.6, // inner ring radius (= aperture radius)
  SEGMENTS: 12, // hull plate count
  NODE_EVERY: 3, // power node every N segments
  RIM_W: 0.18, // inner rim-glow width (fraction of ring band)
  RIM_GLOW: 0.85,
  SWIRL_ARMS: 3, // aperture spiral arms
  SWIRL_SPEED: 1.5,
  SPIRAL: 3.0, // spiral tightness
  CORE: 0.16, // dark throat radius (fraction of aperture)
  PULSE: 4, // energy pulse rate
  AMBIENT: 0.18,
  LIGHT_ANGLE: 35,
  ROT_SPEED: 0.4,
};

const STARGATE_VARY = [
  { key: 'SEGMENTS', lo: 8, hi: 18, spread: 0.6, round: true },
  { key: 'RING_IN', lo: 0.5, hi: 0.68, spread: 0.5 },
  { key: 'SWIRL_ARMS', lo: 2, hi: 5, spread: 0.6, round: true },
  { key: 'SPIRAL', lo: 2, hi: 4.5, spread: 0.5 },
];

const ENERGY_KEYS = Object.keys(STARGATE_ENERGY_RAMP_RGB);

function clamp01(v) {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

/**
 * Discrete per-stargate picks (pure, deterministic).
 * @param {number} seed
 * @returns {{ energy: string }}
 */
export function stargateConfig(seed) {
  const energy = ENERGY_KEYS[Math.floor(randSeed(seed, 641) * ENERGY_KEYS.length)];
  return { energy };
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
 * Render a stargate to a native offscreen canvas.
 * @param {object} spec { seed, rotation?, lightAngle?, variant?, tuning? }
 * @returns {{ canvas: HTMLCanvasElement, N: number, surfaceR: number }}
 */
export function renderStargate(spec) {
  const base = spec.tuning || STARGATE_TUNING;
  const seed = spec.seed >>> 0;
  const T = varyTuning(seed, base, STARGATE_VARY);
  const cfg = stargateConfig(seed);
  const energyKey =
    spec.variant != null ? ENERGY_KEYS[spec.variant % ENERGY_KEYS.length] : cfg.energy;
  const energy = STARGATE_ENERGY_RAMP_RGB[energyKey];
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
  const ringOut = half * T.RING_OUT;
  const ringIn = half * T.RING_IN;
  const bandW = Math.max(1, ringOut - ringIn);
  const segs = Math.max(3, Math.round(T.SEGMENTS));
  const la = (spec.lightAngle != null ? spec.lightAngle : T.LIGHT_ANGLE) * (Math.PI / 180);
  const lx = Math.cos(la);
  const ly = Math.sin(la);
  const pulse = 0.6 + 0.4 * Math.sin(rot * T.PULSE);

  for (let py = 0; py < N; py++) {
    for (let px = 0; px < N; px++) {
      const dx = px - cx;
      const dy = py - cy;
      const distC = Math.sqrt(dx * dx + dy * dy);
      const o = (py * N + px) * 4;
      let c = null;
      let a = 0;

      if (distC < ringIn) {
        // Active portal aperture.
        const ar = distC / ringIn; // 0 center .. 1 edge
        const ang = Math.atan2(dy, dx);
        const spin = rot * T.SWIRL_SPEED;
        const arm =
          0.5 +
          0.5 * Math.sin(ang * T.SWIRL_ARMS - Math.log(Math.max(0.05, ar)) * T.SPIRAL + spin * 3);
        const turb = fbm(Math.cos(ang + spin) * 3 + ar * 4, Math.sin(ang + spin) * 3, seed + 5, 3);
        const throat = ar < T.CORE ? ar / T.CORE : 1; // dark center
        let e = throat * (0.45 + 0.55 * arm) * (0.5 + 0.6 * turb) * (1 - ar * 0.25);
        e = clamp01(e * (0.75 + 0.45 * pulse));
        c = energy[Math.max(0, Math.min(5, Math.round(e * 5)))];
        a = 255;
      } else if (distC <= ringOut) {
        const ang = Math.atan2(dy, dx);
        const segF = ((ang + Math.PI) / (Math.PI * 2)) * segs;
        const segI = Math.floor(segF);
        const segFrac = segF - segI;
        const radial = (distC - ringIn) / bandW; // 0 inner .. 1 outer
        // Rounded torus cross-section + star-facing light.
        const cross = Math.sin(radial * Math.PI);
        const facing = Math.max(0, (dx * lx + dy * ly) / (distC || 1));
        let b = T.AMBIENT + (1 - T.AMBIENT) * (0.4 * cross + 0.6 * facing);
        if (segFrac < 0.08 || segFrac > 0.92) b *= 0.45; // plate seam

        // Power node at every Nth segment boundary (blinking).
        const nodeSeg = segI % Math.max(1, Math.round(T.NODE_EVERY)) === 0;
        const nearNode = (segFrac < 0.12 || segFrac > 0.88) && radial > 0.35 && radial < 0.65;
        if (nodeSeg && nearNode && Math.sin(rot * T.PULSE + segI) > 0) {
          c = energy[5];
          a = 255;
        } else if (radial < T.RIM_W) {
          // Inner rim glow (energy spilling onto the ring).
          const rg = (1 - radial / T.RIM_W) * T.RIM_GLOW * pulse;
          const hull = STATION_HULL_RGB[Math.max(0, Math.min(5, Math.round(b * 5)))];
          const eg = energy[Math.max(0, Math.min(5, Math.round((0.4 + rg) * 5)))];
          const t = Math.min(1, rg);
          c = [
            Math.round(hull[0] * (1 - t) + eg[0] * t),
            Math.round(hull[1] * (1 - t) + eg[1] * t),
            Math.round(hull[2] * (1 - t) + eg[2] * t),
          ];
          a = 255;
        } else {
          const edge = distC > ringOut - 1 || distC < ringIn + 1;
          c = edge
            ? STATION_HULL_RGB[0]
            : STATION_HULL_RGB[Math.max(0, Math.min(5, Math.round(b * 5)))];
          a = 255;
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
  return { canvas: _canvas, N, surfaceR: ringOut };
}
