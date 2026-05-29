// ─────────────────────────────────────────────────────────────
// Comet (class, IN TUNING)
//
// Emissive head + tails that stream AWAY from the star (the tail
// direction is the mechanic). A tiny icy nucleus (lit on the sun
// side), a glowing coma, a straight narrow bluish ION tail, and a
// broader CURVED gold DUST tail that lags behind. Tails shimmer with
// flowing fbm. cometConfig is pure. See [[Celestial Bodies]].
// ─────────────────────────────────────────────────────────────

import { fbm, randSeed } from './noise.js';
import { COMET_ION_RAMP_RGB, COMET_DUST_RGB, COMET_NUC_RGB } from './palette.js';
import { varyTuning } from './vary.js';

/** Comet look (baseline = center of variation). */
export const COMET_TUNING = {
  VARIANCE: 0.5,
  NATIVE: 96,
  NUC: 0.045, // nucleus radius (fraction of native/2)
  COMA: 0.55, // coma glow intensity
  COMA_R: 0.14, // coma radius (fraction of native/2)
  ION_LEN: 0.9, // ion tail length (fraction of native)
  ION_W: 0.05, // ion tail half-width (fraction of native/2)
  DUST_LEN: 0.62, // dust tail length
  DUST_W: 0.16, // dust tail half-width
  DUST_CURVE: 0.6, // how much the dust tail bends
  SUN_ANGLE: 40, // direction to the star (deg); tails point opposite
  FLOW: 2.2, // tail shimmer flow rate
  ROT_SPEED: 0.6,
};

const COMET_VARY = [
  { key: 'ION_LEN', lo: 0.6, hi: 1.1, spread: 0.6 },
  { key: 'DUST_LEN', lo: 0.4, hi: 0.85, spread: 0.6 },
  { key: 'DUST_CURVE', lo: 0.2, hi: 1.0, spread: 0.6 },
  { key: 'COMA_R', lo: 0.09, hi: 0.2, spread: 0.5 },
  { key: 'ION_W', lo: 0.03, hi: 0.08, spread: 0.5 },
];

const ION_KEYS = Object.keys(COMET_ION_RAMP_RGB);

function clamp01(v) {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

/**
 * Discrete per-comet picks (pure, deterministic).
 * @param {number} seed
 * @returns {{ ion: string, dustSide: number }}
 */
export function cometConfig(seed) {
  const ion = ION_KEYS[Math.floor(randSeed(seed, 611) * ION_KEYS.length)];
  const dustSide = randSeed(seed, 612) < 0.5 ? 1 : -1;
  return { ion, dustSide };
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
 * Render a comet to a native-resolution offscreen canvas.
 * @param {object} spec { seed, rotation?, variant?, tuning? }
 * @returns {{ canvas: HTMLCanvasElement, N: number, surfaceR: number }}
 */
export function renderComet(spec) {
  const base = spec.tuning || COMET_TUNING;
  const seed = spec.seed >>> 0;
  const T = varyTuning(seed, base, COMET_VARY);
  const cfg = cometConfig(seed);
  const ion = spec.variant != null ? ION_KEYS[spec.variant % ION_KEYS.length] : cfg.ion;
  const ionRamp = COMET_ION_RAMP_RGB[ion];
  const rot = spec.rotation || 0;

  const N = Math.max(32, Math.round(T.NATIVE));
  const cctx = ensureCanvas();
  _canvas.width = N;
  _canvas.height = N;
  const img = cctx.createImageData(N, N);
  const data = img.data;

  const half = N / 2;
  const sun = (spec.lightAngle != null ? spec.lightAngle : T.SUN_ANGLE) * (Math.PI / 180);
  const sdx = Math.cos(sun);
  const sdy = Math.sin(sun);
  const ax = -sdx; // anti-sun (tail) direction
  const ay = -sdy;
  const ppx = -ay; // perpendicular
  const ppy = ax;

  // Head sits toward the sun side so the tail has room across the canvas.
  const headX = (N - 1) / 2 + sdx * half * 0.4;
  const headY = (N - 1) / 2 + sdy * half * 0.4;

  const nucR = half * T.NUC;
  const comaR = half * T.COMA_R;
  const ionLen = N * T.ION_LEN;
  const ionW = half * T.ION_W;
  const dustLen = N * T.DUST_LEN;
  const dustW = half * T.DUST_W;

  for (let py = 0; py < N; py++) {
    for (let px = 0; px < N; px++) {
      const dxh = px - headX;
      const dyh = py - headY;
      const distH = Math.sqrt(dxh * dxh + dyh * dyh);
      const along = dxh * ax + dyh * ay; // down-tail distance
      const across = dxh * ppx + dyh * ppy;
      const o = (py * N + px) * 4;

      let r = 0;
      let g = 0;
      let b = 0;
      let a = 0;

      // Nucleus (icy lump, lit on the sun side).
      if (distH <= nucR) {
        const lit = clamp01(0.45 + 0.55 * ((dxh * sdx + dyh * sdy) / nucR));
        const c = COMET_NUC_RGB[Math.max(0, Math.min(5, Math.round(lit * 5)))];
        r = c[0];
        g = c[1];
        b = c[2];
        a = 255;
      } else {
        // Coma glow (slightly stretched down-tail).
        const comaD = Math.sqrt(
          dxh * dxh + dyh * dyh + Math.max(0, along) * 0.4 * Math.max(0, along) * 0.4,
        );
        const coma = T.COMA * Math.exp(-comaD / (comaR * 1.1));

        // Ion tail (straight, narrow, cool).
        let ionB = 0;
        if (along > nucR * 0.4 && along < ionLen && Math.abs(across) < ionW) {
          const spine = 1 - Math.abs(across) / ionW;
          const taper = 1 - along / ionLen;
          const flow = 0.55 + 0.5 * fbm(along * 0.18 - rot * T.FLOW, across * 0.3, seed + 5, 2);
          ionB = clamp01(spine * taper * flow * 1.1);
        }

        // Dust tail (broad, curved, warm).
        let dustB = 0;
        const curveOff = T.DUST_CURVE * half * (Math.max(0, along) / dustLen) ** 2 * cfg.dustSide;
        const dW = dustW * (0.4 + (0.8 * Math.max(0, along)) / dustLen);
        if (along > nucR * 0.4 && along < dustLen && Math.abs(across - curveOff) < dW) {
          const spine = 1 - Math.abs(across - curveOff) / dW;
          const taper = 1 - along / dustLen;
          const flow =
            0.5 + 0.5 * fbm(along * 0.12 - rot * T.FLOW * 0.6, across * 0.2 + 9, seed + 8, 2);
          dustB = clamp01(spine * taper * flow * 0.9);
        }

        const ionTot = clamp01(coma + ionB);
        if (ionTot > dustB) {
          const c = ionRamp[Math.max(0, Math.min(5, Math.round(ionTot * 5)))];
          r = c[0];
          g = c[1];
          b = c[2];
          a = Math.min(255, Math.round(ionTot * 255));
        } else if (dustB > 0.05) {
          const c = COMET_DUST_RGB[Math.max(0, Math.min(5, Math.round(dustB * 5)))];
          r = c[0];
          g = c[1];
          b = c[2];
          a = Math.min(255, Math.round(dustB * 255));
        }
      }

      data[o] = r;
      data[o + 1] = g;
      data[o + 2] = b;
      data[o + 3] = a;
    }
  }

  cctx.putImageData(img, 0, 0);
  return { canvas: _canvas, N, surfaceR: comaR };
}
