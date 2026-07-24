# Morph Resolution Coherence Arc

**Status:** OPEN — S0 SHIPPED 2026-07-24. Opened 2026-07-24 on Mac's eye:
the three-panel proof was put in front of him and the verdict was **"Yes it does"**
on panel C.

Related: [[Pixel Lock Arc]] (REVERTED) · [[Resolution Coherence Arc]] (REVERTED,
never completed) · [[Rendering & Display]] · [[Procedural Morphs]] ·
`public/visual-changes/morph-world-res/`

> Labels: **AS-BUILT / IN-RUNTIME** = shipped in code. **LOCKED** = settled with
> Mac. **PROPOSED** = drafted, change freely. **OPEN** = unresolved, do not
> invent past it.

---

## Why this arc exists when two ancestors were reverted

Both ancestors are on the record as reverted, and Critical Rules say *reverts are
a stop signal, not a cue to retry*. This arc is opened anyway, deliberately, and
the difference is worth stating plainly so nobody re-litigates it later:

- **[[Pixel Lock Arc]]** solved **MOTION** — display cameras, snapped
  projections, `snapDraw`. Mac drove it and called it: *"we dont need this."*
  **That work is NOT being rebuilt.** Nothing in this arc snaps a camera.
- **[[Resolution Coherence Arc]]** was opened for the right problem and never
  completed. Its own closing note names the fix: *render the sprites into the
  same low-resolution buffer the terrain uses, and upscale the composite once.*
- The recorded lesson from the first revert was **"what it never got was Mac's
  eye until the end."** This arc inverted that: **the proof came first**, before
  a line of runtime code, and Mac's approval is what opened it.

## The proof that opened it (S0)

`test-harness/capture/morph-world-res-capture.mjs`, gallery at
`public/visual-changes/morph-world-res/`. Three panels, one scenario
(VERDANT/0, seed 4242, 150 ticks), one seed.

Run-lengths of identical colour **measured on the machine region only** — the
ancestors' own ruler. A world on a strict N-pixel grid yields runs that are
multiples of N; a 1px run is detail finer than the grid.

| panel | ink px | 1px runs on the machine | odd runs / total |
| --- | --- | --- | --- |
| **A** — today, `native` RS1 | 247 | **909** | 1000 / 1197 |
| **B** — `classic` RS2, as it ships | 247 | **236** | 294 / 846 |
| **C** — one grid (composite at 1/2, upscaled once) | 988 | **0** | **0 / 1820** |

**THE LAW the instrument holds:** a world-anchored sprite on an N-pixel grid has
**zero odd-length runs**. C satisfies it; nothing shipping does.

**THE FINDING, and it is bigger than the panels.** A and B carry **byte-identical
machine ink** — 122 `DK`, 86 `LINE`, 39 `HL` pixels, same bbox x197–234,
y138–162. Changing `surfaceResolution` from `native` to `classic` moves the
TERRAIN onto a 2px grid and leaves the morph **completely untouched**. *The morph
does not participate in the resolution system at all.* That is why B still shows
210 one-pixel runs on the machine while its terrain is clean: the exact
"high-res sprite pasted on a pixel-art world" signature, reproduced on demand.

**Stated caveat on C.** The machine is relatively 2× larger there, because
`ROVER_SCALE * V.ZV` does not scale with buffer size and kept its pixel
dimensions in a half-size frame. That is a property of the SIMULATION, not of
the proposed change. C proves pixel SIZE, not scale or composition.

### The instrument's own failures, on the record

A proof built on a hollow rig is worse than no proof, and this one was hollow
**four separate times** before its green was trusted. All four are recorded
because each is a distinct break class and three of them produced confident,
plausible, WRONG numbers:

1. **Three panels in one page.** Parity's law is a fresh page per scenario —
   `createSurface()` + `resetMorphState()` do NOT fully reset the sim (tracks,
   dust, sparks, drops and the arena survive), so B and C inherited A's residue.
   Caught by reading `surface-parity.mjs`, not by looking at output.
2. **Ticked without priming a frame.** The real loop renders then updates, so
   the sim reads render-space state; ticking a never-rendered world puts it in a
   state the game never has.
3. **Measured the PRE-UPSCALE buffer for C.** At 1/N every sprite pixel is
   trivially 1px wide, so the ruler read **906 one-pixel runs** on the frame that
   actually has zero — a false RED that would have killed the arc. The panel must
   be the PRESENTED frame.
4. **The measurement window did not sit on the lattice.** Box edges falling
   mid-block clip runs to arbitrary lengths, and the ruler reported **61 odd runs
   it had created itself**. The window snaps outward to a multiple of the grid now.

**Break-proofed red deliberately:** the no-machine guard. The first version of
this capture measured grass and looked entirely healthy, so the locator finds the
machine by the morph post-pass's own silhouette inks (`DK`/`LINE`/`HL` from
`rover.js`) rather than a typed screen box, and refuses with `NO MACHINE IN
FRAME` when it finds none. Proven by planting impossible ink values: all three
panels went red, then green again on restore. Restored **by rewrite, not
checkout** — the uncommitted-restore trap has bitten this repo five times.

---

## What the change actually is

`renderSurface` today: terrain rasterises into `terBuf` at `ceil(BW/RS)` and
upscales to full size, then **sprites, FX and HUD draw at full resolution on
top**. The change is the composite order: **one low-resolution frame buffer that
everything world-anchored draws into, upscaled exactly once at the end.** Then a
sprite pixel IS a world pixel by construction, and no per-sprite snapping,
rounding or scale-quantising is needed — the property falls out of the geometry.

The [[SurfaceView Arc]] is what makes this tractable: 72 view names already live
on one object (`V`), so the buffer dimensions, projection scales and zoom are
manipulable coherently instead of being chased through 500 call sites.

## Staging (PROPOSED)

**S1 — the frame buffer, provably pixel-silent.** Introduce the composite buffer
and route every world draw into it, upscaling once. **At RS 1 the buffer is
full size, so the blit is identity and the golden MUST NOT MOVE** — parity
21/21 unmoved is the landing condition. This is the whole "it moves the
composite order of the renderer" risk, paid down against a gate that cannot be
argued with, before a single pixel is allowed to change.

**S2 — the grid switches on.** Sprite raster scales divide by RS so the machine,
figure, wrecks, foes and FX rasterise at world resolution. Goldens move here
**deliberately**, re-baselined in the same commit per OWNERS.md, with the ruler's
odd-run counts as the stated why.

**S3 — the dials, one at a time on Mac's eye.** The open decisions below.

**S4 — perf.** Rendering at 1/RS is ~4× fewer shaded pixels at RS 2. The
ancestors noted the payoff is real; `perf-budgets --group` measures it. Not
claimed until measured.

---

## OPEN — Mac's calls, not to be invented past

1. **What is the world pixel size?** The proof used RS 2. Is the target 2, or 3?
   It changes the whole game's look and how much world fits on screen. Note
   `integerPresentation()` (2026-07-23) already derives the canvas buffer from
   the device — this arc has to compose with it, not fight it.
2. **Does `ZV` easing survive?** `ZV` eases per form (rover 1.25 / walker 1.45).
   A fractional, animating raster scale means the sprite's own pixels are not
   uniform with each other DURING a transform. Options: quantise `ZV` to integer
   steps (loses the smooth morph zoom, a feel cost), or keep the ease and accept
   non-uniform sprite pixels for the ~0.5s of a transition only.
3. **Does the HUD go in the buffer?** In it = a pixel-art HUD, one grid, the
   RujiK read. Out of it = crisp text. Critical Rules put VestigeFont at minimum
   scale 2 for mobile legibility, so this is a real constraint, not taste.
4. **Which views?** Surface first is assumed. The cavern already has its own
   treatment (`PIX = 3`); the vessel and map views are untouched and may want to
   stay that way.
5. **`distantTerrain: 'smooth'`** interacts with a hard-nearest upscale, and
   QUALITY/smooth is already a standing perf red.

## Not in scope

The palette work (measured: 11–13 base colours × 4 bands = 44–52 entries per
machine, against ~16–24 for RujiK's ENTIRE reference frame), dithering between
adjacent stops, and reducing the 4-band per-face lambert. All real, all
separate, all after this. Resolution first: a tighter palette on a mismatched
grid still reads as a 3D render.
