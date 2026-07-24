# Codebase Audit 2026-07-24 — the Grade System, design through S2

**Status:** RECORD (2026-07-24) — findings and verifications; supersedes
nothing. **Scope:** the whole Grade System body of work in one day: the locked
design ([[Grade System]]), the eight-doc bible reconciliation, and the Grade
Arc's S1 (the ladder) + S2 (grade records). Related: [[Grade Arc]] ·
[[Grade System]] · [[Codebase Audit 2026-07-23d]].

---

## 1. Verified whole

- **The ladder is the single source.** `src/grade/ladder.js` carries every
  locked table; `grade-ladder.test.mjs` (47 assertions) pins each one to the
  bible's numbers, red-proven against a drifted value and a ladder-order
  corruption. Re-run at audit: green.
- **No seed moved.** S2's rolls (crew weapon, morph grade) ride SALTED
  side-streams; two pre-change identities (morph 123456789 = OMN-77 VOIDLILY,
  starfarer 424242 = Basalt/C/40) are pinned in `grade-records.test.mjs` as
  the standing displacement guard. Red-proven: a main-stream draw fired the
  pin. Re-run at audit: green, 18/18.
- **One load seam.** Legacy saves hydrate in `restoreGame` only (sanitize +
  `hydrateSpecGrade`), both deterministic from the record's own seed; the
  save-game gate proved restore == fresh after the starter was authored E.
- **Weights single-sourced.** `data.js` GRADES weights are `ROLL_WEIGHTS`
  references (C 34, S+ 1, sum gated at 100); a forced drift fired three reds.
- **Full harness:** 96/96 fast at S2 land; `npm run check` clean at audit.
- **Designed-not-live, as staged (not drift):** hangar capacity is still
  count-based in `morphRoster.js` (S5), the CRITICAL spill still reads
  `stats.storage` in `wreckYield.js` (S7), no module carries a `grade` field
  yet (S5). Each is the arc's explicit remaining work, listed so the next
  audit can tell staging from rot.

## 2. THE FINDS

1. **ENGINE is missing from the Proficiency rule (design gap — Mac).** The
   locked bonus covers percent modules (REACTOR, GALLEY) and integer modules
   (SENSORS, HANGAR, QUARTERS, CARGO, WORKSHOP). ENGINE — a roll-weighting —
   is in neither bucket. Open question added to [[Grade System]] (QM).
2. **Starter candidates are weight-rolled, not hand-placed.** The doc's
   "starting starfarer is hand-placed" was never built:
   `rollStarterCandidates` weight-rolls three from the full table (stargaze
   passes no pool), so since S2 a 1%-S+ STARTER is possible. Pre-existing
   doc/code tension made sharper by the new tier. Flagged in [[Grade System]]
   (QN) — Mac's call whether starters get a capped pool.
3. **Surface Survival contradicted Starfarers.** One said "model LOCKED",
   the other "exposure retired with TOLERANCE". Corrected with a
   reconciliation banner on [[Surface Survival]]: the STAT side is retired,
   the environmental model stands as design, its hook OPEN.
4. **Six stale references survived the reconciliation sweep** (corrected this
   audit): [[Game Vision]]'s Piloting-aptitude line; [[Morph Design]]'s
   pilot-aptitude phrasing + two one-hit-window lines + a resolved-Q still
   citing the Storage stat; [[Core Descent Arc]]'s blood-mark run-ender
   pointer; [[Warp & Travel]]'s blood-mark closing paragraph. Records
   (audits, the Dead Code Ledger, Gate Housekeeping's break-class history)
   keep their historical wording by house rule.
5. **`getComputedStats` + `getSquadBonuses` are consumer-less** since the
   display swap — the six-stat pipeline's last runtime readers were the two
   UIs. Both stay for the mark re-fit (marks still write six keys) but are
   dead at runtime; retirement belongs to the mark re-fit, not a ledger
   band-aid now.
6. **`data.js` still claimed "ALL NUMBERS ARE PROPOSED"** while its weights
   became locked, ladder-sourced law. Header corrected: weights LOCKED, the
   rest marked legacy of the superseded model.

## 3. Standing after this audit

The bible speaks with one voice again (14 docs touched across reconciliation
+ audit). Open on Mac: QM (ENGINE's proficiency), QN (starter pool),
exposure's future hook, the deferred COMMAND/GUNNERY, crafting. The arc's
road is unchanged: S3 next (morph + weapon curves live on the surface).
