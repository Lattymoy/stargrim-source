// ─────────────────────────────────────────────────────────────
// Star (celestial body #1)
//
// Emissive pixel-art disc on a fake-sphere lon/lat. COLOUR is the
// thermostat (the ramp per class). CHARACTER (STAR_CHARACTER) is real
// per-class SURFACE DETAIL, not a brightness multiply: convective
// mottle, dark cool starspots, a crystallizing crack-crust for the dead
// white dwarf, a hot dense core, a slow pulse, and a lumpy limb. "Dim"
// and "dead" read from texture + tone + the ramp, never from flattening
// the disc into a solid fill. Animation rides spec.time (not spin).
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

/** Locked shared surface look. Class swaps the ramp; CHARACTER adds detail. */
export const STAR_TUNING = {
  VARIANCE: 0.6, // 0 = exact baseline; >0 spreads instances by seed
  NATIVE: 56, // native render diameter (px)
  SURFACE: 0.72, // surface disc radius as fraction of native/2
  LIMB: 0.55, // limb darkening exponent
  GRAN_FREQ: 5.5, // granulation noise frequency
  GRAN_OCT: 3, // granulation octaves
  GRAN_LO: 0.62, // granulation brightness floor
  FLARE_FREQ: 4.0, // flare noise frequency
  FLARE_THRESH: 0.74, // higher = sparser flares
  FLARE_BOOST: 0.35, // brightness add at a flare
  CORONA: 0.98, // corona outer radius as fraction of native/2
  CORONA_DENSITY: 0.5, // dithered corona density
  ROT_SPEED: 0.22, // rotation rad/s (scene-driven; default for ambient spin)
};

// ── Per-class character: real surface detail, keyed by class ──
// tone:     gentle overall darkening (small; tone, not a contrast-crusher)
// core:     hot dense core brightness; coreTight: its falloff exponent (higher = tighter pinpoint)
// pulseAmp/pulseRate: slow brightness breathing on the time clock
// mottle:   convective cell contrast (signed)
// spot/spotSize: discrete sunspots (count bias / radius scale); umbra + filamentary penumbra
// crust:    crystallizing crack-crust (white dwarf): dark cooled crust + faint glowing crack filigree
// corona:   per-class corona strength (0..1); seed can roll it to none
// flare:    per-class prominence-loop activity (count bias)
// distort:  per-angle limb wobble (lumpy outline)
// First-pass; tuned here against headless captures.
export const STAR_CHARACTER = {
  // Hottest, violent: tight white-hot core, turbulent convective face, hot flutter.
  blue_giant: {
    tone: 0.0,
    core: 0.34,
    coreTight: 4,
    corona: 0.9,
    flare: 0.8,
    pulseAmp: 0.04,
    pulseRate: 0.9,
    mottle: 0.5,
    spot: 0.0,
    spotSize: 0,
    crust: 0.0,
    distort: 0.04,
  },
  // The reference sun: granular, a handful of sunspots, gentle slow breath.
  yellow_dwarf: {
    tone: 0.0,
    core: 0.12,
    coreTight: 4,
    corona: 0.6,
    flare: 0.5,
    pulseAmp: 0.05,
    pulseRate: 0.35,
    mottle: 0.18,
    spot: 0.28,
    spotSize: 0.9,
    crust: 0.0,
    distort: 0.0,
  },
  // Cool, magnetically active, stable: dark red, HEAVILY spotted, occasional
  // flare specks (red dwarfs are flare stars). Dim reads from the dark ramp +
  // the spots, not from crushing the disc.
  red_dwarf: {
    tone: 0.18,
    core: 0.0,
    coreTight: 4,
    corona: 0.4,
    flare: 0.7,
    pulseAmp: 0.03,
    pulseRate: 0.2,
    mottle: 0.28,
    spot: 0.72,
    spotSize: 1.05,
    crust: 0.0,
    distort: 0.03,
  },
  // Bloated, late-life, unstable: big convective cells, dark patches, a lumpy
  // limb, visibly breathing.
  red_giant: {
    tone: 0.1,
    core: 0.05,
    coreTight: 4,
    corona: 1.0,
    flare: 0.35,
    pulseAmp: 0.18,
    pulseRate: 0.12,
    mottle: 0.5,
    spot: 0.32,
    spotSize: 1.7,
    crust: 0.0,
    distort: 0.13,
  },
  // Dead, dense, crystallizing: a cooled dark crust webbed with a faint glowing
  // crack network and a brilliant compact core. Detailed, NOT a flat plate.
  white_dwarf: {
    tone: 0.38,
    core: 0.4,
    coreTight: 6,
    corona: 0.12,
    flare: 0.0,
    pulseAmp: 0.0,
    pulseRate: 0.0,
    mottle: 0.08,
    spot: 0.0,
    spotSize: 0,
    crust: 0.85,
    distort: 0.0,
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
 * @param {string} spec.classId   star class id (key of STAR_RAMPS / STAR_CHARACTER)
 * @param {number} spec.seed       deterministic surface seed
 * @param {number} [spec.rotation] rotation in radians
 * @param {number} [spec.time]     animation clock in seconds (the pulse)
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
  const classId = spec.classId;
  const seed = spec.seed >>> 0;
  const T = varyTuning(seed, base, STAR_VARY);
  const rotation = spec.rotation || 0;
  const time = spec.time || 0;
  const ramp = STAR_RAMP_RGB[classId] || STAR_RAMP_RGB.yellow_dwarf;
  const ch = STAR_CHARACTER[classId] || STAR_CHARACTER.yellow_dwarf;

  // hash2 returns [0,0.5); this lifts a roll to a true [0,1). (The dither below
  // intentionally keeps raw hash2.)
  const uni = (a, b, c) => hash2(a, b, c) * 2;

  const pulse = 1 + ch.pulseAmp * Math.sin(time * ch.pulseRate * TWO_PI);

  // Roll discrete sunspots: mid-latitude sites, foreshortened on the sphere,
  // drifting with rotation. Count + size biased by class, placed by seed.
  const spots = [];
  const spotCount = Math.round((ch.spot || 0) * 9);
  for (let i = 0; i < spotCount; i++) {
    const h1 = uni(i * 2 + 1, 7, seed ^ 0xa53);
    const h2 = uni(i * 2 + 2, 9, seed ^ 0xa53);
    const h3 = uni(i + 3, 13, seed ^ 0xb17);
    const latC = (h2 - 0.5) * 1.3; // bias toward mid-latitudes
    const rO = (0.13 + 0.2 * h3) * (0.6 + (ch.spotSize || 1) * 0.8);
    spots.push({
      lonC: h1 * TWO_PI,
      latC,
      rO,
      rI: rO * 0.5,
      slat: Math.sin(latC),
      clat: Math.cos(latC),
      salt: (seed ^ (i * 0x9e37)) >>> 0,
    });
  }

  // Corona roll: strength from class, scaled + sometimes zeroed by seed (some
  // stars have no corona). Streamer count + phase rolled per seed -> a few
  // bright helmet streamers with dark coronal holes between them.
  const cRoll = uni(seed & 1023, 31, seed ^ 0xc07a);
  let coronaStrength = (ch.corona || 0) * (1 - (ch.crust || 0) * 0.9);
  if (cRoll < 0.15) coronaStrength = 0;
  else coronaStrength *= 0.75 + 0.5 * cRoll;
  const streamerN = 2 + Math.floor(uni(7, seed & 511, seed ^ 0x5e1) * 4);
  const sPhase = uni(11, seed & 255, seed ^ 0x5e1) * TWO_PI;
  const sX0 = Math.cos(sPhase) * 3;
  const sY0 = Math.sin(sPhase) * 3;

  // Roll prominence loops: each anchored at a limb angle, arcing out and back to
  // two footpoints, on its own erupt->peak->fade lifecycle (period + phase).
  const flares = [];
  const flareCount = Math.round((ch.flare || 0) * 5);
  for (let i = 0; i < flareCount; i++) {
    flares.push({
      theta: uni(i * 3 + 1, 5, seed ^ 0xf1a) * TWO_PI, // limb angle
      phi: 0.12 + 0.16 * uni(i * 3 + 2, 6, seed ^ 0xf1a), // half base width (rad)
      h: 0.26 + 0.4 * uni(i * 3 + 3, 7, seed ^ 0xf2b), // peak height (frac of surfaceR)
      period: 2.2 + 3.5 * uni(i + 9, 8, seed ^ 0xf3c), // seconds
      phase: uni(i + 13, 9, seed ^ 0xf4d),
      activeFrac: 0.3 + 0.3 * uni(i + 17, 10, seed ^ 0xf5e), // fraction of cycle erupting
      lean: (uni(i + 21, 11, seed ^ 0xf6f) - 0.5) * 1.2, // sideways shear (asymmetry)
      uPeak: 0.38 + 0.24 * uni(i + 25, 12, seed ^ 0xf7a), // where the apex sits (off-centre)
    });
  }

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
  const coronaR = half * Math.max(T.SURFACE + 0.02, T.CORONA);

  for (let py = 0; py < N; py++) {
    for (let px = 0; px < N; px++) {
      const dx = px - cx;
      const dy = py - cy;
      const dist = Math.sqrt(dx * dx + dy * dy);
      const ang = Math.atan2(dy, dx);
      const o = (py * N + px) * 4;

      // per-angle surface radius - a lumpy limb for the irregular classes
      let rEff = surfaceR;
      if (ch.distort > 0) {
        const wob = fbm(Math.cos(ang) * 2, Math.sin(ang) * 2, seed + 71, 2) - 0.245;
        rEff = surfaceR * (1 + ch.distort * wob * 2);
      }

      if (dist <= rEff) {
        const nx = dx / rEff;
        const ny = dy / rEff;
        const d2 = Math.min(1, nx * nx + ny * ny);
        const z = Math.sqrt(1 - d2);
        const lon = Math.atan2(nx, z) + rotation;
        const lat = Math.asin(Math.max(-1, Math.min(1, ny)));

        const ld = Math.pow(z, T.LIMB);
        const g = fbm(lon * T.GRAN_FREQ, lat * T.GRAN_FREQ, seed, T.GRAN_OCT);
        let b = ld * (T.GRAN_LO + (1 - T.GRAN_LO) * g);

        const fl = fbm(lon * T.FLARE_FREQ + 19.3, lat * T.FLARE_FREQ - 7.1, seed ^ 0x9e37, 2);
        if (fl > T.FLARE_THRESH) b += T.FLARE_BOOST * ld;

        // convective mottle (signed cell contrast)
        if (ch.mottle > 0) {
          const m = fbm(lon * T.GRAN_FREQ * 2.3, lat * T.GRAN_FREQ * 2.3, seed + 33, 2) - 0.245;
          b += ch.mottle * m * ld;
        }
        // discrete sunspots: dark umbra + filamentary penumbra, foreshortened
        if (spots.length) {
          const slat = Math.sin(lat);
          const clatP = Math.cos(lat);
          let darken = 0;
          for (let i = 0; i < spots.length; i++) {
            const sp = spots[i];
            const cosd = sp.slat * slat + sp.clat * clatP * Math.cos(lon - sp.lonC);
            const d = Math.acos(Math.max(-1, Math.min(1, cosd)));
            if (d >= sp.rO) continue;
            let k;
            if (d < sp.rI) {
              k = 1; // umbra core
            } else {
              k = 1 - (d - sp.rI) / (sp.rO - sp.rI); // penumbra falloff
              const fa = Math.atan2(lat - sp.latC, lon - sp.lonC);
              const fil = fbm(Math.cos(fa) * 6, Math.sin(fa) * 6, sp.salt, 2);
              k *= 0.45 + 0.9 * fil; // radial filaments
            }
            if (k > darken) darken = k;
          }
          if (darken > 0) b *= 1 - 0.82 * darken;
        }
        // crystallizing crack-crust (dead white dwarf): dark crust + glowing filigree
        if (ch.crust > 0) {
          b *= 0.5;
          const cr = fbm(lon * 7 + 3, lat * 7 - 4, seed ^ 0x2b7, 2);
          const ridge = 1 - Math.abs(cr - 0.245) * 9;
          if (ridge > 0) b += ch.crust * ridge * 0.5 * ld;
        }
        // hot dense core
        if (ch.core > 0) b += ch.core * Math.pow(z, ch.coreTight);

        b *= 1 - ch.tone;
        b *= pulse;
        b = Math.max(0, Math.min(1, b));

        const idx = Math.max(0, Math.min(5, Math.round(b * 5)));
        const c = ramp[idx];
        data[o] = c[0];
        data[o + 1] = c[1];
        data[o + 2] = c[2];
        data[o + 3] = 255;
      } else if (dist <= coronaR && coronaStrength > 0) {
        // structured corona: bright streamers + dark coronal holes, shimmering
        const sRaw = fbm(
          Math.cos(ang) * streamerN + sX0,
          Math.sin(ang) * streamerN + sY0,
          seed + 5,
          2,
        );
        const streamer = Math.pow(Math.max(0, (sRaw - 0.16) / 0.3), 1.5);
        const reachFrac = 0.35 + 0.65 * Math.min(1, streamer);
        const edge = rEff + reachFrac * (coronaR - rEff);
        if (dist <= edge) {
          const t = (edge - dist) / (edge - rEff);
          const sh = 0.8 + 0.35 * Math.sin(time * 1.4 + ang * 3 + seed * 0.001);
          const dens = T.CORONA_DENSITY * coronaStrength * t * (0.3 + streamer) * sh * pulse;
          if (dens > 0 && hash2(px, py, seed + 999) < dens) {
            const idx = t > 0.6 ? 2 : t > 0.3 ? 1 : 0;
            const c = ramp[idx];
            data[o] = c[0];
            data[o + 1] = c[1];
            data[o + 2] = c[2];
            data[o + 3] = Math.round(110 + 140 * t);
          } else {
            data[o + 3] = 0;
          }
        } else {
          data[o + 3] = 0;
        }
      } else {
        data[o + 3] = 0;
      }
    }
  }

  // ── prominence-loop pass: true-pixel-art plasma loops over surface + corona ──
  const setPix = (ix, iy, c) => {
    if (ix < 0 || iy < 0 || ix >= N || iy >= N) return;
    const o = (iy * N + ix) * 4;
    data[o] = c[0];
    data[o + 1] = c[1];
    data[o + 2] = c[2];
    data[o + 3] = 255;
  };
  for (let fi = 0; fi < flares.length; fi++) {
    const f = flares[fi];
    const cyc = (((time / f.period + f.phase) % 1) + 1) % 1;
    if (cyc >= f.activeFrac) continue; // dormant most of the cycle
    const life = Math.sin((Math.PI * cyc) / f.activeFrac); // 0 -> 1 -> 0
    if (life <= 0.04) continue;
    const peakH = f.h * surfaceR * life;
    const segs = Math.max(14, Math.ceil((2 * f.phi * surfaceR + peakH * 2) * 2));
    // centerline points - feet rooted just inside the limb
    const lx = [];
    const ly = [];
    for (let sIdx = 0; sIdx <= segs; sIdx++) {
      const u = sIdx / segs;
      // skewed height bump: 0 at both feet, 1 at uPeak -> an asymmetric arc
      const hp =
        u < f.uPeak
          ? Math.sin((u / f.uPeak) * (Math.PI / 2))
          : Math.sin(((1 - u) / (1 - f.uPeak)) * (Math.PI / 2));
      const jit = (fbm(u * 4 + fi, fi * 2.3, seed ^ 0xbee, 2) - 0.245) * peakH * 0.4;
      // lean shears the arc sideways with height so it isn't a symmetric staple
      const a = f.theta - f.phi + 2 * f.phi * u + f.lean * hp * f.phi * 1.6;
      const r = surfaceR * 0.9 + (peakH + 1.5) * hp + jit;
      lx.push(cx + Math.cos(a) * r);
      ly.push(cy + Math.sin(a) * r);
    }
    for (let k = 0; k <= segs; k++) {
      const u = k / segs;
      const x = lx[k];
      const y = ly[k];
      // unit perpendicular from the path direction = the cross-section axis
      const tx = lx[Math.min(segs, k + 1)] - lx[Math.max(0, k - 1)];
      const ty = ly[Math.min(segs, k + 1)] - ly[Math.max(0, k - 1)];
      const tl = Math.hypot(tx, ty) || 1;
      const nx = -ty / tl;
      const ny = tx / tl;
      const halfW = 1 + Math.round(2.3 * Math.sin(Math.PI * u)); // ~1px feet, full mid
      const footHeat = u < 0.14 || u > 0.86 ? 0.3 : 0; // dense hot rooted base
      for (let w = -halfW; w <= halfW; w++) {
        const ix = Math.round(x + nx * w);
        const iy = Math.round(y + ny * w);
        const ad = Math.abs(w);
        // the prominence IS the star's own plasma: same granulation + ramp as the
        // surface, sampled in the tube frame and shaded by density (not banded).
        const gv = fbm(
          u * T.GRAN_FREQ * 2.4 + f.theta * 4,
          w * 0.6 + u * 5,
          seed ^ 0x7c3,
          T.GRAN_OCT,
        );
        const cross = 1 - ad / (halfW + 0.8); // dense core -> thin edge
        const heightFade = 1 - 0.5 * Math.sin(Math.PI * u); // denser/hotter at the base
        const dens = cross * heightFade * (0.45 + 0.55 * life);
        const b = dens * (T.GRAN_LO + (1 - T.GRAN_LO) * gv) + footHeat;
        if (b < 0.15) continue; // granular sparse edge: pixel-art falloff, no alpha
        const idx = Math.max(1, Math.min(5, Math.round(b * 5)));
        setPix(ix, iy, ramp[idx]);
      }
    }
  }

  cctx.putImageData(img, 0, 0);
  return { canvas: _canvas, N, surfaceR };
}
