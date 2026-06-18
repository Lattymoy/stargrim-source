# Galaxy Redesign Arc

Opened 2026-06-18. Reshape the galaxy visuals so every galaxy reads **black-hole-first**: the
galactic centre is the black hole (a carved void + accretion + the live field), not a blown-out
white bulge. Mac gave full creative lead with one hard constraint -- **do not affect game systems**.

## Hard constraint (verified)

`galaxyDensity(nx, ny, g)` (`src/space/map/galaxyRender.js`) is a **game system**: `galaxyGen.js`
uses it to **place the star nodes** (positions validated where density >= 0.06). It is **never
touched**. The entire redesign lives in `renderGalaxy`'s **visual** brightness/colour remap, so node
layout, navigation, and gameplay stay byte-for-byte identical. `renderGalaxy`'s output is a texture
consumed only by `galaxyMap`, `universeRender`, and `warpTransition` (all visual).

## Pieces (1-by-1, solo-tuned, Mac locks each)

1. **The carve** -- carve a dark event-horizon void at the galactic centre so the bulge light
   gathers into a hot ring around it; the live black-hole field fills the void as the core.
   **SHIPPED (this session).**
2. **Lensed starfield** -- stars arc around the void (the in-system look), via the committed
   `lensBackgroundPoint`. Not started.
3. **Bend the inner arms** -- now there is real structure within reach, curve the inner arms into
   the ring instead of running straight. Not started.
4. **Integrate + final tune** -- the carve, field, starfield, and arms tuned as one composition.
   Not started.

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
