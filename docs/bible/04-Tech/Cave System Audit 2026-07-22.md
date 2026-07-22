# Cave System Audit — 2026-07-22

**Status:** REFERENCE. A scoped audit of the entire cave/cavern subsystem, prompted by the
cavern-entry freeze fixed the same day. Distinct from the whole-repo audits — this one goes
deep on one system rather than wide on all of them.

```
cave modules   23        cave lines   6,806
cave gates     10        cave assertions ~786
```

The subsystem spans surface placement (`caveMouths`), the entry/exit transition
(`caveTransition`, and the entry code in `surfaceScene`), the layout-from-seed generator
(`cavernLayout`), the composite bake (`composite`), the navmesh pipeline (`navmesh`,
`dungeonNav`), encounters (`encounters`, `foes`), the interior sim and scene
(`cavernSim`, `cavernScene`, and the render/shade/field/overlay family), voxel formations
(`cavernModels`), and persistence (`cavernProgress`).

---

## 1. The freeze was one instance of a still-cubic merge

The entry freeze — `buildPolyMesh` at 22 s — is fixed: the slice lattice now scales with
the composite instead of a flat pitch, so a room-spanning triangle no longer shatters into
~1,721 lattice polys. Verified across the distribution, not just the gate's five seeds:
over 200 seeds the largest cavern (303k cells, 4,632 u tall) builds in 1.06 s, and worst
nav build over 40 seeds is 1.29 s against a 3 s gate.

But the fix bounds the merge's INPUT, not the merge. The convex-merge loop in
`buildPolyMesh` rescans every polygon pair on every iteration — `O(rp²)` per step, ~rp
steps, so `O(rp³)` in polys-per-contour. The lattice fix keeps rp in the low hundreds, so
the cube is currently cheap, but it is the latent multiplier: raise `MAX_LATTICE`, or let
rooms grow again, and the same cubic reappears. The proper next step is incremental
best-pair tracking — only pairs touching the newly-merged poly need re-evaluating, which
drops it to `O(rp²)` and gives real headroom. Not fixed here (the system is not broken and
the ask was an audit), but this is the top forward-looking finding.

**Gated now, which it was not before.** `dungeon-nav.test.mjs` builds caverns from five
seeds the way entry does and asserts each stays under a 3 s freeze threshold, proven red
against the flat pitch (27.6 s). A 22 s hang shipped because nothing timed the build; now
something does.

---

## 2. Coverage is genuinely solid — the freeze was a cost gap, not a test gap

Ten gates, ~786 assertions. Every correctness seam that matters is covered:

- **Mouth pairing is symmetric.** `cave-mouths` asserts every partner names its partner
  back — the invariant that walking out lands you at the paired mouth, not a stranger.
- **Enter/exit round-trips.** `cave-entry` and `caveTransition` cover the descent, the
  return address, and the on-foot/in-ship state across the seam.
- **Persistence round-trips.** `cavern-progress` covers enter → resume address → leave, so
  a session that ends underground resumes underground.
- **Walkability parity.** `dungeon-nav` asserts the nav surface is a subset of and covers
  the walkable floor — the law that keeps pathing honest.

Of the four modules that read as "dark" by filename grep, three are covered transitively:
`navmesh` is built by every `dungeon-nav` case, and `cavernShade`/`cavernDay` are imported
by gated scene modules. Only `cavernModels` has no runtime importer — and that is the
voxel-model convention (a model is gated by its bake, as the extractor model is), not a
gap this system introduced. The freeze proves the point the whole-repo audits have been
circling: the hole was never coverage, it was that no gate measured COST until 07-21b, and
even that one did not reach the nav build.

---

## 3. No drift, no dead wiring

- **No duplicate constant homes.** `CELL`, `WALK_T`, `FLOOR`, `ROCK`, `BORDER`, `GAP`,
  `WATER_LVL`, `PAIR_REACH` each live in exactly one module. The earlier "constants with
  two homes" cleanup held through the open-cave and sculpted-mouth work.
- **No new dead exports.** The only unreferenced exports in the whole subsystem are
  `openCave`'s `carveOpenCave`/`caveStats`, which are the documented parked carve in the
  orphans KNOWN list ("remove when adopted, or delete if not"). The recent mouth and
  formation commits left nothing dangling.
- **No stale contract.** The arena gate was updated with the arena change (asserts ≥ 200,
  the interior-match-surface pin); no cave gate asserts a pre-change shape.

---

## 4. Entry-cost envelope, for the record

Worst case over 40 seeds, so a future regression has a baseline to beat:

```
layoutFromSeed    117 ms
bakeComposite     118 ms
buildDungeonNav  1,292 ms   (was 23,000-28,000)
rollEncounters    116 ms
```

`buildDungeonNav` is 90% of entry cost and the only step within an order of magnitude of a
freeze. Everything else is sub-frame-budget. If entry ever feels slow again, it is the
navmesh, and the merge in section 1 is where to look first.

---

## 5. Verdict

The cave system is in good shape: well-factored across 23 modules, its correctness seams
gated, its constants single-homed, its recent feature work clean. The one real weakness is
the cubic poly-merge, which the freeze fix defused rather than removed — it is safe today
and a liability if the inputs grow. Fixing it to `O(rp²)` is the single highest-value
change available in this system, and the freeze budget will keep it honest until then. The
standing whole-repo finding — the concurrency split — applies here as everywhere and is
unactioned still.
