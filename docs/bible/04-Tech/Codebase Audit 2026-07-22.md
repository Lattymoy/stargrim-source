# Codebase Audit — 2026-07-22

**Status:** REFERENCE. Fifth whole-repo audit, scoped against the ~90 commits since
[[Codebase Audit 2026-07-21b]]. Every figure measured, and this one's headline is that a
figure the last four audits reported was measured WRONG.

```
src modules   156        src lines   65,089
bible docs     67        gates            67
wikilinks   (bible.test green, 0 unresolved)
```

---

## 1. The coverage number was overstated, every audit

Four audits reported "ungated lines" by import-scanning: a module is covered iff some
`test/*.test.mjs` names it in an `import`. This audit's figure by that method is **57 of
156 modules, 22,709 of 65,089 lines (35%)** — flat against last time.

That method is wrong, and has been. A module a gate never imports but a GATED module does
is exercised every time that gate runs. `navmesh.js` (1,588 lines, the Recast-style
pipeline) counts as "ungated" because no test imports it directly — but `dungeon-nav.test.mjs`
drives `dungeonNav.js`, which wraps `navmesh.js` end to end, so the pipeline runs under a
gate on every suite. Import-scanning cannot see through one file to the next.

Measured properly: **of the 57 "ungated" modules, 33 are imported by a gated module** and
so are transitively exercised. The genuinely dark set — neither imported by a test nor by
anything a test imports — is **~24 modules**, and they are almost entirely UI panels and
celestial/map rendering:

```
shipRooms 907   cargoPanel 638   shipPanel 625   galaxyMap 589
shipPanelController 452   vesselCrew 383   star 330   blackHoleField 320
mapBackdrop 311   universeRender 272   consolePanel 245 ...
```

`galaxyMap.js` (589) is the one dark module that looked like LOGIC rather than paint — but
inspection undercuts even that. It exports a single tuning constant, carries 11 DOM
references, and holds no pure coordinate, hit-test, or selection function a unit gate could
call without a canvas. The testable surface is inline in the render loop. So the dark set
is not "24 modules, one of which is gateable logic" — it is 24 modules that are all, on
inspection, paint. A hollow gate on `galaxyMap` would assert the tuning constant exists,
which is worth nothing; it does not get one.

**The correction matters because the metric drove a conclusion.** The last audit ended on
"42% ungated, up from 34%" as evidence of drift. The real drift, if any, is much smaller,
and the untested surface is overwhelmingly visual. The number to track from here is the
dark set (~24), not the import-scan set (57).

---

## 2. The last audit's fault class is contained

07-21b found two pure placement functions costing thousands of microseconds a frame, and
added caches plus `placement-cost.test.mjs` to hold them. This audit checked whether any
NEW per-frame lookup slipped in with the same shape.

`wrecksNear` runs every frame from three call sites and is NOT cached. Measured: **7.1
µs/call at reach 2, 2.5 at reach 6** — against the 100–3,900 µs the zone and seam lookups
cost before caching. The difference is real: `wreckForCell` is all hash calls, where
`zoneForCell` and `depositForCell` carry the separation clamp and the seam nudge. So the
last audit cached exactly the two that needed it and `wrecksNear` needs nothing. The cost
axis is under control, and `placement-cost.test.mjs` is the gate that keeps it so.

---

## 3. Dead exports: 38 found, all benign

A grep for exported functions with zero call sites returns 38. Run down, none is broken
wiring:

- **Redundant accessors.** `isWreckLooted(key)` in `surfaceWorld.js` returns
  `lootedSites.has(key)`, but every caller reads `lootedSites.has()` directly. A forgotten
  wrapper, not a missing call.
- **Prototype/editor-only helpers.** Most (`renderUniverse`, `renderStarMap`,
  `generateShipFrames`, `blitFigure`, ...) are reached only from `prototypes/*.html` or
  `editors/*.html`, which the orphans gate already treats as live entry points.
- **Shelved-in-tree.** `voiceBeam`/`voiceBolt`/`voiceMelee` in `synth.js`, the procedural
  combat-voice experiment `[[abandoned-explorations]]` records as deliberately kept.

Cleanup value, not correctness value. `isWreckLooted` is the one worth deleting outright.

---

## 4. What the gates are worth

`bible.test.mjs`, `orphans.test.mjs`, `near-clip.test.mjs` and `placement-cost.test.mjs`
each carry only 4–5 assertions — flagged so nobody mistakes a thin suite for a weak one.
Each is thin because its contract is small and sharp (status shape; reachability; the
near-plane; cache-miss counts), and each has been proven red this arc. Assertion count is
not the measure; whether the assertion bites is, and these do.

67/67 suites green, `bible.test` green with zero unresolved wikilinks.

---

## 5. Concurrency, still the largest tax

The recurring cost across this arc is not a bug class, it is the second session. This
audit's own window contains the node-marker unification landing in BOTH sessions and a
KNOWN-list collision resolved by taking theirs. The sixth-audit commit
(`cfe10852`) is a fix the other session shipped that this one would otherwise have
re-found. No tooling closes this; a territory split does. It is the standing
recommendation and it has been for four audits.

---

## 6. What the five audits say together

- **07-19** — assertions that never ran against what they forbade.
- **07-20** — a layer with no assertions at all.
- **07-21** — a feature whose gates were green while every beat was inert.
- **07-21b** — code correct, gated, and thirty times too slow; no gate asked cost.
- **07-22** — the coverage metric itself was wrong, overstating the dark surface by ~2x,
  and the conclusions drawn from it were softer than reported.

The progression has moved from "do the gates fire" to "do the gates cost" to "do we
measure the gates correctly." Each audit found the previous audit's blind spot; this one
found a blind spot in the audits' own instrument. The dark set turns out to be paint all
the way down — even the one module that looked like gateable logic has none exposed — so
the next real move is not another unit gate but a territory split, which is the only
finding that has survived unactioned across all five audits.
