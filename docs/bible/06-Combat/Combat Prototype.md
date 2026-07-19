# Combat Prototype

**Status:** DESIGN RECORD (prototype retired). Written 2026-05-29 while the prototype was playable; mechanics felt locked-good and **design direction is intentionally open.** What the combat is FOR - its fantasy, core loop, and what the player optimizes - is an unresolved design question we are deliberately sitting on. This doc records what was BUILT, not a committed design.

**Surface:** `prototypes/combat-prototype.html` no longer exists and is not in `vite.config.js` — the file was removed after its mechanics ported into the live surface combat (`src/space/surfaceWorld.js`, see [[Surface Integration Arc]]). The GitHub Pages URL for it is dead. This doc is kept as the design record of what the prototype proved; read the numbers here as the source the port was audited against, not as a running surface.

See [[Rendering & Display]] for the coordinate system / buffer / render order this builds on, and [[Equipment Layering]] for the weapon-stance depth model it ports.

---

## The loop

Flat 2D corridor. The player moves in 2D (x + corridor depth), enemies approach and deal contact damage, and the player auto-fights whatever is in range. Pickups (hp / ammo) drop in the corridor.

- **Player:** `{ x, y (depth), vx, vy, hp, facing, attackCd }`, camera-centered horizontally.
- **Enemies:** approach the player; when within `ENEMY_CONTACT_RANGE` and off cooldown they deal `ENEMY_DMG`. Killed at hp <= 0.
- **No manual fire.** Combat is auto-resolved: each tick finds the nearest enemy in weapon range, the player squares up to it, and attacks on `attackCd`.

---

## Weapons

Three, cycled with the on-screen **WEAPON** button (`weaponIdx`):

| key     | type         | role                                              |
| ------- | ------------ | ------------------------------------------------- |
| pistol  | ranged, semi | medium range, moderate fire rate                  |
| rifle   | ranged, auto | long range, high fire rate, two-handed (foregrip) |
| machete | melee        | short range, high damage                          |

Exact range / fireRate / dmg / ammo live in the `WEAPONS` array (drift-prone, not pinned here). Ranged weapons auto-reload when ammo hits 0 (the support hand works the magwell). The weapon-stance rendering (sprites, anchors, holsters, arm IK) is ported 1-to-1 from `prototypes/weapon-stance-prototype.html` - see [[Equipment Layering]].

---

## Aiming (ranged)

The gun tracks the locked target instead of firing on a fixed horizontal:

- **Dynamic aim:** `aimSmooth` (degrees) lerps toward the grip -> enemy-chest angle (`AIM_LERP`), computed in screen space so it is camera + bob independent and correct for both facings. Returns to neutral (0, forward) when nothing is in range.
- **Arm raise:** the gun-hand (and braced support-hand) IK targets orbit their shoulders by `aimSmooth`, so the whole arm lifts / lowers to track - not just the gun pivoting at the wrist. At aim 0 it reduces to the rest pose; the forearm lines up with the barrel (no bent-wrist look).
- **Coherent FX origin:** the muzzle flash, ejected casing, and the bullet all derive from the muzzle anchor rotated by the effective aim, so they exit along the real barrel line. Recoil kick + climb add on top of `aimSmooth`.
- **Facing gate:** the player only fires / swings once `facing` matches the target's side - it turns to face first, no shooting over the shoulder. Aim also holds neutral until facing catches up, so the arm never reaches backward.

---

## Ranged FX

- **Pixel bullets:** on fire a projectile spawns at the world-anchored muzzle tip and lerps to the enemy chest over ~0.07s. Rendered as a 4-block streak (white-hot tip -> amber -> orange tail) oriented along flight, plus a muzzle-side spark on the first frames. (Replaced an older stroked tracer line.)
- **Smoke trail:** each shot drops a string of world-anchored smoke puffs along the muzzle -> target line, densest / longest near the muzzle, blooming + drifting up + fading over ~0.4-0.9s in 2-tone gray. Drawn under the bullets.
- **Shell casings:** ejected on fire, world-anchored (fixed in world space, scroll with the camera), arc + spin to the floor, then litter the ground. Drawn BEHIND actors so the player walks over them.
- **Dropped mags:** spawned on reload, same world-anchored floor-litter treatment.
- **Muzzle flash:** at the rotated muzzle during the recoil window.
- **Screen shake:** trauma bump per shot - see [[Rendering & Display]].

---

## Melee

Four keyframed swings (`MELEE_ATTACKS`), one picked at random per strike: **slash** (diagonal down), **thrust** (straight stab), **overhead** (vertical chop), **rising** (upward slash). Each is tuned for weight: slow anticipation windup -> fast strike snap -> short follow-through -> eased recovery.

- **Lunge:** a per-keyframe body-lunge channel (`lx`) steps the whole rig forward into the strike (re-inits the origin so body + weapon + holsters move as one) and eases back. Purely visual - the gameplay `x` is untouched.
- **Trail:** a world-anchored blade-tip smear welded to where the blade swept, thicker + tapered bright-to-dim, ~0.16s life.

Contact feedback fires once per swing the instant it crosses `strikeT` (every swing is a real hit, since swings only trigger when a target is in range):

- **Impact spark:** a radial burst at the blade tip; 6-8 rays expanding white -> amber -> orange.
- **Slash arc:** a bold bright crescent snapshotted from the swing path (the `meleeTrail` points) - amber halo under a white core, thicker / brighter toward the leading edge - flashing over the contact and fading in ~0.13s. Reads as one decisive arc on top of the trailing smear.
- **Hitstop:** the whole sim freezes for `HITSTOP` (slider, default 0.05s). At the top of the tick, while frozen, it holds the swing at the contact frame (`meleeStart += dt` so the real-time swing clock does not skip ahead) and still renders. Because trauma decay lives in the skipped tick, the screen shake holds at full through the freeze - the actors stop dead while the screen punches, then everything releases.
- **Screen shake:** trauma bump of `SHAKE_MELEE` (own slider, heavier than a gunshot by default) - see [[Rendering & Display]].

---

## Surface & environment (per-type terrain)

The corridor is dressed as a real planet surface, generated to match the **celestial body you are standing on**. The prototype imports the live solar-system data (`getSystem` / `computeOrbits` / `gameClock` / `renderBody` from `src/space/`) and the canonical material ramps from `src/space/celestial/palette.js`, so the ground reads as the _same material_ as the planet rendered overhead (and in the flight view) — not a generic backdrop. By default it walks the seed-77777 system (planets + moons cycled with the **SURFACE** button); launched from the flight prototype it renders the specific body landed on (see _Flight landing hand-off_).

Everything keys off two values `drawSky` stashes each frame into `SURF_LIGHT`: `kind` (`scorched | ice | temperate | barren | moon`, from the body's `planetType`/`type`) and `base` (the body's instance colour), plus the live sun elevation → `day` / `dusk` / `night`. Time-of-day oscillates in real wall-clock time from the orbital mechanics, so every surface looks different across runs.

**Render order** (all inside the shake translate, `drawArena`): `drawSky` → `buildPalette` → `drawSkyAtmo` → `drawOutskirts` → `drawLowHaze` → `drawGround` → `drawLandedShip` → `drawNearTerrain` → `drawAirMotes`; then in the front pass, after the actors so they occlude the player, `drawNearFormations`.

**Palette (`buildPalette`).** The 7-stop ground ramp `RAMP[0..6]` is built from the canonical celestial ramp for the kind (`kindRamp6`: scorched crust, ice glacier/frost/methane, rock-lunar for the moon, rock rust/basalt for barren, temperate verdant/arid/alien), a variant picked from the instance colour and tinted toward it so two worlds of one type stay distinct (seed-77777 has two scorched worlds — Lunar reddish, Solelex orange). Each stop is lit live by `lightStop` (global day dimming; shadow stops pull to a desaturated skylight ambient, highlights to the warm sun; night lifts blues; dusk warms gently). The ambient is desaturated toward its luminance so cold/neutral worlds (moon, ice) keep their identity at dusk instead of going Mars-red.

**Ground (`drawGround`).** Base fill + far/near atmospheric-perspective bands + low-freq tonal mottle + world-anchored salt/pepper grain, then a sparse seeded feature pass with **four feature variants per kind**: moon = craters (bright ejecta rays on fresh impacts) + dark maria + gravel; barren = strata ledges + mineral veins + dust streaks; scorched = branching ember cracks + emissive glowing lava pools + cooling-crust crackle; ice = Europa-style fracture lineae (lit ridge + grooved centre) + fresh-ice sheen + chaos blocks + subsurface-ocean tint; temperate = grass tufts + moss + flowers + puddles.

**Parallax backdrop (`drawOutskirts`).** Three depth layers with a per-type silhouette: scorched = jagged volcanic ridgeline + sparse tall cones with ember-vent summits trailing smoke; ice = jagged glacial seracs with bright sun-catching crests; moon = low crater-rim hills, airless (no haze melt → crisp edge); barren = flat-topped stepped mesas; temperate = rolling hills with sparse green treelines.

**Atmosphere (kind-gated).** `drawSkyAtmo` — ice aurora ribbons (dusk/night only, slow parallax) + temperate drifting cloud bands; `drawLowHaze` — ice ground-fog bank; `drawAirMotes` — scorched ash/ember motes (world-anchored: drift + rise), temperate pollen, barren dust. The **airless moon deliberately gets nothing** — its dead-clear sky is the tell. (An earlier scorched heat-haze band read as a row of ember ticks at the horizon and was removed.)

**Near terrain (`drawNearTerrain`).** The foreground band below the walk line: deep rock backing, wavy strata, scattered per-type boulders, and a sunlit crest with per-type lip accents — ice frost + hanging icicles, scorched ember seam + glowing fissures, moon regolith pocks, barren mineral veins, temperate grass + moss.

**Formations (`drawNearFormations` + `drawRockForm`).** The foreground rock that rises above the walk line and occludes the player. Each kind builds its skyline from its **own structural vocabulary** (`formParams`), not one recoloured blob: scorched = basalt colonnades / obsidian shards / jagged spires; ice = seracs / tilted slabs / glacial domes; moon = low cratered mounds / boulder fields / rim humps; barren = mesas / buttes / layered stacks; temperate = rounded boulders / grassy outcrops / mossy hills. Each formation is a **cluster** of varied-width/varied-height members (central ones taller → a massif) over a talus/scree apron. `drawRockForm` is the shared renderer with real shape controls: `sharp` (clean straight edges vs craggy), `lean` (tilt), `round` (dome/hemisphere silhouette + smooth volumetric cross-section vs angular planar faceting), `flatTop` (hard mesa cap), `columnar` (vertical jointing cracks), and material `cap`s — crystalline `ice`/`snow` (layered translucent + rime edge + internal fracture lines, _not_ a solid white block), `ember` (glowing fissure veins), `moss`, `frost`. All silhouette/detail noise is world-anchored so forms scroll rigidly with the ground.

**Tunables (`SURF` + `TUNING`).** `SURF.NEAR_CREST`; formations `FORM_SPAN` / `FORM_GAP` / `FORM_SPAWN_CLEAR` / `FORM_W_MIN`/`MAX` / `FORM_PEAK_MIN`/`MAX`; walk-band `WALK_TOP_INSET` / `WALK_BOT_INSET`; landed ship `SHIP_WORLD_X` / `SHIP_SCALE` / `SHIP_DEPTH`; left boundary + spawn. `PX = 2` is the chunky environment texel; everything quantises to it.

**Lessons baked in.** Source the ground from the celestial ramps so it can't drift from the body overhead; world-anchor every scene particle (the embers were once screen-locked and slid against the world); keep the airless moon clear; desaturate dusk so cold worlds keep identity; verify formations at a _wide + dense_ spacing — single lucky screenshots hid that they were thin uniform sticks. Before/after gallery: `public/visual-changes/combat-terrain/per-type-surfaces/`.

**SUPERSEDED (2026-06-13).** The runtime `src/space/surfaceScene.js` described in this and the next section was DELETED in the [[Surface Integration Arc]] — the on-foot surface is being rebuilt as the morph/rover traversal. The notes below are kept as surface design reference; the per-body seed (`hash(systemSeed|bodyId)`) is now the shared `bodyRenderSeed`.

**Per-body variety (runtime `src/space/surfaceScene.js`, 2026-06-03).** The runtime scene extends the prototype's per-_type_ terrain with per-_body_ variety, so two worlds of the same kind aren't the same place recoloured:

- **Matching is resolved through `surfaceKindFor(B)`** — an exhaustive map from the landed body's `planetType`/`type` to a ramp-kind present in `RAMP_VARIANTS`. Planets carry `planetType` (scorched/ice/temperate/barren); moons carry only `type:'moon'`. No body falls through to a wrong default. (gas giants aren't landable.)
- **Layout reshuffles per body.** `drawSky` stashes `SURF_LIGHT.bodySeed = hash(systemSeed|bodyId)`. Every placement source folds it in — the formation master hash (gap/width/position/archetype/peak), talus + clump, strewn boulders (`ihash(wx, salt ^ bodySeed)`), and the strata/crest/outskirts profiles (`fnoise` layer + bodySeed). It stays world-stable _within_ a body (pure fn of world-x → no shimmer); only between bodies does it differ. This is what makes the per-kind `formParams` archetypes actually read as variety instead of the same slots every time.
- **Rock tone varies per body.** `kindRamp6` selects its variant by `bodySeed` (not base-colour sum — the generator gives every moon one base, which locked all moons to one ramp). Moon now has three greys: cool `lunar`, warm `regolith` (defined locally so it never leaks into the shared rock pool asteroids/rocky planets draw from), dark `basalt`. ice/temperate/barren already had multiple variants; per-body selection makes their variety reliable too. Variant selection survives the lighting model; a per-body _base tint_ does not (the lighting compresses it away — tried and dropped).

**Temperate vegetation (runtime `src/space/surfaceScene.js`, 2026-06-04).** Temperate worlds grow hand-authored, procedurally-lit trees instead of only rock outcrops. Gallery: `public/visual-changes/combat-terrain/temperate-trees/`.

- **Twelve forms from a shared kit.** `drawTree(type, …)` dispatches to per-form composers (conifer/broadleaf/columnar/umbrella/bush/bare/snag/palm/cactus/mushroom/flowering/weeping), all built from `treeTrunk` (lit cylinder) + `leafMass` (scanline-shaded foliage mass with stippled edge + leaf speckle). Shapes are authored; the per-texel lit fill is procedural — same trade-off as the rock kit.
- **Bottom-anchored, foreground-first.** Trees anchor at the screen edge (`baseY = H+4`) and crest over the walk line, matching the rock-formation framing (they're the front-most pass, so the player and near-terrain sit behind them). `htot = 200 + basePeak`; bush/snag are scaled down. Tried walk-line anchoring first — it flattened them into ground clutter and lost the perspective, so it was dropped.
- **Coloring matches the world.** `buildPalette` picks the foliage/bark/blossom palette for the body's temperate variant (`verdant` green / `arid` dry olive / `alien` violet) using the **same index `kindRamp6` uses for the ground ramp**, then lights it through the shared `lightStop` pipeline — so vegetation reads across day/dusk/night like everything else and belongs to the world it grows on. Ground cover follows suit: the temperate `ACCENT` (grass/moss/flowers/pollen + the moss cap on rock) is derived from the variant's foliage rather than a fixed green, and flowers use the per-variant blossom colour — so on an alien world the grass is violet, not green. (Other kinds already track the body: scorched lava stays molten, barren/moon dust derives from the base colour, ice frost is nudged toward the body's tint.)
- **Flora composition is per-variant, planted in groves.** `TREE_MIX[variant]` weights which forms appear (verdant lush + flowering/weeping; arid sparse + cactus/snag/palm; alien fungi + cyan blooms). Each forested slot spawns a **grove** of 2–4 trees (varied type/scale, set-back ones smaller and drawn back-to-front) and temperate worlds use a much smaller gap than the rock kinds, so they read as forested rather than dotted with lone trees; clearings remain between groves. All detail hashing is world-anchored via `CF` (= `camFollowX + lookAheadX`) so texture scrolls rigidly with each tree (no boil).

### Flight landing hand-off

The flight prototype's **LAND** action (shown while orbiting a solid planet or moon — gas giants and the star are excluded) navigates to `combat-prototype.html?seed=<systemSeed>&surface=<bodyId>`. Both prototypes build their world from the same `getSystem(seed)`, so a body id from flight (`orbitTargetId`) resolves directly to a standable surface here. On arrival this prototype reads those params (`SURF_PARAMS`), uses that seed for the sky/system, selects the matching surface, hides the **SURFACE** cycler (you're on one specific world) and shows a **TAKE OFF** button that returns to the flight view (`history.back()`). It's a prototype-level scene transition: the two views can't share a renderer (forward-perspective flight vs 2D side-view ground), so they hand off by URL rather than merging. DOCK (stations) is a separate handoff, still deferred.

---

## Controls

Touch-friendly; works on desktop via mouse + buttons.

- **Move:** left-zone virtual joystick. The base plants at touchdown; drag to move in 2D (full corridor, x + depth). `JOY_RADIUS`, `DEAD_ZONE`.
- **Attack:** automatic, no fire button. Auto-targets nearest in range, turns to face, fires / swings on cooldown.
- **Weapon:** **WEAPON** button cycles pistol -> rifle -> machete.
- **Reload:** automatic when a ranged weapon runs dry.
- **TUNE** button opens the live slider panel; **COPY TUNING** emits the current `TUNING` as a JS literal to paste back and bake.

Swipe-to-dodge was prototyped and reverted: the flick detector fired during normal joystick steering. Not in the current build. A re-attempt would need a cleaner gesture separation (dedicated zone, or hold-then-flick).

---

## Tuning groups

All live in the `TUNING` object, exposed as sliders. Exact defaults drift; the groups:

- **movement feel** - max speed, accel, dead zone, joystick radius, facing lerp, walk cadence / cycle distance, idle / walk hysteresis.
- **camera feel** - follow lerp, look-ahead distance + lerp.
- **weapon** - aim lerp, screen-shake (fire / melee / max / decay), melee hitstop.
- **enemy** - speed, contact range, damage, hit cooldown, spawn.
- **juice** - speed-line thresholds, step weight, squash, etc.

Workflow: tune live, **COPY TUNING**, paste over the `TUNING` block to bake.

---

## Key files

- `prototypes/combat-prototype.html` - the whole prototype (loop, weapons, aim, FX, melee, controls, tuning).
- `src/crew-rig.mjs` - the shared character rig it draws.
- `prototypes/weapon-stance-prototype.html` - the 1-to-1 source for the weapon-stance rendering.
