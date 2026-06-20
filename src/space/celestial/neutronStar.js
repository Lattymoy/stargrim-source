// ─────────────────────────────────────────────────────────────
// Neutron star / pulsar (exotic class) — high-fidelity dread pass
//
// Emissive, no external light. A tiny intensely-dense core in oppressive
// black, ringed by a gravitational-lensing PHOTON RING (the higher-order
// image of light orbiting the star), a warped Doppler-beamed ACCRETION
// DISK (inclined ellipse, hot inner → cool outer, the back arc lifted by
// lensing), a tangled multipolar MAGNETOSPHERE haze, twin pulsar BEAMS
// that sweep a cone like a lighthouse, blinding POLE HOTSPOTS, occasional
// magnetar STARQUAKE flares, and a redshifted HALO bleeding into the void.
//
// Tuning LOCKED via prototypes/neutron-star.html (Mac, 2026-06-19). NATIVE is
// the resolution CAP; the live render matches the on-screen draw size (the
// star is drawn small, so this is full visible quality) and the sprite is
// re-rendered at ~24fps (a slow object — the throttle is invisible) so the
// per-frame cost stays mobile-safe. neutronConfig is pure. See [[Celestial Bodies]].
// ─────────────────────────────────────────────────────────────

import { fbm, hash2, randSeed } from './noise.js';
import { NEUTRON_RAMP_RGB } from './palette.js';

/** Neutron-star look (LOCKED). Fraction-based, so it transfers across resolutions. */
export const NEUTRON_TUNING = {
  NATIVE: 240, // resolution CAP (live render matches the draw size, clamped to this)
  CORE: 0.055, // core radius (fraction of native/2)
  GLOW: 1.15, // core bloom
  RING_R: 0.1, // gravitational-lensing photon-ring radius
  RING_INT: 0.6, // photon-ring intensity
  DISK_IN: 0.18, // accretion-disk inner radius
  DISK_OUT: 0.605, // accretion-disk outer radius
  DISK_TILT: 0.31, // disk vertical compression (edge-on → flat)
  DISK_BRIGHT: 0.85, // disk brightness
  DOPPLER: 0.55, // disk Doppler beaming (approaching side brighter)
  LENS_LIFT: 0.6, // lensed back-arc lift (the halo over the top)
  FIELD: 0.7, // tangled-magnetosphere intensity
  BEAM_INT: 1.8, // pulsar-beam intensity
  BEAM_W: 0.055, // pulsar-beam half-width
  BEAM_LEN: 0.75, // pulsar-beam length (fraction of the sprite radius; was a fixed 1.05)
  MAG_TILT: 22, // magnetic-axis misalignment → cone half-angle
  SWEEP: 10, // cone-sweep rate (lighthouse; multiplies the spin)
  SPIN: 8, // core hotspot spin rate
  HOTSPOT: 0.95, // pole-hotspot intensity
  QUAKE: 0.8, // magnetar starquake flare intensity
  HALO: 1.2, // redshift-halo intensity
};

const NEUTRON_COLORS = Object.keys(NEUTRON_RAMP_RGB);

function clamp01(v) {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}
const mix = (a, b, t) => a + (b - a) * t;
function lerpC(a, b, t) {
  return [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];
}
function addC(acc, c, w) {
  acc[0] += c[0] * w;
  acc[1] += c[1] * w;
  acc[2] += c[2] * w;
}

/**
 * Discrete per-neutron-star picks (pure, deterministic). The renderer uses `color`
 * for the per-seed colorway (ice/violet/white); `spec.variant` overrides it for previews.
 * @param {number} seed
 * @param {number} [ringChance]
 * @returns {{ color: string, hasRing: boolean }}
 */
export function neutronConfig(seed, ringChance) {
  const color = NEUTRON_COLORS[Math.floor(randSeed(seed, 521) * NEUTRON_COLORS.length)];
  const hasRing = randSeed(seed, 522) < (ringChance != null ? ringChance : 0.4);
  return { color, hasRing };
}

// ── matched-resolution + ~24fps throttle (see header) ──
const N_MIN = 64;
const N_STEP = 8; // quantise N so tiny draw-size jitter doesn't thrash the cache
const THROTTLE_MS = 1000 / 24;
function pickN(drawPx, cap) {
  if (!drawPx || drawPx <= 0) return cap; // no size hint (star map / schematic / editor) → full cap
  const t = Math.round((drawPx * 1.12) / N_STEP) * N_STEP; // ~1.12× supersample, quantised
  return Math.max(N_MIN, Math.min(cap, t));
}

let _cv = null;
let _cx = null;
let _key = '';
let _time = -1e9;
let _cN = 0;
let _cSR = 0;
function ensure(N) {
  if (!_cv) {
    _cv = document.createElement('canvas');
    _cx = /** @type {CanvasRenderingContext2D} */ (_cv.getContext('2d'));
  }
  if (_cv.width !== N || _cv.height !== N) {
    _cv.width = N;
    _cv.height = N;
  }
  return _cx;
}

/**
 * Render a neutron star to an offscreen canvas (matched to the draw size, throttled).
 * @param {object} spec { seed, rotation?, variant?, tuning?, drawPx? }
 * @returns {{ canvas: HTMLCanvasElement, N: number, surfaceR: number }}
 */
export function renderNeutronStar(spec) {
  const T = spec.tuning || NEUTRON_TUNING;
  const seed = spec.seed >>> 0;
  const rot = spec.rotation || 0;
  const color =
    spec.variant != null
      ? NEUTRON_COLORS[spec.variant % NEUTRON_COLORS.length]
      : neutronConfig(seed).color; // per-seed colorway (ice/violet/white) — random generation

  const cap = Math.max(N_MIN, Math.round(T.NATIVE));
  const N = pickN(spec.drawPx, cap);

  // throttle: re-render the sprite at ~24fps; return the cache otherwise (same star/size/colour).
  const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const key = `${seed}:${N}:${color}`;
  if (_cv && key === _key && now - _time < THROTTLE_MS) {
    return { canvas: _cv, N: _cN, surfaceR: _cSR };
  }

  const ramp = NEUTRON_RAMP_RGB[color];
  const cctx = ensure(N);
  const img = cctx.createImageData(N, N);
  const data = img.data;

  const cx = (N - 1) / 2;
  const cy = (N - 1) / 2;
  const half = N / 2;
  const coreR = half * T.CORE;
  const ringR = half * T.RING_R;
  const ringTh = Math.max(1.2, half * 0.018);
  const diskIn = half * T.DISK_IN;
  const diskOut = half * T.DISK_OUT;
  const squash = T.DISK_TILT;

  const dark = ramp[0],
    deep = ramp[1],
    cool = ramp[2],
    bright = ramp[4],
    hot = ramp[5];
  const violet = [120, 90, 200]; // redshift / sickly tint
  void dark;

  // pulsar geometry: fixed spin axis S (lean psi); magnetic axis M tilted by alpha and
  // precessing around S with the spin phase → twin beams sweep a cone (lighthouse).
  const psi = -40 * (Math.PI / 180);
  const alpha = T.MAG_TILT * (Math.PI / 180);
  const phi = rot * T.SWEEP;
  const Sx = Math.sin(psi),
    Sy = -Math.cos(psi);
  const Ux = Math.cos(psi),
    Uy = Math.sin(psi);
  const Mx = Math.cos(alpha) * Sx + Math.sin(alpha) * Math.cos(phi) * Ux;
  const My = Math.cos(alpha) * Sy + Math.sin(alpha) * Math.cos(phi) * Uy;
  const Mz = Math.sin(alpha) * Math.sin(phi);
  const fPlane = Math.max(0.0001, Math.hypot(Mx, My));
  const jx = Mx / fPlane,
    jy = My / fPlane;
  const beamLen = half * T.BEAM_LEN * fPlane;
  const beamFlash = Math.pow(Math.abs(Mz), 1.4);
  const beamGain = (0.35 + 0.65 * (1 - beamFlash)) * T.BEAM_INT;
  const coreFlash = 0.6 + 0.7 * beamFlash;

  const poleR = coreR * 0.85;
  const polA = [poleR * jx, poleR * jy];
  const polB = [-poleR * jx, -poleR * jy];
  const poleW = Math.max(1.4, coreR * 0.7);

  const qPhase = rot * 0.37 + randSeed(seed, 71) * 6.283;
  const qSpike = Math.max(0, Math.sin(qPhase) - 0.93) / 0.07;
  const quake = qSpike * T.QUAKE;
  const crackAng = randSeed(seed, 72) * Math.PI;
  const cca = Math.cos(crackAng),
    csa = Math.sin(crackAng);

  for (let py = 0; py < N; py++) {
    for (let px = 0; px < N; px++) {
      const dx = px - cx;
      const dy = py - cy;
      const distC = Math.sqrt(dx * dx + dy * dy);
      const o = (py * N + px) * 4;
      const acc = [0, 0, 0];

      // 1. accretion disk (behind): inclined ellipse annulus, Doppler + temp + lens-lift
      const ey = dy / squash;
      const rho = Math.sqrt(dx * dx + ey * ey);
      if (rho > diskIn * 0.9 && rho < diskOut * 1.05) {
        const band =
          clamp01((rho - diskIn) / Math.max(1, diskIn * 0.25)) *
          clamp01((diskOut - rho) / Math.max(1, diskOut * 0.3));
        if (band > 0.001) {
          const tt = clamp01((rho - diskIn) / Math.max(1, diskOut - diskIn));
          const az = dx / (rho + 0.001);
          const dopp = Math.max(0, 1 + T.DOPPLER * az);
          const liftF = dy < 0 ? 1 + T.LENS_LIFT : 1;
          const tex =
            0.45 + 0.85 * fbm(rho * 0.16, Math.atan2(ey, dx) * 2.4 - rot * 0.6, seed + 11, 3);
          const dv = band * T.DISK_BRIGHT * dopp * liftF * tex * (1 - tt * 0.65);
          addC(acc, lerpC(bright, deep, Math.min(1, tt * 1.2)), dv);
        }
      }

      // 2. gravitational-lensing photon ring
      if (T.RING_INT > 0) {
        const rr = (distC - ringR) / ringTh;
        addC(acc, lerpC(bright, hot, 0.5), Math.exp(-rr * rr) * T.RING_INT);
      }

      // 3. tangled magnetosphere shell (chaotic field haze)
      if (T.FIELD > 0 && distC > coreR && distC < diskIn * 1.1) {
        const shell = Math.exp(-(distC - coreR) / Math.max(1, coreR * 2.6));
        const fil = 0.3 + 0.9 * fbm(dx * 0.14, dy * 0.14 + rot * 0.4, seed + 23, 4);
        const ang = Math.atan2(dy, dx);
        const strand = 0.5 + 0.5 * Math.cos(ang * 5 + 3 * fil);
        addC(acc, lerpC(cool, violet, 0.4), shell * fil * strand * T.FIELD * 0.9);
      }

      // 4. twin pulsar beams (cone-swept lighthouse)
      const along = dx * jx + dy * jy;
      const perp = -dx * jy + dy * jx;
      const aalong = Math.abs(along);
      if (beamGain > 0 && aalong > coreR * 0.5 && aalong <= beamLen) {
        const width = half * T.BEAM_W * (0.5 + 0.7 * (aalong / beamLen));
        if (Math.abs(perp) <= width) {
          const spine = 1 - Math.abs(perp) / width;
          const taper = clamp01(1 - aalong / beamLen);
          const knot = clamp01(
            (fbm(aalong * 0.3 - rot * 2.6, perp * 0.3 + (seed % 7), seed + 7, 3) - 0.05) * 2.3,
          );
          const dv = spine * spine * taper * beamGain * (0.4 + 0.9 * knot);
          addC(acc, lerpC(bright, hot, spine), dv);
        }
      }

      // 5. tiny dense core: blinding, textured, spin hotspots; bloom outside
      if (distC <= coreR) {
        const nz = Math.sqrt(Math.max(0, 1 - (distC / coreR) ** 2));
        const sang = Math.atan2(dy, dx);
        const spot =
          Math.pow(Math.max(0, Math.cos(sang - rot * T.SPIN)), 7) +
          Math.pow(Math.max(0, Math.cos(sang - rot * T.SPIN + Math.PI)), 7);
        const g = fbm(dx * 0.6, dy * 0.6, seed + 3, 2) - 0.24;
        const b = clamp01(0.78 + 0.3 * nz + 0.25 * spot + 0.45 * g + 0.25 * coreFlash);
        addC(acc, lerpC(bright, hot, clamp01(b)), 1.7 * b);
      } else {
        const glow =
          T.GLOW * (0.55 + 0.65 * beamFlash) * Math.exp(-distC / Math.max(1, coreR * 2.3));
        if (glow > 0.01) addC(acc, lerpC(bright, hot, 0.4), glow);
      }

      // 6. pole hotspots
      if (T.HOTSPOT > 0) {
        for (const p of [polA, polB]) {
          const hx = dx - p[0],
            hy = dy - p[1];
          const h =
            Math.exp(-(hx * hx + hy * hy) / (poleW * poleW)) * T.HOTSPOT * (0.5 + 0.8 * beamFlash);
          if (h > 0.01) addC(acc, hot, h);
        }
      }

      // 7. redshift halo bleeding into oppressive black
      if (T.HALO > 0) {
        const hr = distC - ringR * 1.15;
        if (hr > 0) {
          const h = Math.exp(-hr / Math.max(1, half * 0.32)) * T.HALO * 0.5;
          addC(acc, violet, h * (0.6 + 0.4 * Math.sin(Math.atan2(dy, dx) * 2)));
        }
      }

      // 8. starquake: global flash + a bright crack
      if (quake > 0) {
        acc[0] *= 1 + quake * 1.4;
        acc[1] *= 1 + quake * 1.4;
        acc[2] *= 1 + quake * 1.4;
        const cl = Math.abs(dx * csa - dy * cca);
        if (distC < coreR * 4 && cl < 1.6) addC(acc, hot, quake * (1 - distC / (coreR * 4)) * 2);
      }

      // dither + write; alpha from luminance so the glow fades into space
      const dith = (hash2(px, py, seed + 5) - 0.5) * 10;
      const r = acc[0] + dith,
        gg = acc[1] + dith,
        bb = acc[2] + dith;
      const lum = Math.max(r, gg, bb);
      data[o] = Math.max(0, Math.min(255, r));
      data[o + 1] = Math.max(0, Math.min(255, gg));
      data[o + 2] = Math.max(0, Math.min(255, bb));
      data[o + 3] = Math.max(0, Math.min(255, lum * 1.7));
    }
  }

  cctx.putImageData(img, 0, 0);
  _key = key;
  _time = now;
  _cN = N;
  _cSR = coreR;
  return { canvas: _cv, N, surfaceR: coreR };
}
