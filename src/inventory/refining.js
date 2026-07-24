// ─────────────────────────────────────────────────────────────
// REFINING + THE FORGE — the WORKSHOP's two jobs (Grade Arc S6).
//
// The law ([[Grade System]]): the WORKSHOP's grade gates the highest
// refinable material tier (E T1 .. A+ T5) and sets the raw:refined ratio
// (5:1 through A, S 4:1, S+ 3:1). The FORGE spends refined stock to climb
// the player's persistent weapon plus (+0..+15, +2 damage points each),
// ceilinged by the workshop's grade (E +2 .. S+ +15). Materials only —
// glint never touches this room.
//
// Everything here is pure over the game tree: the hold pays (through the
// CARGO-capped holdAdd door), the ladder prices, nothing else is touched.
// ─────────────────────────────────────────────────────────────

import { countStack, spendStack } from './stacks.js';
import { holdAdd } from './hold.js';
import {
  MATERIAL_TIER,
  REFINE_TOP_TIER,
  REFINE_RATIO,
  PLUS_MAX,
  WORKSHOP_PLUS_CEILING,
  plusCost,
} from '../grade/ladder.js';
import { moduleGrade, findModule } from '../vessel/moduleEffects.js';

/** raw id -> refined id, in tier order. */
export const REFINED_ID = Object.freeze({
  mat2: 'mat2r',
  iso14: 'iso14r',
  fo26: 'fo26r',
  dex38: 'dex38r',
  mint50: 'mint50r',
});

/** The raw material ids in tier order T1..T5. */
export const RAW_IDS = Object.freeze(['mat2', 'iso14', 'fo26', 'dex38', 'mint50']);

/** The refined id that pays a given plus tier (1..5). */
export function refinedIdForTier(tier) {
  return REFINED_ID[RAW_IDS[(tier | 0) - 1]] || null;
}

/** The vessel's workshop grade — E when unbuilt (nothing refines above T1). */
export function workshopGradeOf(game) {
  const mods = game && game.ship && game.ship.modules;
  return findModule(mods, 'workshop') ? moduleGrade(mods, 'workshop') : null;
}

/** Can this workshop touch this raw material's tier at all? */
export function canRefineTier(game, rawId) {
  const g = workshopGradeOf(game);
  if (!g) return false;
  const tier = MATERIAL_TIER[rawId] || 0;
  return tier >= 1 && tier <= (REFINE_TOP_TIER[g] || 0);
}

/** The raw units one refined unit costs under this workshop. 0 = cannot. */
export function refineRatioOf(game) {
  const g = workshopGradeOf(game);
  return g ? REFINE_RATIO[g] || 0 : 0;
}

/**
 * Refine ONE unit: spend ratio raw from the hold, bank one refined through
 * the CARGO-capped door. All-or-nothing: a short stack or a full hold
 * refuses whole and changes nothing.
 * @returns {{ok: boolean, reason?: string}}
 */
export function refineOnce(game, rawId) {
  if (!canRefineTier(game, rawId)) return { ok: false, reason: 'tier-locked' };
  const hold = game.ship.cargo;
  const ratio = refineRatioOf(game);
  if (countStack(hold, rawId) < ratio) return { ok: false, reason: 'short-raw' };
  // Bank the refined FIRST (it may need a new slot the cap refuses); only
  // then spend the raw — so a full hold refuses before anything is taken.
  const refinedId = REFINED_ID[rawId];
  if (!holdAdd(game, refinedId, 1)) return { ok: false, reason: 'hold-full' };
  spendStack(hold, rawId, ratio); // affordable by the count check above
  return { ok: true };
}

/** The next plus level's cost, or null past +15: { plus, tier, refined, itemId }. */
export function forgeCost(game) {
  const next = ((game && game.weaponPlus) | 0) + 1;
  const c = plusCost(next);
  if (!c) return null;
  return { plus: next, tier: c.tier, refined: c.refined, itemId: refinedIdForTier(c.tier) };
}

/**
 * THE FORGE: climb the player's persistent plus one level. Refuses past the
 * workshop's grade ceiling, past +15, or on short refined stock — whole.
 * @returns {{ok: boolean, plus?: number, reason?: string}}
 */
export function forgePlus(game) {
  const g = workshopGradeOf(game);
  if (!g) return { ok: false, reason: 'no-workshop' };
  const cur = game.weaponPlus | 0 || 0;
  if (cur >= PLUS_MAX) return { ok: false, reason: 'at-max' };
  if (cur >= (WORKSHOP_PLUS_CEILING[g] || 0)) return { ok: false, reason: 'at-ceiling' };

  const cost = forgeCost(game);
  if (!cost) return { ok: false, reason: 'at-max' };
  if (!spendStack(game.ship.cargo, cost.itemId, cost.refined))
    return { ok: false, reason: 'short-refined' };
  game.weaponPlus = cur + 1;
  return { ok: true, plus: game.weaponPlus };
}
