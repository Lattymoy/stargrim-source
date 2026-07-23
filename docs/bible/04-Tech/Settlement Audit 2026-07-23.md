# Settlement Audit — 2026-07-23

**Status:** REFERENCE, feature SHELVED same date (Mac's call; see the arc doc). The
measurements below describe branch `shelf/settlements-2026-07-23`, not main. The comprehensive audit Mac called after integration S3, covering the whole
settlement effort to date: the two review passes on the prototype layers and integration
stages S1-S3. Everything below is probe-measured or gate-proven on this date; the probe
itself was deleted after use per the instrument law.

## Verdict

The system is coherent end to end. One real defect was found and fixed during the audit
(F1, the mid-bake frankenstein chunk); one weight is noted and deliberately deferred (F2);
every cross-module contract checked holds. Four suites, 67 assertions, 29 break classes
proven red across the effort.

## The shape (what exists after S3)

**Prototype layers** (`structureModels` / `roadModels` / `cityModels` / `roadNetwork` +
palettes): 22 seed-varying building types (bounded, SEALED), the road ribbon with
`buildRoadFromProfile`, the city base with a gate on every side and `placeBuildings`
single-homed, and the network layer -- lava verdict, routed-cost MST, trunk-through-
settlement capture, junction spurs, gate ports with perpendicular entry, endpoint anchors
with the floor/ceiling envelope pair.

**Integration** (S1-S3): terrain reshaping is ONE data-driven choke point in
`terrainKernel` (`setSurfaceCarve`, road rows stride 6, city rows stride 6, spatial hash
cell 256u) applied identically by `elevAt` and `roverGroundH`; the per-surface layout is
baked async by `settlementBakeWorker` over the pure `bakeSettlementLayout` body, hosted by
the born-extracted `settlementWorld` (generation-guarded, watchdogged, sync fallback);
settlement ground renders as raster MATERIAL (`carveMatAt`: paved / shoulder / platform);
and the field cache is era-coherent (chunks stamp their carve version at BIRTH, the ring
sweeps stale eras, publishes from older eras are refused, mid-bake wips are abandoned).
`surfaceWorld`'s entire footprint: one import block, one `initSettlements` call, one
`carve` field on the bake-worker job.

## Measured numbers

- Full bake (barren, 3 cities / 6 settlements / 8 buildings, radius 9000): **1,655ms** --
  worker territory, confirmed. Lava ~750ms (sparse), temperate ~1,300ms.
- Carve payload: roads **112,248 B** (4,677 samples at stride 6), cities 72 B. Version-
  gated to the raster worker; per-job to the bake worker.
- Layout (nodes + links + samples + junctions): **428 KB** as JSON-equivalent;
  `structuredClone` **4.8ms** -- once per surface bake, acceptable.
- `carveMatAt`: **~448ns** per query against a live layout. The raster consults it per
  COLUMN SPAN (~1-4k calls/frame), not per pixel: real cost **~1ms/frame** worst case in
  the worker. An empty world pays one null check per span.

## Findings ledger

- **F1 (defect, FIXED + gated this audit): the incremental main-thread bake path bypassed
  the era stamp.** `gridEnsure`'s wip chunks were born unstamped, and a settlement carve
  landing MID-BAKE would have finished a chunk half pre-carve, half post -- published live
  for a frame before the sweep caught it. Root fix: the era is stamped in `beginChunk`
  (birth, so every path inherits), and the wip continuation abandons a wip whose era no
  longer matches. Gated behaviourally (a wip formed pre-carve is abandoned post-carve and
  the rebake reads carved ground) and proven red.
- **F2 (weight, NOTED, deferred): the layout's per-sample objects dominate its 428 KB.**
  Positions duplicate the carve rows; only `kind` is unique. S4 (ribbons + sprite
  placement) decides what it actually needs before anything is trimmed -- trimming now
  would be guessing at S4's shape.
- **F3 (closed in S3, recorded): the S1 worker source-tie checked CONSUMPTION, not
  SUPPLY.** The bake job never carried the carve; the tie was green while the worker baked
  uncarved ground. The audit confirms the full chain is now tied AND behaviourally
  asserted: supply, echo, stamp, sweep, refuse.
- **F4 (compat, verified): the tuners survive every contract change.** network-builder
  reads `links`/`dropped` only (both shapes grew, none broke); city-builder imports
  `placeBuildings`; typecheck and all four suites green on the final tree.
- **F5 (perf, verified): the hot path holds.** No-carve worlds: strict no-op proven by
  gate. With a layout: one Map.get per span miss, ~448ns per hit query.

## Contracts (the table S4/S5 build against)

- Road carve row, stride 6: `[x, y, roadZ, pavedHalf, corridor, skirt]` (f32; corridor
  equality is exact at `Math.fround`).
- City carve row, stride 6: `[cx, cy, hx, hy, platformZ, skirt]`; platform wins over any
  road inside its rect.
- `platformZ` = uncarved local ground + `CITY_PLINTH_H` (26); anchored link ends sit at
  it exactly (the anchor law, per-link `anchorA`/`anchorB` record).
- Ports: 4 per city, world-space, from the REAL gates of the seed-varied base.
- Era: `setSurfaceCarve` bumps a version; chunks stamp it at birth; the host ships the
  carve to the raster worker once per version; `configure` does NOT clear (the raster
  worker re-runs it every frame) -- surface setup clears explicitly via
  `initSettlements`/`clearSettlements`.
- Gating: `SETTLEMENTS_ENABLED = false` in `settlementWorld` until S5, when the registry
  flag lands (default true) and the golden rebaselines on Mac's eye.

## Gate inventory

`road-network` 25 · `structure-models` 15 · `terrain-carve` 16 · `settlement-bake` 11 =
**67 assertions**, owner SETTLEMENT throughout. **29 break classes proven red** across the
effort, including three that exposed their own assertions as toothless first (the lattice
jump, the redundant lava rejection, the poisoned-carve probe) -- each rebuilt before being
trusted.

## Locked this date

- **S4 building rendering: PER-INSTANCE WORKER SPRITE BAKE** (Mac, 2026-07-23). Each
  placed building bakes once to an oblique sprite in the settlement worker
  (OffscreenCanvas, wreck/foe atlas doctrine) and ships with the layout; runtime cost is a
  blit, and seed variation stays cheap because instances bake once.

## Open

S4 (buildings + city structure via the locked sprite path; `placeBuildings` joins the
bake), S5 (registry flag + golden rebaseline), F2's trim decision inside S4, and the arc's
standing non-integration items (faction colour, ruined state, NPCs, the roadside-building
hook).

## Addendum, same date -- the S4/S5 flip audit

Run after S4 shipped and Mac called the flip. New probe sweep, ALL FIVE biomes with the
flag on and the synchronous path (the same body the parity page now uses):

| biome | sync bake | links | buildings | dropped | identity off-ice |
|---|---|---|---|---|---|
| crater | 2,497ms | 17 | 14 | 0 | holds |
| barren | 1,814ms | 17 | 10 | 0 | holds |
| ice | 2,166ms | 17 | 15 | 0 | holds |
| lava | 1,779ms | 0 | 15 | 17 | holds |
| temperate | 2,286ms | 16 | 19 | 3 | holds |

- **F6 (RESOLVED same date -- Mac's presence policy): lava severance.** Scorched worlds
  now roll ZERO settlement presence, so no network is ever requested and the severance
  below is moot by design. The measurement stands as the record of why the call was
  needed. Presence table (deterministic per surface): temperate 0.85, moons/barren 0.45,
  ice 0.12, scorched 0. Original finding: At seed 41 the lava rivers genuinely
  partition the map -- no city pair routes at the finest lattice with a 900k expand
  budget, verified directly. Every drop is honest physics (no lava bridges exist). The
  options: lava bridges as a highway class capability, basin-clustered scatter, or
  isolation as lava-world character.
- **F7 (closed in the flip): capture determinism.** The parity page bakes settlements
  SYNCHRONOUSLY (`window.__settleSync`); the field cache survived async landings because
  it is byte-neutral, and the carve is not. Cost: ~2s per scenario boot in the standalone
  harness.
- **F8 (new proof): the coverage law holds headless.** `rasterTerrain` on plain typed
  arrays moves >100 bytes under a landed carve and restores to exactly zero on clear --
  the browser prover's truth, harness-independent, in `terrain-carve`.
- The S2-era assertions that spoke the module switch were rewritten to the registry truth;
  the `myGen` async-fallback guard died with the fallback and its tie died with it.

**Rebaseline instruction (Mac's device, standalone):**
`node test-harness/surface-parity.mjs --update all` -- the ground itself changed, so every
group moves; the harness's own rule asks the commit to say why, and this addendum is the
why.

Totals after the flip: five suites touched, **72 assertions** for the family, **32
red-proven break classes**. After the presence policy landed same date: **77 assertions,
36 red-proven** (the biome sweep table above predates the policy -- scorched now bakes
nothing at all).
