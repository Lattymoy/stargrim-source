// ─────────────────────────────────────────────────────────────
// Rocky body - barren planets + moons (relief rework LOCKED 2026-05-30)
//
// Airless cratered rock, lit by the shared lit-sphere core. The surface is a
// procedural RELIEF height field - crater bowls (sunk floor, raised rim ridge,
// central peak on large ones), sinuous valleys, broad maria basins and fine grit -
// returned to the core as a gradient so the star shades the relief (bump mapping),
// plus an albedo cue (dark floors, bright rims). No atmosphere, so the limb stays
// crisp. rockSurface is pure (Node-testable). See [[Celestial Bodies]].
// ─────────────────────────────────────────────────────────────

import { fbm, hashSeed } from './noise.js';
import { rampRgb } from './palette.js';
import { BIOME_VARIANTS } from '../biomePalettes.js';
import { renderLitBody } from './litBody.js';
import { varyTuning } from './vary.js';

/** Rocky body look (shared; variant swaps the ramp). */
export const ROCK_TUNING = {
  VARIANCE: 0.6, // 0 = exact baseline; >0 spreads instances by seed
  NATIVE: 72,
  SURFACE: 0.82,
  AMBIENT: 0.05,
  LIGHT_Z: 0.4,
  ALBEDO_LO: 0.4,
  RELIEF: 0.55, // bump strength: how hard the star shades crater/valley relief
  ROCK_FREQ: 6, // surface mottling frequency
  ROCK_OCT: 3,
  ROCK_CONTRAST: 0.45, // mottling contrast
  ROCK_BASE: 0.5, // base albedo
  MICRO_RELIEF: 0.09, // fine surface grit (relief height)
  CRATER_COUNT: 40,
  CRATER_MIN: 0.07, // crater radius range (lat/lon radians)
  CRATER_MAX: 0.42,
  CRATER_DEPTH: 0.14, // floor sink (relief height)
  CRATER_RIM: 0.09, // raised rim (relief height)
  CRATER_ALBEDO: 1.4, // relief -> albedo tint (dark floors, bright rims)
  VALLEY_COUNT: 3,
  VALLEY_DEPTH: 0.1, // groove sink (relief height)
  VALLEY_WIDTH: 0.1,
  MARIA_COUNT: 2,
  MARIA_DARK: 0.26, // basin albedo darkening
  LIGHT_ANGLE: 35,
  ROT_SPEED: 0.1,
};

// Variant NAME lists for the editors, from the shared single source. Barren
// planets use BARREN; moons use LUNAR (renderRock picks the set by spec.biome).
export const BARREN_VARIANTS = BIOME_VARIANTS.BARREN.map((v) => v.name);
export const LUNAR_VARIANTS = BIOME_VARIANTS.LUNAR.map((v) => v.name);
export const ROCK_VARIANTS = BARREN_VARIANTS; // back-compat alias (class-editor rock body)

function clamp01(v) {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

// Crater height profile by normalised distance d (0 centre .. 1 outer rim edge):
// sunk floor, wall ramping up to a raised rim ridge, then back to 0. Large
// craters get a central peak. Returns relief height (+ = up).
function craterH(d, depth, rim, peak) {
  if (d >= 1) return 0;
  if (d < 0.5) {
    let h = -depth;
    if (peak > 0) h += peak * Math.max(0, 1 - d / 0.22);
    return h;
  }
  if (d < 0.82) return -depth + (depth + rim) * ((d - 0.5) / 0.32); // wall
  return rim * (1 - (d - 0.82) / 0.18); // rim ridge -> 0
}

// Per-seed feature layout (craters / valleys / maria). Cached so the per-pixel
// sampler does not rebuild it; deterministic in seed + the count/size tuning.
let _featKey = null;
let _feat = null;
function buildFeatures(seed, T) {
  const key = `${seed}:${T.CRATER_COUNT}:${T.CRATER_MIN}:${T.CRATER_MAX}:${T.VALLEY_COUNT}:${T.MARIA_COUNT}`;
  if (_featKey === key) return _feat;
  const craters = [];
  const nc = Math.round(T.CRATER_COUNT);
  const bigR = T.CRATER_MIN + 0.62 * (T.CRATER_MAX - T.CRATER_MIN);
  for (let i = 0; i < nc; i++) {
    const u = hashSeed(seed, i * 4 + 12);
    const cR = T.CRATER_MIN + u ** 1.5 * (T.CRATER_MAX - T.CRATER_MIN); // bias toward small/medium
    craters.push({
      cLon: (hashSeed(seed, i * 4 + 10) * 2 - 1) * Math.PI,
      cLat: (hashSeed(seed, i * 4 + 11) - 0.5) * Math.PI * 0.9,
      cR,
      v: 0.7 + 0.6 * hashSeed(seed, i * 4 + 13), // depth/rim variation factor (live)
      big: cR > bigR, // gets a central peak
    });
  }
  const valleys = [];
  const nv = Math.round(T.VALLEY_COUNT);
  for (let i = 0; i < nv; i++) {
    valleys.push({
      baseLat: (hashSeed(seed, i * 4 + 60) - 0.5) * Math.PI * 0.7,
      amp: (0.08 + 0.22 * hashSeed(seed, i * 4 + 61)) * Math.PI,
      freq: 1 + Math.floor(hashSeed(seed, i * 4 + 62) * 3),
      phase: hashSeed(seed, i * 4 + 63) * Math.PI * 2,
      df: 0.7 + 0.6 * hashSeed(seed, i * 4 + 61), // depth/width factors (live)
      wf: 0.7 + 0.6 * hashSeed(seed, i * 4 + 63),
    });
  }
  const maria = [];
  const nm = Math.round(T.MARIA_COUNT);
  for (let i = 0; i < nm; i++) {
    maria.push({
      cLon: (hashSeed(seed, i * 3 + 90) * 2 - 1) * Math.PI,
      cLat: (hashSeed(seed, i * 3 + 91) - 0.5) * Math.PI * 0.6,
      r: 0.45 + 0.5 * hashSeed(seed, i * 3 + 92),
    });
  }
  _featKey = key;
  _feat = { craters, valleys, maria };
  return _feat;
}

// Relief height field at (lon,lat): craters + valleys + fine grit (+ = up).
function heightAt(lon, lat, feat, seed, T) {
  const cosLat = Math.cos(lat);
  let h = 0;
  for (let i = 0; i < feat.craters.length; i++) {
    const c = feat.craters[i];
    let dlon = lon - c.cLon;
    dlon = ((dlon + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
    const dx = dlon * cosLat;
    const dy = lat - c.cLat;
    const d = Math.sqrt(dx * dx + dy * dy) / c.cR;
    if (d < 1) {
      const depth = T.CRATER_DEPTH * c.v;
      const rim = T.CRATER_RIM * c.v;
      h += craterH(d, depth, rim, c.big ? T.CRATER_RIM * 1.2 : 0);
    }
  }
  for (let i = 0; i < feat.valleys.length; i++) {
    const v = feat.valleys[i];
    const pathLat = v.baseLat + v.amp * Math.sin(lon * v.freq + v.phase);
    const dd = (lat - pathLat) / (T.VALLEY_WIDTH * v.wf);
    if (dd > -1 && dd < 1) h -= T.VALLEY_DEPTH * v.df * (1 - dd * dd);
  }
  h += (fbm(lon * T.ROCK_FREQ * 2.3, lat * T.ROCK_FREQ * 2.3, seed + 7, 2) - 0.5) * T.MICRO_RELIEF;
  return h;
}

/**
 * Pure rocky surface sampler -> { mat, tone, relief }. Deterministic.
 * relief = [d(height)/dlon, d(height)/dlat]; the lit core tilts the normal by it
 * so craters, valleys and grit are shaded by the real star direction.
 * @param {number} lon
 * @param {number} lat
 * @param {number} seed
 * @param {object} T  ROCK_TUNING (or an override)
 * @returns {{ mat: number, tone: number, relief: number[] }}
 */
export function rockSurface(lon, lat, seed, T) {
  const feat = buildFeatures(seed, T);
  const base = fbm(lon * T.ROCK_FREQ, lat * T.ROCK_FREQ, seed, T.ROCK_OCT);
  let tone = T.ROCK_BASE + (base - 0.5) * T.ROCK_CONTRAST;

  // height + finite-difference gradient (the relief the core will light)
  const e = 0.012;
  const h0 = heightAt(lon, lat, feat, seed, T);
  const gLon = (heightAt(lon + e, lat, feat, seed, T) - h0) / e;
  const gLat = (heightAt(lon, lat + e, feat, seed, T) - h0) / e;

  // albedo cue: dark crater floors, bright rims (reinforces the relief shading)
  tone += h0 * T.CRATER_ALBEDO;

  // maria: broad dark basins
  const cosLat = Math.cos(lat);
  for (let i = 0; i < feat.maria.length; i++) {
    const m = feat.maria[i];
    let dlon = lon - m.cLon;
    dlon = ((dlon + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
    const dx = dlon * cosLat;
    const dy = lat - m.cLat;
    const d = Math.sqrt(dx * dx + dy * dy) / m.r;
    if (d < 1) tone -= T.MARIA_DARK * (1 - d) * (1 - d);
  }

  return { mat: 0, tone: clamp01(tone), relief: [gLon, gLat] };
}

/**
 * Render a rocky body (barren planet or moon) to an offscreen canvas.
 * @param {object} spec { seed, rotation?, lightAngle?, variant?, tuning? }
 * @returns {{ canvas: HTMLCanvasElement, N: number, surfaceR: number }}
 */
export function renderRock(spec) {
  const ROCK_VARY = [
    { key: 'CRATER_COUNT', lo: 18, hi: 50, spread: 0.6, round: true },
    { key: 'ROCK_CONTRAST', lo: 0.3, hi: 0.7, spread: 0.5 },
    { key: 'CRATER_DEPTH', lo: 0.08, hi: 0.2, spread: 0.45 },
    { key: 'ROCK_BASE', lo: 0.4, hi: 0.6, spread: 0.4 },
    { key: 'VALLEY_COUNT', lo: 0, hi: 5, spread: 0.7, round: true },
    { key: 'MARIA_COUNT', lo: 0, hi: 3, spread: 0.7, round: true },
  ];

  const base = spec.tuning || ROCK_TUNING;
  const seed = spec.seed >>> 0;
  const T = varyTuning(seed, base, ROCK_VARY);
  // Colour comes from the shared single source: barren planets read BARREN, moons
  // read LUNAR (set by renderBody via spec.biome). With no explicit variant (the
  // flight path), variant = seed % count — the same rule the surface uses
  // (bodyVariant), so a body's in-space colour matches its surface 1-to-1.
  const biome = spec.biome === 'LUNAR' ? 'LUNAR' : 'BARREN';
  const vs = BIOME_VARIANTS[biome];
  const variant = spec.variant != null ? spec.variant : seed % vs.length;
  const ramp = rampRgb(vs[variant].ramp);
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
