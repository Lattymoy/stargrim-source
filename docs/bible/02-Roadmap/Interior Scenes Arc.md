# Interior Scenes Arc

> **Name is a working title.** The arc, the system, and the interior _types_ are
> Mac's to name (cf. the unnamed "Morph + Dock = ?" hub). "Interior Scenes" /
> "caverns" are placeholders until he sets them.

**Status:** ON ICE (2026-06-17) — parked as **out of scope** per Mac; the dark-walled proof (`prototypes/cavern-scene.html`) + the dungeon builder (`prototypes/cavern-builder.html`) stay in-tree, unwired, for when it returns. The surface entrance was settled first (a recolored variant of the existing combat ring — see the Update note below) before the arc was shelved. Originally OPEN (2026-06-17). Mac's mandate: deeper, structured combat moves OFF
the surface and into **separate interior scenes** entered through openings on the
surface. The surface itself is **untouched** — it stays the exploration +
extraction layer (points of interest, the run home). A cave mouth is the first
kind of entrance; the **same machinery** later serves derelicts, structures,
downed morphs — anything you go _inside_. Build the door once, build rooms
forever.

> **Update (2026-06-17): the entrance is settled and simple.** Rather than render a
> cave mouth into the surface, the entrance is a **recolored variant of the existing
> surface combat ring** (`encounterZones.js`, already placed/drawn/triggered in
> `surfaceWorld.js`) — drive into the differently-coloured ring to drop into the
> interior. The front-facing cave/canyon mouth was prototyped + ported into the surface
> renderer, then dropped (too much machinery, fought the renderer's lighting + ground
> texture) — see [[abandoned-explorations]]. Focus is now the **interiors themselves**.

This is one of the bigger additions: a new scene layer, the transition tech, and
the dungeon content all at once. It reshapes how combat and dungeons work, which
is why it earns its own arc + docs.

---

## Why this (and why the canyon carve was wrong)

We first tried carving the dungeon **into the surface height field** (a descending
slot in `elevAt`, prototyped in `surface-view.html`). The carve was geometrically
correct but read as a **dark pit**: a deep carve sits in the surface renderer's
sun-shadow AND its atmospheric depth-fade AND elevation occlusion, so the interior
goes dark _wherever_ it sits — fixing the false-shadow, forcing noon, and reframing
the morph inside an arena all left it dark. In this renderer, a deep carve just IS
a dark place.

That darkness was the signal: **combat doesn't belong on the surface.** A separate
interior scene drops every one of those constraints —

- **Own lighting** — no sun, no sky, no distance-haze (exactly what caused the
  dark-pit), so we get a controlled **dark-walled** look instead of the renderer
  fighting us.
- **Own camera + dressing** — framed and dressed as a real dungeon.
- **Performance** — only the **active scene renders**; we never draw the surface
  while inside, or the interior while outside. The swap _saves_ frames.
- **Closer to the reference** — DRAGON QUEST Smash/Grow "rifts" are separate
  scenes you drop into, not holes in an overworld.

The carve approach is retired → [[abandoned-explorations]].

---

## The layered model (Mac's sketch, 2026-06-17)

```
SURFACE   — exploration + extraction. Points of interest, mine/loot, the run home.
            UNTOUCHED. Combat that lives here stays here.
CAVERNS   — the deep combat layer. A separate scene, entered from the surface:
            a descending gauntlet (corridor -> arena -> corridor -> boss).
```

Combat tiers **downward**: light/surface encounters stay up top; the deep,
structured fights live below. The surface becomes the connective + extraction
layer between dives.

---

## The framework: entrance -> interior scene

The decision that makes this bigger than caverns: caverns are **the first
interior**, not a one-off. The system splits into three reusable parts.

**1. Shared discovery.** An entrance (a raised cave mouth, later a derelict hatch,
a structure door, a downed morph) is a **surface feature found like a point of
interest** — same placement pipeline, same dry-ground rule (never over water /
river / lava), same density tuning. The surface layer doesn't care what's behind
the door; it just surfaces the entrance. (Settled: entrances ride the POI
discovery layer; the _scene_ behind them is its own system. "POI finds it; the
interior system owns everything past the threshold.")

**2. Shared transition.** The seamless scene-swap, built **once**, reused by every
entrance: as the morph enters, the camera pushes in and the opening **darkens to
fill the screen**; at full black we **swap renderers**; then pull out into the
interior. Reverse on exit. The black masks the cut, so it reads as one continuous
move in — no loading screen. This is also where the **perf win** lives (only the
active scene renders).

**3. Per-interior scenes.** Each interior is its own self-contained scene, owning
its rendering, content, and loop. **Caverns first**; derelicts / structures /
downed morphs slot in beside it later, reusing discovery + transition.

---

## Caverns (the first interior)

- **Look:** the **same voxel renderer the surface uses** (keeps the pixel-art
  identity — no new renderer to build), but as its **own scene** it owns its
  lighting and dressing: a **dark-walled** cave, consistent with the nonplayable
  space's darkened-wall treatment (pull the exact treatment at build time). The
  re-light is the whole point — controlled dark, not inherited sun/haze.
- **Shape (carried over from the canyon design):** a **descending gauntlet** —
  mouth -> broad corridor -> **spacious** combat arena -> corridor -> deeper/larger
  arena -> ... -> **boss arena** (deepest, widest) -> exit. One-way feel: you push
  forward through the fights, not back out. Arenas are **spacious, not tight**.
- **Combat seal (the Smash/Grow beat):** entering an arena seals it — the
  **corridors block off** while the wave plays; clear it and the way opens. This
  **reuses the seal lifecycle that already exists in code** (the live `arena` +
  `confineToArena` + the `ZoneRuntime` idle->sealed->cleared, one fight at a time,
  in `src/space/encounterZones.js`). What generalizes is the bound: a circle
  becomes the arena's walled footprint + a gate across each corridor mouth.
- **Combat camera:** keep the existing combat framing (it already eases to a
  steeper, pushed-in view that "keeps the bigger arena roomy").

---

## Authoring: the cavern editor

Caverns are **authored, not procedural** (fits how Mac works — his eye on each
set-piece). A **cavern editor** lives in `editors/` (beside `ship-tuner`,
`class-editor`, `starfarer-editor`): a **top-down canvas** where Mac draws the
arenas, links them with corridors, drops the entrance + exit, and marks seal
points + enemy / loot / boss spots. The game then renders and plays exactly what
he drew, in the dark-walled interior style. **Authoring stays in data, out of
code.** (The top-down plan image from the canyon session is effectively the
read-only version of what this edits.)

---

## How it sits in the run (the loop)

Explore the surface -> **find an entrance** -> drop into the cavern (seamless) ->
**fight the gauntlet** (corridor -> arena -> boss) -> climb back up -> **extract**
from the surface with the haul. This threads [[Surface Loop]]: the surface's
land -> loot -> survive -> extract spine stays; caverns are the deep-combat
destination you weigh against the safer extraction runs.

---

## Reconciliations (supersedes prior locked design)

- **Surface Loop interiors (camera-pan, LOCKED 2026-06-02) -> superseded.** The old
  model stacked interiors below the surface, entered by a **downward camera pan in
  the same scene** (caves = shelter/mining, buildings = loot/hub). The transition
  is now a **scene swap**, not a camera pan, and the first interior is **combat**,
  not shelter. The old shelter/mining intent can re-home onto this framework as
  other interior _types_ later. [[Surface Loop]] flagged.
- **World Architecture Roadmap caves (multi-span voxel columns) -> superseded for
  this.** The roadmap (FIRM) planned tunnels/caves as multi-span voxel columns
  _within_ the surface world-data. Combat caverns are now **separate scenes**
  instead. The roadmap's world-data spine still stands for the surface; the
  cave-as-multi-span-voxel line is replaced by interior scenes. [[World
  Architecture Roadmap]] to update on Mac's confirm.

---

## Build order (proposed — 1-by-1, eye-locked)

1. **Interior scene proof** — a standalone dark-walled cavern scene using the
   surface's voxel renderer, re-lit (no sun/sky/haze) + dressed. Proves the look
   and kills the dark-pit problem at the root.
2. **Seamless transition** — the push-in -> darken -> swap -> pull-out (and reverse),
   plus the perf gate (only the active scene renders).
3. **Cavern editor** — the top-down authoring tool -> a cavern data format.
4. **Content + combat seal** — render an authored cavern; generalize the arena
   bound (circle -> walled footprint + corridor gates); hang the existing seal
   lifecycle on it; enemy / loot / boss.
5. **Loop integration** — entrance discovery on the surface + extraction.

---

## As-built — the prototyping pass (2026-06-17)

Everything below is **standalone prototype HTMLs only**. Nothing is wired into the
runtime: `src/game/startRuntime.js` and the `src/` tree are untouched, the interior
renderer does not run in-game, and the one piece of seal logic that exists in code
(`src/space/encounterZones.js`) predates this arc and is **not** connected to it.
This is proving-ground work — the look and the authoring tool, validated before any
integration.

**Build-order status:**

1. **Interior scene proof — DONE.** `prototypes/cavern-scene.html`: a dark-walled
   cavern, walkable (explorer + touch joystick + WASD + follow-cam). Mac approved the
   look ("this is IT").
2. **Seamless transition — NOT STARTED.** (The parked warp-transition prototype may
   feed it.)
3. **Cavern editor — IN PROGRESS.** `prototypes/cavern-builder.html`: the main
   artifact of this pass (Mac: "this builder could be our key for future
   development"). Paint-to-sculpt + live walkable preview + the marker tools.
4. **Content + combat seal — NOT STARTED.**
5. **Loop integration — NOT STARTED.**

**Two corrections to the plan above (decided in build, supersede the prose):**

- **Renderer.** The plan said caverns reuse "the same voxel renderer the surface
  uses." In build, the proof is a **separate compact voxel renderer written from
  scratch** — it reuses the _technique_ (a per-screen-column depth-march painting a
  voxel-relief silhouette front-to-back) but not the surface code, because porting the
  surface renderer dragged in its sun / sky / haze (the dark-pit cause). It carries its
  own cavern lighting (overhead cool key, ambient + directional, no sun/sky/haze). An
  earlier attempt to _bend and re-light the surface renderer_ (`cavern-view.html`) read
  dark and was abandoned → [[abandoned-explorations]].
- **Editor home.** Built as `prototypes/cavern-builder.html`, **not** in `editors/`.
  It is a self-contained tool; whether it graduates to `editors/` is an integration
  question, not settled.

**The builder (`cavern-builder.html`) as it stands:**

- **Sculpt** — a top-down PAINT / ERASE brush paints floor into a 2D heightfield
  (1000×1200 world at CELL 6, ~167×200 grid); walls ramp up around the painted floor
  via a blurred heightfield. A live 3/4 **walkable 3D preview** (the same compact
  renderer as the proof) shows what you sculpt, drivable with WASD / drag.
- **Transition zones** — ENTRANCE / EXIT modes drop markers (green IN / orange OUT)
  by clicking the plan. Per Mac's rule they **snap to the nearest of the dungeon's
  left, right, or bottom edge — never the top / far edge** (the back is enclosed).
  Shown on the plan and as glowing pads in the 3D preview.
- **Combat areas** — a COMBAT **paint brush** marks arena floor. It is a brush, not
  click-a-room flood-fill, _because_ rooms connect through corridors — a flood would
  bleed into the whole dungeon. Painting the arenas and leaving corridors clear means
  each combat blob reads as its own **seal zone**, with the corridors as the gates.
  The mask is a 0/1 grid.
- **No sky** — the top fills with a **dim rock ceiling** (precomputed gradient +
  grain, blitted per frame) instead of the void, so the cavern reads enclosed. Where
  floor or walls already reach the top, the ceiling sits behind them.
- **Editor-only overlay** — the combat wash is a **render-time overlay of the mask**,
  gated by a `showZones` flag (a ZONES toggle; on in the builder, off in the live scene
  → plain floor). The export carries only the mask, never the colour.
- **Export** — JSON of the sculpt (`cells`), the `combat` mask, and `entrance` /
  `exit`. **Import / load is not built** — export only.

**Renderer fixes worth keeping (root-caused, not patched):**

- **Bottom distortion** (the recurring one) — the near floor was drawn _edge-on_, so
  the nearest screen column stretched into a tall bar at the bottom; earlier passes
  (including a vignette) only darkened it. The real fix: drop the floor reference to the
  bottom edge (HORIZON = render height) so the near floor **recedes off the bottom**
  instead of standing up as a bar. Band-aid removed.
- **Top-wall flicker** — the follow-camera lerp never settled, jittering sub-pixel
  forever and flipping the high-contrast rock / void edge each frame. Fixed by snapping
  the camera to target once it is within a hair, so a still scene renders identically.

**Open (carried forward, builder-specific):** import / load (round-trip the export);
the marker-behaviour questions (combat brush vs click-a-room; one entrance / exit vs
many; whether a transition carries a target scene); the ceiling is a flat backdrop,
not real sloped roof geometry.

---

## Open decisions

- **Content model: RESOLVED (2026-06-18) -> assembled room library.** Caverns are an
  assembled block library, not one-off set-pieces (Daggerfall's modular block model:
  blocks stitched into a gauntlet per dive). Built out in [[Dungeon Assembler Arc]].
  The editor's unit becomes a block, not a whole dungeon.
- **Seal visual:** what blocks the corridor mouths on combat — rockfall, an energy
  barrier, a stone slab, the walls pinching shut. Mac's aesthetic call.
- **Names:** the arc, the system, the interior types. Mac's to set.
- **Entrance ↔ POI relationship:** settled that entrances are POI-found; remaining
  is how cave mouths weigh against resource sites in discovery density / icons.
- **Cavern content:** enemy waves, loot model (ties [[Surface Loop]]'s openable
  containers), the boss.
- **Containment when flying:** the starship form flies; an interior is bounded by
  walls + the scene itself, so this is simpler than on the open surface, but worth
  confirming at build time.

---

See [[Surface Loop]] (the surface spine + extraction the caverns plug into),
[[abandoned-explorations]] (the retired surface carve), [[World Architecture
Roadmap]] (the surface world-data spine), [[Universe Objects]] (world types that
gate where entrances can sit), [[Ground Combat]] (the combat the gauntlet runs).
