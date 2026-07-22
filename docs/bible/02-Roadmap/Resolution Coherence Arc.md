# Resolution Coherence Arc — REVERTED (never completed)

**Status:** REVERTED (never completed), 2026-07-19. Header added 2026-07-21; the
state was previously declared only in the title.

Opened 2026-07-19. Mac, on the close of the [[Pixel Lock Arc]]: *"this entire arc
was meant to treat sprites as 3d projections into a 2d pixel art style. Did we
achieve that?"*

**We did not.** Pixel Lock solved MOTION — nothing crawls, everything steps.
This arc is the other half, and it is the half he was actually asking for:
**one pixel size for the whole frame**, so a sprite is not a higher-resolution
object pasted onto a lower-resolution world.

> Labels: **AS-BUILT / IN-RUNTIME** = shipped. **LOCKED** = settled with Mac.
> **PROPOSED** = drafted, change freely. **OPEN** = unresolved, do not invent
> past it.

---

## The measurement that opened it

Horizontal run-lengths of identical colour, one surface frame:

| region | most common runs |
| --- | --- |
| **terrain** | 2px, 4px, 6px, 8px — **every run an even multiple of 2** |
| **the morph** | 2px, **1px (129 of them)**, 4px, 6px |

The world sits on a strict 2-pixel grid. The sprite carries 1-pixel detail. No
amount of position-snapping touches that.

## Three breaks, all invisible to a camera sweep

1. **Sprite pixels are a different size from world pixels.** Terrain renders into
   a buffer 1/RS the size and upscales nearest, so a world pixel is **RS screen
   pixels** (2). Sprites render at native size into their own buffers and blit at
   full canvas resolution.
2. **The sprite's scale is fractional.** The morph blits at
   `Math.round(baseW * ZV)` with **ZV = 1.25**, so its own pixels are not even
   uniform with each other — some source pixels land on 1 screen px, some on 2.
3. **That scale animates.** ZV is eased between forms (rover 1.25 / walker 1.45),
   so the sprite's internal pixel size drifts through a transform.

## The shape of the fix (PROPOSED)

**Composite into the world's buffer, then upscale once.** Sprites render into the
same low-resolution target the terrain uses, so a sprite pixel IS a world pixel
by construction. That is the dungeon's approach and the reason its frame reads as
one image rather than as layers.

This moves the composite order of the whole surface renderer, which makes it
bigger than anything in Pixel Lock, and it interacts with:

- **depth clipping** (`depthClipDraw` tests against the depth/height buffers,
  which are already at raster resolution — this may get SIMPLER, not harder);
- **the render-scale governor** (RS moves under load; a sprite's pixel size would
  then move with it, which may need pinning);
- **sprite legibility** at RS 2 — a morph drawn at half resolution has half the
  detail, and whether that reads as "pixel art" or "mush" is Mac's eye, not a
  measurement.

## Phases (1-by-1, Mac locks each)

1. **THE RULER, again. SHIPPED 2026-07-19.** Extend the pixel-lock ruler with a *resolution*
   verdict: run-length uniformity per region, so "one pixel size" is measurable
   before anything moves. Baseline every view.
2. **One sprite, end to end. IMPLEMENTED 2026-07-19 (behind `?respix=1`).** Take the morph alone into the raster buffer and
   look at it. It is the biggest, most-watched sprite and the whole question
   answers itself on it.
3. **The rest of the surface** — figure, enemies, shadows, flame — once the
   pattern is proven on one.
4. **The other views**, which are likelier to be fine already: the map and the
   flight view have no low-res raster, so their "world pixel" is 1 and they are
   coherent by default. **Verify rather than assume.**

## A finding that closes a different question

Mac also asked whether the surface's **distance pixelation** could now be
removed. `terrainKernel` grows its march step with depth (2.0 near, then 3, 5, 9).
Measured by flattening it to 2.0 everywhere:

| | render cost | far-band detail | mid-band detail |
| --- | --- | --- | --- |
| shipped (LOD on) | **138 ms** | 446 colours / 4491 edges | 472 / 7206 |
| flattened | **213 ms (+50 %)** | **446 / 4491 — identical** | **472 / 7206 — identical** |

**It buys nothing.** The LOD is tuned to the perspective — roughly one sample per
output pixel — so the extra samples land on pixels that are already filled.
**KEEP IT.** What reads as "pixelated distance" is the global RS upscale, which
is this arc's subject, not a depth-specific effect.

That is the useful shape of the answer: the thing that looked like the cause was
correctly built, and the real cause is the one this arc exists for.

---

## Phase 1 — THE RESOLUTION RULER (shipped 2026-07-19)

Added to `test-harness/capture/pixel-lock-ruler.mjs`: the motion ruler asks *does
the frame STEP*; this asks *does the frame have ONE PIXEL SIZE*.

**The metric is BOUNDARY ALIGNMENT.** On a true N-pixel grid every horizontal
colour change lands on a multiple of N, so for each candidate N the ruler scores
the fraction of boundaries that align. Chance for N=2 is ~50 %, for N=3 ~33 % — a
real grid reads near 100 %. Run-length histograms were the first attempt and are
weaker: perspective and flat fills produce long runs that look like a coarse grid
without being one. Alignment cannot be faked that way.

### Calibration — and it works

| view / region | pixel size | alignment scores |
| --- | --- | --- |
| **dungeon ground** | **3px** | 2:52 % **3:99 %** 4:27 % |
| dungeon actor | 1px | 2:54 % 3:84 % 4:23 % |
| **surface ground** | **2px** | **2:100 %** 3:33 % 4:49 % |
| surface actor | 1px | 2:92 % 3:36 % 4:45 % |

The dungeon's terrain is designed at PIX=3 and reads **99 %** on N=3; the
surface's is RS=2 and reads **100 %** on N=2. The instrument recovers both
designed grids from pixels alone, without being told.

### The baseline: BOTH views are SPLIT

Ground and actor disagree in each. **This is the arc, stated in numbers** — and
note the dungeon is split too (84 % is not 99 %), so this is not a
surface-only fault, merely worst there.

## A CORRECTION TO THE PIXEL LOCK ARC

**Its dungeon "control" was measuring the wrong canvas.** The layout-builder page
holds two: `#layout`, the builder's top-down editor (760×760), and `#view`, the
actual walk view (270×480, and CSS width 0 until WALK is entered). The ruler
picked *the largest canvas*, which is the editor — a canvas that does not move
when the player does, and therefore reported a perfect **0 changed pixels** for
free.

So the subject that was supposed to prove the instrument could tell locked from
crawling **was never measuring the walk view at all.** Driven properly (GEN
LAYOUT → WALK), the real view reports a noise floor of **19069** — it animates,
the figure's walk cycle and the glow flicker — which the noise gate correctly
refuses to draw a motion verdict from.

**What this does and does not invalidate.** The galaxy, flight and surface
measurements each addressed their own single canvas and stand as taken. What was
hollow was the CONTROL. The arc's own stated lesson — *measure the instrument
against something known-good before believing it* — was right, and the control
itself had gone unmeasured. Recorded in [[Pixel Lock Arc]] as well.

**Freezing the walk view's animation so it can serve as a motion control again is
a task for whoever next needs it**; this arc only needs its RESOLUTION, which is
static and measured cleanly above.

---

## Phase 2 — WORLD-RESOLUTION SPRITES (implemented 2026-07-19, behind `?respix=1`)

`drawAtWorldRes()` gives a sprite the world's pixels: **downsample it to the
resolution the terrain is rastered at, then integer-upscale by RS**. Two blits
instead of one, and every source pixel becomes an RS×RS block — the same block
the ground is made of. Routed through `depthClipDraw`, so it covers the morph,
the figure, shadows and the flame in one place.

**Its own flag, deliberately.** `?respix=1` is separate from `?pixellock=1`
because this changes how a sprite LOOKS (half the detail at RS 2) rather than how
it moves. Mac judges them independently.

### Verified: the mechanism is exact

Replicated in isolation on a synthetic sprite, no game involved: **100 % of the
resulting edges land on the RS grid.** The two-step blit does precisely what it
claims.

### NOT yet verified: the in-game result

The in-game reading is **inconclusive and known to be so.** A box drawn around
the morph contains terrain behind and beside it, and the terrain is already
2px-aligned, so the score is a blend of sprite and background rather than a
measurement of the sprite. Measured 82 % before and 77 % after, which is noise
from a contaminated region, not a result.

**What it needs is a sprite MASK** — the pixels the sprite actually owns,
isolated from what shows through around it — and then alignment scored only
inside it. That is the first task of the next session on this arc, and it is
recorded as unfinished rather than dressed up: the mechanism is proven, the
integration is not.

### A measurement lesson, again

The original "the sprite has 1-pixel detail" reading that opened this arc used a
region at `0.42–0.60` of frame height. **The horizon sits at 0.62**, so that box
was mostly SKY and far terrain — it was never on the morph. The finding survives
(the split is real, and the calibrated ruler shows it region by region), but the
number that prompted it was measuring the wrong thing. `spriteX()` / `spriteY()`
now exist on the probe so a region can be placed ON the sprite rather than near
it.

**Guessing a region is how a measurement ends up describing the sky.**

---

## The sprite mask — and what it proved (2026-07-19)

Phase 2 left the in-game result unverified. It is verified now, and **the
integration does not work.**

`renderSurface` gained `opts.skipActors` — the same kind of measurement
affordance `opts.time` already is — so a probe can render the world with and
without its actors and diff them. What differs is exactly the pixels a sprite
OWNS, with no terrain blended in.

**The mask needs eroding.** A sprite's silhouette is alpha-blended against the
terrain behind it and cannot be grid-aligned by construction, and it is where
most of the edges are. Scoring it measures the outline, not the grid. Eroded
twice, only the interior counts.

### The result

| | interior edges | alignment to the RS grid |
| --- | --- | --- |
| terrain (reference) | — | **100 %** |
| sprite, `respix` OFF | 195 | 50.8 % — chance |
| sprite, `respix` ON | 153 | **13.1 %** |

**13.1 % is far WORSE than chance**, and that is the diagnosis rather than a
disappointment: at RS 2, chance is 50 %, so 13 % means the edges are landing
predominantly on ODD x. The blocks are the right SIZE and are offset from the
world grid by one pixel. A random bug would sit near 50 %.

**So `drawAtWorldRes` is correct — proven at 100 % in isolation — and something
between it and the screen is shifting its destination by one.** The next step is
to instrument the destination's parity at the call site rather than reason about
it; `snapDraw` should make it a multiple of RS under `?pixellock=1`, and the
measurement says it is not.

**Recorded as broken, not as shipped.** The flag stays off, parity holds 16/16,
and the default path is untouched. What this session actually produced is the
INSTRUMENT that can tell the difference — which is the thing the previous three
measurement mistakes were missing.

---

## The one-pixel offset, found and fixed (2026-07-19)

The mask said 13.1 % — anti-aligned, not noisy — so the instrument was pointed at
the destination instead of reasoned about. `lastRez()` on the probe reports the
destination a world-res sprite was actually drawn at:

```
dx: 155   ODD          (spriteX() reported 214, correctly even)
```

**One `depthClipDraw` caller had been left on `Math.round` when every other
sprite moved to `snapDraw`** — and it was the live morph blit, the biggest and
most-watched sprite on screen. It landed on an odd pixel and sat exactly one
pixel off the world grid, which is precisely what 13 % against a 50 % chance
looks like from the outside.

### After

| | destination | interior alignment to the RS grid |
| --- | --- | --- |
| terrain (reference) | — | 100 % |
| sprite, `respix` OFF | 154 (even) | 47.2 % — chance |
| sprite, `respix` ON | 154 (even) | **84.0 %** |

**13.1 % → 84 %.** Not 100 %: the eroded mask still admits some alpha-blended
interior pixels, and the mask covers the shadow and flame as well as the body.
But 84 % against a 47 % chance floor is a real grid where there was an
anti-aligned one.

**PARITY HELD 16/16** with the flag off — the snap only moves the destination
under `?pixellock=1`, so the default frame is byte-identical.

### Why this one hid

`snapDraw` was applied by grepping the `depthClipDraw` call sites and patching
the ones whose arguments matched a known shape. This caller computes `destX` on
its own lines above the call, so it did not match, and the patch reported
**6/6 replacements made** — a green count for an incomplete job. **A
replace-count is not a coverage check.** The instrument caught what the grep
missed, which is the entire argument for building it.

---

## REVERTED (2026-07-19)

Reverted with [[Pixel Lock Arc]] at Mac's call. The `respix` blit, the sprite
mask tooling and the probes are all out of the tree.

The measurements stand as record and are worth keeping for whoever revisits this:
the terrain sits on a strict 2px grid at **100 %** boundary alignment while a
sprite sat at **chance**; the world-res blit was proven exact in isolation
(**100 %**); and integrating it exposed a genuine one-pixel offset — the live
morph blit had been left on `Math.round` while every other sprite moved to
`snapDraw`, which read as **13.1 %** alignment, anti-aligned rather than noisy.
Fixing it took the sprite to **84 %**.

So the arc's premise was correct and its mechanism worked. It was not kept
because Mac judged the result not worth having, which is a different thing from
it not working.


## 2026-07-22 follow-up: static native surface quality

This does not revive the reverted world-resolution-sprite experiment. It changes quality ownership instead: the terrain now defaults to native RS 1, the automatic resolution governor is gone, and any lower resolution or distant smoothing is an explicit persistent player setting. Sprites keep their existing render path.
