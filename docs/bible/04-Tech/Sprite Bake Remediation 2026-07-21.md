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

### Morph visual cache identity

`src/morph/morphRuntimeCache.js` includes stable palette content in its cache scope. Equivalent
palette objects share coloured face lists; different liveries cannot cross. Selection transport
remains global and is still unsafe for interleaved owners.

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

### 3. Explicit raster selection tokens

`lastSelection` remains a module-global side channel between a geometry build and `cellFor()`.
The cache needs an explicit per-build result token plus a two-owner interleaving gate.

### 4. Paging, residency and device budgets

The current morph atlas remains 8.61 MiB uncompressed and is produced synchronously. There are no
recorded mobile bake-time, hitch, peak-residency, cache-hit CPU or minimum useful hit-rate budgets.

### 5. Full population and pixel coverage

The extractor has blank-cell and clipping checks. The procedural morph still needs all-action,
all-weapon, all-frame and all-yaw parity plus seed/class/topology population bounds.

## Validation performed

Focused local validation covers extractor action selection, launch timing, scale, deployment URL,
required dimensions, image bounds, loader request sharing, retry backoff and atomic publication;
palette-equivalent cache hits and livery isolation; foe loader request sharing, retry, role
filtering and no partial publication; clean tools installation; and a generated extractor atlas
with 160 nonblank, unclipped cells.

The extractor runtime suite passes **17/17** focused assertions. GitHub has not reported a
complete repository CI result or the canonical committed-pixel verification result for this
remediation chain.

## Expansion rule

Do not migrate fleet vessels or another asset category until the surface extractor consumer,
build provenance result, explicit token and device-budget roots are closed. The goal remains:

**Every finite visual has a reproducible omnidirectional bake path; only measured, useful pages
become resident at runtime.**
