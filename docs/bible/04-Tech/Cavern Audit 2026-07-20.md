# Cavern Audit — 2026-07-20

**Status:** REFERENCE. A full pass over the dungeon walk view and everything the
session touched, at Mac's request. Measured, not read: every claim below comes
from running the gates, the suites, the frame oracle, and sweeps over the live
modules.

Scope: `prototypes/layout-builder.html` (2,220), `prototypes/dungeonModules.js`,
`src/dungeon/*` (composite, dungeonNav, encounters, foes, navmesh, cavernShade,
cavernDay, cavernSurface, cavernField), `src/morph/drive.js`, and the surface
modules the dungeon now shares (`combatCore.js`, `encounterZones.js`).

See [[Cavern Integration Arc]] for the plan, [[Dungeon Combat Arc]] for the
history, and [[Dashboard]] for current status.

---

## Health

**Gates green.** lint / format / typecheck clean, build clean, **35/35 suites**
(up from 31 at the session's start: `cavern-field` added, and the encounters
suite rewritten around the arena).

**The frame oracle holds at zero.** `test-harness/cavern-frame.mjs` captures one
pinned frame — seed 42326501, biome 34, camera (0, 120), `?tod=0.45`, `?t=1000` —
as raw pixels. Against the reference taken *before any extraction*, HEAD differs
by **0 bytes of 518,400**, across four slices of the renderer moving into `src/`.

---

## What the session changed, and what proved it

| change | proof |
| --- | --- |
| The ledge ink's false bottom line | 211 of 892 ink calls landed in the bottom 14 rows; 0 after |
| Depth lattice world-fixed | floor pixels failing a one-quantum scroll: 15.5% and 13.3% → 0.0% |
| Dither removed | period-4 Bayer energy 93.9 → 63.8 |
| The world advances in seconds | camera-velocity CV under 4× CPU throttle: 0.564 → 0.039 |
| Sub-pixel blit | frames on which the world moves: 27% → 100%, at 0.79px |
| No void beyond the play space | backdrop coverage 34.7% → 0.4%, and the march got *faster*, 0.789 → 0.568 ms |
| The seal is an arena | zones escapable: 32 of 52 → **0 of 52** |
| The dungeon is reproducible | two boots on one seed: different anchors → identical |

---

## Defects found by this audit

**C1 — three dead constants in the prototype. Fixed.** `SEAM_S`, `SEAM_W` and
`QCH` were declared with no reader left: the first two went with the ground cell,
the third with the per-channel snap the band pipeline replaced. Removed.

**C2 — a justification comment in the wrong file. Fixed.** `QCH`'s "stays
declared for the tuner's reference" note had moved into `cavernSurface.js` with
slice 3 while the constant stayed in the prototype. A reason living in one file
for a thing in another is how a dead thing survives a sweep; the note now says
what actually happened.

**C3 — a fourth copy of `mulberry32`. Partly fixed.** The prototype defined its
own while already importing from `dungeonModules.js`, which exports one. It
imports it now. Repo-wide the primitive is still carried in ten places
(`starfarer/appearance`, `vessel/vessel`, `morphgen`, `portrait`, four editor
prototypes, `encounters`, `dungeonModules`) — a long-standing accepted pattern
that `encounters.js` documents in a comment ("the house seeded RNG"). **Not
fixed here**: consolidating it touches four `src/` trees and six prototypes, and
belongs in its own pass rather than at the end of a long one.

**D1 — the arc doc documented deleted code. Fixed.** [[Dungeon Combat Arc]]'s
"Phase B as built" still described `gateRects` and `pointInGates` as the seal.
That code was deleted on 2026-07-19 and replaced by the arena. The section now
records the supersession *and why* — both gate designs and how each failed —
rather than quietly swapping the description.

**D2 — the Dashboard's active-arc header was stale. Fixed.** It described door
gates as the seal and pointed Phase E at the [[Interior Scenes Arc]]; runtime
wiring is now its own [[Cavern Integration Arc]].

---

## Judged, no action

**The orphan export list is the import surface.** `WAVES_MIN/MAX`,
`SPAWN_MIN/MAX`, the five `*_CHANCE` dials, `makeShot`, `AGENT`,
`addNavObstacle`/`removeNavObstacle`/`syncNavObstacles`, `DAY_SEC` — every one is
either a tuning constant exported deliberately or a donor API kept whole. None
was created by this session's work.

**`BAYER4` stays declared and unread.** On the record since the dither came out:
it is the table both removed passes were built on, and the last removal of that
pass was reverted by Mac within a day.

**The gate machinery is gone, not parked.** `gateRects`, `pointInGates`,
`sealRects`, `sealLeaks`, `GATE_T`, `GATE_PAD` and the bake's `sealHalf`
measurement were deleted rather than left beside the arena. A dead seal next to a
live one is the twin that gets picked up by mistake.

---

## The lesson worth keeping

Three separate defects this session were **invisible to their own tests while the
board stayed green**, and each was found by measuring the thing rather than the
proxy:

1. The seal suite asserted that a gate rect spanned its **door's width** — which
   a door-derived seal always satisfies, *including when the door list misses an
   opening entirely*. 32 of 52 zones leaked under a green suite. It floods now
   and asserts there is no walkable route out.
2. The dungeon's non-reproducibility was invisible because nothing ever asked the
   same seed for the same dungeon twice. The oracle asked, and it answered no.
3. The cell's lit/dark faces never fired once — their gate needed `|along| >
   0.28` and the value maxes at 0.179 — through every contrast measurement I
   took. A luminance map of one frame showed it immediately.

The pattern: a test that pins the shape of the implementation passes forever. A
test that pins the property the player experiences — you cannot leave a sealed
room; the same seed is the same place; the picture did not move — fails when it
should.
