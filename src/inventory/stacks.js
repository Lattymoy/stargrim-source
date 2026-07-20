// ─────────────────────────────────────────────────────────────
// STACK HELPERS — the item-as-currency model's arithmetic.
//
// Glint and Warp Cores are stacking ITEMS, not a wallet ([[Economy & Loot]]);
// `gameState.glint` was deliberately removed in favour of this. So "how much
// glint do I have" is a stack count in some container, and "spend" is a
// decrement, which means the same three operations get written wherever a price
// exists.
//
// Extracted from surfaceScene, where addStack was private and would otherwise
// have been copied into the station panel. One implementation, so the stack cap
// cannot be enforced in one place and forgotten in another.
//
// A container is a plain [{ id, qty }] array: gameState.ship.cargo (the hold) or
// gameState.surfaceInv (the on-person stash, dropped when you go down).
// ─────────────────────────────────────────────────────────────
/** Universal max per stack. Moved here from surfaceScene: the cap belongs with
 *  the arithmetic that enforces it, not with one of its callers. */
export const STACK_CAP = 9999;

/** Add qty of an item, respecting the stack cap. Mutates. */
export function addStack(inv, id, qty) {
  if (!Array.isArray(inv) || !(qty > 0)) return;
  const slot = inv.find((s) => s && s.id === id);
  if (slot) slot.qty = Math.min(slot.qty + qty, STACK_CAP);
  else inv.push({ id, qty: Math.min(qty, STACK_CAP) });
}

/** How many of an item a container holds. */
export function countStack(inv, id) {
  if (!Array.isArray(inv)) return 0;
  let n = 0;
  for (const s of inv) if (s && s.id === id) n += s.qty || 0;
  return n;
}

/**
 * Spend qty of an item. ALL OR NOTHING: returns false and changes nothing if the
 * container is short, so a caller cannot half-pay for something. Empty slots are
 * removed rather than left at zero, so countStack and the cargo UI agree.
 */
export function spendStack(inv, id, qty) {
  if (!Array.isArray(inv) || !(qty > 0)) return false;
  if (countStack(inv, id) < qty) return false;
  let left = qty;
  for (let i = inv.length - 1; i >= 0 && left > 0; i--) {
    const s = inv[i];
    if (!s || s.id !== id) continue;
    const take = Math.min(s.qty, left);
    s.qty -= take;
    left -= take;
    if (s.qty <= 0) inv.splice(i, 1);
  }
  return true;
}
