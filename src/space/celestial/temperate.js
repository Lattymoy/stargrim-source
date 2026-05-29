// ─────────────────────────────────────────────────────────────
// Temperate world (celestial body, IN TUNING)
//
// The multi-material body: per pixel it picks one of four materials
// and shades it through that material's own ramp -
//   mat 0 ocean (depth-shaded), mat 1 land (elevation + detail),
//   mat 2 polar ice cap (latitude, noisy edge), mat 3 cloud.
// Clouds are a separate layer that drifts at its own rate over the
// surface (CLOUD_DRIFT). Blue atmosphere rim. temperateSurface is
// pure (Node-testable). This exercises the lit core's mat-selector
// path with several ramps at once. See [[Celestial Bodies]].
// ─────────────────────────────────────────────────────────────

import { fbm } from './noise.js';
import {
  TEMPERATE_OCEAN_RGB,
  TEMPERATE_CAP_RGB,
  TEMPERATE_CLOUD_RGB,
  TEMPERATE_LAND_RAMP_RGB,
} from './palette.js';
import { renderLitBody } from './litBody.js';
import { varyTuning } from './vary.js';

/** Temperate look (shared; variant swaps the land ramp). */
export const TEMPERATE_TUNING = {
  VARIANCE: 0.6, // 0 = exact baseline; >0 spreads instances by seed
  NATIVE: 56,
  SURFACE: 0.82,
  AMBIENT: 0.07,
  LIGHT_Z: 0.4,
  ALBEDO_LO: 0.4,
  CONT_FREQ: 3.5, // continent scale (low = big landmasses)
  CONT_OCT: 4,
  SEA_LEVEL: 0.26, // elevation cut; fbm ~[0.05,0.46], so this sits above median
  LAND_FREQ: 7, // land surface detail
  LAND_DETAIL: 0.2,
  CAP_LAT: 1.15, // |lat| poleward of this is ice cap (radians)
  CAP_WOBBLE: 0.25, // noisy cap edge
  CLOUD_FREQ: 4,
  CLOUD_THRESH: 0.3, // fbm cut; ~top quarter of fbm becomes cloud
  CLOUD_DRIFT: 1.25, // cloud rotation rate vs surface
  CLOUD_PHASE: 0, // injected by renderTemperate from rotation
  ATMO_THICK: 0.06,
  ATMO_STRENGTH: 0.6,
  LIGHT_ANGLE: 35,
  ROT_SPEED: 0.12,
};

export const TEMPERATE_VARIANTS = Object.keys(TEMPERATE_LAND_RAMP_RGB);

function clamp01(v) {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

// fbm here clusters in ~[0.05, 0.46] around a ~0.245 mean (averaged
// octaves), so thresholds + normalization use these bounds, not [0,1].
const FBM_LO = 0.05;
const FBM_HI = 0.46;
const FBM_MID = 0.245;

/**
 * Pure temperate surface sampler -> { mat, tone }. Deterministic.
 * mat 0 ocean / 1 land / 2 ice cap / 3 cloud.
 * @param {number} lon
 * @param {number} lat
 * @param {number} seed
 * @param {object} T  TEMPERATE_TUNING (or an override)
 * @returns {{ mat: number, tone: number }}
 */
export function temperateSurface(lon, lat, seed, T) {
  // Cloud layer (drifts at its own rate via CLOUD_PHASE), lit normally.
  const clLon = lon + (T.CLOUD_PHASE || 0);
  const cloud = fbm(clLon * T.CLOUD_FREQ, lat * T.CLOUD_FREQ, seed + 91, 3);
  if (cloud > T.CLOUD_THRESH) {
    const c = clamp01((cloud - T.CLOUD_THRESH) / (FBM_HI - T.CLOUD_THRESH));
    return { mat: 3, tone: clamp01(0.62 + 0.38 * c) };
  }

  // Ice cap by latitude with a noisy edge.
  const capWobble = (fbm(lon * 3, lat * 3, seed + 71, 2) - FBM_MID) * T.CAP_WOBBLE;
  const capLat = T.CAP_LAT + capWobble;
  if (Math.abs(lat) > capLat) {
    return { mat: 2, tone: clamp01(0.72 + (Math.abs(lat) - capLat) * 0.8) };
  }

  // Ocean vs continent from elevation.
  const elev = fbm(lon * T.CONT_FREQ, lat * T.CONT_FREQ, seed, T.CONT_OCT);
  if (elev <= T.SEA_LEVEL) {
    const depth = clamp01((T.SEA_LEVEL - elev) / (T.SEA_LEVEL - FBM_LO));
    return { mat: 0, tone: clamp01(0.78 - depth * 0.6) };
  }
  const a = clamp01((elev - T.SEA_LEVEL) / (FBM_HI - T.SEA_LEVEL));
  const det = (fbm(lon * T.LAND_FREQ, lat * T.LAND_FREQ, seed + 5, 3) - FBM_MID) * T.LAND_DETAIL;
  return { mat: 1, tone: clamp01(0.42 + a * 0.5 + det) };
}

/**
 * Render a temperate world to an offscreen canvas.
 * @param {object} spec { seed, rotation?, lightAngle?, variant?, tuning? }
 * @returns {{ canvas: HTMLCanvasElement, N: number, surfaceR: number }}
 */
export function renderTemperate(spec) {
  const TEMPERATE_VARY = [
    { key: 'SEA_LEVEL', lo: 0.16, hi: 0.5, spread: 0.7 },
    { key: 'CONT_FREQ', lo: 2, hi: 6, spread: 0.5 },
    { key: 'CLOUD_THRESH', lo: 0.18, hi: 0.42, spread: 0.6 },
    { key: 'CAP_LAT', lo: 0.7, hi: 1.5, spread: 0.5 },
    { key: 'LAND_DETAIL', lo: 0.08, hi: 0.4, spread: 0.4 },
  ];

  const base = spec.tuning || TEMPERATE_TUNING;
  const seed = spec.seed >>> 0;
  const T = varyTuning(seed, base, TEMPERATE_VARY);
  const variant = spec.variant != null ? spec.variant : seed % TEMPERATE_VARIANTS.length;
  const land = TEMPERATE_LAND_RAMP_RGB[TEMPERATE_VARIANTS[variant]];
  // Clouds drift relative to the surface: sample them at a different
  // absolute longitude than the rotating surface.
  const rotation = spec.rotation || 0;
  const T2 = { ...T, CLOUD_PHASE: rotation * (T.CLOUD_DRIFT - 1) };
  return renderLitBody({
    seed,
    rotation,
    lightAngle: spec.lightAngle,
    tuning: T2,
    ramps: [TEMPERATE_OCEAN_RGB, land, TEMPERATE_CAP_RGB, TEMPERATE_CLOUD_RGB],
    surfaceFn: temperateSurface,
    atmosphere: { ramp: TEMPERATE_OCEAN_RGB, strength: T.ATMO_STRENGTH },
  });
}
