// ─────────────────────────────────────────────────────────────
// Neutron star / pulsar (exotic class, IN TUNING) - deep pass
//
// Emissive, no external light. A tiny intensely-bright core with
// rotating surface hotspots (fast spin), twin polar jets along a
// seeded tilted axis that FLASH like a lighthouse (rapid pulsar
// strobe) and carry plasma KNOTS traveling outward, a bloom that
// pulses with the spin, and an optional thin equatorial accretion
// ring. neutronConfig is pure. See [[Celestial Bodies]].
// ─────────────────────────────────────────────────────────────

import { fbm, hash2, randSeed } from './noise.js';
import { NEUTRON_RAMP_RGB } from './palette.js';
import { varyTuning } from './vary.js';

/** Neutron-star look (baseline = center of variation). Fast spin. */
export const NEUTRON_TUNING = {
  VARIANCE: 0.5,
  NATIVE: 96,
  CORE: 0.1, // core radius (fraction of native/2)
  JET_LEN: 0.95, // jet length (fraction of native/2)
  JET_W: 0.07, // jet half-width (fraction of native/2)
  JET_ANGLE: 0, // SPIN-axis lean from vertical (deg; varies by seed)
  MAG_TILT: 55, // magnetic-axis misalignment from the spin axis (deg) -> cone half-angle
  JET_SPIN: 2.0, // cone-sweep rate (lighthouse; multiplies the spin)
  GLOW: 0.7, // core bloom strength
  KNOT_SPEED: 3.2, // plasma-knot travel speed along the beams
  RING_CHANCE: 0.4, // probability of an equatorial accretion ring
  ROT_SPEED: 4.0, // FAST spin (drives the cone sweep + hotspots + knots)
};

const NEUTRON_VARY = [
  { key: 'CORE', lo: 0.07, hi: 0.15, spread: 0.5 },
  { key: 'JET_LEN', lo: 0.6, hi: 1.0, spread: 0.6 },
  { key: 'JET_W', lo: 0.04, hi: 0.11, spread: 0.5 },
  { key: 'JET_ANGLE', lo: -42, hi: 42, spread: 0.8 },
  { key: 'MAG_TILT', lo: 32, hi: 82, spread: 0.7 },
];

const NEUTRON_COLORS = Object.keys(NEUTRON_RAMP_RGB);

function clamp01(v) {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

/**
 * Discrete per-neutron-star picks (pure, deterministic).
 * @param {number} seed
 * @param {number} [ringChance]
 * @returns {{ color: string, hasRing: boolean }}
 */
export function neutronConfig(seed, ringChance) {
  const color = NEUTRON_COLORS[Math.floor(randSeed(seed, 521) * NEUTRON_COLORS.length)];
  const hasRing = randSeed(seed, 522) < (ringChance != null ? ringChance : 0.4);
  return { color, hasRing };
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

/**
 * Render a neutron star to a native-resolution offscreen canvas.
 * @param {object} spec { seed, rotation?, variant?, tuning? }
 * @returns {{ canvas: HTMLCanvasElement, N: number, surfaceR: number }}
 */
export function renderNeutronStar(spec) {
  const base = spec.tuning || NEUTRON_TUNING;
  const seed = spec.seed >>> 0;
  const T = varyTuning(seed, base, NEUTRON_VARY);
  const cfg = neutronConfig(seed, T.RING_CHANCE);
  const color =
    spec.variant != null ? NEUTRON_COLORS[spec.variant % NEUTRON_COLORS.length] : cfg.color;
  const ramp = NEUTRON_RAMP_RGB[color];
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
  const coreR = half * T.CORE;
  const jetLen = half * T.JET_LEN;
  const jetW = half * T.JET_W;

  // Pulsar geometry (researched): a FIXED spin axis S (screen-plane lean psi); the
  // magnetic axis M is tilted from S by MAG_TILT and PRECESSES around it with the
  // spin phase, so the twin beams sweep a CONE - foreshortening as they tip toward
  // / away from the viewer and flashing the core when a beam points at us. The beams
  // ride M (not the spin axis), and they trace a cone, not a flat propeller spin.
  const psi = T.JET_ANGLE * (Math.PI / 180);
  const alpha = T.MAG_TILT * (Math.PI / 180);
  const phi = rot * T.JET_SPIN;
  const Sx = Math.sin(psi);
  const Sy = -Math.cos(psi);
  const Ux = Math.cos(psi); // in-plane axis perpendicular to S
  const Uy = Math.sin(psi);
  const ca = Math.cos(alpha);
  const sa = Math.sin(alpha);
  // M = cosA*S + sinA*(cos(phi)*U + sin(phi)*Z), Z = out-of-screen depth
  const Mx = ca * Sx + sa * Math.cos(phi) * Ux;
  const My = ca * Sy + sa * Math.cos(phi) * Uy;
  const Mz = sa * Math.sin(phi);
  const fPlane = Math.max(0.0001, Math.hypot(Mx, My)); // in-plane fraction (foreshorten)
  const jx = Mx / fPlane;
  const jy = My / fPlane; // projected unit beam direction
  const jetLenEff = jetLen * fPlane; // shorter as the beam tips toward/away
  const beamFlash = Math.pow(Math.abs(Mz), 1.4); // ~1 when a beam aims at the viewer
  // side-on beams are longest/brightest; the core flashes when a beam aims at us
  const jetGain = 0.3 + 0.7 * (1 - beamFlash);
  const bloomGain = 0.55 + 0.65 * beamFlash;

  const ringR = half * 0.46;
  const ringTh = Math.max(1, half * 0.05);

  for (let py = 0; py < N; py++) {
    for (let px = 0; px < N; px++) {
      const dx = px - cx;
      const dy = py - cy;
      const distC = Math.sqrt(dx * dx + dy * dy);
      const o = (py * N + px) * 4;

      const along = dx * jx + dy * jy; // along the projected magnetic beam
      const perp = -dx * jy + dy * jx;
      const aalong = Math.abs(along);
      const salong = dx * Sx + dy * Sy; // along the FIXED spin axis (for the ring)

      let c = null;
      let a = 0;

      if (distC <= coreR) {
        // tiny dense hot core: fine surface texture + two rotating hotspots
        const nz = Math.sqrt(Math.max(0, 1 - (distC / coreR) ** 2));
        const sang = Math.atan2(dy, dx);
        const hs =
          Math.pow(Math.max(0, Math.cos(sang - rot)), 8) +
          Math.pow(Math.max(0, Math.cos(sang - rot + Math.PI)), 8);
        const g = fbm(dx * 0.5, dy * 0.5, seed + 3, 2) - 0.245;
        const b = clamp01(0.7 + 0.24 * nz + 0.26 * hs + 0.5 * g + 0.28 * beamFlash);
        c = ramp[Math.max(0, Math.min(5, Math.round(b * 5)))];
        a = 255;
      } else {
        const width = jetW * (0.5 + 0.6 * (aalong / jetLenEff));
        const inJet = aalong > coreR * 0.4 && aalong <= jetLenEff && Math.abs(perp) <= width;
        if (inJet) {
          // pulsar beam: hot spine + cooler edges, granular knots travelling out,
          // strobing; the edge is dithered for a pixel-art falloff (no soft alpha)
          const spine = 1 - Math.abs(perp) / width;
          const taper = clamp01(1 - aalong / jetLenEff);
          const knot = clamp01(
            (fbm(aalong * 0.34 - rot * T.KNOT_SPEED, perp * 0.3 + (seed % 7), seed + 7, 3) - 0.05) *
              2.3,
          );
          const dens = spine * taper * jetGain * (0.45 + 0.85 * knot);
          const b = clamp01(0.32 + 0.95 * dens);
          if (spine > 0.55 || hash2(px, py, seed + 5) < 0.35 + 0.8 * dens) {
            c = ramp[Math.max(1, Math.min(5, Math.round(b * 5)))];
            a = 255;
          }
        }
        if (!c) {
          // optional equatorial ring + COMPACT dithered bloom (stippled, not a
          // smooth alpha gradient) - matches the surface/corona pixel language
          let ringB = 0;
          if (cfg.hasRing && Math.abs(salong) < ringTh && distC > coreR) {
            const rr = Math.abs(distC - ringR);
            if (rr < ringTh) ringB = (1 - rr / ringTh) * 0.7;
          }
          const gv = 0.6 + 0.8 * fbm(dx * 0.3, dy * 0.3, seed + 19, 2);
          const glow = T.GLOW * bloomGain * Math.exp(-distC / (coreR * 2.1)) * gv;
          const b = Math.max(ringB, glow);
          if (b > 0.06 && (ringB > 0.2 || hash2(px, py, seed + 31) < clamp01(b * 1.3))) {
            c = ramp[Math.max(1, Math.min(5, Math.round((0.3 + 0.8 * b) * 5)))];
            a = 255;
          }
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

  cctx.putImageData(img, 0, 0);
  return { canvas: _canvas, N, surfaceR: coreR };
}
