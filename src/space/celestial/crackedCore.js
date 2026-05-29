// ─────────────────────────────────────────────────────────────
// Cracked core planet (POI, IN TUNING)
//
// A world split open. A dark lit crust (scorched-crust ramp) fractured
// by a branching ridged-noise fissure network, with molten core light
// (lava ramp, emissive) bleeding up through the cracks - hottest at
// crack centers, shimmering. Optional blown-open breach exposes the
// glowing core directly with a cooling rim. crackedConfig is pure.
// See [[Celestial Bodies]].
// ─────────────────────────────────────────────────────────────

import { fbm, randSeed } from './noise.js';
import { SCORCHED_CRUST_RGB, LAVA_RAMP_RGB } from './palette.js';
import { varyTuning } from './vary.js';

/** Cracked-core look (baseline = center of variation). */
export const CRACKED_TUNING = {
  VARIANCE: 0.5,
  NATIVE: 96,
  CRACK_FREQ: 6,
  CRACK_THRESH: 0.72, // ridged value above which a crack glows
  CRACK_GLOW: 1.0, // core-glow intensity in cracks
  CRUST_DARK: 1.0, // crust darkness multiplier
  BREACH_CHANCE: 0.5, // odds of a blown-open exposed-core breach
  BREACH_R: 0.7, // breach angular radius (radians)
  PULSE: 3,
  FLOW: 1.5,
  AMBIENT: 0.05,
  LIGHT_Z: 0.45,
  LIGHT_ANGLE: 35,
  ROT_SPEED: 0.25,
};

const CRACKED_VARY = [
  { key: 'CRACK_FREQ', lo: 4, hi: 9, spread: 0.5 },
  { key: 'CRACK_THRESH', lo: 0.62, hi: 0.8, spread: 0.4 },
  { key: 'BREACH_R', lo: 0.45, hi: 0.95, spread: 0.5 },
];

const CORE_KEYS = Object.keys(LAVA_RAMP_RGB);

function clamp01(v) {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}
function smooth(e0, e1, x) {
  const t = clamp01((x - e0) / (e1 - e0));
  return t * t * (3 - 2 * t);
}

/**
 * Discrete per-planet picks (pure, deterministic).
 * @param {number} seed
 * @returns {{ core: string, hasBreach: boolean, blon: number, blat: number }}
 */
export function crackedConfig(seed, breachChance = 0.5) {
  const core = CORE_KEYS[Math.floor(randSeed(seed, 661) * CORE_KEYS.length)];
  const hasBreach = randSeed(seed, 662) < breachChance;
  const blon = randSeed(seed, 663) * Math.PI * 2 - Math.PI;
  const blat = (randSeed(seed, 664) - 0.5) * Math.PI * 0.8;
  return { core, hasBreach, blon, blat };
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
 * Render a cracked-core planet to a native offscreen canvas.
 * @param {object} spec { seed, rotation?, lightAngle?, variant?, tuning? }
 * @returns {{ canvas: HTMLCanvasElement, N: number, surfaceR: number }}
 */
export function renderCrackedCore(spec) {
  const base = spec.tuning || CRACKED_TUNING;
  const seed = spec.seed >>> 0;
  const T = varyTuning(seed, base, CRACKED_VARY);
  const cfg = crackedConfig(seed, T.BREACH_CHANCE);
  const coreKey = spec.variant != null ? CORE_KEYS[spec.variant % CORE_KEYS.length] : cfg.core;
  const lava = LAVA_RAMP_RGB[coreKey];
  const rot = spec.rotation || 0;

  const N = Math.max(32, Math.round(T.NATIVE));
  const cctx = ensureCanvas();
  _canvas.width = N;
  _canvas.height = N;
  const img = cctx.createImageData(N, N);
  const data = img.data;

  const cx = (N - 1) / 2;
  const cy = (N - 1) / 2;
  const surfaceR = (N / 2) * 0.94;
  const la = (spec.lightAngle != null ? spec.lightAngle : T.LIGHT_ANGLE) * (Math.PI / 180);
  let lx = Math.cos(la);
  let ly = Math.sin(la);
  let lz = T.LIGHT_Z;
  const ll = Math.hypot(lx, ly, lz) || 1;
  lx /= ll;
  ly /= ll;
  lz /= ll;
  const F = T.CRACK_FREQ;

  for (let py = 0; py < N; py++) {
    for (let px = 0; px < N; px++) {
      const o = (py * N + px) * 4;
      const nx = (px - cx) / surfaceR;
      const ny = (py - cy) / surfaceR;
      const d2 = nx * nx + ny * ny;
      if (d2 > 1) {
        data[o + 3] = 0;
        continue;
      }
      const zn = Math.sqrt(1 - d2);
      const diffuse = Math.max(0, nx * lx + ny * ly + zn * lz);
      const shade = (T.AMBIENT + (1 - T.AMBIENT) * diffuse) / T.CRUST_DARK;
      const lon = Math.atan2(nx, zn) + rot;
      const lat = Math.asin(Math.max(-1, Math.min(1, ny)));

      let c;
      // Exposed-core breach?
      let inBreach = false;
      if (cfg.hasBreach) {
        const ca =
          Math.sin(lat) * Math.sin(cfg.blat) +
          Math.cos(lat) * Math.cos(cfg.blat) * Math.cos(lon - cfg.blon);
        const ang = Math.acos(Math.max(-1, Math.min(1, ca)));
        if (ang < T.BREACH_R) {
          inBreach = true;
          const flick = 0.85 + 0.15 * fbm(lon * 6 - rot * T.FLOW, lat * 6, seed + 9, 2);
          if (ang > T.BREACH_R * 0.82) {
            c = SCORCHED_CRUST_RGB[1]; // cooling crust rim
          } else {
            const coreB = clamp01((1 - (ang / T.BREACH_R) * 0.6) * flick);
            c = lava[Math.max(0, Math.min(5, Math.round(coreB * 5)))];
          }
        }
      }

      if (!inBreach) {
        const r1 = 1 - Math.abs(2 * fbm(lon * F, lat * F, seed + 1, 4) - 1);
        const r2 = 1 - Math.abs(2 * fbm(lon * F * 2.1, lat * F * 2.1, seed + 2, 3) - 1);
        const ridged = Math.max(r1, r2 * 0.85);
        const crack = smooth(T.CRACK_THRESH, T.CRACK_THRESH + 0.16, ridged);
        const crust = SCORCHED_CRUST_RGB[Math.max(0, Math.min(5, Math.round(clamp01(shade) * 5)))];
        if (crack > 0.02) {
          const flick = 0.8 + 0.2 * fbm(lon * 6 - rot * T.FLOW, lat * 6, seed + 9, 2);
          const pulse = 0.88 + 0.12 * Math.sin(rot * T.PULSE + lon * 4);
          const glow = clamp01(crack * T.CRACK_GLOW * flick * pulse);
          const lc = lava[Math.max(0, Math.min(5, Math.round(glow * 5)))];
          const t = Math.min(1, crack * 1.3);
          c = [
            Math.round(crust[0] * (1 - t) + lc[0] * t),
            Math.round(crust[1] * (1 - t) + lc[1] * t),
            Math.round(crust[2] * (1 - t) + lc[2] * t),
          ];
        } else {
          c = crust;
        }
      }

      data[o] = c[0];
      data[o + 1] = c[1];
      data[o + 2] = c[2];
      data[o + 3] = 255;
    }
  }

  cctx.putImageData(img, 0, 0);
  return { canvas: _canvas, N, surfaceR };
}
