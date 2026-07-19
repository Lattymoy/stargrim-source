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
//   cv         craterAmt>0 raw crater contribution -- a SHADING input (bowl AO), not only
//                          height, so folding it into wz would flatten every bowl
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
  craterField,
  megaCraterField,
  giantCraterField,
  craterAmt,
  iceAmt,
  lavaAmt,
  tempAmt,
} from './terrainKernel.js';

// The SAMPLER lives in the kernel (rasterTerrain reads it, and the kernel must not import
// this module). Re-exported here so callers have one import site for the whole feature.
export {
  sampleChunk,
  chunkCovers,
  makeSample,
  setFieldChunk,
  getFieldChunk,
} from './terrainKernel.js';

/** Which channels the currently-configured biome actually consumes. */
export function chunkChannels() {
  return {
    wz: true,
    gh: iceAmt > 0,
    cv: craterAmt > 0,
    contElev: tempAmt > 0,
    lava: lavaAmt > 0,
  };
}

/**
 * World units per cell. 0.5u everywhere.
 *
 * This was briefly per-biome (1u for everything but ice) on the strength of the HEIGHT
 * error, where only ice missed tolerance at 1u. Rendering it proved that metric the wrong
 * judge: measured as PIXELS DIFFERING from a live raster, 1u costs rocky 6.28% and
 * scorched 6.82%, which 0.5u brings to 1.37% and 2.34%. Height error and pixel error are
 * not the same question, because the shader reads the field's SLOPE, and a slope is a
 * difference of two heights -- so an error small against the terrain is large against the
 * quantity actually being shaded.
 *
 * Chunks are sized in CELLS, not world units, so a finer cell buys resolution by covering
 * less ground rather than by costing more memory: at 0.5u a 1024-cell chunk is 512 units
 * of terrain and 17MB at worst. The view spans ~768 units, so several chunks are resident
 * at once -- which is what the residency ring is for, and why it is a requirement rather
 * than an optimisation.
 */
export function suggestedStep() {
  return 0.5;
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
    // cv is NOT just height: the shader reads it for crater-bowl ambient occlusion, so a
    // cache that folded it into wz would flatten every bowl's shading.
    cv: ch.cv ? new Float32Array(cells) : null,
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
      if (c.cv) c.cv[o] = craterField(wx, wy) + megaCraterField(wx, wy) + giantCraterField(wx, wy);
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

/** Bytes a chunk holds -- for budgeting the residency ring against a phone. */
export function chunkBytes(c) {
  let b = 0;
  for (const k of ['wz', 'gh', 'cv', 'contElev', 'lavaG', 'riverDist', 'lavaSpill'])
    if (c[k]) b += c[k].byteLength;
  return b;
}
