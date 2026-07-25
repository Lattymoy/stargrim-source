# Palette Arc

**Status:** OPEN — S0 SHIPPED 2026-07-24, on Mac's eye. Opened after
[[Morph Resolution Coherence Arc]] closed: resolution had to settle first, because a
tighter palette on a mismatched grid still reads as a 3D render.

Related: [[Morph Resolution Coherence Arc]] · [[Rendering & Display]] ·
`public/visual-changes/palette-probe/`

> Labels: **AS-BUILT / IN-RUNTIME** = shipped in code. **LOCKED** = settled with
> Mac. **PROPOSED** = drafted, change freely. **OPEN** = unresolved, do not
> invent past it.

---

## The measurement that opened it

Mac's reference is RujiK's procedural pixel art. Measured against a real stargrim
frame (PNG, lossless, so these counts are exact rather than estimated):

| | colours |
| --- | --- |
| stargrim, native RS 1 frame | **10,520** |
| stargrim, classic RS 2 frame | **7,816** |
| the machine region alone | 174–280 |
| RujiK's ENTIRE reference scene | **~16–24** (k-means elbow off a compressed source) |

**And there is no palette structure at all.** k-means reconstruction error over a
stargrim frame declines smoothly -- 1.2, 0.7, 0.8, 0.5, 0.5 -- with **no elbow
anywhere**. RujiK's reference elbowed hard at 16. A smooth curve means continuous
gradients; an elbow means a real palette. That is the difference, as a measurement
rather than an opinion.

**The ground is the problem, not the machine.** ~7,600 of those colours are terrain
against 174 on the morph -- roughly 40x. So this is a terrain colour arc first and a
morph palette arc second.

## The finding: the ramp is already there, and the renderer destroys it

`terrainKernel` **already indexes the authored ramp** --
`bi = (lum * 5.99) | 0; const c = ramp[bi]` -- a six-stop lookup, and each biome
variant already carries six authored stops. Everything downstream then multiplies it
back into a continuum: rock/dust slope blending, per-bed strata shades, distance
haze, water depth, the animated sheen.

**So the arc is not "add a palette". It is "stop destroying the one that exists."**

## S0 — the proof (SHIPPED)

A throwaway probe in the real renderer, not a post-process: 32 stops lerped from the
six authored ramp stops, snapped at the three pack sites in `rasterTerrain`, so the
terrain ends on the ramp it already started on.

**7,816 -> 265 colours.** Gallery at `public/visual-changes/palette-probe/`
(`full.png`, `zoom.png`). Mac's verdict: **it holds up.**

265 rather than 32 because only the terrain was snapped -- the machine, water and
haze were left alone. That split is roughly what the arc should ship.

**Cost, measured with the probe live:** the terrain pass went from ~111ms to ~126ms
on VERDANT (+13%), with COMBAT/greatsword noisier at +26%. Affordable only because
**the snap runs per SPAN, not per pixel** -- the kernel computes one colour and fills
it down the column (`for (_py...) terData32[...] = _col`). A naive 32-way linear
search per pixel would have been ~5M distance computations a frame. The shipped
version should still use a quantised LUT rather than a linear search.

*Not verified:* the perf run did not print its verdict line inside the measurement
window on three attempts, so **"inside budget" is unconfirmed** for the probe. The
budgets are 2x measured worst, so it very likely fits, but it has not been seen.

## LOCKED

1. **Target ~32 colours** (Mac). Roughly 24 to the ground ramp, ~8 shared across
   water, sky haze and the inks. The machine keeps its own budget on top, as a
   second and smaller stage.

## OPEN — Mac's calls, not to be invented past

1. **Is dithering required at 32?** Probably, across a full-screen gradient -- and it
   would reverse Mac's 2026-07-19 call, though that call was about cavern terrain.
   Measure the banding before assuming.
2. **How are the 32 derived?** Lerped from the six authored stops (what the probe
   did) or authored outright per biome variant? Five biomes x 12 variants is a lot of
   authoring.
3. **Water, haze and the sheen** each currently blend continuously past the ramp.
   Which of them join the palette and which stay out.

## The cost this arc will impose

Every terrain frame in the game changes. Five biomes, twelve variants each, plus the
time-of-day variants -- **the golden moves wholesale**, exactly as it did at
[[Morph Resolution Coherence Arc]] S2c. It wants Mac's eye on a gallery BEFORE any
re-baseline, for the reason recorded there: a hash says a frame moved, never that it
moved wrongly, and three frames were once blessed onto a wrong frame precisely that
way.
