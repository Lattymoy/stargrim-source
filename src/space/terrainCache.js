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
  getSurfaceCarve,
} from './terrainKernel.js';

// The SAMPLER lives in the kernel (rasterTerrain reads it, and the kernel must not import
// this module). Re-exported here so callers have one import site for the whole feature.
export {
  sampleChunk,
  chunkCovers,
  makeSample,
  setFieldChunk,
  getFieldChunk,
  setFieldGrid,
  getFieldGrid,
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
let _stepOverride = 0;
/** Force a cell size (0 = use the measured default). `?fieldcell=1` / __fieldCell(1). */
export function setCellStep(u) {
  _stepOverride = u > 0 ? u : 0;
}
export function suggestedStep() {
  return _stepOverride || 0.5;
}

/**
 * Bake a square chunk of the CURRENTLY CONFIGURED surface. Pure with respect to the
 * kernel's configure() state; call it again after configure() changes.
 *
 * @param x0,y0  world position of cell (0,0)
 * @param n      cells per side
 * @param step   world units per cell
 */
export function beginChunk(x0, y0, n, step) {
  const ch = chunkChannels();
  const cells = n * n;
  const c = {
    x0,
    y0,
    n,
    step,
    inv: 1 / step,
    carveV: getSurfaceCarve().v, // era at BIRTH; a carve landing mid-bake abandons the wip
    // ci/cj are declared HERE, not bolted on by gridEnsure later. Adding a property after
    // construction transitions the object's hidden class, and sampleChunk then sees two
    // shapes and its property loads go megamorphic -- measured at 117ms per frame of pure
    // resolve overhead against a 47ms cached raster, i.e. the deopt cost more than the
    // whole feature saved. One shape, always.
    ci: 0,
    cj: 0,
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
  c.rows = 0; // rows filled so far -- a chunk is only readable once rows === n
  return c;
}

/**
 * Fill up to `maxRows` more rows of a chunk begun by beginChunk. Returns true when the
 * chunk is complete.
 *
 * Baking is row-resumable because it is far too big to be atomic: a 512-cell chunk is
 * 262,144 cells, measured at ~260ms, which is sixteen frames. A caller spends whatever
 * budget it has and comes back -- and because a partial chunk never enters the grid, the
 * terrain renders from live evaluation meanwhile instead of from half a chunk.
 */
export function bakeRows(c, maxRows) {
  const n = c.n,
    step = c.step,
    x0 = c.x0,
    y0 = c.y0;
  const end = Math.min(n, c.rows + maxRows);
  const aux = { riverLava: 0, riverSpill: 0, lavaSpill: 0, contElev: 0 };
  for (let j = c.rows; j < end; j++) {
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
  c.rows = end;
  return end === n;
}

/** Bake a whole chunk in one call. The blocking path: setup, tests, and the worker. */
export function bakeChunk(x0, y0, n, step) {
  // CARVE COHERENCE (Settlement Arc S3): every chunk carries the settlement-
  // carve version it was BORN under (stamped in beginChunk, so the
  // incremental wip path inherits it too). When the version moves -- an
  // async settlement bake landing mid-session -- gridWant sweeps the stale
  // chunks, gridTick abandons a mid-bake wip, and gridPublish refuses a
  // stale-era publish. Self-healing at the cache layer.
  const c = beginChunk(x0, y0, n, step);
  bakeRows(c, n);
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

// ── THE RESIDENCY RING ───────────────────────────────────────────────────────────────
// A chunk is CELLS x step of ground -- 512 units at 1024 cells and 0.5u. The view spans
// ~768 units, so the player is always inside a small neighbourhood of resident chunks,
// and traversal continuously retires chunks behind and needs new ones ahead.
//
// SIZED FROM THE REAL MOVEMENT CONSTANTS. Rover tops at 150 u/s and the starship at 235,
// so a 512-unit chunk is crossed in 3.4s and 2.2s respectively. A bake measured 1.0-2.2s
// per 1400^2 on a desktop, so on a phone the lead has to be at least one chunk and
// realistically two at ship speed -- hence PREFETCH, which biases residency along the
// velocity vector instead of keeping a symmetric disc. A symmetric ring wastes half its
// budget on ground already behind the player.
//
// Baking is BUDGETED per call. Nothing here blocks a frame for a whole chunk: gridEnsure
// bakes at most `maxBakes` and returns how many it did, so a caller can spread the work
// across frames, hand it to the terrain worker, or spend it inside the descent transition
// (1.35s of authored animation, which is where the spawn chunk belongs).

/**
 * A residency grid. `span` is world units per chunk; slots are direct-mapped 4x4.
 *
 * 512 cells (256u at 0.5u) is measured, not guessed: a 3x3-plus-lead ring at 1024 cells
 * holds 170MB in SCORCHED, which no phone will give up. 512 brings the same ring to 43MB.
 */
export function createGrid(cells = 512, step = suggestedStep()) {
  const span = cells * step;
  return {
    cells,
    step,
    span,
    inv: 1 / span,
    slots: new Array(16).fill(null),
    wip: null, // the chunk under construction, if any
    baked: 0, // lifetime counter of COMPLETED chunks, for budgeting and tests
    carveV: getSurfaceCarve().v, // settlement-carve era; gridWant sweeps on change
  };
}

/** How many chunks the grid currently holds. */
export function gridResident(g) {
  let n = 0;
  for (const c of g.slots) if (c !== null) n++;
  return n;
}

/** The resident chunk covering (wx,wy), or null. Mirrors the kernel's own resolve. */
export function gridChunkAt(g, wx, wy) {
  const ci = Math.floor(wx * g.inv),
    cj = Math.floor(wy * g.inv);
  const c = g.slots[((ci & 3) << 2) | (cj & 3)];
  return c !== null && c.ci === ci && c.cj === cj ? c : null;
}

/**
 * Make the neighbourhood around (wx,wy) resident, biased along (vx,vy).
 *
 * The budget is ROWS, not chunks: a whole chunk is ~260ms, sixteen frames, so chunk
 * granularity cannot be spread. Returns the lifetime count of COMPLETED chunks. A chunk
 * under construction is never published, so the terrain renders from live evaluation until
 * it is whole rather than from half a bake.
 */
export function gridEnsure(g, wx, wy, vx = 0, vy = 0, rowBudget = 32) {
  const ci = Math.floor(wx * g.inv),
    cj = Math.floor(wy * g.inv);
  // THE FULL 3x3, diagonals included. A plus-shape is the obvious residency set and it is
  // wrong: the view spans ~768 units and reaches the CORNER chunk, so a cross leaves the
  // diagonals falling through to live evaluation. Measured, that cost the whole feature --
  // 1.4x with a cross against 3.6x with full coverage, because a miss is not a cheap miss,
  // it is the original per-sample field evaluation. Nearest-first so a budgeted call always
  // covers the ground under the player before it spends on the periphery.
  const want = [[ci, cj]];
  for (const [di, dj] of [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
    [1, 1],
    [1, -1],
    [-1, 1],
    [-1, -1],
  ])
    want.push([ci + di, cj + dj]);
  // ...plus LEAD along the velocity vector, which is what makes this a ring and not a disc
  const li = vx > 0 ? 1 : vx < 0 ? -1 : 0,
    lj = vy > 0 ? 1 : vy < 0 ? -1 : 0;
  if (li || lj) want.push([ci + li * 2, cj + lj * 2]);
  // Finish what is already started before opening anything new -- a half-built chunk is
  // memory held for no benefit, since it cannot be read until it is complete.
  const left = rowBudget;
  if (g.wip !== null) {
    if (g.wip.carveV !== getSurfaceCarve().v) {
      // the settlement carve landed while this chunk was mid-bake: its early
      // rows are pre-carve ground -- abandon rather than publish a chunk
      // that is half one era, half the other
      g.wip = null;
    } else if (bakeRows(g.wip, left)) {
      g.slots[((g.wip.ci & 3) << 2) | (g.wip.cj & 3)] = g.wip; // publish; evicts the slot's old occupant
      g.baked++;
      g.wip = null;
    }
    return g.baked;
  }
  const w = gridWant(g, wx, wy, vx, vy); // ONE definition of what the ring wants
  if (w !== null) {
    const k = ((w.ci & 3) << 2) | (w.cj & 3);
    const c = beginChunk(w.x0, w.y0, w.n, w.step);
    c.ci = w.ci;
    c.cj = w.cj;
    if (bakeRows(c, left)) {
      g.slots[k] = c;
      g.baked++;
    } else {
      g.wip = c; // out of budget: resume next call, publish nothing yet
    }
  }
  return g.baked;
}

/** Total bytes held across every resident chunk -- the number to budget against a phone. */
export function gridBytes(g) {
  let b = 0;
  for (const c of g.slots) if (c !== null) b += chunkBytes(c);
  return b;
}

// ── OFF-THREAD BAKING ────────────────────────────────────────────────────────────────
// A chunk is ~500ms. Slicing it into 8-row frame budgets keeps the main thread alive but
// still spends real time there, and that budget is a guess against one device -- on a
// slower phone the slices are the one thing left that can hitch, during the first seconds
// of every surface. A dedicated worker removes the risk instead of tuning around it.
//
// Chunks are plain typed arrays, so they cross the boundary zero-copy by transfer.

/** The chunk's channels as raw buffers + the transfer list. Used by the bake worker. */
export function chunkBuffers(c) {
  const channels = {};
  const transfer = [];
  for (const k of ['wz', 'gh', 'cv', 'contElev', 'lavaG', 'riverDist', 'lavaSpill']) {
    if (!c[k]) continue;
    channels[k] = c[k].buffer;
    transfer.push(c[k].buffer);
  }
  return { channels, transfer };
}

/** Rebuild a chunk from a bake worker's reply. Inverse of chunkBuffers. */
export function attachBaked(msg) {
  const f = (b) => (b ? new Float32Array(b) : null);
  const u = (b) => (b ? new Uint8Array(b) : null);
  const ch = msg.channels;
  return {
    x0: msg.x0,
    y0: msg.y0,
    n: msg.n,
    step: msg.step,
    carveV: msg.carveV, // the settlement-carve era the worker baked under

    inv: 1 / msg.step,
    craterAmt: msg.amounts.craterAmt,
    iceAmt: msg.amounts.iceAmt,
    lavaAmt: msg.amounts.lavaAmt,
    tempAmt: msg.amounts.tempAmt,
    ci: msg.ci,
    cj: msg.cj,
    rows: msg.n, // arrives complete or not at all
    wz: f(ch.wz),
    gh: f(ch.gh),
    cv: f(ch.cv),
    contElev: f(ch.contElev),
    lavaG: f(ch.lavaG),
    riverDist: f(ch.riverDist),
    lavaSpill: u(ch.lavaSpill),
  };
}

/**
 * Which chunk the grid wants next, or null if its neighbourhood is already resident.
 * Pure -- it bakes nothing. The caller decides who does the work: gridEnsure on the main
 * thread, or a bake worker off it.
 */
export function gridWant(g, wx, wy, vx = 0, vy = 0) {
  // carve-version sweep: drop every resident chunk baked under an older
  // settlement carve, then let the normal want logic rebake the neighbourhood
  const cv = getSurfaceCarve().v;
  if (g.carveV !== cv) {
    for (let i = 0; i < g.slots.length; i++)
      if (g.slots[i] !== null && g.slots[i].carveV !== cv) g.slots[i] = null;
    g.carveV = cv;
  }
  const ci = Math.floor(wx * g.inv),
    cj = Math.floor(wy * g.inv);
  const want = [[ci, cj]];
  for (const [di, dj] of [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
    [1, 1],
    [1, -1],
    [-1, 1],
    [-1, -1],
  ])
    want.push([ci + di, cj + dj]);
  // LEAD. Two chunks downrange, and the two flanking it -- a fan, not a line, because the
  // player steers. Reaching this far was not affordable while the bake sat on the main
  // thread; off-thread it costs queue time, which is exactly the resource that is free
  // when the ring is otherwise idle. The direct-mapped slot table holds 16, and the 3x3
  // plus this fan is 13, so nothing here can evict something still in view.
  const li = vx > 0 ? 1 : vx < 0 ? -1 : 0,
    lj = vy > 0 ? 1 : vy < 0 ? -1 : 0;
  if (li || lj) {
    want.push([ci + li * 2, cj + lj * 2]);
    if (li && lj) want.push([ci + li * 2, cj + lj], [ci + li, cj + lj * 2]);
    else if (li) want.push([ci + li * 2, cj + 1], [ci + li * 2, cj - 1]);
    else want.push([ci + 1, cj + lj * 2], [ci - 1, cj + lj * 2]);
  }
  for (const [i, j] of want) {
    const cur = g.slots[((i & 3) << 2) | (j & 3)];
    if (cur !== null && cur.ci === i && cur.cj === j) continue;
    return { ci: i, cj: j, x0: i * g.span, y0: j * g.span, n: g.cells, step: g.step };
  }
  return null;
}

/** Publish a completed chunk into the grid. Evicts whatever shared its slot. */
export function gridPublish(g, c) {
  // a bake that raced a carve change is meaningless under the new ground --
  // same law as the surface-change drop in the bake worker's reply handler
  if (c.carveV !== undefined && c.carveV !== getSurfaceCarve().v) return g.baked;
  g.slots[((c.ci & 3) << 2) | (c.cj & 3)] = c;
  g.baked++;
  return g.baked;
}
