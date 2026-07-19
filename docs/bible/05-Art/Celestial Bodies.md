# Celestial Bodies

**Status:** IN PROGRESS (2026-05-29). Procedural pixel-art celestial bodies in Pace's own visual language. NOT Starfire's Three.js spheres, not flat color discs. Each body is generated deterministically from its seed and rendered as a flat disc that runs the same systems a 3D renderer would.

See [[Space Integration Arc]] (decision 6), [[Locked Specs]] (palette/ramp discipline), and `prototypes/space-flight-prototype.html` (where these slot in, replacing the placeholder discs).

---

## Principles

- **Flat disc, real systems.** Bodies are flat discs (no 3D mesh, no perspective projection), but they still perform the systems the 3D renderer did: directional lighting from the star, rotation, per-type surface detail, limb darkening. The "flat" only removes geometry cost, not behaviour.
- **Our language.** Native-resolution pixel grids authored in 6-stop tone ramps (DEEP -> SHADOW -> MID_SHADOW -> BASE -> LIGHT -> RIM), same value-curve discipline as the ship ramps in [[Locked Specs]] and `src/sprite/ship/palette.js`. Crisp integer-scaled at draw, no smoothing.
- **Procedural + deterministic.** A body's surface is a function of its seed + type. Same seed = same body, every time (matches the seeded galaxy, Pillar 2). Rotation and light direction are runtime params, not baked, so a body animates while its identity stays fixed.
- **Bold is the bar (Mac 2026-05-30).** Crank detail sliders high; do not play it safe. The moon relief rework set the standard.
- **One body at a time.** Design -> solo-tune -> lock -> next, each in the celestial tuner. Star first (it anchors the system and is the light source), then planet types, moon, station, stargate, asteroids. Bulk design forbidden.

---

## The shared render model

The fake-sphere trick gives 3D-looking shading on a flat disc:

- Per disc pixel, normalized offset from centre `(nx, ny)`; `z = sqrt(1 - (nx^2 + ny^2))`. Surface normal `N = (nx, ny, z)`.
- **Lit bodies** (planets, moons, station): `diffuse = max(0, N . L)` where `L` is the star's direction (the flight view already computes this as the view-space light vector). Plus a small ambient floor. `shade` maps to a ramp index. This produces the lit crescent, terminator, and limb darkening for free. A `surfaceFn` may also return a `relief` gradient `[d/dlon, d/dlat]`; the core tilts the normal by it before `N . L` (bump mapping) so surface relief (e.g. moon craters/valleys) is shaded by the real star direction. Additive: bodies returning no relief are byte-identical.
- **Emissive bodies** (stars): ignore `L`. Brightness comes from limb darkening (`z^LIMB`) + surface, mapped to the class ramp.
- **Rotation + surface:** pixel -> `lon = atan2(nx, z) + rotation`, `lat = asin(ny)`. The per-type surface sampler reads `(lon, lat)`, so detail scrolls as the body spins. Surfaces are built from seeded fbm value-noise + placed features (storms, craters, caps).

**fbm range gotcha:** `fbm` averages octaves, so it clusters in ~[0.05, 0.46] around a ~0.245 mean, NOT [0,1]. Any threshold/normalization against fbm (sea level, cloud cover, etc.) must use that band; centering detail on 0.5 biases it dark. (The locked bodies tuned around this; new bodies should use the real bounds.)

**Feature layers (variance of KIND):** beyond `varyTuning` (degree), optional seeded feature layers change a body's identity/silhouette. `rings.js` (planetary rings: tilted ellipse, near half over the planet / far half occluded, banding + Cassini gap + planet shadow; generic, gas giants opt in via RING_CHANCE). Queue: night-side city lights, atmosphere types, more station modules, asteroid shapes. Feature gates + variation use `randSeed` (uniform Math.imul hash); `hashSeed` (lossy) stays for locked surface placement only.

**Per-instance variety:** `vary.js` `varyTuning(seed, base, specs)` jitters each body's structural params around its baseline, deterministically from the body seed, so two bodies of one type look distinct (band count, sea level, crater density, cloud cover, lava amount, ...). The LOCKED tuning is the CENTER; `VARIANCE` (0..1, default 0.6) scales the spread (0 = exact baseline). E.g. a temperate seed can push SEA_LEVEL past the land threshold for an all-ocean world. Baselines are unchanged.

**Shared lit core:** `renderLitBody` (src/space/celestial/litBody.js) does the sphere-normal lighting + atmosphere rim for every lit body; each body type only supplies a pure `surfaceFn(lon, lat, seed) -> { mat, tone }` sampler and its ramps. Stars bypass it (emissive).

**API (drop-in for the old CelestialRenderer):** `renderBody(spec) -> canvas`, spec `{ type, planetType, seed, sizePx, rotation, lightX, lightY, starColor, ... }`, returns a native-res offscreen canvas (transparent outside the body) that the flight view scales crisp to the projected `drawSize`. This keeps the flight renderer's call site identical to what it used for the 3D renderer.

---

## Bodies

### Star (body #1, LOCKED 2026-05-30)

Tuner: `editors/class-editor.html`. Emissive disc:

- Class-temperature ramps (yellow_dwarf, red_dwarf, red_giant, blue_giant, white_dwarf), 6 stops cool-limb -> white-hot core.
- Limb darkening (`z^LIMB`), fbm granulation (freq / octaves / brightness floor), surface flare-speck brightening (noise threshold), and convective mottle. Per-class CHARACTER (`STAR_CHARACTER`): hot dense core, slow pulse, mottle strength, discrete sunspots (umbra + filamentary penumbra, mid-latitude, foreshortened, drift with rotation; count/size by class), white-dwarf crystallizing crack-crust, and corona strength.
- Structured corona: a few helmet streamers (count 2-5 rolled per seed) with dark coronal-hole gaps, time shimmer; ~12% of stars roll NO corona; dense/dead stars carry little or none.
- Soft radial bloom is a DISPLAY-scale effect, not part of the body sprite. In flight the scene owns the star glow (as the old renderer did), so the body canvas stays a tight disc.
- Slow rotation scrolls the granulation + sunspots; the pulse rides `spec.time`.

LOCKED at the `STAR_TUNING` defaults in `src/space/celestial/star.js` (shared across classes; class swaps only the ramp). Extracted from the tuner into the canonical module so flight + future bodies reuse one source of truth; the tuner now imports it and can't drift. BLOOM/BLOOM_R live tuner/scene-side (the scene owns the glow).

### Planets / moon / station / stargate / asteroids

Not built yet. Each is a new surface sampler on the shared model:

- gas_giant: [LOCKED 2026-05-29] latitude bands warped by turbulence + fine detail + a seeded storm oval, lit, 4 ramp variants. `gasGiant.js` (`gasSurface` pure sampler + `renderGasGiant`); `GAS_TUNING` defaults are the locked look.
- temperate: ocean/continent noise threshold + polar ice caps + optional clouds + atmosphere rim, lit.
- scorched: dark crust + hot lava-crack network (partly self-lit), lit.
- ice: [LOCKED 2026-05-30 relief rework] relief fracture system lit as bump-mapped relief by the core - major great-circle lineae (raised ridge + grooved crack centre, Europa style), fine ridged-noise fracture web, jumbled chaos patches, grit; albedo cue (bright ridges / dark grooves); cold atmosphere rim. `ice.js` (`iceSurface` + `renderIce`), NATIVE 72, 3 ramp variants. `ice-capture.mjs` dev eye.
- barren / moon: [LOCKED 2026-05-30 relief rework] procedural relief height field - crater bowls (rim ridge + central peak), sinuous valleys, maria basins, fine grit - lit as bump-mapped relief by the core (`surfaceFn` returns a relief gradient), plus dark-floor/bright-rim albedo cue. Airless (crisp limb). `rocky.js` (`rockSurface` + `renderRock`), NATIVE 72, 3 ramp variants. `moon-capture.mjs` dev eye.
- station: [LOCKED 2026-05-30 solid redesign, Mac dial] a LARGE star-lit SOLID body, not a thin armature. Four archetypes (torus wheel / Ocellus sphere / O'Neill cylinder / faceted polyhedron) with a plated "city in space" surface (panel grid + light-facing beveled relief + dark seams + clustered night-side city-light windows), built accents (sphere equatorial belt, torus running lights, cylinder ribs, faceted edge inking), silhouette masts + a comms dish, and ONE bold recessed docking mouth (mailslot): retracting doors w/ chevrons or a see-through phase gate, framed by green (approach) / red (rear) beacons. `station.js` (`renderStation` + `stationConfig` arch 0..3). `station-capture.mjs` dev eye.
- stargate: small built structure (hull/accent ramps) rather than a sphere.
- asteroids: small irregular rock lumps.

---

## Key files

- `src/space/celestial/` - `noise.js` (fbm + hashSeed), `palette.js` (star + gas ramps), `star.js` (LOCKED emissive star), `litBody.js` (shared lit-sphere core), `gasGiant.js` (body #2, LOCKED), `rocky.js` (body #3 barren/moon, LOCKED), `ice.js` (body #4 ice, LOCKED relief rework), `scorched.js` (body #5 scorched/emissive, LOCKED), `temperate.js` (body #6 multi-material, in tuning), `station.js` (body #7 station, LOCKED solid redesign), `blackHole.js` (exotic sprite, LOCKED) + `blackHoleField.js` (black-hole core field render: full in-system, opt-in `{ diskless }` -- void + photon ring only -- on the galaxy map) + `neutronStar.js` (exotic, LOCKED high-fidelity redesign 2026-06-19; render matched to the on-screen draw size + ~24fps-throttled for a mobile-safe per-frame cost), `index.js` (`renderBody` API). Tested via `test-harness/tests/celestial.test.mjs` (`test:fast`).
- `editors/class-editor.html` - design/tuning harness, imports the module (body #1 = star).
  - **Neutron panel repaired 2026-07-19** (`7165536`). It had been misrepresenting a LOCKED
    body: eight of its twelve sliders (VARIANCE + the black-hole jet/knot/ring set) exist in no
    `NEUTRON_TUNING` key, so they snapped to their range minimum and moved nothing, and NATIVE's
    locked 240 sat outside the shared [16,128] range, so opening the panel silently showed the
    star at half its locked resolution. Dead sliders removed, per-body range [80,320,4] added.
    **No tuning value was changed** — the lock is intact.
  - OPEN, Mac's call: the panel now exposes four real knobs (NATIVE, CORE, GLOW, MAG_TILT) and
    still leaves seventeen unexposed — the whole pulsar beam (BEAM_INT/W/LEN, SWEEP, SPIN,
    HOTSPOT), accretion disk (DISK_IN/OUT/TILT/BRIGHT, DOPPLER), lensing (RING_R, RING_INT,
    LENS_LIFT), FIELD, QUAKE, HALO. Which of these deserve sliders is a re-tune of a LOCKED
    body and needs explicit approval per the design law below.
- Slots into `prototypes/space-flight-prototype.html` (replaces placeholder discs) once bodies lock.
- Language reference: `src/sprite/ship/palette.js` (ramps), [[Locked Specs]].

---

## Polish pass targets (next phase, 2026-05-29)

Procedural-richness pass across every class/POI. Workflow unchanged: one
body at a time, design -> solo-tune in `editors/class-editor.html` -> lock ->
next. Bulk design forbidden. Re-tuning a LOCKED body (#1-5, black hole, neutron star) needs explicit
approval. Items below are CANDIDATES, not commitments.

| Body                | Candidate procedural additions                                                                                                 |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| Star                | LOCKED. Surface detail complete: granulation, sunspots, structured corona (+ no-corona roll), white-dwarf crust, pulse, mottle. Solar flares + cosmetic binary tried then removed - see [[abandoned-explorations]]. |
| Gas giant           | More/varied storm ovals; band turbulence + eddies; polar vortex; differential band rotation; ring opt-in tuning                |
| Rocky               | Impact rays; tectonic ridges/canyons; albedo patches; light polar frost on some seeds                                          |
| Ice                 | Fracture lines; subsurface-ocean tint; cryovolcano plumes; fresh-ice bright patches                                            |
| Scorched            | Pulsing lava-flow rivers; ash plumes; cooling-crust crackle; ember flicker                                                     |
| Temperate           | Night-side city lights; independently drifting cloud systems; polar aurora; biome tint variety (desert/forest/tundra)          |
| Station             | Blinking nav/hazard lights; rotating section; docking-bay glow; antenna/panel variety; hull weathering                         |
| Black hole          | LOCKED. The live `blackHoleField.js` FIELD is the canonical render of every galaxy's core (every galaxy has one). It is a software accumulation render of the cinematic look: gravitationally lensed Doppler-beamed tilted accretion disc, double photon ring, orbiting hot-spot flares, bloom, warm heat-haze; the void occludes while the disc adds light. **In-system** (`vesselScene`, descend into the core) it draws the FULL field at the central body, backdrop starfield lensed around it (`lensBackgroundPoint`), core bodies orbiting faster (`CORE_ORBIT_RATE`). **On the galaxy map** (2026-06-18 redesign) the SAME field draws **diskless** (opt-in `{ diskless }` flag: just the dark void + photon ring, no disc / flares / heat-haze) as a clean dark sphere ringed with light, seated in the dark event-horizon void that `galaxyRender` now carves into the galaxy texture (the bulge becomes a hot ring around it -- visual remap only, `galaxyDensity`/node placement untouched). `diskless` defaults off, so the in-system look is byte-identical. The older `blackHole.js` SPRITE (shadow + photon ring + tilted granular-plasma disc) is retained only as the celestial-index exotic marker; it is no longer the galaxy-map core. Approved look ported from `prototypes/black-hole-system.html`. See [[Universe Objects]] + [[Galaxy Redesign Arc]]. |
| Neutron star        | LOCKED (high-fidelity dread redesign, 2026-06-19, ported from `prototypes/neutron-star.html`; replaces the old core+beams+equatorial-ring look). A tiny over-dense blinding core in oppressive black, ringed by a gravitational-lensing PHOTON RING (light orbiting the star), a warped Doppler-beamed ACCRETION DISK (inclined ellipse, hot inner -> cool outer, the back arc lifted by lensing), a tangled multipolar MAGNETOSPHERE haze, twin pulsar BEAMS sweeping a cone (lighthouse; foreshorten + core-flash as a beam aims at viewer), blinding POLE HOTSPOTS, occasional magnetar STARQUAKE flares (global flash + a seeded crust crack), and a redshift HALO bleeding into the void. Locked tuning (MAG_TILT 22, fast sweep, BEAM_LEN 0.75 -- beams shortened from 1.05 on 2026-06-20; all values fraction-based so they transfer across resolutions). **Render architecture:** the in-system star re-renders every frame, so the render MATCHES the on-screen draw size (`spec.drawPx`, clamped to `NATIVE` 240 as the cap; the star is drawn small, so this is full visible quality) and is throttled to ~24fps via a seed/size/colour-keyed cache (a slow object, so the throttle is invisible) -- keeps the heavier per-pixel math mobile-safe. Star-map + schematic (cached/once, no `drawPx`) get the full cap. Colorway is picked PER-SEED (ice / violet / white) by `neutronConfig` for random generation (`spec.variant` overrides it for previews); the cache key includes the colour so per-seed picks cache correctly. `neutronConfig`'s legacy `hasRing` is unused -- the disk replaced the ring. **On the galaxy map** (2026-06-20) neutron-system nodes render as a large prominent sprite of this render (like the black-hole core), NOT a plain dot -- sized off `viewScale` (zoom-aware; `GALAXY_MAP_TUNING.NEUTRON_SIZE` 0.42 / `NEUTRON_CAP` 190 -> ~80-160px by zoom), rendered ONCE per seed at the cap size + cached in `galaxyMap.js` (the caller scales it to the live zoom on draw), so a galaxy's several neutron nodes (avg ~3, up to 7) + continuous zoom never re-render. STATIC (frozen beams) on the map vs animated in-system, for that mobile cost. Validated in `prototypes/neutron-map.html`. Becomes the tier RETURN VALVE next (orbit it -> warp home + reset tier). |
| Comet               | Tail streamers + flicker; nucleus jets; coma turbulence; fragment debris on some seeds                                         |
| Asteroid / field    | Mineral-vein tints; tumble variety; field size distribution + dust haze; rare metallic glint                                   |
| Stargate            | Portal energy arcs/lightning; node-blink patterns; hull battle-scars; per-destination colour variant                           |
| Derelict            | Flickering power lights; venting gas; sparks; varied wreck silhouettes; debris density                                         |
| Cracked (shattered) | Animated lava plumes; debris-orbit variety; cooling-crust gradient; secondary fractures                                        |
| Rings               | Shepherd gaps; density waves; colour variation; shadow cast onto planet                                                        |
| Backdrop (panorama) | Nebula clouds; star-density bands; distant-galaxy hints; dust lanes                                                            |

Each body's `*Config` purity fn is the seeded hook for new feature layers
(see `asteroidConfig`, `cometConfig`, `crackedConfig`, `derelictConfig`,
`stargateConfig`, `stationConfig`, `neutronConfig`, `blackHoleConfig`,
`ringConfig`, `backdropConfig`). Keep feature gates + variation on
`randSeed` (uniform), not `hashSeed` (lossy, locked-surface placement only).
