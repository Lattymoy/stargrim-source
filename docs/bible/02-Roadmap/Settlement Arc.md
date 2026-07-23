# Settlement Arc

**Status:** PROTOTYPE, NOT INTEGRATED (2026-07-22). Four systems built and tuner-complete
— surface buildings, the road ribbon, the city foundation, and the terrain-aware road
network. **Nothing is wired into the game.** No runtime module imports any of it; the only
consumers are the four tuner pages. Integration is the whole of the remaining work and is
specified in _The integration contract_ below.

The built world: the things a planet surface has on it, and the roads that join them. Built
bottom-up as four layers, each usable alone, each tuned by eye before the next was started.

**The governing rule, Mac's, stated once and applied to everything since:**
_"Everything we build is part of the surface, not a separate element on top."_ A road is not
an object laid on the ground, it is the ground **paved**; a city is not a slab, it is terrain
**graded**; a route does not follow the land, it **cuts and fills** its own way through. That
sentence is why the network layer exists at all, and it is the test any future piece here
should be held to.

---

## The four layers

| Layer            | Module                                              | Tuner                             | What it is                                                      |
| ---------------- | --------------------------------------------------- | --------------------------------- | --------------------------------------------------------------- |
| Buildings        | `src/space/structureModels.js` + `structurePalette.js` | `prototypes/building-builder.html` | 22 voxel building exteriors, one family, distinct silhouettes    |
| Road ribbon      | `src/space/roadModels.js` + `roadPalette.js`         | `prototypes/road-builder.html`     | A curved paved ground ribbon; the shape of a road                |
| City foundation  | `src/space/cityModels.js`                            | `prototypes/city-builder.html`     | The graded platform a city sits on, plus walls, gates, ring road |
| Road network     | `src/space/roadNetwork.js`                           | `prototypes/network-builder.html`  | Where roads GO: terrain-aware routing, grades, bridges, cut/fill |

All four tuners are registered in `vite.config.js` `rollupOptions.input`; a prototype that
is not registered 404s on gh-pages. All four render through the same oblique projection and
the same slot/step palette indexing the prop sprite bake uses (`DEPTH_K` 0.6, `HEIGHT_K`
0.86, light `[-0.42,-0.58,0.7]`), so what the tuner shows is what a bake would produce.

---

## Layer 1 — Buildings

`buildBuilding(type, seed)` fills `structureFaces` (`{p:[4], n, slot, step}`, z up);
`structureBBox()` measures it. 22 types in `BUILDING_TYPES`:

> tower · dome · hangar · silo · pod · spire · bunker · reactor · ring · ziggurat · cooling ·
> sawtooth · pad · gate · stack · crystal · house · cabin · rowhouse · storefront · kiosk · workshop

The first sixteen are the large tier (4–20× a person); the last six are the settlement tier
(~3× a person) — houses, shops, sheds. The spread is deliberate: boxes, rounds, a sphere, a
torus, a stepped pyramid, an arch you drive under, so a cluster never reads as clones.

**Decisions that are locked:**

- **`STRUCT_SCALE = 3.0`** world-units per voxel. Walked 0.62 → 1.0 → 2.0 → 3.0 by eye
  against the real NPC. At 3.0 the tower is ~17× a person, silo/spire ~19–20×, a house ~3×.
- **SEALED.** No visible entrances and no windows on any building, at Mac's call. Every
  emissive band, window patch, glazing strip, port, rim light and door/airlock carve was
  removed, and antenna tips are plain hull, not beacons. `SLOT.EMIT` is unused across the
  whole family — if it reappears, that is a regression. Structural carves (tower panel
  seams, the cooling tower's open mouth) stay; they are relief, not openings.
- **The ACCENT band is RESERVED for FACTION COLOUR.** `SLOT.ACCENT` is the stripe that wraps
  every building, and it is the one thing that should vary per faction when faction work
  happens. The storefront's raised sign parapet is painted ACCENT for the same reason.
- **Manufactured palette, not the biome ramp** (`structurePalette.js`, schemes
  `graphite`/`bone`/`ironclad`). Buildings do not take planet colour; a settlement should
  read as built, against the ground, not camouflaged into it.
- **No religious iconography.** The shared `mast()` helper originally had a horizontal
  cross-arm which read as a crucifix; it was deleted and the mast is a plain column.

**Scale rulers in the tuner are the real ones** — `buildFigure()` from `src/ui/figure.js`
(the actual game NPC, 16.05 world units) and the rover footprint from `ROVER` in
`src/morph/rover.js` (`EXT` 13 half-length, `TY` 6 half-track). Both the figure and the
buildings are drawn at the surface's world-unit scale (the game projects at `ZV` 1.25
px/unit), so the comparison is honest rather than decorative.

**Trap, hit twice:** `pruneFloating` culls anything not connected to the ground plane. A
sculpt with no voxel at z=0 is deleted entirely and `structureBBox()` returns null. The
cooling tower did this. Every sculpt needs a plinth.

---

## Layer 2 — The road ribbon

`buildRoad(opts)` fills `roadFaces`; `roadBBox()` measures. Options: `points` (control
points), `width` (default **96**), `endA`/`endB`, `perSeg`.

A road here is a **swept ground ribbon**, not a voxel volume: a Catmull-Rom spline through
the control points gives natural curvature, and a cross-section (paved band + gravel
shoulders sloping back down into the ground) is swept along it. It hugs z=0 and at
integration the corridor is paved into the heightfield.

- **Width 96** world units, ~6.9× the buggy track (~14u). Walked 40 → 52 → 96 by eye.
- **Three end treatments** so a road never just stops square: `cap` (rounded fan), `burrow`
  (ramps down INTO the surface), `dirt` (fades to a narrowing dirt track).
- **The surface replicates the terrain's own texture.** The paved band is tessellated into
  world-aligned tiles (~4u) and shaded with the terrain's OWN primitives imported from
  `src/space/terrainKernel.js` — `cellEdge` (the crack/plate network the ground uses) gives
  cracked paving slabs with dark seams, `fbm`/`vnoise` give aggregate mottle and broad wear,
  and shoulders get coarse pebbling. Sampled at each tile's WORLD centre, so detail is
  anchored and does not swim. This took the paved tone count from a handful to ~87.
- **Raised highway sections.** Control points carry a third component, a height; the spline
  interpolates it, so ramps are automatic. Where the deck is up it builds a slab (paved top,
  dark underside, side edges), edge **barriers**, and **support pillars** stepping down to
  the ground at intervals — the structure stays tied to the surface through its supports.

`roadPalette.js` supplies `ROAD_SLOT` (PAVED/EDGE/SHOULDER/DIRT/LINE) and schemes
`asphalt`/`concrete`. **At integration the SHOULDER and DIRT tones should blend toward the
planet's own ground ramp** (a dirt track is local dirt); PAVED/EDGE stay manufactured.

---

## Layer 3 — The city foundation

`buildCityBase(opts)` fills `cityFaces` and publishes the structure later steps consume:
`cityPlots` (building lots `{cx,cy,w,d,z}`), `cityStreets` (road corridors), `cityRing`
(the outskirts loop), `cityGates` (entry/exit points), `cityApproaches` (roads leaving).

**Cities only** — not settlements, not single buildings. A settlement is buildings on
terrain; a city is terrain that has been *prepared*.

What it builds, in order: a raised plinth graded flat at the city level; a grid of raised
block **pads** (the lots); **street corridors** between them; a perimeter **retaining wall**;
a graded earth **skirt** blending back down into the surrounding ground; an outskirts **ring
road**; **gates**; and a **gateway** structure over each gate (flanking towers + a lintel
high enough to drive under).

- **The grid is irregular on purpose.** A perfect lattice read as a spreadsheet. Column
  widths, row depths, street gaps and pad heights all vary from the seed; building placement
  follows a **downtown gradient** (tall tier in the core, lower tiers at the edges) rather
  than a fixed cycle; ~15% of lots are left as open **plazas**; and buildings sit off-centre
  within their lots.
- **Gates are aligned to a main street corridor**, so the internal grid actually feeds them,
  and the wall genuinely breaks at the opening rather than being decorated over.
- **Foundation materials come from `roadPalette`** (concrete pads, darker recessed streets,
  dark EDGE walls, earthy DIRT skirt) and the surface reuses the terrain texture primitives,
  same as the roads.
- Default 3×3 of ~340u lots, ~1400u across before walls; a lot is sized to hold the largest
  building (max footprint 303u).

**The city tuner shows MASSING, not full buildings.** Each lot draws the building's real
footprint and height as a coloured box. Nine full voxel buildings is ~200k faces and chokes
a canvas tuner; the full geometry is what bakes to sprites in game. The tuner is for judging
layout, spacing, skyline and road routing — not final looks.

---

## Layer 4 — The road network

`src/space/roadNetwork.js`. The layer above the ribbon: it decides **where** a road goes and
**what it does to the ground** to get there. This is the piece that satisfies the governing
rule at world scale.

**The pipeline, in the order it runs:**

1. **`probeTerrain(x,y,cls)`** reads the live height field (`elevAt`) and classifies the
   point `land` / `river` / `ocean` / `lava` with its slope. River versus ocean is
   **measured, not guessed**: it marches outward looking for the far bank, so a narrow
   channel is bridgeable and open water is refused.
2. **Cost.** Grade is punished quadratically, side-slope penalised (benching into a
   hillside is expensive even on the level), bridges priced by span, and cliffs/ocean/lava
   refused outright.
3. **`planRoute(...)`** — A\* over that cost lattice (cell size scales with journey length),
   simplified by Douglas-Peucker into control points for the ribbon's spline.
4. **`profileRoute(points, cls)`** gives the road its **own elevation**: terrain smoothed
   into a grade line, lifted clear of water, slope-limited to the class maximum. Each sample
   then reports **cut** (excavate) or **fill** (embankment), with `tunnel`/`viaduct` flagged
   past the class limits and `bridge` over water.
5. **`carveHeight(sample, dist, naturalZ)`** — the integration contract (below).
6. **`buildNetwork(nodes, opts)`** — cities joined by highway trunks (minimum spanning tree
   plus redundant links so the map loops), settlements attached by road, lone buildings on
   dirt-track spurs. Routes the terrain refuses are **dropped and reported**, not forced.

**`ROAD_CLASSES` is where the character lives.** `highway` / `road` / `track` differ in grade
limit (6% / 10% / 17%), bridge span, how hard grade is priced, and cut/fill limits — so a
highway insists on gentle grades and long bridges while a track scrambles over a ridge. The
classes look different on the map without anyone drawing them differently.

**Settlements attach to the nearest trunk, which makes the trunk run THROUGH them** — that
is what produces the intended feel of a drive passing through small places on the way to a
city.

**The bug worth remembering:** water clearance was first applied as a post-step after
slope-limiting, which let bridge approaches step vertically — highways measured **32% grade
against a 6% limit**. The fix is structural: clearance is expressed as a **grade-limited
envelope** (two max-passes, O(n)) that the profile solves against, so approaches ramp
legally. Verified afterwards: zero grade violations across all classes, decks clearing water
exactly at clearance, oceans refused.

**`elevAt` is STATEFUL.** `terrainKernel.configure({craterAmt, barrenAmt, iceAmt, lavaAmt,
tempAmt})` must be called before any sampling, or every probe reads a bare base elevation.
Biomes are exclusive (one feature at a time); **temperate is the biome with oceans and
rivers**, so it is the one to test water behaviour against.

---

## The integration contract

None of this is wired in. When it is, this is the shape:

**Roads and cities carve the height field; they are not drawn on top of it.** For any world
point near a route, `carveHeight(sample, distFromCentre, naturalZ)` returns the height the
terrain should take: inside the corridor the ground **becomes** the road; across the skirt it
eases back (smoothstep) to natural terrain. A city platform is the same operation with a
rectangular footprint — grade to the city level, retain at the wall, skirt back out.

The surface renderer reads elevation through `elevAt` (cached per world cell — see the field
cache work in [[Planet Surface Detailing Arc]]), so the carve has to happen **at or below
that layer**, not as a post-pass on geometry. Baking a carved corridor into the field cache
is the likely shape; that decision is open and should be made against the cache's residency
ring rather than bolted beside it.

**Buildings bake to sprites**, through the existing prop sprite pipeline — the family is
already palette-indexed (`SLOT` ids in the R channel, shade step in G) precisely so it can
ride that path rather than needing a new one. They do **not** render as live voxel geometry
on the surface; that is what the massing proxy in the city tuner stands in for.

**Suggested order, smallest provable step first:**

1. Carve ONE route into the live height field and drive it. Proves `carveHeight` against
   real terrain, the field cache, and the rover's ground-follow in one go.
2. Carve a city platform (same operation, rectangular footprint).
3. Bake buildings to sprites and place them on `cityPlots`.
4. Scatter settlements/lone buildings along routes and let the network place them.

---

## Still open

- **Nothing is integrated.** Explicitly deferred by Mac ("I don't want to integrate them
  yet"), so this is a decision, not a gap.
- **The end-to-end feel is unverified.** Everything here is verified by geometry smoke tests,
  numeric assertions (grades, clearances, refusals) and eyeballed tuners. None of it has been
  driven through in game.
- **Faction colour** does not exist yet; the ACCENT band is reserved and waiting for it.
- **Ruined vs lived-in state** was discussed as a future pass and not started.
- **NPCs populating settlements** — not started. [[NPC Figures]] is the existing voxel
  figure system that would host it.
- **Buildings in the road structure** (the "insert buildings into the road" hook) was
  planned as the next road piece and was overtaken by the city work; the city's plot/street
  publication covers the city case, but a roadside building hook for open highway does not
  exist.
- **No test-harness coverage.** These modules are exercised by tuners and ad-hoc smoke tests
  only; there is no suite in `test-harness/tests/`. The orphans gate passes solely because
  the prototypes import them.

---

## Gotchas paid for in this arc

- **Deploy gates are `lint` → `format:check` → `typecheck` → `build`** (`.github/workflows/deploy.yml`),
  and husky runs `npm run check` pre-commit. **`npm run verify` locally can pass while CI
  fails**: an incremental `tsbuildinfo` masked a real type error. `rm -f *.tsbuildinfo`
  before trusting a green typecheck.
- **A failed deploy leaves gh-pages on the previous commit**, so an unrelated session's
  broken commit silently blocks your page from going live. That happened here: a
  `game.cavern` vs `game.caverns` typo in `src/game/cavernDebug.js` failed typecheck and held
  back every deploy until it was fixed.
- **Confirm a deploy by CONTENT, not HTTP 200.** Match the built bundle hash
  (`ls dist/assets/<name>-*.js` against the deployed page) or grep for a marker string the
  new build introduces.
- **A parallel session pushes to `main` constantly.** Commit first, then
  `git pull --rebase`, then push in a retry loop; do not `git add` before a rebase.
- **`str_replace` on a mangled region is worse than viewing first.** One sawtooth edit here
  removed a helper and left an orphaned argument list, which only the next verify caught.
