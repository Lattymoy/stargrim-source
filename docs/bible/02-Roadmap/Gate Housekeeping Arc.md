# Gate Housekeeping Arc

**Status:** COMPLETE (2026-07-22, all nine stages shipped in one delegated
day). The arc's exit state: one counter (`lib/harness.mjs`, S3), one strip
(S2), one partition shared by golden + coverage + budgets (S1/S5/S9), a
hardened hook (S8), the dead-code and drift lines held mechanically (S6/S7),
and the survey + locked extraction order waiting on the other side (S4). The
next arc is the surfaceWorld carve, slice 1: wreckRender.

**S3 SHIPPED 2026-07-22 (decision 2 executed, arc CLOSED)**: every assert
suite now runs through `lib/harness.mjs` — 93 suites migrated (76 by a
tolerant three-family migrator, 17 repaired from its two honest bug classes,
celestial's seventeen sub-tallies collapsed by hand to one, 84 = 84), each
verified by TALLY IDENTITY: same pass/fail count, same exit, or it flagged.
The identity check earned its keep immediately — dungeon-foes silently lost
24 assertions to a mid-file early-exit and the check refused the green.
`class-editor-audit` is the one documented exception: a body-count REPORTER,
not an assert suite; a fabricated pass tally would lie. THEN the flip:
`t.ok` now THROWS on a non-boolean thunk return ("gate bug in ...") — and the
fix wave was EMPTY, 82/82 on first run with the throw live, proven red by a
planted truthy-string return. The one-shot migrator was deleted after use
(the dead-code gate's own law). The uncommitted-restore trap struck a FOURTH
time during the proofs, with the law already on the books — checkout reverted
the migrated model-floor to its pre-migration shape mid-red-proof.

(prior status: EXECUTING (opened 2026-07-22, Mac; handed to the session same day:
"lead this like its your baby"). Order LOCKED: **S8 → S1 → S2 → S3**, the S4 survey
read-only in parallel, S5–S7 and S9 sequenced after. Decisions locked: golden
splits by scenario group + SUITE-OWNERS ledger (1); `harness.ok` throws on
non-boolean once S3 lands (2); hollowness blocks immediately, the 12 strips ship
with the gate (3); S9 numbers derived at ~2x measured worst for Mac to adjust (4);
S6 ships the ledger for Mac's one-pass ruling (6); `test:fast` stays manual (7).
**S8 SHIPPED 2026-07-22**: tree-wide marker scan + the bible gate in the
pre-commit hook, gated by `precommit-hook.test.mjs`, proven red both ways (a
planted marker blocked a real commit; gutting the bible line failed the gate).
**S9 SHIPPED 2026-07-22 (decision 4 executed)**: performance budgets are live
— [[Performance Budgets]]. The prover (`perf-budgets.mjs`) lifts the parity
page, boots every scenario as the golden does, then runs a LIVE loop through a
new shared `window.__tick` primitive (updateMorph + renderSurface, time
advancing, 40 warmup + 90 sampled frames) and folds worst `__perf` EMA per
PARITY GROUP — golden, coverage and budgets now share one partition. `--derive`
writes budgets at 2x measured worst; a plain run fails any bucket over. Frame
noise keeps it STANDALONE like parity; the fast half is
`perf-budget.test.mjs` (every group x bucket budgeted sanely, profiler fields
alive in source, page primitive alive, prover-lifts-never-copies), proven red
two ways (dropped bucket; profiler field renamed in source). Numbers are
container-measured and machine-relative — the doc says so plainly and the
meaningful adjust is Mac re-deriving on his device. The shape signal is
already useful: combat's morph bucket runs 4-8x every other group's.
**S7 SHIPPED 2026-07-22**: the bible <-> code drift gate is live
(`bible-drift.test.mjs`). The law, calibrated on a full same-day report of all
three live sections: EXISTENCE is enforced only for docs whose FIRST Status
line says built (SHIPPED / INTEGRATED / LIVE / wired) — DESIGN, PROTOTYPE and
RECORD docs legitimately quote unbuilt or retired symbols and stay report-only
(the retired combat prototype's 15 constants are the proof case); VALUE CLAIMS
(`NAME = n`) are enforced EVERYWHERE the name exists, since a design doc
misquoting a real constant is drift too; and the COLLISION WATCH puts every
doc-referenced constant exported at conflicting values on a ledger that
EXPIRES (CELL_H is the sole entry; the gate fails if it stops being a
collision and the row lingers). Corpus = src + prototypes + editors + tools,
comment-stripped. The calibration run found and fixed real rot the day the
gate landed: Surface Loop still described the retired prototype's
PICKUP_RADIUS and RS_BASE (recast to the shipped vacuumDrops and
SURFACE_RESOLUTION_PRESETS), and the gate then caught MY OWN patch quoting a
hypothetical as a value claim — the law held, the doc's phrasing gave way.
Proven red three ways (fake symbol in a built doc, stale value claim, ghost
ledger entry); the first two plants initially LANDED AS ESCAPED BACKTICKS and
proved nothing — replanted properly before trusting the green.
**S5 SHIPPED 2026-07-22**: the golden-coverage law is live. surfaceWorld
carries a RENDER_FEATURES registry (wrecks / caveMouths / atmo / eventRings /
extractor), one flag per world-feature render path, consulted at each path's
choke point — 0-byte against the golden with all flags true (parity 20/20
re-verified), and each extraction slice takes its flag with it when it moves
out. `test-harness/golden-coverage.mjs` proves the law: one parity-page boot
per scenario, toggle-and-recapture in page, early-stop per feature — and the
first run proved ALL FIVE features move goldens, cave mouths and the extractor
included (the record's two holes, both now covered by the driven COMBAT
capture). The fast half is `render-features.test.mjs` (registry contract:
exact flags, real consult sites, window reach, prover-lifts-never-copies),
proven red by a stripped guard; its no-copy assert SELF-MATCHED through its
own lifting regex on the first cut and was sharpened to the define-vs-call
distinction. The survey's worker false-darks are FIXED (worker-URL spawns are
edges now): the honest dark set is 9 modules / 1,918 lines, every one under a
standing verdict — recorded in the survey addendum.
**S6 SHIPPED + DECISIONS 5 AND 6 TAKEN 2026-07-22** (Mac's delegation: "make
the best decisions for our future"). [[Dead Code Ledger 2026-07-22]]: thirteen
functions + cascades DELETED (~330 lines, every one verified single-reference,
followed to lint-clean); TWO VERDICTS REVERTED MID-EXECUTION and recorded — my
own grep exclusion ate universeRender's one live consumer (the class-editor
audit went red and told the truth; now KNOWN, leaves with its panel), and
setStationPortraits is a DOCUMENTED host-wiring staging API the scan cannot
read (restored, KNOWN). Eleven surviving hits all carry verdicts in
`lib/knownDead.mjs`; the 95-export scan classified into staged-design KNOWN
classes (blood-mark spine, palette staging, the synth shelf) and a ~60-symbol
INTERNAL-ONLY class deferred to each module's extraction slice. `dead-code.
test.mjs` holds the line both directions (unruled hit fails; outlived verdict
fails), proven red both ways; the scan is single-homed (`lib/deadScan.mjs`) after
the gate and the old instrument briefly DISAGREED — the instrument is a
formatter over the same scan now, and two scan traps closed en route (the
ledger alibi-ing its own subjects; method shorthand invisible). The S2 strip
law took its first wild offender during this stage (cavern-presentation's
comment-banner assert). **DECISION 5 LOCKED**: surfaceWorld first, five slices
off its own banners, then rover (dead prep done), then crew-rig;
modules/vesselScene get DIRECT gates before any saw.
**S2 SHIPPED 2026-07-22**: the gate laws are codified ([[Gate Laws]]) and the
enforceable ones enforce themselves. ALL 25 source-reading suites now strip
through ONE canonical helper (`stripCode`/`stripSh` in the harness lib — 15 had
no strip at all, 7 carried private inline copies that could drift, orphans and
shell read import graphs raw so a COMMENTED-OUT import counted as reachable);
`gate-hollowness.test.mjs` replaces the retired instrument and enforces the law
mechanically, with two visible line-start waivers (audio-rng, bible) counted in
its own output and the detector proven both ways on planted fixtures.
`model-floor.test.mjs` closes the bake-convention question: nonempty/finite/
bounded across every builder, seed and kind, through each builder's REAL
contract. THE STRIP'S FIRST SCALP, live during migration: prototype-hygiene went
honest and exposed four extraction corpses in layout-builder whose keep-notes
were stale (skyGround, BAYER4, PLAYER_COMBO, halfW — all zero code readers) —
excised with the notes corrected, including one of MY OWN mid-excision (BAYER4
was retired with the dither, not moved). The executed-copy exception was found
the hard way too: class-editor-audit EXECUTES the script it extracts, and
stripping live code corrupted it — raw for the run, stripped for the match. Both
new gates proven red on planted breaks; the uncommitted-restore trap struck a
THIRD time during the proofs and is now written law.
**S1 SHIPPED 2026-07-22**: the golden is PARTITIONED — five per-group baseline
files (BIOMES / ATMO / QUALITY / DRIVE / COMBAT) split from the combined json
with hashes untouched and re-verified 20/20; the partition lives in ONE shared
module (`test-harness/lib/parityGroups.mjs`) the harness imports, so no copy can
drift; `--update` now REQUIRES a group (bare `--update` is refused, `all` is the
explicit rare case) and a parity break names the group(s) to re-cut. SUITE
OWNERSHIP: `test-harness/OWNERS.md`, all 75 suites labelled by subsystem with the
law written at the top (land it red, green it before other work). Gated by
`parity-baseline.test.mjs` — partition exactness against the harness's OWN
scenario list, group-file key exactness, the no-private-copy tie, the bare-update
refusal, and an OWNERS↔tests bijection that already fired once for real (this
gate's own missing row) — proven red against three further break classes.

Related: [[Instruments]] · [[Codebase Audit 2026-07-21c]] · [[Codebase Audit 2026-07-22]] ·
[[Codebase Audit 2026-07-22c]] · [[Props Removal Audit 2026-07-22]]

---

## Why this arc exists

The gate suite is the project's proof system, and the record says the proof system
itself is where the faults now live. Every whole-repo audit since the first has been
headlined by a GATE failing at its one job, not by ordinary code being wrong:

- **07-19** ([[Codebase Audit 2026-07-19]]): assertions that never ran against the
  thing they forbid — the Phaser gate did not detect Phaser; the audio gate was
  scoped to a folder, not its invariant.
- **07-20** ([[Codebase Audit 2026-07-20]]): a whole layer with no assertions — the
  wreck RENDER path had zero, and all three of Mac's reported bugs lived in it.
- **07-21** ([[Codebase Audit 2026-07-21]]): a feature green while every beat was
  inert — extraction shipped with both counters undefined under four green gates,
  and the replacement gate initially tested a REIMPLEMENTATION of the formula.
- **07-21b** ([[Codebase Audit 2026-07-21b]]): code correct, gated, and thirty times
  too slow — no gate answers "is it affordable".
- **07-22** ([[Codebase Audit 2026-07-22]]): the coverage metric itself was wrong in
  all four prior audits, overstating the dark surface ~2x.
- **07-22b** ([[Codebase Audit 2026-07-22b]]): the audit instruments produced two
  false REDs — the mirror of the standing false-green lesson.
- **Today, live:** a brand-new gate failed on provably correct code because
  `harness.ok` demands the literal `true` and the assertion's `&&` chain returned an
  object; and the cloud-deck fix shipped against a lurch that entered under a commit
  claiming "the result is identical" with no gate on the motion law.

Alongside quality, the gates are the COLLISION SURFACE between parallel sessions:
**six recorded incidents of a session leaving a shared gate red on main** (three of
them today: a typecheck error, a failing self-gate, a reachability break), and the
parity golden has been **re-cut 14+ times** — twice by commits carrying nothing else
— because two concurrent surface sessions conflict on it every time and it cannot be
text-merged. The territory split has been flagged "standing and unactioned" in every
audit since the third.

## The three problem classes

1. **Gates that lie.** Hollow-by-prose (12 of 17 source-scanning gates do not strip
   comments — none hollow today, by LUCK, per [[Codebase Audit 2026-07-21c]]),
   copy-testing (asserting a reimplementation of the formula), vacuous passes
   (`[].every` — closed for computed collections 07-19 via `allOf`, but only where it
   was applied), and scope-not-invariant gating (the audio gate's folder).
2. **Gates as a shared mutable surface.** Red-on-main incidents, the un-mergeable
   parity baseline, duplicated audit work (two sessions each spent a day on the same
   extraction defect, unknowing).
3. **The harness substrate.** ~30 suites predate `lib/harness.mjs` and carry their
   own counters in two idioms; the shared harness's strict `=== true` contract just
   produced a false RED; there is no single place a law like "strip comments before
   source-scanning" can be enforced for every gate at once.

## Stages

Each stage designs → locks with Mac → executes → gates its own claim, one at a time,
per the standing methodology. Order below is by expected yield; Mac's call on the
final sequence once the scope stops growing.

**S1 — Territory split + golden partition.** Per-session suite ownership so a red
gate on main has one owner, and the parity golden split per scenario group so two
surface sessions stop colliding on one un-mergeable file. Mechanics (an OWNERS map
vs per-arc suite prefixes vs something lighter) are an open decision below. This is
the item every audit since the third has named as the largest unpaid tax.

**S2 — Codify the gate laws, and promote the meta-instruments that enforce them.**
`gate-hollowness` moves from on-demand instrument into `test:fast` so a
prose-satisfiable gate fails RED the day the comment lands, not at the next audit.
With it, the laws every gate answers to, written down once and enforced mechanically
where possible: (a) source-scanning gates STRIP COMMENTS first; (b) a gate asserting
a formula or placement imports the REAL export, never a reimplementation (the
extraction-loop lesson; `cloud-motion.test.mjs` is the template — numeric laws on
the real function plus a comment-stripped tie to the render); (c) `allOf` on every
COMPUTED collection (the vacuous-pass fix, applied by law rather than by memory);
(d) a behavioural FLOOR for bake-gated models — finite coords, nonzero faces,
in-bounds — closing [[Codebase Audit 2026-07-22c]]'s standing question, since "a
model is gated by its bake" currently lets a degenerate mesh pass; (e) every
instrument promoted to a gate ships with PLANTED-FIXTURE PROOFS BOTH WAYS — proven
red against a planted violation AND green against planted innocence — because
07-22b's two false REDs showed an instrument's own claim needs the same scepticism
as the code it audits.

**S3 — One harness idiom.** Migrate the ~30 hand-rolled counters onto
`lib/harness.mjs`, and settle `ok`'s return contract (coerce truthy vs throw loudly
on a non-boolean — decision below) so today's false-red class cannot recur. This
touches thirty green files and is a session of its own; byte-level care, no
behaviour drift in what any assertion tests.

**S4 — Monolith audit + the refactor ledger (Mac, 2026-07-22).** A comprehensive,
instrument-driven survey of every oversized module, producing a RANKED refactor plan
— not a vibe list. Measured today: `surfaceWorld.js` is **7,360 lines, 10.8% of the
67.9k-line tree and 1.58x the next largest** (`rover.js` 4,647, which also carries
the dead-functions set's four uncalled helpers; then `sprite/ship/modules.js` 2,474,
`morphgen.js` 1,901, `morphbody.js` 1,743, `warpTransition.js` 1,662,
`dungeon/navmesh.js` 1,658). The rank is not size alone: the survey scores each
module on size x FAULT HISTORY (surfaceWorld has held the user-visible fault in
every whole-repo audit) x churn x import fan-in/fan-out x how much of it any gate
can reach — fan-in matters because surfaceWorld's is only 2, which is exactly what
makes it extractable. The refactoring itself runs under the locked methodology:
audit → deep review → revise → execute, byte-level verification every commit,
extraction slices proven at 0 bytes against a pinned oracle — the pattern the
cavern extraction shipped nine slices with, and the job the parity golden was CUT
for (its own header: "the safety net for restructuring surfaceWorld"). Which is
also why S4 sequences AFTER S1's golden partition: restructuring the biggest file
on a baseline two sessions cannot merge multiplies the collision tax. Survey first,
ledger locked with Mac, then one module at a time; if the surfaceWorld extraction
alone proves arc-sized, it spins into its own arc the way Phase E did.
**SURVEY DELIVERED 2026-07-22** — [[Monolith Survey 2026-07-22]], from the new
read-only instrument (`monolith-survey.mjs`: size x whole-history churn x
comment-stripped fan-in/out x transitive gate reach, formula stated). Headlines:
surfaceWorld scores 92.2, an order of magnitude past the field (230 commits,
fan-out 26, fan-in 2 -- extractable); the survey DISCOVERED crew-rig.mjs, 7,261
lines the size pass had missed, fully self-contained and calm (proposed late --
size is not risk); surfaceScene at 886 lines / 103 commits has been rewritten
nine times over (a stabilisation question, not a saw); the dark set measures 11
modules / 1,798 lines with two likely false-darks (worker entry points, invisible
to an import graph). surfaceWorld's seams proposed off its own section banners,
five slices, cavern-pattern 0-byte extraction. Execution AWAITS Mac's decision-5
lock.

**S5 — The golden feature-coverage law, and the dark set's fate.** Three features
have now shipped invisible to the parity golden — the wreck render (07-20, "zero
assertions in the layer where the value reaches the screen"), cave mouths (07-21,
"disabling renderCaveMouths moves 0 of 16 scenarios"), and props (whose removal
moved no golden pixel because their async atlas never loaded in a fresh capture).
The law: every renderable surface feature must MOVE at least one golden scenario —
enforced by a coverage instrument that toggles each feature off and asserts a hash
changes, run as a gate. The same mechanism settles the DARK SET: the ~20
paint-only modules ([[Codebase Audit 2026-07-22]]: "paint all the way down") each
either move a golden pixel somewhere or enter an explicit UNGATED-BY-DESIGN ledger
— so the dark surface becomes a list of decisions instead of a drift metric.

**S6 — The dead-code ledger, then dead-functions becomes a gate.** The instruments
already know: 15 uncalled functions across 10 files (measured this session),
38 dead exports at the fifth audit "all benign, cleanup value" — including
`renderBackdrop` (97 lines rendering a view the game no longer has),
`universeRender.js` (272 lines alive only through an editor import), and redundant
accessors like `isWreckLooted`. One pass, Mac's verdict per item — DELETE or a
documented KNOWN entry, nothing in between — then `dead-functions` joins
`test:fast` against that ledger so new dead code fails red the day it lands instead
of accumulating for the next audit.

**S7 — The bible↔code drift gate.** [[Codebase Audit 2026-07-21c]] found 37 stale
symbols across 10 live system docs, and a doc calling a gate "WIRED" on a symbol
that did not exist. The constant-name collisions make it worse: `CELL_H` is
exported by three modules at 8/9/10, so any bible sentence quoting it is
unverifiable by construction. The gate: every backticked code symbol in a LIVE doc
(03-Systems and 05-Art prose; audits and archive are records and exempt) must
exist in src, and the collision set gets a ledger with renames where the collision
is real ambiguity — the `WRECK_JITTER` rename is the precedent. This is the
mechanical half of "bible documents govern intent; instruments prove the code is
self-consistent."

**S8 — Pre-commit hardening.** Two recorded incident classes get closed at the
hook, the one enforcement point every session shares: (a) a TREE-WIDE conflict-
marker scan — this session pushed markers to main because the hook checks only
src/ lint/format/typecheck and a hand-run grep was mis-chained (`691455c6`, cleaned
in `fd2544bd`); a marker anywhere in docs/, public/ or test-harness/ must block the
commit; (b) the bible gate joins the hook — it runs in under a second and would
have caught the same push. `test:fast` stays manual (80s is a workflow decision,
recorded below for Mac).

**S9 — Performance budget gates.** [[Codebase Audit 2026-07-21b]]'s conclusion,
promoted from candidate to stage: every gate today answers "is it right" and none
answers "is it affordable" — two correct, gated changes once ate a third of the
frame. The substrate exists (`__perf` per-pass sampling, the placement density
budgets, the 3s cavern-entry freeze budget as the class precedent); what is
missing is THE NUMBERS, per render pass and per entry path, and those come from
Mac, not from the code (open decision 4).

**S10+ — RESERVED.** Mac may add more; every prior candidate on the record has now
been admitted to a stage above (golden blind spots → S5, dark set → S5, model-bake
floor → S2(d), performance budget → S9).

## Open decisions (Mac)

1. **Ownership mechanics for S1** — how a session claims a suite, and whether the
   golden splits by scenario group or by biome.
2. **`harness.ok` contract for S3** — coerce truthy (forgiving, hides gate bugs) or
   throw on non-boolean (loud, needs the 30-file migration first).
3. **Does a hollowness failure block commits immediately** once S2 lands, or run a
   grace window while existing gates get their strips?
4. **The performance budget number**, if that candidate is admitted to the arc.
5. **S4's execution order and boundaries** — the survey proposes the ranked ledger
   and the split seams; which module goes first and where its seams fall is Mac's
   lock, one module at a time, bulk design forbidden as ever.
6. **S6's per-item verdicts** — DELETE vs KNOWN is Mac's call per entry; the pass
   proposes, he disposes.
7. **Whether `test:fast` ever joins the pre-commit hook** — 80 seconds per commit
   is a workflow tax only Mac can price; S8 ships the marker scan and the bible
   gate either way.

## Out of scope

Writing new FEATURE gates (those land with their features, as ever); the concurrency
problem beyond the gate surface (session scheduling is Mac's, not the tree's); and
any change to what an existing assertion TESTS — this arc changes how gates are
built, owned, and audited, never what they claim.
