// ─────────────────────────────────────────────────────────────
// Asteroid / field (class, IN TUNING)
//
// Not a disc: an irregular rock. The silhouette is a closed wobbly
// outline whose radius per angle comes from circle-sampled fbm (so it
// is inherently periodic - no seam), with elongation. Lit from the
// star via a local sphere normal, mottled + cratered, with a dark
// edge, tumbling by rotation. COUNT > 1 renders a scattered field of
// them (each its own seed/size/spin). silhouetteRadius + asteroidConfig
// are pure (Node-testable). See [[Celestial Bodies]].
// ─────────────────────────────────────────────────────────────

import { fbm, randSeed } from './noise.js';
import { ROCK_RAMP_RGB } from './palette.js';
import { varyTuning } from './vary.js';

/** Asteroid look (baseline = center of variation). */
export const ASTEROID_TUNING = {
  VARIANCE: 0.5,
  NATIVE: 96,
  SIZE: 0.7, // single-asteroid radius (fraction of native/2)
  IRREGULAR: 0.45, // lump amplitude
  LUMPS: 3.0, // lump frequency around the rim
  ELONGATE: 0.4, // stretch along one axis
  CRATERS: 6,
  AMBIENT: 0.06,
  LIGHT_Z: 0.45,
  ALBEDO_LO: 0.42,
  COUNT: 1, // 1 = single rock; >1 = drifting field
  SPREAD: 0.7, // field scatter (fraction of native/2)
  LIGHT_ANGLE: 35,
  ROT_SPEED: 0.5,
};

const ASTEROID_VARY = [
  { key: 'SIZE', lo: 0.45, hi: 0.85, spread: 0.5 },
  { key: 'IRREGULAR', lo: 0.25, hi: 0.7, spread: 0.6 },
  { key: 'LUMPS', lo: 2, hi: 5, spread: 0.6 },
  { key: 'ELONGATE', lo: 0.1, hi: 0.7, spread: 0.6 },
  { key: 'CRATERS', lo: 2, hi: 12, spread: 0.6, round: true },
];

const ROCK_KEYS = Object.keys(ROCK_RAMP_RGB);

function clamp01(v) {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

/**
 * Discrete per-asteroid picks (pure, deterministic).
 * @param {number} seed
 * @returns {{ rock: string, phase: number }}
 */
export function asteroidConfig(seed) {
  const rock = ROCK_KEYS[Math.floor(randSeed(seed, 631) * ROCK_KEYS.length)];
  const phase = randSeed(seed, 632) * Math.PI * 2;
  return { rock, phase };
}

/**
 * Silhouette radius at angle (pure, periodic -> closed shape).
 * @param {number} ang
 * @param {number} seed
 * @param {object} T  ASTEROID_TUNING (or override)
 * @param {number} phase  elongation axis
 * @returns {number} radius as a fraction of the asteroid's bounding radius
 */
export function silhouetteRadius(ang, seed, T, phase) {
  const lump = fbm(Math.cos(ang) * T.LUMPS, Math.sin(ang) * T.LUMPS, seed, 3);
  let r = 0.6 + T.IRREGULAR * (lump - 0.35);
  r *= 1 + T.ELONGATE * 0.4 * Math.cos(2 * (ang - phase));
  return r < 0.15 ? 0.15 : r;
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

function drawOne(data, N, cx, cy, R, seed, rot, lx, ly, lz, T, ramp) {
  const cfg = asteroidConfig(seed);
  const minX = Math.max(0, Math.floor(cx - R - 1));
  const maxX = Math.min(N - 1, Math.ceil(cx + R + 1));
  const minY = Math.max(0, Math.floor(cy - R - 1));
  const maxY = Math.min(N - 1, Math.ceil(cy + R + 1));
  const nC = Math.round(T.CRATERS);

  for (let py = minY; py <= maxY; py++) {
    for (let px = minX; px <= maxX; px++) {
      const dx = px - cx;
      const dy = py - cy;
      const dist = Math.sqrt(dx * dx + dy * dy);
      if (dist > R) continue;
      const ang = Math.atan2(dy, dx) - rot; // tumble
      const rr = silhouetteRadius(ang, seed, T, cfg.phase) * R;
      if (dist > rr) continue;

      const nx = dx / rr;
      const ny = dy / rr;
      const d2 = Math.min(1, nx * nx + ny * ny);
      const zn = Math.sqrt(1 - d2);
      const diff = Math.max(0, nx * lx + ny * ly + zn * lz);
      const shade = T.AMBIENT + (1 - T.AMBIENT) * diff;

      const lon = Math.atan2(nx, zn) + rot;
      const lat = Math.asin(Math.max(-1, Math.min(1, ny)));
      let tone = 0.5 + (fbm(lon * 5, lat * 5, seed + 3, 3) - 0.5) * 0.55;
      const cosLat = Math.cos(lat);
      for (let i = 0; i < nC; i++) {
        const cLon = (randSeed(seed, i * 3 + 40) * 2 - 1) * Math.PI;
        const cLat = (randSeed(seed, i * 3 + 41) - 0.5) * Math.PI * 0.9;
        const cR = 0.18 + randSeed(seed, i * 3 + 42) * 0.4;
        let dl = lon - cLon;
        dl = ((dl + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
        const ddx = dl * cosLat;
        const ddy = lat - cLat;
        const d = Math.sqrt(ddx * ddx + ddy * ddy) / cR;
        if (d < 1) {
          if (d < 0.7) tone -= 0.32 * (1 - d / 0.7);
          else tone += 0.22 * (1 - (d - 0.7) / 0.3);
        }
      }
      tone = clamp01(tone);
      const bright = shade * (T.ALBEDO_LO + (1 - T.ALBEDO_LO) * tone);
      const edge = dist > rr - 1;
      const c = edge ? ramp[0] : ramp[Math.max(0, Math.min(5, Math.round(bright * 5)))];
      const o = (py * N + px) * 4;
      data[o] = c[0];
      data[o + 1] = c[1];
      data[o + 2] = c[2];
      data[o + 3] = 255;
    }
  }
}

/**
 * Render an asteroid (or a field of them) to a native offscreen canvas.
 * @param {object} spec { seed, rotation?, lightAngle?, variant?, tuning? }
 * @returns {{ canvas: HTMLCanvasElement, N: number, surfaceR: number }}
 */
export function renderAsteroid(spec) {
  const base = spec.tuning || ASTEROID_TUNING;
  const seed = spec.seed >>> 0;
  const T = varyTuning(seed, base, ASTEROID_VARY);
  const cfg = asteroidConfig(seed);
  const rock = spec.variant != null ? ROCK_KEYS[spec.variant % ROCK_KEYS.length] : cfg.rock;
  const ramp = ROCK_RAMP_RGB[rock];
  const rot = spec.rotation || 0;

  const N = Math.max(24, Math.round(T.NATIVE));
  const cctx = ensureCanvas();
  _canvas.width = N;
  _canvas.height = N;
  const img = cctx.createImageData(N, N);
  const data = img.data;

  const cx = (N - 1) / 2;
  const cy = (N - 1) / 2;
  const half = N / 2;
  const la = (spec.lightAngle != null ? spec.lightAngle : T.LIGHT_ANGLE) * (Math.PI / 180);
  let lx = Math.cos(la);
  let ly = Math.sin(la);
  let lz = T.LIGHT_Z;
  const ll = Math.hypot(lx, ly, lz) || 1;
  lx /= ll;
  ly /= ll;
  lz /= ll;

  const count = Math.max(1, Math.round(T.COUNT));
  if (count === 1) {
    drawOne(data, N, cx, cy, half * T.SIZE * 0.92, seed, rot, lx, ly, lz, T, ramp);
  } else {
    for (let i = 0; i < count; i++) {
      const aseed = (seed + i * 131) >>> 0;
      const ax = cx + (randSeed(aseed, 1) - 0.5) * 2 * T.SPREAD * half;
      const ay = cy + (randSeed(aseed, 2) - 0.5) * 2 * T.SPREAD * half;
      const ar = half * (0.1 + randSeed(aseed, 3) * 0.16);
      const arot = rot * (0.6 + randSeed(aseed, 4) * 0.9) + randSeed(aseed, 5) * 6;
      const arock = ROCK_RAMP_RGB[ROCK_KEYS[Math.floor(randSeed(aseed, 6) * ROCK_KEYS.length)]];
      drawOne(data, N, ax, ay, ar, aseed, arot, lx, ly, lz, T, arock);
    }
  }

  cctx.putImageData(img, 0, 0);
  return { canvas: _canvas, N, surfaceR: half * T.SIZE };
}
