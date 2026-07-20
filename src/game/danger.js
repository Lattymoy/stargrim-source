// ─────────────────────────────────────────────────────────────
// THE DANGER METER — the pressure that eventually forces you onward.
//
// It RATCHETS. Extraction raises it and nothing lowers it, so a galaxy gets
// steadily more hostile the longer you work it. The only relief is crossing to
// the NEXT GALAXY, which is what makes the galaxy the real unit of a run rather
// than the system: you are not choosing which planet to strip, you are choosing
// how long to stay before the whole region becomes untenable.
//
// That pairs with the travel clock rather than duplicating it. The clock charges
// you for MOVING (wages, per system). Danger charges you for STAYING. Sit still
// and the payroll is cheap but the ground gets deadlier; run hard and the ground
// stays quiet but the crew bleed you. Neither strategy is free.
//
// This module is pure state. What danger DOES -- spawn rate, wave size, enemy
// mix -- belongs to the surface, which reads `dangerLevel` and scales itself.
// ─────────────────────────────────────────────────────────────

/** Danger added per unit of material extracted. */
export const DANGER_PER_UNIT = 1.4;

/**
 * The bands the surface reads. Deliberately coarse: the player should feel a
 * step change, not a slider. `to` is exclusive; the last band is open-ended.
 */
export const DANGER_BANDS = [
  { id: 'quiet', name: 'QUIET', from: 0, to: 25 },
  { id: 'roused', name: 'ROUSED', from: 25, to: 70 },
  { id: 'hunting', name: 'HUNTING', from: 70, to: 140 },
  { id: 'swarming', name: 'SWARMING', from: 140, to: 240 },
  { id: 'overrun', name: 'OVERRUN', from: 240, to: Infinity },
];

function slice(game) {
  if (!game.progress) game.progress = { discovered: {}, missions: [], flags: {} };
  if (typeof game.progress.danger !== 'number') game.progress.danger = 0;
  return game.progress;
}

/** Raw accumulated danger for the current galaxy. */
export function danger(game) {
  return (game && game.progress && game.progress.danger) || 0;
}

/** The band the current level falls in. */
export function dangerBand(game) {
  const d = danger(game);
  for (const b of DANGER_BANDS) if (d >= b.from && d < b.to) return b;
  return DANGER_BANDS[DANGER_BANDS.length - 1];
}

/**
 * A 0..1 ramp the surface can multiply spawn rates by, saturating at the top of
 * the last finite band. Returned separately from the band so a caller can scale
 * smoothly or step, whichever reads better.
 */
export function dangerLevel(game) {
  const cap = DANGER_BANDS[DANGER_BANDS.length - 1].from;
  const d = danger(game);
  return d >= cap ? 1 : d / cap;
}

/**
 * Extraction raises the meter. Ratchets only -- there is no way down short of
 * leaving the galaxy.
 * @returns {number} the new level
 */
export function raiseDanger(game, units) {
  if (!game || !(units > 0)) return danger(game);
  const p = slice(game);
  // Bind the meter to the galaxy it is EARNED in, the moment it is earned.
  // Without this the stamp is only written on the first travel, so danger
  // accumulated before you moved looks like it belongs to no galaxy -- and the
  // first jump inside the galaxy would wipe it. Mining then hopping one system
  // would have laundered the whole meter.
  if (p.dangerGalaxy == null && game.location && game.location.galaxySeed != null) {
    p.dangerGalaxy = game.location.galaxySeed;
  }
  p.danger += units * DANGER_PER_UNIT;
  return p.danger;
}

/**
 * Crossing into a new galaxy wipes it. Called with the galaxy seed you have just
 * arrived in; a repeat of the same seed is not a crossing and changes nothing,
 * so re-entering a galaxy you are already in cannot be used to launder danger.
 * @returns {boolean} whether the meter was actually reset
 */
export function resetDangerOnGalaxy(game, galaxySeed) {
  if (!game || galaxySeed == null) return false;
  const p = slice(game);
  if (p.dangerGalaxy === galaxySeed) return false;
  p.dangerGalaxy = galaxySeed;
  p.danger = 0;
  return true;
}
