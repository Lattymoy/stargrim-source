# Renderer Performance Arc

**Status:** RESUMED and largely delivered 2026-07-19. Opened 2026-06-18, paused 2026-06-19,
resumed 2026-07-19. Piece 1 (the terrain worker) is now **retired in place** -- it shipped,
it worked, and the field cache removed the reason it existed. See "2026-07-19: the field
cache, and the worker's retirement" below.
The dedicated performance arc: make the raw-canvas runtime faster **without changing a
single pixel of what stands**. Mac's mandate, verbatim: zero quality change, zero
guesswork, only provably-best changes. Claude leads; Mac approves each piece.

**Where it stopped:** SHIPPED -- Piece 1 (terrain raster moved off the main thread onto a Web
Worker, ON by default, audited byte-identical to the sync path), the surface-entry flash fix,
and the RS-pin governor. Combat went from ~20fps to ~44fps and terrain is off the critical path
(0.07ms). RE-ENTRY if wanted: Piece 2 (the glow/FX cache) is the next move -- morph (FX glows +
enemy sprites, ~17ms) is the remaining ceiling to a locked 60 in heavy fights. Pieces 2-4 stay
specced below, each gated on the profiler still flagging a ceiling. The first step on return is
to profile *inside* morph (glows vs sprites vs the occlusion scan) before writing any cache.

**Decided against a WebGL rewrite** (rationale in [[Rendering & Display]]): the renderer
is a mature CPU software rasterizer whose look is hand-locked piece by piece, so a GPU
rewrite is high-cost + high-look-risk (you would be reimplementing a procedural look in
a different paradigm, pixel-for-pixel, with no abstraction layer to slot into). This arc
instead extracts the wins available **inside the current architecture**, each proven
lossless.

## The two non-negotiables (the gate every piece passes)

1. **Look-parity is law.** Every change produces pixel-identical output, proven by an
   automated before/after framebuffer diff on a fixed (seed, camera, time, scene). A
   piece does not ship until the diff is **zero**. Where a change is lossless by
   construction (same rasterizer code, a gradient baked once), the proof is a direct
   A==B buffer diff. Nothing alters the look. Full stop.
2. **Measure first, never guess.** No optimization is written on a hunch. Every piece
   starts from a **measured baseline** (per-pass cost on target hardware, desktop + mobile) and ships
   only with a **measured delta** proving it actually got faster. If the profiler says a
   suspected hot path is cheap, we skip it and attack the measured top cost instead.

Supporting rules: one piece at a time (baseline -> implement -> parity proof -> perf
delta -> lock -> next; no bulk); each change isolated + reversible (clean commit, push
to main); the existing adaptive render-scale stays the safety net, untouched unless a
piece is explicitly about it.

## What the renderer is (grounded, 2026-06-18)

A CPU software rasterizer, already well-optimized -- the obvious wins are spent, so this
arc is the subtle ones:

- **Terrain:** the voxel heightmap rasterizes per-column/per-pixel into one ImageData via
  a `Uint32Array` view (packed 32-bit writes), typed `Float32Array` depth/height buffers,
  one `putImageData`/frame, upscaled nearest-neighbor from a `1/RS` buffer.
- **Adaptive render-scale (RS):** measures frame interval + render cost (EMA) every frame;
  coarsens terrain resolution when sustained <~42fps, refines on headroom. The safety net
  + the reason terrain is the swing cost.
- **Sprites (rover / walker / enemies):** per-pixel z-buffered scanline fill into ImageData,
  one `putImageData` each. Re-rasterized every frame, per actor.
- **FX:** ~16 inline `createRadialGradient` sites, several in per-particle hot loops
  (booster plumes, bolts, impacts, muzzle flashes). **Not cached.**
- **Scale:** ~44.5k LOC, ~2,600 direct 2D context calls, 61 offscreen 2D buffers, no
  renderer abstraction.
- **Camera:** axis-aligned (no rotation in `projX`/`projY`); the surface camera pans + a
  fixed oblique tilt, `camZ` follows terrain height. (This is what makes a terrain
  scroll-cache *possible* but not trivial.)

Full architecture in [[Rendering & Display]]; long-horizon engine direction in
[[World Architecture Roadmap]].

## The verification rigs (Piece 0 -- they ARE what kill the guesswork)

Nothing else starts until these exist, because they are how every later piece proves
both "faster" and "identical."

### A. Profiling harness (the baseline + each piece's perf delta)
Instrument per-pass cost: `renderTerrain`, the upscale-blit, `renderMorph` (split: sprites
vs FX), and the JS update -- each wall-clock-timed + EMA'd, exposed on `window.__perf`.
Run against a **fixed representative scene** (a seeded surface + a forced combat wave at a
fixed camera, reusing `__runtime.goto('surface')` + a `__dbgCombat`-style force-wave from
the combat-port verification) so numbers are comparable run-to-run. Read on **both desktop
and mobile** -- the budget has to hold on both (mobile the tighter constraint, desktop the
wider headroom; neither is the sole target). Output: a baseline
table of where the frame ms actually goes, which **picks the work order** for the arc.

### B. Pixel-parity harness (the look-parity gate)
For a fixed (seed, camera, time, scene), capture the framebuffer **before** a change and
**after**, diff pixel-for-pixel. Gate: **zero diff**.
- Determinism: the FX use `Math.random` flicker, so the harness **seeds RNG** (a
  deterministic `Math.random` shim) so frames reproduce; the deterministic passes (terrain,
  sprites) diff full-frame to zero.
- Lossless-by-construction changes (the worker runs the same code; a cached glow is the
  same gradient baked once) also get a direct **A==B isolation diff** (gradient vs baked
  sprite -> zero) on top of the full-frame diff.
- No bit-exact-impossible change is planned. If one ever arises, it does not ship on a
  number -- it goes to Mac as a side-by-side, his eye decides.

## Build plan (expected ROI order; Piece 0's baseline can REORDER it)

We attack the measured top cost, not the assumed one. The order below is the hypothesis.

### BASELINE (measured 2026-06-18) -- this REORDERS the plan

First profiler run, driven headlessly to a real planet surface (seed 110762612, planet_0,
no combat), smoothed over ~108 frames via `window.__perf`:

| pass | ms | share |
| --- | --- | --- |
| terrain (computeSun + renderTerrain) | 19.3 | **93%** |
| morph (sprites + FX) | 1.4 | 7% |
| blit (upscale) | 0.03 | ~0 |
| atmo (cloud deck) | 0.05 | ~0 |
| total | 20.8 | -- |

Caveats: headless container CPU, NOT target hardware, so the absolute ms, the fps (43), and
the governor's RS=3 coarsening are container-relative, not a desktop/phone reading. What is
load-bearing is the RANKING, and it is architecture-bound (terrain is a full per-pixel
software raster; morph is a handful of sprites), so it holds on real hardware -- at full
RS=1 terrain dominates harder still.

This first baseline was combat-FREE, which UNDERSTATED the morph/FX pass (the glow/actor
caches' target -- combat FX are not even present idle). Re-measured IN COMBAT (a forced 6-enemy
wave via the `__forceWave` test hook, seed 2024/planet_0, walker form, smoothed over ~35
frames):

| pass (in combat) | ms | share |
| --- | --- | --- |
| terrain | 50.7 | **76%** |
| morph + FX (6 enemies, glows, telegraphs, arena wall) | 16.1 | **24%** |
| blit + atmo | ~0.1 | ~0 |
| total | 66.9 | -- |

The FX pass is **24% in combat, not the 7%** the idle baseline showed (an 11x jump from
1.4ms). (Confound: combat reframes the camera tilt AND it is a different planet, so the
absolute terrain ms also rose; the robust, hardware-independent takeaway is the FX SHARE,
7% -> 24%.)

> **AUDIT 2026-07-19 -- the atmo row of this baseline is MISLEADING, and it cost us.**
> Both tables show the cloud deck at ~0.05ms, ~0% of frame, which is why nothing in this arc
> ever looked at it. That number was measured LANDED AND IDLE. `renderArrivalAtmo` fades the
> deck to clear by hover altitude (`gFade` from `camAlt`), so at rest on the ground the clouds
> are not drawn AT ALL and the profiler was timing an early return. In FLIGHT -- the state
> that was never profiled -- the cruise deck was a full-viewport per-pixel pattern resample,
> every frame, per layer. Mac found it by eye on 2026-07-19 ("heavy throughout and even in
> flight, the ground is buttery smooth") after the terrain had been fixed and the clouds
> hadn't. **The lesson is about the rig, not the clouds: a profiler that only samples one
> game state measures that state, and every pass whose cost depends on the state was
> unmeasured.** Anything read off these tables should be re-checked in flight before it is
> trusted.

**Conclusion (measure-first):** terrain is still the work order (76% in combat, 93% idle), so
the terrain worker (was Piece 3) is promoted to **Piece 1**. The glow + actor FX caches are
**Piece 2** -- NOT dismissed as a "7% ceiling" (that was the idle misread); in combat they are
a real ~quarter of the render. The terrain worker carries the one open behavioral question
(1-frame terrain latency) -- prototype it and prove the desync invisible before committing.

**Piece 0 -- Verification rigs + baseline.** Build A + B; capture the baseline profile on
target. Deliverable: the per-pass cost table + a working zero-diff parity gate.
*Lossless: harness-only + flag-gated, touches no render path. Decides the order of 1-4.*
DONE: the profiler, the headless baseline (idle + in-combat, above), AND the parity gate -- a
flag-gated `window.__terrainParity` dual-render (terrain rendered twice on the same frame,
diffed byte-for-byte across pixels + depth + height). Validated on an animated world: 57 frames
zero diff + a 1-pixel sensitivity probe caught every frame. The earlier "saved golden" plan is
dropped **for a running frame** (camera drift + the `nowT` clock + the render-scale governor
all move one); the in-frame differential needs nothing pinned. Harness:
`test-harness/surface-perf.mjs`.

**Revisited 2026-07-19 — a golden IS viable for a frame that is not running.** The three
objections above are all about sampling the live loop. A capture that does a fresh
`createSurface()`, one `renderSurface()` and injects the clock via `opts.time` pins all
three: the camera has not been ticked, `nowT` is the harness's, and `RS` is still `RS_BASE`
because the governor only coarsens once `dtEMA` climbs past 24ms, which needs slow frames it
has not had. Verified rather than assumed — `test-harness/surface-parity.mjs` re-renders every
scenario twice in one page and repeats the sweep in a second browser session, and refuses to
write a baseline if any scenario disagrees with itself. Ten scenarios (5 biomes, a second
variant, two clocks, arrival cloud decks, the gas backdrop branch) reproduce exactly, and the
gate catches one RGB channel of one palette constant moving by 1.

The two instruments answer different questions and neither replaces the other: the
differential proves the raster is deterministic **per input**; the golden proves a **code
change** did not alter the output. The golden is the prerequisite for restructuring
`surfaceWorld.js` — see the refactor note in [[Surface Integration Arc]].

**Piece 2 -- Glow-sprite cache (FX).** Replace the inline per-frame `createRadialGradient`
calls with a small set of **pre-baked soft-glow sprites** (a white radial-falloff disc
rendered once to an offscreen canvas at a few radii), drawn with `globalAlpha` + a tint
where each glow is needed. Hottest in combat (booster plumes = ~4 gradients/emitter across
feet+fists/walker/frame, + per-bolt / impact / muzzle). **Lossless proof:** the baked sprite
diffs against the gradient it replaces -> zero, then the composite uses the proven sprite.
**Expected win:** kills hundreds of gradient allocs/combat-frame (frame time + GC stutter).
*Low risk.*

**Piece 3 -- Lossless sprite cache (actors).** Each actor (player + each enemy) re-rasterizes
its sprite + shadow every frame. Cache keyed on the pose so a buffer is reused **only when
the rasterized pixels are provably identical** (idle / rooted / sub-pixel-step poses collapse
losslessly; a walking actor whose pixels actually change re-rasterizes). Shadows reuse almost
always. **Lossless proof:** a cache hit must equal a fresh raster bit-for-bit (asserted over
many poses in the harness). **Expected win:** scales with wave size (6 enemies = up to 12
rasters/frame saved when idle/rooted). *Medium; the hit rate is whatever the lossless
constraint allows -- measured, not assumed.*

**Piece 1 -- Terrain rasterization off the main thread (OffscreenCanvas + Worker).** (Listed
in original-draft position below; promoted to Piece 1 by the in-combat re-rank above.) The
terrain re-rasterizes fully every frame on the main thread and is the swing cost. The camera
is axis-aligned + the pass is self-contained given (camera, sun, heightmap), so it moves to a
worker: rasterize there, transfer the bitmap back, composite on main. **Lossless by
construction** (same rasterizer code + inputs -> identical bitmap; proven by an A==B diff of
worker-vs-main output). **Expected win:** unblocks the main thread -> a real main-thread
frame-time cut on both desktop and mobile (most pronounced where cores are scarce, e.g. a
2-core phone), *keeping the exact look*. **The one tradeoff to
MEASURE, not assume:** a **1-frame terrain latency** (terrain composites one frame behind the
camera). Slow pan = invisible; fast pan could desync terrain from sprites by a frame.
**Gate:** capture fast-pan frames, check for visible desync; if visible, mitigate (advance the
worker's camera one frame on the predicted pan); if it cannot be made invisible, it does not
ship as-is. *Medium-high effort, low look-risk, explicit latency gate.*

*Execution (audit-locked, root-cause, no band-aids).* The extraction is NOT a clean function
move: `renderTerrain` (L897-1298) leans on `elevAt`, which has 54 call sites (52 in
physics/walkable/zones) and passes extra returns through module-global scratch vars
(`_riverLava`/`_riverSpill`/`_lavaSpill`/`_contElev`) that GAMEPLAY reads (the rover
lava-damage check at L3937), so the terrain parity gate (pixels only) does not cover it.
Staged: **A** move the pure-noise base (hash/vnoise/fbm/ridged/ihash/ss/cellEdge/mixc) -- DONE,
byte-identical, imported, parity green; **B** refactor the scratch side-channels into elevAt
RETURNS (out-param for the ~3 readers; the other 51 callers unchanged) -- B1 DONE: one reusable
`_terrAux` object replaces the 4 module globals, verified by diff (faithful 1:1 substitution) +
a 12-world biome sweep (lava/temp/barren/ice all zero-diff). B2 DONE: the 27 terrain constants,
the 12 leaf field fns + the baseElev cache, and elevAt + roverGroundH + the 5 biome amounts all
moved into the kernel (byte-identical), amounts set per-surface via the kernel's `configure()`
with surfaceWorld importing them as live bindings; verified by the biome sweep (correct tags +
zero-diff). C DONE: renderTerrain's per-pixel raster moved into the kernel as `rasterTerrain(ctx)`
(C1 the render palette + surf-animation constants; C2 the raster body byte-identical, with the
per-frame inputs (camera/projection/render-scale), the per-surface palette, and the output buffers
threaded in via a ctx object; surfPhase + a kernel-side nowT moved with it; the blit stays on the
main thread, so renderTerrain is now a thin wrapper -- build ctx, raster, blit). The kernel now owns
the ENTIRE terrain pipeline (compute + raster); surfaceWorld only feeds inputs and blits.
**D DONE + SHIPPED ON (`7ccc19c` built flag-off, `dd728bb` flipped the default ON after Mac's
feel-test).** The worker: rasterTerrain runs on a Web Worker
(`terrainWorker.js`); the main thread ships the per-frame inputs + palette as plain data and the
output buffers as transferred ArrayBuffers, and blits the most-recent completed terrain. The host
(`terrainWorkerHost.js`) double-buffers the transfer pool (one set is with the worker while the
other is held + blitted, ownership ping-pongs on reply); a gen counter drops a stale-sized render
after a render-scale change, and a render-scale change renders that one frame synchronously to
avoid a blank flash. SUN is reproduced via `computeSun(tod)` and amounts via `configure()`, so no
lighting/amount serialization. The depth + height buffers round-trip back so the rover still
occludes against terrain. ON by default (falls back to the sync path where Worker is unavailable);
`?worker=0` disables per-load, `window.__terrainWorker(false)` at runtime. Verified side-by-side on
a heavy world: default (worker) 60fps / main-thread terrain 0.09ms vs `?worker=0` (sync) 25fps /
28.7ms -- the raster is off the critical path, no errors, terrain matches the sync path (no
structural diff).
Verification across the arc is two-pronged: a TEXT-DIFF of moved code (byte-identity -> correct for ALL
inputs, covering branches a runtime sweep misses) PLUS a 5-biome parity sweep
(lunar/barren/ice/lava/temperate); C2 also got a true old-vs-new screenshot (no structural diff).

**Piece 4 -- Terrain scroll/reproject cache (ONLY if still the ceiling after the worker).** Static
terrain + a panning camera -> rasterize wider than the screen + reuse across frames,
re-rasterizing only newly-revealed strips. Gated on the profiler still flagging terrain after
the worker. Harder: the oblique projection + `camZ`-follows-terrain means a pan is not a pure
screen translation, so the reproject + the reveal seams need care, and the live rover
occlusion still needs the per-frame depth pass. **Lossless proof:** the reused+reprojected
region diffs zero vs a full re-raster. *High effort, gated, only if measured necessary.*

**Out of scope for "zero quality change" (a SEPARATE decision):** smoothing the adaptive-RS
pops (a look-ahead so RS coarsens *before* frames drop). That *improves* perceived quality but
*changes* visible behavior (when resolution shifts), so it is not part of a "change nothing
visible" arc -- raise it on its own if wanted.

**Piece 1 close-out profile (2026-06-19):** with terrain off-thread, a forced 6-enemy wave runs
~44fps -- terrain 0.07ms (done), morph ~17ms (essentially the whole frame now: enemy sprites + FX
glows). This confirms the in-combat re-rank above: the glows (RS-independent, the bulk of morph)
are the ceiling, so Piece 2 (the glow cache) is the gated next move -- pending Mac's call on whether
~44fps in the heaviest 6-enemy fight is acceptable or worth pushing to a locked 60.

**Adaptive-RS governor, pinned at RS_BASE when the worker is on (`2c32c82`):** with terrain
off-thread, RS barely moves the main-thread cost (only the crest-occlusion scan in renderMorph
scales with RS -- it walks the BH/RS x BW/RS depth/height buffers, a small slice; the glows dominate
and are RS-independent), so the governor (raising RS on dtEMA/fps) was ratcheting RS to RS_MAX in
fights -- blocky terrain for ~no fps gain, stuck because `renderEMA<7` could not refire under a
~17ms morph. It now holds RS_BASE while the worker is on (snaps back if a worker-off stretch left it
cranked; worker-off path unchanged). Distinct from the look-ahead smoothing above (still out of scope).
AUDITED 2026-06-19: worker-off branches are byte-identical to the pre-change governor; RS is written
in only 4 places (decl, governor x3, createSurface), all consistent; toggling the worker on snaps RS
4->2 (verified), toggling it off resumes the governor (RS climbs 2->3->4, verified). One benign
caveat: `qCooldown` freezes while the worker is on (the worker-on branch never decrements it), so the
*runtime* `__terrainWorker(false)` toggle takes a few seconds to start cranking RS; the shipped
`?worker=0`-at-load path is unaffected (qCooldown drains normally from createSurface). Dev-only, not
worth a change unless the toggle's resume lag ever matters.

## 2026-07-19: the field cache, and the worker's retirement

The terrain raster re-derived the elevation field from ~25 noise functions for **every march
sample, every frame** -- 58,560 samples at 480x270/RS2, 74ms of the frame. The field is static
for a given surface, so that was the same answer recomputed each time the camera moved a pixel.
It is now baked per world cell into a residency ring and read back: **ROCKY 199ms -> 46ms,
SCORCHED 374ms -> 93ms.**

**It is not a heightmap, and that is the whole finding.** The field functions are DUAL-PURPOSE:
they return a height AND write shade side-channels the shader consumes. Caching height alone
and skipping the calls puts VERDANT 44.87% of pixels wrong -- and that error does NOT shrink
with a finer cell, which is how it is told apart from sampling error. Eight channels are baked
(`wz`, `gh`, `cv`, `contElev`, `riverDist`, `lavaG`, `lavaSpill`), biome-gated so no world pays
for a channel it never reads. Three separate functions turned out to be dual-purpose --
`contElev`, the river signals, and `cv` (crater bowls feed the ambient occlusion, not just
height) -- and the pattern is the finding, not the instances.

**Discontinuities cannot be interpolated.** `riverLava` steps at the lava edge, and its error
refused to converge: 0.451 at 1u, 0.450 at 0.5u, 0.599 at 0.25u. A finer cell narrows the bad
band without shrinking the error, which is the signature. `riverField` was split into a
continuous `riverDist()` plus a shared `riverSignals()`; the cache stores the distance and
re-derives the signals through the field's own law. **0.451 -> 0.004.**

**Cell size: 0.5u, and the metric that chose it was nearly the wrong one.** The HEIGHT error
said 1u was fine everywhere but ice. The PIXEL error said 1u costs ROCKY 6.28% and SCORCHED
6.82%. The shader reads the field's SLOPE, and a slope is a difference of two heights, so an
error small against the terrain is large against the shaded quantity.

**THE WORKER IS OFF (`?worker=1` restores it).** It was never the goal -- it was a workaround
for a raster too slow to run inline, and it buys smoothness with lag: it blits the most-recent
COMPLETED terrain, so the ground always trails the foreground by one worker render. Every "the
land lags" report across this arc is that trade, not a bug. Terrain now rasters in the frame,
so the ground is exactly as current as everything standing on it. With the worker off the
adaptive resolution governor comes back to life (it was pinned while the worker ran) and
coarsens per device: roughly RS 3-4 on ROCKY, 4-5 on SCORCHED.

**Why it read as better QUALITY, which is the most important entry here.** On the numbers the
cache should look slightly WORSE -- bilinear differs from live evaluation on ~2% of pixels.
Mac's verdict on device was "this looks insanely better quality". The cause was never fidelity:
at 200-400ms the worker produced ground at 2-5fps under a 60fps foreground, sliding beneath
everything standing on it. **Every measurement taken while building this arc was a STATIC
FRAME** -- pixel diffs, fingerprints, per-biome error, all one frame with a fixed camera -- and
the real win was temporal, so none of them could see it. The rig could not have predicted the
result the player actually got.

**Dead hypotheses, recorded so they are not re-derived.** The residency ring first measured
1.3x, and the cause was none of: the missing diagonal in the want list, a hidden-class
transition from adding `ci`/`cj` after construction, or the resolve arithmetic (hoisting it
per-column changed nothing). It was that chunks were read straight out of an array holding
nulls AND objects, so the read was typed generically and every property load in `sampleChunk`
went megamorphic -- 117ms a frame. Routing through one monomorphic binding: **1.3x -> 4.3x**,
and it sped the single-chunk path up too, so it was never a grid workaround.

**Clouds (same day, after the terrain).** The cruise deck filled a repeating pattern with the
~9x scale already on the transform, so the browser resampled per destination pixel across the
whole viewport, every frame, per layer. The scale factors are constant, so the magnification
never needed redoing. Tiling into a texel-sized buffer and magnifying with one `drawImage`
takes a 480x270 viewport from 130k resampled pixels per layer to 2.3k. Separately, the arrival
cloud textures (six-octave fbm at 220x220, three per world and ten per gas giant) were built
lazily on the descent's FIRST frame -- a synchronous stall inside 5.5s of authored animation
with nothing to hide behind. They now build in the scene's `enter()`.

**Still open:** the march itself is untouched. At RS2 with the field free, ROCKY still costs
35ms, so the per-column occlusion walk and the shading are what stand between inline terrain
and RS2. Piece 2 (the glow + actor FX caches, ~24% in combat) was never started.

## Open questions / decisions (raise with Mac)
- **The budget per platform:** what is the fps floor on desktop and on mobile (they differ in
  headroom)? Picks the baseline + defines "fast enough" on each; a piece is done only when it
  holds the bar on the tighter platform (mobile), with desktop confirming headroom.
- **Worker latency (Piece 1 Step D -- DECIDED, shipped ON `dd728bb`):** NOT a fixed 1-frame lag.
  The worker produces terrain at its OWN render rate, so in light scenes it keeps up (~60fps terrain,
  indistinguishable) but in heavy combat the terrain trails the smooth-60fps foreground (terrain
  updates at ~its render rate while rover/FX/UI stay 60). Mac felt the live build and shipped it ON
  by default ("so crisp"): smooth-foreground-with-trailing-background beats uniformly-choppy.
  `?worker=0` is the escape hatch. This was the one place the arc touched behavior.
- **The "done" bar:** DECIDED -- a hard 60fps floor on **both desktop and mobile**. A piece is
  enough when it holds 60 on the tighter platform (mobile) without regressing desktop; headroom
  beyond 60 is a bonus, not the target. (Mac, 2026-06-18.)

## Verifying without running the game (the test approach)
The runtime can't be playtested headless past the flight scene easily (no real landed body
without the descent flow), but the surface scene **can** be reached for capture via
`__runtime.goto('surface')` + a forced wave (the `__dbgCombat`-style hook from the combat
port). Both harnesses build on that: parity = capture-and-diff there; profiling = the per-pass
readout there. Profile on both desktop and a representative mobile device; the tighter mobile
budget is the binding bar, desktop confirms the headroom.

## Key files + anchors
- `src/space/terrainKernel.js` -- the terrain pipeline, extracted here (Piece 1 Steps A + B1 + B2 + C):
  `computeSun` + 8 noise helpers (hash/vnoise/fbm/ridged/ihash/ss/cellEdge/mixc), the 27 terrain
  constants, the 14 field/elevation fns (baseElev, the crater/volcano/river/barren/ice fields,
  temperateField, lavaHeat, elevAt, roverGroundH), and `configure({craterAmt,barrenAmt,iceAmt,
  lavaAmt,tempAmt})` which surfaceWorld calls per-surface to set the biome amounts. surfaceWorld
  imports the amounts back as LIVE bindings. The kernel imports nothing from surfaceWorld (no
  cycle). riverCarve + iceBase are kernel-internal (only temperateField/roverGroundH call them).
  Step C added `rasterTerrain(ctx)` (the per-pixel raster, reading per-frame inputs + the palette +
  the output buffers off `ctx`), the kernel-internal `surfPhase`, and a kernel-side `nowT` set per
  frame from `ctx.nowT`; the worker (Step D) runs rasterTerrain off-thread -- see `terrainWorker.js`.
- `src/space/surfaceWorld.js` -- `renderTerrain` (~440, now a flag-gated dispatcher: when the worker
  flag is off it builds the ctx, calls the kernel's `rasterTerrain`, and blits with `putImageData`
  -- the byte-identical sync path; when on, `renderTerrainWorker` submits to the host and blits the
  most-recent completed terrain). The `USE_WORKER` flag (~441) reads `?worker=1` and is also
  toggleable via `window.__terrainWorker(on)`.
  `sizeBuffers` / `terData32` Uint32 view, the adaptive-RS governor, `depthClipDraw`, `renderMorph`,
  the FX gradient sites (grep `createRadialGradient`). The reusable `_terrAux` aux object (the B1
  out-param that replaced the 4 module-global terrain scratch vars) is declared at ~121.
- `src/space/terrainWorker.js` -- the Web Worker (Step D). Imports rasterTerrain/configure/computeSun
  from the kernel; per message it reproduces SUN (computeSun(tod)) + amounts (configure), rebuilds
  typed-array views over the transferred buffers, runs rasterTerrain, and transfers the buffers back.
- `src/space/terrainWorkerHost.js` -- the main-thread host (Step D). Owns the Worker + a
  double-buffered transfer pool (`tick` submits a frame when the worker is idle and returns the ready
  set to blit; `needsSyncFrame`/`notePrimed` handle the render-scale-change resync; `gen` drops a
  stale-sized render; `invalidate` (called in createSurface) drops the held terrain on surface entry
  so a persisted worker never blits the previous surface for a frame; `dispose` tears the worker down
  when the flag is toggled off). Audited 2026-06-19 (byte-identity proven, lifecycle sound).
- `src/morph/rover.js` -- `renderRoverSprite` (~571, the per-pixel z-buffer), `renderRoverShadow`.
- Verification hooks (all on `window`): `__perf` (profiler), `__terrainParity` (the look-parity
  gate) + `__forceWave` + `__combat`, `__biome` (active biome amounts -- tags a parity sweep),
  `__terrain` (raw buffer). Harness: `test-harness/surface-perf.mjs` (in-combat baseline + parity
  gate); the throwaway multi-biome sweep pattern is in the Step B commits.
- [[Rendering & Display]] (renderer architecture), [[World Architecture Roadmap]] (engine direction).

## Resume cold (checklist)
1. Read this doc + the Dashboard row.
2. Is Piece 0 (the harnesses) built? If not, that is the start -- nothing else is valid without the
   baseline + the parity gate.
3. Read the baseline table -> attack the measured top cost (the P1-P4 order is the hypothesis, not
   a fixed sequence).
4. Per piece: baseline -> implement -> **zero-diff parity proof** -> measured perf delta -> gates
   green -> lock -> next.


## 2026-07-22: quality belongs to the player

The adaptive render-scale governor is removed. Surface resolution no longer changes because the player moves, combat becomes expensive, or a frame-time EMA crosses a threshold. The default is **Native (RS 1)**. **Classic (RS 2)**, **Performance (RS 3)**, and **Low (RS 4)** are explicit persistent in-game presets.

Distant-terrain presentation is independent: **Crisp** is the default; **Smooth** interpolates only the far band. Perspective-aware march spacing remains because flattening it previously added about 50% raster cost without changing measured far- or mid-band output. Frame timing remains observable, but it has no authority over image quality.

## 2026-07-22 audit follow-up: static quality gate

[[Surface Quality Audit 2026-07-22]] adds the missing enforcement: the live flight/combat rig now fails unless Native remains RS 1 under load. Performance remains measurable, but it cannot mutate visual quality. Performance and Low also join the deterministic framebuffer golden, and the animated settings hitboxes now share the panel's draw translation.
