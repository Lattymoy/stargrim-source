# World Architecture Roadmap

**Status:** FIRM PLAN (locked with Mac 2026-06-07). The long-horizon architecture the surface
runtime grows into. Individual stages spin off their own arcs as they start; this doc is the spine
they descend from.

## Why this exists

Stargrim's surface is a custom Canvas-2D voxel-column runtime, not a third-party engine. That is a
deliberate bet: the world tech is ours to craft, and the depth of the game (manipulation, tunnels,
cities, routes, POIs) depends on the engine being able to represent and modify a world, not just
draw noise. This roadmap locks the path from where we are (a procedural surface we are art-passing)
to an engine worlds are authored and altered in.

We are already on this path: the Planet Surface Detailing Arc (LUNAR locked, BARREN in progress) is
the look-crafting that has to settle before the foundation goes under it.

## The two ceilings (do not conflate them)

1. **Visual resolution** -- the terrain renders at 1/RS res (RS=3) then upscales, so detail is
   chunky. This is render-side and perf-bounded: a higher-res material/detail pass + the adaptive
   RS system address it. Incremental, not blocking. "More detail" in the narrow sense.
2. **Representation** -- the real ceiling. The world is currently a pure function,
   `elevAt(x,y) = noise`: no memory, and a single height per point. This blocks the vision two ways:
   - **No manipulation.** Nothing can be dug, graded, built, or placed, because there is nowhere to
     store a change -- the world is recomputed from noise every frame.
   - **No tunnels / caves / overhangs.** A heightfield is single-valued (one ground height per x,y),
     so it physically cannot represent ground above empty space.

## The core move: the world is DATA, not a function

```
worldHeight(x,y) = proceduralBase(x,y)  +  editLayer(x,y)
                   (the noise we have)      (chunked, authored / dug / built / graded)
```

Once the world is `base + edits` stored in **chunks**, every future system plugs into the same
spine:

- **Environmental manipulation** -- dig / grade / build writes into a chunk's edit layer.
- **Interstate routes / roads** -- splines that write grading into the edit layer + a road material.
- **Cities / settlements** -- placed features with flat graded pads + structures.
- **POIs** -- a world-feature registry (entries at world coords) with local terrain authoring.

For **tunnels / caves / overhangs**, the column model extends from one height to a **stack of
solid/empty spans per column**. This is the natural evolution of a voxel-column engine and the only
thing that unlocks caves, overhangs, and multi-level interiors. It is the largest renderer change
and is sequenced last, when tunnels are actually on the roadmap.

## Staged plan (lowest-risk first)

0. **Lock the surface look.** Finish the Planet Surface Detailing Arc (per-world features + material)
   so the foundation goes under a settled look, not a moving one. IN PROGRESS.
1. **World-data spine.** Decouple the world into `proceduralBase` + a chunked `editLayer`; the
   renderer reads `base + edit`. Boring to look at, highest leverage -- it is the foundation every
   other system needs. Prove it with one feature (e.g. a single graded flat pad). NOT STARTED.
2. **Placement & POIs.** A world-feature registry + local terrain grading on top of the spine:
   settlements, roads/interstate routes, markers. NOT STARTED.
3. **Multi-span voxel columns.** Extend each column from one height to a stack of spans -> tunnels,
   caves, overhangs, multi-level interiors. The big renderer change; done once the spine exists to
   feed it. NOT STARTED.

Visual resolution work (higher-res material/detail pass) runs in parallel as needed and is not on
this critical path.

## Principles

- Each stage is real, staged engineering, proven in the prototype before it touches the live game.
- Sequencing is locked: look first, then spine, then placement, then multi-span columns. Do not
  pour architecture onto an unsettled look, and do not build placement/tunnels before the spine.
- The spine (`base + chunked editLayer`) is the single highest-leverage piece; when Stage 0 is done,
  it is the next thing to build.
