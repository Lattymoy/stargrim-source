# Codebase Audit — 2026-07-21 (second pass)

**Status:** REFERENCE. Fourth whole-repo audit, scoped against the 57 commits since
[[Codebase Audit 2026-07-21]] earlier the same day. Every figure measured.

```
src modules   154        src lines   63,921
bible docs     67        gates            63
wikilinks   1,061 (0 unresolved)
```

---

## 1. The headline is mine: a constant, recomputed every frame

The zone-separation work shipped hours earlier put two pure placement functions in the
per-frame path and never measured them. `depositsNear` runs **every frame from two call
sites**; `zonesNear` from three.

Measured, before any fix:

| call | before the separation work | after |
| --- | --- | --- |
| `depositsNear` reach 1 | 29 µs | **1,585 µs** |
| `depositsNear` reach 2 | 0.7 µs | **3,922 µs** |
| `zonesNear` reach 3 (render) | 2.5 µs | 20.8 µs |
| `zonesNear` reach 8 (confine) | 13.8 µs | 109 µs |

The seam nudge searches up to six passes × 25 zone lookups per cell, then a peer scan
that recurses into nine neighbours doing the same. The zone clamp costs eight
neighbour-centre evaluations per zone. Both are correct, both are pure, and together they
were spending **about a third of a 60fps frame recomputing an answer that cannot change
within a surface**.

**FIXED** by caching both per cell, which is what the standing rule already says: cache
static geometry, rebuild only when the inputs change.

```
depositsNear reach 2   3,922 µs -> 28 µs      (140x)
zonesNear reach 8        109 µs -> 22 µs      (5x)
```

Output byte-identical: same seam counts across three seeds, zero overlaps of either kind.

**And the cache had to be wired to something.** The first version keyed on `seed:zoneCell`
as its invalidation, which looked reasonable and was worthless: `surfaceWorld`'s `SEED` is
a **constant**, so the key never changes, no entry is ever dropped, and the map grows for
every cell the player drives past across every surface in a session. `clearZoneCaches()`
is now called on surface change beside `zoneWalkCache.clear()`, which is where the
existing convention already lived.

The lesson is narrower than "measure performance". It is that **a placement function is
not obviously in the frame path**, and the two here were reached through helpers named
after what they return rather than when they run.

---

## 2. A rename left two gates pointing at a file that had moved

`src/morph/rover.js` was split and `roverCore.js` now holds the geometry. Two gates still
read the old path:

- `morph-attack.test.mjs` — threw outright: *ATK_TRACKS not found in rover.js*. **FIXED**,
  137 assertions green.
- `morph-bake.test.mjs` — a real behavioural failure, not a path miss (below).

Both were **red on main** and had been through several landings. `npm test` reports them,
so this was visible; it was not acted on.

## 3. An open failure that is not mine to fix

`morph-bake.test.mjs`: *"a supported live walk resolves geometry and pixels from the same
cached frame"*. The atlas cell for `walk` frame 0/3 and the omni cell for
`walk-greatsword` 3/3 resolve to different rows:

```
walk { x: 288, y: 168, w: 96, h: 84 }
omni { x: 288, y: 252, w: 96, h: 84 }
```

Same column, **84px apart vertically — exactly one cell height**. That is an off-by-one
row in the plan lookup, not a coordinate system disagreement. Left for the session that
owns the bake work; recorded here so it is a known open failure rather than background
noise in the suite.

---

## 4. Coverage and the monolith, tracked

```
ungated   53 of 154 modules, 26,822 of 63,964 lines (42%)
```

Up from 34% at the last audit. The denominator grew — nine new modules — and the gates did
not follow them.

`surfaceWorld.js` is **7,027 lines**, past 7k, and still 1.5× the next largest. It has now
held the user-visible fault in all four audits.

---

## 5. What held

Bible hygiene, gated at the last audit, is holding: **1,061 wikilinks, zero unresolved**,
64 of 64 non-index docs carrying a canonical status, `bible.test.mjs` green. The 106 file
citations pointing at nothing are unchanged in count and composition — still dominated by
docs correctly recording deletions.

---

## 6. What the four audits say together

- **07-19** — assertions that never ran against what they forbade.
- **07-20** — a layer with no assertions at all.
- **07-21 (first)** — a feature whose gates were green while every beat of it was inert.
- **07-21 (second)** — code that was **correct, gated, and thirty times too slow**, because
  nothing asserts cost.

The progression has run out of correctness room and moved into the next axis. Every gate
in this repo answers "is it right". None answers "is it affordable", and the two changes
here passed 62 suites and a parity golden while eating a third of the frame. A performance
budget is the obvious next gate, and it is the first one that would need a number from Mac
rather than from the code.
