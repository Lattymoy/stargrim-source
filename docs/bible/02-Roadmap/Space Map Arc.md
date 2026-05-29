# Space Map Arc

The three-tier top-down map system: the foundation of the entire space
gameplay layer. Star -> Galaxy -> Universe, each a deterministic view of
one persistent cosmos.

## The hierarchy

| Tier | What | Mode |
|---|---|---|
| **Star map** | The current solar system (star/black-hole center, planets on orbits, station, stargate). Reads `generateSystem()`. | Nav UI only (not piloted) |
| **Galaxy map** | A full galaxy of seeded system-nodes (star sprites), black hole at center, layout shaped by galaxy type. | Nav UI picker **and** piloted top-down traversal |
| **Universe map** | A near-infinite field of seeded galaxy-nodes (galaxy sprites). | Nav UI picker **and** piloted top-down traversal |

Galaxy and universe are the **same component** (seeded node field + pan/zoom
+ target-a-node + pilot-across), differing only in node sprite and scale.

## Two load-bearing ideas

1. **Nested seeds = one persistent deterministic cosmos.** `universeSeed`
   lays out galaxy-nodes (each a `galaxySeed`) -> each galaxy lays out
   system-nodes (each a `systemSeed`) -> `generateSystem(systemSeed)`. Same
   root seed, same universe, forever. The infinite universe is generated per
   visible chunk (chunk seed = `mixSeed(universeSeed, chunkX, chunkY)`), so
   it is endless but cheap and reproducible.
2. **Self-similarity.** A galaxy rendered small *is* a universe node sprite.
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
- **Phase 2:** galaxy renderer (type-shaped star-dust body + arms/bulge/bar
  + central black hole sprite; works full-screen and shrunk). Tuner entry.
- **Phase 3:** universe generator (chunked infinite galaxy-node field) +
  galaxy sprites at nodes (reuses Phase 2 renderer shrunk).
- **Phase 4:** star map renderer (top-down system from `generateSystem`,
  nav overlay).
- **Phase 5:** map shell - pan/zoom camera, LOD node draw, hit-test, pilot
  marker, target selection, descend/ascend tier stack, wired to the stargate
  exit and the flight view.

## Principles

- Data layer pure + Node-tested before any renderer is built.
- Node star class MUST equal `generateSystem(node.systemSeed).center.class`
  (shared `pickStarClass`) so a node's sprite never lies about its system.
- Determinism is sacred: same seed, same cosmos, verified by harness.
