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

**1. Standard combat - stationary head-to-head.**

- Closing on an enemy (within `ENGAGE_RANGE`) **stops both combatants** into a
  fixed head-to-head on one screen: the camera is **frozen** (no rotation), the
  enemy is parked facing you, neither flies.
- You **auto-fire** at it. The **only** control is **strafing in 2D** (up / down /
  left / right) to dodge its incoming fire.
- Committed until the enemy is dead - no flee, no disengage.
- **Multiple enemies:** tap a button to switch which one you face.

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

**Engagement (CANON).** Combat is NOT flown. Closing inside `ENGAGE_RANGE` snaps
both combatants to a stop in a fixed head-to-head (a Star Fox boss stand-off):
camera locked, no rotation, no traverse. The **only** input is **strafe** (the 2D
screen offset) to weave through incoming fire while you auto-fire back. You cannot
move away, turn away, or disengage; the fight ends only when the enemy dies (or
you do). The strafe-dodge is where skill lives, and it fits the hardcore spine:
you commit, you do not get to run.

> Superseded this session: earlier cuts modelled combat as free-flight
> positioning with a build/decay lock, then a constrained turn, then an
> orbit-at-range model. All are replaced by the stationary head-to-head above.

---

## How it plugs into what exists

Almost nothing is from scratch - this arc mostly wires existing pieces together:

- **Flight feel** (Ship Tuner, [[Space Integration Arc]]): the approach, and the strafe-dodge in the duel.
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
2. **Combat core (stationary head-to-head)** - BUILT (COMBAT mode). Approach in
   free flight; closing inside `ENGAGE_RANGE` stops both into a fixed head-to-head
   (camera frozen, enemy parked), strafe in 2D to dodge, auto-fire back, switch-
   target button, no disengage. COMBAT sliders: FIRE_RATE, ENGAGE_RANGE,
   DUEL_RANGE, ENEMY_FIRE_RATE, BULLET_SPEED, HIT_RADIUS, TARGET_COUNT. Enemies +
   incoming fire are placeholders (real procedural-ship enemies = phase 4; arm /
   orbital firing visuals = phase 3).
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

- **Duel tuning:** ENGAGE_RANGE, DUEL_RANGE framing, enemy fire rate / bullet speed / hit radius, strafe bounds. Tune in the sandbox.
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
- **Engagement-lock control:** RESOLVED + BUILT - stationary head-to-head: both
  stop, camera frozen, 2D strafe to dodge, auto-fire back, no disengage. (The
  orbit-at-range / constrained-turn / positioning-lock cuts were superseded.)
- **Disengage / extract:** RESOLVED - **you don't.** No extract from a fight; an
  engagement ends only when the enemy is destroyed (phase 4) or you die. Fits the
  hardcore nature.
