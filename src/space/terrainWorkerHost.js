// Terrain worker HOST (main thread side, Renderer Performance Arc, Piece 1 Step D). Owns the
// Worker, a double-buffered transfer pool, and the submit/blit handshake. Design notes:
//
// - The terrain raster is expensive, so the worker produces terrain at ITS OWN rate; the main
//   thread stays smooth and blits the most-recent completed terrain every frame (so the terrain
//   trails the foreground by the worker's render time, not a fixed one frame).
// - TWO buffer sets ping-pong: while one is with the worker (transferred away, neutered), the
//   other is held by the main thread and blitted. Ownership returns on the worker's reply.
// - The buffer SIZE tracks the adaptive render scale, so a render-scale change reallocates the
//   pool and the caller renders that one frame synchronously (see needsSyncFrame) to avoid a
//   blank flash. A `gen` counter drops any in-flight render that returns at the old size.
//
// API: needsSyncFrame(w,h) -> true when the caller should render synchronously this frame and then
// call notePrimed(w,h); tick({ctx,amounts,tod,w,h}) -> the ready set {pixels,depth,height,w,h} to
// blit (or null), and submits a fresh frame to the worker when it is idle.

import { getSurfaceCarve } from './terrainKernel.js';
let worker = null;
let carveSentV = -1; // last settlement-carve version shipped to the live worker
let frameId = 0;
let gen = 0;
let poolW = 0,
  poolH = 0;

// each set: { pixels:ArrayBuffer, depth:ArrayBuffer, height:ArrayBuffer, w, h, held:bool }
const sets = [newSet(), newSet()];
let readyIdx = -1; // last completed render, held by the main thread (blittable)
let inflightIdx = -1; // set currently with the worker (transferred away)

function newSet() {
  return { pixels: null, depth: null, height: null, w: 0, h: 0 };
}

function allocSet(s, w, h) {
  const px = w * h;
  s.pixels = new ArrayBuffer(px * 4); // RGBA8 / Uint32
  s.depth = new ArrayBuffer(px * 4); // Float32
  s.height = new ArrayBuffer(px * 4); // Float32
  s.w = w;
  s.h = h;
}

function ensureWorker() {
  if (worker) return;
  worker = new Worker(new URL('./terrainWorker.js', import.meta.url), { type: 'module' });
  carveSentV = -1; // a fresh worker holds no carve; re-ship on its first frame
  worker.onmessage = (e) => {
    const m = e.data;
    // return the buffers to the set that was in flight
    const i = inflightIdx;
    inflightIdx = -1;
    if (i < 0) return;
    sets[i].pixels = m.pixels;
    sets[i].depth = m.depth;
    sets[i].height = m.height;
    sets[i].w = m.w;
    sets[i].h = m.h;
    // stale-sized render (a resize happened while it was out) -> reclaim as free, do not show
    if (m.gen !== gen) return;
    // the freshly returned set becomes the one we blit; the old ready falls free
    readyIdx = i;
  };
}

// (re)size the pool and reset the pipeline. The in-flight set (if any) keeps rendering and will be
// dropped on return via the gen check; the held/free sets are reallocated to the new size.
export function resyncPool(w, h) {
  gen++;
  poolW = w;
  poolH = h;
  readyIdx = -1;
  for (let i = 0; i < sets.length; i++) {
    if (i === inflightIdx) continue; // can't touch the buffers the worker holds
    allocSet(sets[i], w, h);
  }
}

// true when there's nothing valid to show at the requested size (startup or just after a resize),
// so the caller should render this frame synchronously, then call notePrimed(w,h).
export function needsSyncFrame(w, h) {
  return poolW !== w || poolH !== h;
}

export function notePrimed(w, h) {
  resyncPool(w, h);
}

export function tick(req) {
  ensureWorker();
  const { ctx, amounts, tod, w, h } = req;

  // 1) what to blit this frame: the ready set, if it matches the current size
  let result = null;
  if (readyIdx >= 0 && sets[readyIdx].w === w && sets[readyIdx].h === h) {
    const s = sets[readyIdx];
    result = { pixels: s.pixels, depth: s.depth, height: s.height, w: s.w, h: s.h };
  }

  // 2) submit a fresh frame iff the worker is idle and a set is free (neither ready nor in flight)
  if (inflightIdx < 0) {
    const freeIdx = readyIdx === 0 ? 1 : readyIdx === 1 ? 0 : 0;
    if (freeIdx !== readyIdx) {
      const s = sets[freeIdx];
      if (s.w !== w || s.h !== h || !s.pixels) allocSet(s, w, h);
      inflightIdx = freeIdx;
      // settlement carve: ship the data ONCE per version; every other frame
      // carries only the version number for the worker's stale check
      const cv = getSurfaceCarve();
      const carveMsg = cv.v !== carveSentV ? { carve: cv } : { carveV: cv.v };
      if (cv.v !== carveSentV) carveSentV = cv.v;
      worker.postMessage(
        {
          frameId: frameId++,
          gen,
          tod,
          amounts,
          ...carveMsg,
          ctx: { ...ctx, w, h },
          pixels: s.pixels,
          depth: s.depth,
          height: s.height,
        },
        [s.pixels, s.depth, s.height],
      );
      // the set's buffers are now neutered on this side until the worker replies
      s.pixels = null;
      s.depth = null;
      s.height = null;
    }
  }

  return result;
}

// tear down (e.g. when toggling the feature off) so a stale worker doesn't linger
export function dispose() {
  if (worker) {
    worker.terminate();
    worker = null;
  }
  readyIdx = -1;
  inflightIdx = -1;
  poolW = 0;
  poolH = 0;
  gen++;
}

// Drop the held terrain and force the next frame to render synchronously (needsSyncFrame -> true).
// Called on surface entry: a worker that persisted from a previous surface would otherwise blit
// that surface's terrain for one frame when the new buffer size happens to match. gen++ also drops
// any in-flight render from the previous surface when it returns.
export function invalidate() {
  readyIdx = -1;
  poolW = 0;
  poolH = 0;
  gen++;
}
