// ─────────────────────────────────────────────────────────────
// Crew upkeep (Station Arc, Mac's brief 2026-07-19)
//
// Crew cost GLINT to keep. Miss a payment and they LEAVE the vessel.
//
// Two factors per starfarer, both on the seeded record (see generator.js):
//   wageGlint  15..100, scaled by grade
//   payEvery   1..4, counted in SYSTEMS VISITED
//
// The clock is SYSTEMS VISITED, not wall time or runs. That matters: it means
// upkeep is charged by how far you travel, so sitting still is free and a long
// haul across a chain of systems is what drains you.
//
// WHAT GLINT IS, because it constrains this: Glint is a stacking INVENTORY ITEM
// (`id: 'glint'`), not a wallet -- gameState.glint was deliberately removed in
// favour of the item model (see [[Economy & Loot]]). So the "balance" is a stack
// count in whichever container holds it, and the on-person stash is DROPPED when
// you go down. Wages are therefore billed against something losable, and a bad
// run can cost you the crew as well as the loot. That is a design consequence of
// the existing economy, not a rule invented here.
//
// Pure logic over a roster slice, exactly as roster.js is: no persistence, no
// mutation of anything the caller did not hand in. The caller owns the save
// shape (still SPEC DRAFT) and owns where the glint actually comes from.
// ─────────────────────────────────────────────────────────────

/** Systems visited since this starfarer was last paid. Never-paid counts from hire. */
export function systemsSincePaid(sf, systemsVisited) {
  const since = sf.lastPaidAt == null ? systemsVisited : systemsVisited - sf.lastPaidAt;
  return since < 0 ? 0 : since;
}

/** True when this starfarer's payment has come due at the given systems count. */
export function isDue(sf, systemsVisited) {
  if (!sf || !sf.alive) return false;
  const every = sf.payEvery > 0 ? sf.payEvery : 1;
  return systemsSincePaid(sf, systemsVisited) >= every;
}

/**
 * Who is owed, and how much, at this systems count.
 * @returns {{ owed: Array, total: number }}
 */
/**
 * A crew glint cost under the GALLEY's discount (Grade Arc S5): kept on the
 * 5-glint grain the wage walk speaks, floored at 5 so a discount never zeroes
 * a wage. Zero cost stays zero.
 * @param {number} cost
 * @param {number} discount 0..1
 */
export function discountedWage(cost, discount = 0) {
  const c = Math.max(0, cost | 0);
  if (c === 0) return 0;
  const d = Math.max(0, Math.min(1, discount || 0));
  return Math.max(5, Math.round((c * (1 - d)) / 5) * 5);
}

export function payrollDue(starfarers, systemsVisited) {
  const owed = [];
  let total = 0;
  for (const sf of starfarers || []) {
    if (!isDue(sf, systemsVisited)) continue;
    owed.push(sf);
    total += sf.wageGlint || 0;
  }
  return { owed, total };
}

/**
 * Settle what the available glint covers.
 *
 * PAYMENT ORDER IS CHEAPEST FIRST, deliberately. On a short purse that keeps the
 * most hands aboard rather than the best one -- and it makes the loss legible:
 * you lose your most expensive crew first, which is the person you would have
 * chosen to protect. The alternative (dearest first) silently guts the roster to
 * keep one specialist, which reads as a bug the first time it happens.
 *
 * Does NOT mutate the inputs. Returns the decisions; the caller applies them,
 * because the caller owns both the save shape and where glint is stored.
 *
 * @returns {{paid: Array, departed: Array, spent: number, shortfall: number}}
 */
export function settlePayroll(starfarers, systemsVisited, glintAvailable, discount = 0) {
  const { owed } = payrollDue(starfarers, systemsVisited);
  const queue = [...owed].sort((a, b) => (a.wageGlint || 0) - (b.wageGlint || 0));
  const paid = [];
  const departed = [];
  let purse = Math.max(0, glintAvailable | 0);
  let spent = 0;
  let shortfall = 0;
  for (const sf of queue) {
    const cost = discountedWage(sf.wageGlint || 0, discount);
    if (cost <= purse) {
      purse -= cost;
      spent += cost;
      paid.push(sf);
    } else {
      shortfall += cost;
      departed.push(sf);
    }
  }
  return { paid, departed, spent, shortfall };
}

/**
 * Apply a settlement to the roster slice: stamp the paid, remove the departed.
 * Returns a NEW SLICE (a new array, a new wrapper) -- but the RECORDS inside
 * it are the same objects.
 *
 * RECORD IDENTITY IS STABLE, deliberately (Unification residual, 2026-07-24).
 * This used to replace every paid record with a shallow clone, which made a
 * starfarer a different object after every payday. Since the [[Figure Record
 * Unification Arc]] a record IS a person -- it owns a seat, an injury and a
 * post -- and anything holding one across a travel tick would have been
 * reading a corpse of the old object. The slice stays pure where purity buys
 * something (the array and the activeId); the person does not get swapped out
 * from under the game to stamp a pay date on them.
 */
export function applySettlement(slice, settlement, systemsVisited) {
  const paidIds = new Set(settlement.paid.map((s) => s.id));
  const goneIds = new Set(settlement.departed.map((s) => s.id));
  const starfarers = (slice.starfarers || []).filter((s) => !goneIds.has(s.id));
  for (const s of starfarers) {
    if (paidIds.has(s.id)) s.lastPaidAt = systemsVisited;
  }
  // an active starfarer who walked out cannot stay active
  let activeId = slice.activeId;
  if (activeId != null && goneIds.has(activeId)) activeId = null;
  return { ...slice, starfarers, activeId };
}

/**
 * What the crew costs per system, averaged. The number to show next to a hire so
 * the player can compare a dear-but-rare hand against a cheap-but-frequent one --
 * the two factors are not comparable until they are collapsed onto one rate.
 */
export function glintPerSystem(starfarers, discount = 0) {
  let r = 0;
  for (const sf of starfarers || []) {
    if (!sf || !sf.alive) continue;
    r += discountedWage(sf.wageGlint || 0, discount) / (sf.payEvery > 0 ? sf.payEvery : 1);
  }
  return r;
}
