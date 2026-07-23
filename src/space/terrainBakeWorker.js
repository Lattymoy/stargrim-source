// Terrain BAKE worker. Separate from terrainWorker.js on purpose: the raster is short and
// runs every frame, a chunk bake is ~500ms and runs rarely, and sharing one worker would
// make each stall the other -- a bake would eat several terrain frames, and the terrain
// would trail exactly when the player is moving fast enough to need new ground.
//
// It shares no memory with the main thread, so it receives the surface's biome amounts as
// plain data, bakes a whole chunk, and transfers the channel buffers back zero-copy. The
// main thread reassembles them into a chunk (see attachBaked in terrainCache).
import { configure, setSurfaceCarve } from './terrainKernel.js';
import { bakeChunk, chunkBuffers } from './terrainCache.js';

onmessage = (e) => {
  const m = e.data;
  configure(m.amounts);
  setSurfaceCarve(m.carve && (m.carve.roads || m.carve.cities) ? m.carve : null);
  const c = bakeChunk(m.x0, m.y0, m.n, m.step);
  const { channels, transfer } = chunkBuffers(c);
  postMessage(
    {
      id: m.id,
      ci: m.ci,
      cj: m.cj,
      x0: m.x0,
      y0: m.y0,
      n: m.n,
      step: m.step,
      amounts: m.amounts,
      carveV: m.carve ? m.carve.v : 0, // MAIN's era, echoed -- gridPublish compares
      channels,
    },
    { transfer },
  );
};
