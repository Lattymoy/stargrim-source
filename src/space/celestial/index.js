// ─────────────────────────────────────────────────────────────
// Celestial render system - public API.
//
// renderBody(spec) is the single entry the flight view calls per
// body each frame, a drop-in for the old 3D CelestialRenderer:
// returns a native-res offscreen canvas the scene scales crisp to
// the projected drawSize. Dispatches by body type; only the LOCKED
// star is wired so far (planets/moon/station/gate/asteroids land as
// each is designed). See [[Celestial Bodies]].
// ─────────────────────────────────────────────────────────────

import { renderStar, STAR_TUNING } from './star.js';
import { renderGasGiant } from './gasGiant.js';
import { STAR_RAMPS } from './palette.js';

export { renderStar, STAR_TUNING, STAR_RAMPS, renderGasGiant };

/**
 * Render a celestial body to an offscreen canvas, or null if the
 * body type has no renderer yet.
 * @param {object} spec { type, classId/planetType, seed, rotation, ... }
 * @returns {{ canvas: HTMLCanvasElement, N: number, surfaceR: number } | null}
 */
export function renderBody(spec) {
  if (spec.type === 'star') return renderStar(spec);
  if ((spec.type === 'planet' || spec.type === 'moon') && spec.planetType === 'gas_giant') {
    return renderGasGiant(spec);
  }
  return null; // other body types not built yet
}
