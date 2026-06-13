// ─────────────────────────────────────────────────────────────
// Scorched world (celestial body #5, LOCKED 2026-05-29)
//
// Volcanic body: a near-black crust lit normally, overlaid with a
// glowing lava network (ridged-noise fissures + molten pools) that
// is EMISSIVE - it stays bright on the night side via the lit
// core's emit path. The crust is mat 0 (dark basalt ramp), lava is
// mat 1 (a hot ember/sulfur/azure ramp by variant). scorchedSurface
// is pure (Node-testable). See [[Celestial Bodies]].
// ─────────────────────────────────────────────────────────────

import { fbm } from './noise.js';
import { rampRgb, hexRgb } from './palette.js';
import { BIOME_VARIANTS } from '../biomePalettes.js';
import { renderLitBody } from './litBody.js';
import { varyTuning } from './vary.js';

/** Scorched look (shared; variant swaps the lava ramp). */
export const SCORCHED_TUNING = {
  VARIANCE: 0.6, // 0 = exact baseline; >0 spreads instances by seed
  NATIVE: 56,
  SURFACE: 0.82,
  AMBIENT: 0.04,
  LIGHT_Z: 0.4,
  ALBEDO_LO: 0.3, // dark crust
  CRUST_FREQ: 7,
  CRUST_OCT: 3,
  CRUST_CONTRAST: 0.4,
  CRUST_BASE: 0.4,
  LAVA_FREQ: 6, // fissure-network frequency
  LAVA_WIDTH: 0.22, // fissure thickness
  POOL_FREQ: 3, // molten-pool frequency
  POOL_THRESH: 0.62, // higher = fewer pools
  POOL_STRENGTH: 0.9,
  LAVA_FLOOR: 0.35, // dimmest lava glow
  ATMO_THICK: 0.05,
  ATMO_STRENGTH: 0.4,
  LIGHT_ANGLE: 35,
  ROT_SPEED: 0.1,
};

export const SCORCHED_VARIANTS = BIOME_VARIANTS.SCORCHED.map((v) => v.name);

// Build the 6-stop emissive lava ramp (deep crust -> white-hot) from a variant's
// lavaBase + lavaHot, sampling the SAME heat curve the surface uses (R linear,
// G quadratic, B cubic in heat) so the planetoid's lava colour matches its surface.
function lavaRamp(baseHex, hotHex) {
  const b = hexRgb(baseHex),
    h = hexRgb(hotHex);
  const out = [];
  for (let i = 0; i < 6; i++) {
    const t = i / 5;
    out.push([
      Math.round(b[0] + (h[0] - b[0]) * t),
      Math.round(b[1] + (h[1] - b[1]) * t * t),
      Math.round(b[2] + (h[2] - b[2]) * t * t * t),
    ]);
  }
  return out;
}

function clamp01(v) {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

/**
 * Pure scorched surface sampler -> { mat, tone, emit }. Deterministic.
 * mat 1 + emit 1 = glowing lava; mat 0 + emit 0 = dark crust.
 * @param {number} lon
 * @param {number} lat
 * @param {number} seed
 * @param {object} T  SCORCHED_TUNING (or an override)
 * @returns {{ mat: number, tone: number, emit: number }}
 */
export function scorchedSurface(lon, lat, seed, T) {
  // Lava network: ridged fissures + molten pools.
  const r = fbm(lon * T.LAVA_FREQ, lat * T.LAVA_FREQ, seed + 21, 2);
  const ridge = 1 - Math.abs(2 * r - 1);
  const thr = 1 - T.LAVA_WIDTH;
  const crackHeat = ridge > thr ? (ridge - thr) / T.LAVA_WIDTH : 0;
  const pool = fbm(lon * T.POOL_FREQ, lat * T.POOL_FREQ, seed + 33, 2);
  const poolHeat = clamp01((pool - T.POOL_THRESH) / (1 - T.POOL_THRESH)) * T.POOL_STRENGTH;
  const heat = Math.max(crackHeat, poolHeat);

  if (heat > 0.04) {
    return { mat: 1, tone: clamp01(T.LAVA_FLOOR + heat * (1 - T.LAVA_FLOOR)), emit: 1 };
  }
  const base = fbm(lon * T.CRUST_FREQ, lat * T.CRUST_FREQ, seed, T.CRUST_OCT);
  const tone = clamp01(T.CRUST_BASE + (base - 0.5) * T.CRUST_CONTRAST);
  return { mat: 0, tone, emit: 0 };
}

/**
 * Render a scorched world to an offscreen canvas.
 * @param {object} spec { seed, rotation?, lightAngle?, variant?, tuning? }
 * @returns {{ canvas: HTMLCanvasElement, N: number, surfaceR: number }}
 */
export function renderScorched(spec) {
  const SCORCHED_VARY = [
    { key: 'LAVA_WIDTH', lo: 0.1, hi: 0.4, spread: 0.5 },
    { key: 'POOL_THRESH', lo: 0.5, hi: 0.8, spread: 0.5 },
    { key: 'POOL_STRENGTH', lo: 0.5, hi: 1, spread: 0.4 },
    { key: 'LAVA_FLOOR', lo: 0.25, hi: 0.5, spread: 0.4 },
    { key: 'CRUST_CONTRAST', lo: 0.3, hi: 0.7, spread: 0.4 },
  ];

  const base = spec.tuning || SCORCHED_TUNING;
  const seed = spec.seed >>> 0;
  const T = varyTuning(seed, base, SCORCHED_VARY);
  const vs = BIOME_VARIANTS.SCORCHED;
  const variant = spec.variant != null ? spec.variant : seed % vs.length;
  const v = vs[variant];
  const crust = rampRgb(v.ramp); // per-variant basalt/crust tone (was a fixed ramp)
  const lava = lavaRamp(v.lavaBase, v.lavaHot); // emissive glow, matched to the surface
  return renderLitBody({
    seed,
    rotation: spec.rotation,
    lightAngle: spec.lightAngle,
    tuning: T,
    ramps: [crust, lava],
    surfaceFn: scorchedSurface,
    atmosphere: { ramp: lava, strength: T.ATMO_STRENGTH },
  });
}
