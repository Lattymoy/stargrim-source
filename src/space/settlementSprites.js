// ── SETTLEMENT SPRITES (Settlement Arc S4/S5) -- the per-instance building
// atlas, shared by the settlement worker and the parity harness's synchronous
// path. One body: every placed building paints ONCE (Mac's locked call),
// OffscreenCanvas required; callers without it get null and draw nothing.
import { buildBuilding } from './structureModels.js';
import { structurePalette } from './structurePalette.js';
import { paintFaces, spriteBounds, shelfPack } from './obliquePaint.js';

export function bakeBuildingAtlas(layout) {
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
