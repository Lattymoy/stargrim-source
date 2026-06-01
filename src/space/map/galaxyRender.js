// ─────────────────────────────────────────────────────────────
// Galaxy renderer (Space Map Arc Phase 2)
//
// Turns a generated galaxy into a top-down image: a continuous
// density field (galaxyDensity) shaped by morphology drives a glowing
// core bulge, spiral arms / blobs / rings, and dust lanes; star-dust
// is rejection-sampled from that same field; the navigable system
// nodes are plotted as class-coloured markers; the real black hole
// sprite anchors the centre. Detail scales with output size (LOD), so
// the SAME renderer serves the full-screen galaxy map and, shrunk, the
// universe's node sprite (self-similarity). Emissive (top-down, no
// external light). galaxyDensity is pure. See [[Space Map Arc]].
// ─────────────────────────────────────────────────────────────

import { fbm } from '../celestial/noise.js';
import { GALAXY_PALETTES, STAR_RAMPS, hexRgb } from '../celestial/palette.js';
import { renderBlackHole } from '../celestial/blackHole.js';
import { generateGalaxy, GALAXY_TYPES } from './galaxyGen.js';
import { getStarClass } from '../systemGenerator.js';
import { makeRng, childSeed } from './cosmosSeeds.js';
import { drawGalaxyBackdrop } from './mapBackdrop.js';
import { galaxyDanger } from './galaxyField.js';

/** Visual tuning (structure comes from the galaxy; this is the look). */
export const GALAXY_RENDER_TUNING = {
  NATIVE: 180,
  ZOOM: 1, // viewport zoom (1 = whole galaxy; higher = fly in)
  HAZE: 1.0, // overall luminous-haze gain
  CORE: 1.0, // core-bulge bloom gain
  ARM_WIDTH: 1.0, // arm thickness multiplier
  DUST: 0.6, // dust-lane darkening (spiral/barred)
  TURB: 0.5, // haze break-up
  POINTS: 1.0, // star-dust point density
  BH_SIZE: 0.18, // black-hole sprite size (fraction of native)
  BG_BRIGHT: 1.0, // backdrop brightness (galaxy view only)
  BG_DUST: 1.0, // far intergalactic starfield density
  BG_CLUSTERS: 8, // distant galaxy-cluster smudges in the background
  BG_PARALLAX: 1.0, // backdrop parallax strength vs camera
  DANGER_TINT: 0.62, // danger/reward overlay strength (spec.dangerOverlay)
  ROT_SPEED: 0.15,
};

function clamp01(v) {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}
function angWrap(a) {
  return ((((a + Math.PI) % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2)) - Math.PI;
}
function smooth(e0, e1, x) {
  const t = clamp01((x - e0) / (e1 - e0));
  return t * t * (3 - 2 * t);
}
function rot2(x, y, a) {
  const c = Math.cos(a);
  const s = Math.sin(a);
  return [x * c - y * s, x * s + y * c];
}

/**
 * Continuous galaxy density at a normalized galaxy-frame point (pure).
 * 0 outside the disc; peaks along arms / at the core / in clumps / on
 * the ring per morphology. Drives both the haze and the star-dust.
 * @param {number} nx  [-1,1]
 * @param {number} ny  [-1,1]
 * @param {object} g   generateGalaxy() result
 * @returns {number} >= 0 (roughly 0..1.4)
 */
export function galaxyDensity(nx, ny, g) {
  const r = Math.hypot(nx, ny);
  if (r > 1.05) return 0;
  const th = Math.atan2(ny, nx);
  const p = g.params;
  const core = Math.max(0.05, p.coreRadius || 0.12);
  const bulge = Math.exp(-(r * r) / (2 * core * core));

  if (g.type === 'spiral' || g.type === 'barred') {
    const disc = Math.exp(-r / 0.5) * smooth(1.04, 0.82, r);
    const arms = p.armCount || 2;
    let arm = 0;
    for (let k = 0; k < arms; k++) {
      const armTh = g.orientation + k * ((Math.PI * 2) / arms) + p.armTwist * r;
      const dth = angWrap(th - armTh);
      const w = 0.16 + r * 0.22;
      arm = Math.max(arm, Math.exp(-(dth * dth) / (2 * w * w)));
    }
    let d = bulge + disc * arm * 0.95;
    if (g.type === 'barred' && r < p.barLength * 1.15) {
      const bt = angWrap(th - g.orientation);
      const perp = Math.abs(r * Math.sin(bt));
      d = Math.max(d, Math.exp(-(perp * perp) / (2 * 0.05 * 0.05)) * 0.92);
    }
    return d;
  }
  if (g.type === 'elliptical') {
    const [fx, fyr] = rot2(nx, ny, -g.orientation);
    const fy = fyr / (p.ellipticity || 1);
    const er = Math.hypot(fx, fy);
    return Math.exp(-(er * er) / (2 * 0.33 * 0.33));
  }
  if (g.type === 'lenticular') {
    const disc = Math.exp(-r / 0.42) * smooth(1.04, 0.78, r);
    return bulge * 1.1 + disc * 0.5;
  }
  if (g.type === 'irregular') {
    let d = 0;
    for (const cl of p.clumps) {
      const dx = nx - cl.cx;
      const dy = ny - cl.cy;
      d += Math.exp(-(dx * dx + dy * dy) / (2 * cl.spread * cl.spread));
    }
    return Math.min(1.4, d);
  }
  // ring
  const dr = r - p.ringRadius;
  return Math.exp(-(dr * dr) / (2 * 0.1 * 0.1)) + bulge * 0.45;
}

// Angular distance to the nearest arm centreline (spiral/barred dust lanes).
function armLane(nx, ny, g) {
  if (g.type !== 'spiral' && g.type !== 'barred') return 1;
  const r = Math.hypot(nx, ny);
  const th = Math.atan2(ny, nx);
  const arms = g.params.armCount || 2;
  let best = 9;
  for (let k = 0; k < arms; k++) {
    const armTh = g.orientation + k * ((Math.PI * 2) / arms) + g.params.armTwist * r + 0.32;
    const w = 0.16 + r * 0.22;
    best = Math.min(best, Math.abs(angWrap(th - armTh)) / w);
  }
  return best;
}

function pickPalette(type, seed) {
  const rng = makeRng(childSeed(seed, 0x9a1));
  const warm = ['golden', 'rose', 'classic'];
  const cool = ['classic', 'azure', 'emerald'];
  const set =
    type === 'elliptical' || type === 'lenticular'
      ? warm
      : type === 'irregular' || type === 'ring'
        ? cool
        : ['classic', 'azure', 'rose'];
  return GALAXY_PALETTES[set[Math.floor(rng() * set.length)]];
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

// Separate canvas used to alpha-blend the haze over a backdrop (the haze
// is built as ImageData, and putImageData would overwrite the backdrop).
let _haze = null;
let _hazeCtx = null;
function ensureHaze(N) {
  if (!_haze) {
    _haze = document.createElement('canvas');
    _hazeCtx = /** @type {CanvasRenderingContext2D} */ (_haze.getContext('2d'));
  }
  _haze.width = N;
  _haze.height = N;
  return _hazeCtx;
}

/**
 * Render a galaxy top-down.
 * @param {object} spec { seed, rotation?, tuning?, forceType?, galaxy? }
 * @returns {{ canvas: HTMLCanvasElement, N: number, surfaceR: number }}
 */
export function renderGalaxy(spec) {
  const T = spec.tuning || GALAXY_RENDER_TUNING;
  const seed = spec.seed >>> 0 || 1;
  const g = spec.galaxy || generateGalaxy(seed, spec.forceType || null);
  const rot = spec.rotation || 0;
  const pal = pickPalette(g.type, g.seed);

  const N = Math.max(24, Math.round(T.NATIVE));
  const cctx = ensureCanvas();
  _canvas.width = N;
  _canvas.height = N;
  const img = cctx.createImageData(N, N);
  const data = img.data;
  const cx = (N - 1) / 2;
  const cy = (N - 1) / 2;
  const half = N / 2;
  const core = Math.max(0.05, g.params.coreRadius || 0.12);
  const widthMul = T.ARM_WIDTH;

  // Viewport: zoom in and pan across the galaxy (galaxy-space center).
  // The visible width spans 2/zoom galaxy units around (panX, panY).
  const zoom = spec.zoom != null ? spec.zoom : T.ZOOM != null ? T.ZOOM : 1;
  const panX = spec.panX || 0;
  const panY = spec.panY || 0;
  // Project a galaxy-frame point to screen pixels (world = rotated frame).
  const project = (Px, Py) => {
    const [wx, wy] = rot2(Px, Py, rot);
    return [cx + (wx - panX) * zoom * half, cy + (wy - panY) * zoom * half];
  };

  // ── Haze + core bloom (per pixel, in galaxy frame) ──
  for (let py = 0; py < N; py++) {
    for (let px = 0; px < N; px++) {
      const o = (py * N + px) * 4;
      const sxn = (px - cx) / half;
      const syn = (py - cy) / half;
      const wx = panX + sxn / zoom;
      const wy = panY + syn / zoom;
      const [gx, gy] = rot2(wx, wy, -rot);
      const r = Math.hypot(gx, gy);
      if (r > 1.06) {
        data[o + 3] = 0;
        continue;
      }
      let d = galaxyDensity(gx / 1, gy / 1, g);
      // arm width tuning: re-soften via widthMul (cheap approx: ease toward bulge)
      if (widthMul !== 1) d = Math.pow(d, 1 / Math.max(0.4, widthMul));
      const turb =
        1 - T.TURB + T.TURB * (0.55 + 0.9 * fbm(gx * 3.6 + 11, gy * 3.6, g.seed & 0xffff, 3));
      let b = d * T.HAZE * turb;

      // dust lane darkening + tint (spiral/barred)
      let dustMix = 0;
      if (T.DUST > 0 && (g.type === 'spiral' || g.type === 'barred')) {
        const lane = armLane(gx, gy, g);
        if (lane < 1.1) {
          dustMix = (1 - lane / 1.1) * T.DUST * smooth(0.1, 0.45, r);
          b *= 1 - 0.7 * dustMix;
        }
      }

      const coreMix = clamp01(Math.exp(-(r * r) / (2 * core * core)) * 1.25);
      const bloom = T.CORE * Math.exp(-(r * r) / (2 * (core * 1.4) * (core * 1.4)));
      b = clamp01(b + bloom * 0.6);

      let cr = pal.arm[0] * (1 - coreMix) + pal.core[0] * coreMix;
      let cg = pal.arm[1] * (1 - coreMix) + pal.core[1] * coreMix;
      let cb = pal.arm[2] * (1 - coreMix) + pal.core[2] * coreMix;
      if (dustMix > 0) {
        cr = cr * (1 - dustMix) + pal.dust[0] * dustMix;
        cg = cg * (1 - dustMix) + pal.dust[1] * dustMix;
        cb = cb * (1 - dustMix) + pal.dust[2] * dustMix;
      }
      let rr = Math.min(255, cr * b);
      let gg = Math.min(255, cg * b);
      let bbv = Math.min(255, cb * b);
      let aOut = b * 0.7 + (b > 0.02 ? 0.3 : 0);
      if (spec.backdrop) {
        // On the full galaxy view, dissolve smoothly into the deep-space backdrop:
        // no hard alpha floor (faint haze fades to transparent) + a soft rim taper
        // so the disc edge tapers out instead of clipping at r=1.06.
        const rim = smooth(1.06, 0.78, r); // 1 well inside, 0 at the rim
        aOut = b * rim;
      }
      // danger/reward field overlay (three-tier; opt-in, non-destructive). Blends
      // a hot tint by intensity and lifts alpha so the gradient + neutron warps
      // read even over thin haze. Gameplay reads the field itself, not this tint.
      if (spec.dangerOverlay) {
        const dv = galaxyDanger(gx, gy, g);
        if (dv > 0.01) {
          const k = clamp01(dv * T.DANGER_TINT);
          rr = rr * (1 - k) + 235 * k;
          gg = gg * (1 - k) + 64 * k;
          bbv = bbv * (1 - k) + 48 * k;
          aOut = Math.max(aOut, dv * 0.8);
        }
      }
      data[o] = rr;
      data[o + 1] = gg;
      data[o + 2] = bbv;
      data[o + 3] = Math.min(255, Math.round(aOut * 255));
    }
  }
  // Compose. With a backdrop (full galaxy view), fill deep space + distant
  // clusters first, then alpha-blend the haze over it. Without (the default,
  // incl. universe sprite path), keep the transparent void via putImageData.
  if (spec.backdrop) {
    drawGalaxyBackdrop(cctx, N, { seed: g.seed, panX, panY, zoom, rot, tuning: T });
    const hctx = ensureHaze(N);
    hctx.clearRect(0, 0, N, N);
    hctx.putImageData(img, 0, 0);
    cctx.imageSmoothingEnabled = false;
    cctx.drawImage(_haze, 0, 0);
  } else {
    cctx.putImageData(img, 0, 0);
  }

  // ── Star-dust points (sampled from the visible viewport box, so on-screen
  //    density stays constant as you zoom in) ──
  if (N >= 80) {
    const dr = makeRng(childSeed(g.seed, 0xdec0));
    const target = Math.min(2500, Math.floor(N * N * 0.05 * T.POINTS));
    let placed = 0;
    let att = 0;
    const maxAtt = target * 12;
    while (placed < target && att < maxAtt) {
      att++;
      const wx = panX + (dr() * 2 - 1) / zoom;
      const wy = panY + (dr() * 2 - 1) / zoom;
      const [gx, gy] = rot2(wx, wy, -rot);
      const r = Math.hypot(gx, gy);
      if (r > 1.04) continue;
      const d = galaxyDensity(gx, gy, g);
      if (dr() > Math.min(1, d * 1.15)) continue;
      placed++;
      const ang = 0.5 + 0.5 * Math.exp(-(r * r) / (2 * core * core)); // core-ness
      const cr = pal.arm[0] * (1 - ang) + pal.core[0] * ang;
      const cg = pal.arm[1] * (1 - ang) + pal.core[1] * ang;
      const cb = pal.arm[2] * (1 - ang) + pal.core[2] * ang;
      const bright = 0.5 + 0.5 * dr();
      cctx.fillStyle = `rgb(${Math.min(255, cr * bright) | 0},${Math.min(255, cg * bright) | 0},${Math.min(255, cb * bright) | 0})`;
      const ox = cx + (wx - panX) * zoom * half;
      const oy = cy + (wy - panY) * zoom * half;
      const knot = d > 0.8 && dr() > 0.82;
      cctx.fillRect(ox | 0, oy | 0, knot ? 2 : 1, knot ? 2 : 1);
    }
  }

  // ── Central black hole (sprite at large N, bright core dot when tiny).
  //    Skipped when BH_SIZE <= 0. ──
  if (g.hasBlackHole && T.BH_SIZE > 0) {
    const [bx, by] = project(0, 0);
    if (N >= 100) {
      const bh = renderBlackHole({ seed: g.seed, rotation: rot * 2 });
      const bs = Math.max(12, Math.round(N * T.BH_SIZE * zoom));
      if (bx > -bs && bx < N + bs && by > -bs && by < N + bs) {
        cctx.imageSmoothingEnabled = false;
        cctx.drawImage(bh.canvas, bx - bs / 2, by - bs / 2, bs, bs);
      }
    } else {
      cctx.fillStyle = '#fffef2';
      cctx.fillRect(Math.round(bx) - 1, Math.round(by) - 1, 2, 2);
    }
  }

  // ── Navigable system nodes (class-coloured markers) ──
  if (N >= 120 && g.nodes) {
    const dot = zoom >= 3 ? 2 : 1;
    const glow = Math.max(3, Math.round(1 + zoom));
    for (const n of g.nodes) {
      const [px2, py2] = project(n.x, n.y);
      if (px2 < -glow || px2 > N + glow || py2 < -glow || py2 > N + glow) continue;
      const ox = Math.round(px2);
      const oy = Math.round(py2);
      const ramp = STAR_RAMPS[n.starClass];
      const c = ramp ? hexRgb(ramp[4]) : getStarClass(n.starClass).color;
      const b = 0.6 + 0.4 * n.mag;
      cctx.fillStyle = `rgba(${c[0]},${c[1]},${c[2]},0.30)`;
      cctx.fillRect(ox - (glow >> 1), oy - (glow >> 1), glow, glow); // glow
      cctx.fillStyle = `rgb(${Math.min(255, c[0] * b + 40) | 0},${Math.min(255, c[1] * b + 40) | 0},${Math.min(255, c[2] * b + 40) | 0})`;
      cctx.fillRect(ox - (dot >> 1), oy - (dot >> 1), dot, dot); // system core
    }
  }

  return { canvas: _canvas, N, surfaceR: half };
}

export { GALAXY_TYPES };
