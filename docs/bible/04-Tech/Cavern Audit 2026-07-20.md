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

## Second pass — after slice 5 (the march)

**Health unchanged.** Gates green, **38/38 suites**, and the frame oracle still
at **0 bytes** with the march itself now living in `src/dungeon/cavernTerrain.js`.
Five extraction slices, none of which moved a pixel.

**C4 — a dead constant, and a comment I wrote to excuse it. Fixed.** `INK = 0.2`
described an older ledge-ink design and nothing read it — not the prototype, not
the terrain module, whose `inkRow` carries bare literals. Worse, when slice 5
moved past it I labelled it "kept for the tuner's reference", which was not true
of any tuner. **This is C2 again, one slice later, written by the same hand that
had just recorded C2.** The fix is the honest one: `INK` is gone, and the ink's
real numbers are named where the ink is (`INK_KEEP`, `INK_FLOOR`, `INK_FLOOR_B`
in `cavernTerrain.js`) with no value changed.

The pattern is worth naming because it is cheap to repeat: when a slice moves
code past a constant it does not use, the constant looks *deliberate* — it
survived a refactor — and the easiest thing to write is a comment explaining why
it stayed. That comment is what makes it permanent. A constant with no reader
should be deleted or made real in the same commit that notices it.

**C5 — `SHADE_BANDS` and `BAND_SCALE` export with no reader. Judged, documented.**
The walk view stopped needing them when the pipeline moved. They stay exported as
the pipeline's import surface, now with a line in the code saying so: the band
count is the first dial a scene or a tuner reaches for and should not be
re-derived. Unlike C4, the reason is real.

---

## Third pass — 2026-07-21, after Phase 0 closed and Phase A landed

**Health.** Gates green, **52/52 suites** (31 at the session's start). All four
instruments hold: the frame oracle at 0 bytes on both exact frames with bodies at
their control, the CavernScene smoke test rendering a cavern from a layout alone,
and the sim's behavioural test (the speed curve and a husk dying to a string that
swings itself).

**C6 — three constants with two homes. Fixed.** `MOUTH_H`, `LIB_SEED` and `FLOOR`
were each declared in two files that both had to agree, with nothing making them.
This is the exact shape of the bug Mac hit the same day: the sinkhole's entry
radius was a fixed 26 while the renderer drew the hole from the mouth's width, so
a 130-unit mouth accepted you only within the middle 47% of what you were
standing in. Each now has one home &mdash; `MOUTH_H` with the aperture it sizes,
`LIB_SEED` with the pool it seeds, `FLOOR` with the room library &mdash; and
`HOLE_FRAC` is shared between the renderer and `atMouth`.

**C7 — a test that asserted a number against itself. Replaced.** The entry-radius
assertion recomputed `w * 0.5 * HOLE_FRAC` and compared: change both sides and it
still passes. What would have caught the real bug is a check that SPANS the two
files, so the suite now reads `surfaceWorld` and asserts its ellipse is scaled by
the same constant `atMouth` uses, and that it carries no copy of that number.
Verified by putting the literal back: it fails, by name.

**C8 — nine dead declarations in the prototype. Removed, and guarded.** `CAM_TAU`,
`GAP`, `JINK`, `JINK_PATTERN`, `TYPE_NAME`, `TYPE_TREAT`, `_tintCol`, `gateFade`,
`overlapInst`, `portIdx`, `shadeRGB` &mdash; every one left behind by an
extraction. **eslint runs on `src/` only**, so nothing was watching the file that
nine modules have been pulled out of, and two duplicates had already reached main
and killed the page at load (`hexRGB`, `CAM_BACK`).
`test-harness/tests/prototype-hygiene.test.mjs` now gives it the check eslint
would have: no declaration without a reader, nothing both imported and declared,
and no orphaned assignment left by a half-removed declaration &mdash; which is
how my own cleanup broke the page mid-audit, and is why that third assertion
exists. All three failure modes verified by reintroducing them.

**D3 — the arc doc described work that had shipped. Fixed.** It still listed the
projection, the overlays, `drawPlayer` and the sim as "still to move" four
commits after they moved, and said nothing of Phase A. It now carries a Phase A
as-built section.

---

## Fourth pass — 2026-07-21, after the pace change and the sinkhole work

**Health.** Gates green, **56/56 suites**, all four instruments holding.

**C9 — Phase B was wired at both ends and joined in the middle by nothing.
Fixed.** `caveTransition.js` existed, the Runtime had its `effect: 'cave'` branch,
the surface had its `caveContext` — and entry still requested `effect: 'descent'`.
The cause is worth recording: that edit lived in a script whose *later* assertion
failed, so the whole script aborted and wrote nothing, and I redid only the half I
had noticed was missing. **Nothing failed. Every gate was green.** The transition
simply did not run.

Found by writing the test the module never had. `cave-transition.test.mjs` checks
the beat's arithmetic headlessly (it starts, advances on the clock it is handed,
finishes exactly once) and then the JOIN: every effect the surface requests must
be one the Runtime actually branches on. That assertion failed on its first run
and named the effect.

**C10 — an assertion that passes over nothing, again. Fixed twice over.** The
"renderer carries no copy of that number" check is NEGATIVE, so an empty slice
satisfies it. Guarding the slice was not enough: `indexOf('function
renderCaveMouths')` is a PREFIX match and still found `renderCaveMouthsX`, so the
first version of the guard did not fire when the rename it was written for was
reintroduced. The anchor is exact now, and the guard was verified by renaming the
function for real.

**C11 — three speculative exports. One removed, two made real.**
`setCaveDestination` was API for a sequence that does not happen: the Runtime
renders the destination's first frame *before* starting the beat, so there was
never a later moment to hand one over. `caveProgress` and `CAVE_TIMING` were
"for tests and tuning" with no test using them — the new suite uses both, which
is the difference between an interface and a wish.

**D4 — the arc doc had no Phase B, and Phase A's entry section described the rule
Mac replaced.** Both updated.

---

## Fifth pass — 2026-07-21, the arc complete

**Health.** 65/65 suites, build green, all four instruments holding. `check` was
RED on arrival and not from this work: `cavernBodies.js` was committed
unformatted by a parallel session's `97a8e272`, so `format:check` failed for
everyone. Whitespace only (one `drawImage` re-joined onto a line), fixed rather
than left blocking the gate.

**C12 — four orphaned exports, treated two ways.** `FOOT_DEADZONE` and
`FOOT_GAIT_EASE` are internal arithmetic inside `driveFoot`; nothing outside can
use them, and an export nobody reads is a promise of an interface that does not
exist — un-exported. `PAIR_REACH` and `DIST_FALLOFF` are genuine placement dials
a harness should share, so the suite now ASSERTS them: the search reaches past
the shortest tunnel worth digging, and the distance falloff is exactly half at
`DIST_FALLOFF` by construction. **The difference is whether the reason is real.**

**C13 — a negative assertion over an unguarded slice, the third this arc.**
`cave-entry`'s "the world does not transition itself" is satisfied by an empty
string, so a rename of `enteredMouth` would have turned it into an assertion
about nothing. Guarded, and verified by renaming the function: five checks fail.

**REPORTED, NOT FIXED:** `wreck-render.test.mjs` has the same unguarded pattern
over a `draw` slice. It is not this arc's, and changing what someone else's test
verifies is not a courtesy in the way reformatting is.

**D5 — the arc doc had no Phase C or D and was still marked OPEN.** Both written
up, the arc marked COMPLETE with a phase table, and a "1 to 1 with the surface"
section added, since "the same" turned out to mean the same MODULE four separate
times.

---

## Sixth pass — 2026-07-21, after the twelve parity items

**Health.** 72/72 suites, gates green, all four instruments holding.

**C14 — the extraction that reintroduced the drift it was meant to remove.**
`combatDrops.js` was written to give the surface and the cavern ONE sweep. It
shipped with `VAC_DUR` 0.55 and `VAC_EASE` 1.7 against the surface's live 0.6 and
1.6 — I invented three numbers while copying four. Worse, the surface never
switched to the shared stepper: `updateDrops` was extracted and then not called,
so the surface kept its own inline loop and the two ran at different durations.
The module now carries the surface's actual values and the surface imports them,
so there is one duration; the deeper fix (the surface calling `updateDrops`) is
flagged, not done, because its loop is entangled with `bankDrop` and the draw.
This is the sharpest instance yet of the arc's recurring bug: a SECOND copy of a
derivable fact, created by the very commit meant to prevent it.

**C15 — five orphaned exports, un-exported.** `DROP_GRAVITY`, `FLOAT_LIFE`,
`FLOAT_RISE`, `FLOAT_FADE`, `DMG_COLOUR` are internal to their own modules —
constants only their own functions read. `HURT_COLOUR` and `CRIT_COLOUR` stay
exported because the sim names them. The distinction is the same as always: an
export nobody reads is a promise of an interface that does not exist.

**D6 — the parity section listed three items; there were twelve.** It predated
loot, death, shake, floaters, the ring, the weapon pose, audio and the menus.
Rewritten to the full list, with the arena bug named and the one thing that is
NOT parity — the untested end-to-end loop — stated plainly.

**Still open, and not mine:** `wreck-render.test.mjs` carries an unguarded
negative-over-slice assertion (a `draw` slice with no length check), and three
times this session a shared gate was left red on main by a parallel session
(unformatted `cavernBodies`, a readonly-array typecheck, an untyped options bag).
Each was a one-line fix taken so the gate carried information again.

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
