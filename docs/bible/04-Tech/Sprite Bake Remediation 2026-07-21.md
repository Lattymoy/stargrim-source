# Sprite Bake Remediation — 2026-07-21

**Status:** REFERENCE. Follow-up ledger for [[Sprite Bake Pipeline Audit 2026-07-21]].
The expansion block remains active until every open root below is closed and measured.

## Closed in this remediation pass

### Runtime manifest requirements

`src/render/omniSpriteBake.js` now distinguishes basic packing validity from runtime usability.
Runtime consumers can require:

- named actions;
- finite packed-action anchors;
- positive timing for looping actions;
- source rectangles inside the loaded image;
- a canonical public asset URL under the deployment base.

Coordinate validity alone is no longer treated as a sufficient runtime contract.

### Cavern foe loader

The active foe loader in `src/dungeon/cavernBodies.js` now:

- shares one in-flight request across concurrent cavern entries;
- retries after transient failure;
- validates the committed eight-yaw contract;
- validates the actions actually used by each rendered role;
- validates anchors, loop timing and loaded-image bounds;
- loads only `husk`, `ravager`, `idol` and `flicker` images;
- does not load the extractor atlas inside the cavern;
- publishes no partial manifest or image map;
- retains slabs until the complete required set is usable.

A behavioral gate covers request de-duplication, retry, partial-state rejection and extractor
overfetch.

### Morph visual cache identity

`src/morph/morphRuntimeCache.js` now includes stable palette content in its cache scope. Equivalent
palette objects share cached coloured faces; different liveries cannot cross even when geometry
and topology objects are identical.

This closes visual identity only. Selection transport remains global and is still unsafe for
interleaved owners.

### Extractor runtime contract prepared

`src/space/extractorSpriteRuntime.js` now owns:

- state/action timing;
- shared eight-yaw cell selection;
- required action validation;
- origin, cell, world-height and figure-height validation;
- loaded-image bounds;
- destination scaling from explicit foot-plane-to-head height;
- deployment-base asset resolution.

The extractor baker now writes `figureHeightPx`. The committed atlas predates that field, so one
exact metadata signature resolves its deterministic 76-pixel figure height until a reproducible
rebake replaces the legacy manifest.

Malformed rows and unknown legacy metadata fail closed.

## Still open

### 1. Surface extractor consumer

`surfaceWorld.js` still owns the old one-shot loader, private action selector and invalid scale
formula. It must consume `extractorSpriteRuntime.js` and enter the primitive fallback whenever
fetch, validation, image bounds, cell selection or destination calculation fails.

This is the first remaining implementation root.

### 2. Reproducible build output

The extractor baker still imports an undeclared Canvas backend. Pixel parity still skips when the
backend is unavailable. There is no canonical clean-rebake command or committed PNG/manifest byte
drift gate.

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

Local isolated smoke harnesses passed for:

- extractor action selection, scale, deployment URL and malformed-row handling;
- palette-equivalent cache hits and different-palette isolation;
- foe loader request sharing, retry, role filtering and no partial publication;
- syntax and Prettier formatting of the changed `src/` modules.

GitHub has not reported a complete repository CI result for this remediation chain. The Bible
therefore records these as isolated validation, not full-suite confirmation.

## Expansion rule

Do not migrate fleet vessels or another asset category until the surface extractor consumer,
reproducible bake, explicit token and device-budget roots are closed. The goal remains:

**Every finite visual has a reproducible omnidirectional bake path; only measured, useful pages
become resident at runtime.**
