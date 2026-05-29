# Dashboard

**Active arc:** Space Integration - porting Starfire's flight + procedural solar systems into Pace as the spine that connects ship-sprite flight to crew-rig/combat ground gameplay. Plan: [[Space Integration Arc]]. Combat prototype + full-screen display foundation locked.

---

## Project

| | |
|---|---|
| **Codename** | Project Pace (final name TBD) |
| **Version** | 0.1.0 |
| **Stack** | HTML5 + Phaser 3.60 + Vite |
| **Language** | JavaScript (ES modules) |
| **Platform** | Mobile-first, PC secondary |
| **Saves** | TBD (IndexedDB or localStorage — decide before save layer lands) |
| **Source** | `Lattymoy/project-pace` (private) |
| **Deploy** | `https://lattymoy.github.io/project-pace/` |

---

## Pitch

Mobile-first space RPG: scour solar systems, keep your crew alive, fight 2D slight-iso ground combat.

See [[Game Vision]] for pillars.

---

## Systems

| System | Status | Notes |
|---|---|---|
| Boot → Title scene flow | LIVE | Placeholder Phaser text on Title (Fight Life font pending) |
| Scene transition contract | LIVE | Ported from vestige-gps. Empty cleanup body, fills as systems land |
| Procedural sprite system | PARTIAL | Pieces 1-5 (rig + IK + walk + idle + pixel-art head) in `crew-rig-prototype.html`. Piece 6 (procedural base body - skin/eyes/mouth/briefs) in `src/sprite/`; mounts to the existing rig via `generateBase()`. Its standalone tuner (`procedural-base-prototype.html`) was removed 2026-05-29 (superseded by tuning the character in `combat-prototype.html`); the `src/sprite/` modules remain, shared with the ship sprite system + bake/render scripts. Pieces 7+ (hair, clothing layers, walk-frame leg art) pending. |
| Equipment / pack / holsters | PARTIAL | Backpack rig element (`drawPack` + `pack` palette) wired into idle/walk; holster system (hip + pack-side, facing reveal) + tuning views in `weapon-stance-prototype.html`. Weapon-stance rendering ported 1-to-1 into the combat prototype. Back-weapon mounts not yet eye-tuned. See [[Equipment Layering]]. |
| Ship sprite system | LIVE | `src/sprite/ship/` - procedural modular ships: 3 views (side/rear/front), 3 ship types (Scout/Fighter/Hauler), RCS + deploy hardpoint + progressive damage/death states, class-flavored name generator, 9-ship archetype registry. Tuned in `ship-sprite-prototype.html` + `ship-side-tuner.html`. The ship for [[Space Integration Arc]] Phase 4 (flight currently flies a placeholder). See [[Ship Sprite System]]. |
| Rendering & display | LIVE | Full-screen-ready responsive virtual buffer (fixed virtual height, width tracks viewport aspect - no letterbox/distortion on any device), flat-2D corridor coordinate system, render pipeline, screen shake. See [[Rendering & Display]]. |
| Solar-system data layer | LIVE | `src/space/` - seeded RNG, game clock, orbital mechanics, `generateSystem(seed)` + `systemRegistry`. Tested (`test:fast`, 43). Phases 1-2 of [[Space Integration Arc]]. |
| Space flight | PROTOTYPE | `space-flight-prototype.html` - FAITHFUL Starfire forward-perspective flight (raw-canvas responsive buffer), live procedural systems, swipe turn/throttle + joystick offset, collision, nearby-target. Placeholder disc bodies (celestial pixel-art is a separate track) + placeholder ship (Phase 4 plugs in the [[Ship Sprite System]]). Phase 3 of [[Space Integration Arc]]. |
| Celestial bodies | IN PROGRESS | `src/space/celestial/` (`renderBody` API) - procedural pixel-art bodies (flat disc, sphere-normal lighting + rotation, seeded surfaces, our tone ramps). Body #1 STAR + #2 GAS GIANT LOCKED; #1-5 LOCKED; #6 TEMPERATE (multi-material) in tuning. 6 surface types + STATION (in tuning) done. Stargate/asteroids next. Tuner: `celestial-tuner.html`. [[Celestial Bodies]]. |
| Ground combat (2D corridor) | PROTOTYPE | Playable in `combat-prototype.html`: 2D move, auto-target/auto-fire, 3 weapons (pistol/rifle/machete), dynamic aim + arm raise + facing gate, pixel bullets, smoke trails, world-anchored casings/mags, 4-swing melee (lunge/trail/impact sparks), screen shake. **Design direction intentionally open.** See [[Combat Prototype]]. |
| Save layer | SPEC DRAFT | Port from project-fist `src/career/save/` |
| Bitmap font | SPEC DRAFT | Port from **project-fist** (Fight Life). Path TBD — deferred. |
| Crew | SPEC DRAFT | Pillar 1 — design not started |
| Solar system exploration | SPEC DRAFT | Pillar 2 — design not started |
| Static-analysis script | SPEC DRAFT | Port from starfire `scripts/starfire-check.mjs` |
| Release-notes validator | SPEC DRAFT | Port from project-fist `test-harness/audit-release-process.mjs` |

Status values: `LIVE` / `PARTIAL` / `NOT CONNECTED` / `SPEC DRAFT` / `DESIGNED` / `DEFERRED` / `SUPERSEDED`.

---

## Open decisions

- **Pillar 3** — deferred to later session. Blocks differentiator paragraph in [[Game Vision]].
- **Final game name** — placeholder "Project Pace" until locked.
- **Save backend** — IndexedDB vs localStorage. Pick before porting save layer.
- **Font source path** — Fight Life font from project-fist, exact path deferred. Resolve before Tier A port.

---

## Recent activity

| Date | What |
|---|---|
| 2026-05-29 | Space Map Arc Phase 3 (`universeGen.js`+`universeRender.js`): endless deterministic chunked galaxy field; each node a cached shrunk Phase 2 galaxy sprite (self-similarity), LOD dots->sprites, world-unit pan/zoom continuous w/ galaxy view. `galaxyTypeOf` cheap+consistent. Tuner UNIVERSE. Harness 26. Next: Phase 4 star map. [[Space Map Arc]]. |
| 2026-05-29 | Space Map Arc Phase 2 (`galaxyRender.js`): top-down galaxy renderer, all 6 morphologies. Pure `galaxyDensity` field -> haze + core bloom + dust lanes + rejection-sampled star-dust + class-coloured system nodes + central black-hole sprite. LOD by size (doubles as universe node sprite). Tuner GALAXY (TYPE variant). Harness 22. Next: Phase 3 universe field. [[Space Map Arc]]. |
| 2026-05-29 | Space Map Arc Phase 1 AUDIT: confirmed correct (determinism, hash avalanche 15.9/32, class-consistency + dist within 2%). Fixed base36 names (was %100000 repeat), rim soft-clamp (killed false r=1 ring), spiral r>=0 clamp. Documented uint32 dup-seed bound. Harness 15->19. [[Space Map Arc]]. |
| 2026-05-29 | SPACE MAP ARC Phase 1 (`src/space/map/`): deterministic cosmos data layer. `cosmosSeeds.js` (mixSeed/childSeed nested seeds) + `galaxyGen.js` (6 real galaxy types, type-shaped system-nodes, class-consistent w/ generateSystem). Pure, harness 15/15. Foundation for star/galaxy/universe maps. Next: Phase 2 galaxy renderer. [[Space Map Arc]]. |
| 2026-05-29 | REDESIGN cracked core -> SHATTERED PLANETOID (`crackedCore.js`): body split in two by a jagged rift, molten core blazing in the gap (hot spine + turbulence + pulse), heated cut walls, core bleeding out (halo + erupting plumes), orbiting debris hot on core-facing edges. Dropped intact-sphere model. POI queue: Milky Way map, universe map. [[Celestial Bodies]]. |
| 2026-05-29 | POI CRACKED CORE (`crackedCore.js`): dark lit crust + branching ridged-noise fissure network with emissive lava-ramp core glow (hottest at crack centers, shimmer+pulse) + optional blown-open breach (great-circle) exposing core w/ cooling rim. ember/sulfur/azure. POI queue: Milky Way map, universe map. [[Celestial Bodies]]. |
| 2026-05-29 | POI DERELICT (`derelict.js`): fractured hull spine (snapped-segment gaps) + torn fbm edges + hull breaches (interior + ribs) + scorch + drifting debris shards + one sputtering light. Lit metal, tumbling. POI queue: cracked-core planet, Milky Way map, universe map. [[Celestial Bodies]]. |
| 2026-05-29 | Class STARGATE (`stargate.js`): segmented hull ring (torus shade + seams + blinking power nodes) framing a swirling spiral portal (log-spiral + turbulence + dark throat + pulse, emissive energy ramp) with inner rim glow. cyan/violet/teal. CELESTIAL BESTIARY COMPLETE. Next: flight integration. [[Celestial Bodies]]. |
| 2026-05-29 | Class ASTEROID (`asteroid.js`): irregular closed silhouette (circle-sampled fbm, periodic) + local-normal lighting + craters + dark edge + tumble; COUNT>1 = scattered field. Reuses rock ramps. Queue: wormhole/stargate. [[Celestial Bodies]]. |
| 2026-05-29 | Backdrop made flight-ready: seamless 360 PANORAMA (`renderPanorama` + `tileFbmX` tiling noise, exact seam wrap; `drawPanoramaSlice` yaw slice). Tuner renders rotating sky + drag-to-rotate. Far sky yaws rigidly; parallax is the flight near-dust layer's job. [[Celestial Bodies]]. |
| 2026-05-29 | Class COMET (`comet.js`): icy nucleus + coma + straight ion tail + curved dust tail, both streaming anti-sun (SUN_ANGLE) and shimmering. ice/jade variants. Queue: asteroid, wormhole/stargate. [[Celestial Bodies]]. |
| 2026-05-29 | Deep-space BACKDROP asset (`backdrop.js`): domain-warped nebula clouds (4 palettes) + galactic dust band + 3 star depth-layers, seeded, baked offscreen for reuse (tuner + flight). Tuner renders bodies against it. Queue: comet/asteroid/wormhole classes + more assets. [[Celestial Bodies]]. |
| 2026-05-29 | Deep pass on exotics. Black hole: Keplerian differential rotation, spiral filaments, hot inner edge, Doppler color+brightness shift, shimmering photon ring, lensed secondary image (over-top/under-bottom arcs). Neutron star: fast spin (ROT_SPEED 4) + rapid strobe, rotating core hotspots, traveling jet knots, pulsing bloom. New sliders. [[Celestial Bodies]]. |
| 2026-05-29 | Two exotic classes: BLACK HOLE (`blackHole.js`: shadow + photon ring + Doppler accretion disk + lensed halo) and NEUTRON STAR (`neutronStar.js`: core + pulsing polar jets + bloom + opt ring). Dispatched as star classes black_hole/neutron_star. Tuner + harness (+6). In tuning. [[Celestial Bodies]]. |
| 2026-05-29 | Feature-layer system started: planetary RINGS (`rings.js`, tilted ellipse + occlusion + bands + Cassini gap + planet shadow; gas giants opt in by seed). Added `randSeed` (uniform Math.imul hash) for feature gates + variation; hashSeed stays for locked surface placement. Queue: flares, city lights, atmosphere types, station modules, asteroid shapes. [[Celestial Bodies]]. |
| 2026-05-29 | Celestial body #7 STATION (first non-sphere, ship art language): hull spindle + rotating-window habitation ring (seed ring style) + solar panels + outline + blinking nav beacons. Tuner + harness (+5). In tuning. Next: stargate, asteroids. [[Celestial Bodies]]. |
| 2026-05-29 | Seeded per-instance VARIATION across all 6 bodies (`vary.js`): structural params jitter around each locked baseline by body seed (VARIANCE 0..1, baseline = center). Same-type bodies now read distinct; temperate can hit all-ocean. Tuner gains VARIANCE per body. Harness +5. [[Celestial Bodies]]. |
| 2026-05-29 | Celestial body #6 TEMPERATE: 4-material (ocean/land/cap/cloud) via the mat path, drifting clouds, atmosphere, 3 land colorways. Caught fbm clusters ~[0.05,0.46] not [0,1] (fixed thresholds). All surface types built; STATION in tuning, stargate + asteroids remain. In tuning. [[Celestial Bodies]]. |
| 2026-05-29 | Bible: documented the ship sprite system. New [[Ship Sprite System]] (pipeline, ShipSpec schema, 3 views, ship types + locked SIDE_TUNING, render opts, hardpoint, RCS, damage/death, name generator, archetype registry, tools, gates, open items). Systems row + activity synced. |
| 2026-05-29 | Ship archetype registry - `src/sprite/ship/archetypes.js`: 9 named, frozen ShipSpec templates, 3 per class (Wisp/Kestrel/Needle, Striker/Talon/Warden, Atlas/Mule/Behemoth) + `getArchetype`. Prototype Archetype dropdown loads + name-locks. Curated starter set, not a cap (random gen + append-only). See [[Ship Sprite System]]. |
| 2026-05-29 | Ship name generator - `src/sprite/ship/names.js`: class-flavored `shipName(profile, seed)`, deterministic. Avalanche-mix the seed (fixed an LCG low-bit weakness that collapsed sequential identity seeds onto one core). Prototype name derives from ship identity, stable through detail rerolls, manual override. See [[Ship Sprite System]]. |
| 2026-05-29 | Ships - surfaced hull profile as Ship Type (Scout/Fighter/Hauler, display-only). Audit cleanup: dropped dead spec fields (noseTaper/tailTaper/wings.sweep/weapons.size/cockpit.style), `weapons.style` now on/off (none/hardpoint); sanitize migrates legacy. See [[Ship Sprite System]]. |
| 2026-05-29 | Ship damage + death states (`opts.damage` 0..1, `opts.dead`). Progressive: scorch -> short-circuit arcs -> hull breaches w/ fire -> smoke -> engine sputter/failure. Death: jagged tear, sheared halves angled away, debris field + molten edges + fire/smoke. See [[Ship Sprite System]]. |
| 2026-05-29 | Ship weapons reworked to one default animated hardpoint (stow blister -> telescoping barrel + activation glare, `opts.deploy`); per-style art removed. Up/down RCS moved off the main engines to real dorsal/ventral thrusters; lateral RCS off the spoiler. See [[Ship Sprite System]]. |
| 2026-05-29 | LOCKED celestial body #5 SCORCHED (`SCORCHED_TUNING`). 5 lit bodies + emissive path done on the shared core. Next: temperate (multi-material: ocean/continent/ice-cap/clouds) - the last lit body. [[Celestial Bodies]]. |
| 2026-05-29 | Celestial body #5 SCORCHED: near-black crust + self-lit lava network (added a backward-compatible emit path to the lit core; locked bodies byte-unchanged). 3 lava colorways. In tuning. Next: temperate (multi-material). [[Celestial Bodies]]. |
| 2026-05-29 | LOCKED celestial body #4 ICE (tuned: heavier texture ICE_OCT 4 / CONTRAST 0.8, denser cracks FREQ 14 / WIDTH 0.4). 4 lit bodies done on the shared core. Next: scorched (self-lit lava cracks) then temperate (multi-material). [[Celestial Bodies]]. |
| 2026-05-29 | Celestial body #4 ICE (`ice.js`): bright surface + ridged-noise fracture cracks + faint atmosphere, reuses the lit core; 3 variants. Tuner + harness updated. In tuning. [[Celestial Bodies]]. |
| 2026-05-29 | LOCKED celestial body #3 BARREN/MOON (`ROCK_TUNING`). Three single-material lit bodies done on the shared core; ice/scorched/temperate next. [[Celestial Bodies]]. |
| 2026-05-29 | Celestial body #3 BARREN/MOON (`rocky.js`): rock fbm + seeded craters, airless crisp limb, reuses the lit core; 3 ramp variants. Tuner gains the body + crater sliders. Harness +5. In tuning. [[Celestial Bodies]]. |
| 2026-05-29 | LOCKED celestial body #2 GAS GIANT (`GAS_TUNING` defaults). Shared lit-sphere core (`litBody.js`) now proven across a lit body. Next: temperate planet (reuses the core, adds multi-material continents/ice/clouds). [[Celestial Bodies]]. |
| 2026-05-29 | Celestial body #2 GAS GIANT + the shared lit-sphere core (`litBody.js`: sphere-normal N.L lighting + atmosphere rim, takes any pure surfaceFn). Gas = bands+turbulence+seeded storm, 4 ramp variants. Tuner now multi-body (STAR/GAS, LIGHT_ANGLE to drag the terminator). Harness +9. In tuning with Mac. [[Celestial Bodies]]. |
| 2026-05-29 | LOCKED celestial body #1 (STAR). Extracted the renderer from the tuner into the canonical `src/space/celestial/` module (noise/palette/star/index, `renderBody` drop-in API); tuner now imports it. Harness `celestial.test.mjs` wired into test:fast (43+10). Next: first lit planet (gas giant or temperate) to exercise the sphere-normal N.L shading. [[Celestial Bodies]]. |
| 2026-05-29 | Started the celestial art track (bespoke pixel art, our language). Architected the flat-disc-with-3D-systems model (fake sphere normal -> directional lighting / emissive, lon-lat rotation, seeded fbm surfaces, 6-stop ramps; renderBody API drop-in for the old 3D renderer). Built body #1 STAR in `celestial-tuner.html`: class ramps, granulation, flares, dithered corona, bloom, spin, COPY TUNING. In tuning with Mac. [[Celestial Bodies]]. |
| 2026-05-29 | Reverted the top-down flight redesign; reshipped Phase 3 as a FAITHFUL Starfire port (forward-perspective projection, sky stars + dust + orbit lines, swipe turn/throttle + joystick controls, all verbatim) on raw-canvas + our data. Locked: ported systems stay faithful (code-only adaptation); celestial bodies are a separate bespoke pixel-art track (ship/crew scale+lighting), placeholder discs for now. See [[Space Integration Arc]]. |
| 2026-05-29 | Space arc Phase 3 - `space-flight-prototype.html`: top-down raw-canvas flight (responsive buffer, NOT Phaser - engine decision locked) flying a live procedural system. Deliberate divergence from Starfire's forward-perspective renderer: top-down fits flat-2D Pace + draws our orbital data directly. Momentum flight, single-thumb steer+throttle, collision, nearby-target, NEW SYSTEM reseed, COPY TUNING. Placeholder ship. See [[Space Integration Arc]]. |
| 2026-05-29 | Space arc Phase 2 - `generateSystem(seed)` (net-new; Starfire only hand-laid one system): deterministic star class + 2-5 planets w/ increasing orbits, band-typed, moons, optional station/belt, stargate, bgStars; self-validates. `systemRegistry` resolves seed->system (memoized). Harness 43/43 incl 200-seed validity+determinism sweep. See [[Space Integration Arc]]. |
| 2026-05-29 | Space arc Phase 1 - solar-system data layer in `src/space/` (rng, game clock, orbital mechanics, generators) + 27-assertion harness wired into `test:fast`. Port improvements: extracted seeded RNG to its own module; `validateSystem` now also checks `orbitRadius`/`orbitOffset` (the original only checked periods, letting a missing one emit NaN positions). Registry deferred to Phase 2. See [[Space Integration Arc]]. |
| 2026-05-29 | Planned the Space Integration arc - port Starfire's flight (`SpaceScene` + space/celestial renderers + nav) and solar-system data layer (`OrbitalMechanics` + `GameClock` + seeded `SystemGenerator`) into Pace; Pace ship sprite plugs in, combat-scale responsive buffer, deterministic procedural systems (seeded = reconciles Pillar 2). Net-new: full seed->system generator (unfinished in Starfire) + `PlanetScene` hosting the combat systems at the `_landOnPlanet` handoff. 7-phase plan, data layer first. See [[Space Integration Arc]]. |
| 2026-05-29 | Removed `procedural-base-prototype.html` (old standalone base-body tuner, superseded by tuning the character in `combat-prototype.html`). Dropped from vite rollup inputs. Kept `src/sprite/*` (shared with the ship sprite system + bake/render scripts) and the `visual-changes/procedural-base/` gallery (historical). |
| 2026-05-29 | Bible overhaul - documented the ground-combat prototype + display foundation. New [[Combat Prototype]] (loop, weapons, dynamic aim + arm raise + facing gate, pixel bullets, smoke trails, casings/mags, 4-swing melee, controls, tuning) and [[Rendering & Display]] (responsive virtual buffer, coordinate system + facing convention, render pipeline, screen shake). Systems table + active arc synced to reality. |
| 2026-05-29 | Full-screen-ready display - responsive virtual buffer. Fixed virtual height (568) + width tracking the live viewport aspect, recomputed on resize. Buffer aspect matches viewport, so the CSS stretch is uniform: no letterbox, no distortion. Portrait phones get a narrower slice, desktop/landscape a wider corridor, both edge-to-edge. Portable pattern for all future scenes. See [[Rendering & Display]]. |
| 2026-05-29 | Combat juice - screen shake on shooting (trauma model, per-shot bump + fast decay, whole-frame offset, arena overscan so no edge gap). 3 sliders. |
| 2026-05-29 | Combat - dynamic gun aim tracking the locked target (smoothed), arm-raise so the whole arm tracks not just the wrist, facing gate (turn to face before firing/swinging, hold neutral aim with back turned), bullet smoke trails. |
| 2026-05-29 | Combat - pixel bullets exiting the real barrel (replaced tracer line), deep melee overhaul (4 swings, body lunge, world-anchored blade trail, impact sparks), casings/mags moved behind actors (walked over). |
| 2026-05-29 | Rig fix - walk legs stride the correct direction when facing left (double facing-flip cancellation in `drawWalkLegsHalf`). Pre-existing shared-rig bug; right-facing byte-identical. See [[Rendering & Display]] facing convention. |
| 2026-05-28 | Equipment system - backpack rig element (`drawPack`: tall rucksack body + dual shoulder straps + `pack` palette axis, `PACK_TUNE` baked dx0.5/dy0.75/scale1.2), wired into `drawRiggedIdle`/`drawRiggedWalk`. Holster system in `weapon-stance-prototype.html`: hip pistol (over shirt, behind arms) + rifle/machete on pack side slots with facing reveal. Canonical `DEPTH` layer order documented; layer-spanning elements split (reload arm upper-behind / forearm-front). Flip + Lock controls. See [[Equipment Layering]]. |
| 2026-05-20 | Procedural base — DETAIL SCALE-UP (iter13-15). Native rescaled 11×25 → 21×49 (2×, ~3.7× pixel budget). Real headroom for sclera+pupil eyes, nose, mouth, articulated chest/legs/hands. Rig REST scaled accordingly (hipMidY 10→21, shoulderMidY 18→36, headPivotY 19→38; bone lengths L1/L2 LEG 5→10, ARM 3→7; shoulder X ±3→±6). Default prototype zoom 6→4 (sprite ~84×196 px on screen). |
| 2026-05-20 | Procedural base — FRONT-VIEW pivot (iter08→iter12). Native rescaled 9×22 → 11×25 (matches Mac's chunky-pixel-art reference). Rig REST anchors scaled accordingly in `procedural-base-prototype.html` (hipMidY 5→10, shoulderMidY 13→18, headPivotY 14→19; bone lengths L1/L2 LEG 3→5, ARM 2→3; shoulder X ±1.5→±3). Two eyes, two arms, two legs visible, symmetric around x=0. `crew-rig-prototype.html` keeps its side-view REST values for now — divergence intentional and documented. |
| 2026-05-20 | Procedural sprite system piece 6 — base body. `src/sprite/{palette,grid,anatomy,compose,bake,index}.js`. Standalone tuning HTML `procedural-base-prototype.html` mounts the procedural parts on the live rig (idle breath, walk hip-bob, palette swaps in real time). Body native 9×22, mounts via the existing `drawRiggedPart` contract. Visual gallery at `public/visual-changes/procedural-base/`. |
| 2026-05-16 | Bible bootstrapped. Vision pitch + pillars 1–2 locked. |
| 2026-05-16 | Repo created, configs in place, Pages enabled. |
| 2026-05-16 | Boot → Title flow live. Scene transition contract ported from vestige-gps. |
| 2026-05-16 | Procedural sprite system piece 1 — rig core + 2-bone IK, posable. Iso dropped; pure 2D side-view + facing flip per Mac's direction. |
| 2026-05-16 | Procedural sprite system piece 2 — walk cycle, ported from project-fist `walkGeo.js`. Legs only (arms slider-static); RAF loop at walkSpeed. |
| 2026-05-16 | Procedural sprite system piece 3 — arm swing during walk. Anti-phase to legs (contralateral coupling), modulates around slider hand baseline. |
| 2026-05-16 | Procedural sprite system piece 4 — idle breath. Slow body bob + shoulder lift on inhale. Tick refactored to accumulate pure time; speed applied per-mode. |
| 2026-05-16 | Procedural sprite system piece 5 — pixel-art head replacing yellow circle. Side-view tapered silhouette, hair cap, single eye pixel, front-lit shading. Default palette only (variation in piece 9). |
| 2026-05-16 | Rig scale-up 1.5×. REST proportions, limb lengths, walk/idle amplitudes, head pixel-art budget (5×8 → 7×12) all scaled. Default zoom 5→4 to fit canvas. Nose-notch silhouette step (forehead 7-wide → mid-face 5-wide) made explicit. |
| 2026-05-16 | Rig further scaled to 2× total (1.33× from prior). Head budget 9×14, multi-layer skin shading (skinDeep accent), hair detail (hairHi/hairSh), forward fringe wisp. Default zoom 4→3. Mac asked for more detail. |
