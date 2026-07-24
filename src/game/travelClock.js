// ─────────────────────────────────────────────────────────────
// THE TRAVEL CLOCK — the thing that makes crew upkeep bite.
//
// `wages.js` has been written, gated and correct since 2026-07-19, and nothing
// called it, because `payEvery` counts SYSTEMS VISITED and no such count
// existed. Crew were free to keep once hired. This is that count.
//
// It ticks on ARRIVAL AT A NEW SYSTEM, which is the same event `payEvery` is
// denominated in: upkeep is charged by how far you travel, so sitting still is
// free and a long haul across a chain of systems is what drains you.
//
// Payroll draws on the HOLD (`game.ship.cargo`). Glint is a stacking item, not a
// wallet, so "the purse" is a stack count -- and the on-person stash is dropped
// when you go down, which is why banking before a payroll tick matters.
// ─────────────────────────────────────────────────────────────
import { settlePayroll, applySettlement } from '../starfarer/wages.js';
import { galleyDiscountFor } from '../vessel/moduleEffects.js';
import { healInjuries } from '../starfarer/injury.js';
import { markDiscovered } from './gameState.js';
import { countStack, spendStack } from '../inventory/stacks.js';
import { resetDangerOnGalaxy } from './danger.js';

/**
 * Advance the clock if this location is a NEW system, then settle any payroll
 * that has come due. Returns a report of what happened, or null if the move was
 * not a system change (moving between bodies inside one system is not travel).
 *
 * @returns {null | { systemsVisited: number, paid: Array, departed: Array, spent: number }}
 */
export function advanceTravel(game, prevSystemSeed) {
  if (!game || !game.location) return null;
  // Crossing into a new GALAXY wipes the danger meter. Checked before the system
  // guard because a galaxy change is the one event that matters even if the
  // system seed happens to repeat.
  resetDangerOnGalaxy(game, game.location.galaxySeed);
  const now = game.location.systemSeed;
  if (now == null || now === prevSystemSeed) return null;

  // ── DISCOVERY (Grade Arc S5) ── visited systems stay revealed forever;
  // this arrival seam is the one place a new system is committed, so it is
  // the one place the fog learns.
  markDiscovered(game, game.location.galaxySeed + '/' + now);

  if (!game.progress) game.progress = { discovered: {}, missions: [], flags: {} };
  game.progress.systemsVisited = (game.progress.systemsVisited || 0) + 1;
  const n = game.progress.systemsVisited;

  // ── THE HEAL CLOCK (Grade Arc S7) ── injuries heal after HEAL_SYSTEMS
  // systems visited; healing takes travel, there is no treatment room.
  if (game.crew && Array.isArray(game.crew.starfarers)) healInjuries(game.crew.starfarers, n);

  const crew = game.crew && Array.isArray(game.crew.starfarers) ? game.crew.starfarers : null;
  if (!crew || !crew.length) return { systemsVisited: n, paid: [], departed: [], spent: 0 };

  const hold = game.ship && Array.isArray(game.ship.cargo) ? game.ship.cargo : [];
  const purse = countStack(hold, 'glint');
  // The GALLEY's grade discounts every crew glint cost (Grade Arc S5).
  const discount = galleyDiscountFor(game.ship && game.ship.modules, crew.starfarers);
  const settlement = settlePayroll(crew, n, purse, discount);

  // Spend first, and only what settlePayroll actually committed to. It pays
  // cheapest-first and stops when the purse runs out, so `spent` is already
  // affordable by construction -- but going through spendStack keeps every glint
  // debit on one path rather than decrementing a stack by hand here.
  if (settlement.spent > 0) spendStack(hold, 'glint', settlement.spent);

  const next = applySettlement(game.crew, settlement, n);
  game.crew.starfarers = next.starfarers;
  // applySettlement clears activeId when the active crew walked out -- correctly,
  // they are gone. But leaving it null with a crew still aboard means nobody is
  // flying the ship, so promote a survivor. Only a truly empty roster has no
  // active, which is the state isRunOver() reads.
  game.crew.activeId =
    next.activeId == null && next.starfarers.length ? next.starfarers[0].id : next.activeId;

  return {
    systemsVisited: n,
    paid: settlement.paid,
    departed: settlement.departed,
    spent: settlement.spent,
  };
}

/** Systems visited this run. */
export function systemsVisited(game) {
  return (game && game.progress && game.progress.systemsVisited) || 0;
}
