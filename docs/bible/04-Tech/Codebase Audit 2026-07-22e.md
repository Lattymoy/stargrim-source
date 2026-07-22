# Codebase Audit — 2026-07-22e

**Status:** REFERENCE. Eighth whole-repo audit, scoped against the 13 commits since
[[Codebase Audit 2026-07-22d]]. The window's arc is the surface props system landing (a
blend-in pass) and then being removed WHOLE at Mac's call, the cavern poly-merge going
from O(rp^3) to O(rp^2), a roads primitive, more buildings, and a cluster of live CI
automation for a "found morph entry" fix. The headline is the merge: the standing finding
across every prior audit, now closed.

```
src modules   163  (-1)      src lines   67,556  (-531)
bible docs     76  (+3)      gates            69
```

The module/line DROP is the props removal net of roads + buildings additions. Coverage is
measured transitively (the fifth audit's correction).

---

## 1. The O(rp^3) poly-merge is closed — the longest-standing finding

Every audit since the [[Cave System Audit 2026-07-22]] has named the greedy convex-merge in
`buildPolyMesh` its top forward-looking finding: it rescanned every pair of polys every
pass, O(rp^2) per pass over rp passes = O(rp^3), the cube that ran 22 seconds and froze
cavern entry. The freeze fix (39af40f3) bounded rp so the cube stopped hurting but left it
latent — any future growth in rp brought the hang back.

`d0138771` removes the cube. The insight came from profiling, not from the plausible first
guess: two polys can merge only across a shared edge, and the sliced polys are ~99%
non-adjacent (a ~236-poly contour has ~340 edge-sharing pairs out of ~28,000), so the
all-pairs rescan spent almost all its work on pairs that could never merge. An edge index
(edge -> polys touching it) considers only real candidates. It is byte-identical — verified
with a hash over the full poly mesh across eight seeds, before and after, all matching (the
old positional tiebreak is moot because a squared edge length never ties at the max across
any seed). And the win is real at the scale that used to hang: at ~18,000 polys the old
rescan takes ~11.8 s, the edge index ~1.2 s, and the gap widens with rp.

Worth recording HOW it was found, because it is the discipline these audits keep pointing
at. The first attempt cached mergeValue — plausible, and WRONG: it did not reduce the scan
iterations (the real cost) and added overhead, running slower at scale. Measuring the scan
count vs the value-call count showed they were equal, which located the true bottleneck (the
pair iteration, not the value computation) and pointed at the edge index. Measure the
property, not the proxy — the fix that sounds right is not the fix.

The gate now protects the complexity class, not just the freeze. `buildPolyMesh` gained a
`maxLattice` opt (plumbed through `buildDungeonNav`) so a gate can force the large-rp scale
the shipped lattice never reaches; `dungeon-nav` gained a MERGE SCALING assertion (build
~18k polys, require under 5 s) proven red against the old rescan at 11,606 ms. The shipped-
lattice freeze budget passes either way, so it could never have caught a return of the cube —
the scaling gate is the guard that can.

---

## 2. The surface props system: added, blended, then removed whole

A three-act window. Props were integrated, then given a blend-in pass (`1c0a1281`: no
shadow, depth-clipped, slope-angled), then removed ENTIRELY at Mac's call (`a0581528`) —
`propModels`/`propScatter`/`propPalette`, the spritebake tool, the asset, and all four prop
gates gone. The removal is clean: no dangling references in `src/`, `tools/`, or the harness
(the one grep hit is a comment in `cavernModels.js` noting the retired module by name, not a
live dependency), and surface parity held 20/20 with no re-baseline because props never drew
into the parity frame. The other session recorded this in [[Props Removal Audit 2026-07-22]];
this audit confirms it against the tree rather than restating it.

This is the concurrency reality in one arc: two sessions, one building props into the
surface, one tearing them out — resolved because Mac made the call and the removal session
owned it. The territory split held for the merge work (dungeon vs space, no collision), and
did not need to for props (a clear directive settled it).

---

## 3. Roads — a new ungated subsystem, prototype-staged

`roadModels.js` (216 lines) and `roadPalette.js` (57) landed DARK — no gate, direct or
transitive. Like buildings before them, they are prototype-staged: driven by
`prototypes/road-builder.html`, not wired into the runtime surface, the build-for-review
pattern the sinkhole and open-cave work followed. So DARK is defensible while it is a tuner
piece. But this is now the SECOND ungated subsystem accumulating behind a prototype
(buildings is the first), and the standing rule holds for both: the gate arrives with the
runtime wiring, or it ships dark the way the on-foot weapon did in 07-22d.

---

## 4. Live CI automation for a "found morph entry" fix — a watch item, not a fault

Five commits in the last ten minutes added `.github/workflows/found-morph-entry-repair.yml`
(327 lines), `found-morph-entry-pr.yml`, and `.github/scripts/found-morph-entry-repair.py` —
a push-triggered workflow with `contents: write` that rebases and pushes an
`agent/found-morph-entry-fix` branch (live on origin). This is the OTHER session's active
machinery, in flight as this audit runs, so it is out of scope to touch or judge as cruft.

The one thing to flag for whoever owns it: the commits name these "temporary" and "one-shot,"
but they persist in `.github/` and one triggers on any push to its own workflow file. A
temporary automation that outlives its task becomes a standing side effect — worth a
deliberate removal once the fix lands, or a rename that drops the "temporary" claim if it is
meant to stay.

---

## 5. Coverage, drift, dead code

- **Coverage.** Import-scan ungated 60 modules / 24,312 lines; ~35 transitively exercised,
  ~25 genuinely dark. The dark set rose ~3 despite props leaving, because roads (2) and more
  buildings landed dark — the paint/prototype surface, plus the two staged tuner subsystems.
- **No constant drift.** `MAX_LATTICE` (now `opts.maxLattice ?? 48`), the buildings and road
  constants are each single-homed.
- **14 dead exports**, unchanged from 07-22d — my merge work added none, and the props
  removal cleaned up after itself. `scale.js`'s three (`shipLengths`/`shipPxFor`/`formatSize`,
  zero refs anywhere) remain the clearest cleanup candidates; `openCave`'s two are the
  documented parked carve.

Bible green, all wikilinks resolve.

---

## 6. What the eight say together

- **07-19** — assertions that never ran against what they forbade.
- **07-20** — a layer with no assertions at all.
- **07-21** — a feature green while every beat was inert.
- **07-21b** — code correct, gated, and thirty times too slow; no gate asked cost.
- **07-22** — the coverage metric itself was wrong, overstating the dark surface ~2x.
- **07-22b** — the cost gate covered the two functions that blew up, not the class.
- **07-22d** — a feature's own gate tested the default, not the override that broke it.
- **07-22e** — the longest-standing finding closed, by measuring the real cost instead of
  fixing the plausible one; and the gate rewritten to guard the complexity class, not the
  symptom the bounded case already hid.

The through-line, eight audits in: gates must test the thing that actually runs, at the
scale it will actually reach. The cost gate that watched the shipped lattice could not see
the cube; the scaling gate can. Twice now — 07-21b and 07-22e — the lesson was that the
expensive property hides at a scale the default never touches, so the gate has to force that
scale. The standing UNACTIONED finding remains the concurrency split, though this window
showed it working when territory is clean (dungeon vs space) and when a directive settles
an overlap (props). The two ungated prototype subsystems (buildings, roads) are the next
thing to watch: both owe a gate at wiring time.
