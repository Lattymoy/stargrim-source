# Codebase Audit — 2026-07-22f

**Status:** REFERENCE. Ninth whole-repo audit, scoped against the 6 commits since
[[Codebase Audit 2026-07-22e]]. A thin, fast window: the extraction begin/downtime bugs
fixed, the found-morph-entry feature landing as real gated code (with its temporary CI
scaffolding finally removed), and roads iterating (wider default, raised highway sections,
a live cavern test link). The headline is not a feature — it is that **the suite is RED on
main**, and why, and what it says about the concurrency the last four audits kept flagging.

```
src modules   164  (+1)      src lines   67,860
bible docs     77            gates            71   (70/72 suites green)
```

---

## 1. The suite is red on main — an unwired debug module

`npm test` on the current HEAD (aabc1972) fails two suites: `shell.test.mjs` ("every
src/game module is reachable from startRuntime") and `cavern-debug.test.mjs` ("the debug
game carries a complete live cavern specification"). Both trace to one module.

`cc31f428` ("Add direct live cavern test link") added `src/game/cavernDebug.js` — a debug
entry that turns `?cavern=N` into a game state preloaded with one cavern, exporting
`cavernDebugSeed` and `createCavernDebugGame`. It is imported NOWHERE in `src/`. So the shell
reachability law — every `src/game` module must be reachable from the runtime entry — fires,
because the module is an orphan in the one directory that gate polices; and the module's own
spec gate fails alongside it.

Two things matter here. First, provenance: this is not from the extraction work in this same
window. The two suites were already red at `c8c852e4`, the commit BEFORE the extraction fix;
extraction landed green on top of an already-broken tree, and its own gates
(`extraction-loop` 25/25, `cave-entry` 48/48) still pass. Second, the mechanism: `cc31f428`
was pushed mid-session and rebased into the extraction branch, so the pre-commit suite run
(70/70 at the time, against the older base) did not see it — the red arrived WITH the rebase,
not with the commit that ran clean. That is the concurrency hazard in its exact shape: a
green local tree inherits a red main the moment it rebases onto a push that left main broken.

The fix is one line either way — import `cavernDebug` from the runtime so the link is real,
or move it out of `src/game/` if it is a test-only helper — but the module is the OTHER
session's active work (11 minutes old at audit time), so correcting it here would be reaching
into live territory. It is documented as the headline and left to its owner. A red main is a
shared cost, though: whoever rebases next inherits it too.

---

## 2. Extraction: three begin/downtime bugs fixed (aabc1972)

Mac reported three faults in the extraction flow, all fixed this window.

- **The begin prompt showed in flight.** `ACTIVATE EXTRACTION` armed whenever a seam was
  underfoot; a prior change had dropped the on-foot gate ("arms from the morph too") but that
  let it show from the AIR too. A new `isFlying()` (the ship axis, morphS > 0.5) now gates
  both the prompt and the begin action on `!isFlying()` — ground only, from the rover or the
  walker, never flying. On foot is still ungated; ground is ground.
- **Begin now transitions you to the bot.** The extraction seal only fires in the grounded
  walker, so beginning from on foot, the rover, or flight left the wrong form and the
  encounter could not seal. `forceWalker()` — the recipe the `__forceWave` hook already used,
  lifted out so the begin path and the hook share ONE definition — is called on begin. Verified
  at runtime: flight -> walker and on foot -> walker both land the bot.
- **Walk-out during downtime auto-recalls, and the ring goes with it.** Between waves the wall
  drops, so leaving is now the recall: stepping clear of the deposit radius in the 'between'
  state sends the machine back to orbit (recall -> rising -> nulled), and the occupied seam's
  idle ring is suppressed while the extractor works it, so the ring is gone when the event
  completes rather than lingering.

Gated by 8 new `extraction-loop` assertions, each proven red against the pre-fix code, and
`cave-entry`'s stale #4 assertion (which locked the old "inDepositZone alone" guard) updated
to the flight-gated form. This is a clean instance of the recurring lesson: the fix
single-homed the force-walker recipe so the begin path and the debug hook cannot drift.

---

## 3. Found-morph-entry landed clean, and its scaffolding is gone

The cluster of "temporary" / "one-shot" found-morph-repair CI commits flagged as a watch
item in 07-22e has resolved WELL. `8be5fe1e` ("Fix functional found morph entry transaction")
landed the real feature in `surfaceWorld.js` (+105) and `surfaceScene.js` (+14):
`canEnterFoundMorph` validates the whole world-state transaction before the roster mutates,
`enterFoundMorph` claims a functional find as one atomic transaction. It is gated
(`found-morph-entry.test.mjs`), so it is NOT dark. And the temporary repair workflows are
GONE from `.github/` (`4a7baba7` removed them). The watch item closed itself the right way:
the scaffolding did its job and was removed, and the feature it supported shipped gated.

---

## 4. Roads iterated — still a prototype-staged dark subsystem

Three road commits this window: a wider default (40 -> 52u), raised highway sections
(elevated deck), and the live cavern test link (which is the §1 module). `roadModels.js` and
`roadPalette.js` remain DARK and still wired only to `prototypes/road-builder.html`, not the
runtime surface — the same build-for-review status as 07-22e, so the iteration changed no
coverage. Roads and buildings remain the two ungated prototype subsystems; the standing rule
holds for both — the gate arrives with the runtime wiring.

---

## 5. Coverage, drift, dead code

- **Coverage.** Import-scan ungated 60 modules / 24,437 lines; ~35 transitively exercised,
  ~25 genuinely dark — flat since 07-22e (the road work was edits to already-dark files, and
  the one new module, `cavernDebug.js`, is DIRECT-gated even though it is unreachable from
  the runtime — the reason both its gate AND the shell gate fire).
- **No constant drift.** `MAX_LATTICE`, the road and deposit constants each single-homed.
- **14 dead exports**, unchanged from 07-22e — the extraction work added none (`isFlying`,
  `forceWalker` are both used). `scale.js`'s three remain the clearest cleanup candidates.

Bible green, all wikilinks resolve — the docs are clean even while the code suite is not.

---

## 6. What the nine say together

- **07-19** — assertions that never ran against what they forbade.
- **07-20** — a layer with no assertions at all.
- **07-21** — a feature green while every beat was inert.
- **07-21b** — code correct, gated, and thirty times too slow; no gate asked cost.
- **07-22** — the coverage metric itself was wrong, overstating the dark surface ~2x.
- **07-22b** — the cost gate covered the two functions that blew up, not the class.
- **07-22d** — a feature's own gate tested the default, not the override that broke it.
- **07-22e** — the longest-standing finding closed, by measuring the real cost.
- **07-22f** — the suite is red on main from a module that is gated but unreachable, inherited
  by a clean branch the instant it rebased onto the push that broke it.

Eight audits were about a gate that watched the wrong thing. This ninth is about the gate
watching correctly — the shell reachability law caught a real orphan the moment it appeared —
and the failure being CONCURRENCY: a red main is now a shared surface, and rebasing onto a
broken push spreads it. The standing unactioned finding has been the session split; this
window is the first where it did not just cost duplication but left main red under a branch
that had done nothing wrong. The split is not only about avoiding merge collisions (which
held again this window — extraction rebased cleanly through four concurrent pushes). It is
also about not pushing a tree that fails its own gates, because the next session inherits the
red. The two ungated prototype subsystems (buildings, roads) remain the other watch item;
both owe a gate at wiring time.
