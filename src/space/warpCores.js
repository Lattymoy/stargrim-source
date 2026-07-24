// WARP CORES — the cost of lateral travel (Mac, 2026-07-19: "wire warp cores
// to be needed to traverse star systems").
//
// The model was already locked in [[Warp & Travel]] and never built: a Warp
// Core is a `kind:'warpcore'` cargo item, a lateral jump costs one, it is
// deducted on the jump, and at zero the jump is blocked with feedback. This
// module is that law, and the only place cores are counted or spent.
//
// A HOP is the unit. A route across the link graph is several system->system
// jumps, and each is charged as it STARTS — so a route you cannot fully afford
// does not fail at the door, it carries you as far as your cores reach and
// halts you at the last system you made. The purse is the range.
//
// What is FREE, and why:
//   - Vertical travel (orbit a star -> the map). Canon: position, not cost.
//   - The NEUTRON GATE warp. A return valve you can be stranded outside of is
//     not a return valve; the rope home always works. (src/space/neutronGates.js)
//   - The BLACK-HOLE JUMP (Mac, 2026-07-19). The core descent is not a lateral
//     hop you buy — it is the descent itself, the thing the run is for.
// What COSTS:
//   - Every system->system hop in the galaxy. That is the whole of it.

import { reactorFreeJumpPctFor } from '../vessel/moduleEffects.js';

export const WARP_CORE_ID = 'warpcore';
/** Cores burned per hop. Flat — the locked MVP defers hop-scaling. */
export const CORES_PER_HOP = 1;

/**
 * How many cores are aboard.
 * @param {object|null} game
 * @returns {number}
 */
export function coresHeld(game) {
  const cargo = game && game.ship && game.ship.cargo;
  if (!Array.isArray(cargo)) return 0;
  let n = 0;
  for (const slot of cargo) if (slot && slot.id === WARP_CORE_ID) n += slot.qty | 0;
  return n;
}

/**
 * Can this jump be paid for?
 * @param {object|null} game
 * @param {number} [cost]
 * @returns {boolean}
 */
export function canAffordWarp(game, cost = CORES_PER_HOP) {
  return coresHeld(game) >= cost;
}

/**
 * Burn cores for a jump. Returns false and changes NOTHING when the purse is
 * short, so a caller can gate on the return value alone and never half-charge.
 * Empty stacks are dropped so the cargo panel never shows a zero row.
 * @param {object|null} game
 * @param {number} [cost]
 * @returns {boolean} true when the jump was paid for
 */
export function spendCores(game, cost = CORES_PER_HOP) {
  if (cost <= 0) return true;
  // ── THE REACTOR'S FREE JUMP (Grade Arc S5) ── each hop rolls the module's
  // grade-set chance to consume no core (0..50%, Proficiency-multiplied).
  // Math.random by design: a live run event, not seeded identity -- the same
  // house rule the death and injury rolls follow. Rolled BEFORE the purse
  // check so a free jump can carry an empty purse through.
  const freePct = reactorFreeJumpPctFor(
    game && game.ship && game.ship.modules,
    game && game.crew && game.crew.starfarers,
  );
  if (freePct > 0 && Math.random() * 100 < freePct) return true;
  if (!canAffordWarp(game, cost)) return false;
  const cargo = game.ship.cargo;
  let left = cost;
  for (let i = 0; i < cargo.length && left > 0; i++) {
    const slot = cargo[i];
    if (!slot || slot.id !== WARP_CORE_ID) continue;
    const take = Math.min(slot.qty | 0, left);
    slot.qty = (slot.qty | 0) - take;
    left -= take;
  }
  for (let i = cargo.length - 1; i >= 0; i--) {
    const slot = cargo[i];
    if (slot && slot.id === WARP_CORE_ID && (slot.qty | 0) <= 0) cargo.splice(i, 1);
  }
  return true;
}
