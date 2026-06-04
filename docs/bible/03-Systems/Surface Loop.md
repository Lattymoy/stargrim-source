# Surface Loop (Stargrim)

**Status:** DESIGN, started 2026-06-02. What the player DOES on a world's surface
— the moment-to-moment loop the rest of the game feeds into. This is the spine
named CANON in the synopsis: _"stranded on a dead world, scavenge a way to the
stars."_ Pairs with [[Surface Survival]] (the exposure pressure this loop runs
against) and feeds [[Ships]] / [[Starfarers]].

**Mostly not built** — the surface scene exists (side-on walk line, terrain,
combat, a pickup system) but the loop below — mining, loot-to-extract, interiors
— is the spec to build. Building blocks that already exist are flagged.

---

## The loop (CANON)

**Land → mine materials + find loot → survive (exposure + threats) → extract
alive.** Extraction-lite: getting the haul out matters — dying or cooking on the
surface costs what you were carrying. The three pressures:

- **Reward:** mineable materials + scattered loot on the surface.
- **Cost:** exposure (the [[Surface Survival]] drain) ticking the whole time,
  plus threats (wild creatures, enemies).
- **The out:** extract — get back to the ship with the haul before you die.

Exposure is what makes leaving a _decision_ instead of a formality: stay longer =
more haul = more risk of not making it back.

---

## Interiors: shelter as a spatial answer to exposure (LOCKED 2026-06-02)

The surface is a **side-on horizontal walk line**. Interiors are NOT a separate
top-down level or a scene transition — they are **sheltered STRETCHES of the same
walk line**, entered through a doorway / cave mouth you walk into. Step through →
the backdrop changes (sky hidden, enclosed look) and you're "inside"; walk back
out the way you came → exposed again. No transition machinery; it's one
continuous world with marked interior segments.

This turns exposure from "race a timer" into "manage your route between
shelters" — the moment-to-moment richness, from one drain value + safe/unsafe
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
follows the same logic: on in the exterior and in caves, off in a sealed interior
where it's safe.

Interiors are also _where the good stuff is_ — caverns to mine, buildings to
loot — so the player is pulled into them both for shelter AND reward, which is
the natural pacing: dash from the exposed open into a cavern, mine, catch your
breath, push on.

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

- **Side-on walk line + terrain** — `surfaceScene.js` (the ground-combat scene):
  horizontal `FLOOR_Y` movement, foreground formations / canyon walls, far/near
  parallax depth layers. A code comment at the rocky surface already notes
  _"(future: caves, settlements)"_ — interiors were anticipated.
- **A pickup system** — `pickups[]` with `dropPickup`, collect-on-walkover at
  `PICKUP_RADIUS` (currently `hp`/`ammo` dropped by killed enemies). This is the
  seed of loot/material collection — extend it from combat-drops to placed
  surface salvage + mined materials.
- **Combat** — enemies, weapons, the full ground-combat layer (the threat cost).
- **Exposure model** — specced in [[Surface Survival]] (hostility → temp/O₂
  readouts → drain); `shelterFactor` above is the interior hook into that drain.
- **NOT built:** mining, material/loot-as-objective (vs combat drop), interiors
  (doorways + sheltered stretches + backdrop swap), extraction (haul-out +
  lose-on-death), the moon-interior start.

---

## Open questions

- **Mining:** a node you stand at and hold to extract? A tool/weapon-slot action?
  How does it relate to the existing pickup-on-walkover (instant) model?
- **Extraction point:** return to the landed ship (already in the scene at level
  start)? A separate extract beacon? What exactly is lost on death — the run's
  haul only, or carried inventory too (ties [[Starfarers]] permadeath)?
- **Interior generation:** procedural along the walk line (doorways at seeded
  points), or authored set-pieces? How deep do interiors go (a short stretch vs a
  branching space)?
- **What's inside drives the pull** — caverns = mineable, buildings = loot/hub.
  Confirm the reward split so shelter and reward reinforce each other.
- **Threats inside vs outside** — do enemies/creatures follow you in, or are
  interiors safe from threats too (not just exposure)?

See [[Surface Survival]] (exposure + suits + helmet), [[Ships]] (the extract
target + the haul), [[Starfarers]] (the starter pick + permadeath stakes),
[[Universe Objects]] (the ecosystem gradient that sets each world's hostility).
