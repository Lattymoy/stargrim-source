// ── SURFACE ATMO: the arrival cloud deck, haze, and gas-giant sky ────────────
// Extraction arc, slice 2 (2026-07-22): lifted from surfaceWorld.js, moved
// bodies byte-identical (the slice diff script proves it; the only sanctioned
// deltas are export keywords and configureAtmo's wrapper lines). The deck was
// already half-sovereign -- cloudFieldPlacement became a pure export with the
// cloud-motion fix -- and this completes the move.
//
// THE SEAM (doctrine set by slice 1):
//   - direct imports: terrainKernel amounts/sun/noise, the feature flag
//   - initAtmo(deps): bind-once -- the buggy object, tod, and surfaceWorld's
//     hoisted pure helpers (clamp01, fade, fbmC, fbmT, gasRamp)
//   - syncAtmoView(v): gasGiantMode, onFoot, arrivalT -- the reassigned
//     names, pushed at every mutation site over there
// GAS_CRUISE moved WITH the deck (it is the cloud band's cruise altitude);
// the flight code imports it back from here.
import {
  SUN,
  computeSun,
  mixc,
  ss,
  barrenAmt,
  craterAmt,
  iceAmt,
  lavaAmt,
} from './terrainKernel.js';
import { GAS_RAMPS } from './celestial/palette.js';
import { RENDER_FEATURES } from './renderFeatures.js';

// bind-once seam (set by surfaceWorld at boot)
let buggy, cam, tod, clamp01, fbmC, fbmT, gasRamp, ARRIVAL_GLIDE;
// live-sync seam (reassigned over there; pushed here at each mutation site)
let gasGiantMode = false,
  onFoot = false,
  arrivalT = 0,
  nowT = 0,
  ZV = 1.25,
  HORIZON = 0,
  T_CT = 1,
  T_HS = 0,
  camZ = 0,
  camShX = 0,
  BW = 0;

export function initAtmo(deps) {
  ({ buggy, cam, tod, clamp01, fbmC, fbmT, gasRamp, ARRIVAL_GLIDE } = deps);
}
export function syncAtmoView(v) {
  // one combined push per frame at each render entry -- the doctrine's slice-2
  // upgrade: view state is re-derived every frame, so per-site scatter is
  // noise and a single fresh push at the entry is the truth
  if ('gasGiantMode' in v) gasGiantMode = v.gasGiantMode;
  if ('onFoot' in v) onFoot = v.onFoot;
  if ('arrivalT' in v) arrivalT = v.arrivalT;
  if ('nowT' in v) nowT = v.nowT;
  if ('ZV' in v) ZV = v.ZV;
  if ('HORIZON' in v) HORIZON = v.HORIZON;
  if ('T_CT' in v) T_CT = v.T_CT;
  if ('T_HS' in v) T_HS = v.T_HS;
  if ('camZ' in v) camZ = v.camZ;
  if ('camShX' in v) camShX = v.camShX;
  if ('BW' in v) BW = v.BW;
}

let arrivalAtmo = true; // false on airless bodies (moons): no cloud/haze deck during the descent
// ── arrival atmosphere: layered noise-cloud planes (tuned in prototypes/cloud-lab) ──
// One shape recipe for every world; only the palette changes per biome, and the planet
// seed varies the actual field. Each plane is a horizontal noise-cloud sheet warped
// through the affine projection, so descending slides it past eye level: lit tops above,
// whiteout passing through, shaded undersides below.
// gas-giant flight: cruise altitude (inside the cloud band 70..560 so the ship flies among the decks,
// not below them) + how many cloud decks to stack (more than the 2-deck surface deck so the atmosphere
// reads as layered cloud to fly through). Tuned on deploy.
export const GAS_CRUISE = 280;
const GAS_CLOUD_LAYERS = 5;

const CLOUD = {
  layers: 2,
  topAlt: 560,
  botAlt: 70,
  span: 1600,
  noiseScale: 120,
  coverage: 0.5,
  softness: 0.04,
  posterize: 5,
  octaves: 6,
  windX: 7,
  windY: 2,
  band: 64,
  fade: 600,
  light: 0.55,
  underShade: 0,
  haze: 0.8,
  res: 220,
};
const CLOUD_PAL = {
  temperate: { skyTop: [10, 14, 28], skyBot: [150, 174, 208], cloud: [240, 246, 252] },
  ice: { skyTop: [14, 22, 36], skyBot: [184, 204, 224], cloud: [234, 242, 250] },
  lava: { skyTop: [22, 10, 8], skyBot: [128, 60, 38], cloud: [214, 150, 120] },
  barren: { skyTop: [16, 14, 16], skyBot: [120, 104, 96], cloud: [214, 200, 188] },
};
let cloudLayers = null; // built lazily on the first arrival frame (needs a fresh SUN)
let cloudSeed = 1;

// ── arrival atmosphere: a biome-tinted cloud + haze layer over the scene, keyed to how high the
//    camera is above the ground. Socked-in at drop altitude, parts as the ship descends to land.
//    (The terrain itself has no sky/horizon; this is a screen-space deck on top of it.) ──
// Scratch buffer for the cruise deck's 1:1 tiling pass. Grown, never shrunk, and reused
// across frames and layers -- allocating one of these per frame would trade a resample for
// a GC churn.
let _cloudBuf = null;
function cloudTileBuf(bw, bh) {
  if (typeof document === 'undefined') return null;
  if (_cloudBuf === null) _cloudBuf = document.createElement('canvas');
  if (_cloudBuf.width < bw || _cloudBuf.height < bh) {
    _cloudBuf.width = Math.max(_cloudBuf.width, bw);
    _cloudBuf.height = Math.max(_cloudBuf.height, bh);
  }
  return _cloudBuf;
}

// ── arrival cloud textures: cel-shaded noise mass, sun-lit from the noise gradient ──
function buildCloudTex(seed, tiled) {
  const res = CLOUD.res;
  const buf = document.createElement('canvas');
  buf.width = res;
  buf.height = res;
  const bx = buf.getContext('2d');
  const img = bx.createImageData(res, res);
  const dat = img.data;
  const W = 14; // texture width in noise cells (integer -> tileable)
  const cell = tiled ? res / W : res / (CLOUD.span / CLOUD.noiseScale);
  const cov = CLOUD.coverage,
    soft = CLOUD.softness;
  const steps = Math.max(2, CLOUD.posterize || 4);
  const dn = new Float32Array(res * res);
  for (let py = 0; py < res; py++)
    for (let px = 0; px < res; px++) {
      const nx = px / cell,
        ny = py / cell;
      let v;
      if (tiled) {
        v = fbmT(nx, ny, seed, CLOUD.octaves, W) * 1.25 - 0.25;
      } else {
        const d = fbmC(nx, ny, seed, CLOUD.octaves);
        const macro = fbmC(nx * 0.45, ny * 0.45, seed + 51, 3);
        v = d * 0.7 + macro * 0.55 - 0.12;
      }
      dn[py * res + px] = v;
    }
  // light direction from the star's real azimuth, biased to come from above
  let lx = Math.cos(SUN.az),
    ly = -Math.abs(Math.sin(SUN.az)) - 0.35;
  const ll = Math.hypot(lx, ly) || 1;
  lx /= ll;
  ly /= ll;
  for (let py = 0; py < res; py++)
    for (let px = 0; px < res; px++) {
      const i = py * res + px;
      const d = dn[i];
      let mass = ss(cov - soft, cov + soft, d);
      if (!tiled) {
        // soft border fade for the finite arrival patch; the tiled cruise field must repeat, so no fade
        const ex = Math.min(px, res - px) / (res * 0.14);
        const ey = Math.min(py, res - py) / (res * 0.14);
        mass *= clamp01(ex) * clamp01(ey);
      }
      const pxm = tiled ? (px - 1 + res) % res : Math.max(0, px - 1);
      const pxp = tiled ? (px + 1) % res : Math.min(res - 1, px + 1);
      const pym = tiled ? (py - 1 + res) % res : Math.max(0, py - 1);
      const pyp = tiled ? (py + 1) % res : Math.min(res - 1, py + 1);
      const xm = dn[py * res + pxm],
        xp = dn[py * res + pxp];
      const ym = dn[pym * res + px],
        yp = dn[pyp * res + px];
      let shade = 0.6 - ((xp - xm) * lx + (yp - ym) * ly) * 5.5 + (d - cov) * 0.5;
      shade = clamp01(shade);
      shade = Math.round(shade * steps) / steps;
      const o = i * 4;
      dat[o] = (150 + 105 * shade) | 0;
      dat[o + 1] = (158 + 97 * shade) | 0;
      dat[o + 2] = (172 + 83 * shade) | 0;
      dat[o + 3] = (clamp01(mass) * 255) | 0;
    }
  bx.putImageData(img, 0, 0);
  return buf;
}
// pre-bake the atmospheric + top/underside tint into the texture (keeps per-frame cheap)
function tintCloudTex(base, alt, pal, above) {
  const res = base.width;
  const c = document.createElement('canvas');
  c.width = res;
  c.height = res;
  const x = c.getContext('2d');
  x.drawImage(base, 0, 0);
  const hi = ss(40, 540, alt);
  const sky = mixc(pal.skyBot, pal.skyTop, hi * 0.55);
  const atmo = clamp01(0.1 + hi * 0.38 + CLOUD.haze * 0.25);
  x.globalCompositeOperation = 'source-atop';
  x.fillStyle = `rgba(${sky[0]},${sky[1]},${sky[2]},${atmo.toFixed(3)})`;
  x.fillRect(0, 0, res, res);
  if (above) {
    x.fillStyle = `rgba(255,238,210,${(CLOUD.light * 0.28).toFixed(3)})`;
  } else {
    const us = mixc(pal.skyTop, [22, 28, 46], 0.4);
    x.fillStyle = `rgba(${us[0]},${us[1]},${us[2]},${(CLOUD.underShade * 0.72).toFixed(3)})`;
  }
  x.fillRect(0, 0, res, res);
  x.globalCompositeOperation = 'source-over';
  return c;
}
function gasCloudPalette() {
  const R = gasRamp || GAS_RAMPS.jovian;
  const rgb = (hx) => {
    const n = parseInt(hx.slice(1), 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  };
  // deep tone up high -> mid tone low for the sky behind the decks; clouds tinted to a bright band tone
  return { skyTop: rgb(R[0]), skyBot: rgb(R[3]), cloud: rgb(R[4]) };
}
function cloudPalette() {
  if (gasGiantMode) return gasCloudPalette();
  return lavaAmt > 0
    ? CLOUD_PAL.lava
    : iceAmt > 0
      ? CLOUD_PAL.ice
      : barrenAmt > 0 || craterAmt > 0
        ? CLOUD_PAL.barren
        : CLOUD_PAL.temperate;
}
// The cloud textures are six-octave fbm at 220x220, and a normal world builds THREE of them
// (two decks plus a tileable cruise field), a gas giant ten. That was happening lazily on the
// FIRST arrival frame -- i.e. a synchronous stall at the exact moment the descent starts, which
// is the one moment of the game that is pure authored animation and cannot absorb one.
//
// It is now built during createSurface instead, where the surface is being assembled anyway and
// a stall is already masked. That needs the SUN, which normally is not computed until the first
// render; tod is a module constant, so computing it early is deterministic and gives the same
// result the first frame would have.
let _cloudsPending = false;
export function primeArrivalClouds() {
  if (!_cloudsPending) return false;
  _cloudsPending = false;
  computeSun(tod);
  buildArrivalClouds();
  return true;
}
function buildArrivalClouds() {
  const pal = cloudPalette();
  const n = gasGiantMode ? GAS_CLOUD_LAYERS : CLOUD.layers;
  cloudLayers = [];
  for (let i = 0; i < n; i++) {
    const k = n === 1 ? 0.5 : i / (n - 1);
    const alt = CLOUD.botAlt + (CLOUD.topAlt - CLOUD.botAlt) * k;
    const base = buildCloudTex(cloudSeed + i * 13, false);
    const layer = {
      alt,
      par: 1.3 + (0.55 - 1.3) * k, // lower planes scroll a touch faster (parallax)
      texTop: tintCloudTex(base, alt, pal, true),
      texUnder: tintCloudTex(base, alt, pal, false),
    };
    if (i === 0 || gasGiantMode) {
      // the persistent cruise deck is an infinite tiled field -> seamless (tileable) texture. Gas
      // giants make EVERY deck persistent (you cruise among them all), so all of them get the field.
      const baseT = buildCloudTex(cloudSeed + i * 13, true);
      layer.texTiledTop = tintCloudTex(baseT, alt, pal, true);
      layer.texTiledUnder = tintCloudTex(baseT, alt, pal, false);
    }
    cloudLayers.push(layer);
  }
}
/** Cruise cloud-field placement. Splits the field's continuous screen origin into
 *  an integer TEXEL anchor for the pattern fill and an integer SCREEN origin for
 *  the blit. The anchor keeps nearest-neighbour sampling on a stable texel grid
 *  (no shimmer); the screen origin carries the sub-texel remainder, so the field
 *  advances in whole screen pixels (no texel-sized lurch). Pure, gated by
 *  cloud-motion.test.mjs: max error against the continuous position is half a
 *  screen pixel, everywhere. */
export function cloudFieldPlacement(e, f, sa, sd, w, h) {
  const tx = -e / sa, // texel offset of screen x=0 into the field
    ty = -f / sd;
  const ti = Math.floor(tx), // whole-texel anchor: the pattern fill translate
    tj = Math.floor(ty);
  const bw = Math.ceil(w / sa) + 4, // +4: two spare texels each side of the view
    bh = Math.ceil(h / sd) + 4;
  // buf pixel 0 holds field texel (ti-2, tj-2); its screen position keeps the
  // sub-texel remainder, rounded to a whole screen pixel
  const sx0 = Math.round(e + sa * (ti - 2)),
    sy0 = Math.round(f + sd * (tj - 2));
  return { ti, tj, bw, bh, sx0, sy0 };
}

// the arrival atmosphere: cloud planes warped through the projection + altitude haze
export function renderArrivalAtmo(ctx, w, h) {
  if (!RENDER_FEATURES.atmo) return;
  // cloud deck on cloud-bearing biomes whenever the ship is airborne: the lowest layer is the
  // persistent surface-flight deck, the high layer + whiteout only show during the arrival drop.
  if (!arrivalAtmo || onFoot || buggy.morphS <= 0.5) return;
  if (!cloudLayers) buildArrivalClouds();
  const pal = cloudPalette();
  // anchor the deck to the EASED flight floor, not the raw terrain under the camera: elevAt jumps
  // as you fly over ridges/cliffs, which lurched the deck (the terrain render uses smooth camZ, so
  // only the clouds jumped). flightFloor glides, so the deck holds a steady altitude. During the
  // arrival flightFloor == the landing-column floor, so the descent is unchanged.
  const camAlt = camZ - buggy.flightFloor;
  // fade the deck to clear by idle/hover altitude so settling drops below it onto the surface
  // and rising lifts back into it. During the arrival, camZ eases down behind the descent timer
  // and can lag, so the progress term also forces the deck to 0 exactly when arrivalT nulls.
  let gFade = clamp01((camAlt - 30) / 40);
  if (arrivalT != null) {
    // force the deck to 0 as the glide completes (camZ can lag the descent timer)
    const dprog = arrivalT / ARRIVAL_GLIDE;
    gFade = Math.min(gFade, clamp01((1 - dprog) / 0.15));
  }
  gFade *= clamp01((buggy.morphS - 0.5) / 0.4); // ease with the morph so the deck doesn't snap out/in
  if (gasGiantMode) gFade = 1; // gas giant: the cloud deck IS the environment -- never fade it out
  if (gFade <= 0) return;
  const t = nowT / 1000;
  ctx.save();
  ctx.imageSmoothingEnabled = false;
  ctx.globalAlpha = 1;
  // planes far -> near so nearer decks read on top
  const order = cloudLayers
    .map((L) => ({ L, d: Math.abs(L.alt - camAlt) }))
    .sort((a, b) => b.d - a.d);
  for (let oi = 0; oi < order.length; oi++) {
    const L = order[oi].L;
    if (!gasGiantMode && arrivalT == null && L.alt > CLOUD.botAlt + 1) continue; // high decks: arrival drop only (gas keeps all)
    const dZ = L.alt - camAlt; // + = plane above the camera
    const above = camAlt > L.alt;
    const dist = Math.abs(dZ);
    let op = 1;
    if (!above) op *= clamp01(1 - (dist - CLOUD.band) / CLOUD.fade);
    op *= clamp01(1.18 - dist / (CLOUD.fade * 1.7));
    op *= gFade;
    const inside = clamp01(1 - dist / CLOUD.band) * gFade;
    if (op <= 0.004 && inside <= 0.004) continue;
    const cruise = arrivalT == null; // persistent deck -> infinite tiled field (seamless, no runout)
    const tex = cruise ? (above ? L.texTiledTop : L.texTiledUnder) : above ? L.texTop : L.texUnder;
    const span = CLOUD.span;
    const texelW = span / tex.width;
    const sa = ZV * texelW;
    const sd = T_CT * ZV * texelW;
    // wind + camera parallax as one world-space scroll. The cruise field tiles, so its offset
    // wraps over one texture span: same image (the field is periodic) but the fill coords stay
    // bounded when flying far. The arrival patch keeps the raw offset (its travel is tiny).
    let scrollX = CLOUD.windX * t * L.par - cam.x * L.par;
    let scrollY = CLOUD.windY * t * L.par - cam.y * L.par;
    if (cruise) {
      scrollX %= span;
      scrollY %= span;
    }
    const e = BW / 2 + ZV * (scrollX - span / 2 - camShX);
    // the deck is distant atmosphere: it ignores camVert (the speed rumble / landing bob) so it
    // stays steady instead of bobbing with the ship. camVert is ~0 during the arrival anyway.
    const f = HORIZON - dZ * T_HS * ZV + T_CT * ZV * (scrollY - span / 2);
    if (op > 0.004) {
      ctx.save();
      ctx.globalAlpha = clamp01(op);
      if (cruise) {
        // ANCHOR AND ORIGIN ARE SPLIT (cloudFieldPlacement). The field's continuous
        // screen offset becomes an integer texel anchor for the pattern fill plus an
        // integer screen origin for the blit. History: the field was first snapped to
        // whole SCREEN pixels to kill the sub-pixel scroll shimmer (nearest-neighbour
        // resampling flickered under fractional origins), and the 1:1-tiling rework
        // below then cancelled the fractional screen offset entirely -- all motion
        // moved into the pattern translate, which nearest-neighbour quantises to
        // whole TEXELS, so the deck stalled and lurched ~a texel (~4-9 px) at a time
        // in flight. Anchoring the fill at a whole texel keeps sampling stable
        // between frames (no shimmer), and rounding the blit origin to a whole
        // screen pixel keeps the motion quantum at 1 px (no lurch). Measured by
        // test-harness/cloud-motion-probe.mjs.
        const { ti, tj, bw, bh, sx0, sy0 } = cloudFieldPlacement(e, f, sa, sd, w, h);
        // TILE AT 1:1, THEN SCALE ONCE. This used to fillRect the pattern with the ~9x scale
        // already on the transform, so the browser resampled the pattern per DESTINATION pixel
        // -- a full-viewport per-pixel resample every frame, with imageSmoothingEnabled false
        // keeping it off the fast path. Tiling into a texel-sized buffer first makes the repeat
        // work ~7k pixels instead of the whole viewport, and the magnification becomes a single
        // drawImage. Nearest-neighbour either way.
        const buf = cloudTileBuf(bw, bh);
        if (buf) {
          const bx = buf.getContext('2d');
          bx.setTransform(1, 0, 0, 1, 0, 0);
          bx.clearRect(0, 0, buf.width, buf.height);
          let pat = above ? L.patTop : L.patUnder;
          if (!pat) {
            pat = bx.createPattern(tex, 'repeat');
            if (above) L.patTop = pat;
            else L.patUnder = pat;
          }
          if (pat) {
            bx.imageSmoothingEnabled = false;
            bx.save();
            // integer translate: the pattern lands exactly on buffer pixels, so the
            // fill is byte-stable however the sub-texel remainder moves
            bx.translate(-(ti - 2), -(tj - 2));
            bx.fillStyle = pat;
            bx.fillRect(ti - 2, tj - 2, bw, bh);
            bx.restore();
            ctx.transform(1, 0, 0, 1, sx0, sy0); // whole-screen-pixel placement
            ctx.drawImage(buf, 0, 0, bw, bh, 0, 0, bw * sa, bh * sd);
          }
        }
      } else {
        ctx.transform(sa, 0, 0, sd, e, f); // compose the affine onto the scene transform
        if (f + sd * tex.height > -30 && f < h + 30) ctx.drawImage(tex, 0, 0);
      }
      ctx.restore();
    }
    if (inside > 0.01 && arrivalT != null) {
      const wc = mixc([246, 249, 252], pal.cloud, 0.18);
      ctx.globalAlpha = 1;
      ctx.fillStyle = `rgba(${wc[0]},${wc[1]},${wc[2]},${(inside * 0.92).toFixed(3)})`;
      ctx.fillRect(0, 0, w, h);
    }
  }
  // atmospheric haze, densest high (sits over the planes, clears as you drop)
  const hk = ss(30, 560, camAlt);
  if (hk > 0.01) {
    const hz = mixc(pal.skyBot, pal.cloud, 0.4);
    ctx.globalAlpha = 1;
    ctx.fillStyle = `rgba(${hz[0]},${hz[1]},${hz[2]},${(CLOUD.haze * hk * gFade).toFixed(3)})`;
    ctx.fillRect(0, 0, w, h);
  }
  ctx.restore();
}

// ── per-surface configuration: the createSurface lines, moved verbatim ──────
export function configureAtmo(biome, variant) {
  arrivalAtmo = biome !== 'LUNAR'; // moons (LUNAR) airless; gas giants reuse the deck as their atmosphere
  cloudLayers = null;
  {
    const s = String(biome) + ':' + String(variant);
    let hh = 2166136261;
    for (let i = 0; i < s.length; i++) hh = Math.imul(hh ^ s.charCodeAt(i), 16777619);
    cloudSeed = (hh >>> 0) % 100000 || 1;
  }
  _cloudsPending = arrivalAtmo; // built during the descent, not on its first frame -- see below
}
