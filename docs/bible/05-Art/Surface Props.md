# Surface Props

**Status:** REMOVED (2026-07-22, Mac's call, same day it shipped). The whole system came
out at the root: `propModels` / `propScatter` / `propPalette`, the bake tool, the atlas
and its manifest entry, the render + load blocks in `surfaceWorld`, the three gates, and
the prop density budget in `placement-cost`. What survived is what was never prop-specific:
`SLOT` moved to `voxField.js` (its voxels store it; buildings and cavern models import it
from there now) and the `VoxField` sculpt technique itself, which cavern formations,
the extractor body and the buildings family continue to use. This doc stays as the record
of the design and the sculpt method. Was: BUILT and integrated (2026-07-22) — fifteen
sculpted voxel props, one family per landable biome, baked to a single palette-indexed
atlas and scattered on a lattice.

Related: [[Celestial Bodies]] · [[Extraction Visual Design]] · [[Rendering & Display]] ·
[[Critical Rules]]

---

## The governing idea

**A player should be able to name the biome from one prop with the horizon covered.**

`BIOME_FEATURE` in `biomePalettes.js` already states what each world IS — craters, peaks,
ice, lava, temperate. The props are that same statement at eye level. They are not
decoration; they are the biome's signature made solid, and anything that does not carry
that signature does not earn its place in the atlas.

---

## Where this came from

The terrain renderer has carried a note since the port:

> accent + flora go unused by the terrain render — scatter, their consumer, is cut

This system is that consumer, rebuilt. The palette keys have been sitting unread; they now
drive something.

---

## Three sizes, and why

| kind | role | cell | chance |
|---|---|---|---|
| `landmark` | steer by it | 520u | 0.34 |
| `middle` | walk around it | 210u | 0.42 |
| `clutter` | break up an empty plain | 96u | 0.55 |

One size makes a world look tiled. The ladder is the only depth cue a flat horizon has, so
the gate asserts clutter is smaller than the landmark in every biome — if that inverts, the
plain loses its scale reference and nothing else in the render will replace it.

---

## The families

| biome | landmark | middle | clutter |
|---|---|---|---|
| LUNAR | crater rim with a bowl BELOW the plain and ejecta rays | fractured boulder, split by a fracture plane | regolith drifts |
| BARREN | fluted, stratified, leaning spire | undercut blade fin | shatter plates |
| ICE | serac cluster split by crevasses, glow behind them | pressure ridge | shards, one lit |
| SCORCHED | vent with lava channels down its flanks and a live throat | crusted flow, glow in the cracks | cinder with embers |
| VERDANT | six tree species (below) | scrub cluster | tussock grass |

**Airless worlds do not round their rocks.** LUNAR geometry is deliberately faceted and
unweathered; BARREN is the opposite, all flute and strata, because that is what says this
world has had weather for a very long time.

**ICE and SCORCHED are the only families with emissive faces**, and that is load-bearing:
it is what identifies those two worlds at a glance. The gate asserts it rather than
trusting it.

### The six trees

`crown` · `spire` · `parasol` · `bottle` · `weeping` · `snag`

One tree shape repeated reads as wallpaper however good the shape is. A forest is
recognisable by its MIX. They differ in SILHOUETTE rather than proportion, because at
sprite size that is the only channel with any resolution left.

`snag` is dead — bare forking limbs, no canopy. A verdant world with nothing dead in it
looks manicured, and it is the only tree that says *something happened here*.

---

## The technique

### Voxel field, culled faces

`src/space/voxField.js`. Fill a 3D grid from shape functions plus fractal noise, carve it,
prune anything not connected to the ground, shade the surfaces, then emit a face ONLY where
a filled voxel meets empty space.

```
137,624 voxels  ->  78,296 faces
747,448 interior faces never built
```

**The first version stacked six boxes per prop and looked exactly like that.** The fault was
the method: a form assembled from primitives has that many primitives' worth of silhouette,
and no amount of tuning adds detail the geometry cannot hold.

### Detail is free here

These bake to sprites. Face count costs BAKE TIME (17s for all 720 cells) and nothing else —
the runtime draws a rectangle. **A 12,000-face sculpt and a 30-face box are identical at
60fps.** That is the whole reason to spend the budget.

### Palette-indexed

`biomePalettes` carries **58 colour variants** across the 5 landable biomes. Baking a prop
per variant would be 58 copies of identical geometry.

So the atlas pixels are INDICES, not colours:

```
R = ramp slot (DARK 0, MID 1, LIGHT 2, ACCENT 3, EMIT 4)
G = shade step 0..5
```

`propPalette.js` resolves them against whatever variant a planet rolled. Measured: the same
atlas against two BARREN variants changes **125,352 of 130,400 painted pixels (96.1%) with
zero geometry re-rendered.**

The consequence is the point: **a prop is coloured from the same ramp as the ground it
stands on**, so it cannot drift from its world.

> **The atlas is not a picture.** Drawn raw it is near-black nonsense. Anything that loads
> `props.png` must resolve it first.

### The emissive ceiling

Sunlit tones cap at **0.86** luminance and emissive lives above it. Found by a gate: EMIT
topped out at 239 while LIGHT and ACCENT reached 255 on pale worlds, so on an ICE or LUNAR
planet a sun-lit face was BRIGHTER than the glow — the one thing emissive exists to do,
broken exactly where ice props live.

### Pixelation by majority vote

Rendered at **3x** and reduced to the final grid (45x60 cells, 1px per world unit).

**It cannot average.** An averaged index is not a blended colour, it is a WRONG one:
halfway between slot 1 and slot 3 decodes as slot 2, a value nobody authored. Same trap as
antialiasing, one stage later.

So each output pixel takes the index occurring most often in its block. Sub-pixel geometry
still votes on what a big pixel becomes, which is what keeps the sculpting worth having at
this size. **Ties break toward the emissive index**, so a one-voxel lava crack survives
instead of being outvoted by the rock around it.

A coverage threshold too: a block needs half its samples filled to become a pixel. Without
it the silhouette goes soft, which is the thing pixel art least tolerates.

---

## Placement rules

`src/space/propScatter.js`. A lattice, the same shape encounter zones and deposits use, so
props are deterministic per world with no save state and cost a cell lookup rather than a
tracked list.

They reject in this order:

### 1. Water — Mac's rule

> **No rivers or water unless it's a rock structure.**

Nothing that GREW stands in water, at any depth. A tree in a river is the most obvious
placement error there is and it is worse than a bare bank.

ROCK STRUCTURES (`LUNAR`, `BARREN`, `ICE`, `SCORCHED`) may stand in **shallow** water — a
boulder in a stream is correct, and rock at the waterline is what makes a shore read as a
shore rather than a painted edge. Rock still refuses water deeper than 6 units: a boulder in
open ocean is a mistake with a rationale.

This only bites on temperate worlds, which is exactly where the plants are. **Lava biomes
carry `tempAmt` 0 and pass a null water level**, so nothing is wrongly rejected for being wet.

### 2. Slope

`MAX_SLOPE.rock = 3.4`, `MAX_SLOPE.living = 1.7`. Rock tolerates roughly double, because
rock falls and lodges where a tree could never take root.

Sampled as a **cross**, not one direction, so a prop on a ridge line is rejected even when
one axis happens to be flat.

> Slope is measured across a **12-unit span** (±6). A raw gradient of 0.2 reads as 2.4. I got
> this wrong once writing a gate and blamed the code.

### 3. Spacing

Per-kind cell sizes keep landmarks rare and far apart while clutter stays dense.

---

## Draw order

Props draw **before** the event rings and the machines, so a deposit or arena boundary reads
OVER the scenery instead of hiding behind a tree. Sorted far-to-near by the scatter itself
rather than re-sorted every frame, and anchored at the FOOT PLANE so a prop stands on the
ground rather than floating at its own centre.

---

## Gates

| gate | what it holds |
|---|---|
| `prop-bake` (19) | every prop is a SCULPT (>400 faces) not a box stack; sits on the ground plane; legal slots and steps; the size ladder; ICE/SCORCHED emissive; six distinct tree silhouettes; no stunted species |
| `prop-palette` (9) | a palette for all 58 variants; DARK and MID drawn from the terrain ramp; EMIT brighter than everything; bounded cache with recency |
| `prop-scatter` (16) | nothing living in water at any depth; rock in shallows only; nothing on a cliff; cross-axis slope; lattice determinism; far-to-near sort |

---

## Open

- **SCORCHED props are nearly invisible.** Dominant colour sits around `rgb(12,10,10)` and
  the eleven variants differ by a few units of RGB, so a scorched world's props read as black
  silhouettes with the lava glow doing all the work. Faithful to the ramp; possibly wrong for
  the screen.
- **ICE variants can resolve warm.** Variant 4 comes out sand-coloured and variant 5 purple.
  The palette is doing what it says, but "ice" reading as warm sand is a stretch — worth
  deciding whether ice should be constrained to cold hues regardless of variant.
- **The weeping willow is 25,594 faces** against ~7,600 for the crown: a lacy structure with
  high surface area. Fine for bake time; if it reads as noise rather than foliage the curtain
  wants thinning.
- Density in play is unmeasured. `propsDrawn` rides `flightDebug`.
