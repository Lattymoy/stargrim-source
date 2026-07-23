// Terrain worker (Renderer Performance Arc, Piece 1 Step D). Runs the kernel's per-pixel
// rasterTerrain OFF the main thread so the ~74% terrain cost leaves the frame budget. The worker
// shares no memory with the main thread, so each frame it receives the per-frame inputs + palette
// as plain data and the output buffers as transferred ArrayBuffers, fills them, and transfers them
// back; the main thread blits the result (one frame late). SUN is reproduced locally from the
// fixed time-of-day, and the per-surface biome amounts come through configure().
import { rasterTerrain, configure, computeSun, setSurfaceCarve } from './terrainKernel.js';

let _tod = null; // last applied time-of-day (so we only recompute SUN when it changes)

onmessage = (e) => {
  const m = e.data;
  // per-surface lighting + biome amounts (cheap; applied every frame so the worker's kernel state
  // always matches the main thread's, even if tod becomes dynamic later)
  if (m.tod !== _tod) {
    computeSun(m.tod);
    _tod = m.tod;
  }
  configure(m.amounts);
  // settlement carve arrives ONCE per version (the host gates it); a message
  // without a carve field leaves the worker's current carve standing
  if (m.carve !== undefined) setSurfaceCarve(m.carve.roads || m.carve.cities ? m.carve : null);

  // rebuild the typed-array views over the transferred buffers
  const terData32 = new Uint32Array(m.pixels);
  const depthBuf = new Float32Array(m.depth);
  const heightBuf = new Float32Array(m.height);

  const c = m.ctx;
  rasterTerrain({
    cam: c.cam,
    camZ: c.camZ,
    camVert: c.camVert,
    camShX: c.camShX,
    nowT: c.nowT,
    RS: c.RS,
    ZV: c.ZV,
    HORIZON: c.HORIZON,
    T_CT: c.T_CT,
    T_HS: c.T_HS,
    BH: c.BH,
    pRamp: c.pRamp,
    W_SHALLOW: c.W_SHALLOW,
    W_DEEP: c.W_DEEP,
    W_FOAM: c.W_FOAM,
    SAND: c.SAND,
    GRASS: c.GRASS,
    DIRT: c.DIRT,
    LAVA_BASE: c.LAVA_BASE,
    LAVA_HOT: c.LAVA_HOT,
    terBuf: { width: c.w, height: c.h },
    terData32,
    depthBuf,
    heightBuf,
  });

  // hand the filled buffers back (transferred -> zero-copy), echoing the frame id + the render
  // dims + generation so the host can drop a stale-sized render after a render-scale change
  postMessage(
    {
      frameId: m.frameId,
      gen: m.gen,
      w: c.w,
      h: c.h,
      pixels: m.pixels,
      depth: m.depth,
      height: m.height,
    },
    { transfer: [m.pixels, m.depth, m.height] },
  );
};
