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
import { renderBlackHole } from './blackHole.js';
import { renderNeutronStar } from './neutronStar.js';
import { renderGasGiant } from './gasGiant.js';
import { renderRock } from './rocky.js';
import { renderIce } from './ice.js';
import { renderScorched } from './scorched.js';
import { renderTemperate } from './temperate.js';
import { renderStation } from './station.js';
import { renderComet } from './comet.js';
import { renderAsteroid } from './asteroid.js';
import { renderStargate } from './stargate.js';
import { renderDerelict } from './derelict.js';
import { renderCrackedCore } from './crackedCore.js';
import { STAR_RAMPS } from './palette.js';

export {
  renderStar,
  STAR_TUNING,
  STAR_RAMPS,
  renderBlackHole,
  renderNeutronStar,
  renderGasGiant,
  renderRock,
  renderIce,
  renderScorched,
  renderTemperate,
  renderStation,
  renderComet,
  renderAsteroid,
  renderStargate,
  renderDerelict,
  renderCrackedCore,
};

/**
 * Render a celestial body to an offscreen canvas, or null if the
 * body type has no renderer yet.
 * @param {object} spec { type, classId/planetType, seed, rotation, ... }
 * @returns {{ canvas: HTMLCanvasElement, N: number, surfaceR: number } | null}
 */
export function renderBody(spec) {
  if (spec.type === 'star') {
    if (spec.classId === 'black_hole') return renderBlackHole(spec);
    if (spec.classId === 'neutron_star') return renderNeutronStar(spec);
    return renderStar(spec);
  }
  if (spec.type === 'station') return renderStation(spec);
  if (spec.type === 'comet') return renderComet(spec);
  if (spec.type === 'asteroid') return renderAsteroid(spec);
  if (spec.type === 'stargate') return renderStargate(spec);
  if (spec.type === 'derelict') return renderDerelict(spec);
  if (spec.type === 'cracked') return renderCrackedCore(spec);
  if (spec.type === 'moon') {
    // moons read the LUNAR biome palette; no forced variant 0 — seed picks the
    // variant (matches the surface's bodyVariant), so moons recolour per body.
    return renderRock({ ...spec, biome: 'LUNAR' });
  }
  if (spec.type === 'planet') {
    if (spec.planetType === 'gas_giant') return renderGasGiant(spec);
    if (spec.planetType === 'barren') return renderRock({ ...spec, biome: 'BARREN' });
    if (spec.planetType === 'ice') return renderIce(spec);
    if (spec.planetType === 'scorched') return renderScorched(spec);
    if (spec.planetType === 'temperate') return renderTemperate(spec);
  }
  return null; // other body types not built yet
}
