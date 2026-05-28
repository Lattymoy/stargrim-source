// ─────────────────────────────────────────────────────────────────
// Compose - assemble a ship's two views by running every module in
// z-order into a freshly-sized Grid.
//
// Sibling of src/sprite/compose.js (the body), but where the body has
// one hard-coded silhouette this builds from the resolved layout, so
// grid size + module placement come entirely from the spec.
// ─────────────────────────────────────────────────────────────────

import { Grid } from '../grid.js';
import { computeLayout } from './anatomy.js';
import { MODULES, Z_ORDER } from './modules.js';

/**
 * Compose the TOP (traversal) view.
 * @param {object} spec ShipSpec
 * @param {object} palette from makeShipPalette()
 * @param {object} [layout] precomputed layout (avoids recompute)
 * @returns {{grid: Grid, layout: object}}
 */
export function composeShipTop(spec, palette, layout = computeLayout(spec)) {
  const grid = new Grid(layout.top.w, layout.top.h, layout.top.anchorX);
  for (const id of Z_ORDER) MODULES[id].top(grid, layout, palette, spec);
  return { grid, layout };
}

/**
 * Compose the SIDE (flippable profile) view. Always right-facing;
 * a left-facing ship is this sprite drawn mirrored on X.
 */
export function composeShipSide(spec, palette, layout = computeLayout(spec)) {
  const grid = new Grid(layout.side.w, layout.side.h, layout.side.anchorX);
  for (const id of Z_ORDER) MODULES[id].side(grid, layout, palette, spec);
  return { grid, layout };
}
