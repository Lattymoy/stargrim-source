# Sprite Bake Remediation — 2026-07-21

**Status:** REFERENCE. Follow-up ledger for [[Sprite Bake Pipeline Audit 2026-07-21]].
The expansion block remains active until every open root below is closed and measured.

## Closed or rooted in this remediation chain

### Runtime manifest requirements

`src/render/omniSpriteBake.js` distinguishes basic packing validity from runtime usability.
Runtime consumers can require named actions, finite packed-action anchors, positive loop timing,
source rectangles inside the loaded image, and a canonical public asset URL.

### Cavern foe loader

`src/dungeon/cavernBodies.js` shares one in-flight request, retries after failure, validates every
used role before publication, loads no extractor image, and retains slabs until the complete
required set is usable. Behavioral gates cover request sharing, retry, role filtering and
partial-state rejection.

### Morph visual cache identity and raster tokens

`src/morph/morphRuntimeCache.js` includes stable palette content in its cache scope. Equivalent
palette objects share coloured face lists; different liveries cannot cross.

Cached face lists now carry immutable `{ kind, action, frame }` tokens. New consumers read them
through `tokenForMorphFaces()` and select pixels through `cellForMorphToken()`. A later actor build
cannot overwrite an earlier actor's frame choice. A focused interleaving harness passes **6/6**
assertions, including wrong-form, unsupported-pose and unmatched-livery rejection.

The old `morphBake.cellFor()` path still reads `lastSelection` for the existing surface consumer.
Token generation is rooted; compatibility removal remains open.

### Extractor runtime loader prepared

`src/space/extractorSpriteRuntime.js` owns state/action timing, shared eight-yaw selection,
required action and dimension validation, figure-height scaling, image bounds, canonical asset
resolution, shared in-flight loading, validation before and after decode, atomic publication and
timed retry. Launch playback mirrors the full 1.6-second rise.

Behavioral gates cover concurrent request sharing, retry backoff, decoded-image rejection and no
partial publication. The surface consumer handoff remains open.

### Build verification path prepared

The extractor bake has a pinned and isolated verification path:

- `tools/package-lock.json` pins `@napi-rs/canvas`;
- `tools/headlessCanvas.mjs` is the single renderer boundary;
- `tools/extractor-spritebake.mjs` supports isolated output and an explicit base manifest;
- `npm run sprite:setup` performs the clean tools install;
- `npm run sprite:bake:extractor` is the canonical committed-output bake command;
- `npm run sprite:verify` requires the Canvas-backed morph parity path and runs the atlas gates;
- `tools/verify-extractor-bake.mjs` rebakes into a temporary directory;
- committed extractor metadata and decoded RGBA pixels are compared to the clean rebake;
- every generated extractor cell is checked for blank output and painted edge pixels.

The tools lock installs successfully in a clean local directory. An isolated bake produced the
expected 792 × 2420 atlas and 160 nonblank, unclipped cells. The committed decoded-pixel comparison
has **not** been observed in the connected repository checkout, so output provenance is not yet
recorded as closed.

The deploy workflow now runs `npm run sprite:verify` before building. The connected GitHub tool
has not returned the push-triggered run result, so the gate is live but not observed green here.

### Bounded page planning

`planOmniAtlasPages()` splits global action rows into bounded physical texture pages while
preserving the original contiguous action/frame order. Page-local selection carries an explicit
page index, and malformed page metadata fails validation.

For the current 96 × 84 morph cells:

- one 4096-high page holds 48 rows;
- the current 35-row plan remains one 768 × 2940 page;
- 13 rows remain before a second page is mandatory.

Boundary gates lock frame 47 to page 0 and frame 48 to page 1 on a larger synthetic plan. Row
width overflow is rejected rather than silently producing an unsupported texture.

### Runtime page residency policy

`src/render/omniPageResidency.js` implements strict byte-budgeted residency:

- least-recently-used eviction for unprotected pages;
- reference-held and pinned pages cannot be evicted;
- registration and budget changes are transactional;
- protected pages cannot force the manager over budget;
- unprotected pages are evicted when the budget shrinks;
- explicit removal and budget eviction carry different disposal reasons;
- resident bytes, pages, protection state, evictions and removals are observable.

The residency module passes **11/11** focused local assertions and is part of the canonical sprite
verification command. It is not connected to decoded runtime page resources yet.

## Still open

### 1. Surface extractor consumer

`surfaceWorld.js` still owns the old one-shot loader, private action selector and invalid scale
formula. It must consume `extractorSpriteRuntime.js` and enter the primitive fallback whenever
fetch, validation, image bounds, cell selection or destination calculation fails.

This is the first remaining implementation root.

### 2. Build output provenance result

Run the canonical `npm run sprite:verify` in a repository checkout and record its committed
manifest/RGBA result. Any reported drift must be resolved by rooting the baker or intentionally
regenerating and reviewing the committed atlas; the gate may not be weakened to accept drift.

### 3. Surface token adoption and compatibility removal

The explicit token path exists and is interleaving-safe. `surfaceWorld.js` must pass the token for
its `liveFaces` into `cellForMorphToken()`. After that consumer is gated, `lastSelection` and the
ambient `morphBake.cellFor()` compatibility path must be deleted.

### 4. Physical page resources, worker bake and device budgets

The planner and residency policy exist, but the current morph still rasterizes synchronously into
one main-thread canvas. Consumers do not load or allocate page-local resources, and no worker owns
runtime baking yet.

There are no recorded mobile bake-time, hitch, peak-residency, cache-hit CPU or minimum useful
hit-rate budgets. The residency manager intentionally has no invented default budget.

### 5. Full population and pixel coverage

The extractor has blank-cell and clipping checks. The procedural morph still needs all-action,
all-weapon, all-frame and all-yaw parity plus seed/class/topology population bounds.

## Validation performed

Focused local validation covers extractor action selection, launch timing, scale, deployment URL,
required dimensions, image bounds, loader request sharing, retry backoff and atomic publication;
palette-equivalent cache hits and livery isolation; **6/6** explicit raster-token assertions; foe
loader request sharing, retry, role filtering and no partial publication; clean tools installation;
a generated extractor atlas with 160 nonblank, unclipped cells; and **11/11** page-residency
assertions.

The extractor runtime suite passes **17/17** focused assertions. GitHub has not reported a
complete repository CI result or the canonical committed-pixel verification result for this
remediation chain.

## Expansion rule

Do not migrate fleet vessels or another asset category until the surface extractor consumer,
build provenance result, surface token adoption, physical page integration and measured
device-budget roots are closed. The goal remains:

**Every finite visual has a reproducible omnidirectional bake path; only measured, useful pages
become resident at runtime.**
