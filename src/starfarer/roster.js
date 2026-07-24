// ─────────────────────────────────────────────────────────────
// Starfarer roster (Stargrim)
//
// The roster layer: the operations the game runs on the array of starfarers —
// rolling starter candidates to choose from, tracking the one active/deployed
// starfarer (solo for now), switching active, recruiting, and resolving death
// (the permadeath blood-mark spiral, with active reassignment). See
// docs/bible/03-Systems/Starfarers.md.
//
// Pure logic over a minimal roster slice { starfarers: [], activeId }. The
// caller owns persistence (save shape is still SPEC DRAFT — this commits no
// schema beyond the starfarer array + active pointer). generate() is seeded
// + deterministic; death resolution is the [[Grade System]] injury law
// (src/starfarer/injury.js), which the cavern scene owns.
// ─────────────────────────────────────────────────────────────

import { generate, isDeployable } from './generator.js';

// Spread starter-candidate seeds so neighbouring picks diverge. generate()
// avalanche-mixes again internally, so this just keeps the inputs distinct.
const STARTER_STRIDE = 0x9e3779b1; // golden-ratio odd constant (full-period stride)

/**
 * Roll a curated SELECTION of starter candidates for the player to choose from
 * ("choose from a selection of starfarers"). Deterministic from the seed.
 * @param {number} seed
 * @param {number} [count=3]
 * @param {string[]|null} [gradePool=null] - force a grade set for the starters
 *        (starters are hand-placed on the grade table, not weight-rolled).
 * @returns {object[]} distinct candidate starfarers (not yet in a roster)
 */
export function rollStarterCandidates(seed, count = 3, gradePool = null) {
  // THE E START (Mac, 2026-07-24): everything begins at E on a new game --
  // the starter crew AND their weapons floor at the ladder's bottom. The law
  // lives HERE, not at the call site, so no caller can forget it; a caller
  // may still pass an explicit pool to override.
  const pool = gradePool && gradePool.length ? gradePool : ['E'];
  const out = [];
  const base = (seed | 0) >>> 0;
  for (let i = 0; i < count; i++) {
    const s = (base + Math.imul(i, STARTER_STRIDE)) >>> 0;
    out.push(generate(s, { gradePool: pool, weaponGradePool: pool }));
  }
  return out;
}

/**
 * Create a roster from a chosen starting starfarer. They become the active,
 * deployed member.
 * @param {object} starter
 * @returns {{ starfarers: object[], activeId: string|null }}
 */
export function createRoster(starter) {
  if (!starter) return { starfarers: [], activeId: null };
  starter.deployed = true;
  if (starter.recruitedAt == null) starter.recruitedAt = Date.now();
  return { starfarers: [starter], activeId: starter.id };
}

/** The active (deployed) living starfarer, or null. */
export function getActive(roster) {
  if (!roster || !Array.isArray(roster.starfarers)) return null;
  const a = roster.starfarers.find((s) => s && s.id === roster.activeId && s.alive);
  return a || null;
}

export function setActive(roster, id) {
  if (!roster || !Array.isArray(roster.starfarers)) return false;
  const target = roster.starfarers.find((s) => s && s.id === id);
  if (!target || !isDeployable(target)) return false;
  for (const s of roster.starfarers) if (s) s.deployed = s.id === id;
  roster.activeId = id;
  return true;
}

/**
 * Add a recruited starfarer to the roster. If there is no living active member,
 * the recruit becomes active (covers recruiting after losing everyone but a
 * stashed survivor, and the first-recruit-into-empty case).
 * @returns {boolean} true if added
 */
export function recruit(roster, starfarer) {
  if (!roster || !Array.isArray(roster.starfarers) || !starfarer) return false;
  if (starfarer.recruitedAt == null) starfarer.recruitedAt = Date.now();
  roster.starfarers.push(starfarer);
  if (!getActive(roster)) setActive(roster, starfarer.id);
  return true;
}

/** Count of living starfarers. */
export function livingCount(roster) {
  if (!roster || !Array.isArray(roster.starfarers)) return 0;
  return roster.starfarers.reduce((n, s) => n + (s && s.alive ? 1 : 0), 0);
}

/** The run is over when no starfarer is left alive. */
export function isRunOver(roster) {
  return livingCount(roster) === 0;
}
