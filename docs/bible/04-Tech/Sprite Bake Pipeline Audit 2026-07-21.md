# Sprite Bake Pipeline Audit — 2026-07-21

**Status:** REFERENCE. Deep audit of the omnidirectional bake foundation, procedural
morph runtime bake, extractor build-time bake, committed foe manifest migration, runtime
loaders, cache semantics, gates, and the claims recorded in [[Sprite Bake Pipeline]].
Audited at `aaf7f3e`.

---

## Executive verdict

**KEEP THE ARCHITECTURE. BLOCK FURTHER ASSET MIGRATION.**

The shared eight-yaw planner and manifest adapter are the correct foundation. The current
implementation has also rooted two real classes of drift: geometry is built once per action
frame rather than once per yaw, and the foe runtime no longer owns a private copy of atlas
coordinate arithmetic.

It is not yet a pipeline that can safely bake every asset. Four roots must close first:

1. build-time bakes are not reproducible from a clean install;
2. the extractor runtime is outside the shared validation/fallback contract and contains a
   confirmed scale fault;
3. the procedural morph cache communicates through global mutable selection state and does
   not key visual identity;
4. runtime cost and memory have no device budget, despite the first atlas already being large
   and synchronous.

No more asset category should be added until those four are closed. Adding vessels, wrecks,
entrances and props now would multiply unresolved assumptions rather than prove the system.

---

## 1. Measured shape of the current morph bake

The current plan contains 35 action frames:

```
walk-greatsword       8
walk-heavybolt        8
morph-bare            6
morph-greatsword      5
morph-heavybolt       5
ship-idle             1
ship-cruise           1
ship-thrust           1
                     --
total                 35
```

At eight yaws and a fixed 96 × 84 cell:

```
geometry builds per bake       35
sprite raster calls per bake  280
atlas dimensions          768 × 2940
uncompressed RGBA bytes     9,031,680
uncompressed size             8.61 MiB
```

The `5.7 MB` comment beside the surface blit gate is stale. The historical `~475 ms` bake
measurement also predates the current 35-build / 280-raster implementation and is not a
measurement of the code now running.

A single 4096-pixel-high page can hold 48 rows at 84 pixels. The current atlas uses 35, so
only **13 additional rows** fit before a 4096-high budget is exceeded. Idle, attacks, damage,
death or more transformation coverage can cross that boundary immediately. Atlas paging is
not optional for the stated goal.

---

## 2. What is correct and should remain

### Shared layout law

`src/render/omniSpriteBake.js` now owns yaw wrapping, row planning, cell selection and the
adapter between the two committed storage forms. This removes private coordinate arithmetic
from `cavernBodies.js` and routes the extractor baker through the same row plan.

### One geometry build per action frame

`morphBake.js` builds each action frame once, snapshots its pose state, then rasterizes the
same immutable face list at all eight yaws. The old eight-build multiplier is gone.

### Geometry and effects remain coupled

The cache restores the matching `walkerPose` or `shipPose`, so shadows and live effects keep
the same feet, fists, blade, muzzle, nozzle and wingtip anchors as the selected geometry.
This is the right reason to retain geometry beside the raster rather than treating the atlas
as the whole machine.

### Dynamic states fail closed

Attacks, active gun motion, airborne poses, running, bank, gear and unsupported states fall
back to the live renderer. A neutral bake is not substituted merely because it is nearby.

### Cache replacement is bounded

Claiming a new procedural morph clears the old geometry frames and pose snapshots. A failed
bake clears partial registrations.

### Existing foe coordinates are preserved

The committed-manifest gate checks every packed foe frame/yaw and every extractor cell against
the shared selector. The migration changes indexing ownership, not current source rectangles.

These are real wins. None of the blockers below require throwing them away.

---

## 3. Blocker: build-time baking is not reproducible

`tools/extractor-spritebake.mjs` imports `canvas`, but `package.json` declares no canvas
backend. A clean `npm ci` therefore does not guarantee that the baker can run.

The morph byte-parity gate imports the same package inside `try/catch`. When the dependency is
missing, the parity assertion is silently skipped. The suite can report green without
performing the pixel comparison.

There is also no package script that rebakes assets, no temporary-output comparison, and no
CI gate that proves committed PNG bytes came from the current model and baker. The existing
"drift" gate validates manifest coordinates only. It does not run the baker or inspect PNG
content.

### Root requirement

- Declare and pin one supported headless canvas backend.
- Add one canonical `bake:sprites` command.
- Bake into temporary output in CI.
- Compare manifest content, PNG dimensions and PNG bytes/hashes against committed output.
- Make pixel parity mandatory; dependency absence must fail, not skip.
- Reject blank cells and cells outside the generated image.

Until this exists, a committed atlas is an opaque binary with no enforced provenance.

---

## 4. Blocker: the extractor runtime is not migrated

The extractor **baker** uses the shared planner. The surface extractor **runtime** does not.
It still:

- loads the manifest without `validateOmniManifest()`;
- manually selects `[frame][yaw]` arrays;
- hard-codes three URL guesses;
- latches `EXA.tried` after one failed attempt;
- remains on the baked branch when a cell is missing instead of drawing the primitive fallback.

This makes the Bible's prior "DONE" label too broad. Only build planning was migrated.

### Confirmed scale fault

The committed extractor manifest says:

```
cellH    121
originY   91
```

The runtime denominator is:

```
cellH - 2 * originY = 121 - 182 = -61
```

That negative value is truthy, so the fallback `|| c.h` is not used. The resulting scale is
negative and `Math.max(0.5, sc * 0.55)` always selects `0.5`. `worldHeight: 44` currently has
no effect on displayed size despite the comment claiming it maps authored model units to the
world.

### Failure semantics are also split

Foes with an invalid cell fall through to their slab. An extractor with `EXA.ready === true`
and no valid row/cell stays inside the baked branch and draws nothing; a missing yaw can be
silently replaced by yaw zero. The shared validator would reject that manifest, but this
loader never calls it.

### Root requirement

- Route extractor playback through `cellForOmniManifestAction()`.
- Validate the extractor faction before setting `ready`.
- Add explicit `figureHeightPx` / foot-plane metadata; do not infer figure height from
  `cellH - 2 * originY`.
- Use the Vite base URL rather than path guesses.
- Keep retry possible after transient failure.
- Make every invalid state/cell use the primitive fallback.

---

## 5. Blocker: the runtime cache is single-owner by accident

`morphRuntimeCache.js` is module-global. A builder call writes `lastSelection`; a later
`cellFor()` call consumes it. The current surface order happens to call `cellFor()` before
building combat enemies, so the player's selection survives long enough.

That is an order dependency, not a contract. Baking multiple actors, wrecks or fleet vessels
would let one builder overwrite another's selection.

The cache key contains form, `dims`, `topo`, action and frame. It does **not** contain palette,
paint, faction or another visual identity. Cached faces already contain colour ramps. The
same body geometry requested with a different palette can therefore return the first owner's
colours once more than one visual owner shares the body inputs.

### Root requirement

- Return an explicit result token from the cached build:
  `{ faces, poseState, action, frame, cacheHit }`.
- Pass that token directly to raster selection; remove `lastSelection` as a side channel.
- Either separate geometry from palette entirely or include a stable visual-variant key.
- Scope caches by baked identity/atlas rather than one process-wide managed set.
- Add a two-actor interleaving gate and a same-geometry/different-palette gate.

This must be solved before enemies, wrecks or vessels reuse the runtime cache.

---

## 6. Blocker: no performance or residency budget

The procedural atlas is produced synchronously in `sizeMorphBuffers()`. It performs 35 model
builds and 280 software sprite renders on the main thread before play continues.

The repo records no current bake duration for the new implementation, no low-end mobile
measurement, no peak resident-memory measurement and no hitch budget. `window.__morphBake()`
reports useful counters, but no representative result has been recorded.

The tests `savedMsPerSecond(0.847)` and `buildsAvoided(600) === 36000` are not performance
gates. They apply an old benchmark to a hypothetical 100% hit rate. The actual runtime only
hits selected forms, speeds, terrain attitudes and suspension states.

The cache also deep-clones pose state on every hit. That is likely cheaper than rebuilding
hundreds of faces, but it is not free and is not measured separately.

### Root requirement

Define budgets before choosing implementation details:

- maximum synchronous work on claim/load;
- maximum atlas bytes per active identity;
- maximum total sprite residency;
- minimum useful raster and geometry hit rates;
- maximum cache-hit CPU cost;
- maximum page dimension.

Then move runtime raster work to an `OffscreenCanvas` worker where supported, page atlases,
and retain/evict identities under the budget. Do not bake every asset into memory merely
because every asset can be baked.

---

## 7. High: state coverage is too narrow to justify the current cost

The current runtime bake does not cover:

- the issued/default morph (`playerSpec === null` never bakes);
- stationary full-chassis idle;
- partial-speed walking below `mov >= 0.995`;
- running;
- attacks or active gun states;
- airborne states;
- transformation gaps from `0.50..0.52` and `0.85..0.97`;
- bank, landing gear and terrain deformation.

Some exclusions are correct—terrain response and active combat should remain live until they
have honest axes. The problem is that no measured play trace says the included states repay a
9.03 MB atlas and a synchronous bake.

### Root requirement

Record representative surface traces by form, speed, biome and combat state. Add actions only
from observed miss concentration, not from a wish to make the atlas exhaustive.

---

## 8. High: manifest validation checks rectangles, not runtime requirements

The shared validator accepts packed actions with valid `atlasX/Y`, `frameW/H` and frame count.
The foe runtime additionally assumes:

- an `idle` action exists;
- `idle.frameH` is finite;
- every used action has finite `anchorX` and `anchorY`;
- looping actions have a positive `loopSec`;
- source rectangles fit the loaded PNG.

None of those are currently validated. Explicit extractor metadata such as `worldHeight`,
`originX`, `originY`, `cellW` and `cellH` is also not validated as a coherent faction.

### Root requirement

Version the manifest schema and validate the full runtime contract, including required actions,
anchors, loop timing, figure height, page/image dimensions and rectangle bounds.

---

## 9. High: fixed cells have no population clipping gate

The morph atlas uses one 96 × 84 cell for every procedural seed, class, body family, topology,
weapon and yaw. Pixel parity currently covers one seed, one greatsword walk frame and one yaw.

There is no population test proving that procedural extremes remain inside the cell, no
painted-pixel floor per cell, and no edge-contact rule detecting clipped silhouettes. A single
seed passing byte parity proves parity for that seed, not capacity for the generator.

### Root requirement

Sample the real seed/class/topology population. For every action/yaw, fail on blank output,
edge contact outside approved anchor exceptions, or pixels outside the cell. Cell dimensions
must come from measured population bounds or per-identity measurement, not one fixed guess.

---

## 10. Medium: loader ownership and URL handling drift

`loadFoeAtlas()` is called on every cavern entry despite the comment saying "fetched once".
There is no `ready`/in-flight guard, and the loader creates images for every manifest faction,
including the extractor that cavern foes never draw.

Both foe and extractor loaders guess paths. The Vite deployment base is
`/stargrim-source/`; root `/foes` is not the deployed asset base, and prototype-relative
`./foes` resolves differently from the main page.

### Root requirement

One asset registry should own manifest fetch, validation, image de-duplication, in-flight
promises, retries and `import.meta.env.BASE_URL`. Consumers request only the factions they use.

---

## 11. Test audit

### What the gates genuinely prove

- yaw wrapping and contiguous row planning;
- one model build per action frame;
- gait sample phase quantization;
- one real geometry cache hit;
- dynamic combat fallback;
- current manifest source-rectangle arithmetic for every committed frame/yaw;
- one optional live-vs-baked pixel comparison.

### What they do not prove

- current full-suite CI status (no workflow/status is reporting through the connector);
- mandatory pixel parity on a clean install;
- extractor PNG provenance;
- any committed PNG matching its baker/model;
- image bounds or blank cells;
- all actions, yaws, weapons or forms matching live pixels;
- procedural population capacity;
- runtime loader fallback under malformed metadata;
- two actors using the cache concurrently;
- palette isolation;
- current bake time, hit rate, memory residency or frame hitch.

Source-string assertions are useful ownership guards, but they are not behavioral runtime
gates. They should remain supplementary.

---

## 12. Required order from here

1. **Root extractor runtime correctness** — shared validation/selection, explicit figure height,
   fallback, URL base and retry.
2. **Make build outputs reproducible** — declared renderer dependency, canonical bake command,
   clean-rebake PNG/manifest drift and mandatory parity.
3. **Replace global cache selection** — explicit tokens, visual identity, multi-owner scopes.
4. **Add pages and budgets** — page dimensions, residency, worker execution and eviction.
5. **Measure the current morph** — mobile bake time, peak memory, geometry/raster hit rates and
   cache-hit CPU cost.
6. **Expand gates** — all actions/yaws, population clipping, blank/palette checks and loader
   failure behavior.
7. **Then migrate the next category** — fleet vessels first only after steps 1–6 are green.

The correct goal is not "everything is always resident as a sprite." The correct goal is
**every finite visual has a reproducible omnidirectional bake path, and runtime residency is
budgeted by actual use.**
