// ─────────────────────────────────────────────────────────────
// Gas giant (celestial body #2, LOCKED 2026-05-29)
//
// First star-LIT body: latitude bands warped by turbulence, fine
// detail, and a seeded storm oval, all lit by the shared lit-sphere
// core (renderLitBody). gasSurface is pure (Node-testable); the
// render wrapper picks a ramp variant by seed and adds an atmosphere
// rim. GAS_TUNING below is the LOCKED look. See [[Celestial Bodies]].
// ─────────────────────────────────────────────────────────────

import { fbm, hashSeed } from './noise.js';
import { GAS_RAMP_RGB } from './palette.js';
import { renderLitBody } from './litBody.js';
import { ringConfig, renderRings } from './rings.js';
import { varyTuning } from './vary.js';

/** Gas-giant look (shared across variants; variant swaps the ramp). */
export const GAS_TUNING = {
  VARIANCE: 0.6, // 0 = exact baseline; >0 spreads instances by seed
  RING_CHANCE: 0.45, // probability this gas giant has a ring system
  NATIVE: 56,
  SURFACE: 0.84,
  AMBIENT: 0.06,
  LIGHT_Z: 0.35,
  ALBEDO_LO: 0.42,
  BAND_FREQ: 9, // latitude band count
  BAND_WARP: 0.5, // turbulence warp of band edges
  TURB_FREQ: 5, // band-warp noise frequency
  DETAIL_FREQ: 8, // fine surface detail frequency
  DETAIL_AMP: 0.16, // fine detail amplitude
  STORM_W: 0.7, // storm oval half-width (lon radians)
  STORM_H: 0.32, // storm oval half-height (lat radians)
  STORM_STRENGTH: 0.9,
  ATMO_THICK: 0.05,
  ATMO_STRENGTH: 0.5,
  LIGHT_ANGLE: 35, // star direction on the disc (deg); scene overrides in flight
  ROT_SPEED: 0.15,
};

export const GAS_VARIANTS = Object.keys(GAS_RAMP_RGB);

function clamp01(v) {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}
function lerp(a, b, t) {
  return a + (b - a) * t;
}

/**
 * Pure gas-giant surface sampler -> { mat, tone }. Deterministic.
 * @param {number} lon
 * @param {number} lat
 * @param {number} seed
 * @param {object} T  GAS_TUNING (or an override)
 * @returns {{ mat: number, tone: number }}
 */
export function gasSurface(lon, lat, seed, T) {
  const warp = (fbm(lon * T.TURB_FREQ, lat * T.TURB_FREQ * 2, seed + 11, 2) - 0.5) * T.BAND_WARP;
  const band = 0.5 + 0.5 * Math.sin((lat + warp) * T.BAND_FREQ);
  const turb = (fbm(lon * T.DETAIL_FREQ, lat * T.DETAIL_FREQ, seed + 3, 3) - 0.5) * T.DETAIL_AMP;
  let tone = clamp01(band * 0.7 + 0.18 + turb);

  // Seeded storm oval (a Great-Red-Spot-style feature).
  const stormLat = (hashSeed(seed, 1) - 0.5) * 1.1;
  const stormLon = (hashSeed(seed, 2) * 2 - 1) * Math.PI;
  let dlon = lon - stormLon;
  dlon = ((dlon + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
  const dlat = lat - stormLat;
  const ex = dlon / T.STORM_W;
  const ey = dlat / T.STORM_H;
  const sd = ex * ex + ey * ey;
  if (sd < 1) {
    const swirl = fbm(dlon * 6 + 5, dlat * 6 - 2, seed + 7, 2);
    tone = clamp01(lerp(tone, 0.88 + swirl * 0.12, (1 - sd) * T.STORM_STRENGTH));
  }
  return { mat: 0, tone };
}

/**
 * Render a gas giant body to an offscreen canvas.
 * @param {object} spec { seed, rotation?, lightAngle?, variant?, tuning? }
 * @returns {{ canvas: HTMLCanvasElement, N: number, surfaceR: number }}
 */
export function renderGasGiant(spec) {
  const GAS_VARY = [
    { key: 'BAND_FREQ', lo: 5, hi: 16, spread: 0.6, round: true },
    { key: 'BAND_WARP', lo: 0.2, hi: 0.9, spread: 0.5 },
    { key: 'STORM_STRENGTH', lo: 0, hi: 1, spread: 0.7 },
    { key: 'STORM_W', lo: 0.3, hi: 1.1, spread: 0.5 },
    { key: 'DETAIL_AMP', lo: 0.08, hi: 0.28, spread: 0.5 },
  ];

  const base = spec.tuning || GAS_TUNING;
  const seed = spec.seed >>> 0;
  const T = varyTuning(seed, base, GAS_VARY);
  const variant = spec.variant != null ? spec.variant : seed % GAS_VARIANTS.length;
  const ramp = GAS_RAMP_RGB[GAS_VARIANTS[variant]];
  const res = renderLitBody({
    seed,
    rotation: spec.rotation,
    lightAngle: spec.lightAngle,
    tuning: T,
    ramps: [ramp],
    surfaceFn: gasSurface,
    atmosphere: { ramp, strength: T.ATMO_STRENGTH },
  });
  const rc = ringConfig(seed, T.RING_CHANCE);
  if (rc.present) {
    const lightAngle = spec.lightAngle != null ? spec.lightAngle : T.LIGHT_ANGLE;
    return renderRings(res, { seed, lightAngle }, rc);
  }
  return res;
}
