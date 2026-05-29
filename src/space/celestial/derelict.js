// ─────────────────────────────────────────────────────────────
// Derelict / wreckage (point of interest, IN TUNING)
//
// A dead, broken ship hull. A fractured spine of hull segments (some
// snapped into gaps), torn jagged edges, hull breaches showing dark
// interior + exposed framing ribs, scorch burns, and drifting debris
// fragments around it. Lit metal (station hull ramp), tumbling. One
// optional sputtering power light (the only thing still flickering).
// derelictConfig + hullHalfWidth are pure. See [[Celestial Bodies]].
// ─────────────────────────────────────────────────────────────

import { fbm, randSeed } from './noise.js';
import { STATION_HULL_RGB, STATION_ACCENTS } from './palette.js';
import { varyTuning } from './vary.js';

/** Derelict look (baseline = center of variation). */
export const DERELICT_TUNING = {
  VARIANCE: 0.5,
  NATIVE: 96,
  LENGTH: 0.82, // hull length (fraction of native)
  WIDTH: 0.26, // max half-width (fraction of native/2)
  SEGMENTS: 5, // hull sections along the spine
  DAMAGE: 0.5, // chance a segment is snapped into a gap
  BREACH: 0.45, // hull-breach density
  SCORCH: 0.5, // burn darkening
  FRAGMENTS: 3, // drifting debris chunks
  FLICKER: 0.4, // chance a single power light still sputters
  AMBIENT: 0.12,
  LIGHT_Z: 0.5,
  LIGHT_ANGLE: 35,
  ROT_SPEED: 0.3,
};

const DERELICT_VARY = [
  { key: 'LENGTH', lo: 0.55, hi: 0.92, spread: 0.5 },
  { key: 'WIDTH', lo: 0.16, hi: 0.34, spread: 0.5 },
  { key: 'SEGMENTS', lo: 3, hi: 8, spread: 0.6, round: true },
  { key: 'DAMAGE', lo: 0.25, hi: 0.7, spread: 0.6 },
  { key: 'FRAGMENTS', lo: 1, hi: 6, spread: 0.6, round: true },
];

const ACCENT_KEYS = ['amber', 'red', 'cyan'];

function clamp01(v) {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

/**
 * Discrete per-derelict picks (pure, deterministic).
 * @param {number} seed
 * @returns {{ flicker: boolean, light: string }}
 */
export function derelictConfig(seed, flickerChance = 0.4) {
  const flicker = randSeed(seed, 651) < flickerChance;
  const light = ACCENT_KEYS[Math.floor(randSeed(seed, 652) * ACCENT_KEYS.length)];
  return { flicker, light };
}

/**
 * Hull half-width along the spine (pure). 0 = nothing there (off the
 * ends or a snapped segment gap).
 * @param {number} ux  local along-spine coord (px, centered)
 * @param {number} seed
 * @param {object} T
 * @param {number} L  hull length (px)
 * @param {number} maxW  max half-width (px)
 * @returns {number}
 */
export function hullHalfWidth(ux, seed, T, L, maxW) {
  if (ux < -L / 2 || ux > L / 2) return 0;
  const t = (ux + L / 2) / L; // 0..1 along
  const segs = Math.max(1, Math.round(T.SEGMENTS));
  const si = Math.min(segs - 1, Math.floor(t * segs));
  if (randSeed(seed, si + 50) < T.DAMAGE * 0.45) return 0; // snapped gap
  const taper = Math.sin(Math.PI * t); // spindle: thin at nose/tail
  return maxW * (0.32 + 0.68 * taper) * (0.55 + 0.45 * randSeed(seed, si + 10));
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

function shard(data, N, fx, fy, fl, fw, frot, lux, luy, lz, ambient) {
  const ca = Math.cos(-frot);
  const sa = Math.sin(-frot);
  const r = Math.ceil(Math.max(fl, fw)) + 1;
  for (let py = Math.max(0, Math.floor(fy - r)); py <= Math.min(N - 1, Math.ceil(fy + r)); py++) {
    for (let px = Math.max(0, Math.floor(fx - r)); px <= Math.min(N - 1, Math.ceil(fx + r)); px++) {
      const dx = px - fx;
      const dy = py - fy;
      const ux = dx * ca - dy * sa;
      const uy = dx * sa + dy * ca;
      if (Math.abs(ux) > fl || Math.abs(uy) > fw) continue;
      const cross = Math.sqrt(Math.max(0, 1 - (uy / fw) * (uy / fw)));
      const diff = Math.max(0, (uy / fw) * 0.6 * luy + cross * lz);
      const b = ambient + (1 - ambient) * diff;
      const edge = Math.abs(ux) > fl - 0.8 || Math.abs(uy) > fw - 0.8;
      const c = edge
        ? STATION_HULL_RGB[0]
        : STATION_HULL_RGB[Math.max(0, Math.min(5, Math.round(b * 5)))];
      const o = (py * N + px) * 4;
      data[o] = c[0];
      data[o + 1] = c[1];
      data[o + 2] = c[2];
      data[o + 3] = 255;
    }
  }
}

/**
 * Render a derelict to a native offscreen canvas.
 * @param {object} spec { seed, rotation?, lightAngle?, tuning? }
 * @returns {{ canvas: HTMLCanvasElement, N: number, surfaceR: number }}
 */
export function renderDerelict(spec) {
  const base = spec.tuning || DERELICT_TUNING;
  const seed = spec.seed >>> 0;
  const T = varyTuning(seed, base, DERELICT_VARY);
  const cfg = derelictConfig(seed, T.FLICKER);
  const rot = spec.rotation || 0;

  const N = Math.max(32, Math.round(T.NATIVE));
  const cctx = ensureCanvas();
  _canvas.width = N;
  _canvas.height = N;
  const img = cctx.createImageData(N, N);
  const data = img.data;

  const cx = (N - 1) / 2;
  const cy = (N - 1) / 2;
  const half = N / 2;
  const L = N * T.LENGTH;
  const maxW = half * T.WIDTH;
  const la = (spec.lightAngle != null ? spec.lightAngle : T.LIGHT_ANGLE) * (Math.PI / 180);
  const lx = Math.cos(la);
  const ly = Math.sin(la);
  // Light in the hull's local (un-tumbled) frame.
  const ca = Math.cos(-rot);
  const sa = Math.sin(-rot);
  const lux = lx * ca - ly * sa;
  const luy = lx * sa + ly * ca;
  let lz = T.LIGHT_Z;
  const ll = Math.hypot(lux, luy, lz) || 1;
  const Lx = lux / ll;
  const Ly = luy / ll;
  lz /= ll;

  const segs = Math.max(1, Math.round(T.SEGMENTS));
  const flickerOn = cfg.flicker && Math.sin(rot * 9) > 0.3;
  const lightAcc = STATION_ACCENTS[cfg.light];
  const lightSeg = Math.floor(randSeed(seed, 70) * segs);

  for (let py = 0; py < N; py++) {
    for (let px = 0; px < N; px++) {
      const dx = px - cx;
      const dy = py - cy;
      const ux = dx * ca - dy * sa;
      const uy = dx * sa + dy * ca;
      const o = (py * N + px) * 4;

      const w = hullHalfWidth(ux, seed, T, L, maxW);
      if (w <= 0) {
        data[o + 3] = 0;
        continue;
      }
      // Torn jagged edges (per side).
      const topW = w * (0.55 + 0.6 * fbm(ux * 0.3, 4, seed + 4, 2));
      const botW = w * (0.55 + 0.6 * fbm(ux * 0.3, 9, seed + 5, 2));
      if (uy > topW || uy < -botW) {
        data[o + 3] = 0;
        continue;
      }

      const wlim = uy > 0 ? topW : botW;
      const cross = Math.sqrt(Math.max(0, 1 - (uy / wlim) * (uy / wlim)));
      const diff = Math.max(0, (uy / wlim) * 0.6 * Ly + cross * lz);
      let b = T.AMBIENT + (1 - T.AMBIENT) * diff;

      const t = (ux + L / 2) / L;
      const segFrac = (t * segs) % 1;
      if (segFrac < 0.06 || segFrac > 0.94) b *= 0.5; // plate seam
      if (Math.abs(uy) < 0.8) b *= 0.7; // longitudinal spine seam

      // Scorch burns.
      if (fbm(ux * 0.18 + 30, uy * 0.18, seed + 9, 2) < T.SCORCH * 0.22) b *= 0.35;

      // Hull breaches: dark interior + exposed framing ribs.
      const breach = fbm(ux * 0.35, uy * 0.35, seed + 7, 3) < 0.12 + T.BREACH * 0.12;
      let c;
      if (breach) {
        const rib = Math.floor(ux / 3) % 2 === 0 && Math.abs(uy) < wlim * 0.8;
        c = rib ? [30, 34, 42] : [8, 9, 13];
      } else {
        const edge = uy > topW - 1 || uy < -botW + 1;
        c = edge
          ? STATION_HULL_RGB[0]
          : STATION_HULL_RGB[Math.max(0, Math.min(5, Math.round(clamp01(b) * 5)))];
      }

      // The one sputtering power light.
      if (
        flickerOn &&
        Math.floor(t * segs) === lightSeg &&
        Math.abs(uy) < 1.4 &&
        Math.abs(segFrac - 0.5) < 0.12
      ) {
        c = lightAcc;
      }

      data[o] = c[0];
      data[o + 1] = c[1];
      data[o + 2] = c[2];
      data[o + 3] = 255;
    }
  }

  // Drifting debris fragments.
  const nf = Math.max(0, Math.round(T.FRAGMENTS));
  for (let i = 0; i < nf; i++) {
    const fseed = (seed + i * 97 + 1) >>> 0;
    const fx = cx + (randSeed(fseed, 1) - 0.5) * 1.7 * half;
    const fy = cy + (randSeed(fseed, 2) - 0.5) * 1.7 * half;
    const fw = half * (0.04 + randSeed(fseed, 3) * 0.07);
    const fl = fw * (1.4 + randSeed(fseed, 4) * 2.2);
    const frot = rot * (0.5 + randSeed(fseed, 5) * 1.1) + randSeed(fseed, 6) * 6;
    shard(data, N, fx, fy, fl, fw, frot, Lx, Ly, lz, T.AMBIENT);
  }

  cctx.putImageData(img, 0, 0);
  return { canvas: _canvas, N, surfaceR: L / 2 };
}
