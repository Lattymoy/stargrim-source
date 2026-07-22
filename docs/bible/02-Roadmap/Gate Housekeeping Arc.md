# Gate Housekeeping Arc

**Status:** OPENED (2026-07-22, Mac: "the gates seem to be a huge issue... a proper
housekeeping arc"). Scope is GATHERING — S1–S3 are defined below from the recorded
evidence; Mac is adding more before the execution order locks. Nothing has shipped
under this arc yet.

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

**S2 — Promote the meta-instruments to gates.** `gate-hollowness` moves from
on-demand instrument into `test:fast` so a prose-satisfiable gate fails RED the day
the comment lands, not at the next audit; plus a source-tie law — a gate asserting a
formula or placement must import the REAL export (the extraction-loop lesson;
`cloud-motion.test.mjs` is the template: numeric laws on the real function plus a
comment-stripped tie to the render).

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

**S5+ — RESERVED.** Mac is adding scope. Candidates already on the record, none
committed: the golden's feature blind spots (wrecks, cave mouths, and props all
shipped invisible to it — a feature can render live and never move a golden pixel);
the per-frame PERFORMANCE BUDGET gate 07-21b called for, the first gate needing a
number from Mac rather than from the code; the dark-set decision (~20 paint-only
modules, tracked but ungated); and the "a model is gated by its bake" convention
question from [[Codebase Audit 2026-07-22c]].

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

## Out of scope

Writing new FEATURE gates (those land with their features, as ever); the concurrency
problem beyond the gate surface (session scheduling is Mac's, not the tree's); and
any change to what an existing assertion TESTS — this arc changes how gates are
built, owned, and audited, never what they claim.
