# Codebase Audit 2026-07-24k — The Unlock Ledger Under the Glass

**Status:** RECORD (2026-07-24) — findings and fixes. **Scope:** the
[[Module Unlock Arc]] (S1-S3), the stargaze retirement, and the unification
residuals. Follows [[Codebase Audit 2026-07-24j]].

---

## 1. THE FINDS (all fixed, each red-proven)

1. **THE BIG ONE: a module placed after upgrades voided everything you paid
   for.** The unlock ledger and the placed module's `grade` are two
   representations of one fact, and the drop site still stamped `'E'` from the
   Grade Arc S5 law. So the honest sequence -- unlock the hangar, climb it to
   C, THEN drag it onto the grid -- produced a hangar at grade E. Twenty-five
   Mat-2 gone, one morph slot instead of two, no message. Root fix: **the
   ledger is the truth.** The drop stamps the grade the run OWNS, and a new
   `syncPlacedGrades(unlocks, modules)` reconciler drags any drifted
   placement back onto the ledger. The load door now runs BOTH directions --
   `hydrateUnlocks` builds the ledger from placements (so a legacy save is
   never stranded), then `syncPlacedGrades` stamps the placements from the
   ledger -- so a save can no longer load a module wearing a grade its run
   does not own.
2. **A structural chip's popup lied.** Double-tapping a corridor reported
   "LOCKED" and "AT THE CEILING" -- both meaningless for a piece that is never
   graded, never bought and always available. The popup now says what
   structural pieces actually are.
3. **The popup hijacked the portrait strip** (found and fixed inside S3, kept
   here for the record): its draw call landed between an `if` and its `else`,
   so it REPLACED the strip instead of overlaying it. Both halves are now
   gate-proven.

## 2. Verified whole

- **110/110** before and after.
- **Removing a placed module KEEPS the purchase** — the ledger holds the
  grade, so re-placing restores what you own rather than charging twice.
- **Tap-state hygiene**: the double-tap memory is cleared on panel close, so a
  stale first tap cannot pair with a much later one.
- The COMMAND-only start, the seeded crew and their COMMAND seat all survive
  the save round trip.

## 3. A PATTERN worth naming: the probe that cannot see its law

Three times in this stretch a red-proof came back GREEN because the assertion
could not reach the thing it guarded:

- the **S2 displacement pin** — the only pinned seed was a grade whose rare
  branch never fired, so a deleted draw passed;
- the **injured-render leg** — it asserted a word appeared in the file, and
  severing one of its three uses left the word behind;
- the **double-tap leg** — it called `openInfo` directly, so severing the
  actual double-tap detection changed nothing.

Each was fixed by driving the real path rather than a proxy for it. The
house's existing rule is "every assertion RED-PROVEN against >= 2 break
classes"; this stretch says the break must also be the one the assertion
claims to catch. A green red-proof is itself a finding.

## 4. Standing

Open on Mac: whether `starfarer/appearance.js` gets wired to the crew figures
or deleted (parked in the orphans KNOWN list). Everything else is his design
ledger: exposure, COMMAND, GUNNERY, crafting, crew abilities, crew-rig.
