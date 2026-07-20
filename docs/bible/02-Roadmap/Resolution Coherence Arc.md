# Resolution Coherence Arc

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

1. **THE RULER, again.** Extend the pixel-lock ruler with a *resolution*
   verdict: run-length uniformity per region, so "one pixel size" is measurable
   before anything moves. Baseline every view.
2. **One sprite, end to end.** Take the morph alone into the raster buffer and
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
