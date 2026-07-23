# Dead Code Ledger 2026-07-22

**Status:** EXECUTED (Gate Housekeeping Arc S6, decisions 5 + 6 taken by the
session under Mac's delegation). The scan is single-homed in
`test-harness/lib/deadScan.mjs`, the verdicts in `lib/knownDead.mjs`, and
`dead-code.test.mjs` holds the line: a new uncalled function without a verdict
fails red the day it lands, and a verdict whose subject gets wired or deleted
must leave the ledger.

Related: [[Gate Housekeeping Arc]] · [[Gate Laws]] · [[Monolith Survey 2026-07-22]]

---

## DELETED (verified single-reference, cascades followed to lint-clean)

Thirteen functions and their orphaned dependents, ~330 lines: rover's four
retired builder helpers (`_lerp3` `_cyl` `_arch` `_hullLoft`) plus the
`hullProfile` they orphaned — the pre-extraction sweep the survey's rover slice
wanted; morphbody's `_mulberry` and `_chance` (the seeded-RNG pair the genome no
longer draws from); `renderBackdrop` (104 lines rendering the REMOVED universe
view) and its now-unused `fbm` import — `backdrop.js` keeps its three live
exports; `codenameList`; `crewFaces`; stationPanelController's `_mechanic` panel
section (73 lines) and its orphaned `paintInfo` import; `gameClock.isPaused`;
`terrainWorkerHost.isActive`; `generateShipFrames` with its `VIEW_COMPOSERS`
table and `FRAMES` import (the comment in modules.js corrected to past tense).

## REVERTED MID-EXECUTION — the two corrections, on the record

**universeRender.js was deleted and RESTORED.** The consumer check that cleared
it was wrong by my own hand: the exclusion filter `grep -v ".../universeRender.js"`
matched the class editor's IMPORT LINE by substring and ate the one live
consumer. The class-editor audit went red and told the truth. Verdict now:
KNOWN, editor-tethered — 272 lines rendering a removed view, scheduled to leave
WITH its editor panel as a bounded item needing eyes on the editor, not a
mid-ledger swing.

**setStationPortraits was deleted and RESTORED.** Its own doc block states the
contract the scan cannot see: "Portraits are supplied by the host... Null until
wired... degrades to frames." A deliberately exported-and-unused host-wiring
API. Deleting it stranded `_portraits` and broke a designed seam. Verdict:
KNOWN, host-wiring staging.

## KNOWN — every surviving scan hit carries its verdict (`lib/knownDead.mjs`)

openCave's pair (documented parked); `_confirmWreckClaim` (designed-pending,
the recorded NOT-YET-WIRED roster confirmation); `setStationPortraits` (above);
`gameClock.setElapsed` (save-staging: the elapsed-restore hook for the
greenfield persistence); navmesh's `syncNavObstacles` (staged donor API, the
obstacle trio ports together); crew-rig's five (rig API surface + a leg-draw
variant, ruled AS A CLASS — no piecemeal churn on the #2 monolith before its
own stage); `generateShip` (the module's documented public entry; consumers
import the sub-exports).

## THE EXPORT SCAN — 95 candidates, classified, not chainsawed

**UNUSED with staged design behind them → KNOWN classes, untouched:** the
starfarer blood-mark set (`addMark`, `getBloodMark*`, `rollLowHPBloodMark`,
the stat tables) is the permadeath spine [[Core Descent Arc]] leans on;
biomePalettes' `BIOME_EMISSIVE` and the celestial ramp quartet are the flora/
palette staging the variant canon promises; synth's `voice*` sit on the
abandoned-explorations shelf by prior record. **INTERNAL-ONLY (~60 symbols:
tuning objects, per-module constants, private helpers still wearing `export`)
→ DEFERRED AS A CLASS** to each module's own extraction slice — un-exporting
sixty names now is churn without behaviour, and computed-key dispatch (the
vessel builders) makes bulk un-exporting exactly the trap the instrument's own
caveat names.

## Instrument honesty, earned again

The gate and the old instrument briefly DISAGREED (substring vs boundary
counting, functions vs methods) — the drift the shared lib exists to kill, so
the instrument is now a formatter over the same `deadScan` the gate runs. Two
more traps closed in the scan itself: the KNOWN ledger's own keys were
alibi-ing its subjects (excluded from the corpus), and method-shorthand
definitions were invisible (pattern added, which immediately surfaced and
ruled `setElapsed`). The S2 strip law also took its first WILD offender during
this work: the parallel session's `cavern-presentation` suite asserted on a
comment banner; the banner clause is gone, the code tokens carry it.

## Decision 5 — LOCKED (extraction order and seams)

As proposed by [[Monolith Survey 2026-07-22]]: **surfaceWorld first**, five
slices off its own banners (wreckRender → surfaceAtmo → extractorRig →
surfaceCombat → surfaceDrive), cavern-pattern 0-byte extraction against the
partitioned golden; **then rover** (its dead prep is done above); **then
crew-rig**; modules.js/vesselScene get DIRECT gates before any saw;
surfaceScene keeps the stabilisation question. The instrument re-ranks after
every landing.
