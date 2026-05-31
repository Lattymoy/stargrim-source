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

export {
  STAT_KEYS,
  STATS,
  UNIVERSAL_STATS,
  APTITUDE_STATS,
  GRADES,
  DEFAULT_GRADE,
  PERSONALITIES,
  MARKS_BORN,
  MARKS_UNIQUE,
  MARKS_BLOOD,
  BODY_PARTS,
  MARK_CAP,
} from './data.js';

export {
  generate,
  getComputedStats,
  getMarkEffects,
  getMarkFlags,
  getSquadBonuses,
  isAtCap,
  addMark,
  applyBloodMark,
  rollDeathBloodMark,
  rollLowHPBloodMark,
  clearBloodMarkWithConsumable,
  kill,
  getBloodMarkLabel,
  getBloodMarkRecoveryStatus,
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
  handleDeath,
} from './roster.js';
