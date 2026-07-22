# Codebase Audit — 2026-07-22c

**Status:** REFERENCE. Sixth whole-repo audit (the sprite-bake audit is 22b; this is the concurrent whole-repo pass), scoped against the 11 commits since
[[Codebase Audit 2026-07-22]] the same day. A short window by commit count but a heavy one
by content: props, tree species, cavern voxel formations, the open-cave carve, and
lava-river spawn rules all landed.

```
src modules   161  (+5)      src lines   66,469  (+1,824)
bible docs     69  (+2)      gates            68  (+1)
```

Measured with the fifth audit's corrected method (transitive, not import-scan), since that
correction is the one that matters most for reading these numbers.

---

## 1. A new per-frame placement lookup, and the cost gate does not see it

The props system added `propsNear`, called every frame from `cam` in `surfaceWorld`.
That is the exact shape the fifth audit's headline warned about — a pure placement
function in the render path — so it was measured first.

**Cost is fine: 30 µs/call**, including the grid scan and a `groundH` call per candidate,
against the 100–3,900 µs the zone and seam lookups cost before they were cached. Props do a
bounded grid scan where `zoneForCell` carried the separation clamp, so they are cheap and
do not need a cache today. No regression.

**But the cost GATE does not cover them, and cannot by its current method.**
`placement-cost.test.mjs` proves cost deterministically by counting cache MISSES — which
only works for cached lookups. `propsNear`, `wrecksNear` and `mouthsNear` are uncached by
design (they are cheap), so the gate is silent on all three. There are **14 placement call
sites per frame**; the gate watches 5. The risk it was built to catch — a placement lookup
quietly becoming expensive — can still enter through the nine it does not watch, and the
obvious trigger is density growth (more props, more tree variants) or a heavier `groundH`.

Closing this needs design, not a bolt-on: a wall-clock budget on the uncached lookups is
the flaky kind the gate's own header argues against. But there is a deterministic proxy —
the per-frame cost of an uncached scan is the scan times the number of items IN VIEW, and
that count is deterministic. So this audit extended `placement-cost.test.mjs` with density
budgets on the three uncached lookups: worst-case in-view props ≤ 130, wrecks ≤ 70, mouths
≤ 24 (about 2x the measured worst case, so a normal retune has headroom and a runaway does
not). Proven red by cranking `MOUTH_CHANCE` to 0.95 (25 mouths in view, over the ceiling).
The gate now watches all 14 lookups: 5 by miss-count, 3 by density budget, and the
remaining 6 are the same functions at other reaches. The class is covered, not just the
two that blew up.

---

## 2. The newest feature is parked correctly

`openCave.js` (167 lines, built 2026-07-21 for review) exports `carveOpenCave` and
`caveStats`, and NOTHING calls them. In week-old code that would read as half-wired; here
it is deliberate and documented. The orphans gate carries it as a KNOWN exception with the
reasoning spelled out — replacing the room graph touches `cavernLayout`, the navmesh and
the shading path, so the carve is judged before any of that moves, and the entry says
"remove when adopted, or delete if not." The commit that added it ("An open cave, not a
suite of rooms") created the module; it did not wire it, so there is no contradiction
between the commit title and the parked state. This is the pattern working, not a gap.

---

## 3. `cavernModels.js` is ungated, and that is consistent

The new 182-line voxel model (`FORMATION`, `buildFormation`) is imported only by
`tools/cavern-spritebake.mjs` and has no behavioural gate. That looks like a coverage hole
until you notice the extractor model has none either — voxel model definitions are verified
by their BAKE succeeding, not by unit tests, and the orphans gate roots at `tools/` so both
are reachability-checked. So the convention is "a model is gated by its bake," and
`cavernModels` follows it. Not a new gap; a consistent one. Whether that convention is
strong enough (a model can bake a degenerate mesh and pass) is a standing question, not a
regression this window introduced.

---

## 4. Coverage holds; the dark set is still paint

```
import-scan ungated:  56 modules, 22,806 lines
  transitively tested: ~36
  genuinely dark:      ~20   (down from ~24, despite +5 modules)
```

Five modules were added and the dark set SHRANK, because the new subsystems got gated
(`openCave`, `propScatter`, `propPalette` directly; `cavernModels` by bake). The dark ~20
are still, on spot-check, all paint — 10–15 DOM/canvas references each: `universeRender`,
`vesselCrew`, `star`, `starMap`, `shipRooms`, `blackHoleField`. The fifth audit's corrected
picture holds: the untested surface is visual, and it is not growing.

---

## 5. No gate asserts a stale contract

Checked specifically because this window changed the interior arena band. The dungeon
arena gate was updated in the same commit (asserts "at least ZONE_R_MAX" now, proven red
against the old clamp). The surface zone gates (`encounter-zones`, `zone-spacing`) still
assert the surface band 130–200 — correctly, since that did not change. Dead-export sweep
of the four new modules found only the two parked `openCave` exports above. Bible green,
zero unresolved wikilinks, 69/69 suites.

---

## 6. What the six audits say together

- **07-19** — assertions that never ran against what they forbade.
- **07-20** — a layer with no assertions at all.
- **07-21** — a feature green while every beat was inert.
- **07-21b** — code correct, gated, and thirty times too slow; no gate asked cost.
- **07-22** — the coverage metric itself was wrong, overstating the dark surface ~2x.
- **07-22b** — the COST gate, added to answer 07-21b, covers the two functions that blew
  up rather than the class; a third per-frame lookup entered under it unwatched.

The pattern is consistent and slightly humbling: each new gate closes the last audit's hole
and opens a narrower one of its own. 07-21b's cost gate was the right idea and was scoped
too tight — this audit widened it from the two functions that blew up to the whole
per-frame placement class, 5 by miss-count and 3 by density budget. The narrower hole this
time is `cavernModels`-class model definitions that a bake can pass with a degenerate mesh;
that convention's strength is the open question to carry forward. Standing and unactioned
across all six: the concurrency split, which is a working-practice change rather than a
gate.
