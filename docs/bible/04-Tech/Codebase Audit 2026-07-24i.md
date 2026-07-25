# Codebase Audit 2026-07-24i — The Unification Under the Glass

**Status:** RECORD (2026-07-24) — findings and fixes. **Scope:** the two arcs
shipped since [[Codebase Audit 2026-07-24h]]: the [[Vestige Retirement Arc]]
(S1-S3) and the [[Figure Record Unification Arc]] (S1-S2). Related:
[[Grade System]] · [[Vessel Management]] · [[Starfarers]].

---

## 1. Verified whole

- **108/108 fresh.** The vestige removal held byte-identical across 4000
  seeded identities (the worktree comparison in [[Vestige Retirement Arc]]),
  and the eight-identity displacement pin covers all three draw branches.
- **The save round trip carries the new model**: `seat`, the injury stamp,
  module grades, weaponPlus and the frozen station pool all survive
  serialize -> restore.
- **The dead-code instrument is honest** after S3: barrels and gate
  references no longer forge proof of life, and all 47 hits carry verdicts.

## 2. THE FINDS (all fixed, each red-proven)

1. **A SEATLESS module was earning a stationed-hand bonus.** CARGO is
   capacity-only by design ("no seat, no operator"), but `_dropTarget`
   excluded only lift and corridor -- so a hand could be stationed at CARGO
   and hand it a **+1 grade step** (12 -> 16 hold slots at P5). Invisible
   before S2 because every effect floored at P1; live the moment Proficiency
   turned on. Root fix: the seat test is single-homed in
   `moduleModel.hasSeat` (the work pose IS the seat) and enforced at BOTH the
   drop target and the model door (`_seat` refuses), so the UI can never offer
   what the model forbids.
2. **Two hands could hold one post.** The one-per-post rule lived only in the
   UI's drop target; `_seat` itself had no guard, and `stationedProf` silently
   took the first match. A corrupt or hand-edited save with two records on one
   seat resolved by accident. Root fix: `_seat` relieves the incumbent, and
   `syncCrewToRoster` resolves duplicate claims at the reconcile (first claim
   holds, the rest are stored AND their records cleared) -- so the invariant is
   true however the data arrived.
3. **The MEDBAY -> WORKSHOP rename orphaned its seat.** Grade Arc S6 renamed
   the MODULE at the load door but left a record's `seat: 'medbay'` dangling,
   so a legacy stationed hand silently lost their post -- and their
   Proficiency -- on the next reconcile. Fixed in `sanitizeStarfarer`, where
   record-shape migrations belong.
4. **Doc drift.** [[Vessel Management]] still described the retired per-seat
   spawn in two places. Rewritten to the built model, with both invariants
   stated.

## 3. Known unfinished, scheduled

`o.portraits[].injured` is populated by the controller (S1) and **not yet read
by the renderer** -- dead data I introduced, harmless but real. It is the
strip's job in **S3**, which is explicitly "who is stationed where, injuries
visible". Recorded here rather than left to be discovered.

## 4. Standing

The seat Proficiency read is closed; marks are RETIRED (not parked). The
parked ledger is now: exposure, COMMAND, GUNNERY, crafting, crew abilities,
and the crew-rig class ruling. Next: **Unification S3 -- the surfaces and the
laws.**
