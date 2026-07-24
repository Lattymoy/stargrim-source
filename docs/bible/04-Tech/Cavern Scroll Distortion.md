# Cavern Scroll Distortion

**Status:** PARTLY FIXED 2026-07-24. Mac reports it persists, and has now said it happens ON VERTICAL MOVEMENT. Two separate defects, found in order: the uneven
buffer upscale (integer presentation), then the real "shaving" -- **aliased
vertical brick joints on the wall face**, cracked by Mac's own screenshot after
seven wrong hypotheses of mine.

Mac, 2026-07-23: *"In the cavern, when moving, there's this distortion effect of
the left and right side of the character. Almost like the terrain is loading
with movement."*

## Reproduced and quantified

A camera pan must be a RIGID TRANSLATION: frame B should equal frame A shifted
by the camera delta, and every pixel that fails that test is the artifact.
Measured in the real game at `?cavern=7`, viewport 390x700, dpr 2:

| pair | residual after best-fit integer shift |
|---|---|
| stationary | 88 px (0.01%) -- the scene is still when you are |
| moving | large, but see the correction below |

**The first moving figure (43.04%) is RETIRED and should not be quoted.** The
search window for the best-fit shift saturated at its own limit, so it was
measuring a bad alignment rather than the artifact. Re-measured with a window
wide enough never to saturate, the honest before/after is **4.96% -> 2.60%**
(see the fix below). The bug was real and the stationary/moving contrast held;
only the magnitude was wrong.

The probe is `tools/cavern-scroll-probe.mjs`.

## Ruled out, by measurement

- **The fractional sub-pixel slide** (`offX`/`offY` in cavernTerrain). Rounding
  both to whole pixels produced **byte-identical frames** in a controlled A/B
  (33,869 px residual either way) -- Chrome already snaps the destination rect,
  so the fraction never reached the rasteriser. The change was reverted rather
  than shipped with a comment claiming a result it did not produce.
- **The terrain column cache / march.** In the 270x480 harness at dpr 1 the
  terrain body (rows 40-319) scored **0.0%** residual: it scrolls rigidly there.
  Reproducing the artifact needed the real viewport and dpr 2, so whatever this
  is, it is scale-dependent.

## THE CAUSE (confirmed by measurement)

The terrain's pixel grid is **perfect in buffer space** -- one lo pixel is
exactly `PIX` = 3 buffer pixels, and the scroll is rigid there (the dpr-1
harness measured 0.0% residual over the terrain body). The artifact is
introduced *after* the scene draws, by the display architecture:

`Runtime.resize()` sizes the canvas BACKING STORE to a fixed
`VIRTUAL_H = 568` and then lets **CSS stretch it to the viewport**
(`canvas.style.height = vh + 'px'`), with `image-rendering: pixelated`.

At 390x700 with dpr 2 the canvas is 1400 device pixels tall and the buffer is
568, so the browser scales by **1400 / 568 = 2.4648 device px per buffer px** --
not a whole number. One lo block therefore wants 3 x 2.4648 = **7.39 device
pixels**, and nearest-neighbour has to give some blocks 7 and others 8.

Measured on a live frame, run lengths across the terrain:

| block width | count |
|---|---|
| **7 px** | 1,427 |
| **8 px** | 865 |
| 14 px | 105 |
| 15 px | 652 |

Two widths where an integral scale would produce one. **As the world scrolls,
the phase moves, so a block that was 7 device pixels becomes 8 and back** --
the pixel grid breathes. That is the distortion, and it reads worst beside the
player because he is the crisp high-contrast reference standing in it.

It is stationary-invisible (the phase is fixed when you are still), which
matches the report exactly, and it is not a cavern bug at all: every pixel-art
scene drawn through the virtual buffer has it.

## THE FIX (option 2, Mac's call, shipped 2026-07-23)

`integerPresentation(vw, vh, dpr)` in Runtime -- pure, so it is gated without a
DOM. The buffer derives from the device: `k = round(deviceH / VIRTUAL_H)` whole
device pixels per buffer pixel, buffer `= floor(device / k)` on both axes, and
the canvas is presented at exactly `buffer * k`. FLOOR rather than round,
because rounding up presents the canvas larger than the viewport (the gate
caught that on a 2.625-dpr profile).

| | before | after |
|---|---|---|
| block widths in one frame | 7px x1427 AND 8px x865 | **6px x2363**, one width |
| rigid-scroll residual, moving | 4.96% | **2.60%** |

Ratios are exactly whole on every profile tested (k=2 phone, k=4 iPhone 14, k=4
Pixel 7 at dpr 2.625, k=3 laptop, k=2 1080p, k=3 1440p). `_dpr()` now measures
against the CANVAS rather than `window.innerWidth`, since the two can differ by
a sub-pixel.

**The cost, as accepted:** vertical framing varies with the screen (700 buffer
rows on a phone, 600 on a laptop, against the 568 design point). Fixed per
device, so no player sees it change. The HUD keeps its on-screen size for free
-- `hudScale = H / VIRTUAL_H` was already written for a buffer that is not
VIRTUAL_H. Gallery: `public/visual-changes/integer-presentation/`.

**HYSTERESIS, and it is not optional (found by audit, on this fix).** `k` is a
ROUNDED ratio, so device heights exist where one pixel flips it: at 710 css px
on a dpr-2 phone the buffer would jump 709 -> 473, a third of the framing. The
**iPhone 14 sits 8 css px from such a threshold**, and a mobile URL bar hiding
moves the viewport far more than that -- the world would have visibly leaped
while the player did nothing, which is worse than the shimmer this fixed. So a
chosen `k` is KEPT while it still frames sanely (0.72-1.4x the design height)
and only recomputed when it does not: a rotate falls out of that band, a URL bar
never does. Verified live -- sweeping a viewport 844 -> 780 -> 844 moves the
buffer smoothly 633 -> 585 -> 633 with `k` fixed at 4.

**Not changed:** `fullRes` scenes (map/galaxy) still take the raw viewport, so
they keep whatever ratio the device gives. They are not pixel-art-critical in
the same way; if the shimmer ever shows there, this is the lever.

---

# The remainder (2026-07-24): still open, seven hypotheses dead

Mac after the integer-presentation fix: *"that still doesn't address what I
pointed out. It's like the cavern has this shaving effect when I move across
the cavern."* So the uneven upscale was real and fixed, but it was not what he
is seeing. What follows is what has been MEASURED and eliminated, so the next
session starts past it.

| # | hypothesis | how it died |
|---|---|---|
| 1 | the fractional sub-pixel slide (`offX`/`offY`) | rounding them produced **byte-identical frames** -- Chrome already snaps the destination |
| 2 | the terrain column cache / shift-and-march | after aligning two moving frames by the camera delta, terrain rows measure **0.0% residual**: the scroll is rigid |
| 3 | non-integer buffer→device scale | fixed; block widths went from 7px+8px mixed to a single 6px, and the effect remained |
| 4 | stale lighting in cached columns (the day cycle runs on a 240s loop and the cache keys only on position) | forced a full re-march at the identical camera after walking: **72 pixels** differed. Nothing stale. |
| 5 | terrain and overlay using different cameras (the terrain returns a display camera the scene DISCARDS) | wired them to one snapped camera: prop-band residual **2.30% → 2.31%**. No effect. Reverted rather than shipped. |
| 6 | frame-time stutter while moving | **16.7ms mean, p95 17.5ms, worst 19ms**, identical still vs moving across vs moving in depth. No hitching. |
| 7 | the terrain failing to track the camera | stepped the camera one buffer pixel at a time: terrain followed **exactly**, 2 device px per step, six steps running |

## What is known to be TRUE of the renderer

- The cavern draws terrain into a buffer at **1/3 resolution** (`PIX = 3`) by
  column marching, then upscales nearest. So terrain carries 3-buffer-pixel
  blocks while the character sprite and props are drawn at full resolution.
  That is a design characteristic, not a defect, but it is the one structural
  thing that makes the cavern different from the surface.
- `PIX = 2` was measured as affordable on the dev machine (60fps held, mean
  16.6ms) but with a worse tail while moving (worst 29.4ms vs 19.1ms). It is
  NOT offered as a fix because nothing links it to the symptom.

## What would actually narrow it

1. **Does it happen on the planet SURFACE too?** Different renderer entirely.
   Surface-too points at the shared presentation/HUD layer; cavern-only points
   at the column-march renderer.
2. **A capture from Mac's own device.** Every measurement here is Chrome on
   Linux at synthetic DPRs; a real phone browser may composite differently.
3. **Which motion?** Across (x) uses the shift-and-march path; into the screen
   (y) forces a full re-march. If only one direction shows it, that halves the
   search immediately.

---

# THE SHAVING, FOUND (2026-07-24)

Mac supplied a screenshot and one sentence: *"look at the wall on the left and
how it's lined up with the character."* That cracked it in minutes after a day
of wrong guesses, and the lesson is recorded plainly: **seven hypotheses were
eliminated by measuring the renderer; the answer came from looking at what the
player actually sees.** Ask for the capture first.

## Measured on his capture

Strong vertical edges on a **12-device-pixel lattice -- exactly ONE lo column --
in up to 76% of rows.** The wall was drawn as full-height vertical slats, and
they sweep past as the camera moves.

## The cause

Aliasing, not shading. The march samples ONE world x per column and adjacent
columns are `1/ZVL` = 2.07 world units apart, but the brick joint band is 0.7
wide -- a feature **narrower than the sample spacing**. So 66% of joints fell
between columns and vanished, and the survivors were painted a full column wide
(3x too wide) at the full 0.25 step.

This is why every earlier test passed: the pattern is world-anchored, so it
**translates rigidly** -- the scroll was never wrong. The defect was in the
static image, and a rigid-translation test is blind to it by construction.

## The fix

`jointDarken(wx, course)`, exported and gated: area-sample the joint against the
column's world span. Joints invisible **66% -> 0%**; strongest darkening
**0.250 -> 0.085**; binary bar -> graded. Suite `cavern-wall-joints`, 7 asserts,
four break classes red. Gallery: `public/visual-changes/cavern-wall-joints/`.

---

# VERTICAL MOTION (2026-07-24): the axis I never tested

Mac: *"When moving up and down is when this happens."* Every rigidity test to
this point drove the camera HORIZONTALLY. Horizontal and vertical take different
code paths -- a horizontal step shifts the cached rows and re-marches only the
exposed edge, while a depth step invalidates `yB` and forces a FULL re-march.
Testing one proved nothing about the other, and that is the plain reason this
was missed for a day.

## What vertical motion measures

A depth step of exactly one lo row (`1/(T_CT*ZVL)` = 3.448 world units) must be
a perfectly uniform shift: the depth term moves every world point by exactly one
row and the height term does not change at all. So the frame should shift 12
device rows with nothing else different.

Measured: it shifts the correct 12 rows, but **3.15% of the TERRAIN still
differs** (HUD and player band excluded -- they account for the rest and are
expected, since they do not scroll). 216 of 1197 terrain rows differ by more
than 5%, in horizontal bands, and the differing pixels run **12 device px tall,
exactly one lo row**. Rows are changing appearance as the camera moves in depth.

For contrast, horizontal motion measures **0.0%** across the same terrain rows.

## Tried and REJECTED

Depth samples sit every `STEP` = 2.0 world units while a row spans 3.448, so
1.724 samples land per row -- not an integer. The obvious fix is to make the
lattices commensurate (`STEP = Q/2`, two samples per row exactly). Measured:
**3.50% -> 4.03%, worse.** Reverted. The phase argument is sound but is not what
drives the residual, so the real cause is still elsewhere.

## Where to look next

The walk starts at `Math.floor(camYs / STEP) * STEP`. `camYs` advances by 3.448
per row while the start snaps to multiples of 2.0, so the NEAREST slab's extent
jitters relative to the camera even though the sample lattice itself is
world-fixed. That would disturb the near-camera rows specifically, and the
observed bands are mid-to-lower screen. That is the next thing to measure --
not to assume.

---

# NARROWED TO THE HORIZON BAND (2026-07-24)

Mac: *"Terrain. Not props."* With the axis (vertical) and the subject (terrain)
both fixed by him, the measurement finally isolates it. Tool:
`tools/cavern-depth-rigidity.mjs`.

## The controlled measurement

Step the camera by exactly ONE lo pixel -- one row of depth (3.448 world units)
or one column across (2.069). Either must be a perfectly uniform shift. Measure
TERRAIN only: the HUD and the player band do not scroll and were inflating every
earlier reading of mine.

| | residual |
|---|---|
| noise floor, no movement | **0.000%** |
| three columns ACROSS | **0.000%** |
| one row IN DEPTH | **3.171%** |
| in depth, all shading removed | 1.406% |
| in depth, column cache disabled | 3.112% |

Horizontal is perfect. Vertical is not, ~45% of it geometry and ~55% shading,
and the cache is not hiding anything.

## Where it lives -- the result that matters

Measure the best shift PER SCREEN BAND. **Every band shifts by exactly 12 device
px**, so the motion IS a uniform translation -- there is no perspective error.
But the residual is **zero in every band except three straddling the HORIZON**:

| band | residual |
|---|---|
| far x3 | 0.00% 0.00% 0.00% |
| **horizon x3** | **2.82% 9.56% 14.29%** |
| near x2 | 0.00% 0.00% |

The defect is LOCAL to the horizon, not a property of the renderer at large.

## Ruled out by measurement (do not re-walk)

- **The depth-sample lattice phase.** `STEP` = 2.0 against a 3.448-unit row is
  1.724 samples per row, so making them commensurate looked certain. Measured
  WORSE three ways: 3.171 -> 4.568 with shading, 1.406 -> 1.801 without, and
  1.801 again after replacing the walk's `Math.floor(camYs / STEP)` with
  `Math.round`. That last was worth testing because floor genuinely DOES flap by
  one on 5% of camera rows (`camYs / STEP` lands on exact integers and floating
  point delivers 57.99999999999999) -- **a real latent defect, logged here, just
  not the cause of this one.**
- **`| 0` truncation vs `Math.floor`** on the slab top: byte-identical, 1.406%
  both ways.
- **Starting the silhouette chain at `BH`** instead of `HL`: far worse (13.4%).
  `HL` is load-bearing for the layout.

## The lead

`let sil = HL` starts each column's silhouette chain at a FIXED SCREEN ROW while
the world translates under it. The slab that meets the horizon therefore has its
extent clipped by a constant, so its height changes by a pixel as the camera
moves in depth -- and `slabH` sets the in-slab falloff gradient, so that band
re-shades. That is exactly where the residual sits. The fix is NOT to move the
chain start (measured, worse): it is to give the first slab its true unclipped
extent for the GRADIENT while still clipping what is DRAWN.
