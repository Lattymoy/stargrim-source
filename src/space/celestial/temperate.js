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
import { hexRgb, TEMPERATE_CAP_RGB, TEMPERATE_CLOUD_RGB } from './palette.js';
import { BIOME_VARIANTS } from '../biomePalettes.js';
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

export const TEMPERATE_VARIANTS = BIOME_VARIANTS.VERDANT.map((v) => v.name);

// litBody samples each ramp at 6 fixed stops (idx 0..5), so the surface's land +
// water palettes are expanded to 6-stop rgb ramps here.

// Continents read as the surface's VEGETATION, not the muted base ground ramp —
// that is what makes a VERDANT world green / gold / neon per variant (and match
// its name). The 4-stop flora ramp (dark canopy -> bright foliage) is interpolated
// to 6 stops, low elevation dark -> high elevation bright.
function floraRamp(flora) {
  const stops = flora.map(hexRgb); // 4 x [r,g,b]
  const out = [];
  for (let i = 0; i < 6; i++) {
    const t = (i / 5) * (stops.length - 1);
    const lo = Math.floor(t),
      hi = Math.min(stops.length - 1, lo + 1),
      f = t - lo;
    out.push([
      Math.round(stops[lo][0] + (stops[hi][0] - stops[lo][0]) * f),
      Math.round(stops[lo][1] + (stops[hi][1] - stops[lo][1]) * f),
      Math.round(stops[lo][2] + (stops[hi][2] - stops[lo][2]) * f),
    ]);
  }
  return out;
}

// Seas match the surface's water: a deep -> shallow gradient (idx 0 deepest/darkest
// .. idx 5 shallowest/brightest), so alien-water variants show their colour from orbit.
function oceanRamp(water) {
  const d = hexRgb(water.deep),
    s = hexRgb(water.shallow);
  const out = [];
  for (let i = 0; i < 6; i++) {
    const t = i / 5;
    out.push([
      Math.round(d[0] + (s[0] - d[0]) * t),
      Math.round(d[1] + (s[1] - d[1]) * t),
      Math.round(d[2] + (s[2] - d[2]) * t),
    ]);
  }
  return out;
}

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
  const vs = BIOME_VARIANTS.VERDANT;
  const variant = spec.variant != null ? spec.variant : seed % vs.length;
  const v = vs[variant];
  const land = floraRamp(v.flora); // continents read as the surface's vegetation
  const ocean = oceanRamp(v.water); // seas match the surface's water (deep -> shallow)
  // Clouds drift relative to the surface: sample them at a different
  // absolute longitude than the rotating surface.
  const rotation = spec.rotation || 0;
  const T2 = { ...T, CLOUD_PHASE: rotation * (T.CLOUD_DRIFT - 1) };
  return renderLitBody({
    seed,
    rotation,
    lightAngle: spec.lightAngle,
    tuning: T2,
    ramps: [ocean, land, TEMPERATE_CAP_RGB, TEMPERATE_CLOUD_RGB],
    surfaceFn: temperateSurface,
    atmosphere: { ramp: ocean, strength: T.ATMO_STRENGTH },
  });
}
