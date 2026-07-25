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

## RULINGS (2026-07-24)

Mac took the first pass, then handed the rest over: *"You need to lead this. All
of this and make the best possible choices. No band aids."* The delegated calls
are marked; all are open to his veto.

1. **World pixel size = RS 2. LOCKED (Mac).**
2. **`ZV` easing SURVIVES. LOCKED (delegated).** The easing was never the defect
   — the mechanism was. **There are two different morph blit paths in the same
   file**: the departing/wreck machine rasterises directly at
   `scale: ROVER_SCALE * V.ZV` into `depBuf` and blits **1:1**, while the PLAYER
   machine rasterises into a fixed 96x84 `roverBuf` and is then blitted at
   `Math.round(baseW * V.ZV)` — 96 -> 120 at ZV 1.25, **a fractional resample**,
   which is what makes some source pixels one destination pixel and some two. The
   machine on screen every frame takes the resampling path and the correct pattern
   already exists ten lines away. So: rasterise the player morph directly at
   `ROVER_SCALE * ZV / RS` and blit 1:1, and the fractional eased scale costs
   nothing. Quantising `ZV` would have paid a real feel cost to fix a symptom of
   the wrong mechanism. **Follow-on flagged, not fixed:** the ship's bank tilt
   rotates `roverBuf` through `tiltBuf`, and a nearest rotation at an arbitrary
   angle yields irregular pixel shapes regardless of scale — the comment claiming
   *"the ship's own pixels do not move"* is true only of the margins.
3. **HUD stays OUT of the buffer. LOCKED (Mac).** It composes with the census
   below: every scene hit rect is already UI in canvas space, so input needs no
   change at all.
4. **The vessel view is IN SCOPE. LOCKED (Mac).** Its own stage — it has a
   separate renderer (3D mothership, celestial sprites, asteroid textures) plus
   crew figures through the same `renderRoverSprite`.
5. **SMOOTH distant terrain is RETIRED. SHIPPED (delegated).** See below.

## The S1 census (banked before any cut)

- **ONE SEAM.** `V.gctx = ctx`, a single assignment at `surfaceWorld.js:1227`,
  with **583 readers** across surfaceWorld / surfaceCombat / surfaceView /
  extractorRig / wreckRender. [[SurfaceView Arc]] built exactly the object this
  change needs.
- **NO WORLD-SPACE HIT TESTS IN THE SCENE.** `_exitRect` and `_wreckRect` both
  come from `renderExitConfirm(ctx, W, H)` — modal UI in canvas space, drawn
  AFTER `renderSurface`. The only world-space hit test is sim-internal
  (`surfaceWorld:3416`) and stays self-consistent. **Input therefore needs no
  conversion**, given ruling 3.
- **The shape:** `V.BW`/`V.BH` become the BUFFER's dimensions, so all 583 readers,
  every projection and every sprite scale inherit the new space for free. One
  nearest upscale of the composite at the end. At RS 1 the buffer is full size and
  the blit is identity, so **the golden must not move** — that is S1's landing
  condition and it pays down the whole "it moves the composite order of the
  renderer" risk before a pixel is allowed to change.

## SMOOTH retired — SHIPPED 2026-07-24

The setting's own comment gave the verdict: it routed the far band through a
half-resolution buffer and interpolated it back, and existed *"to make the choice
visible even at Native RS 1."* That is the mode this arc leaves. Under a
hard-nearest upscale it manufactures off-grid, off-palette pixels in exactly the
region that should read as flat bands — and `QUALITY/smooth` was the only standing
perf red on the board.

It was **player-facing** (a live toggle in both the surface and cavern settings
overlays), so this is a product change, not hygiene, and it is recorded as a
delegated call rather than slipped in. Removed whole: the render branch,
`SMOOTH_DISTANT_TERRAIN`, `HORIZON_SOFT_FRAC`, `terrainFarPresentationBuffer`,
the `?smoothterrain` override, the `distantTerrain` axis in the settings store,
the DISTANT TERRAIN row in the shared graphics panel, and both scenes' toggles.

A persisted `stargrim.graphics.v1` blob may still carry `distantTerrain`;
`normalizeGraphicsSettings` REBUILDS rather than merges, so the stale key is
dropped on read — no migration, no version bump, and that is now a gate
assertion rather than a claim.

**Three retired assertions replaced by LAWS, not deletions** — every retired name
is asserted absent, the store axis is asserted gone, and the present is asserted
to be ONE nearest blit of the whole buffer with no `imageSmoothingQuality`
anywhere. Break-proofed against three distinct classes (the flag creeping back
into the renderer, the axis returning to the store, an interpolated present
sneaking in), each proven red then restored green **by rewrite, not checkout**.

**PARITY HELD 20/20.** One scenario removed (21 -> 20) and **zero pixels moved on
the survivors** — `crisp` was the default, so the branch was dead on every other
scenario, which is the proof the cut was surgical. The golden row, the shared
partition and the harness scenario all moved in this one commit, per OWNERS.md.

## S1 — THE COMPOSITE FRAME BUFFER: SHIPPED 2026-07-24

Every world-anchored draw now lands in ONE buffer at world resolution, and the
whole composite is presented with ONE nearest upscale. A sprite pixel IS a world
pixel by construction -- no per-sprite snapping, no scale quantising, no rounding
at 500 call sites.

**The change is four lines of concept.** `renderSurface` divides the canvas by RS
once to get the world size; `sizeBuffers` stops dividing by RS (that division is
exactly what made the terrain a low-res LAYER under full-res sprites); `V.gctx`
points at the composite instead of the canvas; `present()` blits once, nearest, at
`V.BW * RS`. The 583 downstream readers inherit the world grid for free because
`V.BW`/`V.BH` now mean world pixels.

### The two quantisers compose exactly — measured, not assumed

`integerPresentation()` already guarantees an integer `k` device pixels per canvas
pixel. S1 adds an integer RS canvas pixels per world pixel. **Integers compose**,
so a world pixel is exactly `RS * k` device pixels and no beat frequency exists.
Measured across the ten device profiles the presentation gate uses, at RS 2:

| device | canvas | k | RS2 buffer | overflow | world px = device px |
| --- | --- | --- | --- | --- | --- |
| phone dpr2 | 390x700 | 2 | 195x350 | 0,0 | 4 |
| iphone14 | 292x633 | 4 | 146x317 | 0,1 | 8 |
| pixel7 | 270x600 | 4 | 135x300 | 0,0 | 8 |
| iphoneSE | 375x667 | 2 | 188x334 | 1,1 | 4 |
| laptop | 960x600 | 3 | 480x300 | 0,0 | 6 |
| 1440p | 853x480 | 3 | 427x240 | 1,0 | 6 |

`ceil`, not `floor`: the buffer then COVERS the canvas with at most one canvas
pixel running off the edge (three of ten profiles), where `floor` would leave an
undrawn gap. Letterboxing was not considered -- Mac rejected it once already, and
the presentation gate holds the remainder under 4 css px.

### The proof: inert where it should be, active exactly where it should be

**PARITY: 17 of 20 scenarios UNMOVED.** Every scenario at the default `native`
(RS 1) is byte-identical -- all five biomes, both time-of-day variants, arrival,
the gas branch, MOUTH, and every DRIVEN scenario (ROVER/drive, ROVER/liquid,
SCORCHED/drive, COMBAT x3). At RS 1 the buffer is full size and the blit is
identity, so the whole composite-order change is provably a no-op there.

**Exactly 3 moved** -- QUALITY/classic, /performance, /low: the only scenarios
where RS > 1, which is precisely where the world grid begins to exist. Re-baselined
deliberately, `--update QUALITY`, in this commit, per OWNERS.md.

**And they moved for the right reason**, which the golden alone cannot tell you.
The S0 instrument's panel B *is* `classic`:

| panel | grid | ink px | 1px runs | off-grid runs |
| --- | --- | --- | --- | --- |
| A native RS1 | 1 | 247 | 909 | 0 / 1197 |
| **B classic RS2, the LIVE renderer** | 2 | **988** | **0** | **0 / 1662** |
| C the S0 simulation | 2 | 988 | 0 | 0 / 1820 |

B was **236 one-pixel runs** before S1 and is **0** after; its ink quadrupled
(247 -> 988) because the machine now rasterises at world resolution and upscales
with everything else. **The live renderer reached the simulation.**

**Honesty on panel A:** at grid 1 the law is VACUOUS -- every run is a multiple of
1 -- so A's zero means nothing and the meaningful figure there is its 909
one-pixel runs. RS 1 has no world grid to be on. The instrument prints the grid
column so this can never be misread as a pass.

**The ruler was wrong once more en route**, and it inflated a real result rather
than hiding one: it was passing the harness's own upscale factor as the lattice
instead of the world grid (`RS * up`), so it read `classic`'s 2px world as if it
were 1px and manufactured 55 phantom one-pixel runs. Trued; B went 55 -> 0. Fifth
recorded instance of this instrument measuring the wrong artifact.

### Cost, measured

`perf-budgets`: **ALL GROUPS INSIDE BUDGET.** The composite blit costs **0.03-0.07
ms** -- at RS 1 the frame pays one extra full-frame copy that did not exist before,
and it is not detectable against a 47-126 ms frame. Going the other way, **RS 2
costs 54% of RS 1** on the same biome (QUALITY/classic 62.95 vs VERDANT 117.27) and
RS 4 costs 23%. The perf payoff both reverted ancestors predicted is real and now
measured rather than asserted.

**Standing gap, pre-existing and not introduced here:** the gas-giant branch
returns before the profiler block, so GAS/jovian reports 0.00 across every column
and is unmeasured.

### The gate

`morph-resolution.test.mjs` (9 asserts, OWNERS: MORPH) holds the composite's shape
as LAWS: gctx is the composite and never the canvas; RS is applied exactly once and
`sizeBuffers` never divides by it; terBuf and frameBuf are both exactly world size;
the present is one nearest blit at `V.BW * RS`; no interpolated present survives;
the scene renders the world THEN the HUD on the canvas; and a resolution change
DROPS the buffer rather than resizing it to itself (which would silently rebuild at
the old resolution). Break-proofed against four distinct classes, each red then
restored **by rewrite, not checkout**.

`surface-quality-contract`'s present law was RETARGETED rather than deleted when
S1 moved the destination -- the law is unchanged, the spelling follows the code,
and the composite's own present is gated by `morph-resolution` so neither half is
left unowned.

## S1a — THE TWO SCALES: CORRECTION, SHIPPED 2026-07-24

**S1 shipped incomplete and I did not catch it before pushing.** The record matters
more than the tidiness here, because of HOW it survived.

S1 moved the projection's OFFSETS into buffer space -- `projX` returns
`V.BW / 2 + ...`, `projY` returns `V.HORIZON + ...` -- and left the SCALE in canvas
space: `* V.ZV`, canvas px per world unit. The terrain kernel divided its own scales
by RS; the sprite projection did not. At RS 2 the world therefore drew at twice its
correct scale. **Measured: the machine sat 46.3% down the frame at RS 1 and 30.8% at
RS 2.**

### Why every gate stayed green

- **The golden cannot see it.** A hash says a frame MOVED. It never says it moved
  WRONGLY. S1's three QUALITY scenarios moved, that movement was expected, and I
  re-baselined them onto the wrong frame and called it intended.
- **The grid law cannot see it either.** A wrongly-SCALED world is still perfectly
  on the grid: panel B read 0 odd runs both before and after the correction.
- **`native` is RS 1**, where every division is by 1, so all 17 default scenarios
  were byte-identical and the arithmetic looked settled.

It was caught by asking a question no gate asked: *does the same world feature land
at the same place at both resolutions?*

### The root cause was a missing name

`V.ZV` silently meant "canvas px per world unit". After S1 the renderer needed
"buffer px per world unit" and **there was no name for it**, so the wrong one was
reachable at every one of 102 call sites. The cure is the name:

- **`V.ZV`** -- the AUTHORED LENS, canvas px per world unit. Sim state, eased per form
  by `updateMorph`, deliberately independent of any graphics setting: deriving it from
  RS would jolt the camera when the player changed a resolution preset.
- **`V.ZVR`** -- the RENDER SCALE, buffer px per world unit = `ZV / RS`. What every
  draw and every projection uses. Derived at the sim's ease AND at the frame head, so
  a frame drawn before the first tick is never scaled by a stale value.
- **`V.RS`** -- mirrored onto the view so `ZVR` is derivable from the sim, which does
  not otherwise know the render resolution.

102 render-side reads swept across six modules. `V.ZV` now survives in exactly three
contexts, and that is a gated law: the ease, `ZVR`'s derivation, and the deliberate
`ZVC` pass that hands the kernel the canvas lens for canvas-authored margins (the far
clip's 120px, which must cover the same WORLD distance at every resolution).

**RS has left the terrain raster entirely.** It carried three separate meanings in
there and the mixture is what broke. It now appears in exactly two places: deriving
the buffer size, and the present blit.

### The proof

| panel | grid | ink px | odd runs | centre (x, y) |
| --- | --- | --- | --- | --- |
| A native RS 1 | 1 | 247 | 0 / 1197 | (0.451, 0.463) |
| B classic RS 2 | 2 | 232 | 0 / 750 | **(0.452, 0.463)** |
| C the S0 simulation | 2 | 988 | 0 / 1820 | (0.403, 0.308) |

**Framing drift native vs classic: (0.0007, 0.0005)** against a 0.01 tolerance --
about one world pixel. The machine is also the same on-screen size again (38px vs
36px, within one world pixel), where before the correction it was 76px.

Panel C is the S0 SIMULATION and is deliberately NOT a control: it renders the whole
scene into a half-size frame without dividing the sprite scales, so its framing
differs by construction. That caveat was written down at S0 and is exactly the defect
S1 then reproduced in the live renderer -- **the simulation's known flaw became the
implementation's real one, and nobody noticed because the numbers agreed.**

**PARITY: 17 of 20 unmoved again** -- the 102-site rename is provably inert at RS 1,
including all six DRIVEN scenarios. The 3 QUALITY scenarios moved OFF the wrong
baseline onto the corrected frame, re-baselined honestly in this commit.

`near-clip.test.mjs` went red and was right to: it pins **RS 2** deliberately and
drives the real `rasterTerrain`, so it was the one gate positioned to notice the
payload contract change. Moved onto the new contract.

**perf, corrected:** ALL GROUPS INSIDE BUDGET. **RS 2 now costs 43% of RS 1** (52.23
vs 120.71), RS 3 27%, RS 4 19% -- cheaper than the 54% measured on the wrong frame,
because that frame was drawing more world than it should have.

### The laws added

`morph-resolution` grew to 14 asserts: the view declares both scales; every `V.ZV`
read is one of the three allowed contexts; the sim eases the lens and derives the
render scale beside it; the frame head derives it too; and `rasterTerrain` never
mentions RS. Break-proofed against three further classes -- a draw scaling by the
canvas lens again (the defect itself), RS creeping back into the raster, and the sim
dropping the derivation.

The instrument gained **LAW 2: RS changes RESOLUTION, not FRAMING**, comparing the
two real panels' centre fractions. That is the measurement that would have caught
this on day one, and it is now run by one command.

## S1b — THE FIGURE, AND THE COVERAGE HOLE THAT HID IT: SHIPPED 2026-07-24

Mac asked two questions in a row that the arc could not answer: *"does this work
with any of the procedural morphs?"* and *"what about planet surfaces, the vessel,
the player NPC, enemies?"* Both were right, and the honest answer to both was **it
was never tested** -- every measurement in S0/S1/S1a is the AUTHORED STARTER, in
BUGGY form, on VERDANT, at RS 1.

### Finding 1 -- procedural morphs are safe, measured

600 builds (200 rolled specs x buggy / walker / ship), extents swept across 32
headings so the number is worst-case rather than a lucky angle:

- **Zero builds threw.** `buildProcBuggy` took every rolled spec; walker and ship
  took every `dims`/`topo`; the dims-less starter routes to `buildRover` as
  [[Critical Rules]] requires.
- **Zero overflow.** Worst procedural extent **58.5 x 37.4** in the fixed 96x84
  buffer. The widest object in the game is a procedural ship.

S1 and S1a are therefore form- and spec-agnostic: they changed the projection and
the composite, and every morph goes through one `renderRoverSprite` and one
`projX`/`projY`.

**But it breaks the S2 plan.** At `ROVER_SCALE * ZVR`, with the landing squash
widening x and the ship's bank rotating the sprite, the worst case at RS 1 is
**129.2 x 85.2 against a 96x84 buffer -- overflowing both axes.** The widest
procedural ship would lose its wingtips, on some seeds, in one form, during one
transient. So sizing the buffer from the live extent is MANDATORY, not tidy-up,
and it must come from the actual faces: 58.5 is a sample over 200 seeds and the
generator can produce more.

### Finding 2 -- THE FIGURE WAS BROKEN AT EVERY PRESET ABOVE NATIVE

`renderRoverSprite(figureBuf, ..., { scale: FIG_PX / 16 })` -- a constant --
blitted 1:1. No render scale anywhere. Before S1 that was correct: `FIG_PX = 20`
canvas px in a canvas-resolution frame. After S1 the world halves at RS 2 and the
figure did not, so after the present **the crew member rendered at twice his
size.** `FIG_PX` is marked *locked with Mac* -- a look he tuned, silently broken.

Fixed at the root: `figPx = FIG_PX / RS` feeds both the raster scale and the
contact-shadow radius, holding the same ON-SCREEN size at any resolution while
keeping RS 1 byte-identical.

### Why nothing caught it, and what now does

**No golden scenario had ever put the player on foot -- at any resolution.** And
separately, **the only scenario ever rendered above RS 1 was a static VERDANT
frame**: no enemies, no wrecks, no cave mouth, no driving, no figure had been drawn
at the resolution this arc exists for.

New **RS2 golden group** (its own group, so a resolution change re-baselines there
and never silently drags the RS 1 goldens with it): `FOOT/native`, `FOOT/classic`,
`RS2/drive`, `RS2/combat`, `RS2/mouth`. The harness learned `scn.onFoot`, which
settles then calls the exported `exitMorph`.

**Break-proofed against the exact defect:** with the fix reverted, `FOOT/classic`
moved (1760b895 -> 143811f5) while **`FOOT/native` stayed byte-identical** and the
other RS2 scenarios did not move -- red on precisely the scenario that should be
red, green on the control, and the blast radius confined to the figure.

**PARITY HELD 25/25.** `perf-budget` went red for the right reason -- golden,
coverage and budgets share ONE partition, so a new group without a budget is a
failure by design -- and RS2 was derived with `--derive --group`, which
merge-writes per the DERIVE ORDER LAW.

### The audit the questions forced

Every sprite blit in the world path, checked for render-scale awareness:

| blit | verdict |
| --- | --- |
| player machine | scales by ZVR (resample fidelity is S2's, size correct) |
| **on-foot figure** | **WAS BROKEN -- fixed here** |
| enemies | correct (`enemyBuf.width * V.ZVR`) |
| departing machine | correct, and already the model S2 wants: rasterises at `ROVER_SCALE * V.ZVR`, blits 1:1 |
| wrecks, extractor, cave mouths | scale off projected world quantities, so they follow |

**Out of scope and unconverted:** the VESSEL view still draws at canvas resolution
(Mac ruled it in scope; it is its own stage, and it carries crew figures through
the same `renderRoverSprite`, so it will meet this same class). The cavern has its
own `PIX = 3`; map, schematic and title are untouched.

## S2 — NEXT

The machine is on the grid but is still relatively 2x large at RS 2, because
`ROVER_SCALE * V.ZV` does not divide by RS. **S2 is THREE changes, not one** -- each moves the machine's screen position if it
is wrong, so they land as separate provable steps rather than one diff with a big
golden move at the end:

- **S2a** -- the parked morph gets its own faces and buffer. It currently reuses the
  live `roverBuf` as-is, so the machine you see on foot is literally the player's
  last raster, frozen in a shared buffer and rescaled at blit time. That only works
  while the raster is at a FIXED scale; the moment S2c rasterises at `ROVER_SCALE *
  ZVR` it double-scales, and the failure drifts as the lens eases. **Parity must not
  move.**
- **S2a -- SHIPPED 2026-07-24.** The parked machine owns its sprite. It used to
  re-blit the LIVE `roverBuf`/`shadowBuf`, so the machine you see on foot was the
  player's last raster held in a shared buffer and rescaled at blit time -- valid
  only while that raster sits at a FIXED scale, and a drifting error the moment S2c
  rasterises at `ROVER_SCALE * ZVR`. Frozen by COPY, deliberately: re-rasterising
  would re-light it with the CURRENT sun, and a parked machine's shading belongs to
  the moment you stepped out. **PARITY 25/25** -- and the two FOOT scenarios added in
  S1b exercise this path, so the decoupling is proven rather than assumed.
  **FOUR paths put the pilot on foot** (`exitMorph`, `forceDismount`, the cavern
  exit, the capture hook) and only two are dismounts that can freeze eagerly, so the
  lazy freeze on the first parked frame is load-bearing: that frame still has the
  machine in `roverBuf`, which is exactly what the old shared read relied on. Every
  path back into a machine thaws, or a frozen sprite would follow you into the next
  one. Three laws, three break classes red.
  **Two of the gate's own assertions were wrong first, both caught by break-proofing:**
  one anchored on a COMMENT, which `stripCode` removes, so it could never pass; the
  other counted the declaration among the thaws, so it could never fire.
- **S2b** -- the buffer sized from the LIVE PROJECTED EXTENT of the actual faces,
  anchor derived. Mandatory per the 129.2 x 85.2 overflow above, and it must gate
  against rolled specs in all three forms, not the starter. **Parity must not move.**
- **S2b -- SHIPPED 2026-07-24.** The buffer is sized from the live faces, GROW-ONLY
  from the authored 96 x 84 / anchor 54 floor. Growing only matters in S2c -- at
  today's `ROVER_SCALE` every one of 360 checked morphs still fits the floor exactly,
  which is *why* **PARITY HELD 25/25**. `morphBound` is a deliberately conservative
  cylinder bound computed from the faces, and the anchor moves ONLY when growth forces
  it, because it is a semantic point (where the machine meets the ground) rather than a
  property of the bounding box.
  New gate `morph-buffer-fit` (6 asserts, OWNERS: MORPH) runs **HEADLESS over 363
  cases** -- the starter plus 120 rolled specs, each in buggy / walker / ship -- and
  projects with the rasteriser's own arithmetic rather than a copy of the sizing rule,
  so a bug in the rule cannot hide behind a matching bug in the check. It asserts
  nothing throws, the bound never underestimates the real extent at any of 48 headings,
  and **the sized buffer contains the sprite at the worst live scale S2c will use**.
  **Three wrong diagnoses before the real one, all recorded because the order matters.**
  Parity moved on every RS 2 scenario and all three COMBAT frames. I first blamed the
  anchor being recomputed per frame -- pinned it to growth, hashes IDENTICAL, wrong. I
  then had the probe say the buffer computed to exactly 96 x 84 with no growth at all,
  which seemed to exonerate the change entirely. Stashing it gave 25/25, so it WAS the
  change. The cause was `Math.ceil(84 / 8) * 8 = 88`: **the 8px quantisation was applied
  to the COMPARISON, not just the allocation**, so the buffer grew four pixels on the
  first frame and every frame after, and the blit scales by the buffer's height.
  **The headless gate could not see it** -- it tests the sizing RULE in isolation and
  says nothing about how `ensureMorphBuffer` uses it. Only the golden caught it. A
  sixth assert now holds the allocation itself, but the division of labour is the
  lesson: a pure-function gate proves the rule, and only a rendered frame proves the
  wiring.
- **S2c -- SHIPPED 2026-07-24, on Mac's eye.** The player morph rasterises at the
  LIVE render scale with the landing squash and the ship's lean BAKED IN, and the blit
  is 1:1. It used to rasterise at a fixed `ROVER_SCALE` into a 96 x 84 buffer and then
  be resampled 96 -> 120 at ZV 1.25, duplicating some source pixels and dropping
  others -- and the pattern churned frame to frame while the lens eased. `tiltBuf` is
  RETIRED with the rotation it existed for: a nearest rotation at an arbitrary angle
  gives irregular pixel shapes whatever the scale, so the old comment claiming *"the
  ship's own pixels do not move"* was only ever true of the margins.
  Gallery at `public/visual-changes/morph-raster-direct/`, shown BEFORE any golden was
  touched, per the lesson recorded at S1. Mac's verdict: **yes**. Ink at RS 2 goes
  232 -> 312 px at the same on-screen size -- more of the machine survives instead of
  being dropped by the resample. Grid law still 0 odd runs; framing drift 0.0054
  against the 0.01 tolerance.
  **23 of 25 scenarios moved -- every group** (only GAS/jovian and VERDANT+arrival held,
  the two frames without a machine in them), so this is the arc's one `--update all`
  and the harness rightly refused the bare `--update` until the group was named.
  `perf-budgets`: ALL GROUPS INSIDE BUDGET. Three laws, two break classes red.
- **S2c (superseded description)** -- the switch to `ROVER_SCALE * ZVR` with squash and lean baked (the
  foundation for that shipped and is proven inert), `tiltBuf` retired. **This one
  moves pixels at RS 1 too**, so it gets a gallery and Mac's eye BEFORE any
  re-baseline.

## OPEN — Mac's calls, not to be invented past

**All five of the original opens are now RULED — see RULINGS above.** What
remains open:

1. **How RS 2 composes with `integerPresentation()`** (2026-07-23), which already
   derives the canvas buffer from the device. Two quantisers in series need one
   owner; this is S1's to resolve and is the one piece of the shape the census
   did not settle.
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
