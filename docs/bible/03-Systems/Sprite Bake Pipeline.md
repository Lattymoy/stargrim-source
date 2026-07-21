# Sprite Bake Pipeline

**Status:** FOUNDATION LIVE — shared 8-yaw atlas contract, procedural morph runtime bake, and committed extractor/foe manifest adapter integrated (2026-07-21). Asset migration remains active.

## Purpose

Every finite visual body should ship or resolve as omnidirectional pixel art rather than rebuilding geometry in the frame loop. Authored assets bake at build time. Seed-generated identities bake once after their spec exists, then reuse the resulting atlas and geometry frames.

## One contract

`src/render/omniSpriteBake.js` owns the common atlas rules:

- eight ordered yaw views;
- named actions with explicit frame counts;
- contiguous action rows;
- fixed cell dimensions and anchors;
- wrapped yaw indexing;
- manifest/layout validation.

Model-specific bakers provide geometry, poses and actions. They do not invent a second packing or indexing scheme.

## Existing atlas migration

The committed atlases predate the shared planner and use two physical layouts:

- foes use packed action descriptors (`atlasX/Y`, frame dimensions, frame count);
- the extractor uses explicit `[frame][yaw]` source-cell arrays.

Those are now two storage forms accepted by one manifest contract. `cellForOmniManifestFrame()` resolves both into the same `{ x, y, w, h }` source rectangle, and `validateOmniManifest()` rejects malformed angle counts, actions, frame dimensions or missing yaw cells before an atlas is accepted.

`cavernBodies.js` no longer owns foe coordinate arithmetic. The extractor build script now consumes `OMNI_YAWS`, `planOmniAtlas()` and `cellForOmniFrame()` directly; surface playback still reads the extractor's explicit cells, which are already the contract's data form. Existing source rectangles remain unchanged; the migration removes duplicated packing and foe-indexing law, not pixels.

## Procedural morph implementation

`src/morph/morphBake.js` is the first runtime consumer. The player morph cannot be baked during the application build because its body is generated from a runtime seed/spec.

The current bake contains:

- equipped greatsword walk cycle;
- equipped heavybolt walk cycle;
- lower bare transformation frames;
- weapon-correct upper transformation frames;
- idle, cruise and full-thrust starship frames;
- eight yaws for every frame.

Each action frame builds geometry once and renders that immutable frame at all eight yaws. The previous implementation rebuilt the same geometry once per yaw.

## Geometry and raster must agree

`src/morph/rover.js` is now a facade over the unchanged renderer in `roverCore.js`. `morphRuntimeCache.js` retains both:

- the face list used for shadows and live fallback rendering;
- the matching pose anchors used by feet, fists, blade, muzzle, boosters and ship emitters.

A raster cell is selected only when the current pose resolves to the same cached action/frame. Attacks, airborne poses, running, bank, suspension and unsupported states fail closed to the live renderer. A baked neutral or unarmed frame may never replace a dynamic or equipped frame merely because it looks close.

Only one procedural player atlas is active. Claiming a replacement clears the superseded geometry frames and pose snapshots; a failed bake clears partial registrations.

## Observability

`window.__morphBake()` reports:

- registered geometry frames;
- bake-time geometry builds;
- runtime geometry hits/builds;
- raster hits/misses;
- hit percentages;
- bake duration;
- uncompressed atlas bytes.

A bake that rarely hits is memory without value and must be reduced or redesigned based on these measurements.

## Gates

The harness locks:

- shared yaw order and wrapping;
- contiguous action packing and atlas bounds;
- both committed manifest storage forms resolving through one adapter;
- committed extractor and foe source rectangles remaining unchanged;
- malformed manifests failing closed;
- one geometry build per action frame, not per yaw;
- real runtime geometry-cache hits;
- geometry and raster selection resolving to the same frame;
- memory accounting;
- equipped-frame byte parity with the live renderer when Canvas is available;
- unsupported dynamic poses falling back rather than displaying a wrong bake.

## Migration order

1. Measure the live procedural morph hit rates on representative mobile terrain.
2. Move the runtime bake off the main thread with `OffscreenCanvas` where supported.
3. **DONE:** port extractor and existing foe atlases onto the shared manifest/layout helpers.
4. Bake fleet vessels with palette-indexed pixels so liveries remain runtime-selectable.
5. Bake wreckage, cavern entrances, structures, props and vegetation.
6. Remove a live geometry path only after its baked replacement has parity, state coverage, fallback and drift gates.

## Non-negotiable rules

- No antialiasing or filtered scaling.
- No parallel renderer that can drift from the live reference.
- No blank-frame success.
- No state name in a manifest that the runtime never sets.
- No baked shadow: shadows belong to terrain and current altitude.
- No silent stale assets: build-time bakes require a clean-rebake drift gate before their live renderer is removed.
