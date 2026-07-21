# Space Map Arc

**Status:** SHIPPED + DEEP-AUDITED (Phases 1-5). Header added 2026-07-21 from the doc's
own phase plan and the [[Dashboard]].

The three-tier top-down map system: the foundation of the entire space
gameplay layer. Star -> Galaxy -> Universe, each a deterministic view of
one persistent cosmos.

## The hierarchy

| Tier             | What                                                                                                               | Mode                                             |
| ---------------- | ------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------ |
| **Star map**     | The current solar system (star/black-hole center, planets on orbits, station, stargate). Reads `generateSystem()`. | Nav UI only (not piloted)                        |
| **Galaxy map**   | A full galaxy of seeded system-nodes (star sprites), black hole at center, layout shaped by galaxy type.           | Nav UI picker **and** piloted top-down traversal |
| **Universe map** | A near-infinite field of seeded galaxy-nodes (galaxy sprites).                                                     | Nav UI picker **and** piloted top-down traversal |

Galaxy and universe are the **same component** (seeded node field + pan/zoom

- target-a-node + pilot-across), differing only in node sprite and scale.

**Update (2026-06-17, galaxy ship-traversal):** the "pilot-across" idea is now built
for the galaxy tier, but NOT as the old free-pan-+-select map. The galaxy is a
**vessel-traversal space**: your ship orbits a system and you tap to fly it between
systems (the in-system `transit.js` core at galaxy scale). The **universe** tier
diverges: **abstract pan only, no ship** (Mac's locked call). They stay the same
`GalaxyMap` render/zoom component, but the galaxy zoom now floors at `Z_CROSS`: you
cannot zoom out into the universe, which is reached only through the black-hole-core warp
(the zoom-out preview was removed 2026-06-18). See **Galaxy ship-traversal** at the end of
this doc.

## Two load-bearing ideas

1. **Nested seeds = one persistent deterministic cosmos.** `universeSeed`
   lays out galaxy-nodes (each a `galaxySeed`) -> each galaxy lays out
   system-nodes (each a `systemSeed`) -> `generateSystem(systemSeed)`. Same
   root seed, same universe, forever. The infinite universe is generated per
   visible chunk (chunk seed = `mixSeed(universeSeed, chunkX, chunkY)`), so
   it is endless but cheap and reproducible.
2. **Self-similarity.** A galaxy rendered small _is_ a universe node sprite.
   One galaxy renderer serves the galaxy tier (full screen) and the universe
   node (tiny). The universe sprite is a stripped, cached render of that galaxy:
   no system nodes, no star-dust points, no carve, and no black-hole sprite --
   just the smooth haze, smooth-scaled (not nearest-neighbour) and rendered at a
   resolution bucket near its on-screen size so it reads crisp rather than
   pixelated. The galaxy-view core treatment (carve + diskless field) is
   galaxy-tier only; universe galaxies are clean glowing cores.
   (uni-sprite clarity pass 2026-06-18.)

## Galaxy types (real morphologies)

`spiral`, `barred` (Milky Way), `elliptical`, `lenticular`, `irregular`,
`ring`. The type drives node distribution (arms / bulge / bar / smooth blob
/ clumps / annulus) and the small sprite. Central black hole in every galaxy
(as-built 2026-06-17: was a ~50% roll on irregulars). See [[Universe Objects]].

## Module dependency graph

```
rng.js (makeRng)            systemGenerator.js (generateSystem, pickStarClass)
        \                          /
   map/cosmosSeeds.js (mixSeed, childSeed)
        |
   map/galaxyGen.js  ---------------+
        |                           |
   map/universeGen.js (Phase 3)     |
        |                           |
   map/galaxyRender.js (Phase 2) <--+  (full-screen + universe node sprite)
   map/starMapRender.js (Phase 4)
        |
   map shell / scene: pan, zoom, chunk query, hit-test, pilot marker,
   target select, descend/ascend stack (Phase 5)
```

## Phase plan

- **Phase 1 (DONE):** data layer. `cosmosSeeds.js` (seed nesting),
  `galaxyGen.js` (6 types, type-shaped nodes, class-consistent with the
  systems they descend into). Pure, harness `space-map.test.mjs` (15).
- **Phase 2 (DONE):** `galaxyRender.js`. `galaxyDensity` (pure morphology
  field) drives haze + core bloom + dust lanes; star-dust rejection-sampled;
  navigable nodes as class-coloured markers; black-hole sprite at centre; LOD
  by size so it doubles as the universe node sprite. Tuner GALAXY entry (all
  six types). Harness 22.
- **Phase 3 (DONE):** `universeGen.js` (chunked infinite field, mixSeed per
  chunk, `galaxyTypeOf` consistency) + `universeRender.js` (each node a cached
  shrunk Phase 2 galaxy sprite, LOD dots->sprites, world-unit pan/zoom). Tuner
  UNIVERSE entry. Harness 26.
- **Phase 4:** star map renderer (top-down system from `generateSystem`,
  nav overlay).
- **Phase 5:** map shell - pan/zoom camera, LOD node draw, hit-test, pilot
  marker, target selection, descend/ascend tier stack, wired to the stargate
  exit and the flight view.

## Phase 1 audit (2026-05-29)

Verified by probe + harness: determinism holds; the seed hash is high
quality (avalanche 15.9 / 32 bits, zero collisions over 200k sequential
inputs); the per-node star class matches `generateSystem` exactly and the
aggregate distribution matches the weights to within 2%; no LCG first-draw
bias; no degenerate galaxies.

Fixes applied:

- **Names** are now `PCG-<seed base36>` (unique per uint32 seed). The old
  `seed % 100000` repeated every 100k seeds.
- **Rim soft-clamp.** `clampDisc` used to hard-pin overflow nodes onto the
  exact `r=1` circle (4.3% of irregular, 1.7% of spiral nodes), a false
  rim. It now compresses the outer band into `[0.92, 1.0)` by overshoot, so
  nothing sits on the rim (verified max r < 1.0).
- **Spiral radius** clamped to `>= 0` (gaussian jitter could push a
  near-center node to a negative radius = reflection through origin).

Known limit (accepted, documented): the system seed is a uint32, so across
the near-infinite universe ~0.03% of nested seeds collide (birthday-paradox
rate, not a hash defect), meaning a handful of systems are byte-identical
somewhere. Bounded by `generateSystem` taking a uint32; not fixable without
widening that contract.

Harness `space-map.test.mjs` now 19: adds aggregate class distribution,
rim-clamp invariant (max r < 1.0), per-type param ranges (all six), and
name uniqueness.

## Principles

- Data layer pure + Node-tested before any renderer is built.
- Node star class MUST equal `generateSystem(node.systemSeed).center.class`
  (shared `pickStarClass`) so a node's sprite never lies about its system.
- Determinism is sacred: same seed, same cosmos, verified by harness.

## Map backdrops (shipped)

Parallax backdrops in `src/space/map/mapBackdrop.js`, opt-in so they never
touch the universe sprite path:

- **Galaxy** (`drawGalaxyBackdrop`, `renderGalaxy` via `spec.backdrop:true`):
  deep-space fill + near-fixed intergalactic starfield + a scatter of
  distant galaxy-cluster smudges at moderate parallax (pan + zoom response
  scaled down so they sit behind the galaxy). Clusters are synthetic-from-
  seed today; the fn also accepts a real-neighbours array, so the Phase 5
  map shell can pass the galaxy's actual universe neighbours (the smudges
  in the distance become places you can fly to). Haze is alpha-blended over
  the backdrop (separate canvas) instead of `putImageData`, preserving the
  transparent-void sprite path. Tuning: BG_BRIGHT/BG_DUST/BG_CLUSTERS/
  BG_PARALLAX.
- **Universe** (`drawUniverseBackdrop`): base fill + vignette + two endless
  cell-hashed parallax layers (slow far starfield, dimmer distant galaxy
  smudges) drifting at a fraction of camera pan; navigable galaxies read as
  the near layer. Endless via `mixSeed` per-cell hashing with a cell-count
  guard for extreme zoom-out. Tuning: BG_BRIGHT/BG_DUST/BG_FAR/BG_PARALLAX.

Both verified by executing the renderers under a canvas mock (no throws,
all galaxy types + universe at multiple zoom/pan).

## Star map (Phase 4, shipped)

`src/space/map/starMap.js` `renderStarMap({ seed, zoom, panX, panY, time, tuning })`:
top-down single system from `generateSystem()` + `computeOrbits(time)`.
Layers: deep-space starfield backdrop, faint orbit rings, asteroid-belt
speckle annulus, planets as star-lit shaded colour discs at nav scale
(NOT real scale; celestial-sprite swap deferred to Phase 5 pending the
flight-view seed mapping), moon/station markers, real cached star sprite
at centre, real cached stargate sprite at the system edge (fly-out point).
World-unit pan + zoom (same primitive as galaxy/universe). Per-seed cache
of system + star/gate sprites. Tuner STAR MAP body with orbital-time
animation (TIME_SCALE \* ROT).

Fixed alongside: the flat-RANGES key collisions the map tier exposed.
`buildSliders` now honours a per-body `ranges` override; galaxy/universe
carry NATIVE overrides (180/200 were clamped to 96 on body switch via the
shared NATIVE [16,96]) and starmap carries NATIVE + SPAN overrides.

## Deep audit (2026-05-29)

Whole arc + tuner audited before the celestial-polish phase. Result: data
layer + renderers determinism-clean (`space-data` 43, `celestial` all green,
`space-map` 26), all 17 tuner bodies + 3 map tiers execute without throwing
under a canvas mock at multiple zoom/pan/time.

Bug class fixed (flat RANGES + build-time clamp): slider names are shared
across bodies, so a reused name with a different range, or a default outside
its range, silently breaks. Found + fixed: CORE (3-way collision), NATIVE
(galaxy 180 / universe 200 clamped to 96 on body switch), SPAN (star map
~1300 vs universe 2-16), PULSE (cracked default 3 vs range 4-16). Now
guarded permanently by `test-harness/tests/class-editor-audit.mjs` (in `test:fast`): it
runs the tuner init under a DOM mock and asserts no duplicate ranges, no
out-of-range defaults, no unresolved/dead sliders.

Star-map follow-up noted for polish: it draws its own seeded starfield and
ignores `sys.bgStars`; using `sys.bgStars` would match the flight view.

## Phase 5: interactive overworld map (galaxy + universe, one zoom) — shipped (2026-06-01)

The galaxy and universe tiers are now a single continuous interactive map, built in
`prototypes/galaxy-overworld.html` and then extracted into a reusable module. This is
the "map shell" Phase 5 described, minus the star-map tier and the flight handoff
(next).

### Unified opaque field (the key visual change)

`galaxyRender.js` `spec.backdrop:true` now writes ONE opaque field: deep-space base
(`_bg=[3,4,11]`) blended UP toward the galaxy colour by intensity, so the faint
outskirts ARE the background. This replaced the old "haze sprite composited over a
separate backdrop" approach, which read as a blob stamped on a background with a hard
edge. The galaxy now dissolves seamlessly into space. The separate haze-canvas
composite (`ensureHaze`/`_haze`) is gone.

- Cheap: rendered at low resolution (`HAZE_N=96` height) and upscaled smooth, ~9-17ms
  vs ~170ms full-res per-pixel. Bright system glows are composited crisp on top.
- **Full-screen / non-square.** `renderGalaxy` and `renderUniverse` gained an optional
  `NATIVE_W` (and `drawGalaxyBackdrop`/`drawUniverseBackdrop` gained `w`/`h`): width is
  tied to the viewport aspect, the unit scale stays tied to HEIGHT, centred on the
  canvas centre. So the field fills wide PC screens (no centred-square black bars) and
  portrait phones, while the galaxy stays the right size. **Square is the default**
  (NATIVE_W absent) so the universe sprite path + class-editor are byte-identical
  (sprite hashes `194714409` / `2530356191`, universe-square `2028988260`).

### Galaxy zoom floors at the full-galaxy frame (universe is warp-only)

`cam.zoom` no longer spans both tiers. In the galaxy the zoom floors at `Z_CROSS=0.6`
(`applyZoom` clamps the galaxy-mode minimum to `Z_CROSS`; only the universe mode reaches
`Z_MIN 0.04`), so you can zoom out to your full galaxy but **not** out into the universe.

- **Universe is reached only through the black-hole warp** (`enterUniverse`), never by
  zooming out. Removed 2026-06-18 (Mac): the free zoom-out preview spoiled the mystery of
  what awaits beyond the black hole. The old seamless-crossover machinery (mapping the
  galaxy pan/scale onto the universe sprite at `Z_CROSS`) is moot -- and it never lined up
  cleanly anyway (the sprite scales with the galaxy's universe radius `home.r`, the galaxy
  view is a fixed screen size, so the home galaxy popped bigger as you crossed).
- **Returning:** in the universe view (entered via the warp), zooming back in past
  `Z_CROSS` returns to the home galaxy (`_updateMode`; re-centres on the home seed, never
  adopts a panned-over galaxy -- inter-galaxy travel is the warp, not a zoom-in). The
  universe-zoom scale (`UZK=33`) still sizes the universe sprites.
- **Hard cut** (the cross-fade was removed per Mac): `render()` branches purely on `mode`,
  so the galaxy field and the universe galaxy-sprites are NEVER shown together.
- **Pinch-to-zoom (mobile):** the pointer handler tracks a pointer map — two fingers =
  pinch zoom (distance ratio), one = pan, lifting one finger after a pinch resumes pan
  (no stray tap). Wheel zoom shares the same `applyZoom`.
- **Occupancy indicator:** HUD line `IN: <galaxy> > <system>` (galaxy view) /
  `IN: <galaxy> (home galaxy)` (universe). ASCII glyphs only (the pixel font has no
  bullet/chevron).

### Universe field: links + spacing (replaces the cosmic web)

> **Links superseded (2026-06-16):** the galaxy↔galaxy links are now a deterministic
> **Relative Neighbourhood Graph** drawn in the pixel-hyperlane look — the real warp
> route web (see [[Warp & Travel]]), replacing the nearest-neighbour `BG_LINKS` lines
> described in the first bullet below. The CHUNK spacing below is unchanged.

- Galaxies are connected by faint lines (`renderUniverse`, `BG_LINKS`): every galaxy
  links to its nearest neighbour unconditionally (no orphan), plus a 2nd if close,
  fading with distance; the neighbour search queries a CHUNK-padded region so
  edge-of-screen galaxies still link to off-screen neighbours. The cosmic-web backdrop
  is off for the universe tier (`BG_WEB:0`).
- **Spacing:** `CHUNK` 1.0 -> 2.6, exactly 1 galaxy per chunk (was 1-3) jittered near
  the chunk centre. Measured min neighbour distance ~1.9 world units, 0 overlaps, 0
  link-orphans, deterministic.

### GalaxyMap module (the reusable component)

`src/space/map/galaxyMap.js` — the whole overworld map as a mountable class
`GalaxyMap` (+ `GALAXY_MAP_TUNING`). It owns all state (cam/uni/home/mode/seed/galaxy/
selection/textures), takes `ctx,W,H` per `render()`, exposes `pointerDown/Move/Up`,
`applyZoom`, `setViewport`, lifecycle (`buildGalaxy`, `setHomeBySeed`, `setHomeNear`,
`newRandomGalaxy`, `cycleType`, `triggerTravel`) and `onSelect`/`onTravel` callbacks.
**No DOM-by-id, no RAF, no canvas ownership** — so multiple hosts mount it (one source
of truth). `prototypes/galaxy-overworld.html` is now a 159-line thin shell wiring
DOM -> GalaxyMap (was 578 lines). This is the component the flight prototype will mount.

### Bugs found + fixed this arc (all in motion / on real viewports, invisible to

static desktop testing)

- **Galaxy texture clipped to a centred square** on wide screens (rendered into a
  square buffer, blitted as a square) — system glows showed full-width but the haze
  didn't ("black bars with stars but no galaxy"). Fixed by non-square `NATIVE_W`.
- **Vertical squish on portrait/narrow viewports.** `renderUniverseMode` clamped
  `NATIVE` and `NATIVE_W` independently with `Math.max(220,...)`; on narrow screens the
  width floored to 220 while the height kept scaling, breaking the canvas aspect so the
  W×H blit stretched vertically (390x844 -> 12.8%, 360x640 -> 22%). Desktop 16:9 stayed
  above the clamp on both axes, so it ONLY showed on mobile. Fixed: clamp height-res
  only, derive width = round(nh\*W/H) so the canvas aspect is always exactly W:H.
- **Universe stars missing left/right** on wide screens: the cell-hash backdrop layer
  computed a single square half-width (`span/2zoom`) for both axes, so cells beyond it
  in X were never generated. Fixed: X half-extent scales by `w/h`.
- **`pickHomeNear` could return null** (~1.1%): its ±1 query window was smaller than
  the galaxy spacing (~CHUNK), so on universe->galaxy re-entry the home galaxy
  occasionally failed to rebind (stale galaxy at a mismatched position). Widened to
  ±CHUNK (0% miss).
- **NEW / TYPE buttons were dead** once a home galaxy existed (buildGalaxy bound seed
  from `home` and ignored them). NEW now jumps home to a random real universe galaxy;
  TYPE finds a nearby universe galaxy of the next morphology — both keep home a genuine
  universe node so the tiers stay the same object.

### Deep audit (2026-06-01, before the flight integration)

- Generators: 2000 galaxies — one core at origin, all in-disc + on-structure,
  deterministic, count matches; universe — 1/chunk, min nbr ~1.85, 0 overlaps, 0
  orphans, in-bounds, deterministic, Lite node-free. 0 issues.
- Shared render paths byte-identical to baseline (the NATIVE_W / unified-field /
  extraction work did not disturb the square sprite path or class-editor).
- GalaxyMap API exercised end-to-end (buildGalaxy / setHomeBySeed / cycleType /
  newRandomGalaxy / mode flips / selection callback) — no throws.
- Aspect matches the stage at portrait / landscape / square (no squish). Perf: galaxy
  ~9-17ms (worst case forced tex rebuild; cached pan ~0), universe ~4.5ms.
- `test:fast` all suites pass (space-map 29); no dead code (no leftover cross-fade /
  haze refs); no orphaned imports in the shell.

### Next: flight-prototype integration (the stargate handoff)

The full `GalaxyMap` will be mounted inside `prototypes/space-flight-prototype.html`,
reached via a stargate warp sequence (orbit a stargate -> contextual ENTER -> ship
revs/shakes -> shrinks into the gate -> white flash -> galaxy field expands from the
gate point -> the interactive map). Mac's directive: the FULL interactive map, no
exceptions (pan/zoom, galaxy<->universe, select, occupancy), reached by flying into the
gate, with a RETURN back to flight.

**Integration detail to resolve:** a system's galaxy (`childSeed(systemSeed, 0x5a1)`,
already derived in the flight prototype's `buildSky`) is in a DIFFERENT seed space than
universe galaxy-nodes, so `setHomeBySeed` will take the standalone path (binds at
origin, r=0.18, verified to render + zoom-to-universe safely). That means a
flight-entered galaxy is NOT yet a specific universe node, so the black-hole-core warp opens
the universe at origin rather than at "this galaxy's place in the universe". Unifying the
seed spaces (make a system's galaxy be a real universe node) is the clean fix and
should happen as part of wiring travel both ways.

---

## Galaxy ship-traversal: vessel piloted through the live map (2026-06-17)

The galaxy map became a **ship-traversal space**, replacing the old free-pan +
select-a-node + WARP-button model. The loop: **warp out** of a system (flight->map,
the full cinematic warp) drops you **orbiting that system at galaxy scale** -> **tap
any system** to stage a multi-hop route there (originally a free-flight curved cruise;
now a staged route along link-graph lanes, see [[Warp Network Arc]] + Piece 1b below)
-> it **parks in orbit** on arrival -> **DESCEND** drops you into the orbited system
(the condensed warp -> flight). _(2026-06-19 `3957a69`: this action's label now reads
**EMBARK**, unified with the orbit-view land action; the mechanic is unchanged.)_ Zooming
out hands off to the **universe** tier (the
existing seamless `Z_CROSS` zoom), which carries **no ship** -- abstract pan only.

This reuses the same `transit.js` core the in-system vessel view runs (orbit <->
transit <-> orbit), now driven at galaxy scale, and the same continuous
galaxy<->universe zoom the map already had. No new "system->system" or
"galaxy->galaxy" jump exists -- the only discrete scene jumps are still flight<->map
(see [[Warp & Travel]]).

**Prototype (locked):** `prototypes/galaxy-traversal-lab.html` (`galaxyTraversalLab`).
Stage 1 (vessel orbit + camera) and Stage 2 (free-flight transit between systems)
were tuned + locked there. Mac's locked tuning: `orbitR 0.01, orbitSpeed 0.05, zoom
7.5, followEase 1, panClamp 0.5, vesselSize 9.5, cruiseSpeed 0.2` (followEase 1 =
camera pinned to the vessel, the galaxy drifts past it).

**As-built -- Stage 3, integrated into the live `MapScene` (`src/space/map/mapScene.js`):**

- **Piece 1a -- arrival + orbit + follow (`d5aa672`).** `MapScene` owns a vessel
  (transit state). `enter` spawns it orbiting `game.location`'s system (found by
  `systemSeed`, else the node nearest galaxy centre) and sets the camera to it at the
  locked zoom -- so the warp-out resolves _into_ the orbit view (enter runs before the
  warp captures its destination frame). `update` steps the vessel, eases the rendered
  heading + plume (the same smoothing the system view uses), and the camera
  **follows** the vessel in galaxy view. The vessel renders on top (a placeholder
  chevron) in galaxy view only; universe view stays free-pan, no ship. Purely additive.
- **Piece 1b -- tap-to-fly + descend-from-orbit (`80bd22f`).** A single-finger **tap**
  in galaxy view flies the vessel to the nearest system (`selectTarget`, no radius
  gate so taps are forgiving; no-ops if already orbiting / heading there). On arrival
  the vessel parks in orbit and that system becomes the **descend target**, driving
  the repurposed **DESCEND** button -- tapping it fires the existing condensed warp
  into the orbited system. Transiting, or in the universe view, the target clears and
  the button hides.
  - **Superseded (tap-to-fly half only) by [[Warp Network Arc]]:** a tap no longer flies
    straight to the nearest node. It now **stages** a multi-hop route along the link-graph
    lanes (`_planTo` -> ghost + colored lane; the cockpit medallion reads **PLAN**), and the
    medallion commits it (`_flyRouteTo`). The descend-from-orbit half above still stands.

**Architecture (lowest-risk integration).** `MapScene` keeps forwarding all pointer
events to `GalaxyMap`, so pinch-zoom, the galaxy<->universe crossover, and pointer
bookkeeping are unchanged. The tap-to-fly is **layered on top**; `GalaxyMap`'s own
tap-select still fires but is harmlessly **overridden by the orbit-driven state** each
frame. The camera-follow **neutralises** `GalaxyMap`'s galaxy-pan -- which IS the
intended "fly, don't pan" model. The locked prototype tuning is copied into a
`TRAVERSAL` const in `mapScene.js`. `tSec` is held at 0 everywhere (the orbit drifts
via `stepTransit`, not wall-clock) so the fly-start pose matches the rendered pose.

**Verified in-game:** warp out -> vessel orbiting the system you left, centred at zoom
7.5; tap a system -> cruise -> park in orbit there (descend target updates); DESCEND
-> condensed warp into it; zoom out -> stops at the full-galaxy frame (universe is reached
via the black-hole-core warp, where ship + button are hidden); no errors.

**Tech debt / follow-ups:**

- **DONE (`55afe45`)** -- removed the redundant `onSelect` + `onTravel` callbacks (the
  old select->WARP-button->travel plumbing). `update` already rewrites the descend
  target + button from the orbit state every frame, so they only flickered <=1 frame;
  `onTravel` was dead (DESCEND calls `requestTransition` directly). `onSelect`'s one
  live effect (retracting the schematic panel) moved into `_flyToward`. GalaxyMap
  guards both callbacks, so passing none is safe.
- **DONE (`55afe45`)** -- refreshed the stale `mapScene.js` comments (header /
  `hudState` / `_buildControls`) that described the old "WARP = fly to the selected
  system" affordance, and renamed the misleading `_warpBtn` -> `_descendBtn`.
- **OPEN** -- the galaxy view reads **washed-out / bright at zoom 7.5** (this galaxy's
  haze is bright, a `GalaxyMap` render characteristic at high zoom, not the traversal
  code). Mac's eye.

**Real ship -- DONE (`8a09627`).** The placeholder chevron is replaced by the real
in-system mothership (`renderVesselInto`) at galaxy scale, solo-tuned in the lab then
ported into `MapScene._drawShip` (offscreen pixel/z buffer composited at the vessel's
spot, a faint glow so the small ship reads against the haze). Mac-locked tuning:
SHIP_SCALE 0.099, SHIP_PITCH 0.26 (the in-system 3/4), SHIP_SUN 45, SHIP_GLOW 0.1,
zoom 7.4. Livery: `applyPaint` mutates the global ship coat (the warp resets it to
BASE), so `_drawShip` repaints the orbited system's livery **every frame** (the port's
apply-once flag was defeated by the warp -- see the post-port audit below); the livery
**semantic** (origin-system, fixed per visit) vs per-system-as-you-fly vs a fixed
personal ship is still OPEN.

> **SUPERSEDED (2026-06-20):** `_drawShip` now calls **`paintBaseFlame(seed)`**,
> not `applyPaint` -- a **fixed authored hull** (no per-system livery) with a
> seed-random booster **trail**. The livery-semantic OPEN question just above is
> resolved as "a fixed personal ship, with random trails". The mothership is also
> now one of **four selectable hulls** (picked per save). See [[Vessel Integration Arc]] § The fleet.

**Post-port audit -- 2 fixes (`f7f0ecc`).** A comprehensive audit of the port traced
the warp sequence and found two issues, both fixed. (1) **Livery bug:** the apply-once
flag was spent by the warp's destination-frame capture (`next.render` runs `_drawShip`),
then the warp's one-time `applyPaint(0)` reset the global coat to BASE and never restored
it, so the steady map ship rendered BASE after the **first** warp (the intended livery
only on later warps); `_drawShip` now repaints the coat **every frame** (`applyPaint` is a
cheap faces loop). (2) **Perf:** `_drawShip` cleared + `putImageData`'d + composited a
**full-window** pixel buffer every frame; the ship is ~35px and always screen-centered, so
it now renders into a fixed **256x256** buffer (`SHIP_BUF`) blitted at an offset -- roughly
5x less pixel work on mobile, ~56x on a maximized desktop. Behaviour-preserving aside from
the corrected livery; check + build green.

**Stage 4 -- DONE (`aa5a75d`).** The universe tier's drag-pan is **left infinite**
(Mac's call: bounding it felt wrong). Instead a **RECENTER** control returns the camera:
`mapScene._updateRecenter` drives a RECENTER button (shares `#map-controls` with DESCEND,
mutually exclusive by tier) that surfaces once the home galaxy projects > 0.35 of min(W,H)
from screen centre, and on tap eases `uni.pan` back to home over ~0.3s (`RECENTER_EASE`
0.18); any canvas touch cancels the ease. `GalaxyMap.universeProject(wx,wy)` maps a
universe point to viewport space (the same `ppu` the render + pan use) for the off-centre
test, verified against the half-res-upscaled universe render. Crossing galaxy->universe
already re-centres on home, so RECENTER is purely for after you've panned away.
`RECENTER_EASE` / `RECENTER_SHOW` + the label are tunable. The arc's staged build
(1 orbit, 2 transit, 3 live integration + real ship, 4 universe recenter) is now COMPLETE.
Re-entry galaxy<-universe snaps the camera to the vessel (followEase 1, instant) --
fine, notable if a softer re-entry is wanted.

**Stage 4 audit (2026-06-17).** RECENTER traced correct + well-isolated: `_updateRecenter`
is reached every frame (update early-returns only on a missing map/vessel, both always set
post-enter), runs universe-only (galaxy mode just hides the button + clears the flag, so no
impact on the traversal / descend flows), and `universeProject` re-verified against both the
universe render's `pxPerUnit` and the pan's `ppu` (viewport-space, centre `_W/2,_H/2`). The
infinite pan is untouched (`_clampCam` still bails in universe). Cancel-on-touch is order-safe
(input dispatch precedes update); no NaN (`home.wx` is always set); no idle flicker (the
universe is static when not panned). **Tech debt:** the recenter ease is a fixed 0.18/frame
while the scene's other eases (heading, plume) are `dt`-scaled, so it runs slower on a low-fps
device -- `dt`-scale it for consistency. **Notes (Mac's eye, not bugs):** the off-centre
trigger is a circle of radius `0.35*min(W,H)`, so vertical drift trips it sooner relative to
the taller edge; and there is no direction hint to off-screen home (a possible arrow/chevron
enhancement).

**Post-deploy bugfix (`450c0c2`).** Warping out put the vessel into a manic "twirling"
orbit: `mapScene.update` fed the raw **ms** `dt` straight into `stepTransit` + the
heading/plume eases, while vesselScene + the prototype convert to **seconds** first. So the
parked orbit drifted ~60x too fast and the eases (`dt*2.5`, `dt*6`) clamped to 1 (snap).
Fixed by converting `dt -> seconds` at the top of update (`(dt>50?50:dt)/1000`, matching
vesselScene); the inter-system cruise now runs at the prototype-tuned speed too. The orbit
sits at screen centre because the camera follows the vessel (`FOLLOW_EASE` 1) -- that read
as "the centre of the galaxy," not a system-resolution bug (the `systemSeed` round-trip via
`locationOf` is sound).

**Start-state fix (`5a0535d`).** That bugfix exposed a deeper one: the game boots straight
into flight with a **bare** location (just the universe seed -- gameState's initial
`location` is `universeLocation()` only), so flight fell back to system seed `0` (not a node
of any galaxy) and warping out had nothing real to orbit -> the core fallback again. Now
`startRuntime` seeds a coherent start when `game.location.systemSeed` is null: a **random
galaxy** within the universe search band + a **random outer-rim system** (a galaxy node far
from centre, never the core), random per new game + fixed for the session. So `game.location`
carries `{universeSeed, galaxySeed, systemSeed}` from boot and warping out orbits the real
system. Verified the picked system resolves in the regenerated galaxy. **(2026-06-20 `7b52962`:** the rim pick
now also filters out `neutron_star` nodes -- you never spawn IN a neutron return-valve system; a guard
falls back to the bare universe location in the impossible all-neutron case.)

**Warp-out fixes audit (2026-06-17).** Both fixes verified correct + complete + test-safe:
the dt fix's only `dt` use is the `s = dt/1000` conversion (every ease now reads seconds); the
random start lives in `startRuntime` (not `createGameState`, which stays bare) so the
game-state test still passes + no test boots the runtime; the start galaxy is within the map's
+/-60 search band so the universe tier stays coherent; and the picked system resolves in the
regenerated galaxy (round-trip tested). **Perf finding (pre-existing, now hot):**
`GalaxyMap._findUniverseNodeForSeed` runs `queryUniverse(+/-60)` on every map entry --
**~31ms, 2116 galaxies generated in full before the linear scan** -- purely to position home at
its real universe coordinate (cosmetic; falls back to origin if not found). Now that warp-out
resolves correctly, this hitch lands on every warp-out. Cleanest fix: carry the galaxy's
universe `wx/wy` in `game.location` (the descend already knows it) so `setHomeBySeed` skips the
search. **Still open:** the recenter ease is frame-rate-dependent (`dt`-scale it); startRuntime's
`@param start` JSDoc says 'map' but the code defaults to 'flight'.

**Perf fix (`87fecc5`).** Done: the galaxy's universe coordinate now rides `game.location`
(`withGalaxy(loc, seed, gx, gy)` -> `galaxyX/galaxyY`, preserved through `withSystem` +
`withBody`), stashed by both the descend (`locationOf` uses `home.wx/wy`) and the boot start
(the picked node's `x/y`). `setHomeBySeed` uses it to skip the `+/-60` search; locations
without it fall back to the search (back-compatible). Verified the carried position equals what
the search would have returned, so the universe-tier home placement is unchanged -- just the
~31ms hitch gone per map entry. (Both follow-ups now done in `7c227a9`: the recenter ease is `dt`-scaled (`Math.min(1, s * RECENTER_RATE)`, rate 11/s) and the startRuntime `start` JSDoc corrected to 'flight'. Space Map Arc fully closed.)
