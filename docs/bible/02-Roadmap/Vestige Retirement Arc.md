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
- **S2 SHIPPED 2026-07-24 -- marks + the six-stat pipeline.** Removed:
  `MARKS_BORN`, `MARKS_UNIQUE`, `MARK_CAP`, `STAT_KEYS`, `STATS`,
  `UNIVERSAL_STATS`, `APTITUDE_STATS` (data); `zeroStats`, `addEffects`,
  `getMarkEffects`, `getMarkFlags`, `getComputedStats`, `getSquadBonuses`,
  `isAtCap`, `hasMark`, `addMark` (generator); thirteen more barrel
  re-exports. The record sheds `marks`, `uniqueMark`, `baseStats` and
  `personality.stats` -- personality is identity + label only now. Sanitize
  DELETES all five retired shapes through the one load door, so a legacy save
  comes back clean and stays idempotent doing it. ~505 lines out across S1+S2.
  **The draws stayed, and are now PROVEN to stay** (below). 106/106.

  **THE PROBE THAT MEASURED NOTHING -- on the record.** The first red-proof of
  the displacement law passed GREEN with a draw deleted. Cause: the single pin
  `generate(424242)` is a C-grade whose unique-mark roll misses, so the branch
  that draws twice was never on its path -- the guard could not see the very
  thing it was supposed to guard. Fixed properly: the pre-removal tree was
  checked out as a git worktree, 4000 seeded identities captured from it, and
  the post-removal tree compared against them -- **0 mismatches of 4000**. The
  gate now pins eight identities chosen to cover ALL THREE draw branches (the
  plain path, a randomStat personality at +1 draw, and a unique-mark HIT at +2
  draws), each red-proven by deleting its draw.
- **S3 SHIPPED 2026-07-24 -- the ledger sweep + THE INSTRUMENT.** Swept:
  `hangarCapacity` (morphRoster), `hangarLevel` (the count model's last limb),
  `SPILL_MAX` (Storage-era scaffolding), `getDeployedSurvivor` (a vestige
  duplicate of `getActive`). Every one of them was alibied by a GATE -- the
  blind spot in miniature -- so each leg was re-anchored onto the live seam
  (`hangarSlotsFor`, `WRECK_SPILL_UNITS`) rather than deleted with its subject.

  **THE ROOT FIX.** `deadScan` no longer accepts two forgeries of life:
  a BARREL re-export (`export { ... } from`, now stripped before counting)
  and a GATE reference (the harness is excluded from the evidence entirely --
  a suite testing dead machinery is not a consumer, it is the machinery's
  last friend). Both fixes red-proven independently. The scan went from 7
  reported hits to **47**: the instrument had been passing 40 test-only
  exports in silence, which is exactly how the blood-mark island stayed
  invisible for two days and how the 2026-07-22 "staged design" verdict went
  stale unchallenged.

  **Classified, not chainsawed** (the 2026-07-22 precedent). The 47 were
  split MECHANICALLY, not by assertion: 45 are harness-facing (a gate
  references them; no shipped consumer) or documented debug hooks, and 2 are
  TRUE orphans -- `solveElbow` and `packMounts`, both in `rig/draw.js`, both
  already covered by the standing crew-rig class ruling ("no piecemeal churn
  on the #2 monolith before its own stage"). So nothing further was deleted;
  every hit now carries a verdict and the gate holds the line. 107/107.

  **A self-correction on the record:** a blanket `prettier --write` over
  `test-harness/tests/*` reformatted ~35 files this arc never touched (846
  lines of churn in one suite alone) -- test-harness has never been under
  prettier, since `format:check` covers `src/` only. Everything not genuinely
  edited was reverted before the commit.
