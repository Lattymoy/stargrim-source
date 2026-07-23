// ── SETTLEMENT RENDER (Settlement Arc S4) -- buildings on the surface.
//
// Born-extracted on the wreckRender doctrine: deps injected once
// (initSettlementRender, placed beside initWreckRender in surfaceWorld),
// per-frame view state read from V (surfaceView), and the draw is a cached
// blit -- the expensive half happened ONCE in the settlement worker, where
// every placed building painted to the oblique atlas (Mac's locked S4 path:
// per-instance worker sprite bake).
//
// Gated twice: RENDER_FEATURES.settlements (the S5 registry flag) and the
// presence of a landed layout + atlas. While either is absent this function
// is a single early return.

import { V } from './surfaceView.js';
import { RENDER_FEATURES } from './renderFeatures.js';
import { settlementLayout, settlementSprites } from './settlementWorld.js';

let projX = null;
let projY = null;

export function initSettlementRender(deps) {
  ({ projX, projY } = deps);
}

/** Draw the surface's baked buildings, back to front by world y so nearer
 *  buildings paint over farther ones -- the same painter order the wrecks
 *  use. Each blit anchors the sprite at the building's BASE point (the
 *  atlas rect carries the anchor from the bake's projection of world 0,0,0),
 *  scaled by the view zoom. */
export function renderSettlements() {
  if (!RENDER_FEATURES.settlements) return;
  const layout = settlementLayout();
  const sprites = settlementSprites();
  if (!layout || !sprites || !layout.buildings.length) return;
  const zv = V.ZV;
  const order = [];
  for (let i = 0; i < layout.buildings.length; i++) {
    const b = layout.buildings[i];
    const sx = projX(b.x);
    const sy = projY(b.y, b.z);
    if (sx < -160 * zv || sx > V.BW + 160 * zv) continue;
    if (sy < -220 * zv || sy > V.BH + 220 * zv) continue;
    order.push({ b, i, sx, sy });
  }
  order.sort((a, q) => a.b.y - q.b.y);
  const g = V.gctx;
  g.imageSmoothingEnabled = false;
  for (const { i, sx, sy } of order) {
    const r = sprites.rects[i];
    g.drawImage(
      sprites.bitmap,
      r.x,
      r.y,
      r.w,
      r.h,
      sx - r.anchorX * zv,
      sy - r.anchorY * zv,
      r.w * zv,
      r.h * zv,
    );
  }
}
