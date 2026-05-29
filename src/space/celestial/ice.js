// ─────────────────────────────────────────────────────────────
// Ice world (celestial body #4, LOCKED 2026-05-29)
//
// Bright high-albedo frozen surface with a dark fracture-line
// network (ridged noise peaks darken into cracks), lit by the
// shared lit-sphere core, with a faint cold atmosphere rim.
// iceSurface is pure (Node-testable). ICE_TUNING below is the LOCKED look. See [[Celestial Bodies]].
// ─────────────────────────────────────────────────────────────

import { fbm } from './noise.js';
import { ICE_RAMP_RGB } from './palette.js';
import { renderLitBody } from './litBody.js';
import { varyTuning } from './vary.js';

/** Ice-world look (shared; variant swaps the ramp). */
export const ICE_TUNING = {
  VARIANCE: 0.6, // 0 = exact baseline; >0 spreads instances by seed
  NATIVE: 56,
  SURFACE: 0.82,
  AMBIENT: 0.08,
  LIGHT_Z: 0.4,
  ALBEDO_LO: 0.58, // high floor: ice stays bright
  ICE_FREQ: 5, // surface variation frequency
  ICE_OCT: 4,
  ICE_CONTRAST: 0.8,
  ICE_BASE: 0.78, // bright base albedo
  CRACK_FREQ: 14, // fracture-network frequency
  CRACK_WIDTH: 0.4, // how wide the crack lines are
  CRACK_DEPTH: 0.4, // how dark the cracks go
  ATMO_THICK: 0.04,
  ATMO_STRENGTH: 0.3,
  LIGHT_ANGLE: 35,
  ROT_SPEED: 0.12,
};

export const ICE_VARIANTS = Object.keys(ICE_RAMP_RGB);

function clamp01(v) {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

/**
 * Pure ice surface sampler -> { mat, tone }. Deterministic.
 * @param {number} lon
 * @param {number} lat
 * @param {number} seed
 * @param {object} T  ICE_TUNING (or an override)
 * @returns {{ mat: number, tone: number }}
 */
export function iceSurface(lon, lat, seed, T) {
  const base = fbm(lon * T.ICE_FREQ, lat * T.ICE_FREQ, seed, T.ICE_OCT);
  let tone = T.ICE_BASE + (base - 0.5) * T.ICE_CONTRAST;

  // Fracture network: ridged noise peaks become dark crack lines.
  const r = fbm(lon * T.CRACK_FREQ, lat * T.CRACK_FREQ, seed + 13, 2);
  const ridge = 1 - Math.abs(2 * r - 1);
  const thr = 1 - T.CRACK_WIDTH;
  if (ridge > thr) tone -= T.CRACK_DEPTH * ((ridge - thr) / T.CRACK_WIDTH);

  return { mat: 0, tone: clamp01(tone) };
}

/**
 * Render an ice world to an offscreen canvas.
 * @param {object} spec { seed, rotation?, lightAngle?, variant?, tuning? }
 * @returns {{ canvas: HTMLCanvasElement, N: number, surfaceR: number }}
 */
export function renderIce(spec) {
  const ICE_VARY = [
    { key: 'CRACK_FREQ', lo: 6, hi: 14, spread: 0.5, round: true },
    { key: 'CRACK_WIDTH', lo: 0.15, hi: 0.45, spread: 0.5 },
    { key: 'CRACK_DEPTH', lo: 0.2, hi: 0.55, spread: 0.5 },
    { key: 'ICE_BASE', lo: 0.68, hi: 0.9, spread: 0.4 },
  ];

  const base = spec.tuning || ICE_TUNING;
  const seed = spec.seed >>> 0;
  const T = varyTuning(seed, base, ICE_VARY);
  const variant = spec.variant != null ? spec.variant : seed % ICE_VARIANTS.length;
  const ramp = ICE_RAMP_RGB[ICE_VARIANTS[variant]];
  return renderLitBody({
    seed,
    rotation: spec.rotation,
    lightAngle: spec.lightAngle,
    tuning: T,
    ramps: [ramp],
    surfaceFn: iceSurface,
    atmosphere: { ramp, strength: T.ATMO_STRENGTH },
  });
}
