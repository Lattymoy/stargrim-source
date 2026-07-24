// ─────────────────────────────────────────────────────────────
// INJURY — the zero-Hitpoints law (Grade Arc S7).
//
// The Grade System supersedes the blood-mark spiral: at 0 Hitpoints a crew
// member rolls SURVIVE-AS-INJURED weighted by their grade (E 50% .. S+ 90%);
// the loser dies for good. An INJURED crew member is fully usable — the
// injury IS the exposure: reaching zero while injured is death, NO ROLL.
// Injuries heal passively after HEAL_SYSTEMS systems visited (the wage
// clock: healing takes travel, no treatment room exists).
//
// The rng is injectable so the gate can prove both branches; live callers
// take the Math.random default — the house rule for death rolls (a live run
// event, never seeded identity).
// ─────────────────────────────────────────────────────────────

import { INJURY_SURVIVE_PCT, HEAL_SYSTEMS } from '../grade/ladder.js';

/**
 * Resolve a crew member reaching 0 Hitpoints.
 * Mutates the record on 'injured' (stamps sf.injured = { at }); the caller
 * owns the kill on 'dead' (roster bookkeeping lives there).
 * @param {object} sf the crew record
 * @param {number} systemsVisited the wage clock now
 * @param {() => number} [rng]
 * @returns {'injured'|'dead'}
 */
export function resolveZeroHitpoints(sf, systemsVisited, rng = Math.random) {
  if (!sf) return 'dead';
  if (sf.injured) return 'dead'; // the law: injured at zero dies, no roll
  const pct = INJURY_SURVIVE_PCT[sf.grade] ?? INJURY_SURVIVE_PCT.E;
  if (rng() * 100 < pct) {
    sf.injured = { at: systemsVisited | 0 };
    return 'injured';
  }
  return 'dead';
}

/** True when this record carries an unhealed injury. */
export function isInjured(sf) {
  return !!(sf && sf.injured);
}

/**
 * The heal clock: clear every injury that has ridden HEAL_SYSTEMS systems.
 * Called at the travel arrival seam. Returns how many healed.
 */
export function healInjuries(starfarers, systemsVisited) {
  if (!Array.isArray(starfarers)) return 0;
  let healed = 0;
  for (const sf of starfarers) {
    if (!sf || !sf.alive || !sf.injured) continue;
    if ((systemsVisited | 0) - (sf.injured.at | 0) >= HEAL_SYSTEMS) {
      delete sf.injured;
      healed++;
    }
  }
  return healed;
}
