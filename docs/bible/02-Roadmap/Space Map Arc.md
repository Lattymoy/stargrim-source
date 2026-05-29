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
/ clumps / annulus) and the small sprite. Central black hole for all but
~half of irregulars.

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
