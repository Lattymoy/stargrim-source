# Cavern Scroll Distortion

**Status:** FIXED 2026-07-23 (integer presentation, Mac chose option 2)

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