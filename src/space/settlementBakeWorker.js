// Settlement BAKE worker (Settlement Arc integration, S2 + S4). Same doctrine
// as terrainBakeWorker: a settlement layout costs 0.7-1.7s of scatter + A* +
// profiles + sprite paint, which is a bake, not a frame. The sprite body is
// shared with the harness's synchronous path (settlementSprites.js).
import { bakeSettlementLayout } from './settlementBake.js';
import { bakeBuildingAtlas } from './settlementSprites.js';

onmessage = (e) => {
  const m = e.data;
  const layout = bakeSettlementLayout(m.seed, m.amounts, m.opts || {});
  const sprites = bakeBuildingAtlas(layout);
  /** @type {Transferable[]} */
  const transfer = [layout.carve.roads.buffer, layout.carve.cities.buffer];
  if (sprites) transfer.push(sprites.bitmap);
  postMessage({ id: m.id, layout, sprites }, { transfer });
};
