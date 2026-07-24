# Surface Loop (Stargrim)

**Status:** DESIGN, started 2026-06-02. What the player DOES on a world's surface
— the moment-to-moment loop the rest of the game feeds into. This is the spine
named CANON in the synopsis: _"stranded on a dead world, scavenge a way to the
stars."_ Pairs with [[Surface Survival]] (the exposure pressure this loop runs
against) and feeds [[Ships]] / [[Starfarers]].

> **Under revision (2026-06-13):** this loop was designed for an ON-FOOT surface.
> That scene (`surfaceScene.js`) has since been **DELETED**; the surface is now the
> **morph traversal** (drive / mech / fly — see [[Surface Integration Arc]]). The
> intent below (scavenge → survive exposure → extract) is kept for reference, but how
> it re-grounds on the morph is open — treat the on-foot specifics (walk line,
> doorway-pan interiors) as historical, not current.

**Mostly not built** — the loop below — mining, loot-to-extract, interiors — is the
spec to build, now against the morph surface rather than the deleted on-foot scene.

---

## The loop (CANON)

**Land → mine materials + find loot → survive (exposure + threats) → extract
alive.** Extraction-lite: getting the haul out matters — dying or cooking on the
surface costs what you were carrying. The three pressures:

- **Reward:** mineable materials + loot from **openable containers** (downed
  morphs, chests, caches — not bare ground pickups). Opening a container is the
  loot moment and carries its own sound; the item entering inventory reuses UI
  sounds (see [[Sound]]).
- **Cost:** exposure (the [[Surface Survival]] drain) ticking the whole time,
  plus threats (wild creatures, enemies).
- **The out:** extract — get back to the ship with the haul before you die.

Exposure is what makes leaving a _decision_ instead of a formality: stay longer =
more haul = more risk of not making it back.

---

## Arrival: descending in the ship from orbit (LOCKED 2026-06-18)

You enter a surface by **dropping in from orbit and flying the ship down through
the atmosphere onto the ground**. The spawn IS a descent, in the ship, not a parked
buggy. The space-side launch (the pod firing from the ship, the flash) is the
[[Warp & Travel]] descent transition; this is the surface side.

**It is the surface scene's own flight, entered high.** The oblique 2.5D surface
projection already flies the morpher in ship form at altitude with the camera
following it (the `flightFloor`/`hoverZ`/`shipLock` flight, landing-assist, retro).
The arrival is that system started from a high drop. `createSurface(biome, variant,
arrival=true)` (the default now, so every landing spawns via the ship) seeds ship
form at `ARRIVAL_ALT` (620) above the floor. It is **one continuous descending glide** over
`ARRIVAL_GLIDE` (5.5s): the ship enters from offscreen, the camera picks it up as it reaches
frame centre, and it KEEPS FLYING FORWARD while it descends, the forward speed decaying to
zero by touchdown so it hands to live flight without a stop, ending in ship form under player
control. There is no pause at a column and no vertical drop. The camera follows the glide
down, so the ground rises into frame: the atmosphere is the surface seen from ship height,
not a separate render.

**Atmosphere (clouds):** a layered, biome-tinted, cel-shaded cloud system (`const CLOUD`
tuning, two layers). Textures are pre-baked per-world (`buildCloudTex` shades value-noise
into chunky cel clouds, `tintCloudTex` skies them by altitude), seeded per-world
(`cloudSeed`), built lazily on the first arrival frame, and rebuilt on each new surface.
The ship always draws OVER the deck (clouds render before the morph). **Moons are airless:
no atmosphere** (`arrivalAtmo` false for the LUNAR biome, which maps only from `moon`
bodies in `CELESTIAL_TO_BIOME`), so a moon arrival is a bare descent onto the craters.

The two decks behave differently:
- The **high deck** (`topAlt` 560) and the whiteout veil are **arrival-only**: socked-in
  at the drop, parting as the ship falls past. Drawn as finite edge-faded patches through
  the oblique projection, so a deck slides off as you pass its altitude (the punch-through).
- The **low deck** (`botAlt` 70) is the **persistent cruise deck**: it stays through normal
  surface flight, not just the arrival. While arriving it is the same finite patch. In open
  flight it is drawn as an **infinite tiled field** (a seamless tileable texture, built by
  `buildCloudTex(seed, true)` with wrapping noise and no border fade, drawn as a repeating
  pattern) that fills the view and **parallaxes with camera movement like the surface**,
  never running off-screen however far you fly. It fades to clear at idle altitude (you
  settle below it) and fades back in as you climb into it by flying fast. Being an infinite
  affine field it is full immersion: broken cloud across the whole view with no horizon line.
  As distant atmosphere the deck **ignores `camVert`** (the speed rumble / landing bob) so it
  holds steady instead of bobbing with the ship, and its screen origin is **snapped to whole
  pixels** so the nearest-neighbour (pixelArt) tiling does not shimmer as it scrolls. Its
  altitude reference is the **eased flight floor** (`camZ - buggy.flightFloor`), not the raw
  terrain under the camera (`elevAt`): the terrain height jumps as you fly over ridges/cliffs,
  which lurched the deck (the terrain render uses smooth `camZ`, so only the clouds jumped),
  whereas the flight floor glides, so the deck keeps a steady altitude over varied relief.

**The glide:** `startArrival` captures the spawn, anchors the camera on it, and places the
ship about 1.1 view-widths offscreen-left at `ARRIVAL_ALT`, already banked
(`ARRIVAL_ENTRY_BANK` 0.72) and already moving (`buggy.vx = ARRIVAL_SPEED`, 240 u/s). Each
frame the arrival flies it forward (`buggy.x += spd*dt`) with `spd` decaying via smootherstep
(`ARRIVAL_SPEED * (1 - smootherstep(g))`, full on the run-in, 0 by touchdown) while the hover
altitude eases down the same curve, so the ship glides a continuous diagonal into the world.
The camera holds on the spawn until the ship reaches frame centre (`buggy.x >= arrivalColX`),
then follows it through the rest of the descent, so it enters from the edge and is tracked as
it flies forward and down. The bank levels off into the straight glide over the first 40% of
the arrival. The two knobs are `ARRIVAL_SPEED` (forward speed, hence how far it travels) and
`ARRIVAL_GLIDE` (total duration). The offscreen distance scales with the view width (so it
clears any screen size); the entry bank shares the steering weave's sign convention (lateral
motion into the roll). It comes from the left and flies right by default; negate the
offscreen-offset sign and the bank sign to mirror it.

**Morph-aware fade:** the deck fades with the morph transition (`morphS`) so switching
between the ship and a ground form eases the clouds out and in instead of snapping at the
form threshold.

**No control during the descent:** player input is locked while arriving. The launch
module freezes input, and the surface scene gates its pointer handlers and the morph
flick on `isArriving()` (exported from `surfaceWorld`) so a stray flick cannot morph
the ship out of ship form mid-drop. The amber surface HUD is held back through the
descent and fades in once down.

Code: `src/space/surfaceWorld.js` (`startArrival`, the continuous-glide arrival branch in
`updateMorph`, the bank target in the steering block, the position-based camera-follow gate,
`buildCloudTex`, `buildArrivalClouds`, `renderArrivalAtmo`, the tileable noise
`vnoiseT`/`fbmT`, `isArriving`) and
`src/space/surfaceScene.js` (the HUD fade and input gate). Distinct from the **New-game
start** below (waking sheltered in a moon interior), which is a separate onboarding spawn.

As-built notes (2026-06-18 audit): cloud parallax is the per-layer `L.par` (1.3 near, 0.55
far) set in `buildArrivalClouds` (a stray unused `CLOUD.parallax` key was removed in the
audit). The cruise field assumes the `i=0` layer sits at `botAlt` and only it gets the tiled
textures,
which holds for `CLOUD.layers >= 2` (locked at 2). Per-frame cloud cost is GPU blits (the
cruise field is one full-screen pattern fill, less than the arrival's two drawImages); the
only real cost is the one-time per-world texture build, masked under the arrival flash.

The arrival, the cloud deck, and ship flight are exercised headless via the
`prototypes/surface-flight` harness, which boots the real `surfaceWorld` into the arrival and
then free ship flight; `window.__fly.joy` drives it and `window.__fly.dbg()` reads it, backed
by a read-only `flightDebug()` export. It is how the cloud-anchor (deck no longer lurches over
terrain), deck-bob, and burn-ribbon-at-speed fixes were each verified frame-by-frame.

---

## Exit: TAKE OFF back to orbit (BUILT 2026-06-18, slices 1 + 2)

In ship flight a second swipe-up arms a **TAKE OFF confirm** modal (centered amber panel,
CANCEL / CONFIRM, fades in). CONFIRM begins the surface exit, which is the **inverse of the
arrival**. From hover the ship powers up, pitches nose-up, climbs from ~30 to `ARRIVAL_ALT`
(620) over `EXIT_DUR` (2.6 s, smootherstep) and accelerates forward to `ARRIVAL_SPEED` (240)
out to the right. The camera holds X (frozen) so the ship flies out the right edge while camZ
keeps following the climb: it lags the fast ascent, so the ship rises up the frame, the ground
falls away, and the cloud deck reappears (the descent's right-and-down glide replayed as a
right-and-up climb-out). When the ascent completes the scene hands back to the vessel / orbit
scene via `requestTransition({to:'flight', location, effect:'fade'})`, carrying the landed
`location` so the vessel re-parks at the body.

Surface side lives in `surfaceWorld.js`: the `exitT` timer, the ascent branch (sibling of the
arrival glide), the `canTakeOff()` / `isExiting()` / `startSurfaceExit()` getters, and the cam-X
freeze during the exit. The modal is `surfaceHud.renderExitConfirm` (returns the CONFIRM /
CANCEL hit rects in buffer space). Wiring + the transition are in `surfaceScene`: the up-swipe
arms the modal, tap routing runs CONFIRM / dismiss, the `isExiting()` falling edge fires the
transition, and input + the HUD are held through the ascent (like the arrival). Verified in
`surface-flight.html` (`window.__fly.exit()` triggers the ascent; trace + altitude-keyed frames).

**Slice 2 -- the pod-return cinematic (BUILT 2026-06-18).** The plain `'fade'` handoff is replaced
by an `'ascent'` transition (`src/space/ascentTransition.js`), the inverse of `descentTransition`'s
pod-fire. Phase 1 (BLAST, 0.32 s): the surface exit frame flares white as the ship blasts to orbit.
Phase 2 (RETURN, 0.62 s): the vessel frame is revealed and the morpher pod streaks from the body
back up to the parked mothership and docks (decelerating into the dock, a flaming trail behind),
the blast flash fading off. The flash masks the surface->vessel swap. Wired additively in
`Runtime.js`: an `'ascent'` effect snapshots the surface frame for the blast, mounts the vessel
scene, then reads its `landContext` -- the mothership (`shipStart`) and body (`target`) screen
positions, the descent's endpoints reversed -- for the pod path, and drives the module (its own
`_ascentModule` state + gates, mirroring `_descentModule`; descent/warp/fade untouched). The vessel
scene already parks orbiting the landed `bodyId` on re-entry (its `enter` names this TAKE OFF
round-trip), so the dock + body positions are valid. The take-off carries the **full**
`game.location` (not just `systemSeed`/`bodyId`) so `galaxySeed` survives -- without it a core-system
body re-rendered as a plain star system on return. The cinematic can't be headless-tested (the full
runtime does not boot headless); it was verified standalone (both phases) + by reading the wiring.

The return is **planet-centred**: the take-off carries a `fromSurface` tag, and the vessel scene,
on re-parking orbit at that body, pans the camera onto it -- at the **normal system zoom** (the same
fixed scale every entry uses), so the body sits centred in the usual view rather than the star being
centred. It is pan-only: NO zoom in. It sets both `panX/panY` and `cam.x/y` directly -- the cinematic
frame is rendered via `landContext` WITHOUT running `update()` (which is what recomputes `cam.x/y`
from `star + pan`), so setting only the pan would leave the cinematic star-centred and snap to the
planet on the live handoff; setting the centre too keeps both frames on the body. This frames both
the cinematic and the live vessel view it hands to. Map/warp entries keep the star-centred view
(the focus is gated on `fromSurface`).

Edge case: the focus pan is set unclamped, but the drag clamp is `0.8 * outer-orbit radius`. The
outermost body's orbit ≈ that radius, so its focus pan exceeds the clamp and the first manual drag
there snaps ~`0.2 * outer` toward the star (a small shift at the system zoom). Inner bodies are within
the clamp (no snap). `fromSurface` is sticky in `game.location` (the descent spreads it forward) but
harmless: only the take-off enters the vessel scene with it set, since warp/map entries replace the
location wholesale.

**Harness:** `prototypes/vessel-cinematic.html` (registered `vesselCinematic`) boots just the vessel
scene with a `fromSurface` return and plays the real ascent cinematic, then the live vessel view --
FOCUS on/off (centred-on-body vs star-centred), body + seed pickers, and a transition scrubber. It's the eyeball check for the return + camera without booting the whole game
(the surface frame is a stand-in gradient, flashed white in the blast; everything else is real).

## Gas giants: atmosphere flight dive, no surface (BUILT 2026-06-19, harness)

Canon: a gas giant has **no surface** ([[Universe Objects]]) — you fly a dive
through its atmosphere and never land. Long deferred as a "flight dive" in the
[[Surface Integration Arc]]; now built. See [[Gas Giant Arc]] for the staged plan.

**It reuses the surface scene's own flight + cloud deck — no new render.**
`createSurface('GAS', <rampKey>)` sets `gasGiantMode`, which:

- **Skips the terrain entirely.** `renderGasSky` paints the backdrop only: a
  vertical gas-gradient sky (from `gasRamp`, the body variant's 6-tone ramp — one
  of jovian / saturn / neptune / jade) + a luminous core glow rising from below
  the frame (no floor to cut it).
- **Reuses the arrival cloud deck AS the atmosphere.** `renderArrivalAtmo` runs on
  top, gas-tinted (`gasCloudPalette` from `gasRamp`), with **all decks persistent**
  (no high-deck cull) and the **altitude fade-out disabled** — the clouds never
  clear because they ARE the environment. `GAS_CLOUD_LAYERS` (5) stacks more decks
  than the 2-deck surface deck, all tileable, so there is real layering to weave
  through.
- **Locks the morph to the ship.** No ground forms, no stepping out to foot
  (`morphInput` + `exitMorph` early-return on `gasGiantMode`); a benign zeroed
  `surf` FX profile keeps `updateMorph` safe with no terrain.

**Flight is a horizontal cruise (v1).** The ship levels off INSIDE the cloud band
at `GAS_CRUISE` (~280, within the 70–560 deck range) at arrival / cruise / take-off
rather than at the ~30 surface hover. The hover band is shallow (`hoverZ` ~30–75
above the floor) so free flight is essentially horizontal at a fixed altitude — you
cannot climb / descend through the layers, so v1 is a horizontal cruise with the
decks as a layered backdrop. **True vertical descent through the layers would be a
flight-model change** (raise / unlock the hover), reserved for a later iteration.
The arrival glide (camAlt ~590 → ~280) shrinks the deck drift on the way in, reading
as "dropping through the clouds"; take-off mirrors it (climb ~280 → 620 → out).

**No ground combat, so no combat markers.** A fight seals only in the grounded
walker form (`canFight` needs `morphS < 0.1`), which a ship-locked gas dive never
reaches — combat can never start. The encounter-zone landmarks (ring + beacon) are
skipped on gas giants, and the cast shadow is suppressed (no ground to cast onto).
See [[Ground Combat]].

**Flicker fix (2026-06-19):** `depthClipDraw` clips the ship sprite against the
terrain depth/height buffers (crest occlusion). In gas mode those buffers are never
refreshed (`renderTerrain` is skipped), so the stale crest math produced spurious
clips that shifted as the ship banked through a turn. No terrain = no occlusion, so
the sprite draws whole in gas mode.

**Orbital body:** gas giants also draw enlarged in the vessel scene (1.82× a normal
planet, via `DRAW_CLAMP.gasGiant`; Piece 1, `f603080`) so the dive target reads as a
giant.

**Status:** wired into the live game (`02a105e`). Gas giants are enterable from orbit
through the same flow as planets: the orbit action reads **EMBARK** (the same label as
any landable body; `75ae8c1`), descends via the normal descent cinematic, and `surfaceScene` routes
`createSurface('GAS', variant)` itself (`CELESTIAL_TO_BIOME` `gas_giant -> 'GAS'`,
`BIOME_VARIANTS.GAS` = the 4 ramps so the dive matches the body's orbital ramp); take-off
returns to orbit unchanged. Also flyable solo in `prototypes/surface-flight.html` (the
**Gas** button enters jovian; repeat taps cycle the ramps). Remaining: a gas-giant
atmosphere ambience bed (currently silent) and the vertical-descent question (see
[[Gas Giant Arc]]).

## Interiors: vertically stacked, entered by a downward camera pan (LOCKED 2026-06-02)

> **SUPERSEDED (2026-06-17) by [[Interior Scenes Arc]].** Interiors are now
> **separate scenes** entered by a **seamless scene-swap** (push-in → darken →
> swap renderers → pull-out), NOT a same-scene downward camera pan — and the first
> interior is **combat caverns**, not shelter. The camera-pan mechanic below is
> historical. The shelter/mining intent (`shelterFactor`, caves vs buildings) may
> re-home onto the framework as other interior _types_ later, but the transition
> mechanic described here is replaced.

> **No prototype (removed 2026-06-13).** The old `interior-prototype.html` feel-prototype was deleted — very old, unused. The mechanic described below is design intent only: not built, and to be re-grounded on the morph surface if/when interiors are built. Mining / loot / interior generation / threats-inside remain open.

The world is **vertically stacked**: the exterior surface on top, an interior
playspace **below it**. A doorway / cavern mouth on the exterior walk line is the
**seam** between the two. Walking into it triggers a **downward camera pan** — the
exterior scrolls up out of frame, the interior comes up from below, and once
inside the exterior is no longer viewable. Walk back to the exit → the camera pans
**up** and you're back outside. **The pan IS the transition** — continuous motion,
no hard cut, no load screen (conceptually like a warp transition: an animated
camera transform, NOT a scene swap — same scene, same canvas, same walk-line
model, just a camera Y move + a "which band am I in" check).

Inside is **its own horizontal walk space**, sized by interior type:

- **Cavern / cave** — sprawling, explorable left/right (mining depth, branches).
- **Building** — small, contained (loot, a haven/hub, a quick duck-in).

This turns exposure from "race a timer" into "manage your route between
shelters" — moment-to-moment richness from one drain value + stacked safe/unsafe
spaces.

**Shelter depends on interior type** (one `shelterFactor` multiplying the drain):

```
drain/sec = max(0, hostility - suit.tolerance) * RATE * shelterFactor

shelterFactor:  exterior         = 1.0   (full exposure)
                cave / cavern    ≈ 0.4   (partial — still cold, just less)
                sealed building  = 0.0   (true haven — exposure paused)
```

So a cave buys you time; a sealed building fully stops the clock (a place to
breathe, regroup, maybe a base/hub later). **Helmet** (see [[Surface Survival]])
follows the same logic: on in the exterior and in caves, off in a sealed interior.
The "which band am I in" check (set by the camera Y / which stacked space you're
in) is what drives both `shelterFactor` and the helmet.

Interiors are also _where the good stuff is_ — caverns to mine, buildings to
loot — so the player is pulled below both for shelter AND reward: dash from the
exposed open down into a cavern, mine, catch your breath, push on.

---

## New-game start (LOCKED 2026-06-02)

A new game starts the player **inside an interior on a moon** — i.e. in a
sheltered stretch, safe. The first action is stepping OUT into the exposed
exterior: safe → see the harsh world → learn the loop. This is the onboarding
beat (and it dovetails with the [[Starfarers]] new-game starter pick — you pick
who you are, then wake up sheltered on a moon). Why a moon: small, runs the same
band test as planets, a contained first world to learn on.

---

## What already exists in code (build ON this)

- **Side-on walk line + terrain** — was `surfaceScene.js` (the on-foot ground-combat
  scene), **DELETED 2026-06-13**. The current surface is the morph traversal
  (`prototypes/surface-view.html` + `rover.js`): procedural planetary terrain the
  buggy / mech drives. Surface-loop building blocks re-home onto it.
- **A pickup system** — the prototype's `pickups[]` walkover-radius collect.
  The SHIPPED form went further: kill drops vacuum to the player on a bezier at
  arena clear (`vacuumDrops` in surfaceWorld), no fixed radius constant. Extend
  it from combat-drops to placed surface salvage + mined materials.
- **Combat** — enemies, weapons, the full ground-combat layer (the threat cost).
  Design direction (drag-to-aim ranged + fodder/boss enemies) in [[Ground Combat]].
- **Exposure model** — specced in [[Surface Survival]] (hostility → temp/O₂
  readouts → drain); `shelterFactor` above is the interior hook into that drain.
- **NOT built:** mining, material/loot-as-objective (vs combat drop), interiors
  (doorway seam + downward camera pan + stacked interior playspace), extraction
  (haul-out +
  lose-on-death), the moon-interior start.

---

## Terrain traversal: water + lava (LOCKED 2026-06-17)

Deep ocean is **impassable to ground traversal**: the rover, walker, and on-foot figure
cannot cross it. The **flying ship passes over it freely** (the wall is gated `!shipLock`).
Only **shallow water** (the rover wades / floats near shore) and **lava** (the rover sinks
in, `lavaSink`) are traversable on the ground. The barrier is in
`surfaceWorld.js`: `inDeepWater(x, y)` is true where a water biome's seabed sits below the
floating-hull rest line (`roverGroundH < WATER_LVL - MAX_WADE`, `MAX_WADE = DRAFT`); the
ground morph move (gated `!shipLock`) and the on-foot figure move apply it per-axis (slide
along the shoreline, zero the velocity into the wall). Lava biomes carry `tempAmt = 0`, so
they are never gated. The shallow band depth is tunable via `MAX_WADE`. Verified: the rover
wades to the deep boundary and stops, never floating out onto open ocean. The combat combo
step-in lunge is gated the same way (no lunging into ocean if an arena overlaps a shore); the
arena-confine clamp stays ungated by design (it only pulls inward toward the on-land zone
centre, and the movers are all gated, so it never pushes into deeper water). Water-safe spawn:
if a water biome's surface origin lands in
the ocean, `createSurface` spirals out to the nearest dry land and re-seats the rover + camera
(non-water biomes are never relocated, so a lunar crater-floor origin is left alone). Currently
defensive: the VERDANT origin is always a hill, so it does not fire in present seeds.

## Open questions

- **Mining:** a node you stand at and hold to extract? A tool/weapon-slot action?
  How does it relate to the existing pickup-on-walkover (instant) model?
- **Extraction point:** return to the landed ship (already in the scene at level
  start)? A separate extract beacon? What exactly is lost on death — the run's
  haul only, or carried inventory too (ties [[Starfarers]] permadeath)?
- **Interior generation:** doorway seams at seeded points on the exterior line,
  with procedural interior spaces below — or authored set-pieces? How big does the
  interior playspace get (a small building vs a sprawling branching cavern), and
  is its size/shape seeded from the doorway?
- **What's inside drives the pull** — caverns = mineable, buildings = loot/hub.
  Confirm the reward split so shelter and reward reinforce each other.
- **Threats inside vs outside** — do enemies/creatures follow you in, or are
  interiors safe from threats too (not just exposure)?

See [[Surface Survival]] (exposure + suits + helmet), [[Ships]] (the extract
target + the haul), [[Starfarers]] (the starter pick + permadeath stakes),
[[Universe Objects]] (the ecosystem gradient that sets each world's hostility).

## Wreck sites (S1 landed 2026-07-19 — placement only)

`src/space/wreckSites.js` places derelict morphs over the surface the way
`encounterZones` places arenas, and for the same reason: a coarse grid of cells, a
hash gate so only a fraction host anything, and every site a pure function of
`(cell, seed)`. Nothing is stored, and the wreck at a given spot is the same wreck
forever, on every device, without a save file knowing it exists.

The module owns only the math. It imports no builder and never touches geometry — it
returns a descriptor and the scene turns that into a machine. That is what makes the
distribution testable in isolation.

**This is how the procedural generator reaches the game.** The [[Buggy Audit 2026-07-19]] found `buildProcBuggy` unwired because the player's own machine is a fixed
hero vehicle with a deliberately constant silhouette. Found morphs have the opposite
requirement — they *should* all differ, that is the point of finding one. So a wreck
site rolls `morphSeed`, that goes to `generateMorphSpec`, and every derelict on the map
is a different machine. [[Morph Design]] Q6 then closes the loop: a functional find can
be entered and piloted, and becomes yours if you extract with it. The genome reaches the
player's hands without anyone redesigning the hero buggy.

Rate and spacing are given under *Spawn rate* below.

> **CORRECTION (2026-07-20).** This section previously claimed that **19 distinct
> families appear across 300 rolled sites — all nine buggy, five bot and five ship — so
> the whole vocabulary reaches the map.** That is false as rendered, and the error is
> instructive: it measured the SPEC, not the GEOMETRY.
>
> `wreckFaces` passes `spec.body.bot.dims/topo` to `buildWalker` and
> `spec.body.ship.dims/topo` to `buildShip`, but the buggy branch is
> `buildRover(WRECK_PAL)` — and `buildRover(C)` takes **only a palette**. It has no
> `dims` or `topo` parameter at all, so the rolled buggy family is computed and thrown
> away. Measured over 400 sites, distinct rendered geometries are:
>
> | form | distinct geometries |
> | --- | --- |
> | buggy | **1** |
> | bot | 119 |
> | ship | 84 |
>
> **Every buggy wreck on the map was the byte-identical machine**, and buggies are 50% of
> sites. The cause is the one [[Buggy Audit 2026-07-19]] recorded: there are two buggies,
> and the game rendered the fixed one.
>
> **FIXED 2026-07-20.** The wreck branch now calls `buildProcBuggy(WRECK_PAL, spec)`.
> *(2026-07-23, [[Morph Livery Audit 2026-07-23]]: the palette argument became the
> spec's own coat — `buildProcBuggy(PAL, spec)` where FUNCTIONAL machines take
> `liveryFor(spec)` and only the dead keep `WRECK_PAL`. The routing this entry
> fixed is unchanged.)*
> Distinct buggy geometries across 400 buggy sites: **1 → 400**. The nine families reach
> the game for the first time. `buildProcBuggy` was already healthy work waiting on a
> consumer — 4,000 buggies across 21 family/construction combinations with zero defects
> per the audit — and it is face-compatible with `buildRover`: identical face keys
> (`b, n, p, w`) and the same wheel tags 0–5 the suspension reads. 300 procedural buggies
> were run through the wreck pass with zero failures before wiring.
>
> **The PLAYER's buggy is still fixed.** `buildRover(RC)` takes only a palette, and the
> ship and walker branches pass no `dims`/`topo` either, so the player's machine cannot
> vary at all. That is the remaining half, and it is what the FUNCTIONAL swap in S3 needs.

| roll | shares | why |
| --- | --- | --- |
| state | HUSK 55%, CRITICAL 32%, FUNCTIONAL 13% | rarity inverts value: a functional find is effectively a free morph, so it is the tail |
| form | buggy 50%, bot 32%, ship 18% | a downed ship is the rare, large event |

**Only CRITICAL sites burn**, because fire is a freshness clock. That makes a smoke
plume a lead the player can follow — it runs several times the machine's own height, so
it is visible long before the hull resolves — and the signal self-expires, since old
wrecks are cold.

One defect found and fixed while gating this: deriving both seeds as
`imul(ci,A) ^ imul(cj,B) ^ seed` collides readily. 198 of 8,071 sites shared a
`morphSeed`, and because `wreckSeed` used the same structure with different constants,
all 198 collided there too — 2.5% of the map was byte-identical duplicate wrecks. Both
seeds now run through a proper avalanche and collisions are zero.

Gated by `test-harness/tests/wreck-sites.test.mjs` (22 assertions).

### S2 — render (landed 2026-07-19)

`renderWreckSites` in `surfaceWorld.js` draws the sites. The drawing is dominated by
one problem: a critical wreck is ~740 faces against the player's 400, and several can be
in view at once. Three things keep it affordable.

**Build once.** The machine behind a site never changes, so its spec and base geometry
are built the first time it comes into view and cached against the site key forever.

**Repaint on a bucket.** Only the fire moves. `prepareWreck` splits the pass into its
static half (breaches, scorch, lights, buckling, settling) and its moving half (fire),
so a repaint recomputes only the flame. Measured: **2.76 ms → 0.20 ms per repaint**, 7%
of the full pass, or 1.6 ms/s for a burning site at eight steps a second.

**LOD by distance.** Past `WRECK_FULL_DIST` (620) the hull is a few pixels and not worth
740 faces, so a distant site draws its smoke column only, straight to canvas with no
geometry. That is also the right *read*: smoke on the horizon resolving into a hull as
you close is exactly how a wreck should announce itself, and only fresh wrecks burn, so
the lead expires.

**`WRECK_CELL` had to be sized against the VIEW, not picked in the abstract.** `projX`
scales world to screen by `ZV` (1.25), so a 480-wide render sees about 384 world units
across. The first value, 460, put mean spacing at 1,228 units — a wreck could *never* be
on screen, and the golden proved it by holding 16/16 when the renderer landed. At 260
the spacing is ~695: slightly rarer than an arena (~533), so a wreck stays a find rather
than scenery, and one turns up roughly every 1.8 screen-widths travelled.

The surface golden was re-baselined on two combat scenarios. Disabling wreck rendering
returns both hashes to their exact previous values, so the delta is wrecks and nothing
else.

### Render fixes (2026-07-19, Mac reported)

Three faults, all in the same block.

**Wrecks were 1.74x the player.** The sprite rendered at `scale: N / 46` = 2.0 while the
player's own machine renders at `ROVER_SCALE` = 1.15, so a found buggy read larger than
the identical one being driven. Now on `ROVER_SCALE`. This also fixed something nobody
had spotted: at 2.0 a burning ship's smoke column measured 95px against 66px of buffer
headroom, so **the top of every ship plume was being clipped off**. At 1.15 it is 55px
and fits.

**Wrecks did not scale with the camera.** The blit was a fixed `N x N`, so a wreck held
one screen size no matter where the camera sat — it did not grow as you descended toward
it. The player's blit scales by `ZV` (`w2 = blitBuf.width * ZV`), which eases per form
(rover 1.25 / walker 1.45). The wreck blit now does the same, and `WRECK_ANCHOR` is a
named fraction so the buffer's anchor row and the blit's offset cannot drift apart.

**The fire never moved.** `renderWreckSites(tod)` was handed the time-of-day CONSTANT
(`const tod = 0.32`), so the phase bucket never advanced: a burning wreck was painted
once and held that frame forever. It now takes `nowT / 1000`. The unit matters — the
scene passes `time: this._t * 1000`, so nowT is in milliseconds, and passing it raw
would have run the bucket at **8,000 steps a second** (every burning wreck repainting
every frame) with the flame cycling 350 times a second. The lava/foam clock in the same
file already reads `nowT / 1000`; this now matches it.

### The near clip must clear the ground it lands on (2026-07-20, Mac reported)

Mac: _"With large tall structures (volcano in this shot) it warps."_ Bottom of the screen.

Not a distortion — **one sample stretched**. `rasterTerrain` starts every column's march at
`NEARr`, the `relY` whose projection lands on the last row. That value is derived for a
surface at **camera height**, plus a flat 14-unit margin. Ground standing `dh` above the
camera projects `T_HS / T_CT` ≈ **2.06 world-units further back per unit of height**, so 14
units of margin only covers `dh ≤ 6.8`. Past that the column's _first_ march sample already
lands above the last row — and the span fill paints that one sample's colour over every row
beneath it. Measured beside a 120u cone: median **58** and max **93 of 478 rows**, across 215
of 220 columns. A plain measures 0.

The start now **walks back** in 32-unit steps until the ground there projects at or below the
last row, and the march begins from beneath the frame, so the hillside gets drawn rather than
smeared. Worst first span across the five biomes: 82 → 10 rows.

**The analytic correction is deliberately not used.** `(TBH - sY) / CTs` is exact only for
constant height; on a cone flank it leaps straight over the clearing band and keeps climbing,
which left up to 15 rows of residual smear. A fixed backstep cannot skip the band.

A clearing start **always exists** — brute-scanned at 4 units across the cone sweep, 0 columns
without one. The reach is capped at 320, taken from the worst local rise any field produces
within 500 units: SCORCHED's cone at 121u = 250u of reach, the largest of the five.
`test-harness/tests/near-clip.test.mjs` re-derives that bound each run, so a field that grows
a taller structure fails there instead of quietly bringing the smear back.

**What it costs.** Level ground pays one field probe per column: march sample count +0%, wall
clock within noise, output byte-identical. A column with something tall behind it pays
+14–23% samples, and about two thirds of those are terrain being _drawn_ that used to be flat
fill. The search overhead is at its analytic optimum — extra work per firing column is
`ext/DR + DR/2`, minimised at `DR = √(2·ext)` ≈ 21, and 32 costs 23 against that best of 21.

Three of the sixteen parity scenarios moved (ROVER/drive, ROVER/liquid, COMBAT/sealed) and
every changed pixel is in the bottom rows — 18, 4 and 2 of 320. SCORCHED/drive did not move.
Gallery: `public/visual-changes/near-clip-warp/`.

**The measurement is off `depthBuf`, not the pixels.** Every row of a span carries that
sample's `relY`, so the identical-`relY` run at the bottom of a column _is_ the first span,
exactly. A colour run cannot tell a smear apart from flat ground that legitimately renders one
colour — reading it that way gave 12 false regressions on the first pass.

### Spawn rate — TWO knobs, not one (Mac, tuned three times)

| | chance | cell | burning | spacing | any find | **spottable** |
| --- | --- | --- | --- | --- | --- | --- |
| second pass | 0.14 | 260 | 32% | 695 | 8s | 25s — scenery |
| first cut | 0.05 | 520 | 32% | 2,326 | 94s | **285s — an empty map** |
| second cut | 0.09 | 430 | 32% | 1,433 | 36s | 108s — still too rare |
| **now** | **0.12** | **360** | **42%** | **1,039** | **19s** | **45s** |

The first two passes moved density alone, and both missed, because **density and
visibility are different questions**:

- **Density** decides how rare a wreck *is*.
- **The burning share** decides how many you can *see* — what carries at range is the
  **plume**. A cold hulk is small, unlit, and has to be nearly driven over.

So the figure that governs discovery is `seconds per find / CRITICAL_SHARE`. Pushing
density alone to reach a findable number would have meant going most of the way back to
0.14/260, losing the rarity Mac asked for. Raising the burning share buys visibility
**without** buying density, which is the axis that actually wanted moving: a wreck should
be uncommon, and the ones that exist should announce themselves.

**Husks still lead, and the gate is why.** Raising CRITICAL past HUSK was the obvious way
to buy more visibility, and the placement gate refused it — it asserts
`FUNCTIONAL < CRITICAL < HUSK`. Most wreckage should read as long dead; a map where the
commonest wreck is on fire says every hulk is fresh. The gate was right, the ordering is
kept, and the visibility came from 32% → 42% rather than from a flip.

**The visibility lever that does NOT work:** raising `reach` in `wrecksNear`. At `reach = 2`
and cell 360 a site is already considered from 720 units out, while the view is only ~384
wide — a plume that far away is off screen regardless. `reach` is not the constraint.

**Still to come:** S3, the proximity interaction and the loot/enter split per state.

---

## Presenting the low-res terrain (2026-07-19, `?smoothterrain=1`)

Mac: *"the pixelized area thats for performance. Can we keep this but move it
offscreen."*

**The cheap render is already offscreen.** The terrain rasters into `terBuf` at
1/RS — that IS the saving — and is then blitted up to full size. What reads as
blocky is not where it is computed but how it is PRESENTED: that upscale is
NEAREST, so every cheap sample becomes a hard RS×RS square.

So the option is a change to the blit, not the sampling. `?smoothterrain=1`
presents the same buffer with interpolation. Measured on a booted surface:

| | colours in the near band | edges | median frame |
| --- | --- | --- | --- |
| nearest (default) | 631 | 8648 | 50.4 ms |
| smoothed | **2317** | 18251 | 44.0 ms |

Hard steps become gradients — 3.7× the colours — and **the cost is a wash**
(the difference is noise under software rendering; the raster is identical
either way, only its presentation changed).

**Default is unchanged and PARITY HELD 16/16.**

### And the distance LOD is NOT the thing being seen

Worth recording against the obvious next idea. `terrainKernel` grows its march
step with depth (2.0 near, then 3, 5, 9). Flattening it to 2.0 everywhere costs
**+50 % render time** and produces a **byte-identical frame** — 446 colours and
4491 edges either way. It is tuned to roughly one sample per output pixel, so
extra samples land on pixels already filled. **Moving the LOD threshold further
out would buy nothing visually and cost real time.** The chunkiness is the global
upscale, uniformly, near and far.

### Turning the pixelation OFF — what it actually costs (`?rs=N`, 2026-07-19)

Mac: *"I think we can turn it off. You keep avoiding that."* Fair, so here is the
number rather than another workaround. `?rs=N` overrides the resolution preset
(the prototype's `RS_BASE` became `SURFACE_RESOLUTION_PRESETS` in
graphicsSettings) so the cost is measurable on a real device instead of argued.

| | median frame | colours in the near band |
| --- | --- | --- |
| RS 2 (shipped) | **15.4 ms** | 436 |
| RS 1, inline | **153.8 ms** | 3951 |
| RS 1 + `?worker=1` | **2.6 ms** | — |
| RS 2 + `?worker=1` | 2.0 ms | — |

Full resolution is **10× the cost inline** — and the terrain march is pure CPU
(a software rasteriser writing into an ImageData buffer), so that ratio carries
to a device even though these absolute numbers are software-rendered.

**Off-thread it is essentially free.** But the worker was turned OFF by Mac on
2026-07-19 for exactly one reason: it blits the most-recent COMPLETED terrain, so
the ground trails the foreground by one worker render — the land lag — and he
judged that worse than the cost.

**So the half-resolution raster is buying no-land-lag at a playable frame rate.**
That is the real trade, and it is a three-way one:

1. **RS 2 inline** (shipped) — pixelated, smooth, no lag.
2. **RS 1 inline** — crisp, no lag, ~10× cost.
3. **RS 1 + worker** — crisp, fast, land lag (already rejected).

**A fourth worth considering (prototype terms: `RS_BASE` at 1, governor live).** The
governor already coarsens under sustained load and refines when there is
headroom, so a fast device would run full resolution and a slow one would fall
back on its own. That turns "is it affordable" from a global guess into a
per-device answer — but on anything that cannot hold it, the result is simply
RS 2 again, arrived at automatically.

### THE FIX — the horizon band is softened (2026-07-19, default ON)

Mac: *"the very top of the screen area has a noticeably worse resolution than the
play area on the bottom."* Confirmed and quantified on a pinned scene: the near
band carried **2747 distinct colours** against the far bands' **442 and 379** —
a 6× gap — with vertical blocks of 3.27px against 2.24px.

**That gap cannot be closed by sampling, and two candidates were ruled out by
measurement before this was built:** the distance LOD changes the frame not at
all, and neither does the haze. Near the horizon a handful of screen rows cover
an enormous depth range, so there is nowhere to PUT more detail.

What could go is the **blockiness**. Nearest-neighbour upscaling turns the little
information that is up there into hard squares, and that is what reads as
"worse". So the terrain now blits in **two pieces**: the band from the horizon
down to `HORIZON_SOFT_FRAC` (0.34) of the way to the bottom is interpolated, and
**the play area below it is drawn exactly as before**.

| band | colours before | after | |
| --- | --- | --- | --- |
| top | 442 | **751** | **+70 %** |
| mid | 379 | 446 | +18 % (straddles the split) |
| **near (play area)** | 2747 | **2747** | **+0 % — untouched** |

The distance reads as distance instead of as blocks, and the half Mac plays in is
byte-identical. Cost is one extra `drawImage` of the same buffer.

**Baseline re-cut deliberately** (`surface-parity --update`, 16 scenarios): the
far band genuinely changed, which is the point. `HORIZON_SOFT_FRAC = 0` disables
it in one edit.

### The far band is NOT resolution-limited — measured, and the fix abandoned

Mac: *"the farther up the screen, the more pixelated the game gets."* The
perception is right; the cause is not resolution.

**The blocks are the same size everywhere.** One buffer at 1/RS, one uniform
upscale — a 2×2 square near the morph and a 2×2 square at the horizon. What
changes is how VISIBLE they are: the near band carries **2747 distinct colours**
and the far band **442**, so up there the same squares sit on flat ground with
nothing to break them up.

**Four candidates were ruled out by CONTROL-TESTED experiment**, each one
verified to have actually landed before its result was believed:

| candidate | result |
| --- | --- |
| the distance LOD | **never executes** — `step = 40` gave a byte-identical frame, because the march exits once terrain fills the buffer |
| the haze | no change in any band |
| finer depth sampling (`step` 2.0 → 1.0) | near band **+13 %**, top band **+1 %** |
| **rendering the far band at FULL resolution** (a second raster pass at `FAR_RS = 1`) | top band **+11 %**, cost **15 ms → 352 ms — 23×** |

That last one is the definitive answer: **the far band has no more detail to
give.** Rendering it at 1:1 barely changes it, because the terrain out there is
genuinely uniform. It is not resolution-limited, so no amount of resolution
fixes it. The second pass was built, measured and abandoned.

**What is actually left, and none of it is a rendering fix:**

1. Accept it — distance reads as flat because it IS flat.
2. Put detail out there that does not currently exist (more terrain variation or
   texture at range) — a CONTENT change.
3. Hide the blocks by softening that band (`HORIZON_SOFT_FRAC`, shipped) — which
   treats the symptom, and Mac has seen it.

**The methodological lesson, which cost most of a session:** four experiments in
a row returned "no change", and three of those were true nulls while one was an
edit that never ran. The only way to tell them apart is a CONTROL that forces an
unmissable result through the same code path. Without it, a dead experiment and a
real null are indistinguishable — and I read several of each before building one.

---

## Wreck details were burning in mid-air (2026-07-20 — Mac)

> *"The wreck details like flame/smoke can be disconnected from the morph itself."*

**Breaches were placed by lerping inside the bounding box.** For a non-convex machine that
is mostly AIR — a ship's wings, a walker's legs, the gap under a chassis — so the hole
opened in empty space and the fire and smoke rooted on it burned there too. Measured
against the hull:

| form | breaches off-hull, before | after |
| --- | --- | --- |
| buggy | 13% | **0%** |
| bot | 34% | **0%** |
| ship | **71%** (worst 13.5u clear) | **0%** |

Anchoring each breach to a hull face centroid guarantees attachment, and reads better
besides: damage lands where there is structure to damage. `rnd()` is a hash of
`(seed, k)` rather than a stream, so choosing differently shifts nothing downstream.

**The tongue radius needed clamping too.** Tongues ring the breach rim, and a breach
radius scales with the whole machine (`size * 0.06..0.17`), so a hole torn in a thin wing
had a rim reaching well past the wing. Clamped to `size * 0.055`, which brought worst-case
fire roots from **27u → 6.9u on a ship**, medians near 2–3.

### What this exposed: a husk's darkness was an accident

Moving the breaches broke *"HUSK is dead-dark"*, and the reason is worth keeping. The
per-face `burn` floor comes from a grain term that bottoms out at **0.05** when damage is
1 and grain is 0, so a low-grain face — including an emissive one — stayed near its
original colour. It only ever read as dark because a breach halo usually happened to cover
it. **"Everything charred, nothing lit" was depending on where the holes landed.** Now
floored explicitly at `dmg² * 0.85`, squared so CRITICAL keeps its variety while a husk
cannot escape it.

`morphgen` has carried a *"no floaters: every detail roots on the body"* gate for a long
time. This module had no equivalent, which is exactly why the same class of fault lived
here undisturbed. It has one now, thresholded at 8u — chosen because the original fault
sat at 18/13/27 and fires decisively, **not** as a claim of perfect attachment.

### Ground shadow

A wreck cast none at all, so it sat on the terrain without touching it. One is now built
from the **hull only** — flame and smoke are not solid, and a hard silhouette of a smoke
column on the ground would read as a second wreck lying beside the first — using the
player's own `renderRoverShadow` recipe with alpha from sun elevation.

**Verified working:** 251 px changed under a buggy husk, a 40x14 footprint, mean darkening
6%. Alpha 0.46, the same formula `renderParkedMorph` uses, so a wreck and the player's
parked machine sit on the ground the same way.

> **A correction worth keeping.** This was first recorded as *"landed, not right yet —
> `depthClipDraw` is clipping it against the terrain it lies on."* That diagnosis was
> **wrong**, and it was wrong because it was reasoned from a pixel count instead of a
> look. Two things misled it: a *ship's* shadow changes only ~67 px because the sprite
> sits on top of most of it, which is what a contact shadow does; and the 400u capture
> reported nothing because the site is simply **off screen** at that range, not because it
> was clipped. Instrumenting the branch settled it in one run — it fires, once, at alpha
> 0.46. The lesson is the arc's own, for the fourth time: a correct measurement of the
> wrong quantity reads exactly like evidence.

---

## The sinkhole is now the baked mouth formation (2026-07-23 — Mac)

Mac's verdict on the [[Cavern Prop Arc]] S0 gallery: *"perfect... a
replacement for the sinkhole"*, with proper shadows. The surface cave mouth
is drawn from the baked, palette-indexed `mouth` formation
(`public/foes/cavern.png`, resolved per surface variant via
`formationPalette.js`), with a sun-away multiply ground shadow seating the
rim and a day/night resolve crossfade. The procedural sinkhole below
survives VERBATIM as the cold-load fallback only. The local-rock law it
established carries forward: the formation is palette-indexed, so drift
from the world's stone is structurally impossible.

## The sinkhole is made of local rock (2026-07-21 — Mac; now the fallback's law)

> *"With the sinkhole design I want it to blend into each planet's terrain."*

Both of its colours were hardcoded: the rubble lip at `(78,70,60)` and the hole at
`(26,30,38)`. Those are effectively BARREN's own tones, so **an ice sinkhole had a warm
brown lip and a scorched one had a blue-black hole punched in red rock**.

Both now sample `pRamp`, the active variant's six-stop albedo ramp:

- **Rubble** takes ramp index 2, the mid-dark stone on every biome — BARREN `84,68,47`,
  ICE `84,112,127`, LUNAR `82,82,90`. It is the same rock the hole was torn through, and
  index 2 lands at the brightness the old constant did while carrying the world's hue.
- **The hole** derives from index 0, the darkest stop: the lip catches a little light at
  `1.25x` and the bands fall to `0.25x`, so it goes black through the **local** stone
  rather than through someone else's.

Measured hue error between the mouth and the ground around it:

| | before | after |
| --- | --- | --- |
| LUNAR | 22° | **3°** |
| VERDANT | 17° | **2°** |
| SCORCHED | 8° | 8° |
| ICE | 5° | 3° |
| BARREN | 1° | 0° |

BARREN barely moves, which is the tell that the old constants were BARREN's all along.

**Legibility was checked, not assumed.** A sinkhole still has to read as a hole, and
SCORCHED's ramp is far darker than the old constant. Contrast against the surrounding
ground stays essentially where it was — 0.66–0.88 darker on four biomes, 1.12 brighter on
SCORCHED — so nothing became invisible in the blend.

### The golden has never covered cave mouths

Disabling `renderCaveMouths` entirely moves **0 of 16 parity scenarios**. That is the same
shape as the wreck-render finding in [[Codebase Audit 2026-07-20]]: a render path with no
coverage at the layer that reaches the screen. `cave-mouths.test.mjs` now asserts the
colour SOURCE at least, and **strips comments before matching** — the 2026-07-21c audit
found 12 gates that do not, and this gate's own prose names the very literals it forbids.

## Nothing spawns in a lava river (2026-07-21 — Mac)

> *"Caverns shouldn't spawn on rivers."*

`mouthSpotOk` rejected deep water and cliff faces and nothing else. **A lava river is
neither.** `riverField` only exists where `lavaAmt > 0` and is a *separate* field from the
water level the check tests — the lava surface sits at `RV_LVL = -5`, **above**
`WATER_LVL = -6` — so a sinkhole could open directly onto it.

Measured over 2,338 rolled mouths on a lava world:

| | share |
| --- | --- |
| directly on the glowing lava surface | **9.2%** |
| on the levee | 10.9% |
| **total in the corridor** | **20.1%** |

Now rejected out to `RV_OUT = 52`, the outer foot of the bank. **The levee is excluded
too, not just the lava:** a hole punched through the raised wall holding a river back reads
as a mistake even where the ground is technically solid.

**Wrecks get the same verdict**, which the code's own comment had always claimed they did
(*"the same verdict a wreck gets"*) while checking one fewer condition. A derelict half-sunk
in a lava flow is not somewhere you walk up to and loot.

Lava worlds therefore carry ~20% fewer mouths and wrecks than other biomes. That is a
consequence worth knowing rather than a cost worth fixing: the rivers are large, and the
ground they occupy was never somewhere to stand.

## Surface graphics quality (LOCKED 2026-07-22)

The surface renders at the player's selected static resolution for the entire session. **Native (RS 1)** is the default. Movement, flight, combat, explosions, and low frame rate never reduce resolution automatically. The top-bar **SETTINGS** row opens the persistent graphics panel and changes take effect immediately.

Resolution presets are Native (1), Classic (2), Performance (3), and Low (4). Distant Terrain is a separate Crisp/Smooth presentation choice; Crisp is default. Smooth routes only the far band through a fixed half-display-resolution presentation buffer before interpolation, so it remains visible and independent even at Native RS 1. The perspective march LOD is retained because it maps sampling to output pixels and removing it was measured to cost substantially more without adding visible distant detail.

### Audit follow-up — 2026-07-22

[[Surface Quality Audit 2026-07-22]] verified the ownership change and corrected two edge defects: animated graphics-row hitboxes now follow the visible panel translation, and Performance/Low now have the same deterministic framebuffer coverage as the other player-visible modes. The live rig also fails if sustained flight or combat changes Native away from RS 1.

The remaining release obligation is target-device measurement. CI timing is diagnostic only; a slow device may require the player to select Classic, Performance, or Low, but the runtime must never make that choice invisibly.
