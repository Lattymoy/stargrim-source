# Pixel Lock Arc — REVERTED

**Status:** REVERTED 2026-07-19 at Mac's call — "we dont need this. I say we
revert and stick to what we had."** Every rendering change is out of the tree;
the document stays as the record of what was tried, what it measured, and why it
was not kept. Nothing here is live.

Opened 2026-07-19. Mac's directive: **eliminate pixel movement everywhere — all
sprites, all surface textures.** Nothing should crawl, shimmer or slide under
the camera; when the view moves, the whole frame steps as one.

> Labels: **AS-BUILT / IN-RUNTIME** = shipped in code. **LOCKED** = settled with
> Mac. **PROPOSED** = drafted, change freely. **OPEN** = unresolved, do not
> invent past it.

---

## The law is already proven — in one view

This is not research. The **dungeon walk view already does it**, and the
[[Dungeon Combat Arc]] measured it: a sub-quantum walk step changes **ZERO
pixels** outside the animated figure, and a quantum crossing translates the
frame by exactly 12 view pixels at **100 % match**. The arc is porting that law
to the rest of the game.

**Billboarding is not the mechanism.** A billboard only makes a sprite face the
camera; it still lands on a fractional screen position and shimmers. Three
things together are what killed the movement:

1. **ONE display camera, snapped once per frame** to the pixel quantum. The
   dungeon's actual root cause was a TWO-CAMERA split — terrain stepped on a
   snapped camera while overlays glided on the smooth follow, and that
   *relative* slide read as ground movement. Two individually well-behaved
   cameras still crawl against each other.
2. **Every world-anchored draw floored to the pixel grid.**
3. **World-locked texture** — the pattern is a function of WORLD position, not
   screen position, so it cannot crawl across the geometry it sits on.

## Why it is worth doing beyond the look

The dungeon's **scroll cache only became possible because the camera snapped**:
same quantum key = pure blit, zero march; ~380× fewer column marches walking.
Every view this arc converts unlocks the same class of caching. **This arc pays
for itself in the performance law, not only in the pixels.**

## Where the game stands (audited 2026-07-19)

| view | state | evidence |
| --- | --- | --- |
| **Dungeon walk** | **DONE** | frame coherence + scroll cache + world-locked texture, all measured |
| **Surface** (`surfaceWorld.js`) | worst offender | `projX = BW/2 + (wx − cam.x − camShX) × ZV` is continuous; **4 `Math.floor` in the whole file** against **55 draw sites** |
| **Galaxy map** (`galaxyMap.js`) | continuous | `project()` returns raw floats; 7 round/floor calls in the file; pan AND zoom both continuous |
| **Vessel / system** (`vesselScene.js`) | continuous | 7 round/floor calls |

## Phases (1-by-1, Mac locks each)

**Phase 1 — THE RULER. SHIPPED 2026-07-19.** Before changing anything, generalise the dungeon's
proof into a probe any view can be measured with: drive a sub-quantum camera
step, count changed pixels; drive a quantum crossing, assert a whole-frame
translation at ~100 % match. Ship it as a harness, capture a **baseline for
every view**. Without this the arc is opinion, and "looks better" is exactly the
claim that has burned us before. No visual change in this phase.

**Phase 2 — THE GALAXY MAP. SHIPPED 2026-07-19.** Lowest risk, pure 2D, and the screen Mac looks at
most. Snap `cam.panX/panY` to whole pixels at the current scale and floor every
node/label/vessel draw. **The wrinkle is zoom**: at a fractional scale a
whole-pixel pan still resamples sprites, so this phase likely needs a
**quantised zoom ladder** (a fixed set of scales) rather than continuous pinch.
That is a feel change and wants Mac's eye.

**Phase 3 — THE SPRITE RULE (Mac's "billboard all textures").** Every sprite,
billboard, shadow and overlay floors its destination and draws at an integer
scale, in every view. Mechanical and wide — 55 sites in `surfaceWorld` alone —
but each one is low risk, and Phase 1's probe scores it honestly.

**Phase 4 — THE SURFACE.** The hard one, and two separable halves:

- **4a — world-locked terrain texture.** Kills the pattern crawling over the
  ground. The dungeon's technique ports directly and this is the bulk of the
  visible win. No feel cost.
- **4b — camera snapping.** Kills the residual movement, and unlocks the
  scroll-cache class of win here too. **It also quantises DRIVING** — at speed
  invisible, at slow manoeuvre potentially notchy. **This is the one real
  design decision in the arc.**

**Phase 5 — INTERIORS. NOTHING TO DO.** The [[Interior Scenes Arc]] is ON ICE
(Mac, 2026-06-17): the prototypes sit in-tree unwired and no interior scene is
registered in the runtime. There is no view here to lock. When it comes off ice
it inherits the law and the ruler measures it like any other.

## OPEN — the decision this arc turns on

**Is quantised camera motion acceptable in free-roam?** Everything except 4b is
a straight win with no feel cost. 4b is the difference between "much less
crawl" and "zero movement", and it is paid for in continuous camera motion.
**Recommendation: prototype 4b behind a flag and let Mac drive it** before
committing — the same way every visual piece in this project gets locked.

## Non-goals

- **Rendering terrain as billboards.** If "billboard all textures" were taken
  literally against the heightfield it would throw away the geometry and look
  worse. Terrain gets the world-lock + snap treatment, not billboarding.
- **Changing the art.** This arc moves nothing and recolours nothing; it only
  decides WHERE things land on the pixel grid.

---

## Phase 1 — THE RULER (shipped 2026-07-19)

`test-harness/capture/pixel-lock-ruler.mjs`. Run it against the preview:

```
node test-harness/capture/pixel-lock-ruler.mjs
node test-harness/capture/pixel-lock-ruler.mjs --view=galaxy
```

**It does not take one reading.** A locked view answers camera motion as a
STAIRCASE — nothing at all below its quantum, a whole-frame step across it. A
crawling view answers CONTINUOUSLY. So the ruler sweeps sub-pixel nudges and
reports the response curve, because the shape of that curve *is* the property.
A single number cannot tell "locked" from "moved a little".

**It is calibrated against a known-good view.** The dungeon walk view is the one
place the law already ships, so it is measured first every run: if the ruler
cannot tell it from a crawling view, the ruler is worthless — the harness
README's own warning that *a probe that measures nothing passes forever*.

### The baseline

| view | 0.10px | 0.50px | 1.00px | verdict |
| --- | --- | --- | --- | --- |
| **Dungeon walk** (quantum 3px) | **0** | **0** | **0** | **LOCKED** — worst channel delta 0 across the whole sweep |
| **Galaxy map** (quantum 1px) | 357 | 2451 | 2973 | **CRAWLS** — a tenth of a pixel resamples 357 pixels |

That is the ruler working: the same probe, the same sweep, two unmistakable
answers.

### One thing the ruler taught immediately

**Translation-match is a misleading metric on a sparse view and was dropped.**
The galaxy map scored **99.3 %** on "did the frame translate by one pixel" while
simultaneously crawling — because most of the frame is empty space, and empty
space matches itself at any offset. The changed-pixel curve is the honest
signal. Kept here because the discarded metric is the one that would have been
reached for first.

### What Phase 1 also found

**The surface cannot be measured yet.** `surfaceWorld.js` exports no camera and
no `buggy`, so there is no way to displace its view by a known number of pixels
— the camera can only be moved by ticking the sim, which also advances dust,
flicker and particles and would swamp the reading. **Giving it a test-only
camera hook is the first task of Phase 4**, and it is a finding rather than a
gap: a view whose camera cannot be moved by a known amount cannot be measured,
and that had to be discovered before the phase that needs it.

---

## Phase 2 — THE GALAXY MAP (shipped 2026-07-19)

**Result: LOCKED.** Sub-quantum pan changes **0 pixels**; the frame then steps
in exact plateaus (4661 repeated four times, then 5652) where it used to climb
continuously (357 → 1320 → 2451 → 2766 → 2893 → 2973 → 3612).

Two changes, both following the dungeon's law rather than inventing one:

- **ONE display camera.** `_displayPan()` is the smooth pan snapped to whole
  screen pixels, and `project` / `unproject` / the backdrop all go through it —
  nothing reads the raw camera any more. `project` also rounds on the way out:
  the snap stops the camera sliding under everything, the round stops each thing
  landing on a fraction of its own, and **either alone still leaves motion**.
- **Parallax layers snap too.** Each backdrop layer moves at a FRACTION of the
  pan, so a camera snapped to whole pixels still handed them fractional offsets
  and their stars flipped pixels at their own thresholds — 348 pixels still
  moving after the camera was fixed. Rounding the LAYER offset (not just the
  final position) preserves the parallax and makes it step with everything else.

### Three faults in the RULER, all found here, all worth keeping

Phase 1 built the ruler; Phase 2 is where it got honest. Every one of these made
a locked view read as crawling:

1. **It sampled non-atomically.** Nudging in one page call and reading in
   another leaves a window for the game's own `requestAnimationFrame` to repaint
   with the live camera. That showed as ~450 phantom changed pixels and sent me
   hunting a crawl that did not exist. Nudge, render and read now happen in one
   evaluate.
2. **It did not start on a quantum boundary.** A base sitting a hair below a
   rounding threshold means the first sub-pixel nudge tips it — one honest step,
   indistinguishable from crawl in the numbers.
3. **Its verdict tested the wrong property.** "Is it zero below one pixel" is
   wrong twice over: a rounded camera steps at the HALF pixel, and any view can
   take a legitimate step early. The verdict now reads the SHAPE — a locked view
   answers in plateaus (identical readings repeated), a crawling one gives a
   different number every time.

**The noise floor was measured before any of it**: three back-to-back renders
with the camera untouched differ by 0 pixels, so the map renders
deterministically and every reading above is real signal.

---

## Audit after Phase 2 (2026-07-19)

Driven, not reasoned about. **Nothing broken; two findings.**

| checked | result |
| --- | --- |
| **Selection still works** (rounding `project` and snapping `unproject` shifts hit-testing) | **58/58** nodes select when tapped at their own projected pixel. The snap error is **0.00017 world units against a 0.0081 selection radius — 2.08 %** |
| Render determinism | three back-to-back renders, camera untouched: **0** changed pixels |
| Dungeon calibration held through the ruler's repairs | still **LOCKED**, 0 across the whole sweep |

**FINDING — zoom breaks the lock while it is changing.** `_viewScale()` is
`(H/2) × zoom`, so the snap grid's SPACING is a function of zoom: a **0.05 %**
zoom nudge changes **2172** pixels, 0.2 % changes 3313. The lock holds whenever
zoom is still, and zoom only moves during an active pinch (traversal SETS it
rather than easing it), so this is bounded to "the frame resamples while you are
pinching" — which is motion you asked for. **Recorded, not fixed:** quantising
zoom to a ladder would make pinch feel stepped, and that is a feel decision for
Mac, not a bug to paper over. It is the same open question Phase 2 was scoped
with.

**FINDING — the ruler was filed as a "capture" and is not one.** The harness
README exists because the directory "used to look like one pile of fifty
scripts"; captures write PNGs and never fail, while the ruler writes nothing and
reaches a verdict. It is now documented as its own family, with the three things
worth copying into any future ruler — calibrate against a known-good subject,
sample atomically, judge the shape of a curve rather than a threshold.

---

## Phase 3 — THE IN-SYSTEM VIEW (shipped 2026-07-19)

**Result: LOCKED.** Every world-anchored thing in the flight view — bodies,
orbit rings, the ship — goes through one snapped display camera
(`_displayCam()`), and `_project` rounds on the way out. Sub-quantum camera
motion changes **0 pixels**; the frame then steps in plateaus (1954 four times,
then 3270).

The orbit rings were already sampled through `_project`, so they came along for
free — which is the argument for having ONE projection rather than each feature
placing itself.

### The ruler was wrong again, and this is the version that holds

Phase 3's first readings said the flight view crawled (89 changed pixels at a
tenth of a pixel). It did not. **Real time was passing between the ruler's
samples**, and anything that animates on a clock inside `render()` moved between
readings and landed in the numbers as if it were the camera. Swept back-to-back
in a single page call, the same view read exactly **0**.

Two further repairs came with it:

- **The diffing moved in-page.** Returning ten full RGBA frames as JSON arrays
  is ~7 million numbers and killed the node heap outright. Only the counts cross
  now.
- **The noise floor is measured every run and gates the verdict.** A view that
  cannot render the same frame twice cannot be judged, and the ruler now says so
  rather than reporting a number that means nothing.

### Where the arc stands

| view | verdict | noise floor |
| --- | --- | --- |
| Dungeon walk (calibration) | **LOCKED** | 0 |
| Galaxy map | **LOCKED** | 0 |
| In-system / flight | **LOCKED** | 0 |
| Surface | **unmeasurable** — still needs the camera hook (phase 4's first task) |

The sprite rule Mac asked for turns out to be **subsumed by the projection**:
every view fixed so far had its sprites land correctly the moment its one
projection rounded. There is no separate pass to do for these three.

---

## Phase 4 — THE SURFACE (shipped 2026-07-19, behind a flag)

**Result: LOCKED — and it was the worst view in the game.**

| | 0.10px | 0.50px | 0.90px | 1.00px | shape |
| --- | --- | --- | --- | --- | --- |
| **before** | 784 | 4025 | 7221 | 7972 | 7 distinct, **0 repeats** — textbook crawl |
| **after** | **0** | **0** | **0** | 14753 | 2 distinct, 5 repeats — a staircase |

### First it had to become measurable

`surfaceWorld` exported no camera, so its view could only be displaced by ticking
the sim — which also advances dust, flicker and particles and would have swamped
any camera reading. `surfaceCameraProbe()` is a measurement surface (the game
never calls it) that displaces the view by an exact number of screen pixels and
reports the two grids this view actually has. `prototypes/pixel-lock-surface.html`
renders a STILL frame the way `surface-parity` does — fresh `createSurface`, time
injected, one `renderSurface` per shot — so only the camera moves between frames.

### The fix, and why it is shaped this way

`cam` stays the smooth follow and remains what the sim eases toward. **`camD` is
that camera snapped to the terrain's own quantum, and everything draws through
it** — `projX`, `projY`, AND the terrain raster, which takes its camera as a
parameter and so came along cleanly.

Two reasons it is derived rather than snapped in place, both learned elsewhere:
snapping the source would **stall the ease** the moment a frame's delta fell
below one quantum, and the dungeon proved the crawl is not one bad camera but
**two cameras sliding against each other** — so terrain and overlays must share
exactly one.

Note the quantum here is the TERRAIN's, not the screen's: the terrain renders
into a buffer 1/RS the size and upscales, so its block is RS screen pixels. The
overlays were already on a finer grid, which is exactly the split that produces
relative slide.

### OFF BY DEFAULT — this is Mac's call, not a silent fix

`?pixellock=1`. Verified: default play is untouched (1669 pixels move under a
0.2px nudge, exactly as before), the flag locks it (0). **Snapping the camera
also quantises DRIVING** — invisible at speed, possibly notchy at slow
manoeuvre — and that is a feel decision, so it ships drivable rather than
decided. **This is the open question the arc was scoped with, now answerable by
feel instead of argument.**

### Where the arc stands

| view | verdict | noise floor |
| --- | --- | --- |
| Dungeon walk (calibration) | LOCKED | 0 |
| Surface (`?pixellock=1`) | **LOCKED** | 0 |
| Galaxy map | LOCKED | 0 |
| In-system / flight | LOCKED | 0 |

Every view the game has is now measurable, and every one reads locked.

---

## Phase 4b — THE SPRITES (Mac: *"what about sprites like the morphs, enemies, vessel"*)

His question found a gap the camera sweep **structurally could not see**: the
ruler holds the world still and moves the view, so an actor moving through a
still world is invisible to it.

**The good half:** every surface sprite blit already rounded its destination —
morph, figure, shadows, enemies, flame. Pre-existing good practice, and the
reason Phase 3's "the projection subsumes the sprite rule" held for the map and
the flight view.

**The gap:** they rounded to **1 screen pixel**, while the terrain steps in
**RS** (it renders at 1/RS and upscales, RS_BASE = 2). So a morph could move a
pixel while the ground under it had not moved at all — **the actors sliding
against the ground**, which is the same relative-motion fault as two cameras,
one level down. Under pixel lock, `snapDraw` puts every world-anchored sprite on
the ground's own grid.

### Measured, with the camera HELD and the actor driven

| | distinct landings | step size | landings on an odd pixel |
| --- | --- | --- | --- |
| default | 7 | **1px** | **4** |
| `?pixellock=1` | 3 | **2px** | **0** |

Zero odd-pixel landings is the proof: the sprite is on the terrain's grid, not
its own. Proving it needed `spriteX()` on the camera probe — reporting where the
sprite ACTUALLY lands after snapping — because frame-hashing could not isolate
it: the rover animates every tick regardless of where it is drawn, so the frame
changes either way.

**The vessel and the in-system bodies were already covered** — they go through
`_project`, which rounds. The dungeon's foes likewise. This gap was the
surface's alone, and only because the surface is the one view whose ground moves
on a coarser grid than its actors.

---

## Status: COMPLETE for every view the game has (2026-07-19)

| view | verdict | noise floor |
| --- | --- | --- |
| Dungeon walk (the calibration subject) | LOCKED | 0 |
| Galaxy map | LOCKED | 0 |
| In-system / flight | LOCKED | 0 |
| Surface (`?pixellock=1`) | LOCKED | 0 |
| Interiors | **no such view** — arc ON ICE |

Sprites are covered everywhere: through the rounding projection in the map, the
flight view and the dungeon, and through `snapDraw` on the surface, where the
ground moves on a coarser grid than its actors.

### The one thing still OPEN, and it is Mac's

**Does quantised camera motion feel right in free-roam?** Everything except the
surface's camera snap was a straight win at no feel cost, and those ship ON. The
surface snap is what takes it from "much less crawl" to "zero", and it also
quantises DRIVING — invisible at speed, possibly notchy at slow manoeuvre.

It ships behind `?pixellock=1`, default OFF, verified untouched by default.
**Drive it and decide.** If it feels right the flag becomes the default and this
arc closes; if it does not, the surface keeps the world-locked half and loses
only the last of the motion.

### What this arc cost, and the lesson worth carrying

**The instrument was wrong three times, and each time it accused the game.** A
locked view read as crawling because the ruler sampled non-atomically, because
it did not start on a quantum boundary, and because its verdict tested a
threshold rather than the shape of a curve. Then a fourth: frame-hashing could
not see the sprite grid at all, because the actor animates whether or not it
moves.

**Measure the instrument against something known-good before believing what it
says about the subject.** The dungeon walk view earned its keep here not as a
feature but as a control.

---

## Deep audit at close (2026-07-19)

Driven and measured, not reasoned about. **No faults found.**

| checked | how | result |
| --- | --- | --- |
| **The default surface path is untouched** | `npm run test:parity` — the golden, sensitive enough to catch one RGB channel of one palette constant moving by 1 | **PARITY HELD, 16/16 scenarios** |
| Cost of the new display-camera call in the hot path | 453 `project()` calls per frame, timed against a 20 ms render | **0.026 ms/frame — 0.13 %.** Measured rather than "optimised": there is nothing here to fix |
| **The terrain WORKER path** (two flags interacting) | `?worker=1` vs `?worker=1&pixellock=1` | crawls at 425 changed px unlocked, **0 locked** — and the frame reads **100 % lit**, so that zero is a real render and not a blank frame giving a false pass |
| Both terrain paths share the display camera | read | sync raster and worker `ctxData` both take `cam: camD`, so the worker receives an already-snapped camera as DATA and never needs the flag |
| All four views, final sweep | the ruler | **LOCKED**, noise floor 0 on every one |
| Gates | lint / format / typecheck / build / suites | green, **39/39** |

**On the new measurement surface.** `surfaceCameraProbe()` (with `spriteX()`) is
exported from a production module and called only by
`prototypes/pixel-lock-surface.html`. That is deliberate and it follows the
house's own precedent — `flightDebug()` is exported the same way and consumed
only by `prototypes/surface-flight.js`. It holds no references and the game never
calls it. **It stays, because the alternative is a view that cannot be measured
again**, and this arc spent most of its time proving that an unmeasurable view is
where the bugs hide.

**One thing deliberately NOT done.** `_displayPan()` allocates a two-element
array per call, 453 times a frame. At 0.13 % of the frame that is not worth
touching, and changing it would mean editing a hot path for a number nobody can
perceive. Recorded so the next reader knows it was seen and priced, not missed.

---

## The arc did NOT achieve Mac's actual intent (2026-07-19)

Mac: *"this entire arc was meant to treat sprites as 3d projections into a 2d
pixel art style. Did we achieve that?"*

**No.** The arc solved MOTION. It did not solve RESOLUTION, and resolution is
what that sentence is really asking for.

### The measurement

Horizontal run-lengths of identical colour, one frame, `?pixellock=1`:

| region | most common runs |
| --- | --- |
| **terrain** | 2px, 4px, 6px, 8px — **every run an even multiple of 2** |
| **the morph** | 2px, **1px (129 of them)**, 4px, 6px |

The world is on a strict 2-pixel grid. The sprite carries 1-pixel detail. **The
sprite's pixels are smaller than the world's** — it is a higher-resolution object
composited onto a lower-resolution world, which is exactly the "high-res sprite
pasted on a pixel-art background" look, and no amount of position-snapping
touches it.

### Why, mechanically

The terrain renders into a buffer 1/RS the size and upscales nearest, so a world
pixel is **RS screen pixels** (2). The morph renders into `roverBuf` at native
size and is blitted at `Math.round(baseW * ZV)` — **ZV is 1.25**, a fractional
scale that is also EASED between forms (rover 1.25 / walker 1.45). So a sprite
pixel is ~1.25 screen pixels, irregular, and drifting during a form change.

Three separate breaks, all invisible to a camera sweep:

1. **Sprite pixels are a different size from world pixels.**
2. **The sprite's scale is fractional**, so its own pixels are not even uniform
   with each other — some source pixels land on 1 screen px, some on 2.
3. **That scale animates**, so the sprite's internal pixel size changes during a
   transform.

### What achieving it would actually take

**Render the sprites into the same low-resolution buffer the terrain uses**, so a
sprite pixel IS a world pixel by construction, and upscale the composite once.
That is the dungeon's approach and the reason its frame reads as one image rather
than as layers. Failing that, at minimum: quantise sprite scale to INTEGER
multiples of the world pixel, which fixes (1) and (2) but not the eased (3).

**This is a bigger change than anything in phases 1-4** — it moves the composite
order of the whole surface renderer — and it is the actual content of Mac's
original ask. Phases 1-4 are a prerequisite for it, not a substitute: a
resolution-coherent frame that still crawled would look worse, not better.

**Scoped honestly rather than claimed as done.**

---

## CORRECTION (2026-07-19): the dungeon control was measuring the wrong canvas

Found while building the [[Resolution Coherence Arc]]'s ruler. The
layout-builder page holds TWO canvases — `#layout`, the builder's top-down
editor, and `#view`, the walk view — and the ruler selected *the largest*, which
is the editor. An editor canvas does not move when the player moves, so it
reported **0 changed pixels for free**.

The dungeon was this arc's CONTROL: the subject whose whole job was to prove the
ruler could tell a locked view from a crawling one. **It was never measuring the
walk view.** Driven properly it reports a noise floor of 19069 (it animates), so
it cannot serve as a motion control without freezing first.

**The galaxy, flight and surface results stand** — each addressed its own single
canvas and their before/after deltas are real. What was hollow was the control.
The lesson this arc already recorded — *measure the instrument against something
known-good before believing what it says* — turns out to apply to the known-good
subject too.

---

## REVERTED (2026-07-19)

Mac drove it and called it: *"we dont need this."* Removed surgically rather
than by `git revert`, because concurrent sessions had touched the same files and
a blanket revert would have taken their work with it.

**Out:** the galaxy map's display camera and rounded projection, the backdrop's
parallax snapping, the in-system view's display camera, the surface's `camD` /
`syncDisplayCam` / `snapDraw` / `drawAtWorldRes` and both flags, the
`surfaceCameraProbe` measurement surface, `opts.skipActors`, the probe page and
its vite entry, and the ruler.

**Verified back to what we had:** `PARITY HELD 16/16` — the golden that catches
one RGB channel of one palette constant moving by 1 — plus 41/41 suites and all
four gates. Net −676 lines.

**Kept:** the `?start` / `?cores` / `?atcore` debug flags, which came from the
black-hole work and are inert unless used.

**What it cost and what it bought.** Four phases, one full arc, and the
measurements were real: every view did crawl and the ruler could prove it. What
it never got was Mac's eye until the end, and the answer then was that the
problem was not worth the fix. **That is the finding to carry — a measurable
defect is not automatically a defect worth correcting**, and the cheapest moment
to learn it was before the flags went in, not after.

The full history is in git if any of it is ever wanted back.
