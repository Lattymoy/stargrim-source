// ─────────────────────────────────────────────────────────────
// Starfarer system — public API (Stargrim)
//
// The character layer: solo-start protagonist + recruitable roster, six stats
// (HLTH + TOL universal; PILOT/GUN/ENG/WAY aptitudes per ship seat), grades,
// personalities, marks, and the blood-mark permadeath spiral. Adapted from the
// vestige-gps survivor system. See docs/bible/03-Systems/Starfarers.md.
//
// Piece 1: pure core (generation + stats + marks + blood-mark spiral + sanitize).
// Deferred: stat->system wiring, appearance (crew rig), recruitment, equipment.
// ─────────────────────────────────────────────────────────────

export { GRADES, DEFAULT_GRADE, PERSONALITIES } from './data.js';

export {
  generate,
  kill,
  isDeployable,
  getDeployedSurvivor,
  sanitizeStarfarer,
} from './generator.js';

export {
  rollStarterCandidates,
  createRoster,
  getActive,
  setActive,
  recruit,
  livingCount,
  isRunOver,
} from './roster.js';
