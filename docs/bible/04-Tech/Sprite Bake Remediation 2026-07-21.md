# Sprite Bake Remediation — 2026-07-21

**Status:** REFERENCE. Follow-up ledger for [[Sprite Bake Pipeline Audit 2026-07-21]].
The expansion block remains active until every open root below is closed and measured.

## Closed or rooted in this remediation chain

### Runtime manifest requirements

`src/render/omniSpriteBake.js` now distinguishes basic packing validity from runtime usability.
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

### Build output provenance

The extractor bake now has a pinned and isolated verification path:

- `tools/package-lock.json` pins `@napi-rs/canvas`;
- `tools/headlessCanvas.mjs` is the single renderer boundary;
- `tools/extractor-spritebake.mjs` supports isolated output and an explicit base manifest;
- `npm run sprite:setup` performs the clean tools install;
- `npm run sprite:bake:extractor` is the canonical committed-output bake command;
- `npm run sprite:verify` requires the Canvas-backed morph parity path and runs the atlas gates;
- `tools/verify-extractor-bake.mjs` rebakes into a temporary directory;
- committed extractor metadata and decoded RGBA pixels must match the clean rebake;
- every generated extractor cell must be nonblank and have no painted edge pixels.

The previous dependency-optional parity and silent stale-asset gaps are closed for the extractor.

## Still open

### 1. Surface extractor consumer

`surfaceWorld.js` still owns the old one-shot loader, private action selector and invalid scale
formula. It must consume `extractorSpriteRuntime.js` and enter the primitive fallback whenever
fetch, validation, image bounds, cell selection or destination calculation fails.

This is the first remaining implementation root.

### 2. Explicit raster selection tokens

`lastSelection` remains a module-global side channel between a geometry build and `cellFor()`.
The cache needs an explicit per-build result token plus a two-owner interleaving gate.

### 3. Paging, residency and device budgets

The current morph atlas remains 8.61 MiB uncompressed and is produced synchronously. There are no
recorded mobile bake-time, hitch, peak-residency, cache-hit CPU or minimum useful hit-rate budgets.

### 4. Full population and pixel coverage

Extractor clean-rebake, blank-cell and clipping gates are live. The procedural morph still needs
all-action, all-weapon, all-frame and all-yaw parity plus seed/class/topology population bounds.

## Validation performed

Focused validation now covers extractor action selection, launch timing, scale, deployment URL,
required dimensions, image bounds, loader request sharing, retry backoff and atomic publication;
clean extractor manifest/pixel drift, blank and clipped cells; mandatory Canvas morph parity on
`sprite:verify`; palette-equivalent cache hits and livery isolation; and foe loader request
sharing, retry, role filtering and no partial publication.

The extractor runtime suite passes **17/17** focused assertions. GitHub has not reported a
complete repository CI result for this remediation chain, so this remains isolated validation.

## Expansion rule

Do not migrate fleet vessels or another asset category until the surface extractor consumer,
explicit token and device-budget roots are closed. The goal remains:

**Every finite visual has a reproducible omnidirectional bake path; only measured, useful pages
become resident at runtime.**
