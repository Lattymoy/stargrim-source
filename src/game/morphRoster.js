// ── THE MORPH ROSTER: what you own, bounded by the hangar ────────────────────
//
// [[Morph Design]] settles the shape: "the vessel has a hangar (upgradeable). Its
// upgrade level governs how many morphs the player can store", and "field-swap and
// hangar storage are ONE pipeline: swap in the field -> extract -> it's yours".
//
// Mac, 2026-07-20: a player starts with TWO slots, and claiming past that has to warn
// them, because what it costs is the morph they are currently driving.
//
// WHY THE EQUIPPED ONE IS WHAT YOU LOSE. This is not an arbitrary eviction rule, it
// falls out of Q6. A swap happens in the field, on foot, next to the machine you found.
// The morphs in the hangar are on the vessel and in no danger. The one at risk is the
// one you drove out there, because taking the new machine means leaving that one behind
// -- "swapping ABANDONS the old morph (forfeit chassis + cargo)". So a full roster does
// not block the claim, it prices it.
//
// This module owns only the bookkeeping. It does not build geometry, does not know what
// a spec contains, and does not decide when a claim happens -- the caller does, after
// showing the warning this hands it.

// ONE slot, and the starter is already in it (Mac 2026-07-23). So a fresh run is a FULL
// roster, and the first field swap costs you the machine you are driving unless you have
// upgraded the hangar. That is the intended early shape, not an accident of the number:
// capacity is the thing the hangar module buys.
export const HANGAR_BASE_SLOTS = 1; // what a run starts with
// The interface shows SIX slots, five locked at the start (Mac 2026-07-23) -- so six is also
// the hard ceiling on capacity, whatever the hangar count says. The locked rows are the
// promise of what the module buys; the ceiling keeps that promise finite.
export const HANGAR_SLOT_MAX = 6;

// Slots by hangar upgrade level. Level 0 is the starting vessel.
export function hangarCapacity(level = 0) {
  const lv = Number.isFinite(level) ? Math.max(0, Math.floor(level)) : 0;
  return Math.min(HANGAR_SLOT_MAX, HANGAR_BASE_SLOTS + lv);
}

// `starter` is the machine the run begins in. Passed rather than imported so the roster
// stays a pure container -- gameState decides what a new game starts with, this only holds
// it. Called with nothing (the defensive fallbacks) you get the old empty roster.
export function createRoster(starter = null) {
  if (!starter) return { slots: [], equipped: -1 };
  return { slots: [starter], equipped: 0 };
}

// The morph the player is piloting, or null. This is what feeds setPlayerMorph.
export function equippedSpec(roster) {
  if (!roster || roster.equipped < 0) return null;
  return roster.slots[roster.equipped] || null;
}

// What claiming would cost, WITHOUT doing it. The caller shows a confirmation when
// `needsConfirm` is set, and `forfeits` is the machine that would be left behind.
//
// Returned rather than thrown or logged, because the decision is the player's: a full
// roster is a price, not an error.
export function claimOutcome(roster, capacity = HANGAR_BASE_SLOTS) {
  const cap = Math.max(1, capacity);
  const used = roster.slots.length;
  if (used < cap) return { needsConfirm: false, forfeits: null, reason: 'free-slot' };
  const losing = equippedSpec(roster);
  return {
    needsConfirm: true,
    forfeits: losing,
    // no equipped morph but a full roster means the player is on foot with a full
    // hangar: there is nothing being driven to abandon, so the claim cannot resolve
    reason: losing ? 'replaces-equipped' : 'no-room',
  };
}

// Take the found morph. Returns { ok, forfeited, index }.
//
// `confirmed` must be true when claimOutcome said so. Silently evicting the machine the
// player is driving is exactly the kind of thing that should be impossible to do by
// accident, so this refuses rather than assuming.
export function claim(roster, spec, capacity = HANGAR_BASE_SLOTS, confirmed = false) {
  if (!spec) return { ok: false, forfeited: null, index: -1, reason: 'no-spec' };
  const outcome = claimOutcome(roster, capacity);
  if (outcome.needsConfirm && !confirmed)
    return { ok: false, forfeited: null, index: -1, reason: 'needs-confirm' };
  if (outcome.reason === 'no-room')
    return { ok: false, forfeited: null, index: -1, reason: 'no-room' };

  if (!outcome.needsConfirm) {
    roster.slots.push(spec);
    roster.equipped = roster.slots.length - 1;
    return { ok: true, forfeited: null, index: roster.equipped, reason: 'free-slot' };
  }
  // full: the machine being driven is left in the field, and the found one takes its place
  const idx = roster.equipped;
  const lost = roster.slots[idx];
  roster.slots[idx] = spec;
  return { ok: true, forfeited: lost, index: idx, reason: 'replaces-equipped' };
}

// Swap which stored morph is active. Only meaningful at the vessel, where they all sit.
export function equip(roster, index) {
  if (index < 0 || index >= roster.slots.length) return false;
  roster.equipped = index;
  return true;
}

// A morph is lost for reasons other than a claim -- destroyed in the field, or abandoned
// on foot. Keeps the equipped index honest rather than leaving it dangling.
export function loseMorph(roster, index) {
  if (index < 0 || index >= roster.slots.length) return false;
  roster.slots.splice(index, 1);
  if (roster.equipped === index) roster.equipped = roster.slots.length ? 0 : -1;
  else if (roster.equipped > index) roster.equipped -= 1;
  return true;
}
