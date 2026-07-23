# Gate Laws

**Status:** LIVE (Gate Housekeeping Arc S2, 2026-07-22). The laws every gate in
`test-harness/tests/` answers to. Mechanical enforcement where a law can be
enforced mechanically; the rest is the review bar. A gate that breaks a law is a
bug in the proof system, which the record shows is worse than a bug in the code —
it is a bug that certifies other bugs.

Related: [[Gate Housekeeping Arc]] · [[Instruments]] · [[Codebase Audit 2026-07-21c]]

---

## The laws

**1. Strip before you scan.** A suite that reads source and pattern-matches it
runs the text through the canonical helpers — `stripCode` / `stripSh` in
`test-harness/lib/harness.mjs` — first. Otherwise the suite's own prose, or the
source's, satisfies the assertion: it has happened twice on the record, both
caught only by break-proofs. **Enforced mechanically** by
`gate-hollowness.test.mjs` (promoted from the on-demand instrument, which is
retired). Two exception classes exist and both are VISIBLE: a line-start
`hollowness-exempt: <reason>` waiver (audio-rng reads its exemption marker from
comments by design; bible reads markdown), counted and reported by the gate; and
the executed-copy rule — code a gate EXTRACTS AND RUNS stays raw, only the
matched copy is stripped (stripping live code corrupts regex literals and
strings; class-editor-audit is the precedent, it broke the moment the strip
touched its executed script).

**2. Test the real export, never a copy.** A gate asserting a formula, a
placement, or a partition imports the thing itself. The extraction-loop gate
tested a reimplementation and stayed green while the real expression changed;
`cloud-motion.test.mjs` and `parity-baseline.test.mjs` are the template — numeric
laws on the live export plus a comment-stripped source tie proving the runtime
still calls it.

**3. `allOf` on every computed collection.** `[].every(pred)` is true; an
assertion over a computed-empty list says nothing, in green. `allOf` (harness
lib) is `.every` that fails on empty. Module-level literals are exempt — a fixed
array cannot be empty.

**4. The model floor.** "A model is gated by its bake" is the convention, and a
model can bake a degenerate mesh and pass. `model-floor.test.mjs` is the line
under every voxel-model builder: nonempty faces, finite vertices, bounded extent,
across seeds and every kind — through each builder's REAL contract (buildFormation
returns the VoxField; the floor runs the bake's own `emit`). Not a look gate; the
bakes and Mac's eye own the look.

**5. Instruments are proven both ways.** Anything promoted from instrument to
gate ships with planted fixtures: a violation it must flag AND an innocence it
must clear (`test-harness/fixtures/hollowness/`). 07-22b's two false REDs are
why — an instrument's own claim needs the same scepticism as the code it audits.

**6. Break-proofs before trust.** Every new assertion is driven red against a
distinct break class before its green means anything. Standing law, restated here
because it is the one that catches violations of the other five.

## Instrument craft (session laws, earned the hard way)

- **A no-match grep exits 1.** Chaining a commit after a marker check with `&&`
  runs the commit on the exact hit the check exists to stop; under `set -e` a
  CLEAN tree kills a hook whose scan found nothing. Guard the exit status
  explicitly (`|| true` on the scan, `if [ -n ]` on the verdict).
- **Never `git restore` an uncommitted file.** It reverts to HEAD, silently
  destroying the in-flight work — three strikes in one session, once AFTER the
  law was first written down. New-file and mid-migration break-proofs restore by
  REWRITE.
- **Verify the return contract before probing it.** The model floor's first cut
  asserted a face list from a builder that returns a VoxField and went red on
  correct code — the false-green lesson's mirror. Read the consumer (the bake)
  and probe the path it actually uses.

## Hollow assertions (added 2026-07-23, twice in one session)

An assertion can pass **for the wrong reason** and look identical to one that
works. Both instances were caught only by driving the break, never by reading the
test:

- **The planted-foe assertion** tested a ravager in `root` -- a state the walking
  guard already excluded -- so it passed whatever the ravager branch returned. It
  was rewritten to drive every committed state with a path present, and doing so
  exposed a real bug: `volley` and `phase` were missing from the committed list, so
  a firing body could slide off the ground it planted on.
- **The starter-seeding assertion** built its own roster and never touched
  `gameState`, so a break that emptied the real game constructor stayed green. It
  now asserts against `createGameState` directly.

The shared shape: **an assertion that constructs its own subject proves the
constructor, not the system.** Law 2 says test the real export; this is its
sibling -- test the real ENTRY POINT, or the seam you care about is untested while
reading as covered.

- **A string replacement that does not match fails SILENTLY.** A scoped rewrite of an
  assertion was applied against text prettier had already rewrapped, so the pattern
  missed, `.replace()` returned the input unchanged, and the "fixed" gate went on
  passing hollowly -- reported as fixed, twice, before the break-proof exposed it.
  The break-proof is what caught it, again. Assert the pattern is present BEFORE
  writing, and re-read the file after formatting has touched it.
