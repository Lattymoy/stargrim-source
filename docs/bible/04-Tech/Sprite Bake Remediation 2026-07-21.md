# Sprite Bake Remediation — 2026-07-21

**Status:** REFERENCE. Follow-up ledger for [[Sprite Bake Pipeline Audit 2026-07-21]].
The expansion block remains active until every open root below is closed and measured.

## Closed or rooted in this remediation chain

### Runtime manifest requirements

`src/render/omniSpriteBake.js` now distinguishes basic packing validity from runtime usability.
Runtime consumers can require named actions, finite packed-action anchors, positive loop timing,
source rectangles inside the loaded image, and a canonical public asset URL.

### Cavern foe loader

`src/dungeon/cavernBodies.js` now shares one in-flight request, retries after failure, validates
all used roles before publication, loads no extractor image, and retains slabs until the complete
required set is usable. A behavioral gate covers request sharing, retry, role filtering and
partial-state rejection.

### Morph visual cache identity

`src/morph/morphRuntimeCache.js` includes stable palette content in its cache scope. Equivalent
palette objects share coloured face lists; different liveries cannot cross. Selection transport
remains global and is still unsafe for interleaved owners.

### Extractor runtime loader prepared

`src/space/extractorSpriteRuntime.js` now owns state/action timing, shared eight-yaw selection,
required action and dimension validation, figure-height scaling, image bounds, canonical asset
resolution, shared in-flight loading, validation before and after decode, atomic publication and
timed retry. Launch playback now mirrors the full 1.6-second rise.

Behavioral gates cover concurrent request sharing, retry backoff, decoded-image rejection and no
partial publication. The surface consumer handoff remains open.

### Build renderer pinned and baker isolated

`tools/package-lock.json` pins `@napi-rs/canvas` at the renderer boundary exposed by
`tools/headlessCanvas.mjs`. `tools/extractor-spritebake.mjs` can bake into an isolated output
directory against an explicit base manifest instead of mutating committed assets during
verification.

This prepares reproducible verification but does not yet prove committed output provenance.

## Still open

### 1. Surface extractor consumer

`surfaceWorld.js` still owns the old one-shot loader, private action selector and invalid scale
formula. It must consume `extractorSpriteRuntime.js` and enter the primitive fallback whenever
fetch, validation, image bounds, cell selection or destination calculation fails.

### 2. Build output provenance

The renderer is pinned and the baker is isolated, but the repository still needs one canonical
clean-rebake command, clean installation in CI, temporary output, committed PNG/manifest drift
comparison, and mandatory pixel parity.

### 3. Explicit raster selection tokens

`lastSelection` remains a module-global side channel between a geometry build and `cellFor()`.
The cache needs an explicit per-build result token plus a two-owner interleaving gate.

### 4. Paging, residency and device budgets

The current morph atlas remains 8.61 MiB uncompressed and is produced synchronously. There are no
recorded mobile bake-time, hitch, peak-residency, cache-hit CPU or minimum useful hit-rate budgets.

### 5. Population and pixel coverage

Parity is not mandatory and does not cover every action, weapon, frame and yaw. Procedural
population clipping, blank-cell and edge-contact gates remain absent.

## Validation performed

Isolated validation now covers extractor action selection, launch timing, scale, deployment URL,
required dimensions, image bounds, loader request sharing, retry backoff and atomic publication;
palette-equivalent cache hits and different-palette isolation; and foe loader request sharing,
retry, role filtering and no partial publication.

The extractor runtime suite passes **17/17** focused assertions. GitHub has not reported a
complete repository CI result for this remediation chain, so this remains isolated validation.

## Expansion rule

Do not migrate fleet vessels or another asset category until the surface extractor consumer,
build provenance, explicit token and device-budget roots are closed. The goal remains:

**Every finite visual has a reproducible omnidirectional bake path; only measured, useful pages
become resident at runtime.**
