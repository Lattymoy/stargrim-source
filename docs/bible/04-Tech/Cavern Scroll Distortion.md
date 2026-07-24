# Cavern Scroll Distortion

**Status:** DIAGNOSED 2026-07-23, fix is Mac's call (it is a display-architecture
trade, not a cavern bug)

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
| moving | **445,912 px (43.04%)** |

A controlled single-lo-block camera step still left **3.13%** of pixels failing
at the BEST integer shift. The bug is real, large, and reproducible.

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

## The options, with their costs (Mac's call)

1. **Leave it.** It is subtle at rest and only shows in motion. Zero risk.
2. **Snap `VIRTUAL_H` per device** so the device height divides it evenly
   (1400 -> 700, i.e. `VH = deviceH / round(deviceH / 568)`). Perfect pixel
   grid; but the virtual height changes by up to ~23%, so the world gets
   visibly smaller or larger on some screens and the framing every scene was
   tuned against moves with it.
3. **Integer-multiple canvas with letterboxing:** keep 568, present it at the
   largest whole multiple that fits (2x = 1136 of 1400 device px) and letterbox
   the remaining 264. Perfect grid, unchanged framing, black bars.

There is no free version: a fixed virtual buffer and an arbitrary device height
cannot both be honoured at an integer ratio.