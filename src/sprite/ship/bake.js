// ─────────────────────────────────────────────────────────────────
// Bake - turn a composed ship Grid into a renderer-ready payload.
//
// Unlike the body (which bakes into five rig-jointed parts), a ship is
// a single rigid sprite, so a bake is one run-list plus the metadata a
// renderer needs to place + flip it:
//
//   {
//     w, h,            native pixel size
//     anchorX,         column index of signed-x = 0
//     pivotX, pivotY,  natural rotation/flip center (sprite coords,
//                      y=0 bottom). Top view pivots about the hull
//                      mid for heading rotation; side view flips about
//                      pivotX for left/right facing.
//     runs: [{ x, y, w, c }]  signed-x, y=0 bottom, hex color
//   }
//
// runs come straight from Grid.toRuns() so the format matches the run
// list the rig renderer (drawRiggedPart) already consumes.
// ─────────────────────────────────────────────────────────────────

/**
 * Bake one composed view.
 * @param {object} composed { grid, layout } from compose*
 * @param {'top'|'side'|'rear'|'front'} view
 * @returns {object} bake payload (see header)
 */
export function bakeView(composed, view) {
  const { grid, layout } = composed;
  const v = layout[view];
  let pivotX;
  let pivotY;
  if (view === 'top') {
    pivotX = 0; // centerline
    pivotY = Math.round((v.hullY0 + v.hullY1) / 2); // hull mid (rotation center)
  } else if (view === 'side') {
    pivotX = Math.round((v.hullX0 + v.hullX1) / 2); // length mid (flip center)
    const env = v.envAt(pivotX);
    pivotY = env ? Math.round((env.bottom + env.top) / 2) : Math.round(v.h / 2);
  } else {
    // rear / front: symmetric about the centerline; pivot at grid mid.
    pivotX = 0;
    pivotY = Math.round(v.h / 2);
  }
  return {
    w: grid.width,
    h: grid.height,
    anchorX: grid.anchorX,
    pivotX,
    pivotY,
    runs: grid.toRuns(),
  };
}
