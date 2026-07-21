# Sprite Bake Pipeline

**Status:** FOUNDATION PARTIAL — AUDITED 2026-07-21. Shared planning, bounded page layout,
explicit morph raster tokens, foe runtime loading, and visual cache identity are live, but
expansion is **BLOCKED** pending the remaining roots in [[Sprite Bake Pipeline Audit 2026-07-21]]
and [[Sprite Bake Remediation 2026-07-21]]. Do not migrate another asset category yet.

## Purpose

Every finite visual body should have a reproducible omnidirectional pixel-art bake path rather
than rebuilding static geometry in the frame loop. Authored assets bake at build time.
Seed-generated identities bake after their spec exists.

That does **not** mean every bake stays resident. Runtime residency, paging and eviction are
performance decisions governed by measured device budgets.

## One contract

`src/render/omniSpriteBake.js` owns:

- eight ordered yaw views;
- named actions with explicit frame counts;
- contiguous global action rows;
- wrapped yaw indexing;
- source-cell selection for planned, packed and explicit-cell layouts;
- bounded 4096-pixel page planning;
- explicit page indexes and page-local cell coordinates;
- basic manifest/layout validation;
- runtime-required action validation;
- packed-action anchors and loop timing;
- loaded-image source-rectangle bounds;
- public asset resolution under the configured deployment base.

Model-specific bakers provide geometry, poses and actions. They must not invent private yaw,
cell, page, anchor, timing or asset-path arithmetic.

The shared schema is not complete yet. Extractor-specific world/figure dimensions and origins
remain in `src/space/extractorSpriteRuntime.js` until those concepts are generalized.

## Paging and residency

`planOmniAtlasPages()` retains one contiguous global action plan while splitting physical output
into bounded texture pages. A cell selected through `cellForOmniPagedFrame()` carries:

- the page index;
- page-local source coordinates;
- the original cell dimensions.

The page boundary is deterministic. For 96 × 84 cells, a 4096-high page contains 48 rows. Frame
47 remains on page 0; frame 48 begins at local row 0 on page 1.

`src/render/omniPageResidency.js` owns decoded-page lifetime under an explicit byte budget:

- strict least-recently-used eviction;
- acquired pages cannot be evicted;
- pinned pages cannot be evicted;
- registration fails before mutation when protected pages leave insufficient room;
- budget reductions are transactional;
- unprotected pages are evicted when the budget shrinks;
- disposal callbacks identify budget eviction versus explicit removal;
- resident bytes, pages, held pages, pinned pages, evictions and removals are observable.

The residency manager passes **11/11** focused local assertions. It is not connected to a runtime
atlas consumer yet. Planning and policy are live; decoded page allocation, loading and consumer
handoff remain open.

## Current implementations

### Procedural morph runtime bake

`src/morph/morphBake.js` bakes a claimed procedural morph after its runtime spec exists. The
current plan contains:

- eight greatsword walk frames;
- eight heavybolt walk frames;
- six lower bare transformation frames;
- five greatsword upper transformation frames;
- five heavybolt upper transformation frames;
- idle, cruise and full-thrust starship frames;
- eight yaws for every frame.

Measured from the plan itself:

```
action frames               35
sprite cells                280
atlas dimensions       768 × 2940
uncompressed RGBA     9,031,680 bytes
uncompressed size          8.61 MiB
bounded pages                 1
rows remaining               13
```

Each action frame builds geometry once and rasterizes that immutable face list at all eight
yaws. The issued/default morph does not currently bake.

The morph plan carries bounded page metadata and is gated against the actual 35-row action set.
Raster output remains one 768 × 2940 canvas because it fits one page. Future action growth must
use physical page canvases rather than allowing that canvas to cross the 4096 limit.

The bake is synchronous on the main thread. The old `~475 ms` number predates the current
implementation and must not be treated as its measured cost.

### Existing foe atlases

Committed foe atlases use packed action descriptors. `cavernBodies.js` resolves their source
rectangles through `cellForOmniManifestFrame()` and owns one canonical load lifecycle:

- the Vite deployment base resolves the primary public asset path;
- concurrent cavern entries share one in-flight promise;
- transient failure clears the promise so a later entry retries;
- only `husk`, `ravager`, `idol` and `flicker` images load;
- the extractor image is not fetched by the cavern;
- required actions, anchors and loop timing validate before publication;
- every source rectangle validates against the loaded image dimensions;
- no partial manifest or image map becomes visible;
- slabs remain the fallback until the entire required set is usable.

The active foe runtime no longer accepts a coordinate-valid but unusable manifest.

### Extractor

The extractor baker consumes `OMNI_YAWS`, `planOmniAtlas()` and `cellForOmniFrame()`.
New bakes write `figureHeightPx`: the baked foot-plane-to-head projection used to convert
`worldHeight` into screen scale. Cell height and ground-anchor position are packing metadata and
may not be substituted for figure height.

`src/space/extractorSpriteRuntime.js` owns and gates:

- simulation-state to action timing;
- shared omnidirectional cell selection;
- the seven required action names;
- origin, cell, world-height and figure-height metadata;
- every source cell remaining inside the loaded PNG;
- destination rectangle calculation from explicit figure height;
- public asset URLs under the shared deployment-base resolver;
- one shared in-flight load;
- validation before and after image decode;
- atomic publication and timed retry.

The committed extractor predates `figureHeightPx`. One exact-signature compatibility bridge
resolves its deterministic 76-pixel figure height; any other missing metadata fails closed. The
bridge must be removed after an intentional reviewed rebake updates the committed manifest.

**The surface consumer is still not wired to this module.** `surfaceWorld.js` continues to use
its private selector, one-shot loader and invalid scale formula. The contract and gates are
ready; the category remains blocked until the consumer uses them and its primitive fallback is
selected whenever loading, validation, image bounds, cell selection or destination calculation
fails.

## Build verification

The build renderer is isolated under `tools/` and pinned by its own lockfile. The canonical
commands are:

```
npm run sprite:setup
npm run sprite:bake:extractor
npm run sprite:verify
```

`tools/verify-extractor-bake.mjs` rebakes into a temporary directory, canonicalizes the legacy
manifest field, compares decoded RGBA pixels rather than PNG compression, and rejects blank or
edge-clipped cells. `sprite:verify` also requires the Canvas-backed morph parity path; a missing
renderer is an error rather than a silent skip. Page-boundary, current morph page-budget, page
residency and explicit raster-token suites are part of the canonical sprite gate.

A clean tools installation has been exercised locally. An isolated extractor bake produced the
expected 792 × 2420 atlas with 160 nonblank, unclipped cells. The canonical comparison against the
committed decoded pixels has not been observed in the connected repository checkout and remains
an open provenance result.

The deploy workflow invokes `npm run sprite:verify` before the application build. The connector
has not reported the push-triggered workflow result, so this is a live gate without an observed
green result here.

## Geometry and raster agreement

`src/morph/rover.js` is a facade over the unchanged geometry renderer in `roverCore.js`.
`morphRuntimeCache.js` retains:

- the face list used for shadows and live fallback rendering;
- matching pose anchors for feet, fists, blade, muzzle, boosters and ship emitters;
- an immutable `{ kind, action, frame }` raster token for each cached face list.

Attacks, active gun motion, airborne poses, running, bank, gear, suspension and unsupported
states fail closed to the live renderer and receive no raster token.

Cache scope includes stable visual identity. Two newly-created palette objects with equal colour
content share a cached frame; the same geometry/topology under a different livery cannot reuse
face lists whose colours were baked for another owner.

New consumers obtain a token with `tokenForMorphFaces()` and resolve pixels through
`cellForMorphToken()`. The token is tied to the returned face list, so another actor may build a
different frame between geometry selection and draw without changing the first actor's result.
A focused interleaving harness passes **6/6** assertions.

The legacy `morphBake.cellFor()` compatibility path still reads module-global `lastSelection`, and
`surfaceWorld.js` still uses that path. The token root is therefore implemented and gated but not
fully adopted. The global compatibility path must be removed after the surface consumer passes its
face token explicitly.

## Observability

`window.__morphBake()` reports:

- registered geometry frames;
- bake-time geometry builds;
- runtime geometry hits/builds;
- raster hits/misses;
- hit percentages;
- bake duration;
- uncompressed atlas bytes.

`createOmniPageResidency().getStats()` reports resident bytes, page counts, protection state and
eviction/removal counts once a consumer adopts it.

No representative mobile bake time, peak residency or play-session hit rate has been recorded.
Hard-coded benchmark helpers are not a performance budget.

## Gates that currently hold

- shared yaw order and wrapping;
- contiguous global action planning;
- bounded page planning and page-local cell selection;
- page-boundary continuity at rows 47/48 for 96 × 84 cells;
- row-width overflow and malformed page metadata rejection;
- the current morph remaining one 768 × 2940 page with 13 spare rows;
- transactional LRU residency, protection, budget shrink and disposal behavior;
- one geometry build per action frame, not per yaw;
- authored gait phases resolving to the intended frame;
- real runtime geometry-cache hits;
- equivalent palette objects sharing one visual cache scope;
- different palettes never sharing coloured face lists or tokens;
- immutable per-face raster tokens;
- two interleaved cached frames resolving independently;
- wrong-form, unsupported-pose and unmatched-livery token rejection;
- dynamic combat fallback;
- packed and explicit manifest storage resolving through one adapter;
- every committed foe source rectangle remaining unchanged;
- foe required actions, anchors, loop timing and loaded-image bounds;
- foe load de-duplication, retry and no extractor overfetch;
- every committed extractor cell matching the shared row plan;
- extractor state/action mapping, required actions and PNG bounds;
- extractor figure-height scale and deployment-base asset URL resolution;
- extractor load de-duplication, validation, atomic publication and retry;
- malformed extractor rows failing closed without crashing validation;
- a pinned headless renderer and canonical verification commands;
- mandatory Canvas availability when the canonical morph parity command runs;
- generated extractor blank-cell and edge-clipping checks.

## Gates still required

- an observed clean committed extractor manifest/RGBA result from `npm run sprite:verify`;
- all actions, weapons, frames and yaws in morph pixel parity;
- procedural seed/class/topology population bounds;
- extractor surface loader retry and primitive-fallback integration;
- surface adoption of explicit raster tokens and deletion of `lastSelection` compatibility;
- physical page canvases and consumer adoption of page-local cells;
- worker-side runtime bake execution;
- measured mobile bake-time, cache-hit and residency budgets;
- page prefetch and eviction behavior under those measured budgets.

Coordinate and generated-cell gates do not by themselves prove that the committed PNG pixels came
from the current baker. The decoded-pixel gate must run and remain strict.

## Required order

1. Wire `surfaceWorld.js` to the extractor runtime contract: validated load, shared selection,
   explicit figure-height scale, Vite base, retry and guaranteed primitive fallback.
2. Execute the canonical committed-pixel verification and resolve any drift without weakening the
   gate.
3. Pass the surface morph face token to `cellForMorphToken()`, then remove the `lastSelection`
   compatibility path. **Token generation and interleaving gates are done.**
4. Allocate physical page canvases, move runtime baking off-thread and connect consumers to the
   residency manager.
5. Measure the current morph on representative mobile devices and set bake, hitch, residency and
   minimum-useful-hit-rate budgets.
6. Expand parity and procedural population gates.
7. Only then migrate fleet vessels.
8. After vessels prove the contract, migrate wreckage, cavern entrances, structures, props and
   vegetation.

## Non-negotiable rules

- No antialiasing or filtered scaling.
- No parallel renderer that can drift from the live reference.
- No blank-frame success.
- No unvalidated runtime metadata.
- No baked shadow; shadows belong to terrain and current altitude.
- No silent stale assets; build-time output must match a clean rebake.
- No unmeasured synchronous runtime bake.
- No global cache side channel for multiple visual owners.
- No texture page beyond the bounded planner.
- No new asset category while an earlier category remains outside the shared runtime contract.
