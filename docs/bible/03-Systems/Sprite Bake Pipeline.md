# Sprite Bake Pipeline

**Status:** FOUNDATION PARTIAL — AUDITED 2026-07-21. Shared planning and foe manifest
indexing are live, but expansion is **BLOCKED** pending the roots in
[[Sprite Bake Pipeline Audit 2026-07-21]]. Do not migrate another asset category yet.

## Purpose

Every finite visual body should have a reproducible omnidirectional pixel-art bake path rather
than rebuilding static geometry in the frame loop. Authored assets bake at build time.
Seed-generated identities bake after their spec exists.

That does **not** mean every bake stays resident. Runtime residency, paging and eviction are
performance decisions governed by measured device budgets.

## One contract

`src/render/omniSpriteBake.js` currently owns:

- eight ordered yaw views;
- named actions with explicit frame counts;
- contiguous action rows;
- wrapped yaw indexing;
- source-cell selection for planned, packed and explicit-cell layouts;
- basic manifest/layout validation.

Model-specific bakers provide geometry, poses and actions. They must not invent private yaw or
cell arithmetic.

The schema is not complete yet. Runtime-required anchors, loop timing, figure height, image
bounds, page dimensions and required actions are not fully validated.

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
```

Each action frame builds geometry once and rasterizes that immutable face list at all eight
yaws. The issued/default morph does not currently bake.

The bake is synchronous on the main thread. The old `~475 ms` number predates the current
implementation and must not be treated as its measured cost.

### Existing foe atlases

Committed foe atlases use packed action descriptors. `cavernBodies.js` now resolves their
source rectangles through `cellForOmniManifestFrame()` instead of owning coordinate arithmetic.
Invalid cells fall through to the existing slab fallback.

### Extractor

The extractor **baker** now consumes `OMNI_YAWS`, `planOmniAtlas()` and
`cellForOmniFrame()`.

The extractor **surface runtime is not migrated**. It still reads explicit `[frame][yaw]`
arrays directly and does not use shared manifest validation. Its current world-height scale
formula is invalid for the committed metadata (`121 - 2 × 91 = -61`), so the clamp always
selects `0.5` and `worldHeight` does not control displayed size.

The prior migration status marked this category done too early.

## Geometry and raster agreement

`src/morph/rover.js` is a facade over the unchanged geometry renderer in `roverCore.js`.
`morphRuntimeCache.js` retains:

- the face list used for shadows and live fallback rendering;
- matching pose anchors for feet, fists, blade, muzzle, boosters and ship emitters.

Attacks, active gun motion, airborne poses, running, bank, gear, suspension and unsupported
states fail closed to the live renderer.

The current cache is single-owner by implementation, not by contract. It passes the selected
action/frame through module-global `lastSelection`, and its key does not include palette or
paint identity. This must be replaced before multiple actors or asset categories use it.

## Observability

`window.__morphBake()` reports:

- registered geometry frames;
- bake-time geometry builds;
- runtime geometry hits/builds;
- raster hits/misses;
- hit percentages;
- bake duration;
- uncompressed atlas bytes.

No representative mobile bake time, peak residency or play-session hit rate has been recorded.
Hard-coded benchmark helpers are not a performance budget.

## Gates that currently hold

- shared yaw order and wrapping;
- contiguous action planning;
- one geometry build per action frame, not per yaw;
- authored gait phases resolving to the intended frame;
- one real runtime geometry-cache hit;
- dynamic combat fallback;
- packed and explicit manifest storage resolving through one adapter;
- every committed foe source rectangle remaining unchanged;
- every committed extractor cell matching the shared row plan;
- one optional live-vs-baked pixel comparison.

## Gates still required

- declared and mandatory headless canvas dependency;
- canonical clean-rebake command;
- committed PNG/manifest drift comparison;
- PNG dimensions and source-rectangle bounds;
- blank-cell and clipped-edge detection;
- all actions, weapons, frames and yaws in pixel parity;
- procedural seed/class/topology population bounds;
- required anchors, idle actions and loop timing in schema validation;
- extractor runtime failure/fallback behavior;
- two-actor cache interleaving;
- same geometry with different palettes;
- current mobile bake-time, cache-hit and residency budgets.

A missing canvas backend currently skips pixel parity rather than failing. Coordinate gates do
not prove that committed PNG pixels came from the current baker.

## Required order

1. Root extractor runtime correctness: shared selection/validation, explicit figure height,
   fallback, Vite base path and retry.
2. Make bakes reproducible from a clean install and enforce clean-rebake drift.
3. Replace global cache selection with explicit per-build tokens and visual identity.
4. Add atlas pages, worker execution, residency limits and eviction.
5. Measure the current morph on representative mobile devices and record the budgets.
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
- No new asset category while an earlier category remains outside the shared runtime contract.
