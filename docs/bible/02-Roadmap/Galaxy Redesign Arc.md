# Galaxy Redesign Arc

**Status:** SHIPPED (Piece 1 carve + the universe-sprite clarity pass, both 2026-06-18).
Remaining pieces parked. Header added 2026-07-21 from the doc's own as-built sections.

Opened 2026-06-18. Reshape the galaxy visuals so every galaxy reads **black-hole-first**: the
galactic centre is the black hole (a carved void + accretion + the live field), not a blown-out
white bulge. Mac gave full creative lead with one hard constraint -- **do not affect game systems**.

## Hard constraint (verified)

`galaxyDensity(nx, ny, g)` (`src/space/map/galaxyRender.js`) is a **game system**: `galaxyGen.js`
uses it to **place the star nodes** (positions validated where density >= 0.06). It is **never
touched**. The entire redesign lives in `renderGalaxy`'s **visual** brightness/colour remap, so node
layout, navigation, and gameplay stay byte-for-byte identical. `renderGalaxy`'s output is a texture
consumed by `galaxyMap` (the galaxy-view backdrop + core) and `universeRender` (the universe-node
sprites) -- both visual. (`warpTransition` draws a baked stand-in galaxy today, not `renderGalaxy`;
it swaps `renderGalaxy` in at integration.)

## Pieces (1-by-1, solo-tuned, Mac locks each)

1. **The carve** -- carve a dark event-horizon void at the galactic centre so the bulge light
   gathers into a hot ring around it; the live black-hole field fills the void as the core.
   **SHIPPED (this session).**
2. **Lensed starfield** -- stars arc around the void (the in-system look), via the committed
   `lensBackgroundPoint`. **ABANDONED 2026-06-18.** Tried twice (normal blend -> stars read as
   dark specks over the bright bulge; additive blend -> stars only add light but the lensing arc
   is too subtle to read). The carved dark region around the void is too small and the bright
   bulge sits exactly where the Einstein ring would form, so the effect never reads -- the same
   wall the earlier in-map lensing exploration hit. The clean diskless core is better without it.
   See [[abandoned-explorations]].
3. **Bend the inner arms** -- curve the inner arms into the ring instead of running straight.
   **Not pursued.** With the carve + diskless core the black-hole-first goal is met (Mac: "solid"),
   and bending the *visual* arms risks pulling the haze off the star nodes (`galaxyDensity` places
   nodes on the arm structure) for a marginal gain. Parked unless revisited.
4. **Integrate + final tune** -- moot: the composition is the carve + diskless core, locked. The
   arc's active work after Piece 1 became the universe-sprite clarity pass (As-built below).

## As-built -- Piece 1: the carve (SHIPPED 2026-06-18)

Render-only. In `renderGalaxy` (visual brightness/colour), at the per-pixel core:

- **Carve:** `vr = coreRadius * VOID`; `horizon = smooth(vr*0.45, vr, r)` (0 inside the void, 1
  outside). Brightness is multiplied by `horizon`, so the centre falls to dark. Carving the dark
  void out of the bright bulge automatically leaves the bulge as a hot **ring** around the void (an
  Einstein-ring / accretion glow), for free.
- **Rim accent:** a Gaussian ring `rim` at `rimR = vr*(1+RIM_POS)` (thickness `vr*RIM_W`) adds a hot
  accretion accent hugging the void, gain `RIM`.
- **Colour:** `coreMix` is multiplied by `horizon` so the void stays uncoloured (dark) while the
  ring/rim read hot.
- **Star-dust:** suppressed inside `coreRadius * VOID * 0.92` (no stray points in the void).
- New tuning knobs on `GALAXY_RENDER_TUNING`: `VOID` (1.1), `RIM` (0.95), `RIM_POS` (0.18),
  `RIM_W` (0.52). `coreRadius` is floored at 0.05 (matches `renderGalaxy`), so ellipticals
  (coreRadius 0) still carve.

Field integration, in `galaxyMap`'s core block: the old **dark clearing is removed** (the carve
provides the dark centre, and the clearing would have hidden the carve's bright ring). The core
renders **diskless** -- `renderBlackHoleField(ctx, bx, by, voidR, t, { diskless: true })` draws just
the dark void (the shadow) + the photon ring, no accretion disc / hot-spot flares / heat-haze -- so
it reads as a clean dark sphere ringed with light that blends into the galaxy rather than a gold disc
competing with the bulge. `diskless` is an opt-in flag (default off), so the in-system core
(`vesselScene`) keeps its full accretion disc, byte-identical. The void is sized
`voidR = coreRadius * VOID * viewScale() * 0.4` so the void + photon ring sit inside the carved dark
centre, well within the bulge ring, scaling with the carve at any zoom (`viewScale = (H/2)*cam.zoom`).

Verified across spiral / barred / elliptical (`prototypes/galaxy-redesign.html`) and against the
live `GalaxyMap` at the core (warp-planner at the default zoom). Build green.

**Solo-tune:** `prototypes/galaxy-redesign.html` (VOID / RIM / RIM_POS / RIM_W sliders, type
buttons, COPY TUNING). Gallery: `public/visual-changes/galaxy-redesign/black-hole-core-carve/`.

**Perf note:** the galaxy-map core renders diskless (void + photon ring only), so the heavy disc
loop (NSAMP samples + per-sample lensing) is skipped -- it is far cheaper than the full in-system
field. `voidR` still grows with the carve, so zooming deep into the core renders a large void + ring;
the common view (`cam.zoom` ~1) is small. Cap if it ever bites.

## As-built -- Universe-sprite clarity pass (SHIPPED 2026-06-18)

The universe-view galaxy sprites (`universeRender.js` `galaxySprite`, cached per seed + size
bucket) read pixelated and showed stray dots + a black hole. Three fixes, all render-only:

- **De-pixelate:** the sprites were upscaled nearest-neighbour (`imageSmoothingEnabled = false`),
  so they read blocky. Now smooth-scaled (`imageSmoothingEnabled = true`, quality high) and
  rendered at a resolution bucket near their on-screen size (buckets 20-80px -> 32-280px), so
  there is far less to upscale.
- **No dots ("nodes"):** the tuning baked in star-dust points (`POINTS: 0.5`). Off (`POINTS: 0`).
- **No black hole:** the tuning inherited `BH_SIZE: 0.18` from `GALAXY_RENDER_TUNING`, so each
  sprite drew a black-hole sprite (the galaxy-view texture zeroes this; the universe sprites never
  did). Off (`BH_SIZE: 0`); the carve is also off (`VOID: 0`), so universe galaxies are clean
  glowing cores. The carve + diskless field stay galaxy-tier only.

A `VOID <= 0` guard was added to `renderGalaxy`'s carve so disabling it is clean (no NaN at r=0).
**Cost is unchanged per frame:** the sprites are cached (rendered once, reused), so a smooth blit
of a higher-res cached sprite costs the same as the blocky one, and dropping the dots / sprite /
carve makes the one-time render cheaper; only memory + first-render tick up slightly (bigger
sprites), both capped (14 new renders/frame, 400-sprite LRU). Note: both `renderGalaxy` consumers
(`_ensureGalaxyTex` and `galaxySprite`) now zero `BH_SIZE`, so the BH-sprite path inside
`renderGalaxy` -- and its `renderBlackHole` import -- is dead in the live render (cleanup candidate).

Gallery: `public/visual-changes/galaxy-redesign/universe-sprites/`. Commit `7488935`.
