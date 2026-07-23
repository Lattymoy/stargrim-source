// Settlement BAKE worker (Settlement Arc integration, S2 + S4). Same doctrine
// as terrainBakeWorker: a settlement layout costs 0.7-1.7s of scatter + A* +
// profiles + sprite paint, which is a bake, not a frame. S4 adds the LOCKED
// per-instance sprite path (Mac, 2026-07-23): every placed building paints
// ONCE here to an oblique sprite (OffscreenCanvas, the wreck/foe atlas
// doctrine) and the packed atlas transfers back as an ImageBitmap. Where
// OffscreenCanvas is missing the layout ships without sprites and the render
// slice draws nothing -- the S5 eye happens on a build that has it.
import { bakeSettlementLayout } from './settlementBake.js';
import { buildBuilding } from './structureModels.js';
import { structurePalette } from './structurePalette.js';
import { paintFaces, spriteBounds, shelfPack } from './obliquePaint.js';

function bakeSprites(layout) {
  if (typeof OffscreenCanvas === 'undefined' || !layout.buildings.length) return null;
  const PIX = 1; // 1 sprite px per world unit, scaled by the view's ZV at blit
  const per = layout.buildings.map((b) => {
    const faces = buildBuilding(b.type, b.seed);
    const bb = spriteBounds(faces);
    return {
      faces,
      bb,
      w: Math.max(1, Math.ceil((bb.maxX - bb.minX) * PIX) + 2),
      h: Math.max(1, Math.ceil((bb.maxY - bb.minY) * PIX) + 2),
      pal: structurePalette(b.scheme),
    };
  });
  const pack = shelfPack(per, 2048, 1);
  const canvas = new OffscreenCanvas(pack.w, pack.h);
  const ctx = canvas.getContext('2d');
  const rects = per.map((p, i) => {
    const { x, y } = pack.at[i];
    paintFaces(ctx, p.faces, p.pal, {
      pix: PIX,
      ox: x + 1 - p.bb.minX * PIX,
      oy: y + 1 - p.bb.minY * PIX,
    });
    return {
      x,
      y,
      w: p.w,
      h: p.h,
      anchorX: p.bb.anchorX * PIX + 1,
      anchorY: p.bb.anchorY * PIX + 1,
    };
  });
  return { bitmap: canvas.transferToImageBitmap(), rects, pix: PIX };
}

onmessage = (e) => {
  const m = e.data;
  const layout = bakeSettlementLayout(m.seed, m.amounts, m.opts || {});
  const sprites = bakeSprites(layout);
  /** @type {Transferable[]} */
  const transfer = [layout.carve.roads.buffer, layout.carve.cities.buffer];
  if (sprites) transfer.push(sprites.bitmap);
  postMessage({ id: m.id, layout, sprites }, { transfer });
};
