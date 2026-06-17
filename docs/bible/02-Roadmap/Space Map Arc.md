# Space Map Arc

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

## Two load-bearing ideas

1. **Nested seeds = one persistent deterministic cosmos.** `universeSeed`
   lays out galaxy-nodes (each a `galaxySeed`) -> each galaxy lays out
   system-nodes (each a `systemSeed`) -> `generateSystem(systemSeed)`. Same
   root seed, same universe, forever. The infinite universe is generated per
   visible chunk (chunk seed = `mixSeed(universeSeed, chunkX, chunkY)`), so
   it is endless but cheap and reproducible.
2. **Self-similarity.** A galaxy rendered small _is_ a universe node sprite.
   One galaxy renderer serves the galaxy tier (full screen) and the universe
   node (tiny).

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
guarded permanently by `test-harness/class-editor-audit.mjs` (in `test:fast`): it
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

### Seamless galaxy <-> universe transition

One continuous `cam.zoom` spans both tiers (`Z_MIN 0.04 .. Z_MAX 6`). At/above
`Z_CROSS=0.6` you are in the galaxy (unified field + selectable system nodes); below it
hands off to the universe field. The galaxy you're inside ("home") is a real universe
node, so:

- **Continuity via a universe-zoom scale** (`UZK=33`): `uZoom = cam.zoom * UZK`, tuned
  so the home galaxy ~fills the view at `Z_CROSS`. Zooming out from a galaxy shrinks it
  to exactly its universe sprite among its neighbours (no jump to a dense dot-field);
  zooming in re-enters the galaxy nearest the universe camera (rebinds home -> seed ->
  `generateGalaxy`). Pan converts through the same mapped ppu.
- **Hard cut at the crossover** (the cross-fade was removed per Mac): `render()`
  branches purely on `mode`, which flips at `Z_CROSS`, so the galaxy field and the
  universe galaxy-sprite are NEVER shown together.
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
  only, derive width = round(nh*W/H) so the canvas aspect is always exactly W:H.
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
flight-entered galaxy is NOT yet a specific universe node — zooming out lands in the
universe at origin rather than at "this galaxy's place in the universe". Unifying the
seed spaces (make a system's galaxy be a real universe node) is the clean fix and
should happen as part of wiring travel both ways.
