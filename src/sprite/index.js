// Public entry for the procedural base sprite system.
//
// Usage:
//   import { generateBase } from './src/sprite/index.js';
//   const parts = generateBase({ skin: 'warmPeach', eye: 'hazel' });
//   // parts has the same shape as IDLE_PARTS in crew-rig-prototype.html.

import { makePalette } from './palette.js';
import { composeBase } from './compose.js';
import { bakeParts } from './bake.js';

/**
 * Generate a procedural base body as rig-attached parts.
 *
 * @param {object} [opts]
 * @param {string} [opts.skin]   - SKIN_RAMPS key (default 'warmPeach')
 * @param {string} [opts.eye]    - EYE_RAMPS key  (default 'hazel')
 * @param {string} [opts.mouth]  - MOUTH_RAMPS key (default 'natural')
 * @param {string} [opts.brief]  - BRIEF_RAMPS key (default 'charcoal')
 * @param {string} [opts.brow]   - BROW_TONES key  (default 'darkBrown')
 * @returns {object} parts dict with legs / torso / bArm / head / fArm
 */
export function generateBase(opts = {}) {
  const palette = makePalette(opts);
  const composed = composeBase(palette);
  return bakeParts(composed);
}

/**
 * Lower-level: return the composed Grid objects (trunk, bArm, fArm)
 * without baking to runs. Useful for rendering directly to PNG for
 * preview/inspection.
 */
export function generateBaseGrids(opts = {}) {
  const palette = makePalette(opts);
  return composeBase(palette);
}

export { makePalette } from './palette.js';
export { composeBase } from './compose.js';
export { bakeParts } from './bake.js';
