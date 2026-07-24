// ─────────────────────────────────────────────────────────────
// THE HOLD — the ship's stash behind the CARGO module's grade (Grade Arc S5).
//
// The law ([[Grade System]] / [[Inventory]]): the hold holds 8..32 DISTINCT
// item slots by the CARGO grade; stack depth stays STACK_CAP. Ground carry is
// unlimited — the cap lives HERE, at the banking door, and nowhere else.
// An add that would open a new slot past the cap is refused whole; topping an
// existing stack is always allowed (no new slot is opened).
// ─────────────────────────────────────────────────────────────

import { addStack } from './stacks.js';
import { cargoSlotsFor } from '../vessel/moduleEffects.js';

/** Distinct occupied slots in a hold. */
export function holdSlotsUsed(cargo) {
  if (!Array.isArray(cargo)) return 0;
  let n = 0;
  for (const s of cargo) if (s && (s.qty | 0) > 0) n++;
  return n;
}

/**
 * Bank into the hold under the CARGO cap. Returns true when the add landed;
 * false when it would have opened a slot past the cap (nothing changes).
 */
export function holdAdd(game, id, qty) {
  const cargo = game && game.ship && game.ship.cargo;
  if (!Array.isArray(cargo)) return false;
  const exists = cargo.some((s) => s && s.id === id && (s.qty | 0) > 0);
  const crew = game.crew && game.crew.starfarers;
  if (!exists && holdSlotsUsed(cargo) >= cargoSlotsFor(game.ship.modules, crew)) return false;
  addStack(cargo, id, qty);
  return true;
}
