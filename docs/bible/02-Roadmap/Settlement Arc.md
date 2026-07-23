# Settlement Arc

**Status:** SHELVED (2026-07-23, Mac's call: "no roads or cities for now -- unneeded
complexity that doesn't add anything at the moment"). Every settlement module, suite, and
integration point was removed from main the same day; the full working tree at its final
state (through the presence policy, plus the in-flight road-quality findings in the session
transcript) is preserved on branch `shelf/settlements-2026-07-23`. To revive: start from
that branch's file set, not from memory. The text below is the historical record and
remains accurate ABOUT the shelf.

**Status at shelving:** INTEGRATED, FLAG ON (2026-07-23; golden rebaseline pending Mac's standalone
run). Four systems — surface buildings, the road ribbon, the city foundation, and the
terrain-aware road network — built tuner-first, then wired into the live surface across
S1-S5 (see _The integration contract_). `RENDER_FEATURES.settlements` was ON. The four tuner
pages remained the authoring surface; they were no longer the only consumers.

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
the same slot/step palette indexing the voxel bakes use (`DEPTH_K` 0.6, `HEIGHT_K`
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

**Every type varies with its seed — bounded.** Probe-measured on 2026-07-23: 20 of the 22
types were byte-identical across seeds (the `seed` parameter was API theater; only tower and
pod actually varied, dome in slot colour alone). Every sculptor now draws through a shared
`vary(rnd, base, frac)` jitter on its secondary dimensions — heights, radii, annex sizes,
band spacing, tier counts — with the **locked, tuner-approved proportions as the centre of
the distribution**. Variation is bounded: any jittered body stays within 25% of the seed-1
silhouette per axis (gated), the plinths are never varied (the `pruneFloating` law), and
horizontal extents respect their GRID margins so nothing goes flat-sided against the field
edge. Same seed rebuilds byte-identical; SEALED holds at every seed.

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

**`buildRoadFromProfile(profile, cls, opts)` is the join to layer 4.** It builds the ribbon
from a route profile: control points are the profile's samples decimated (~every 5th) with
**every span boundary kept** so a bridge's start is pinned rather than smoothed away by the
spline; deck height is the profile's fill above ground, so bridges and viaducts become real
decks on pillars exactly where the profile says; cuts ride at grade (the terrain carve digs
them at integration — a ribbon cannot excavate); ends come from the route (a cut end
burrows, a track fades to dirt, everything else caps). One authoritative geometry path from
the network's cut/fill samples to road geometry.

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
  widths, row depths, street gaps and pad heights all vary from the seed.
- **Building placement is single-homed in the module.** `placeBuildings(seed, opts)` — with
  the tier tables in `BUILDING_TIERS` — decides what stands on every lot of the last-built
  base: a **downtown gradient** (tall tier in the core, lower at the edges), ~15% of lots
  left as open **plazas**, buildings sitting off-centre within their lots, and the tier
  **filtered to what fits the lot** (`buildingFootprint(type)` against the jittered block —
  before this a hangar could overhang a small lot; a lot too small for even the LOW tier
  stays open ground). Returns placement data `{i, type, seed, scheme, x, y, z, sx, sy, sz}`;
  it draws nothing. This policy lived only in `prototypes/city-builder.html` before
  2026-07-23 — the tuner now imports it, so what ships is what the tuner shows.
- **A gate on every side** (2026-07-23; before this only the +/-y walls opened, both onto
  one vertical street, and an eastbound trunk routed around the city). Each side's gate is
  aligned to the most central corridor of the matching kind -- vertical streets feed
  north/south, horizontal feed east/west -- the wall genuinely breaks at every opening, and
  the gateway (towers + lintel) is built axis-aware in gate-local ALONG/ACROSS coordinates.
  `cityApproaches` leaves every gate along its own normal.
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
   **measured, not guessed**: it marches outward looking for the far bank -- on **eight
   axes** since 2026-07-23 (with four, a channel running diagonally between them could read
   wide enough to refuse a bridgeable crossing) -- so a narrow channel is bridgeable and
   open water is refused. **The lava verdict is field-based, not
   height-based** — the lava surface sits ABOVE `WATER_LVL`, so a height test alone routed
   highways straight across molten rivers (the cave-mouth bug class, caught by probe on
   2026-07-23). On a lava world (`lavaAmt > 0` gates it; `riverDist` is raw noise on every
   other biome) the whole corridor out to `RV_OUT` takes `GROUND.LAVA` — channel, banks and
   levee, the same ruling the mouths and wrecks follow — and so does a crater lake's glowing
   floor (`lavaHeat > 0`).
2. **Cost.** Grade is punished quadratically, side-slope penalised (benching into a
   hillside is expensive even on the level), bridges priced by span, and cliffs/ocean/lava
   refused outright.
3. **`planRoute(...)`** — A\* over that cost lattice (cell size scales with journey length),
   simplified by Douglas-Peucker into control points for the ribbon's spline.
4. **`profileRoute(points, cls)`** gives the road its **own elevation**: terrain smoothed
   into a grade line, lifted clear of water, slope-limited to the class maximum. **Endpoint
   anchors** (`opts.anchorA` / `opts.anchorB`, 2026-07-23) pin the end elevations so a gate
   meets its city platform exactly, not at a step: a high anchor seeds the floor envelope, a
   LOW anchor builds the mirror **grade-legal ceiling** by the same two O(n) passes, and the
   profile relaxes inside the band (half-step redistribution against a pinned boundary is a
   standing wave -- measured stalled at pass 60 -- which is why the ceiling is an envelope,
   not a clamp in the loop). Where floor and ceiling conflict the floor wins: the deck must
   clear; the anchor is exact wherever legal. Each sample
   then reports **cut** (excavate) or **fill** (embankment), with `tunnel`/`viaduct` flagged
   past the class limits and `bridge` over water. Samples on lava ground take kind `lava`
   and are counted in `stats.lavaHits` — the profile's 26u step is the fine check the plan
   lattice cannot promise, because at its 220u ceiling the lattice can step clean-cell to
   clean-cell **across** the 104u lava corridor. `buildNetwork` treats any `lavaHits > 0` as
   a failed route: one re-plan at the finest cell (45u, where the corridor cannot be
   jumped), then an honest drop with `why: 'lava'`.
5. **`carveHeight(sample, dist, naturalZ)`** — the integration contract (below).
6. **`buildNetwork(nodes, opts)`** — cities joined by highway trunks (minimum spanning tree
   plus redundant links so the map loops), settlements picked up by the trunks that pass
   them or spurred to real junctions, lone buildings on dirt-track spurs. **The tree runs on
   ROUTED cost, not the crow's** (2026-07-23): every city pair is estimated once by
   `planRoute` at the coarse lattice ceiling (`cost` is now returned -- the A\* g-total), so
   the crow-closest pair separated by a bay prices Infinity and the tree routes around it
   instead of picking the doomed edge; the extras choose by the same estimates. Routes the terrain
   refuses are **dropped and reported**, not forced; an MST edge the terrain refuses tries
   up to two next-nearest already-linked cities before leaving a city stranded. Redundant
   links are the **geometrically closest un-trunked city pairs** (deduped), not index
   arithmetic. Returns `{ links, dropped, junctions }`.

**`ROAD_CLASSES` is where the character lives.** `highway` / `road` / `track` differ in grade
limit (6% / 10% / 17%), bridge span, how hard grade is priced, and cut/fill limits — so a
highway insists on gentle grades and long bridges while a track scrambles over a ridge. The
classes look different on the map without anyone drawing them differently.

**Trunks run THROUGH the settlements they pass.** Each MST edge is planned once as a probe,
then every settlement within `captureDist` (default **900u**) of the **routed** polyline —
not the straight chord, which misses everything the terrain detours toward — is inserted as
a via point in chainage order and the edge is re-planned leg by leg through them
(`link.via`, each leg terrain-planned so the detour is honest). That is what produces the
intended feel of a drive passing through small places on the way to a city. A settlement no
trunk passes **spurs to the nearest point ON a trunk** — a real junction, recorded in
`junctions: [{x, y, s, link, spur}]` — never to a distant city centre. Before this the code
attached every settlement to the nearest city **centre point**: probe-measured spur ratios
ran 1.5–7.5x longer than the trunk sitting right there, and the doc's old claim that
settlements "attach to the nearest trunk" was simply false.

**Cities connect at their GATES.** A city node may carry `ports: [{x, y, nx, ny}]` (world
space; layer 3's `cityGates` transformed by the caller). A link then terminates **at** the
facing gate, and the final approach control point is set out along the gate normal
(`PORT_APPROACH = 150`) so the spline enters **perpendicular through the opening** — a road
crossing its own wall at a slant reads as a mistake. Without ports, links meet the node
centre as before.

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

**S1 SHIPPED 2026-07-23 -- the kernel carve choke point.** Mac lifted the integration
deferral with two conditions: careful, and built so it never needs a refactor. The shape
that satisfies both: settlements never enter `surfaceWorld`'s body at all (the extraction
arc is sawing it; a born-extracted module follows), and the terrain reshaping happens at
ONE data-driven choke point inside `terrainKernel` -- `setSurfaceCarve({roads, cities})`
takes flat Float32Arrays (roads stride 5: x, y, roadZ, corridor, skirt; cities stride 6:
cx, cy, hx, hy, platformZ, skirt), builds a spatial hash (cell 256u, each sample indexed
into every cell its influence touches, so the hot-path miss is one Map.get), and BOTH
`elevAt` and `roverGroundH` apply `carveAt` as their final step -- every consumer (live
raster, cache bake, both workers) inherits the carved ground and the cache's gh == wz
identity cannot split. `carveHeight` single-homes in the kernel (the network layer
re-exports it; the staged knownDead entry expired). Workers: the bake worker takes carve
per job beside `amounts`; the raster worker re-runs `configure` every frame, so configure
does NOT clear the carve -- the host ships it version-gated (once per `setSurfaceCarve`,
frames otherwise carry only the version) and surface setup clears explicitly. Values are
f32 (clone weight); the corridor equality is exact at `Math.fround`. Gated by
`terrain-carve.test.mjs` (11), six break classes red including the identity split and the
raster hand-off. Bake cost measured for S2: scatter+network 0.7-1.4s per planet across
biomes -- an async settlementBakeWorker on the terrainBakeWorker pattern, not an arrival
hitch. **S2 SHIPPED 2026-07-23 -- the async bake pipeline.** One pure body, three callers:
`settlementBake.js` (`bakeSettlementLayout(seed, amounts, opts)`) scatters, dresses each
city site by RUNNING its base layout for the real gate positions (ports = gates translated
to world space; platform extents from the gate wall planes; `platformZ` = uncarved local
ground + `CITY_PLINTH_H` 26), builds the network with platform anchors flowing through
`addVia` into the profile (a link touching a city ends AT plinth height -- the anchor law,
gated against the bake's own per-link `anchorA`/`anchorB` record, never proximity guesses),
and flattens the kernel carve arrays. `settlementBakeWorker.js` is a thin shim
(terrainBakeWorker doctrine, carve buffers transferred zero-copy);
`settlementWorld.js` is the born-extracted host: generation-guarded against surfaces
changing under an in-flight bake, watchdogged, with a dynamic-import sync fallback so
headless runs share the same body. Gating is a module-local `SETTLEMENTS_ENABLED = false`
-- deliberately NOT a RENDER_FEATURES flag yet, because the registry's laws (default true,
must move a parity scenario) both belong to S5 when rendering exists and the golden
rebaselines on Mac's eye. surfaceWorld's whole diff: one import, one
`initSettlements(settlementSeed(feature, variantKey), amounts)` call placed BEFORE the
field-grid rebuild so no chunk bakes against a stale carve. The seed derives from
(feature, variant key) -- the same things that determine the terrain itself. FLAGGED for
S3, loudly, in `applyBake`: chunks the field cache baked before an async layout lands are
pre-carve; the ring must be invalidated at that moment or cached and live terrain disagree
along roads. Gated by `settlement-bake.test.mjs` (11), six break classes red including a
poisoned-carve probe the first cut could not see. **S3 SHIPPED 2026-07-23 -- ground rendering + cache-era coherence.** Roads and platforms
appear as GROUND MATERIAL inside `rasterTerrain` itself -- conformal by construction, no
sprites, no decals: `carveMatAt(wx, wy)` (same spatial index as the height carve) returns
paved / shoulder / platform, the raster swaps the biome base colour for the settlement
material and the rock texture yields to paving; the skirt stays mat 0 and wears the biome's
own ground under the height blend. The road carve row grew to stride 6 -- [x, y, roadZ,
pavedHalf, corridor, skirt] -- because the paved band is the class's own width, not a
guessed fraction of the corridor. Cache coherence rooted in terrainCache, self-healing:
every chunk stamps the carve VERSION it baked under, `gridWant` sweeps stale-era chunks
per frame, `gridPublish` refuses a publish from an older era, and the bake-worker job now
CARRIES the carve and echoes main's era back (the S1 source-tie had checked only the
workers' consumption and missed that the job never carried it -- supply, echo, stamp,
sweep and refuse are all tied now, plus behavioural sweep/refuse assertions). No
surfaceWorld render diff at all: with no layout the raster pays one null check per pixel.
**S4 rendering LOCKED by Mac 2026-07-23: PER-INSTANCE WORKER SPRITE BAKE** -- each placed
building bakes once to an oblique sprite in the settlement worker (OffscreenCanvas,
wreck/foe atlas doctrine) and ships with the layout. **Comprehensive audit RECORDED same
date**: [[Settlement Audit 2026-07-23]] -- one defect found and fixed (the mid-bake
frankenstein chunk; era now stamped at chunk BIRTH and mid-bake wips abandoned), the
measured numbers, the contracts table S4/S5 build against, 67 assertions / 29 red-proven
break classes. **S4 SHIPPED 2026-07-23 -- buildings end to end on the locked path.** `obliquePaint.js`
single-homes the sprite pipeline's projection, light, shade-step, a pure ctx-agnostic
`paintFaces` (back-to-front, gated on the RECORDED fill sequence after the first ordering
assertion sat green over a gutted sort), `spriteBounds` with a base-point anchor, and a
deterministic `shelfPack`. The bake places buildings per city (`placeBuildings` on the
city's own seed-varied base, translated to world space, z anchored to the pad the lot
stands on) and adds PAD RELIEF: every block pad is a carve rect BEFORE its parent platform
row (first-hit-wins), so pads read raised, streets read platform, and the round-trip law
grew to three levels. The worker paints every placed building ONCE to an OffscreenCanvas
atlas (per-instance, Mac's locked call) and transfers the ImageBitmap; headless ships no
sprites and the render slice draws nothing. `settlementRender.js` is born-extracted on the
wreckRender doctrine -- injected deps beside `initWreckRender`, per-frame state from
`surfaceView.V`, back-to-front by world y, bounds-culled anchored blits scaled by ZV --
and surfaceWorld's whole S4 diff is one import block, one render line, one init line.
**Split to S4b for Mac's eye: city walls + gateways** (they need a world-px scale
decision; the platform, pads and streets already read from the carve + material).
settlement-bake grows to 17; six more break classes red.

**S5 SHIPPED 2026-07-23 -- EVERYTHING ON.** `RENDER_FEATURES.settlements: true` (the sixth
registry flag), consulted at BOTH choke points (the bake in `settlementWorld`, the draw in
`settlementRender`); the module switch retired. The parity harness gets a SYNCHRONOUS bake
path -- the page sets `window.__settleSync`, `initSettlements` bakes inline (layout +
sprite atlas, one shared body) so a capture can never race the async landing; the field
cache survived async because it is byte-neutral, and the carve is not. The coverage law is
ALSO proven headless now: `rasterTerrain` on plain typed arrays moves >100 bytes with a
landed carve and restores to zero on clear, gated in `terrain-carve`. Flip-audit sweep,
all five biomes with the flag on: sync bake 1.8-2.5s (the game's worker path absorbs it;
the parity page pays ~2s per scenario boot), the elevAt/roverGroundH identity holds under
live carves everywhere off-ice, buildings 10-19 per world. **F6 RESOLVED by Mac's presence
policy (2026-07-23): scorched worlds have NO settlements at all**, so the severance
question dissolves by design (the lava network code stays as proven defense but is never
asked). SETTLEMENT PRESENCE, per biome, deterministic per surface via a hashed roll
against `SETTLEMENT_CHANCE` in `settlementWorld`: temperate 0.85 (road systems and cities
are the norm), moons and barren 0.45, ice 0.12 (rare, not never), scorched 0, gas
structurally dry. The gate sits before BOTH transports, so worker and sync paths agree,
and the same surface answers the same way forever. **REBASELINE (Mac's standalone run):**
`node test-harness/surface-parity.mjs --update all` -- every group moves because the
ground itself changed; say so in the commit per the harness's own rule. Remaining: S4b walls/gateways (HELD at Mac's word, 2026-07-23 -- not yet started).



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

- ~~**Nothing is integrated.**~~ Closed 2026-07-23 by S1-S5; the deferral ("I don't want to
  integrate them yet") was lifted.
- **The end-to-end feel is unverified BY MAC.** The pieces are held by geometry smoke tests,
  numeric assertions (grades, clearances, refusals), the two harnesses below and the golden;
  the standalone run that would rebaseline the golden has not happened yet, so how a
  settlement actually reads while driving it remains the open question.
- **Faction colour** does not exist yet; the ACCENT band is reserved and waiting for it.
- **Ruined vs lived-in state** was discussed as a future pass and not started.
- **NPCs populating settlements** — not started. [[NPC Figures]] is the existing voxel
  figure system that would host it.
- **Buildings in the road structure** (the "insert buildings into the road" hook) was
  planned as the next road piece and was overtaken by the city work; the city's plot/street
  publication covers the city case, but a roadside building hook for open highway does not
  exist.
- ~~**No test-harness coverage.**~~ Closed 2026-07-23: `road-network.test.mjs` (25) and
  `structure-models.test.mjs` (15) hold the family -- thirteen break classes proven red
  across the two review passes.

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
