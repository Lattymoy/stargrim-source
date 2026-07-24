# Cavern Scroll Distortion

**Status:** OPEN (reported and reproduced 2026-07-23; cause not found)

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

## Not yet isolated

The residual is spread across every row band at dpr 2, which argues against a
single edge or seam and for something in the upscale/placement path. One
unresolved observation: a camera step of exactly one lo block appeared to move
the image ~7 device px where the geometry predicts 6 -- but that measurement is
NOT trustworthy, because writing `sim.camX` directly does not move the view by
exactly one block: the sim re-derives the camera from the player and adds a
look-ahead pan. A trustworthy controlled test must defeat the pan first, or
read back the camera the TERRAIN was handed rather than the one the sim holds.

## For whoever picks this up

Start by making the controlled step honest (above). Then the open question is
whether one lo pixel occupies exactly `PIX` device pixels at dpr 2 -- a
non-integer upscale ratio would produce exactly this symptom: pixel blocks of
uneven width whose boundaries move as the image scrolls, which reads as the
terrain "breathing" next to a player sprite drawn at true resolution.
