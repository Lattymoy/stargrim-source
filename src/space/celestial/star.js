// ─────────────────────────────────────────────────────────────
// Star (celestial body #1, re-opened 2026-05-30 for the 3-state redesign)
//
// Emissive pixel-art disc on a fake-sphere lon/lat: limb darkening +
// fbm granulation + flares + a dithered pixel corona, scrolling as it
// rotates. Deterministic from seed + state + time.
//
// ONE baseline colour ramp. The three STATES (overactive / active /
// dying) differ by BEHAVIOUR, not hue - that reads danger far more
// honestly than colour. The corona has its own clock (independent of
// spin): Active breathes slow and even, Overactive thrashes, Dying
// barely stirs and comes apart in broken arcs. Per-state knobs live in
// STAR_STATES; features layer on one at a time (corona, flares,
// sunspots, dying pulse, OA streaks).
//
// renderStar returns the BODY canvas only (surface + corona). The soft
// radial bloom is a scene-scale effect the caller owns.
//
// See [[Celestial Bodies]]. Browser-only (uses an offscreen canvas).
// ─────────────────────────────────────────────────────────────

import { fbm, hash2 } from './noise.js';
import { STAR_RAMP_RGB } from './palette.js';
import { varyTuning } from './vary.js';

const TWO_PI = Math.PI * 2;

/** Shared surface look. The 3 states bend away from this baseline. */
export const STAR_TUNING = {
  VARIANCE: 0.6, // 0 = exact baseline; >0 spreads instances by seed
  NATIVE: 56, // native render diameter (px)
  SURFACE: 0.72, // surface disc radius as fraction of native/2
  LIMB: 0.55, // limb darkening exponent
  GRAN_FREQ: 5.5, // granulation noise frequency
  GRAN_OCT: 3, // granulation octaves
  GRAN_LO: 0.62, // granulation brightness floor
  FLARE_FREQ: 4.0, // surface flare noise frequency
  FLARE_THRESH: 0.74, // higher = sparser surface flares
  FLARE_BOOST: 0.35, // brightness add at a surface flare
  CORONA: 0.98, // baseline corona outer radius (fraction of native/2)
  CORONA_DENSITY: 0.5, // baseline dithered corona density
  ROT_SPEED: 0.22, // rotation rad/s (scene-driven)
};

// ── The three states ──
// Behaviour-only differentiators. Each knob is read by renderStar; knobs
// for features not yet built are present so the shape stays stable as we
// layer them in. Tuned with Mac on-device, not locked.
export const STAR_STATES = {
  // Too much: oversized thrashing corona (no calm breath), constant big
  // prominences off the limb, frequent bright surface flares, and the
  // occasional whole-disc flash when a big one lets go. (Streaks + blown core
  // land in a later stage.)
  overactive: {
    rotMul: 1.3,
    coronaReach: 1.14,
    coronaDensity: 0.85,
    coronaBreathAmp: 0.0,
    coronaBreathRate: 0.0,
    coronaDrift: 2.6,
    coronaWrithe: 0.55,
    coronaBroken: 0,
    arcThresh: 0,
    flareThresh: 0.5,
    flareBoost: 0.6,
    flareRate: 1.4,
    promReach: 0.55,
    promFreq: 5,
    promRate: 0.9,
    promThresh: 0.3,
    flashChance: 0.12,
    flashBoost: 0.5,
    flashRate: 0.25,
    // sunspots: a held magnetic field. Overactive has none - pure churn.
    spotDensity: 0.0,
    spotFreq: 0,
    spotDark: 0.0,
    spotGrow: 0.0,
    // abnormal wrong-spectrum streaks: blue + red bands cutting across the disc
    // and bleeding into the corona, shimmering on their own clock (not spin).
    streakAmt: 1.0,
    streakFreq: 3.5,
    streakDrift: 0.7,
    coreBlowout: 0.7, // overbright blown-out white core
  },
  // Prime: slow even corona breath, modest occasional flares + the odd small
  // prominence. The reference the others bend from.
  active: {
    rotMul: 1.0,
    coronaReach: 0.98,
    coronaDensity: 0.5,
    coronaBreathAmp: 0.1,
    coronaBreathRate: 0.55,
    coronaDrift: 0.22,
    coronaWrithe: 0.0,
    coronaBroken: 0,
    arcThresh: 0,
    flareThresh: 0.74,
    flareBoost: 0.35,
    flareRate: 0.4,
    promReach: 0.18,
    promFreq: 7,
    promRate: 0.3,
    promThresh: 0.4,
    flashChance: 0.0,
    flashBoost: 0.0,
    flashRate: 0.0,
    spotDensity: 0.06, // a few small specks drifting past
    spotFreq: 7,
    spotDark: 0.45,
    spotGrow: 0.0,
  },
  // Going out: corona nearly gone (a couple of ragged arcs), dead-calm limb -
  // nothing thrown off. (Pulse / sunspots / rim-cool land next; the pulse will
  // let the arcs wink out at the trough.)
  dying: {
    rotMul: 0.6,
    coronaReach: 0.84,
    coronaDensity: 0.16,
    coronaBreathAmp: 0.05,
    coronaBreathRate: 0.18,
    coronaDrift: 0.08,
    coronaWrithe: 0.0,
    coronaBroken: 1,
    arcThresh: 0.3,
    flareThresh: 5.0,
    flareBoost: 0.0,
    flareRate: 0.0,
    promReach: 0.0,
    promFreq: 0,
    promRate: 0,
    promThresh: 9,
    flashChance: 0.0,
    flashBoost: 0.0,
    flashRate: 0.0,
    spotDensity: 0.16, // big cold blotches, mottled + sick
    spotFreq: 4,
    spotDark: 0.6,
    spotGrow: 1.0, // grow across the pulse cycle
    // dying pulse: slow labored brightness swell, capped low (never white-hot)
    pulseAmp: 0.5,
    pulseRate: 0.22,
    brightCap: 0.7, // ceiling on surface brightness -> no hot white core
    rimCool: 1.0, // cool the rim toward ember-red, stronger at the trough
  },
};

let _canvas = null;
let _ctx = null;
function ensureCanvas() {
  if (!_canvas) {
    _canvas = document.createElement('canvas');
    _ctx = /** @type {CanvasRenderingContext2D} */ (_canvas.getContext('2d'));
  }
  return _ctx;
}

/**
 * Render a star body to a native-resolution offscreen canvas.
 * @param {object} spec
 * @param {string} spec.classId   star STATE id (key of STAR_STATES)
 * @param {number} spec.seed       deterministic surface seed
 * @param {number} [spec.rotation] rotation in radians
 * @param {number} [spec.time]     animation clock in seconds (corona/pulse)
 * @param {object} [spec.tuning]   override of STAR_TUNING (for the tuner)
 * @returns {{ canvas: HTMLCanvasElement, N: number, surfaceR: number }}
 */
export function renderStar(spec) {
  const STAR_VARY = [
    { key: 'GRAN_FREQ', lo: 3, hi: 9, spread: 0.5 },
    { key: 'FLARE_THRESH', lo: 0.6, hi: 0.85, spread: 0.5 },
    { key: 'GRAN_LO', lo: 0.5, hi: 0.75, spread: 0.4 },
  ];

  const base = spec.tuning || STAR_TUNING;
  const seed = spec.seed >>> 0;
  const T = varyTuning(seed, base, STAR_VARY);
  const S = STAR_STATES[spec.classId] || STAR_STATES.active;
  const time = spec.time || 0;
  const rotation = (spec.rotation || 0) * S.rotMul;
  const ramp = STAR_RAMP_RGB;

  const N = Math.max(8, Math.round(T.NATIVE));
  const cctx = ensureCanvas();
  _canvas.width = N;
  _canvas.height = N;
  const img = cctx.createImageData(N, N);
  const data = img.data;

  const cx = (N - 1) / 2;
  const cy = (N - 1) / 2;
  const half = N / 2;
  const surfaceR = half * T.SURFACE;

  // Corona's own clock: slow even breath (active), or none (overactive
  // thrashes instead), or a faint stir (dying).
  const breath = 1 + S.coronaBreathAmp * Math.sin(time * S.coronaBreathRate * TWO_PI);

  // Overactive only: when a big flare lets go the whole disc flashes for a
  // beat (per-interval hash trigger gated by flashChance, quick decay).
  let flash = 0;
  if (S.flashChance > 0) {
    const k = Math.floor(time * S.flashRate);
    if (hash2(k, 7, seed + 0x4242) < S.flashChance) {
      const frac = time * S.flashRate - k;
      const spike = Math.max(0, 1 - frac * 4);
      flash = S.flashBoost * spike * spike;
    }
  }

  // Dying only: a slow, irregular, labored pulse. 0 = trough (cold, nearly
  // dead), 1 = a faint swell. Two sines beat for an uneven rhythm.
  let pulse = 1;
  if (S.pulseAmp > 0) {
    const p1 = Math.sin(time * S.pulseRate * TWO_PI);
    const p2 = Math.sin(time * S.pulseRate * TWO_PI * 0.37 + 1.3);
    pulse = 0.5 + 0.5 * (0.7 * p1 + 0.3 * p2);
  }
  // The photosphere contracts a touch at the trough - the limb breathes.
  const sR = S.pulseAmp > 0 ? surfaceR * (1 - 0.06 * (1 - pulse)) : surfaceR;

  for (let py = 0; py < N; py++) {
    for (let px = 0; px < N; px++) {
      const dx = px - cx;
      const dy = py - cy;
      const dist = Math.sqrt(dx * dx + dy * dy);
      const o = (py * N + px) * 4;

      if (dist <= sR) {
        // fake-sphere lon/lat so granulation wraps + rotates
        const nx = dx / sR;
        const ny = dy / sR;
        const d2 = Math.min(1, nx * nx + ny * ny);
        const z = Math.sqrt(1 - d2);
        const lon = Math.atan2(nx, z) + rotation;
        const lat = Math.asin(Math.max(-1, Math.min(1, ny)));

        const ld = Math.pow(z, T.LIMB);
        const g = fbm(lon * T.GRAN_FREQ, lat * T.GRAN_FREQ, seed, T.GRAN_OCT);
        let b = ld * (T.GRAN_LO + (1 - T.GRAN_LO) * g);
        const fl = fbm(
          lon * T.FLARE_FREQ + time * S.flareRate + 19.3,
          lat * T.FLARE_FREQ - 7.1,
          seed ^ 0x9e37,
          2,
        );
        if (fl > S.flareThresh) b += S.flareBoost * ld;
        // sunspots: cooler dark blotches, drifting with rotation (lon carries it)
        if (S.spotDensity > 0) {
          const sp = fbm(lon * S.spotFreq + 5.0, lat * S.spotFreq - 9.0, seed ^ 0x51e3, 2);
          const thr = 0.46 - S.spotDensity - S.spotGrow * 0.08 * (1 - pulse); // grow at the trough
          if (sp > thr) {
            const k = Math.min(1, (sp - thr) / 0.12); // soft core
            b *= 1 - S.spotDark * k;
          }
        }
        if (S.coreBlowout > 0) b += S.coreBlowout * Math.pow(z, 4) * 0.5; // blown core
        if (S.pulseAmp > 0) b *= 1 - S.pulseAmp * (1 - pulse); // labored swell
        b += flash * ld;
        const cap = S.brightCap == null ? 1 : S.brightCap;
        b = Math.max(0, Math.min(cap, b));

        const idx = Math.max(0, Math.min(5, Math.round(b * 5)));
        const c = ramp[idx];
        const rr = c[0];
        let gg = c[1],
          bb = c[2];
        // dying rim cools toward ember-red near the limb, worse at the trough
        if (S.rimCool > 0) {
          const coolK = S.rimCool * Math.pow(1 - z, 1.6) * (0.55 + 0.45 * (1 - pulse));
          gg *= 1 - coolK * 0.6;
          bb *= 1 - coolK * 0.85;
        }
        data[o] = rr;
        data[o + 1] = gg;
        data[o + 2] = bb;
        data[o + 3] = 255;
        continue;
      }

      // ── animated corona ──
      const ang = Math.atan2(dy, dx);
      // per-angle outer reach: breath (active) + thrash writhe (overactive)
      let reach = S.coronaReach * breath;
      if (S.coronaWrithe > 0) {
        const w = fbm(Math.cos(ang) * 4, Math.sin(ang) * 4 + time * S.coronaDrift, seed + 13, 2);
        reach *= 1 + S.coronaWrithe * (w - 0.245); // fbm mean ~0.245
      }
      const coronaR = half * Math.max(T.SURFACE + 0.02, reach);

      const promReachR = sR + S.promReach * half;
      const outerR = Math.max(coronaR, promReachR);
      if (dist > outerR) {
        data[o + 3] = 0;
        continue;
      }

      let cr = 0,
        cg = 0,
        cb = 0,
        ca = 0;

      // dithered corona
      if (dist <= coronaR) {
        const t = (coronaR - dist) / (coronaR - sR);
        const streak = fbm(
          Math.cos(ang) * 3 + 50 + time * S.coronaDrift,
          Math.sin(ang) * 3 - 30,
          seed + 5,
          2,
        );
        let dens = S.coronaDensity * t * (0.6 + 0.8 * streak) * breath;
        // dying: the broken arcs wink out entirely at the pulse trough
        if (S.pulseAmp > 0) dens *= Math.max(0, pulse * 1.3 - 0.15);
        if (S.coronaBroken) {
          const arc = fbm(Math.cos(ang) * 1.5, Math.sin(ang) * 1.5, seed + 7, 2);
          if (arc < S.arcThresh) dens = 0;
        }
        if (dens > 0 && hash2(px, py, seed + 999) < dens) {
          const idx = t > 0.6 ? 2 : t > 0.3 ? 1 : 0;
          const c = ramp[idx];
          cr = c[0];
          cg = c[1];
          cb = c[2];
          ca = Math.round(120 + 135 * t);
        }
      }

      // prominences: bright plasma tongues anchored at the limb, fading out
      if (S.promReach > 0 && dist <= promReachR) {
        const pr = (dist - sR) / (S.promReach * half);
        const site = fbm(ang * S.promFreq + time * S.promRate, 0, seed + 21, 2);
        if (site > S.promThresh) {
          const shape = fbm(ang * S.promFreq * 1.7 + time * S.promRate * 1.3, pr * 3, seed + 23, 2);
          const inten = (site - S.promThresh) * 3 * Math.max(0, 1 - pr) * (0.4 + 1.2 * shape);
          if (inten > 0.5) {
            const idx = inten > 1.1 ? 5 : inten > 0.8 ? 4 : 3;
            const c = ramp[idx];
            const pa = Math.round(Math.min(255, 150 + 160 * Math.max(0, 1 - pr)));
            if (pa > ca) {
              cr = c[0];
              cg = c[1];
              cb = c[2];
              ca = pa;
            }
          }
        }
      }

      if (ca > 0) {
        data[o] = cr;
        data[o + 1] = cg;
        data[o + 2] = cb;
        data[o + 3] = ca;
      } else {
        data[o + 3] = 0;
      }
    }
  }

  // Overactive abnormal streaks: a post-pass so the wrong-spectrum bands cut
  // across everything that's lit (disc, corona, prominences) on their own clock.
  if (S.streakAmt > 0) {
    for (let py = 0; py < N; py++) {
      for (let px = 0; px < N; px++) {
        const o = (py * N + px) * 4;
        if (data[o + 3] === 0) continue;
        const sx = (px - cx) / half;
        const sy = (py - cy) / half;
        const sb = fbm(
          sx * S.streakFreq + time * S.streakDrift,
          sy * S.streakFreq * 0.5 + 3,
          seed ^ 0x7b1,
          2,
        );
        const srd = fbm(
          sx * S.streakFreq - time * S.streakDrift * 0.8 + 11,
          sy * S.streakFreq * 0.5 - 5,
          seed ^ 0x3c9,
          2,
        );
        const bk = Math.min(0.8, Math.max(0, (sb - 0.33) * 5) * S.streakAmt);
        const rk = Math.min(0.8, Math.max(0, (srd - 0.33) * 5) * S.streakAmt);
        if (bk <= 0 && rk <= 0) continue;
        let r = data[o],
          g = data[o + 1],
          bl = data[o + 2];
        r += (90 - r) * bk + (255 - r) * rk;
        g += (150 - g) * bk + (50 - g) * rk;
        bl += (255 - bl) * bk + (40 - bl) * rk;
        data[o] = r;
        data[o + 1] = g;
        data[o + 2] = bl;
      }
    }
  }

  cctx.putImageData(img, 0, 0);
  return { canvas: _canvas, N, surfaceR };
}
