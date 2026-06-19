# Planet Surface Detailing Arc

**Status:** ACTIVE (opened 2026-06-07). World TYPES are canon in [[Universe Objects]] (scorched,
rocky, temperate, ice, gas giant); the `prototypes/surface-view.html` `PLANETS` names are art labels
that map onto them. Surface looks done + LOCKED: scorched, rocky (the LUNAR craters + BARREN peaks
treatments), ice (the `ice` feature), temperate (LOCKED 2026-06-09, the VERDANT `temperate` feature
-- composed terrain + grass/dirt + a full water system, below). No rover surface type is left
undetailed; gas giant is a flight dive, not a rover surface (now built — see [[Gas Giant Arc]]). A COLOUR-VARIANT pass (2026-06-09) then
made each surface a TYPE with switchable palettes (see "Colour variants" below). Per-surface deeper
variation + procedural detail across all worlds is a separate LATER pass on Mac's timeline. LUNAR shipped: crater bowls + bowl ambient occlusion + the occasional massive crater + a drop-launch off steep rims. Surface-scatter boulders were tried then removed (Mac: no debris). General rover-rendering systems shipped alongside (depth occlusion w/ bilinear anti-pop crest, raycast headlights, beam-lit dust).

The companion arc to the [[Surface Traversal Polish Arc]] (now complete). Where the polish
arc made the rover traversal feel and read well in general, this arc gives each world its
own bespoke surface character: the features that make LUNAR read as the moon, BARREN as a
dune sea, ICE as a fractured shelf, and so on. Built one world (and one feature) at a time,
designed with Mac, his eye locking each before the next, mirroring the Celestial Bodies
cadence.

## Principle

Features are carved into the ONE height field (`elevAt`) wherever they should affect driving,
so they shade, cast shadow, and drive from a single source of truth -- never a render-only
overlay that the physics does not see. Each world's feature set is gated by its `feature`
tag (or planet index) so a world only pays for its own detail. Perf is part of the feature:
every field added to `elevAt` is hot (walk + slope normal + shadow march all call it), so
each gets a cheap hash, a tight reach bound, and an edge-conditional cell scan.

## Per-world plan (designed + locked one at a time)

> World TYPES are canon in [[Universe Objects]]: scorched, rocky, temperate, ice, gas giant
> (+ moons). The prototype's `PLANETS` names (LUNAR, BARREN, ICE, METHANE ICE, SCORCHED, ...) are
> art labels mapping onto rocky / ice / scorched. "VERDANT" is the temperate slot; "ALIEN" was a
> non-canon label a prior session invented and is NOT a world type (retire it when the `PLANETS`
> list is reconciled).

- **LUNAR (craters)** -- impact craters: bowls with raised rims. SHIPPED `1d171a6`.
  Detailed further: **crater-bowl ambient occlusion** (`6fd8727`, bowl interiors darken
  toward their floors so craters read as deep, not just slope-shaded), the **occasional
  massive crater** (`0debdc8`, a separate coarse grid of giant bowls, see below), and a
  **drop-launch** (`0debdc8`, the rover arcs off a steep crater lip at speed instead of
  snapping down the wall). Surface-scatter boulders were tried (`24d86f8`) then removed at
  Mac's call (`8c29a74`) -- no debris. Remaining candidates: ejecta rays, regolith fines.
  Crater look awaiting Mac's on-device lock (density/depth/rim).
- **BARREN (peaks)** -- **LOCKED** (Mac, on device, 2026-06-07). Composed landscape, not stacked
  noise: flat lands are the default connective ground; a very-low-freq region field places big
  features spaced out with flatland between; within a feature zone a type field makes it EITHER a
  mountain range OR a deep pit (never both, mid band = flatland buffer); smoothstep masks so
  flatland rises into a range / drops into a pit; pits use a sqrt profile (steep walls, flat cavern
  floor) with a ridged bridge field keeping narrow flatland-height LAND BRIDGES across them. Surface
  reads as rock vs dust by slope, with height-banded sedimentary strata on cliff faces, and a
  mid-scale broken-ground layer so the whole surface is rugged (not bare flats). Shipped across
  `1bd0b73` (recompose), `cb4e45f` (rock/dust), `d1537dc` (strata), `98caeab` (broken-ground detail).
  Dials if ever revisited: `PEAK_H` 64, `PIT_D` 56, region/type/bridge thresholds, `ROCK_LO` 0.28,
  `BED` 0.12, broken-ground amplitudes.
- **ICE / METHANE ICE (ice)** -- BUILT. A mostly-flat ice SHEET (`iceBase`: low-amp fbm plus the
  rare gentle ~20u hill) cut by a COHESIVE fracture-seam network. Primary cracks are Worley plate
  boundaries (`cellEdge` cs 240, narrow sharp cuts up to ~14 deep); secondary cracks appear only
  DEEP inside plates (cs 160, gated by distance from a primary crack) so they subdivide plates
  rather than running parallel alongside the primary network. The cracks are SHALLOW SURFACE seams,
  not caverns: the rover's wheels and the sun-shadow march both use `iceBase` (crack-free), so the
  rover bridges the seams instead of sinking, and the auto-launch is SUPPRESSED on ICE (`iceAmt`
  gate) so it sticks to the sheet over the cracks and gentle hills (the manual jump still works).
  Reads with frost / sheen. METHANE ICE shares the `ice` feature (same field, its own palette).
  `iceField` = render height (with cracks); `iceBase` = physics + shadow height (crack-free).
- **SCORCHED (lava)** -- **LOCKED** (Mac, on device, 2026-06-08). Redesigned away from the original
  flows / columns idea into three locked pieces.
  1. **Blended volcanoes** (`volcanoField`). Large cones on a coarse grid (`VCS` 1250, ~50% cell
     occupancy, R 240-370, peak 70-125). The outer cone is `peakH * pow(1-s, 2.4)` over a wide
     apron (`VAPRON` 1.5*R) that flattens to 0 height AND 0 slope at the foot, so the volcano MELTS
     into the plains instead of sitting on a hard circular base; the basalt texture / fissures
     carry onto the gentle lower flanks. A broad glowing lava LAKE sits in the crater near the rim
     (`VPOOL` 0.4, `VRIM` 0.48), kept high and visible because a deep crater floor is occluded by
     its own near rim in the oblique view. The earlier down-cone lava FLOWS were built then removed
     at Mac's call.
  2. **Lava rivers** (`riverField`): sparse, cohesive, meandering. The river follows the
     gradient-normalised iso-contour of a low-frequency noise (`RVF` 0.0016), which gives roughly
     constant world width and connected meanders. Cross-section: a glowing lava SURFACE recessed to
     `RV_LVL` -5 (recessed reads deep but stays visible obliquely; a deep trench hid the lava behind
     its own bank), `RV_LAVA` 22 half-width, flanked by raised levee banks (`RV_BANK` 9 crest at
     `RV_RIM` 30) sloping back to ground by `RV_OUT` 52. The banks catch the lava's warm spill
     (strength 42). River lava / spill are read via captured scratch vars (`_riverLava`,
     `_riverSpill`) grabbed in the render loop BEFORE the `dzx` neighbour `elevAt` clobbers them.
  3. **Sink + low movement.** In any lava (crater lake or river) traction drops to 0.42 and a heavy
     drag (`1 - 2.6*dt`) applies, so the rover moves SLOWLY but is never stuck: the slope drag is
     clamped, so even steep banks stay crawlable and it can always extract itself. It also partially
     SINKS (`lavaSink` eased to 18) and the sink releases as it crawls onto solid ground. No
     teleport / respawn. **Obscure-when-sunk:** `depthClipDraw` takes a `clipY` and clips the rover
     sprite at the lava-surface line when sunk (`lavaSink > 0.5`), so its submerged half is hidden.
  Crossing is by the JUMP (a clean arc clears it) or you drive in and sink / crawl. NOTE: the
  drive-over auto-ramp off the levees is left to STOCK launch physics. Mac is adding gravity sliders
  to own that feel, so no bespoke crossing physics were kept (a landing-stick plus on-river
  launch-suppression were tried then reverted at his call, `surfaceView-DhgiTvPT`).
- **TEMPERATE (the rare green)** -- **LOCKED 2026-06-09** (Mac, on device; VERDANT slot, `temperate` feature). Built
  from one continental height field + a static sea level, in three layers Mac specced (terrain;
  materials; water), then a buoyant rover water-interaction layer. Land-dominant by Mac's call.
  1. **Composed terrain** (`temperateField`, same compose-don't-stack approach as BARREN). A
     very-low-freq continental macro (`fbm *0.0006`, `(cont-0.375)*76`) sets land (>0, most of the
     map) vs broad seas (<0); stashed as `_contElev` so the render can tell open ocean from inland
     water. Onto it: rolling plains (`fbm *0.0022 *11`) + hills (`vnoise *0.012 *6`), then a
     region/type pass (`reg fbm *0.00085`, `typ vnoise *0.0012`) placing EITHER rounded MOUNTAIN
     RANGES (warped ridged, mild rounding, `*T_PEAK` 80) OR gentle HILLY BASINS (`-basin*T_BASIN`
     34, with interior rolling hills) -- the lowest basins dip below sea -> lakes/ponds.
  2. **Materials** (render). Grass vs dirt by slope + moisture + elevation (`grassW` =
     low-slope * moist * low-elev; grass green `58,110,40` + clump noise; dirtlands soil-brown
     `106,80,52`). Water palette `W_SHALLOW [76,138,138]` -> `W_DEEP [20,54,92]`, `W_FOAM
     [202,226,228]`, `SAND [194,176,134]`. OCEANS (macro sea, `_contElev < WATER_LVL`) get a sand
     BEACH on the coastal approach (`1-ss(0,11,aboveW)`) + a sandy bottom seen through their
     shallows (`depth<10`); inland LAKES/ponds/rivers get only a thin damp line, NO sand (Mac's
     rule).
  3. **Water** (`WATER_LVL` -6, a flat plane; terrain below it is underwater, rendered flat).
     RIVERS (`riverCarve`, `RVF_T 0.0013` meanders): a full-depth cut (`RV_DEPTH` 17) whose WIDTH
     pinches to zero where a full cut would breach the surface (`watered = 1-ss(-1,11,landH)`,
     `effW = RV_W*watered`), so the channel is ALWAYS water-filled and tapers out cleanly on rising
     ground -- never a dry trench -- and stays in the lowlands so it drains toward the sea. Gated on
     the true land height (`landH = baseElev + preH`); `baseElev` stashed in `_lastBE` so the river
     gate reuses it instead of recomputing.
  4. **Buoyant water interaction** (the rover IS in the water, not on top). The rover floats
     submerged to a `DRAFT` (3.4z) below the surface: physics rests it at `WATER_FLOOR =
     WATER_LVL-DRAFT` (buoyant, never sinks to the seabed), the sprite is hard-clipped at the
     waterline (`clipY = projY(surfZ)`) so its hull sits below the surface, with a gentle idle bob
     (`BOB_AMP` 0.7). Heavy water drag (`WATER_DRAG` 2.2) + low traction (0.58) so the slowdown is
     felt. Driving through throws foam SPRAY off the bow + pushes expanding wake RIPPLE rings across
     the surface; no tire tracks or dirt kick on the water (foam only). The water EXTENT is fully
     static (it is `wz < WATER_LVL`, no time term) so nothing blinks; the only animation is at the
     surface, and all of it is fine-grained or thin so it never reads as splotches: a sky SPARKLE
     (sparse high-frequency glints, NOT a broad drifting sheen -- the old low-freq sheen was the
     splotch culprit, see [[abandoned-explorations]]), a THIN shore foam band broken by a fine
     drifting foam texture, and a thin moving foam LIP on the ocean beach (driven by `surfPhase`).
     The submerged rover casts NO shadow (it is below the surface). Shipped `43936bc` (no-clip +
     watered rivers + ocean sand), `44b8494` (buoyant float), `85c0caf` (spray/ripples + shadow),
     `8aab63f` (no tracks/dust on water), `DjAVKVto` bundle (splotch fix: sparkle + thin foam).
  The SAME liquid-interaction layer was extended to SCORCHED lava: glowing splatter + glow-ring
  wake when driving through, and the cast shadow fades as the rover sinks (the lava sink/clip was
  already there). Tunable dials for Mac if revisited: `DRAFT`, `WATER_DRAG`, spray rate, ripple
  size/rate, surf sparkle threshold/amplitude, `BOB_AMP`.

## Colour variants (per-type palettes)

Added 2026-06-09. Each surface in `surface-view.html` `PLANETS` is one world TYPE carrying a
`variants` array; `variant[0]` reproduces the locked look byte-for-byte, the rest are alternate
palettes for ground / liquid / etc. A **COLOR tab** (chip row above the time slider) switches the
active variant for the current surface; switching planets resets to variant 0.

- A variant supplies `ramp` (the 6-step albedo ramp that drives all terrain colour) + `accent`,
  plus feature-specific colour keys only where used: TEMPERATE carries `grass`, `dirt`,
  `water{shallow,deep,foam,sand}`, and `flora`; SCORCHED carries `lavaBase` + `lavaHot` (the lava
  emissive endpoints). LUNAR / BARREN / ICE vary by ramp + accent alone.
- `applyVariant()` pulls the active variant into a render cache (`pRamp`, `pAccent`, `GRASS`,
  `DIRT`, `W_SHALLOW/W_DEEP/W_FOAM/SAND`, `LAVA_BASE/LAVA_HOT`, `pFlora`); the terrain albedo, the
  temperate grass/dirt + water palette, and the lava emissive endpoints all read from it. The
  surf-config (`surfaceProfile`) takes the variant so dust/track tints follow too.
- Each variant carries a named `flora` palette so the LATER flora pass reads `pFlora` and stays in
  palette with the chosen ground/liquid colours (Mac's requirement). No flora is built yet.
- Variants are organised into three SIGNATURE TIERS (No Man's Sky-style infinite-variety hook), set
  per variant via `tier`: `normal` (the locked, realistic palettes; tier omitted = normal),
  `alien` (shifted hues), `exotic` (surreal / neon). The COLOR tab groups chips by tier with
  ALIEN / EXOTIC separator labels and tier-tinted chips (teal = alien, magenta = exotic). The tab
  groups by tier independent of array order (`buildVarTab` filters per tier), so new signatures can
  be appended to a `variants` array anywhere without reshuffling. Tier is data, so world generation
  can later weight signatures by rarity (normal common, exotic rare).
- Shipped variants (58 total, ~11-12 per surface and growing; starting points, Mac tunes/locks by
  eye). Listed normal / alien / exotic:
  - LUNAR (12): Regolith/Rust/Basalt/Slate ; Verdigris/Amethyst/Copper/Mint ; Ember/Bloom/Aurora/Goldleaf
  - BARREN (12): Ochre/Red Mesa/Pale Dust/Sienna ; Jade/Cobalt/Teal Ridge/Plum ; Coral/Void/Neon Sand/Frostfire
  - ICE (12): Glacier/Methane/Rime Grey/Frostbite ; Amethyst/Jade/Citrine/Verdant ; Rose/Spectral/Prism/Ultraviolet
  - SCORCHED (11): Molten/Blue Hot/Sulfur/Ashen ; Verdant/Violet/Cyan Flow/Rose Magma ; Plasma/Toxic/Void Fire (ground ramp + lava colour both swap, e.g. Plasma = magenta lava on teal basalt)
  - VERDANT (11): Verdant/Autumn/Savanna/Boreal ; Amethyst/Vermillion/Cyan Fields ; Spectral/Coral/Neon Jungle/Sunset (grass, dirt, water, sand, flora all swap, e.g. Spectral = teal grass + violet seas)
  - Commits: `CTpi1wkS` (system + normal), `BHfF52se` (alien/exotic), `DUkCSq7H` (second batch).
- Known follow-up: the lava bank SPILL warmth is still hardcoded warm, so a non-orange lava variant
  (Blue Hot / Sulfur) shows a warm spill at the banks. Parameterise the spill off `lavaHot` if Mac
  keeps a non-orange lava.


- Crater field: integer-hash cell scatter, CCS 150, ~78% cell occupancy, R 20-50, parabolic
  bowl + exp rim ring at u~0.96, carved into `elevAt` gated by `craterAmt`. Params packed
  into one hash per cell; neighbour cells pulled in only within 40u of a cell edge.
- Crater-bowl AO: the walk's single `elevAt` is split into `baseElev` + `craterField`
  (+ `megaCraterField`) (same cost) to expose the crater contribution `cvEff`; bowls
  (`cvEff < 0`) darken by depth (floor ~0.62), rims (`cvEff > 0.6`) catch a faint highlight up
  to 1.06. No extra terrain sampling.
- Mega craters: a SECOND coarse grid `megaCraterField` (`MCCS=700`, ~18% occupancy, R 90-190,
  depth 16-40, rim 3-8), added to `elevAt` + the AO split, gated by `craterAmt`. Needs its own
  WIDE edge-conditional scan (`REACH 260`) because a giant bowl reaches far past a regular cell
  -- the tight 40u neighbour scan would clip it. Rare + far apart -> the occasional massive
  crater among the regular field.
- Drop-launch (vertical physics): grounded, the rover pins `buggy.z = gz` and eases `vz` toward
  the ground rise rate (`climb`); it launches on an upward crest (`vz > 16 && vz > climb+12`)
  OR off a steep drop (`climb < -30 && speed > 38`, clean separation, gravity arcs it in) so it
  ramps off a crater lip instead of snapping down the wall. The drop threshold is the feel dial.
- Surface scatter: TRIED (cell-hash sun-lit boulders) then REMOVED at Mac's call -- no debris on
  the surface. (`renderScatter` gone.) If revisited, gate density per world, not global.

## Traversal: gravity selector + landing feel (2026-06-09)

Driving-feel pass on the `surface-view.html` rover.

- **GRAVITY tab** (a second chip row above COLOR): presets Micro / Low / Normal / High / Crushing
  scale BOTH vertical gravity (`GRAV`) and the along-grade slope pull (`GSLOPE`) by one multiplier
  via `applyGravity()`. `Normal` (m=1) is `GRAV_BASE` 42 / `GSLOPE_BASE` 130 -- Mac's existing tuned
  defaults, untouched -- so the default feel is identical. `JUMP_V` (launch impulse) is constant, so
  lower gravity gives floatier, higher jumps (measured peak ~30z / 800ms airtime at Micro down to
  ~4.5z / 208ms at Crushing; Normal ~10z / 496ms). The selector is global and persists across
  surfaces. Tunable: the crest/drop launch thresholds are gravity-independent, so very low gravity
  launches off small bumps and hangs long -- scale launch sensitivity with gravity if Mac wants
  low-g less twitchy. Commit `C3f3vG0z`.
- **Impact-scaled landing**: squash, camera jolt, and landing dust now scale with touchdown speed
  (`impact = -vz`) instead of a flat `-0.12` squash + 16 dust. Feathered low-gravity touchdowns
  barely flex; high-gravity slams compress deep -- so the gravity range reads on landing.
- **Clipping audit**: drove the rover across all five surfaces on normal, steep (~50deg, 36 rise/30u),
  crater-rim, ice, water-shore, and lava terrain. NO terrain interpenetration reproduced -- the
  height-based depth occlusion (`depthClipDraw`) + pitch/suspension seat the rover cleanly. No fix
  shipped (would be a band-aid); a specific clip Mac sees on device gets root-caused against that case.

## Tiny grouped scatter (per-world surface elements, 2026-06-09; LUNAR first)

Procedural grouped surface elements, built ONE WORLD AT A TIME with Mac. `SCATTER` in
`surface-view.html` maps planet name -> a profile of element groups; worlds without a profile have
none (only LUNAR so far).

- **Architecture**: members render as mini VOXEL COLUMNS into the terrain buffer after the column
  pass, sharing its depth/height buffers -- so they hide behind crests (per-column depth test),
  light with the terrain's own sun terms (lit/shade faces split by sun side, soft contact shadow on
  the anti-sun side), darken with time of day, and the rover's `depthClipDraw` composite occludes
  against them like terrain. Visual-only, no physics (tiny by design).
- **Grouping**: two-level. Sparse cluster cells (`ihash` gate per group) decide WHERE a group
  lives; members hash off the cluster for spread, count, size, and shape -- coherent clusters
  (boulder groups, debris fields), never uniform sprinkle. Deterministic: reseeds with RESEED,
  per-planet seeds.
- **LUNAR profile** (3 groups, sized up + detailed after Mac's review): BOULDER clusters (cell
  280u, 50%, 2-6 craggy dome blocks 5-13u, lit `ramp[5]` / shade `ramp[1]`); ROCK debris fields
  (cell 130u, 60%, 4-10 craggy fragments 1.8-4.4u); ANOMALOUS MINERAL FAUNA (cell 760u, 13% --
  rare): crystal shards 3.5-8u with shard-to-shard tint, a bright tip, and faintly LUMINOUS after
  dark (`keepNight` floor) -- the "anomalous" read. Detail pass: per-column crag irregularity,
  sun-kissed crown highlight on the lit half, dark grounding base row. All colours
  ramp/accent-derived, so every colour variant tints them automatically.
- **Craters stay untouched** (Mac's rule): scatter is gated on the crater fields' OWN contribution
  at the member position (skip when |craterField sum| > 0.3) -- nothing in bowls, nothing on rims.
  A root gate, not a slope heuristic.
- **Future-world gates already in**: nothing in the sea (`WATER_LVL`), nothing in molten channels
  (`_riverLava`), slope gate per group (boulders/crystals on flats; debris allowed anywhere).
- FPS: LUNAR ~23 headless with scatter on (baseline 20-27, no cost concern).
- Dials per group for Mac: `cs` (cluster sparsity), `chance`, `nMin/nMax`, `spread`, `sMin/sMax`,
  shape factors + colours in the draw. Sizing/density shipped at a deliberately legible first pass;
  Mac locks by eye. Commit `BTpqHM7f`.

## MORPH: the transforming walker (2026-06-09, Mac's call)

The buggy transforms into a bipedal walking mech (MORPH button, ~0.5s eased transformation with a
squash pulse + dust ring at the crossover; fully reversible).

- **Model (v3, the 1-to-1 transformer)**: `buildWalker(C, pose)` in `rover.js`. Every bot part has
  a DONOR PART on the real buggy: the folded keyframe reproduces the buggy's actual masses at TRUE
  scale (hull sections, belly, roof deck, cab housing, LIDAR dome, side skirts, cargo rack, the
  three rear thrusters, all six wheels with rims/hubs at real positions, glacis headlights) in the
  buggy's own colours; part COLOURS lerp donor -> bot plating per window, and the machine grows
  1.0 -> 1.25x as it rises (folded verified 1-to-1 against the real model by A/B capture -- the
  initial uniform-K scale mismatch was caught in self-review and root-fixed to a lerp).
  Choreography: hull sections stack into the torso -> legs unfold (0.18-0.62) -> wheels MIGRATE
  (front pair -> heels, mid -> hip hubs, rear -> shoulder hubs, each on its own window) -> nose
  sets as the chest core -> side skirts swing up into pauldrons -> arms deploy -> the cab rises
  into the head (LIDAR dome -> brow, hidden slit -> visor) -> antenna locks. Mecha proportions:
  slim core (narrow pelvis, dark waist seam, tapered chest), bulk at the extremities (layered
  pauldrons, oversized forearms + heavy fists, flared shins, two-block feet). LIMBS are ORIENTED
  segments (`obox`) between IK-SOLVED joints (`ik2`, two-bone law-of-cosines; knees bend forward,
  elbows back) that articulate through the gait AND the unfold (joints lerp tucked -> live IK
  pose). ~306 faces rebuilt per frame, no FPS cost. Same face list feeds sprite AND cast shadow.
  NOTE the palette trap: `makePalette` TRANSFORMS preset keys (hull->hullT/hullB, metal->gun/gunD,
  trim->hullD); preset names give undefined face colours and crash the renderer.
- **State/physics**: `buggy.form` (target) eased into `buggy.morph` over ~0.95s; walker mode =
  morph > 0.5. Mechanical SPARKS pop at the shifting seams throughout the morph; lights stay dark
  mid-transformation and only come up when a form locks (morph < 0.08 rover lamps, > 0.92 head/
  chest lamps); posture (pitch/roll damping) blends with morph rather than snapping.
- **Gait feel (v4)**: long deliberate strides (stride 6.2, phase cadence /5.4 -- roughly half the
  step rate, each step covers ground), foot lift 2.9, deep bob, upper body SHEARS into a forward
  lean with pace (z>9 shear, whole upper mass leans as one). Physics carries momentum: ACCEL 290 /
  MAX 72 / FRIC 3.6 (builds in, eases out, no chirp-stops); footfall camera weight scales with
  pace. Arms WORK: swing 3.1 with hands pumping up on the forward swing through IK elbows. READY
  IDLE: feet staggered (lead foot forward), knees loaded by the IK rest bend, fists raised in a
  guard (lead hand higher), slow time-driven breathing sway -- `pose.t` feeds it (surface-view
  passes nowT/1000).
- **Body mechanics (v5, "action figure, not Roblox")**: two point passes bend the whole frame as
  one machine. TORSO TWIST: `hipYaw` (toward the leading leg) blends to a COUNTER-rotated `shYaw`
  up the frame (z 7.5-12.5), easing toward a composed `headYaw` above the neck (the head scans on
  its own at idle). WEIGHT SHIFT: `swayY` moves the upper body over the planted foot each stride;
  slow side-to-side at idle. Joint shaping: footfall bob dips SHARP at each plant (pow 1.5), foot
  lift snaps up + sticks the plant (pow 0.62), hand pump has snap (pow 0.7) with a back-swing
  tuck and a CROSS-BODY pull on the forward swing (follow-through); idle guard fists micro-circle
  with the breath. All gated to the deployed form via `gm`/`rdy` so the fold stays clean. Dials:
  the yaw/sway amplitudes, the pow exponents, the twist blend band.
- **Kinetic morphs + booster jumps (v6)**: transforming above speed 24 turns the change into a
  MOVE -- rising: the rolling buggy LEAPS (vz 16) and assembles mid-air, chest pitched up
  (`morphPitch`, speed-scaled, feeds sprite + shadow); folding: the bot DIVES (vz 9), folds
  nose-down, and lands ROLLING (`rollBoost`: +18% momentum kick on a vehicle-form touchdown).
  JUMP in bot form fires boosters UNDER THE FEET (primary lift, big bloom) and under the
  GAUNTLETS (twin fist jets) -- back thrusters stay cold (Mac's placement, v8). Emitters ride the
  LIVE joints: `walkerPose` export (post-scale foot/fist positions) feeds both the additive flame
  bloom (tapering with vz) and the downward ember jets (feet-weighted 60/40). The body strikes an air
  pose -- knees tucked on the rise, legs REACHING on the descent, arms flared for balance --
  driven by an eased `airAnim` weight + `fall` (clamped -vz/18), gated to the locked bot so the
  fold choreography stays clean. Dials: leap/dive vz, rollout kick, booster taper, tuck/reach
  amplitudes.
- **All joints + input fix (v7)**: MORPH/JUMP buttons fire on POINTERDOWN, not click -- mobile
  browsers do not synthesise click for a second touch while the joystick finger is down (the
  morph-mid-drive case; root-caused and verified by dispatching pointerdown mid-drive). Joints:
  ankles articulate when the legs lock (heel->toe slab pitched -- heel-strike toes-up, toe-off
  heel-high, jump-rise toes pointed, landing flex); fists align along the forearm through the
  wrist; pelvis ROLLS (unweighted hip drops, fading up the torso); head rides the gait on a
  double-time beat. Morph keeps keyed blocks; gait gating zeroes articulation at the lock
  boundary so the handoff is seamless.
- **Zoom (v8.1)**: `ROVER_SCALE` 1.0 -> 1.15, the single coherent dial (sprite + shadow + lamp/
  booster glows all key off it; anchor row unchanged). Buffer headroom verified at the worst
  cases (diagonal folded rover, full-height bot, air-flared fists) -- no 48x42 clipping. Further
  zoom needs a buffer-size bump first.
- **Booster suite + joint hardware (v9)**: the buggy's donor thrusters fold FLAT into the pack as
  vent strips -- the bot's fire is feet + gauntlets ONLY. Directional flame PLUMES (stacked
  falloff columns: white core -> orange -> deep tail, per-frame flicker; soles long, gauntlets
  short), LAUNCH BLAST on liftoff (dust ring + embers + camera hit via `walkerLaunchBlast`),
  RETRO-BURN braking re-fire when falling hard near the ground (vz < -11, height < 16), and
  sole AFTERGLOW after cutoff (`boostHeat` decay 2.0/s). Joint hardware at every pivot (hip /
  shoulder blocks, elbow pads, neck post) rides the live joints and hides inside the hull volume
  when folded (1-to-1 preserved); wheels SPIN through their migration windows (tread `rot`
  param); pauldron layers stagger (inner 0.42-0.74, outer 0.5-0.84). Headless FPS readings this
  session ranged 12-33 (glow-heavy dusk captures lowest); device feel is the gate.
- **Sprint gait (v10)**: a speed-blended `pose.run` weight (clamp((speed-38)/26), gated to the
  locked bot) -- the body drops into a crouch (-0.75 upper, legs IK-bend), lean goes to a full
  attack angle (0.8 -> 2.7), strides stretch (+2.4) with higher lift, cadence slows per distance
  (divisor 5.4 -> 6.7), counter-rotation +45%, arms drive (+2.0 swing, fists carried +1.3 high),
  footfalls plant harder. All amplitudes are dials.
- **Legs rebuilt (v11, Mac: "do better, perfect")**: ROOT issue found -- leg segments (8.2 total)
  barely exceeded hip height (8.0), geometrically forcing near-straight knees; gait shaping could
  never fix it. Segments now 4.8+4.5 (9.3 reach vs 8.0 stand) = PERMANENT ~45deg loaded flexion in
  every pose. Hips 1.8 -> 2.2, feet 2.7 -> 3.0 (daylight between the legs from the front), hip
  hubs outboard 2.95, knee plates enlarged, shins flared 2.0/2.65. Dials: segment lengths (bend
  depth), hip/foot spacing, plate sizes.
- **Pinned feet (v12, Mac: "sliding instead of planting")**: the slide was a physics violation --
  the cosine stride + slow cadence dragged the ground under planted feet. Fixed structurally:
  RECTIFIED GAIT (stance 62% sweeps the foot back LINEARLY, swing returns fast with a pow-lift
  arc; ankle pitch re-keyed to the cycle) + CADENCE LOCK in surface-view (phase rate DERIVED from
  stride: D = halfStride/(SFRAC*PI)) makes the planted foot's world position stationary BY
  CONSTRUCTION at any speed. Numerically proven: 0.0000 drift over 373 stance frames. The feel
  dial is now halfStride (4.4 walk +1.6 sprint): bigger = longer steps + slower cadence, slide
  impossible at any setting. SFRAC + Shalf constants are mirrored between rover.js and
  surface-view -- keep them in sync.
- **Stride feel + auto-jump (v13)**: half-stride 4.4 -> 5.3, stance fraction 0.62 -> 0.52 (more
  flight, bounding lope) = footfalls at walk 4.23 -> 2.94/s, feet still pinned (re-proven 0.0000
  drift). Arms trail the legs 0.26 rad, pump pow 0.85, cross-body 0.15. AUTO-JUMP: walker at
  speed > 22 probes 12 units ahead along heading; drop > 7 fires doJump() (booster hop across
  deep sections; natural cooldown via air state). Constants Shalf/SFRAC mirrored rover.js <->
  surface-view: keep in sync.
- **Bounding run (v14, Mac's design)**: the sprint is a chain of booster-assisted jump-strides.
  SFRAC is run-dependent (0.52 - 0.14*run; flight 48% -> 62% of the cycle), the stride arc grows
  into a ballistic hop (bob +140%, exponent 1.5 -> 1.0), swing lift +1.7, and the foot boosters
  fire MINIMAL puffs (45% of jump fire) through each bound's dual-flight window (both legs in
  swing -- computed in the lamp block, mirroring the SFRAC formula). The cadence lock mirrors the
  run-dependent SFRAC; pinning proven 0.0000 drift at run 0/0.5/1. Walk -> bound is fully
  speed-blended. THREE mirrored constants now live in both files: Shalf, SFRAC formula, run
  threshold (38/26) -- keep in sync.
- **Gesture controls + arcade drive (v15)**: run booster puffs REMOVED (bound animations stay).
  Bot drive is ARCADE: ACCEL 560 / FRIC 7.0 (stop ~330ms from max). JUMP + MORPH buttons removed;
  jumping is auto-only (deep-drop probe), MORPH = swipe down (fast flick < 300ms, dy > 55,
  |dy| > 1.8|dx|, touch or mouse) via doMorph(). Multi-touch fixed: first finger owns the stick,
  only its end releases it (second-finger swipe mid-drive works). window.__jumps now increments
  inside doJump(). PROCESS NOTE: after `git pull --rebase --autostash`, CHECK FOR CONFLICT
  MARKERS before editing -- a stale autostash replayed old constants into both files this
  session; resolved keeping upstream, stash dropped.
- **Strong arms + hardened auto-jump + audit (v16)**: arm carriage tightened (trail 0.12, swing
  2.7 compact, pump pow 0.65, fists at 7.8 on bent elbows, cross-body 0.07, guard micro-motion
  -45%, upper arm 1.2/1.45). Auto-jump probes along VELOCITY (not eased heading) at 3
  speed-scaled distances (8 + speed*0.1 x 0.6/1.0/1.45), deepest sample decides -- 10/10 live
  random-approach triggers. Audit: no removed-feature leftovers, mirror constants verified,
  retro units consistent, 480-pose matrix clean, 0 errors.
- **SHIP integration (v17, "swipe up = the air vehicle")**: the parallel session's third Morpher
  form (buildShip/shipPose, commit 1df3343) wired into surface-view, adopting the morpher
  editor's patterns verbatim. FORM LADDER: swipe UP = ship (bot routes THROUGH the buggy via
  `morphRoute`, firing when both axes < 0.005); swipe DOWN = ship folds to buggy (at altitude:
  air=true, gravity + landing/retro catch it), ground = buggy<->bot toggle. Dual axes: `morphS`
  eases at the same 0.95 beat with the same sparks/crossover burst. Render priority mirror:
  mS>0.03 ship > m>0.03 walker > rover. FLIGHT mirrors the editor bench: hover 2.6+min(3.4,
  speed*0.07) + bob sin(t*2.1)*0.22, waterline floor over seas, gear by taxi speed 8, thrust
  speed/70, bank from turn rate (clamp 0.34), ACCEL 430/MAX 235/FRIC 1.4. Gates while the ship
  axis is up: water/lava contact, crest launch, tire tracks (morphS<0.05), ground lamps
  (morphS>0.08 -> dark). Exhaust = the house flame stack laid aft from shipPose.nozzles +
  red/green wingtip navs. Verified: 5/5 integration tests, 46 FPS, 0 errors. MIRRORS now span
  THREE consumers (surface-view, morpher-editor, ship session): grep all before touching the
  pose contracts, 0.03/0.5 thresholds, or flight formulas. test:fast's 2 inventory-items fails
  are pre-existing (parallel weapons work in flight).
- **HB tuning kit**: 8 dials (AIM+auto, rear fwd/height, fore dist/drop, crouch depth, lean,
  KICK = rec+rock+lunge as one) -> ST.hbForeD/hbForeDrop/hbCrouchK/hbLean/hbKick + aimHold.
  COPY emits aimHold. Defaults = current; fore dials clamp via the IK stretch cap.
- **the enemy workbench prototype (deleted)**: enemy workbench shipped (enemy-workbench.js parametric bodies + the editor
  shell; kinds orbiter/shooter/hopper; see the enemy workbench (deleted; see abandoned-explorations)). Next: Mac tunes kinds, COPY
  values bake into its kind presets, surface combat adopts its body builder over the bench dummies.
- **Booster attacks on the bench**: editor consumes atkLift (sprite raise, shadow planted +
  sliding) + atkBoost (feet flame jets, fist vent past 0.8 burn) + launch dust + landing
  shock ring (lift edge-detect). Game parity; tracks untouched. Next refinement candidates:
  grounded-string impact feel, descent plume angling, apex hang-time read.
- **COMPREHENSIVE AUDIT (2026-06-11)**: 139-build geometry matrix clean (0.9 ms/build);
  HB span + blade length rigid across all envelopes; MAC LOCK parity exact; editor<->model
  contract closure perfect (no orphans either direction); ship morph smooth. FIXED: HB
  reach clamp (left fore-grip hit 7.108 vs 6.34 at dynamic extremes; clamp at consumption,
  tuned holds byte-identical). DOCUMENTED, not touched: sword authored carry-past 6.48
  (intentional spline law). The m~0.845 pop was MISATTRIBUTED to wheels; index probes proved
  it was the FIST's keyed-block -> wrist-obox snap at the wArms 0.999 gate -- FIXED by a
  continuous blended fist (swivels into the wrist over the window's last 3%; deployed form
  byte-identical; worst fine-step delta 5.02 -> 0.57).
- **HB gait weld**: HB.rear gains bob x 0.85 + stride sway (cos ph x gm x (0.35+0.3 runW));
  fore derives from rear so the gun + both grips translate rigidly (span 12.376 const across
  gait). The twist pass already covered all faces. Symptom was the world-static cannon.
- **MAC'S STANCE LOCK (2026-06-11)**: full COPY values baked (MAC_STANCE_LOCK in rover.js +
  editor opens at the lock). restTwist/carrySway locked OFF. Do not re-tune without Mac's
  explicit direction.
- **HB arm control (complete)**: hbRearY/hbForeY lateral dials (both grips now full XYZ) +
  hbElbR/hbElbL elbow-pole flare (empirical-pole blend via ik2Pole; dial 0 = legacy ik2,
  first wired ik2Pole consumer). Per-dial real-UI verification is the standard.
- **Editor orbit + pinch**: 1-finger drag = heading (0.45 deg/px), 2-finger pinch = zoom
  (clamp 2-7), sliders/labels sync; complements the combat stick via the st.combat gate.
  touch-action none on the stage; setPointerCapture guarded for synthetic pointers.
- **HB carry presets**: ST.hbBore/hbRearX/hbRearZ trims + st.aimHold pin; LOW READY /
  LEVELED / PATROL / HIP BRACE buttons (reach-audited 5.4-6.05) + HB BORE TRIM slider.
  Awaiting Mac's pick to lock defaults.
- **Idle carry presets**: ON-GUARD / SHOULDER REST / LOW GUARD / HIGH PORT buttons apply
  complete holds (pitch/yaw/hand/twist/sway, reach-verified) + sync all sliders. Awaiting
  Mac's pick (or COPY values) to lock as the default.
- **Sword idle dials**: rest twist was hardcoded -0.3 atop MAC'S LOCKED carry (pitch 68/yaw
  30) -- now ST.restTwist (STANCE slider, default -0.3) + ST.carrySway (conical tip drift,
  figure-8 ~9s, x rdy, dead in swings; default 1). Locked carry numbers untouched. Awaiting
  Mac's COPY STANCE values to bake new defaults.
- **Greatsword wield pass (A+B+C+D)**: forged otaper blade to a true point, armour-metal
  flats + bevel catch-lines; plasma wraps the tip + dim back seam (no dead angle); Rodrigues
  TWIST about the blade axis at the grip (carry -0.3, windup flatter, strike edge-leading
  +0.62 x lunge; tip/base exports axis-invariant); strike flare x1.16 off the glow key.
  Dials: twist gains, flare ceiling, bevel/seam dims.
- **Stance fix + pad rotation**: p.stance was gated behind st.weapon (dials dead on the
  unarmed bot) -- now unconditional in posePayload. Pads PIVOT about the shoulder
  (padPivot point pass at (0.2, 13.0+bob), angle from swing/coil/brace x padRide) instead of
  translating; inner mount stays fixed as the socket. Downstream z-graded torso twist adds
  ~1% shear on rotated points (invisible, documented). LESSON: verify dials through the real
  UI in the user's exact flow (unarmed bot), and READ the verification captures.
- **Shoulder drive + STANCE panel**: pauldrons ride the arms (padDrive per side: swing x0.16,
  pump x0.15, greatsword coil lift x0.85, HB brace; x padRide gain). pose.stance contract
  (optional, defaults = current): idleX/idleZ (x 1-rdy), spread, guardX/guardZ/lead (x rdy),
  crouch (bob), padRide. Editor STANCE panel: 8 sliders + COPY STANCE TUNING. Proof: exactly
  36 faces shift with the drive.
- **HEAVY BOLT redesign (giant cannon)**: ~13.5-unit gun -- recoil RAM (telescopes with the
  shot), chest-class faceted receiver + vents, left-flank drum, top rail + 1.4-throw bolt,
  rear optic, ribbed jacketed bore to 9.6, under-barrel fore grip, flaring brake; muzzle at
  11.1. Stance: aim crouch -0.55 via hbAimPre in bob, carry back-lean / aim fore-brace via
  HB.bodyPitch trim, rec 0.8, rock x1.5, lunge x1.25 (scaled at HB sampling -- GUN_TRACKS
  untouched). Grips inside the planar-IK reach budget. Editor review at heading 355, zoom 10.
- **Angular torso/shoulders (Mac: complex angular patterns)**: chest = 5-piece faceted
  composition (keel + 2 angled pectoral plates + collar crest + waist wedge); pauldrons =
  layered armor (pad + steep cap plate + canted blue edge blade). Cap plates tightened after
  front-silhouette review (inboard + lowered). Donors: skirt/fore-hull slivers; facets emerge
  through the unfold via partT insets. Dials: every inset array per facet.
- **FRAME DETAIL arc (Mac's full-control mandate)**: de-box primitives -- walker: tbox2
  (two-ended z-taper), otaper (tapered IK-joint segments), partT (deploys INTO its sculpt:
  folded = pure box, insets scale with the window -- the unfold shapes the part); ship: xtaper
  + partX (x-axis). WALKER sculpt: V-chest (broad crown, waist hard in), narrowing pelvis,
  muscle thighs, GREAVE shins (ankle flare), deltoid arms, BELLED gauntlets, tapered helm,
  angled pauldrons, toe-tapered feet. SHIP sculpt: pointed PROW (nose to 13.6), boat-tailed
  aft, FRUSTUM bell (throat + expanding lip), thin-tipped swept fins. IK ADDITIONS (additive,
  weapons session untouched): ik2Pole (pole-vector 3D two-bone -- elbows flare through wide
  swings), limbFrame (orientation frame with twist: pronation/supination), walkerPose.fistFrames
  (live wrist frames). All windows/weights/anchors stable; audits clean across gait, morph,
  ship matrices.
- **Camera v27 (3 zoom views + step shake)**: ZV eased per form (ship 1.0 / buggy 1.25 / bot
  1.45, dt*2.5) at the PROJECTION level: projX/projY deltas, terrain RS/ZV + CTs/HS*ZV +
  range/ZV, liftPx, composite sx2/sy2, shadow scale, SCl/SCb, dust r, ribbon w + spawn
  inversion. Bot steps add slight horizontal camShX shake (amp 0.55+0.55run, decay dt*9) fed
  to projX and the terrain x-map. NOTE for new draw code: any world->screen site must consume
  ZV (and camShX if x-mapped) or it will detach under zoom.
- **Ship v27 (burn ribbon continuous at speed)**: the ribbon wrote one point per frame at the
  bell and rendered every-3rd-point additive bloom, so the on-screen bloom spacing grew with speed
  (and with frame time) and the streak broke into separated blobs at high speed. The write now
  fills between the last bell and this one with interpolated points a fixed WORLD distance apart
  (2.5u), so the bloom spacing stays constant and the streak reads continuous at any speed; the
  point cap rose to 160 so the age fade (not the cap) governs length. Verified flying the
  `prototypes/surface-flight` harness at speed.
- **Ship v26 (glued burn / decoupled flight / no hitch)**: ribbon spawn moved to the RENDER
  pass (lampPos + shipTilt rotation about the sprite center + exact world inversion); lamp pose
  now mirrors the sprite pose (was missing ship attitude -- all emitters drifted in flight).
  TWO camZ trackers were fighting (pre-existing dt*5 ground-follow at motion-feel block vs v23
  flight tracker) -- unified, form-aware. flightFloor glides (up dt*2.6 / down dt*0.8); slope
  tPitch/tRoll target 0 in flight. Tilt-buffer composite rewritten with exact pad margins
  (old correction popped ~7px at bank engage). HAZARD: anyone adding a camZ update must check
  for the existing tracker first.
- **Ship v25 (device notes)**: pitch -0.05 (was -0.17, tipped forward), bank sign negated at
  SOURCE (inverted on device; all consumers flip together), screen tilt 0.22 (subtle), ribbon
  spawn scaled by ROVER_SCALE + 0.88x depth (was raw model coords -- disconnected from the
  bell). Dials: pitch trim, tilt factor, bank gain/clamp, ribbon width/life.
- **Ship v24 (Mac's precise spec: flair + whole-ship tilt)**: static flame cone/glow decal
  DELETED -- the burn is the ribbon (fresh width 3.0+2.0t); lamp block = pilot light + navs
  only. Whole-sprite screen rotation into turns: tiltBuf (66px) pre-rotates roverBuf by
  bankS*0.6 before depthClipDraw; compounds the 3D roll. NOTE: the weapons rework (30ca9a6
  line) had dropped shipPitch/shipRoll from the sprite pose -- tilt was fully disconnected on
  main; rewired. When parallel commits touch the sprite-pose call, re-check the ship attitude
  terms survive.
- **Ship v23 (PLAYTESTED -- the camera was the bug)**: camZ was boot-set once; at flight
  altitude the (z - camZ) projection term pinned the ship to the top screen edge (look-ahead
  vy*0.35 compounded it). FIX: camZ tracks -- ground under the vehicle when driving (jumps keep
  their arc), the ship itself when flying (dt*2.4); flight lookK 0.22. METHODOLOGY: feel work
  is verified by RECORDED PLAY SESSIONS through the real joystick, watched as frame strips --
  asserted numbers passed twice while the ship was literally offscreen. Playtest, then ship.
- **Ship v22 (tilt WORKS + trail redesigned)**: bank = saturating gain on stick-direction
  (latDir * 3.2, clamp 0.6, deadband 0.06) -- numeric trace proved heading chases the stick in
  ~0.3s so NO proportional signal can exceed ~0.25 in real play; saturation is the arcade
  answer. Verified through REAL touch events (held 30px thumb drag, 2s turn): straight 0.00,
  turn 0.60 sustained. METHODOLOGY RULE: feel verification goes through real input events
  (touchstart/touchmove), never pinned state or direct joy writes. TRAIL: `jetTrail`
  world-anchored ribbon (main-bell positions, 110 cap, solid white->orange->smoke quads + bloom
  on the fresh half, ~0.7-1s life) drawn just before the sprite -- curves through banks.
- **Ship v21 (tilt + booster rework, Mac: "no flight tilt / booster is ass")**: ROOT CAUSES --
  banking keyed on turn rate (near zero under a real thumb); now keys on STEERING INPUT
  (lateral stick vs heading, 0.5 rad full stick, live 0.44) + small rate term. Pitch: -0.17
  nose-down with thrust + climbS tracker (nose-up on liftoff). Booster rebuilt: 3-step bell
  (housing/throat/flared lip) + thrust-heated rim ring + slimmed outboards; flame = 5-step
  SOLID CONE (bulge + taper off a white heart, afterburner pulse, 1.5x main) + idle pilot
  light at hover. Pinned A/B/C tilt frames prove the read. LESSON: synthetic-input tests can
  validate signals real play never produces -- measure with REAL input ranges.
- **Ship v20 (wing trim / anhedral / main booster + flight-leak seal)**: outer wing = two
  segments stepping DOWN (anhedral); trailing-edge ELEVONS deflect with bank (pose.bank,
  optional field -- surface-view feeds bankS; editor unaffected); center nozzle = MAIN booster
  (bigger bell + shroud ring, exhaust 1.35x). LEAK SEAL: drive dust + spin kick gated
  morphS<0.05, slope physics gated !shipLock, morph sparks/ring spawn at vehicle height
  (flight is NOT buggy.air -- every !air gate needed a shipLock review; that class of bug is
  now swept). Audits: 60-pose ship matrix, walker regression, 3-consumer mirrors, live zero
  ground-dust in cruise, FRIC-only speed signature, full ladder PASS, 53 FPS, 0 errors.
- **Ship design pass (v18 + v19)**: flight ceiling raised TWICE -- final: 30 + min(45,
  speed*0.28) (~30 idle, ~75 cruise; 20 units read as barely a ship-length after projection).
  Jets gained SOLID pixel-flame cores (4 opaque stepped quads under the additive bloom; pure
  additive gradients are see-through in daylight). Tail/brake glows gained the missing lampLock factor (the
  "back lights" -- they leaked on the ship AND mid-morph). buildShip connections: wing BRIDGE
  panel (the outer panel had zero x-overlap with the inner -- a floating wing), nacelle pylons,
  belt-blue leading-edge strake, MAKO chine stripes on the waist (donors hidden in the buggy,
  same windows -- the editor inherits them). Banking clamp 0.55 / gain 0.30. Exhaust v2:
  thrust-stretched 5-glow stack (x2.6 at full burn) + aft ember trail at speed. Dials: hover
  formula, bank clamp/gain, stretch factor, trail rate.
- **Paint (v4)**: deployed plating wears the buggy's actual scheme -- white MAKO armour on the
  chest + pauldron slabs, blue belt at the pelvis, narrow blue chest core framed by white; all
  still donor-lerped through the windows. KNOWN READ: front-on at noon the shared sprite light
  ramp darkens vertical faces exactly as it darkens the buggy's flanks; if Mac wants the bot
  brighter overall the dial is the band floor in `renderRoverSprite` (affects both forms) or more
  top-facing white panel area. Deliberately left for Mac's eye.
  Slower but surer-footed: MAX 62 (vs 150), FRIC 5.4 (snappy stops, no drift), ACCEL 330, slope
  pull at 35%, planted over crests (no auto-launch; manual JUMP hops). Buoyancy unchanged: it wades.
- **Footfalls**: walk phase advances with distance; each sin-crossing footfall plants an
  alternating heel-toe FOOTPRINT (`fp` track points -- ribbons + tread ticks skip them, a dab pass
  draws them), puffs dust, and lands a small camera weight tick.
- **Lamps**: head visor pair + chest lamps in walker form; red tail/brake lamps are rover-only.
- Dials for Mac: walker MAX/FRIC/ACCEL, stride length + lift in `buildWalker`, gait rate (3.1
  divisor), morph duration (0.95), per-part unfold windows, mech scale K, lamp positions. Commit `yYYcr0Te`.

## Rover rendering systems (general, shipped alongside this arc)

These are not per-world features but the rendering machinery the detailed surfaces lean on;
they emerged while building the LUNAR detail and apply on every world.

- **Height-based depth occlusion** (`a768c3d`). `renderTerrain` writes `depthBuf` (world relY)
  AND `heightBuf` (world z) per terrain pixel. `occluded(sx, sy, relY, baseH)` hides an element
  only where terrain is nearer (`depthBuf > relY+1.5`) AND higher than the element's base
  (`heightBuf > baseH + HOCC`, `HOCC=4`). `depthClipDraw(buf,...,relY,baseH)` blits the rover /
  its shadow, clearing each column from the crest of any nearer+higher terrain down. Used by the
  rover, shadow, dust, tracks, and lamp glows so the whole stack hides behind a rim together.
  Gating on world HEIGHT (not screen depth) is what separates real rims from gentle undulations
  -- the fix for the flicker/sinking chase (see Dashboard 2026-06-07). `depthClipDraw`'s crest
  is **bilinear** (`8c29a74`): the sub-row-interpolated crest is scanned once per terrain column,
  then horizontally lerped per buffer column, so the clip edge slides smoothly on both axes
  instead of snapping in 3px terrain cells -- the fix for popping on a crater's near (south) wall.
  Occlusion ONSET is a smoothstep ramp over a height band (`baseH+1.5 .. +11`, `4b293a5`) rather
  than a hard `+HOCC` gate, so it fades in with rim height instead of snapping at the rim/ground
  edge. The booster flame is occluded the same way (rendered to a buffer, additive
  `depthClipDraw`, keyed to `buggy.z`, `bc01543`).
- **Raycast headlights** (`091411e`, beam look `f5c1ee6`). The beam marches from the glacis
  lamps along their forward+down direction (`beamDown=0.14`, eased by clamped+damped chassis
  pitch) until `lampWorldH - dzSlope*d <= elevAt(ahead)` -- the hit distance is the throw
  `reach`, eased into the module-level `beamReach` for a smooth sweep, bounded by `MAXR`. So the
  beam loses range against a wall/uphill (pools on it), runs out downhill, and reaches further
  from height on a jump (`lampWorldH = z+3.5`). Drawn as a soft penumbra cone + brighter inner
  cone + a hot ground pool that lands where the beam hits and tightens when blocked.
- **Beam-lit dust** (`848b868`). A forward/lateral cone test on `beamReach` in the dust loop
  adds a warm additive glow to motes inside the throw -- brightest at the cone centre, near the
  rover, low to the ground.

## Performance

- **Terrain baseline resolution RS 3 -> 2 (2026-06-09, Mac: "too pixelated")**: the voxel pass now
  renders at half res instead of third res -- visibly smoother rims/ridges (before/after gallery in
  `public/visual-changes/planet-surface-detailing/terrain-resolution/`). ~2.25x column cost; the
  adaptive quality controller is unchanged and still steps weak devices to RS 3..5 under sustained
  load, so the floor behaviour is identical. Headless FPS after: LUNAR ~18, VERDANT ~17 (headless
  numbers are noisy and GPU-unrepresentative; Mac's device feel is the real gate).

Profiled 2026-06-07: terrain rendering (the voxel walk) is ~90% of the frame (day ~28ms / night
~40ms headless; everything else -- rover, dust, occlusion, headlights -- combined ~4ms). The walk
calls `elevAt` (3-octave fbm + `craterField` + `megaCraterField`) several times per visible
column-step plus 3x in the sun-shadow march, so the master lever is terrain resolution `RS`
(cost ~1/RS^2). `RS` is now ADAPTIVE (`9d01d63`): pinned at the tuned baseline `RS_BASE=3` on
capable hardware, stepping coarser (up to 5) only under sustained <~42fps and returning when there
is headroom -- graceful degradation for weak devices and future heavier surface load, look
unchanged on a device that holds 60. Controller: smoothed wall-clock interval (`dtEMA > 24` ->
coarsen) + smoothed non-vsync-capped `render()` cost (`renderEMA < 7` -> recover), wide dead band
+ 90-frame cooldown + 2s settle. Open opportunity (look-coupled, needs an eyes-on pass): night
terrain is heavier than day because the sun-shadow march runs with the sun below the horizon,
where it also darkens the night -- skipping it needs the night ambient retuned.

## Open / next

- All rover surface TYPES are detailed AND LOCKED (rocky / ice / scorched / temperate). ALIEN
  (non-canon stub) and METHANE ICE (palette-only ICE duplicate) were removed from `PLANETS`
  2026-06-09; METHANE's palette lives on as an ICE colour variant.
- COLOUR-VARIANT pass is live (see "Colour variants"): the shipped palettes are starting points for
  Mac to tune/lock by eye, and more variants can be authored per surface. Each variant already
  carries a flora palette for the later flora pass.
- Deeper per-surface procedural DETAIL (beyond colour) across all worlds remains a LATER pass on
  Mac's timeline.
- SCORCHED follow-ups if ever revisited: river lava reads brightest where the channel curves toward
  or away (dead-on across a near levee still partly hides the surface, the tradeoff for "deep"); the
  gravity sliders Mac is adding will own the drive-over crossing feel; an FPS pass on the river
  sampling is possible (the contour adds noise taps, ~21fps headless, on par with BARREN); the lava
  bank spill is still hardcoded warm (parameterise off `lavaHot` for non-orange variants). Survival
  hooks (heat damage near lava, eruptions, resource nodes near danger) remain DEFERRED.
