// ─────────────────────────────────────────────────────────────
// terrainCache — the world-locked field cache.
//
// WHY. rasterTerrain re-derives the elevation field from ~25 noise functions for every
// march sample, every frame: 58,560 samples at 480x270/RS2, measured at 74ms of the
// frame. The field is STATIC (a pure function of world position for a given surface), so
// that work is the same answer computed again each time the camera moves a pixel.
//
// WHAT. A chunk bakes the field once per world cell and the raster reads it back. Not a
// heightmap: the field functions are DUAL-PURPOSE, returning a height and writing shade
// side-channels (contElev / riverLava / riverSpill / lavaSpill) that the shader consumes.
// Caching height alone and skipping the calls puts temperate terrain 44.87% of pixels
// wrong -- and that error does NOT shrink with a finer cell, which is how you tell it
// apart from sampling error. So every consumed channel is baked.
//
// CHANNELS are biome-gated, because an unused channel is memory a phone does not have:
//   wz         always     composed surface elevation (what the march paints)
//   gh         iceAmt>0   roverGroundH's height -- differs from wz ONLY here (iceBase vs
//                         iceField), and it is what the shadow probe reads
//   contElev   tempAmt>0  continental macro height: tells open ocean from inland water
//   riverDist  lavaAmt>0  \  distance to the river centreline -- the CONTINUOUS quantity
//                           } behind riverLava/riverSpill, which are steps and cannot be
//   lavaG      lavaAmt>0   } interpolated; riverSignals() re-derives them at sample time
//   lavaSpill  lavaAmt>0  /  lavaHeat's return (crater lakes) + its halo
//
// The 0..1 channels are Uint8 (1/255 steps, far under one shading band); heights are
// Float32. A chunk is a plain object of typed arrays -- structured-cloneable, so the
// terrain worker can bake one and post it across without a copy of this module's logic.
//
// The kernel does NOT import this module (it would be a cycle, and the kernel must stay
// dependency-free for the worker). Chunks are handed to it via setFieldChunk().
// ─────────────────────────────────────────────────────────────

import {
  elevAt,
  roverGroundH,
  lavaHeat,
  riverDist,
  riverSignals,
  craterAmt,
  iceAmt,
  lavaAmt,
  tempAmt,
} from './terrainKernel.js';

/** Which channels the currently-configured biome actually consumes. */
export function chunkChannels() {
  return {
    wz: true,
    gh: iceAmt > 0,
    contElev: tempAmt > 0,
    lava: lavaAmt > 0,
  };
}

/**
 * World units per cell for the configured biome.
 *
 * Bilinear error scales with how sharp the field's features are, and the biomes are not
 * equal: measured max |cached - live| over a chunk, ICE runs 1.433 at 1u, 0.485 at 0.5u,
 * 0.209 at 0.25u (mean only 0.03 -- the error lives on isolated ridges, not everywhere),
 * while the others sit inside 0.5 at 1u. Ice therefore gets a finer cell.
 *
 * Chunks are sized in CELLS, not world units, so a finer cell buys resolution by covering
 * less ground rather than by costing more memory. The residency ring absorbs that as more
 * chunks, which is the cheaper trade on a phone.
 */
export function suggestedStep() {
  return iceAmt > 0 ? 0.5 : 1;
}

/**
 * Bake a square chunk of the CURRENTLY CONFIGURED surface. Pure with respect to the
 * kernel's configure() state; call it again after configure() changes.
 *
 * @param x0,y0  world position of cell (0,0)
 * @param n      cells per side
 * @param step   world units per cell
 */
export function bakeChunk(x0, y0, n, step) {
  const ch = chunkChannels();
  const cells = n * n;
  const c = {
    x0,
    y0,
    n,
    step,
    inv: 1 / step,
    craterAmt,
    iceAmt,
    lavaAmt,
    tempAmt, // stamped so a stale chunk is detectable
    wz: new Float32Array(cells),
    gh: ch.gh ? new Float32Array(cells) : null,
    contElev: ch.contElev ? new Float32Array(cells) : null,
    lavaG: ch.lava ? new Float32Array(cells) : null,
    // riverLava is a STEP at the lava edge and does NOT converge under bilinear (measured:
    // 0.451 error at 1u, 0.450 at 0.5u, 0.599 at 0.25u -- a finer cell narrows the bad band
    // without shrinking the error, which is the signature of interpolating a discontinuity).
    // The continuous quantity underneath is the distance to the centreline, so THAT is what
    // is stored; riverSignals() re-derives both signals at sample time and puts the edge
    // exactly where the field puts it. One f32 replaces two u8 and is strictly more correct.
    riverDist: ch.lava ? new Float32Array(cells) : null,
    lavaSpill: ch.lava ? new Uint8Array(cells) : null,
  };
  const aux = { riverLava: 0, riverSpill: 0, lavaSpill: 0, contElev: 0 };
  for (let j = 0; j < n; j++) {
    const wy = y0 + j * step;
    const row = j * n;
    for (let i = 0; i < n; i++) {
      const wx = x0 + i * step;
      const o = row + i;
      // roverGroundH fills the river/temperate aux as a side effect; elevAt does not, so
      // it is called FIRST and its aux read here. (elevAt and roverGroundH differ only
      // under ice, which is why gh exists at all.)
      aux.riverLava = 0;
      aux.riverSpill = 0;
      aux.lavaSpill = 0;
      aux.contElev = 0;
      const g = roverGroundH(wx, wy, aux);
      c.wz[o] = elevAt(wx, wy);
      if (c.gh) c.gh[o] = g;
      if (c.contElev) c.contElev[o] = aux.contElev;
      if (c.lavaG) {
        c.riverDist[o] = riverDist(wx, wy);
        aux.lavaSpill = 0;
        c.lavaG[o] = lavaHeat(wx, wy, aux);
        c.lavaSpill[o] = clamp255(aux.lavaSpill);
      }
    }
  }
  return c;
}

function clamp255(v) {
  const x = v * 255;
  return x < 0 ? 0 : x > 255 ? 255 : x | 0;
}

/** True if (wx,wy) has a full bilinear neighbourhood inside the chunk. */
export function chunkCovers(c, wx, wy) {
  const fx = (wx - c.x0) * c.inv,
    fy = (wy - c.y0) * c.inv;
  return fx >= 0 && fy >= 0 && fx < c.n - 1 && fy < c.n - 1;
}

/**
 * Bilinear-sample every present channel into `out`. Returns false (leaving `out`
 * untouched) when the point is outside, so the caller can fall through to live
 * evaluation at a chunk edge rather than clamping and inventing terrain.
 */
export function sampleChunk(c, wx, wy, out) {
  const fx = (wx - c.x0) * c.inv,
    fy = (wy - c.y0) * c.inv;
  if (!(fx >= 0 && fy >= 0 && fx < c.n - 1 && fy < c.n - 1)) return false;
  const i = fx | 0,
    j = fy | 0,
    tx = fx - i,
    ty = fy - j;
  const n = c.n,
    o = j * n + i,
    o2 = o + n;
  const w00 = (1 - tx) * (1 - ty),
    w10 = tx * (1 - ty),
    w01 = (1 - tx) * ty,
    w11 = tx * ty;
  out.wz = c.wz[o] * w00 + c.wz[o + 1] * w10 + c.wz[o2] * w01 + c.wz[o2 + 1] * w11;
  out.gh = c.gh ? c.gh[o] * w00 + c.gh[o + 1] * w10 + c.gh[o2] * w01 + c.gh[o2 + 1] * w11 : out.wz;
  out.contElev = c.contElev
    ? c.contElev[o] * w00 +
      c.contElev[o + 1] * w10 +
      c.contElev[o2] * w01 +
      c.contElev[o2 + 1] * w11
    : 0;
  if (c.lavaG) {
    out.lavaG = c.lavaG[o] * w00 + c.lavaG[o + 1] * w10 + c.lavaG[o2] * w01 + c.lavaG[o2 + 1] * w11;
    out.lavaSpill = bi8(c.lavaSpill, o, o2, w00, w10, w01, w11);
    // interpolate the CONTINUOUS distance, then apply the field's own piecewise law
    const d =
      c.riverDist[o] * w00 +
      c.riverDist[o + 1] * w10 +
      c.riverDist[o2] * w01 +
      c.riverDist[o2 + 1] * w11;
    riverSignals(d, out);
  } else {
    out.lavaG = 0;
    out.riverLava = 0;
    out.riverSpill = 0;
    out.lavaSpill = 0;
  }
  return true;
}

function bi8(a, o, o2, w00, w10, w01, w11) {
  return (a[o] * w00 + a[o + 1] * w10 + a[o2] * w01 + a[o2 + 1] * w11) / 255;
}

/** A fresh out-param for sampleChunk. */
export function makeSample() {
  return { wz: 0, gh: 0, contElev: 0, lavaG: 0, riverLava: 0, riverSpill: 0, lavaSpill: 0 };
}

/** Bytes a chunk holds -- for budgeting the residency ring against a phone. */
export function chunkBytes(c) {
  let b = 0;
  for (const k of ['wz', 'gh', 'contElev', 'lavaG', 'riverDist', 'lavaSpill'])
    if (c[k]) b += c[k].byteLength;
  return b;
}
