# Ship Combat (Stargrim)

**Status:** BUILDING, started 2026-05-30. The space-combat model: how the
player's ship fights in flight. **Identity LOCKED**; **Phases 1 (combat stats) + 2 (lock +
auto-fire core) are BUILT** in the Ship Tuner's COMBAT mode; phases 3-6 below
are PROPOSED. Distinct from the on-foot [[Combat Prototype]] (ground combat) - this
is the ship-in-flight layer.

Sources: [[Game Vision]], [[Ships]] (stats + form), [[Ship Sprite System]],
[[Universe Objects]] (enemies, loot / resources), [[Space Integration Arc]]
(flight).

> Labels (same as [[Ships]] / [[Universe Objects]]): **CANON** = Mac's stated
> vision, do not contradict. **PROPOSED** = a framework drafted for ratification.
> **OPEN** = unresolved, do not invent past it.

---

## Identity (CANON)

Fought in the forward chase-cam flight (the [[Ship Sprite System]] ship under
the tuned flight feel). Arcade space combat, inspiration from modern arcade
space shooters. Two encounter types:

**1. Standard combat - position to lock.**

- Positioning the ship onto a target builds an **auto lock-on**; once locked the
  hardpoint **auto-fires**. The player flies and positions; the weapon fires
  itself.
- Moving away from the target slowly **drains the lock** until it breaks - you
  have to stay on it to keep firing.
- **Multiple targets:** a button tap reorients onto another target (switch lock).

**2. Boss encounters - destructible limbs.**

- Larger enemies have separate **limbs** that must be damaged; damaging limbs
  slowly **drains the boss's health**.
- **Tapping a highlighted limb** reorients + locks onto that limb.

**Shared rules (CANON):**

- Enemies fire **bullets the player dodges by maneuvering** - the flight feel is
  the defense.
- Destroyed enemies can **drop resources + loot**.
- **No health regen, no health pickups.** Damage is permanent within a run; you
  survive by not getting hit and by extracting, never by healing. Reinforces the
  hardcore-survival spine ([[Game Vision]], [[Universe Objects]]).

**Engagement lock (CANON).** Combat is NOT free flight. Acquiring a target locks
you into the engagement: the viewpoint holds on the enemy and you cannot turn
away to outrun it. You fight by **maneuvering within the engagement** - strafing,
closing, backing off, dodging incoming fire - never by fleeing. Turning is no
longer an escape; the only thing that loosens the lock is **range** (peeling away
drains it, per the standard-combat rule above). This is where the ship's
maneuvering / flight feel becomes the core of combat, and it fits the hardcore
spine: you commit to the fight, you do not get to run. (Disengage by destroying
the enemy or by an explicit extract - NOT by turning. Exact extract rule OPEN.)

This reshapes the COMBAT-mode control scheme. Free flight (FEEL, and combat while
NOT yet engaged) traverses normally to approach. Once you close inside
`ENGAGE_RANGE` the engagement **latches** (no disengage) and motion switches to a
**relative model** around the enemy:
- **Throttle = range.** Pulse closes, stop backs off, cruise holds - eased and
  clamped to `[MIN_RANGE, MAX_RANGE]`, floored so you never fly through and
  ceilinged so you can never open far enough to flee.
- **Strafe (joystick) = orbit.** Lateral input circles the enemy at the held
  range; this is the dodging / repositioning maneuver.
- **Bounded turn to aim** is realized as an **eased auto-face**: the heading
  tracks the enemy (clamped to `ENGAGE_CONE`), so you stay aimed without the
  hard snap. (The first cut forced forward traverse + a hard heading clamp, which
  drove the ship through the target and spun it; that was replaced by this
  relative model.)
The phase-2 lock build/decay + auto-fire are unchanged (closing tightens lock,
backing off drains it).

---

## How it plugs into what exists

Almost nothing is from scratch - this arc mostly wires existing pieces together:

- **Flight feel** (Ship Tuner, [[Space Integration Arc]]): positioning + dodging.
- **Hardpoint** (arm / orbital, [[Ship Sprite System]]): the weapon that
  auto-fires; its firing visuals are the "hardpoint visuals" half of this arc.
- **Damage + death states** ([[Ship Sprite System]]): taking hits + destruction,
  driven by real combat HP instead of the editor's `damage` slider.
- **Movement stats** ([[Ships]]): combat **activates the deferred half** of
  `shipStats` - firepower + durability - completing it.
- **Enemies are procedural ships** (reuse the whole sprite system). Bosses are a
  new, larger structure with targetable limbs.
- **Loot** ties to the resource taxonomy (OPEN in [[Universe Objects]]).

---

## Combat stats (BUILT - model A)

The deferred half of `shipStats(spec)`, derived off the spec like the movement
stats (function legible in form):

- **firepower** - weapon-driven only. Armed (`weapons.style === 'hardpoint'` with
  a mount) gives a baseline auto-fire rate with a mild lift from engine
  `intensity` (weapon energy); unarmed ships read 0. Class does NOT scale damage.
- **durability** - hull-driven. `pow(weight, 0.85)` -> the HP multiplier the
  `damage` opt depletes; bigger hull is tankier.

**Model A (LOCKED):** hull = survive, weapon = damage. All armed ships hit about
the same; the hull only governs how well you apply it (agility / speed to hold
lock) and how much you can take (durability). Built in `src/sprite/ship/stats.js`,
covered by `test-harness/ship-stats.test.mjs` (19 checks, in `test:fast`), and
shown in the Ship Tuner's COMBAT mode readout (FP / DUR / AGI). The absolute
HP / DPS scale is NOT baked into the stat function (it returns multipliers around
the Fighter baseline) - it lives in the combat sandbox. Exact numbers OPEN.

---

## Build phases (PROPOSED, one-by-one)

Same discipline as the ship work: design -> build -> tune -> lock -> next.

1. **Combat stats** - BUILT. firepower + durability in `shipStats` (+ harness, in
   the Tuner's COMBAT readout). Model A locked.
2. **Lock + auto-fire core** - BUILT (COMBAT mode). Targets in the flight space;
   range + arc positional lock with build / decay; auto-fire at full lock; a
   switch-target button; and the **relative engagement** (once committed: throttle
   = range floored/ceilinged, strafe = orbit, eased auto-face within the cone, no
   fly-through, no flee, no disengage). Lock + engage + range/orbit numbers are
   COMBAT sliders (tuned on device). Targets are placeholder blips and the
   firing tracer is a placeholder - the real arm / orbital visuals are phase 3.
3. **Hardpoint firing visuals** - the arm + orbital weapons actually firing
   (projectiles / beams, muzzle flash, travel, impacts) at the plume fidelity
   bar. Per system, one-by-one.
4. **Enemies** - procedural ships as foes: simple approach / strafe AI,
   dodgeable enemy bullets, taking damage (damage states) -> destruction (death
   state) + loot drop.
5. **Bosses** - a larger enemy with destructible, tappable highlighted limbs;
   limb damage drains boss HP.
6. **Feedback + overheat** - lock UI, hit feedback, overheat under sustained
   fire, loot pickup.

---

## Open decisions (OPEN)

- **Lock numbers:** range, firing arc, build + decay rates. Tune in the sandbox.
- **Lock trigger:** RESOLVED - range + firing arc (you must point at the target
  AND be close). Both are sliders; widen the arc toward pure-range if wanted.
- **Boss limbs:** how destructible limbs map onto / extend the procedural ship
  form. A boss is bigger than the generator currently builds - relates to the
  deferred Corvette / Flagship classes in [[Ship Sprite System]].
- **Loot / resources:** what drops and how it feeds survival - blocked on the
  resource taxonomy (OPEN in [[Universe Objects]]).
- **Where combat lives:** RESOLVED - a FEEL / COMBAT mode tab in the Ship Tuner.
- **Enemy AI depth:** approach patterns, strafing, formations - how smart foes
  are.
- **Engagement-lock control:** RESOLVED + BUILT - relative engagement motion:
  throttle = range (floored/ceilinged), strafe = orbit, eased auto-face within
  `ENGAGE_CONE` (bounded turn to aim). The earlier forced-forward + hard-clamp cut
  spun the ship and was replaced.
- **Disengage / extract:** RESOLVED - **you don't.** No extract from a fight; an
  engagement ends only when the enemy is destroyed (phase 4) or you die. Fits the
  hardcore nature.
