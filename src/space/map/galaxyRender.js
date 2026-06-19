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

import { fbm, randSeed } from '../celestial/noise.js';
import { GALAXY_PALETTES, STAR_RAMPS, hexRgb } from '../celestial/palette.js';
import { generateGalaxy, GALAXY_TYPES } from './galaxyGen.js';
import { getStarClass } from '../systemGenerator.js';
import { makeRng, childSeed } from './cosmosSeeds.js';
import { galaxyDanger } from './galaxyField.js';
import { sampleNebula, NEBULA_TUNING } from './nebulaField.js';

// Fixed seed for the shared nebula worldspace; per-galaxy anchors index into it (the
// universe view will share this field for the cross-scale reflect).
const NEB_FIELD_SEED = 0x9e3b71;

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
  // ── Black-hole core carve (visual only): the galactic centre renders as a dark
  // event-horizon void with the bulge light gathered into a hot accretion rim,
  // instead of a solid white bulge. galaxyDensity (node placement) is untouched. ──
  VOID: 1.1, // event-horizon void radius (fraction of coreRadius)
  RIM: 0.95, // accretion-rim brightness gain
  RIM_POS: 0.18, // rim radius offset outside the void (rimR = vr * (1 + RIM_POS))
  RIM_W: 0.52, // rim thickness (fraction of void radius)
  BG_BRIGHT: 1.0, // backdrop brightness (galaxy view only)
  BG_DUST: 1.0, // far intergalactic starfield density
  BG_CLUSTERS: 8, // distant galaxy-cluster smudges in the background
  BG_PARALLAX: 1.0, // backdrop parallax strength vs camera
  NEB_GAIN: 1.0, // nebula-field brightness in the deep-space backdrop (0 = off)
  NEB_SCALE: 1700, // worldspace units per galaxy unit (sets nebula cloud size on screen)
  // Galaxy-scale scatter: DENSER + bigger than the locked universe field so the
  // backdrop actually fills at this zoom (the universe field is sparse — built to read
  // as many clouds at once when zoomed out; here you only see a few). Same cloud look
  // (shader + palettes), different density. Tune to taste.
  NEB_COUNT: 1.0, // cloud spawn probability per cell
  NEB_CELL: 640, // worldspace units between clouds
  NEB_SMIN: 360, // cloud radius range
  NEB_SMAX: 760,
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
    const disc = Math.exp(-r / 0.62) * smooth(1.12, 0.96, r);
    const arms = p.armCount || 2;
    let arm = 0;
    for (let k = 0; k < arms; k++) {
      const armTh = g.orientation + k * ((Math.PI * 2) / arms) + p.armTwist * r;
      const dth = angWrap(th - armTh);
      const w = 0.16 + r * 0.22;
      arm = Math.max(arm, Math.exp(-(dth * dth) / (2 * w * w)));
    }
    let d = bulge + disc * arm * 0.95;
    if (g.type === 'barred' && p.barLength > 0) {
      const bt = angWrap(th - g.orientation);
      const perp = Math.abs(r * Math.sin(bt)); // across the bar
      const along = Math.abs(r * Math.cos(bt)); // down the bar's length
      // smooth taper along the bar's length instead of a hard r cutoff
      const lenFall = smooth(p.barLength * 1.25, p.barLength * 0.5, along);
      const barD = Math.exp(-(perp * perp) / (2 * 0.05 * 0.05)) * 0.92 * lenFall;
      d = Math.max(d, barD);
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
    // a bright bulge inside a flattened lens-shaped disc (oriented), so it reads
    // distinct from the round elliptical: an edge-on disc with a bulge.
    const [lx, lyr] = rot2(nx, ny, -g.orientation);
    const flat = 0.5; // disc is ~2x wider than tall
    const lr = Math.hypot(lx, lyr / flat);
    const disc = Math.exp(-lr / 0.5) * smooth(1.06, 0.74, lr);
    return bulge * 1.15 + disc * 0.62;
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
  // Optional non-square output (full-screen PC): render a wider field while the
  // unit scale stays tied to HEIGHT (N), so the galaxy is the same size and the
  // extra width is just more deep-space field around it. Defaults to square.
  const NW = T.NATIVE_W ? Math.max(24, Math.round(T.NATIVE_W)) : N;
  const cctx = ensureCanvas();
  _canvas.width = NW;
  _canvas.height = N;
  const img = cctx.createImageData(NW, N);
  const data = img.data;
  const cx = (NW - 1) / 2;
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

  // Deep-space base colour — the floor the galaxy field converges to, so faint
  // outskirts ARE the background (one continuous surface). Matches the backdrop fill.
  const _bg = [3, 4, 11];

  // Nebula backdrop: sample the shared worldspace field around a per-galaxy anchor, so
  // each galaxy sits in a different region of the same field. Anchor varies per galaxy
  // (seed-derived now; will be the galaxy's universe position once that is plumbed for
  // the universe<->galaxy reflect). Gated to the full galaxy view (backdrop mode).
  const nebOn = (T.NEB_GAIN || 0) > 0;
  const nebScale = T.NEB_SCALE || 1700;
  const nebCfg = {
    ...NEBULA_TUNING,
    count: T.NEB_COUNT,
    cell: T.NEB_CELL,
    smin: T.NEB_SMIN,
    smax: T.NEB_SMAX,
  };
  const nebAnchorX = randSeed(g.seed >>> 0, 101) * 1e6;
  const nebAnchorY = randSeed(g.seed >>> 0, 102) * 1e6;

  // ── Haze + core bloom (per pixel, in galaxy frame) ──
  for (let py = 0; py < N; py++) {
    for (let px = 0; px < NW; px++) {
      const o = (py * NW + px) * 4;
      const sxn = (px - cx) / half;
      const syn = (py - cy) / half;
      const wx = panX + sxn / zoom;
      const wy = panY + syn / zoom;
      // Deep-space base, with the shared nebula field added so it is the backdrop
      // EVERYWHERE — it shows through the corners AND the thin galaxy outskirts, and is
      // overwhelmed where the galaxy is bright. Computed once per pixel; the disc blend
      // below reuses this same base (no seam at the disc edge).
      let nbR = _bg[0],
        nbG = _bg[1],
        nbB = _bg[2];
      if (nebOn && (spec.backdrop || spec.hazeOnly)) {
        const neb = sampleNebula(
          nebAnchorX + wx * nebScale,
          nebAnchorY + wy * nebScale,
          NEB_FIELD_SEED,
          nebCfg,
        );
        nbR = Math.min(255, nbR + neb[0] * T.NEB_GAIN);
        nbG = Math.min(255, nbG + neb[1] * T.NEB_GAIN);
        nbB = Math.min(255, nbB + neb[2] * T.NEB_GAIN);
      }
      const [gx, gy] = rot2(wx, wy, -rot);
      const r = Math.hypot(gx, gy);
      if (r > 1.06) {
        if (spec.backdrop || spec.hazeOnly) {
          data[o] = nbR;
          data[o + 1] = nbG;
          data[o + 2] = nbB;
          data[o + 3] = 255;
        } else {
          data[o + 3] = 0;
        }
        continue;
      }
      let d = galaxyDensity(gx / 1, gy / 1, g);
      // arm width tuning: re-soften via widthMul (cheap approx: ease toward bulge)
      if (widthMul !== 1) d = Math.pow(d, 1 / Math.max(0.4, widthMul));

      const rich = !!(spec.backdrop || spec.hazeOnly); // full galaxy view gets the detailed treatment

      // ── Turbulent break-up. The simple path keeps one fbm (universe sprites);
      // the rich path layers a coarse warp + a fine flocculent term so the haze
      // reads as patchy cloud/filaments instead of a smooth blob. ──
      let turb;
      if (rich) {
        const warp = fbm(gx * 1.7 + 4, gy * 1.7 - 2, g.seed & 0xffff, 3);
        const wx2 = gx + (warp - 0.5) * 0.5;
        const wy2 = gy + (warp - 0.5) * 0.5;
        const coarse = 0.5 + 1.0 * fbm(wx2 * 3.2 + 11, wy2 * 3.2, g.seed & 0xffff, 4);
        const fine = 0.6 + 0.8 * fbm(wx2 * 9.0 - 7, wy2 * 9.0 + 3, (g.seed >>> 3) & 0xffff, 3);
        turb = 1 - T.TURB + T.TURB * coarse * fine;
      } else {
        turb =
          1 - T.TURB + T.TURB * (0.55 + 0.9 * fbm(gx * 3.6 + 11, gy * 3.6, g.seed & 0xffff, 3));
      }
      let b = d * T.HAZE * turb;

      // ── Arm-ridge brightening (spiral/barred, rich path): a bright spine along
      // each arm with clumpy variation down its length — the biggest "standout"
      // win, giving arms a luminous edge instead of a flat smear. ──
      let armRidge = 0;
      if (rich && (g.type === 'spiral' || g.type === 'barred')) {
        const lane = armLane(gx, gy, g); // 0 on the offset lane line; use raw arm
        const ridge = Math.exp(-(lane * lane) * 0.5);
        const along = 0.45 + 0.55 * fbm(gx * 6.0 + 30, gy * 6.0 - 12, (g.seed >>> 5) & 0xffff, 3);
        armRidge = ridge * along * smooth(1.02, 0.12, r) * d;
        b += armRidge * 0.55;
      }

      // dust lane darkening + tint (spiral/barred) — rich path breaks the lane up
      // with noise so it's a ragged dust band, not a clean stroke.
      let dustMix = 0;
      if (T.DUST > 0 && (g.type === 'spiral' || g.type === 'barred')) {
        const lane = armLane(gx, gy, g);
        if (lane < 1.1) {
          dustMix = (1 - lane / 1.1) * T.DUST * smooth(0.1, 0.45, r);
          if (rich) {
            const dn = 0.4 + 0.9 * fbm(gx * 7.5 - 20, gy * 7.5 + 8, (g.seed >>> 7) & 0xffff, 3);
            dustMix = clamp01(dustMix * dn * 1.3);
          }
          b *= 1 - (rich ? 0.82 : 0.7) * dustMix;
        }
      }

      // ── Black-hole core (visual only): carve a dark event-horizon void at the
      // galactic centre so the bright bulge forms a hot ring around it (the
      // accretion glow) instead of a solid white blob. This reshapes rendered
      // brightness/colour ONLY -- galaxyDensity (which positions the star systems)
      // is never consulted here, so node layout + navigation stay identical. ──
      const vr = core * T.VOID; // event-horizon radius (galaxy units); <=0 disables the carve
      const carved = vr > 1e-6;
      const horizon = carved ? smooth(vr * 0.45, vr, r) : 1; // 0 inside the void, 1 outside it
      const rimR = vr * (1 + T.RIM_POS); // hot accretion accent hugging the void
      const rimW = Math.max(1e-4, vr * T.RIM_W);
      const rim = carved ? Math.exp(-((r - rimR) * (r - rimR)) / (2 * rimW * rimW)) : 0;
      const bloom = T.CORE * Math.exp(-(r * r) / (2 * (core * 1.4) * (core * 1.4)));
      b = clamp01((b + bloom * 0.6) * horizon + rim * T.RIM);
      const coreMix = clamp01(Math.exp(-(r * r) / (2 * core * core)) * 1.25) * horizon;

      // ── HII / star-forming knots (rich path): soft diffuse emission blobs in
      // the brighter disc — high-density × a clumpy high-freq field, thresholded
      // so only peaks light up. Diffuse on purpose (won't read as selectable
      // points), tinted toward emission cyan/pink. Suppressed in the dead core. ──
      let knot = 0;
      if (rich && d > 0.06 && r > core * 0.7) {
        const kf = fbm(gx * 11 + 50, gy * 11 - 30, (g.seed >>> 9) & 0xffff, 2);
        const kpk = Math.max(0, kf - 0.62) / 0.38; // threshold → only bright peaks
        knot = clamp01(kpk * kpk * d * 1.6) * smooth(1.04, 0.1, r);
        b = clamp01(b + knot * 0.5);
      }

      // ── Colour. Simple path: 2-stop core↔arm. Rich path: 3-stop temperature
      // gradient (hot white core → blue-white arms → dimmer redder outer halo),
      // with extra blue lift on the bright arm ridges (young hot stars). ──
      let cr, cg, cb;
      if (rich) {
        const outer = clamp01((r - 0.45) / 0.6); // 0 inner, 1 outer halo
        const hotR = Math.min(255, pal.core[0] + 14);
        const hotG = Math.min(255, pal.core[1] + 10);
        const hotB = Math.min(255, pal.core[2] + 6);
        // base arm colour, cooled/reddened toward the outer halo
        const ar = pal.arm[0] * (1 - outer) + (pal.arm[0] * 0.7 + 30) * outer;
        const ag = pal.arm[1] * (1 - outer) + pal.arm[1] * 0.72 * outer;
        const ab = pal.arm[2] * (1 - outer) + pal.arm[2] * 0.62 * outer;
        cr = ar * (1 - coreMix) + hotR * coreMix;
        cg = ag * (1 - coreMix) + hotG * coreMix;
        cb = ab * (1 - coreMix) + hotB * coreMix;
        if (armRidge > 0.04) {
          const k = clamp01(armRidge * 0.9);
          cr = cr * (1 - k * 0.25) + 200 * (k * 0.25);
          cg = cg * (1 - k * 0.15) + 222 * (k * 0.15);
          cb = Math.min(255, cb + 40 * k);
        }
        if (knot > 0.05) {
          // emission tint: cyan-white core of the knot, faint warm pink halo
          const k = clamp01(knot);
          cr = cr * (1 - k * 0.2) + 210 * (k * 0.2);
          cg = Math.min(255, cg + 30 * k);
          cb = Math.min(255, cb + 46 * k);
        }
      } else {
        cr = pal.arm[0] * (1 - coreMix) + pal.core[0] * coreMix;
        cg = pal.arm[1] * (1 - coreMix) + pal.core[1] * coreMix;
        cb = pal.arm[2] * (1 - coreMix) + pal.core[2] * coreMix;
      }
      if (dustMix > 0) {
        cr = cr * (1 - dustMix) + pal.dust[0] * dustMix;
        cg = cg * (1 - dustMix) + pal.dust[1] * dustMix;
        cb = cb * (1 - dustMix) + pal.dust[2] * dustMix;
      }
      let rr = Math.min(255, cr * b);
      let gg = Math.min(255, cg * b);
      let bbv = Math.min(255, cb * b);
      // Unified field: the galaxy is NOT a transparent haze stamped onto a separate
      // backdrop — every pixel is the deep-space base blended UP toward the galaxy
      // colour by local intensity. Faint outskirts converge to the exact backdrop
      // colour, so the galaxy and space are one continuous surface (no edge, no
      // "blob on a background"). The starfield/clusters are composited into this
      // same buffer afterwards. `intensity` is the blend weight, eased so thin haze
      // still reads but the disc has body.
      let intensity = b;
      if (spec.backdrop || spec.hazeOnly) {
        const rim = smooth(1.25, 0.35, r);
        intensity = clamp01(b * rim);
        intensity = intensity * (0.55 + 0.45 * intensity); // gentle ease-in
      }
      let aOut = spec.backdrop || spec.hazeOnly ? 1 : b * 0.7 + (b > 0.02 ? 0.3 : 0);
      if (spec.backdrop || spec.hazeOnly) {
        // opaque blend over the deep-space base (now nebula-enhanced; the d→0 floor)
        rr = nbR * (1 - intensity) + Math.min(255, cr) * intensity;
        gg = nbG * (1 - intensity) + Math.min(255, cg) * intensity;
        bbv = nbB * (1 - intensity) + Math.min(255, cb) * intensity;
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
  // Compose. Unified field (full galaxy view): the per-pixel pass already wrote an
  // OPAQUE surface where deep space and galaxy are one continuous gradient. Paint it
  // directly — no separate transparent haze layer, so no edge/blob. The starfield +
  // distant clusters are drawn crisp at full res by the caller (over the upscaled
  // field), so they aren't blurred by the low-res upscale. Sprite path: transparent.
  cctx.putImageData(img, 0, 0);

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
      if (r < core * T.VOID * 0.92) continue; // no star-dust inside the event-horizon void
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

  // ── Navigable system nodes: a cheap, bright additive glow tinted by the
  //    system's star class (no sprites). Additive ('lighter') so it reads as a
  //    luminous star over the haze; a hot near-white core + a soft coloured halo
  //    whose size/brightness scale with the star's magnitude. ──
  if (N >= 120 && g.nodes && !spec.hazeOnly) {
    const prevOp = cctx.globalCompositeOperation;
    cctx.globalCompositeOperation = 'lighter';
    const baseGlow = Math.max(3, Math.round(2 + zoom * 1.5));
    for (const n of g.nodes) {
      const [px2, py2] = project(n.x, n.y);
      const glow = baseGlow * (0.7 + 0.6 * n.mag);
      if (px2 < -glow || px2 > N + glow || py2 < -glow || py2 > N + glow) continue;
      const ramp = STAR_RAMPS[n.starClass];
      const c = ramp ? hexRgb(ramp[4]) : getStarClass(n.starClass).color;
      const a = 0.55 + 0.45 * n.mag; // brighter for higher-magnitude systems
      // soft coloured halo
      const grad = cctx.createRadialGradient(px2, py2, 0, px2, py2, glow);
      grad.addColorStop(0, `rgba(${c[0]},${c[1]},${c[2]},${a.toFixed(3)})`);
      grad.addColorStop(0.4, `rgba(${c[0]},${c[1]},${c[2]},${(a * 0.5).toFixed(3)})`);
      grad.addColorStop(1, `rgba(${c[0]},${c[1]},${c[2]},0)`);
      cctx.fillStyle = grad;
      cctx.beginPath();
      cctx.arc(px2, py2, glow, 0, Math.PI * 2);
      cctx.fill();
      // hot near-white core (pull toward white so the star reads bright)
      const cr = Math.min(255, (c[0] + 255) >> 1);
      const cg = Math.min(255, (c[1] + 255) >> 1);
      const cb = Math.min(255, (c[2] + 255) >> 1);
      const cs = Math.max(1, Math.round(glow * 0.32));
      cctx.fillStyle = `rgba(${cr},${cg},${cb},0.95)`;
      cctx.beginPath();
      cctx.arc(px2, py2, cs, 0, Math.PI * 2);
      cctx.fill();
    }
    cctx.globalCompositeOperation = prevOp;
  }

  return { canvas: _canvas, N, surfaceR: half };
}

export { GALAXY_TYPES };
