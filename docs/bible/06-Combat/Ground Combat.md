# Ground Combat (Stargrim)

**Status:** DESIGN, started 2026-06-02. The committed design direction for
on-foot surface combat — resolving the question [[Combat Prototype]] explicitly
left open ("what the combat is FOR... we are deliberately sitting on it"). The
prototype is the as-built baseline (auto-fight, weapons, IK stance, pixel
bullets); this doc records what changes and why. Runs inside the [[Surface Loop]]
(combat is the _threat_ cost between you and the haul).

**Not built** — spec to build against. The prototype's mechanics (movement,
weapon render, bullets, casings, hitstop, screen-shake, the dynamic-aim lerp) are
the foundation; the firing INPUT and enemy roster are what's new.

---

## Firing model: drag-to-aim ranged, auto melee (TRIED → REVERTED 2026-06-04)

> **Status note:** drag-to-aim was built (auto-assist cone, second-finger aim,
> melee stays auto) and reverted the same session — Mac chose to **stay with the
> original auto-fire combat**. The spec below is kept as the record of what was
> tried; combat currently remains nearest-enemy AUTO-FIRE (both ranged + melee),
> as in [[Combat Prototype]]. Revisit only if the auto model proves too flat.

The prototype is **fully auto** — each tick finds the nearest enemy in range and
the player auto-attacks. That changes for ranged; melee stays auto.

**Ranged — drag to aim:**

- The player **drags to aim** the gun. Aim is **free 360°** (point anywhere), but
  **auto-assists toward nearby enemies** — the aim snaps/biases toward a nearby
  target so you don't need pixel-precision on a touchscreen.
- It **fires automatically only when an enemy is within the weapon's target range**
  in the aimed direction. No valid target in the cone → no shot (no dry-firing,
  no wasted ammo). So you keep the auto-FIRE feel (no fire button to mash), but
  you now **direct** it — the skill is pointing at the right threat, the
  convenience is it won't waste shots and helps your aim find enemies.
- This replaces the prototype's "nearest-enemy auto-target." The player chooses
  the target by where they drag; the gun handles the trigger.

**Melee — stays auto:** get within melee range and it swings on `attackCd`,
exactly as the prototype does now (with the existing hitstop + melee screen-shake
on impact). Melee is the automatic, get-close option; ranged is the directed one.

Reuses what's built: the existing `aimSmooth` dynamic-aim lerp already rotates the
gun toward a target in screen space (camera/bob independent, both facings) — the
drag just becomes the aim INPUT feeding that, instead of the auto-picked nearest
enemy. The facing gate (turn-to-face before firing) still applies.

---

## Enemy types (LOCKED 2026-06-02)

Two forms:

### Fodder

The basic enemy — what the prototype spawns now. Approaches, deals contact
damage, dies fast. Comes in numbers; the bread-and-butter threat. (The current
enemy is fodder.)

### Bosses — wind-up attacks

Bigger, tougher, and crucially **telegraphed**: a boss **winds up** before a big
attack — a readable tell (charge/anticipation pose + timing) that the player
reacts to. The wind-up is the whole point — it makes positioning and dodging
**matter** (you read the tell, get out of the way / reposition, punish the
recovery), turning a boss from a damage-sponge into a timing fight.

Pairs with what's built: the prototype already has **hitstop** and **melee
screen-shake** for impact weight — a boss's wind-up → landing hit is exactly the
beat those sell. Drag-to-aim ranged also gives the player the tool to punish a
boss's recovery window from range.

---

## Open questions

- **Aim input shape:** drag from the player (a virtual stick-style aim) vs drag
  anywhere on screen? How does the aim drag coexist with the **movement joystick**
  (left half = move, right half = aim)? This is the key control-layout question.
- **Auto-assist strength:** how hard does aim snap to enemies — soft bias, or
  near-lock when one's close? (Feel-dependent, tune by eye.)
- **Firing cadence under aim:** hold-aim = continuous fire on `fireRate` (current
  behaviour) confirmed? Or per-drag-gesture shots?
- **Boss wind-up vocabulary:** how many tell types, how long the window, what the
  punish is (free hits during recovery?), and do bosses have multiple attacks with
  distinct tells.
- **Fodder vs boss spawning:** when/where each appears (bosses gate progress? guard
  loot/mining nodes? show up on certain worlds?). Ties into [[Surface Loop]].
- **Does drag-to-aim change anything in ship combat?** ([[Ship Combat]] has its own
  engagement-lock model — keep them separate unless intentionally unified.)

See [[Combat Prototype]] (the as-built baseline), [[Surface Loop]] (combat as the
threat in the mine/loot/extract loop), [[Equipment Layering]] (weapon stance
render), [[Ship Combat]] (the separate space-combat model).
