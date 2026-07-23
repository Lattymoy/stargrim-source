# Monolith Survey 2026-07-22

**Status:** DELIVERED (Gate Housekeeping Arc S4 — the survey half). The refactor
LEDGER below is a proposal; execution order and split seams are Mac's lock (arc
open decision 5). Nothing here changes code. Re-run `test-harness/
monolith-survey.mjs` after each extraction to re-rank.

Related: [[Gate Housekeeping Arc]] · [[Codebase Audit 2026-07-22]] · [[Gate Laws]]

---

## Method

Instrument: `test-harness/monolith-survey.mjs`, read-only. Per src module: LINES;
CHURN over the whole history (commits touching it, +/− lines); FAN-IN / FAN-OUT
from the comment-stripped import graph (per [[Gate Laws]] — a commented-out
import counts for nothing); GATE REACH as the fifth audit corrected it (DIRECT: a
suite imports it; TRANSITIVE: reachable from a suite-imported module; DARK:
neither). Composite, stated so it can be argued with:
`score = kloc × (1 + commits/20) × reachFactor` (1.0 / 1.15 / 1.3 — an unreached
module is riskier to restructure, which raises its priority for gaining a net
before any split). FAULT HISTORY cannot be computed from the tree; it is layered
on below from the audit record, cited per claim.

## The ledger (top of 165 modules)

| # | module | lines | commits | churn +/− | in | out | reach | score |
|---|---|---|---|---|---|---|---|---|
| 1 | space/surfaceWorld.js | 7,378 | 230 | +10,703/−3,326 | 2 | 26 | DIRECT | 92.2 |
| 2 | crew-rig.mjs | 7,261 | 36 | +7,596/−336 | 1 | 0 | TRANSITIVE | 23.4 |
| 3 | sprite/ship/modules.js | 2,475 | 50 | +4,153/−1,679 | 2 | 2 | TRANSITIVE | 10.0 |
| 4 | space/vesselScene.js | 1,480 | 85 | +2,035/−556 | 1 | 12 | TRANSITIVE | 8.9 |
| 5 | morph/rover.js | 4,648 | 18 | +9,743/−5,096 | 6 | 0 | DIRECT | 8.8 |
| 6 | space/surfaceScene.js | 886 | 103 | +8,191/−7,306 | 1 | 15 | DIRECT | 5.4 |
| 7 | audio/ambience.js | 1,321 | 53 | +1,750/−430 | 6 | 1 | DIRECT | 4.8 |
| 8 | space/warp/warpTransition.js | 1,663 | 17 | +1,779/−117 | 1 | 5 | TRANSITIVE | 3.5 |
| 9 | space/map/mapScene.js | 867 | 42 | +1,272/−406 | 1 | 9 | TRANSITIVE | 3.1 |
| 10 | ui/surfaceHud.js | 1,150 | 22 | +1,507/−358 | 3 | 4 | TRANSITIVE | 2.8 |

(11–14: vessel/vessel.js 2.6, morph/morphgen.js 2.5, dungeon/navmesh.js 2.4,
space/terrainKernel.js 2.2. Full table from the instrument.)

## Readings

**#1 surfaceWorld — an order of magnitude past the field, on every axis at
once.** 230 commits is 2.7× the next-most-churned; it has held the user-visible
fault in every whole-repo audit ([[Codebase Audit 2026-07-21b]]: "has held the
user-visible fault in all four audits" — and the cloud-deck lurch made it five);
fan-out 26 means it reaches a third of the tree's subsystems; and fan-in 2 is
exactly what makes it extractable — two consumers to repoint. The parity golden
was cut FOR this restructure (its own header), S1 partitioned that golden, and
the section banners give the natural seams (below). **Proposed first.**

**#2 crew-rig — the survey's discovery.** 7,261 lines the earlier size pass
MISSED (a glob that skipped root-level .mjs): the character renderer / walk
cycle / pose solver / customization rig, fan-out ZERO (fully self-contained),
fan-in 1, no recorded fault. Big but calm: low churn per line, no fault history,
one consumer. **Proposed LAST of the big three** — size alone is not risk, and
the survey exists precisely to stop size-ordering.

**#3–4 modules.js / vesselScene** — mid-size, mid-churn, TRANSITIVE only. The
2D ship damage/module system and the orbital scene. Candidates after the top
two, or candidates for DIRECT gates instead of splitting.

**#5 rover — churn is the tell.** +9.7k/−5.1k on 4,648 lines: more lines have
been rewritten than exist. It carries the dead-functions set's four uncalled
helpers ([[Gate Laws]] era measurement) and the buggy audit's standing de-box
item. **Proposed second**, jointly with its S6 dead-item verdicts.

**#6 surfaceScene — the churn-per-line king.** 886 lines, 103 commits,
±8k churn: this file has been rewritten NINE TIMES OVER. Not a monolith by size
— by instability. The proposal here is not a split but a STABILISATION question
for Mac: what keeps forcing it to move?

**The dark set is 11 modules / 1,798 lines** (down from the recorded ~20/~24 —
the orphan-strip work and new gates shrank it): universeRender (272 lines for a
REMOVED view — S6's headline delete candidate), roadModels/cityModels/
roadPalette/structurePalette (the prototype-staged buildings family, gated when
runtime wiring lands per the seventh audit), starMap, synth (shelved audio),
openCave (documented parked), terrainWorker/terrainBakeWorker (worker entry
points — imported by string URL, invisible to an import graph; likely
false-dark, verify in S5), gameClock.

## Addendum (S5, same day): the dark set resolved

The two worker suspicions were REAL false-darks: `terrainWorker` and
`terrainBakeWorker` are spawned by `new Worker(new URL(...))` — a string edge no
import graph sees. The survey instrument now counts worker-URL spawns as edges,
and the honest dark set is **9 modules / 1,918 lines**, every one carrying a
standing verdict rather than silence: `universeRender` (KNOWN editor-tethered,
leaves with its panel — [[Dead Code Ledger 2026-07-22]]); the staged-buildings
family (`roadModels`, `cityModels`, `roadPalette`, `structurePalette` — gated
when the runtime wiring lands, per the standing buildings item); `starMap`
(superseded map view; one look owed when universeRender's panel goes, likely the
same exit); `synth` (the abandoned-explorations shelf); `openCave` (documented
parked); `gameClock` (save-staging, sibling of the KNOWN `setElapsed`).

The golden-coverage law (S5) closes the other half of the reach question:
every RENDER_FEATURES flag in surfaceWorld now provably moves at least one
parity scenario — including cave mouths and the extractor, the record's two
holes, both proven by the driven COMBAT capture.

## Seam proposal — surfaceWorld

The file's own banners mark the cut lines: THE BAKED EXTRACTOR (406), MELEE SLAM
(743), SUN (904), THE FIELD CACHE (1046), WRECK SITES (2427), THE PLAYER'S
MACHINE + THE BAKED MORPH (2463/2482), CAVE MOUTHS + WALKING INTO A MOUTH
(2516/2561), STANDING AT A WRECK (2638), COMBAT ENEMIES (4960), DRIVE (5167),
CAPTURE PLACEMENT (7314). Proposed extraction order, dependency-first and one
slice per commit at 0 bytes against the golden, the cavern pattern:

1. **wreckRender** (WRECK SITES + STANDING AT A WRECK render halves — placement
   already lives in wreckSites.js; this completes the split the fifth audit's
   render-gap fix implied)
2. **surfaceAtmo** (clouds + sky + haze — self-contained since the cloud fix
   made its placement law a pure export)
3. **extractorRig** (THE BAKED EXTRACTOR + the wave countdown UI)
4. **surfaceCombat** (COMBAT ENEMIES + slam + arena glue)
5. **surfaceDrive** (DRIVE + camera) — last, it touches everything.

Each slice: extract → byte-diff the moved bodies → suite + parity group
(`--update` names the group ONLY if pixels legitimately move, which a pure move
must not) → commit.

## For Mac's lock (arc decision 5)

Proposed order: **surfaceWorld (slices above) → rover (with its S6 verdicts) →
crew-rig → modules.js/vesselScene or their DIRECT gates**; surfaceScene gets the
stabilisation question, not a saw. Say the word, amend the seams, or reorder —
the instrument re-ranks after every landing.
