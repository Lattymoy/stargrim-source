// ─────────────────────────────────────────────────────────────────
// Compose - assemble a ship view by running every module in the
// view's z-order into a freshly-sized Grid.
//
// Sibling of src/sprite/compose.js (the body), but where the body has
// one hard-coded silhouette this builds from the resolved layout, so
// grid size + module placement come entirely from the spec. An
// optional opts.phase (0..1, looping) animates the engine boosters.
// ─────────────────────────────────────────────────────────────────

import { Grid } from '../grid.js';
import { computeLayout } from './anatomy.js';
import { MODULES, ZORDER } from './modules.js';

function composeView(view, spec, palette, layout, opts) {
  const v = layout[view];
  const grid = new Grid(v.w, v.h, v.anchorX);
  for (const id of ZORDER[view]) MODULES[id][view](grid, layout, palette, spec, opts);
  return { grid, layout };
}

/** TOP (traversal) view. */
export function composeShipTop(spec, palette, layout = computeLayout(spec), opts = {}) {
  return composeView('top', spec, palette, layout, opts);
}

/** SIDE (flippable profile) view. Always right-facing; mirror for left. */
export function composeShipSide(spec, palette, layout = computeLayout(spec), opts = {}) {
  return composeView('side', spec, palette, layout, opts);
}

/** REAR (3/4 chase) view. Engines face the camera. */
export function composeShipRear(spec, palette, layout = computeLayout(spec), opts = {}) {
  return composeView('rear', spec, palette, layout, opts);
}

/** FRONT (3/4 approaching) view. Canopy faces the camera. */
export function composeShipFront(spec, palette, layout = computeLayout(spec), opts = {}) {
  return composeView('front', spec, palette, layout, opts);
}
