// ─────────────────────────────────────────────────────────────
// Rocky body - barren planets + moons (LOCKED 2026-05-29)
//
// Airless cratered rock, lit by the shared lit-sphere core. The
// surface is rocky fbm mottling plus seeded craters (dark floor +
// bright rim). No atmosphere, so the limb stays crisp (the N.L
// limb darkening is the whole edge). rockSurface is pure
// (Node-testable). See [[Celestial Bodies]].
// ─────────────────────────────────────────────────────────────

import { fbm, hashSeed } from './noise.js';
import { ROCK_RAMP_RGB } from './palette.js';
import { renderLitBody } from './litBody.js';
import { varyTuning } from './vary.js';

/** Rocky body look (shared; variant swaps the ramp). */
export const ROCK_TUNING = {
  VARIANCE: 0.6, // 0 = exact baseline; >0 spreads instances by seed
  NATIVE: 56,
  SURFACE: 0.82,
  AMBIENT: 0.05,
  LIGHT_Z: 0.4,
  ALBEDO_LO: 0.4,
  ROCK_FREQ: 6, // surface mottling frequency
  ROCK_OCT: 3,
  ROCK_CONTRAST: 0.5, // mottling contrast
  ROCK_BASE: 0.5, // base albedo
  CRATER_COUNT: 14,
  CRATER_MIN: 0.12, // crater radius range (lat/lon radians)
  CRATER_MAX: 0.4,
  CRATER_DEPTH: 0.4, // floor darkening
  CRATER_RIM: 0.3, // rim brightening
  LIGHT_ANGLE: 35,
  ROT_SPEED: 0.1,
};

export const ROCK_VARIANTS = Object.keys(ROCK_RAMP_RGB);

function clamp01(v) {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

/**
 * Pure rocky surface sampler -> { mat, tone }. Deterministic.
 * @param {number} lon
 * @param {number} lat
 * @param {number} seed
 * @param {object} T  ROCK_TUNING (or an override)
 * @returns {{ mat: number, tone: number }}
 */
export function rockSurface(lon, lat, seed, T) {
  const base = fbm(lon * T.ROCK_FREQ, lat * T.ROCK_FREQ, seed, T.ROCK_OCT);
  let tone = T.ROCK_BASE + (base - 0.5) * T.ROCK_CONTRAST;

  const cosLat = Math.cos(lat);
  const n = Math.round(T.CRATER_COUNT);
  for (let i = 0; i < n; i++) {
    const cLon = (hashSeed(seed, i * 3 + 10) * 2 - 1) * Math.PI;
    const cLat = (hashSeed(seed, i * 3 + 11) - 0.5) * Math.PI * 0.9;
    const cR = T.CRATER_MIN + hashSeed(seed, i * 3 + 12) * (T.CRATER_MAX - T.CRATER_MIN);
    let dlon = lon - cLon;
    dlon = ((dlon + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
    const dx = dlon * cosLat;
    const dy = lat - cLat;
    const d = Math.sqrt(dx * dx + dy * dy) / cR;
    if (d < 1) {
      if (d < 0.72) {
        tone -= T.CRATER_DEPTH * (1 - d / 0.72) * 0.8; // floor shadow
      } else {
        tone += T.CRATER_RIM * (1 - (d - 0.72) / 0.28); // bright rim
      }
    }
  }
  return { mat: 0, tone: clamp01(tone) };
}

/**
 * Render a rocky body (barren planet or moon) to an offscreen canvas.
 * @param {object} spec { seed, rotation?, lightAngle?, variant?, tuning? }
 * @returns {{ canvas: HTMLCanvasElement, N: number, surfaceR: number }}
 */
export function renderRock(spec) {
  const ROCK_VARY = [
    { key: 'CRATER_COUNT', lo: 4, hi: 26, spread: 0.6, round: true },
    { key: 'ROCK_CONTRAST', lo: 0.3, hi: 0.9, spread: 0.5 },
    { key: 'CRATER_DEPTH', lo: 0.2, hi: 0.6, spread: 0.4 },
    { key: 'ROCK_BASE', lo: 0.4, hi: 0.6, spread: 0.4 },
  ];

  const base = spec.tuning || ROCK_TUNING;
  const seed = spec.seed >>> 0;
  const T = varyTuning(seed, base, ROCK_VARY);
  const variant = spec.variant != null ? spec.variant : seed % ROCK_VARIANTS.length;
  const ramp = ROCK_RAMP_RGB[ROCK_VARIANTS[variant]];
  return renderLitBody({
    seed,
    rotation: spec.rotation,
    lightAngle: spec.lightAngle,
    tuning: T,
    ramps: [ramp],
    surfaceFn: rockSurface,
    atmosphere: null, // airless: crisp limb
  });
}
