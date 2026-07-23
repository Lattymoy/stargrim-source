# Cave System Audit — 2026-07-22

**Status:** REFERENCE. A scoped audit of the entire cave/cavern subsystem, prompted by the
cavern-entry freeze fixed the same day. Distinct from the whole-repo audits — this one goes
deep on one system rather than wide on all of them.

> **Correction — 2026-07-23.** The original verdict below was too broad. A contract-level pass
> found live defects that the 07-22 audit did not test: paired layouts used a mouth-private seed
> for encounter/progress identity; both surface ends spawned at the first room; surface remount
> erased cavern loot; cleared caverns re-rolled fights; and the baseline slammer/Lancer were
> still prototype probes. [[Cavern Contract Repair 2026-07-23]] records the rooted repair. The
> navmesh cost findings in this audit remain valid.

```
cave modules   23        cave lines   6,806
cave gates     10        cave assertions ~786
```

The subsystem spans surface placement (`caveMouths`), the entry/exit transition
(`caveTransition`, and the entry code in `surfaceScene`), the layout-from-seed generator
(`cavernLayout`), the composite bake (`composite`), the navmesh pipeline (`navmesh`,
`dungeonNav`), encounters (`encounters`, `foes`), the interior sim and scene
(`cavernSim`, `cavernScene`, and the render/shade/field/overlay family), voxel formations
(`cavernModels`), and progress state (`cavernProgress`).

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

## 2. Coverage at the time

Ten gates, ~786 assertions. The 07-22 suite covered these seams:

- **Mouth pairing is symmetric.** `cave-mouths` asserts every partner names its partner
  back — the invariant that walking out lands you at the paired mouth, not a stranger.
- **Transition mechanics.** `cave-entry` and `caveTransition` cover the descent effect,
  return address plumbing, and on-foot/in-ship state across the seam.
- **Progress-state round-trips.** `cavern-progress` covers enter → in-memory resume address
  → leave. `cavernProgress` is serialisable game state; browser-restart persistence still
  belongs to the project-wide save layer and was not implemented by this subsystem.
- **Walkability parity.** `dungeon-nav` asserts the nav surface is a subset of and covers
  the walkable floor — the law that keeps pathing honest.

The correction above matters: each statement was true in isolation, but the suite did not
then bind canonical pair identity to scene spawn, encounter seed, clear key, inventory
ownership and endpoint return as one transaction. The 2026-07-23 repair adds that join gate.

Of the four modules that read as "dark" by filename grep, three are covered transitively:
`navmesh` is built by every `dungeon-nav` case, and `cavernShade`/`cavernDay` are imported
by gated scene modules. Only `cavernModels` has no runtime importer — and that is the
voxel-model convention (a model is gated by its bake, as the extractor model is), not a
gap this system introduced. The freeze proves the point the whole-repo audits have been
circling: the hole was never line coverage, it was whether the right system contracts and
costs were measured together.

---

## 3. No drift, no dead wiring

- **No duplicate constant homes.** `CELL`, `WALK_T`, `FLOOR`, `ROCK`, `BORDER`, `GAP`,
  `WATER_LVL`, `PAIR_REACH` each live in exactly one module. The earlier "constants with
  two homes" cleanup held through the open-cave and sculpted-mouth work.
- **No new dead exports.** The only unreferenced exports in the whole subsystem were
  `openCave`'s `carveOpenCave`/`caveStats`, which are the documented parked carve in the
  orphans KNOWN list ("remove when adopted, or delete if not").
- **No stale seal contract.** The arena gate was updated with the arena change (asserts ≥ 200,
  the interior-match-surface pin); no cave gate asserted a pre-change gate shape.

These checks remain useful, but they do not substitute for behavioral joins across modules.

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

## 5. Revised verdict

The subsystem is well-factored and its nav cost is bounded today, but the original "only
real weakness" verdict was wrong. The 2026-07-23 contract repair was required before further
content work: one canonical pair now owns seed, orientation, spawn, safe room, return and
clear state; excursion loot survives a cavern round-trip; cleared caverns stay clear; and
the baseline enemies use real telegraphed combat instead of contact probes.

The remaining forward-looking technical risk is still the cubic polygon merge. Replacing it
with incremental best-pair tracking is the next performance root fix when cavern inputs grow.
