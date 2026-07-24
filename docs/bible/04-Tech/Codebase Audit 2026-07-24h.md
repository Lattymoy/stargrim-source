# Codebase Audit 2026-07-24h — The Grade Arc's Closing Deep Pass

**Status:** RECORD (2026-07-24) — the Grade Arc's closing audit. **Scope:**
S8 (the tilt) in depth, plus an arc-wide verification of the whole grade
system, the save round trip, and the dead-code ledger. Related:
[[Grade Arc]] · [[Grade System]] · the a–g audit chain.

---

## 1. Verified whole, arc-wide

- **Fresh baseline 106/106**; eight grade gates (ladder 47, records 23,
  surface 12, cavern 12, modules 24, workshop 14, injury 10, engine 11);
  every displacement pin byte-identical at k = 0.
- **The full save ROUND TRIP proven live**: weaponPlus, module grades, the
  injury stamp, and the frozen station pool all survive
  serialize -> restore (probed directly, then gated — see find 1).
- **The percent/integer module split is consistent everywhere**: integer
  effects step through `effectiveGrade` (P5+), percent effects multiply
  (`proficiencyMul`), the ENGINE composes into the percent bucket exactly
  as the doc says.

## 2. THE FINDS (both fixed, both red-proven)

1. **Restored station books were never sanitized.** The S8 pool freeze made
   the books carry starfarer RECORDS across saves — and `restoreGame`
   hydrated the crew but not the books, so any future shape change (the
   weapon field, the injury stamp) would rot every remembered recruit while
   the roster healed. Fixed: `stations[k].pool` and `.left` ride
   `sanitizeStarfarer` at the one load door. Red-proven — after the proof
   itself was repaired twice: the first sever was a whitespace no-op
   (green-by-accident), and the second exposed that a THROWN leg crashes
   the whole suite instead of failing one assertion. The leg now guards
   with try/catch and the sever produces a clean single FAIL. Both
   proof-failures are the house's probe-that-measures-nothing class,
   recorded here in full.
2. **A cavern round trip re-rolled the world.** Returning from a cavern
   re-enters the surface scene, which re-fixed the session tilt — and
   danger ratchets on extraction, so the wrecks you saw before descending
   could re-roll while you were underground. Fixed: the tilt is
   LANDING-KEYED (`setWreckSessionTilt(k, landingKey)`) — the same landing
   keeps both its k and every spec already born; a new landing drops the
   session whole. Gate leg + red proof (key check severed).

## 3. The dead-code ledger (for the promised pass — nothing removed here)

Fully consumer-less: `hangarCapacity` (morphRoster), `SPILL_MAX`
(wreckYield). Comment-only: `hangarLevel` (one prose mention). Legacy
blood-mark family awaiting the mark re-fit: `rollDeathBloodMark`,
`handleDeath`, `getBloodMarkLabel`. Reconciliation-era retirees:
`getComputedStats`, `getSquadBonuses`. All flagged, none amputated
mid-audit.

## 4. Bible corrections

The completion banners land on [[Grade System]] and [[Grade Arc]].
[[Starfarers]]' build list trued: stat wiring DONE for the three kept stats
(aptitudes retired), recruitment economy BUILT. The stale-phrasing sweep
found nothing else selling designed-for-built on shipped ground.

## 5. Standing after this audit

**The Grade Arc is closed.** The parked ledger is the whole road: the
figure/record unification (unlocks the seat read), the mark re-fit (retires
the blood-mark family), the dead-code pass (the ledger above), exposure,
COMMAND, GUNNERY, crafting, crew abilities — every one waiting on Mac's
word, none blocking anything.
