# Vestige Retirement Arc

**Status:** IN PROGRESS (opened 2026-07-24). **Mac's word:** "Retire marks."

The [[Grade System]] superseded the vestige starfarer model wholesale -- three
stats replaced six, the injury law replaced the blood-mark spiral, and marks
are retired by Mac's ruling rather than re-fitted. This arc takes the dead
machinery out of the tree and closes the hole that let it hide.

**THE DISPLACEMENT LAW (governs every stage).** `generate()` draws marks from
the seeded stream BEFORE wage and payEvery, so deleting a draw shifts every
seeded identity and rewrites the universe. Draws stay as stream-preserving
no-ops; only the data leaves. The pin `generate(424242)` = Basalt / C / 40 / 3
is the proof, asserted every stage.

**THE SCAN'S BLIND SPOT (the arc's root find).** `deadScan` counts a name's
occurrences repo-wide, so a barrel re-export (`starfarer/index.js`) plus gate
references make dead code look alive. The entire blood-mark island was
invisible to the instrument -- which is why none of it ever carried a verdict
in `knownDead.mjs`, and why the 2026-07-22 ledger's "staged design" verdict
went stale unchallenged. S3 fixes the instrument, not just the symptom.

---

## Stages

- **S1 SHIPPED 2026-07-24 -- the death spiral.** Removed: `applyBloodMark`,
  `rollDeathBloodMark`, `rollLowHPBloodMark`, `clearBloodMarkWithConsumable`,
  `getBloodMarkLabel`, `getBloodMarkRecoveryStatus` (generator),
  `handleDeath` + its orphaned `firstLiving` (roster), `MARKS_BLOOD` +
  `BODY_PARTS` (data), and all nine barrel re-exports. The record sheds
  `bloodMark` and `bloodMarksRecovered`; sanitize DELETES the legacy fields
  rather than nulling them, so a loaded save comes back clean. The
  disabled-mark concept (a blood mark suppressing one born mark) leaves with
  it, simplifying `getMarkEffects`, `getMarkFlags` and `getSquadBonuses`.
  Gates: the blood legs retired from `starfarer` and `starfarer-roster`, the
  10k-iteration fuzz de-blooded (its other seven mutation ops stand), and
  **the promotion law RE-ANCHORED, not deleted** -- `handleDeath`'s legs
  protected a live rule (a death promotes a living survivor or nulls the
  active pointer into the run-over state), which now lives in the cavern's
  death branch; two source-contract legs follow it there. Red-proven twice
  (the kill hand-rolled again; sanitize keeping the retired field). Pin
  holds. 106/106.
- **S2 -- marks + the six-stat pipeline.** `MARKS_BORN`, `MARKS_UNIQUE`,
  `MARK_CAP`, `addMark`/`hasMark`/`isAtCap`/`getMarkEffects`/`getMarkFlags`,
  `getComputedStats`, `getSquadBonuses`, `zeroStats`, `STAT_KEYS`/`STATS`/
  `UNIVERSAL_STATS`/`APTITUDE_STATS`, and the record's `marks`, `uniqueMark`,
  `baseStats`, `personality.stats`. The draws stay.
- **S3 -- the ledger sweep + the instrument.** `hangarCapacity`, `SPILL_MAX`,
  the stale `hangarLevel` comment; then teach `deadScan` that a barrel
  re-export and a gate reference are not consumers, and re-run the ledger.
