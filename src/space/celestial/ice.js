// ─────────────────────────────────────────────────────────────
// Ice world (celestial body #4, relief rework LOCKED 2026-05-30, Mac dial)
//
// Bright high-albedo frozen crust cut by a relief fracture system, lit by the
// shared lit-sphere core with a faint cold atmosphere rim. The surface returns a
// RELIEF gradient so the star shades it (bump mapping): major lineae (raised
// ridges along great circles, with a grooved crack centre - Europa style), a fine
// ridged-noise fracture web, jumbled chaos patches, and grit. An albedo cue tints
// ridges bright / grooves dirty-dark on top. iceSurface is pure (Node-testable).
// See [[Celestial Bodies]].
// ─────────────────────────────────────────────────────────────

import { fbm, hashSeed } from './noise.js';
import { rampRgb } from './palette.js';
import { BIOME_VARIANTS } from '../biomePalettes.js';
import { renderLitBody } from './litBody.js';
import { varyTuning } from './vary.js';

/** Ice-world look (shared; variant swaps the ramp). */
export const ICE_TUNING = {
  VARIANCE: 0.6, // 0 = exact baseline; >0 spreads instances by seed
  NATIVE: 72,
  SURFACE: 0.82,
  AMBIENT: 0.08,
  LIGHT_Z: 0.4,
  ALBEDO_LO: 0.58, // high floor: ice stays bright
  RELIEF: 0.5, // bump strength: how hard the star shades the fracture relief
  ICE_FREQ: 9, // surface variation frequency
  ICE_OCT: 3,
  ICE_CONTRAST: 0.5,
  ICE_BASE: 0.52, // base albedo (Mac dial: glacier)
  ICE_ALBEDO: 0.6, // relief -> albedo tint (bright ridges, dark grooves)
  MICRO_RELIEF: 0.05, // fine surface grit (relief height)
  CRACK_FREQ: 16, // fine fracture-network frequency
  CRACK_WIDTH: 0.4, // ridged-noise crack width
  CRACK_DEPTH: 0.35, // albedo darkening of the fine cracks
  CRACK_RELIEF: 0.07, // raised welt height of the fine fracture web
  LINEA_COUNT: 4, // major sweeping ridges (great-circle lineae)
  LINEA_WIDTH: 0.12,
  LINEA_RIDGE: 0, // raised ridge height (Mac dial: grooves only)
  LINEA_GROOVE: 0.06, // central crack groove depth
  CHAOS_COUNT: 5, // jumbled chaos-terrain patches
  CHAOS_RELIEF: 0.09,
  ATMO_THICK: 0,
  ATMO_STRENGTH: 0.6,
  LIGHT_ANGLE: 35,
  ROT_SPEED: 0.1,
};

export const ICE_VARIANTS = BIOME_VARIANTS.ICE.map((v) => v.name);

function clamp01(v) {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

// Per-seed feature layout (great-circle lineae normals + chaos centres). Cached
// so the per-pixel sampler does not rebuild it; magnitudes stay live in iceHeight
// (so editor sliders respond). Deterministic in seed + the counts.
let _ick = null;
let _icf = null;
function buildIceFeatures(seed, T) {
  const key = `${seed}:${T.LINEA_COUNT}:${T.CHAOS_COUNT}`;
  if (_ick === key) return _icf;
  const lineae = [];
  const nl = Math.round(T.LINEA_COUNT);
  for (let i = 0; i < nl; i++) {
    const u = hashSeed(seed, i * 3 + 30) * 2 - 1; // random unit normal -> great circle
    const th = hashSeed(seed, i * 3 + 31) * Math.PI * 2;
    const s = Math.sqrt(1 - u * u);
    lineae.push({ nx: s * Math.cos(th), ny: u, nz: s * Math.sin(th) });
  }
  const chaos = [];
  const nc = Math.round(T.CHAOS_COUNT);
  for (let i = 0; i < nc; i++) {
    chaos.push({
      cLon: (hashSeed(seed, i * 3 + 70) * 2 - 1) * Math.PI,
      cLat: (hashSeed(seed, i * 3 + 71) - 0.5) * Math.PI * 0.7,
      r: 0.3 + 0.4 * hashSeed(seed, i * 3 + 72),
    });
  }
  _ick = key;
  _icf = { lineae, chaos };
  return _icf;
}

// Relief height field at (lon,lat): lineae ridges + fine fracture web + chaos +
// grit (+ = up). Magnitudes read from T live so sliders respond.
function iceHeight(lon, lat, feat, seed, T) {
  const clat = Math.cos(lat);
  const px = Math.sin(lon) * clat;
  const py = Math.sin(lat);
  const pz = Math.cos(lon) * clat;
  let h = 0;
  // major lineae: raised ridges along great circles with a narrow central groove
  for (let i = 0; i < feat.lineae.length; i++) {
    const L = feat.lineae[i];
    const d = Math.abs(px * L.nx + py * L.ny + pz * L.nz) / T.LINEA_WIDTH;
    if (d < 1) {
      h += T.LINEA_RIDGE * (1 - d * d);
      const g = d * 8;
      h -= T.LINEA_GROOVE * Math.exp(-g * g);
    }
  }
  // fine fracture web: ridged-noise welts
  const r = fbm(lon * T.CRACK_FREQ, lat * T.CRACK_FREQ, seed + 13, 2);
  const ridge = 1 - Math.abs(2 * r - 1);
  const thr = 1 - T.CRACK_WIDTH;
  if (ridge > thr) h += T.CRACK_RELIEF * ((ridge - thr) / T.CRACK_WIDTH);
  // chaos patches: jumbled high-freq relief inside masked regions
  for (let i = 0; i < feat.chaos.length; i++) {
    const c = feat.chaos[i];
    let dlon = lon - c.cLon;
    dlon = ((dlon + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
    const dx = dlon * clat;
    const dy = lat - c.cLat;
    const dd = Math.sqrt(dx * dx + dy * dy) / c.r;
    if (dd < 1) {
      const m = 1 - dd;
      h +=
        (fbm(lon * T.CRACK_FREQ * 1.7, lat * T.CRACK_FREQ * 1.7, seed + 91, 2) - 0.5) *
        T.CHAOS_RELIEF *
        m *
        2;
    }
  }
  h += (fbm(lon * T.ICE_FREQ * 2.5, lat * T.ICE_FREQ * 2.5, seed + 7, 2) - 0.5) * T.MICRO_RELIEF;
  return h;
}

/**
 * Pure ice surface sampler -> { mat, tone, relief }. Deterministic.
 * relief = [d(height)/dlon, d(height)/dlat]; the lit core shades it (bump mapping).
 * @param {number} lon
 * @param {number} lat
 * @param {number} seed
 * @param {object} T  ICE_TUNING (or an override)
 * @returns {{ mat: number, tone: number, relief: number[] }}
 */
export function iceSurface(lon, lat, seed, T) {
  const feat = buildIceFeatures(seed, T);
  const base = fbm(lon * T.ICE_FREQ, lat * T.ICE_FREQ, seed, T.ICE_OCT);
  let tone = T.ICE_BASE + (base - 0.5) * T.ICE_CONTRAST;

  const e = 0.012;
  const h0 = iceHeight(lon, lat, feat, seed, T);
  const gLon = (iceHeight(lon + e, lat, feat, seed, T) - h0) / e;
  const gLat = (iceHeight(lon, lat + e, feat, seed, T) - h0) / e;

  // albedo cue: raised fresh ice brighter, grooves dirty-darker
  tone += h0 * T.ICE_ALBEDO;

  // fine fracture web also tints its lines darker (dirty ice)
  const r = fbm(lon * T.CRACK_FREQ, lat * T.CRACK_FREQ, seed + 13, 2);
  const ridge = 1 - Math.abs(2 * r - 1);
  const thr = 1 - T.CRACK_WIDTH;
  if (ridge > thr) tone -= T.CRACK_DEPTH * ((ridge - thr) / T.CRACK_WIDTH);

  return { mat: 0, tone: clamp01(tone), relief: [gLon, gLat] };
}

/**
 * Render an ice world to an offscreen canvas.
 * @param {object} spec { seed, rotation?, lightAngle?, variant?, tuning? }
 * @returns {{ canvas: HTMLCanvasElement, N: number, surfaceR: number }}
 */
export function renderIce(spec) {
  const ICE_VARY = [
    { key: 'CRACK_FREQ', lo: 10, hi: 22, spread: 0.5, round: true },
    { key: 'CRACK_DEPTH', lo: 0.2, hi: 0.5, spread: 0.5 },
    { key: 'LINEA_COUNT', lo: 2, hi: 7, spread: 0.6, round: true },
    { key: 'CHAOS_COUNT', lo: 0, hi: 7, spread: 0.7, round: true },
    { key: 'ICE_BASE', lo: 0.45, hi: 0.9, spread: 0.4 },
  ];

  const base = spec.tuning || ICE_TUNING;
  const seed = spec.seed >>> 0;
  const T = varyTuning(seed, base, ICE_VARY);
  const vs = BIOME_VARIANTS.ICE;
  const variant = spec.variant != null ? spec.variant : seed % vs.length;
  const ramp = rampRgb(vs[variant].ramp);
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
