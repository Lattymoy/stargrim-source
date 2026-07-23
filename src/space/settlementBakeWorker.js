// Settlement BAKE worker (Settlement Arc integration, S2). Same doctrine as
// terrainBakeWorker: a settlement layout costs 0.7-1.4s of scatter + A* +
// profiles, which is a bake, not a frame -- so it runs here, off the main
// thread, and the carve buffers transfer back zero-copy. The worker shares no
// memory with the main thread: it receives (seed, amounts, opts) as plain
// data and configures its own kernel copy inside bakeSettlementLayout.
import { bakeSettlementLayout } from './settlementBake.js';

onmessage = (e) => {
  const m = e.data;
  const layout = bakeSettlementLayout(m.seed, m.amounts, m.opts || {});
  postMessage(
    { id: m.id, layout },
    { transfer: [layout.carve.roads.buffer, layout.carve.cities.buffer] },
  );
};
