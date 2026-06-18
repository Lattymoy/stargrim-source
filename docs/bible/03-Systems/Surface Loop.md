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
form at `ARRIVAL_ALT` (620) above the floor; a scripted smootherstep descent over
`ARRIVAL_DUR` (5.2s) eases the hover down to the normal altitude then hands back to
live flight, ending in ship form under player control. The camera follows it down,
so the ground rises into frame: the atmosphere is the surface seen from ship height,
not a separate render.

**Atmosphere (clouds):** a biome-tinted (`SUN.skyCol`) cloud and haze deck over the
scene, keyed to camera altitude. Socked-in at the drop, parting as the ship
descends. Gated to the arrival descent only (`arrivalT != null`), so normal high
flight after landing is clear. **Moons are airless: no atmosphere.** `arrivalAtmo`
is false for the LUNAR biome (which maps only from `moon` bodies in
`CELESTIAL_TO_BIOME`), so a moon arrival is a bare descent onto the cratered surface.

**No control during the descent:** player input is locked while arriving. The launch
module freezes input, and the surface scene gates its pointer handlers and the morph
flick on `isArriving()` (exported from `surfaceWorld`) so a stray flick cannot morph
the ship out of ship form mid-drop. The amber surface HUD is held back through the
descent and fades in once down.

Code: `src/space/surfaceWorld.js` (`startArrival`, the arrival branch in
`updateMorph`, `renderArrivalAtmo`, `isArriving`) and `src/space/surfaceScene.js`
(the HUD fade and input gate). Distinct from the **New-game start** below (waking
sheltered in a moon interior), which is a separate onboarding spawn.

---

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
- **A pickup system** — `pickups[]` with `dropPickup`, collect-on-walkover at
  `PICKUP_RADIUS` (currently `hp`/`ammo` dropped by killed enemies). This is the
  seed of loot/material collection — extend it from combat-drops to placed
  surface salvage + mined materials.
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

Deep ocean is **impassable**. Only **shallow water** (the rover wades / floats near shore)
and **lava** (the rover sinks in, `lavaSink`) are traversable. The barrier is in
`surfaceWorld.js`: `inDeepWater(x, y)` is true where a water biome's seabed sits below the
floating-hull rest line (`roverGroundH < WATER_LVL - MAX_WADE`, `MAX_WADE = DRAFT`), and both
the rover move and the on-foot figure move apply it per-axis (slide along the shoreline, zero
the velocity into the wall). Lava biomes carry `tempAmt = 0`, so they are never gated. The
shallow band depth is tunable via `MAX_WADE`. Verified: the rover wades to the deep boundary
and stops, never floating out onto open ocean. The combat combo step-in lunge is gated the same
way (no lunging into ocean if an arena overlaps a shore); the arena-confine clamp stays ungated
by design (it only pulls inward toward the on-land zone centre, and the movers are all gated, so
it never pushes into deeper water). Water-safe spawn: if a water biome's surface origin lands in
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
