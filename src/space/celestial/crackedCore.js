// ─────────────────────────────────────────────────────────────
// Shattered planetoid (POI, IN TUNING)
//
// A world cracked in two. An irregular rocky body split by a wide
// jagged rift; the two halves pulled apart with the molten core
// blazing in the gap (hot spine, churning turbulence, pulse). The cut
// walls glow heated. Core bleeds out: a halo past the silhouette plus
// molten plumes erupting from the rift into space. Rocky debris orbits
// the wreck, each chunk lit hot on its core-facing edge. Horrific by
// design. crackedConfig is pure. See [[Celestial Bodies]].
// ─────────────────────────────────────────────────────────────

import { fbm, randSeed } from './noise.js';
import { SCORCHED_CRUST_RGB, LAVA_RAMP_RGB } from './palette.js';
import { varyTuning } from './vary.js';

/** Shattered-planetoid look (baseline = center of variation). */
export const CRACKED_TUNING = {
  VARIANCE: 0.5,
  NATIVE: 96,
  SIZE: 0.74, // body radius (fraction of native/2)
  IRREGULAR: 0.28, // silhouette lumpiness
  LUMPS: 3,
  RIFT_W: 0.2, // rift half-width (fraction of native/2)
  RIFT_BULGE: 0.7, // how much the gap bulges at center vs ends
  HEAT_EDGE: 0.13, // heated molten-wall band (fraction of native/2)
  CORE_GLOW: 1.0,
  PLUMES: 3, // core-leak plumes erupting into space
  PLUME_LEN: 0.5, // plume length (fraction of native/2)
  DEBRIS: 7, // orbiting rocky chunks
  DEBRIS_RING: 1.1, // debris orbit radius (fraction of native/2)
  CRUST_DARK: 1.0,
  PULSE: 3,
  FLOW: 1.5,
  AMBIENT: 0.06,
  LIGHT_Z: 0.45,
  LIGHT_ANGLE: 35,
  ROT_SPEED: 0.2,
};

const CRACKED_VARY = [
  { key: 'IRREGULAR', lo: 0.15, hi: 0.42, spread: 0.5 },
  { key: 'RIFT_W', lo: 0.12, hi: 0.3, spread: 0.5 },
  { key: 'PLUMES', lo: 1, hi: 5, spread: 0.6, round: true },
  { key: 'DEBRIS', lo: 3, hi: 12, spread: 0.6, round: true },
];

const CORE_KEYS = Object.keys(LAVA_RAMP_RGB);

function clamp01(v) {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

/**
 * Discrete per-planetoid picks (pure, deterministic).
 * @param {number} seed
 * @returns {{ core: string, splitAngle: number }}
 */
export function crackedConfig(seed) {
  const core = CORE_KEYS[Math.floor(randSeed(seed, 661) * CORE_KEYS.length)];
  const splitAngle = randSeed(seed, 663) * Math.PI;
  return { core, splitAngle };
}

function silR(ang, seed, irr, lumps) {
  return 0.82 + irr * (fbm(Math.cos(ang) * lumps, Math.sin(ang) * lumps, seed, 3) - 0.3);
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

function drawDebris(data, N, ox, oy, size, drot, dseed, cdx, cdy, lz, lava, pulse, ambient) {
  const ca = Math.cos(-drot);
  const sa = Math.sin(-drot);
  const r = Math.ceil(size * 1.5) + 1;
  for (let py = Math.max(0, Math.floor(oy - r)); py <= Math.min(N - 1, Math.ceil(oy + r)); py++) {
    for (let px = Math.max(0, Math.floor(ox - r)); px <= Math.min(N - 1, Math.ceil(ox + r)); px++) {
      const dxw = px - ox;
      const dyw = py - oy;
      const dist = Math.sqrt(dxw * dxw + dyw * dyw);
      if (dist > size * 1.3) continue;
      const ux = dxw * ca - dyw * sa;
      const uy = dxw * sa + dyw * ca;
      const ang = Math.atan2(uy, ux);
      const rr = size * (0.62 + 0.45 * fbm(Math.cos(ang) * 3, Math.sin(ang) * 3, dseed, 2));
      if (dist > rr) continue;
      const dn = Math.min(1, dist / rr);
      const zn = Math.sqrt(Math.max(0, 1 - dn * dn));
      const diff = Math.max(0, zn * lz + 0.4); // soft fill
      const b = ambient + (1 - ambient) * Math.min(1, diff);
      const proj = (dxw * cdx + dyw * cdy) / (size || 1); // core-facing side
      const heat = clamp01(proj * pulse - 0.15);
      const edge = dist > rr - 0.8;
      let c = edge
        ? SCORCHED_CRUST_RGB[0]
        : SCORCHED_CRUST_RGB[Math.max(0, Math.min(5, Math.round(b * 5)))];
      if (heat > 0) {
        const lc = lava[Math.max(0, Math.min(5, Math.round((0.45 + 0.5 * heat) * 5)))];
        const t = Math.min(0.85, heat);
        c = [c[0] * (1 - t) + lc[0] * t, c[1] * (1 - t) + lc[1] * t, c[2] * (1 - t) + lc[2] * t];
      }
      const o = (py * N + px) * 4;
      data[o] = c[0];
      data[o + 1] = c[1];
      data[o + 2] = c[2];
      data[o + 3] = 255;
    }
  }
}

/**
 * Render a shattered planetoid to a native offscreen canvas.
 * @param {object} spec { seed, rotation?, lightAngle?, variant?, tuning? }
 * @returns {{ canvas: HTMLCanvasElement, N: number, surfaceR: number }}
 */
export function renderCrackedCore(spec) {
  const base = spec.tuning || CRACKED_TUNING;
  const seed = spec.seed >>> 0;
  const T = varyTuning(seed, base, CRACKED_VARY);
  const cfg = crackedConfig(seed);
  const coreKey = spec.variant != null ? CORE_KEYS[spec.variant % CORE_KEYS.length] : cfg.core;
  const lava = LAVA_RAMP_RGB[coreKey];
  const rot = spec.rotation || 0;

  const N = Math.max(48, Math.round(T.NATIVE));
  const cctx = ensureCanvas();
  _canvas.width = N;
  _canvas.height = N;
  const img = cctx.createImageData(N, N);
  const data = img.data;

  const cx = (N - 1) / 2;
  const cy = (N - 1) / 2;
  const half = N / 2;
  const R0 = half * T.SIZE;
  const la = (spec.lightAngle != null ? spec.lightAngle : T.LIGHT_ANGLE) * (Math.PI / 180);
  let lx = Math.cos(la);
  let ly = Math.sin(la);
  let lz = T.LIGHT_Z;
  const ll = Math.hypot(lx, ly, lz) || 1;
  lx /= ll;
  ly /= ll;
  lz /= ll;

  // Split frame: n = separation normal, a = rift long axis.
  const nx0 = Math.cos(cfg.splitAngle);
  const ny0 = Math.sin(cfg.splitAngle);
  const ax0 = -ny0;
  const ay0 = nx0;
  const pulse = 0.65 + 0.35 * Math.sin(rot * T.PULSE);
  const riftMax = T.RIFT_W * half;
  const heatBand = T.HEAT_EDGE * half;
  const haloLen = half * 0.24;

  // Pre-compute plumes erupting from the rift ends.
  const nP = Math.max(0, Math.round(T.PLUMES));
  const plumes = [];
  for (let i = 0; i < nP; i++) {
    const ps = (seed + i * 311 + 1) >>> 0;
    const baseAng =
      Math.atan2(ay0, ax0) + (i % 2 === 0 ? 0 : Math.PI) + (randSeed(ps, 1) - 0.5) * 0.7;
    plumes.push({
      dx: Math.cos(baseAng),
      dy: Math.sin(baseAng),
      len: T.PLUME_LEN * half * (0.55 + randSeed(ps, 2) * 0.9),
      w: 2.4 * (0.7 + randSeed(ps, 3) * 0.9),
      phase: randSeed(ps, 4) * 10,
    });
  }

  for (let py = 0; py < N; py++) {
    for (let px = 0; px < N; px++) {
      const o = (py * N + px) * 4;
      const dx = px - cx;
      const dy = py - cy;
      const dist = Math.sqrt(dx * dx + dy * dy);
      const ang = Math.atan2(dy, dx);
      const R = R0 * silR(ang, seed, T.IRREGULAR, T.LUMPS);
      const projN = dx * nx0 + dy * ny0;
      const projA = dx * ax0 + dy * ay0;

      const af = Math.max(-1.2, Math.min(1.2, projA / R0));
      const riftW = riftMax * (0.55 + 0.45 * (1 - af * af) * T.RIFT_BULGE);
      const rTop = riftW * (0.7 + 0.6 * fbm(projA * 0.18, 3, seed + 3, 2));
      const rBot = riftW * (0.7 + 0.6 * fbm(projA * 0.18, 8, seed + 4, 2));

      let c = null;
      let a = 0;

      if (dist < R) {
        if (projN <= rTop && projN >= -rBot) {
          // Open rift: molten core.
          const cc = 1 - Math.abs(projN) / (riftW || 1);
          const turb = fbm(projA * 0.2 - rot * T.FLOW, projN * 0.2, seed + 9, 3);
          let glow = clamp01(cc * T.CORE_GLOW * (0.45 + 0.75 * turb) * pulse);
          if (Math.abs(projN) < 1.5) glow = Math.max(glow, 0.92); // hot spine
          c = lava[Math.max(0, Math.min(5, Math.round(glow * 5)))];
          a = 255;
        } else {
          // Crust.
          const nx = dx / R0;
          const ny = dy / R0;
          const zn = Math.sqrt(Math.max(0, 1 - Math.min(1, nx * nx + ny * ny)));
          const diffuse = Math.max(0, nx * lx + ny * ly + zn * lz);
          const shade = (T.AMBIENT + (1 - T.AMBIENT) * diffuse) / T.CRUST_DARK;
          let cc = SCORCHED_CRUST_RGB[Math.max(0, Math.min(5, Math.round(clamp01(shade) * 5)))];
          const heatDist = projN > 0 ? projN - rTop : -rBot - projN;
          if (heatDist < heatBand) {
            const heat = clamp01((1 - heatDist / heatBand) * pulse);
            const lc = lava[Math.max(0, Math.min(5, Math.round((0.5 + 0.45 * heat) * 5)))];
            cc = [
              cc[0] * (1 - heat) + lc[0] * heat,
              cc[1] * (1 - heat) + lc[1] * heat,
              cc[2] * (1 - heat) + lc[2] * heat,
            ];
          }
          if (dist > R - 1) cc = SCORCHED_CRUST_RGB[0]; // edge
          c = cc;
          a = 255;
        }
      } else {
        // Space: core halo + plumes (emissive).
        let e = 0;
        if (Math.abs(projN) < riftW * 1.6 && dist < R + haloLen) {
          e += (1 - (dist - R) / haloLen) * (1 - Math.abs(projN) / (riftW * 1.6)) * 0.55 * pulse;
        }
        for (let i = 0; i < plumes.length; i++) {
          const p = plumes[i];
          const t = dx * p.dx + dy * p.dy;
          if (t < R0 * 0.55 || t > R0 + p.len) continue;
          const s = dx * -p.dy + dy * p.dx;
          const prog = (t - R0 * 0.55) / (p.len + R0 * 0.45);
          const wlim = p.w * (1 - prog * 0.85);
          if (wlim <= 0 || Math.abs(s) > wlim) continue;
          const spine = 1 - Math.abs(s) / wlim;
          const fl =
            0.5 + 0.6 * fbm(t * 0.18 - rot * T.FLOW * 1.4, s * 0.3 + p.phase, seed + 20 + i, 2);
          e += spine * (1 - prog) * fl * pulse * 0.85;
        }
        e = clamp01(e);
        if (e > 0.04) {
          c = lava[Math.max(0, Math.min(5, Math.round(e * 5)))];
          a = Math.min(255, Math.round(e * 1.25 * 255));
        }
      }

      if (c) {
        data[o] = c[0];
        data[o + 1] = c[1];
        data[o + 2] = c[2];
        data[o + 3] = a;
      } else {
        data[o + 3] = 0;
      }
    }
  }

  // Orbiting debris (drawn over space, lit hot on the core-facing edge).
  const nD = Math.max(0, Math.round(T.DEBRIS));
  for (let i = 0; i < nD; i++) {
    const ds = (seed + i * 53 + 7) >>> 0;
    const spin = randSeed(ds, 9) < 0.5 ? 1 : -1;
    const orbAng =
      rot * (0.35 + randSeed(ds, 1) * 0.5) * spin +
      i * ((Math.PI * 2) / nD) +
      randSeed(ds, 2) * 0.5;
    const rr = half * T.DEBRIS_RING * (0.82 + randSeed(ds, 3) * 0.42);
    const ox = cx + Math.cos(orbAng) * rr;
    const oy = cy + Math.sin(orbAng) * rr;
    const size = half * (0.035 + randSeed(ds, 4) * 0.06);
    const drot = rot * (0.5 + randSeed(ds, 5)) + randSeed(ds, 6) * 6;
    const cl = Math.hypot(cx - ox, cy - oy) || 1;
    drawDebris(
      data,
      N,
      ox,
      oy,
      size,
      drot,
      ds,
      (cx - ox) / cl,
      (cy - oy) / cl,
      lz,
      lava,
      pulse,
      T.AMBIENT,
    );
  }

  cctx.putImageData(img, 0, 0);
  return { canvas: _canvas, N, surfaceR: R0 };
}
