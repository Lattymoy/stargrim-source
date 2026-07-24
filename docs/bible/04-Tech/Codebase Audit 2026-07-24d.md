# Codebase Audit 2026-07-24d — Modules Live and the Workshop, S5–S6 Verified

**Status:** RECORD (2026-07-24) — findings and verifications. **Scope:**
everything since [[Codebase Audit 2026-07-24c]]: Grade Arc S5 (modules live,
the fog, the free upgrade surface after Q11) and S6 (the workshop: refining,
the forge, the MEDBAY rename). Related: [[Grade Arc]] · [[Grade System]].

---

## 1. Verified whole

- **Fresh baseline 104/104 fast**; all seven grade gates green; the
  displacement pins hold through six stages.
- **The free-jump / NO-CORES interplay is COHERENT, and now written down:**
  starting a route requires a core in the purse (the UI's NO CORES door),
  while the reactor's roll fires per hop as each leg starts — so a lucky
  reactor stretches a short purse PAST its count mid-route, never from zero
  at the door. The spendCores comment and [[Warp & Travel]] both say exactly
  this now; what looked like an ordering bug is the designed carry.
- **The E start holds through building:** startingShip's strip (ENGINE,
  REACTOR, QUARTERS, COMMAND) is E; chips build at E; legacy medbays convert
  and gain E at the one load door.
- **The rename is total:** no live `medbay` remains outside the room
  renderer's aliased key and historical records.

## 2. THE FINDS

1. **The fog was computed but never GATE-PROVEN at the render.** `hopsWithin`
   was gated pure, but nothing asserted galaxyMap actually consumes the
   visible set or that route planning refuses the dark. Two contract legs
   added (both draw passes hook `visibleOf`; `_planTo` consults
   `_visibleSet`), red-proven by severing one hook.
2. **The count-capacity model is fully dead:** `hangarLevel` and
   `hangarCapacity` have no live consumer left (one suite keeps a historical
   leg; morphRoster's claim default stands as the hangarless floor). Left in
   place as retired shims — removal rides the next dead-code pass rather
   than a mid-audit amputation.
3. **Cap edges, documented not changed:** QUARTERS gates NEW hires only (a
   legacy over-cap roster keeps its people); an E hold's 8 slots make early
   refining a real squeeze since every refined id opens a new slot — cap
   pressure by design, worth knowing when tuning S8.

## 3. Bible corrections

[[Vessel Management]] (grade consumers BUILT, the seat read the one gap;
starter loadout AS-BUILT), [[Inventory]] (hold cap LIVE at the one banking
door), [[Warp & Travel]] (both stat ties LIVE + the mid-route carry law),
[[Economy & Loot]] (the upgrade economy BUILT; Q11 free-for-now),
[[Extraction & Materials]] (the refined counterparts, LIVE), [[Grade System]]
(refining marked LIVE).

## 4. Standing after this audit

Open on Mac: the refined item NAMES (mine, one word renames them), the seat
gap (Proficiency floors at P1), and the long-parked set. The road: **S7 —
injury + travel** (the zero-Hitpoints roll, the 3-system heal clock, the
wreck-spill re-key), then **S8 — ENGINE + danger weighting + the balance
sweep**.
