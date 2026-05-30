# Combat Prototype

**Status:** PROTOTYPE / PLAYABLE (2026-05-29). Mechanics feel locked-good; **design direction is intentionally open.** What the combat is FOR - its fantasy, core loop, and what the player optimizes - is an unresolved design question we are deliberately sitting on. This doc records what is BUILT, not a committed design.

**Surface:** `prototypes/combat-prototype.html` (root, registered in `vite.config.js`). Live: `https://lattymoy.github.io/project-pace/prototypes/combat-prototype.html`.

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

| key | type | role |
|---|---|---|
| pistol | ranged, semi | medium range, moderate fire rate |
| rifle | ranged, auto | long range, high fire rate, two-handed (foregrip) |
| machete | melee | short range, high damage |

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

## Controls

Mobile-first; works on desktop via mouse + buttons.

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
