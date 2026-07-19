# Ship Combat (Stargrim)

**Status:** INTEGRATED (playable), 2026-05-31. The space-combat model: how the
player's ship fights in flight. **Identity LOCKED.** Built in the Ship Tuner's
COMBAT mode, then **ported 1:1 into the flight prototype** (`prototypes/space-flight-prototype.html`),
where it now runs against the real flight model + procedural world, and rode into the live runtime with the flight scene via the [[Shell Arc]]. That scene was `src/space/flightScene.js` at the time; the forward-perspective FlightScene has since been retired and the live scene under the `'flight'` key is the top-down `src/space/vesselScene.js` (see [[Vessel Integration Arc]]). Covers: phase 1
(combat stats), phase 2 piece 1 (the flank duel: ease-in, locked close range,
continuous orbit/flank, vertical dodge), phase 3 weapon #1 (pulse beam off the
hardpoints), and **lane mode piece 1** (the no-rotation lane shell). Hardpoints
auto-deploy on engage / stow on end. Distinct from the on-foot [[Combat Prototype]]
(ground combat) - this is the ship-in-flight layer.

**Integration (Mac, 2026-05-31, "feel so good"):** in the flight prototype the
flight control is 1:1 with the tuner (joystick steers via weighted turnRate +
strafes, swipe throttles only - no swipe-rotation), the procedural ship sprite +
plume replace the placeholder, and the motion-feel effects are ported (camera speed
rumble, dust motion-streaks + shaded debris chunks). FIGHT toggles combat, DUEL/LANE
toggles mode, SWITCH cycles targets. Combat owns the camera during engagement
(gates the flight turn/traverse/collision); enemies are real procedural ships that
share the prototype camera projection.

**Still placeholder / parked:** enemy HP/death/loot, per-angle fire thinning (duel
piece 2), boss limbs, and the lane fly-in crowd + wave cadence (lane piece 2). These
get built once the surrounding game systems (real enemies, loot) are wired.

**Audit watch-items (minor, no bug):** `switchTarget` in lane reuses the duel's
`startDuel` orbit setup (harmless now; rework with lane target handling in lane
piece 2). `combatLean` isn't decayed during lane-engaged (unused there). In the
flight prototype, opening the map overlay (`m`) while engaged is an untested
interaction (no crash); camera rumble jitters incoming-bullet visuals ~1px vs their
rumble-free hit position (cosmetic, as in the tuner). Repo gate
(lint/typecheck/format/build) green; each integration piece headless-smoked.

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
space shooters. **Two combat modes:** the flank duel (single source / boss) and
lane mode (multiple opponents). Plus boss limbs as a layer on the duel.

**1. Standard combat - fixed-camera flank duel.**

- Closing on an enemy (within `ENGAGE_RANGE`) eases you into a duel on one screen.
  The enemy is a **real ship from afar** in the approach, scaled by distance so it
  grows as you close; crossing `ENGAGE_RANGE` does **not hard-stop** - a short
  ease-in (`ENGAGE_BLEND_MS`) dollies the camera in along the approach radial (the
  world keeps streaming) while the enemy sprite slides + grows into the framed
  anchor, then the locked duel takes over. In the duel the camera **heading is
  frozen** (never rotates) and the enemy is framed ahead, pivoting to face you. The
  camera **orbits the enemy as its anchor**, so the motion feel applies on the flank
  axis: flanking pans the dust + stars around it, rumble + plume stay live. Only the
  enemy's facing changes (front / side / rear), not the framing - it never spins.
  You **auto-fire** at the enemy.
- **Range is LOCKED at the close phase (CANON, 2026-05-31).** Throttle no longer
  moves you in/out - you cannot push in or back off, and a stray pulse/stop can't
  change the speed feel (the duel runs at a fixed cruise so rumble/plume stay
  live). The duel sits at `DUEL_START_RANGE` (live-tunable as the lock distance);
  `RANGE_RATE` / `DUEL_MIN_RANGE` / `DUEL_MAX_RANGE` are now inert in combat.
  Controls are flank (left/right) + vertical dodge (up/down) only. (Supersedes the
  earlier "throttle = range" model below.)
- **Strafe = analog flank + dodge.** Lean the stick to **ease around** the enemy
  (front -> flank -> rear) at a speed set by how far you lean - the same smooth
  feel as the flight turn, no hard press. Rotation is **continuous - no hard
  limit**: keep leaning and you circle the enemy forever (past the rear wraps to
  the other flank). A small deadzone keeps quick jukes as
  pure dodge; the springy screen-offset gives the snappy lateral dodge on top. The
  enemy re-renders from that facing (discrete front / side / rear views, not a
  spin), so position is tactical. Up / down is vertical dodge.
- Committed until the enemy is dead - no flee, no disengage.
- This mode is for **single-source / boss** fights. Facing **multiple opponents**
  is handled by Lane mode below (not the in-duel tap-to-switch).

**2. Boss encounters - destructible limbs.**

- Larger enemies have separate **limbs** that must be damaged; damaging limbs
  slowly **drains the boss's health**.
- **Tapping a highlighted limb** reorients + locks onto that limb.

**3. Lane mode - one lane, multiple opponents (DRAFT, not built).**

The arcade-shooter counterpart to the duel, for when you face many ships at once.

- **Same entry as the duel:** you lock onto a lead enemy in the distance and ease
  in with the same approach + ease-in + hard stop. On entering (the engage), **other
  ships fly in** if applicable - the engagement populates the lane.
- **No rotation / no flank.** Unlike the duel you do **not** orbit; the framing is a
  single fixed lane. Left/right is pure **strafe/dodge within the lane** (the ship
  moves in the lane), not flank - the orbital camera is off here.
- Same forward framing + auto-fire; you dodge incoming fire and clear the opponents
  that stream into the lane.
- Open: exact opponent cadence (one-at-a-time vs several at once), lane bounds, how
  it picks the lead target. Intentionally **not fleshed out yet** - this captures the
  direction only.

**Shared rules (CANON):**

- Enemies fire **bullets the player dodges by maneuvering** - the flight feel is
  the defense.
- Destroyed enemies can **drop resources + loot**.
- **No health regen, no health pickups.** Damage is permanent within a run; you
  survive by not getting hit and by extracting, never by healing. Reinforces the
  hardcore-survival spine ([[Game Vision]], [[Universe Objects]]).

**Engagement (CANON).** Closing inside `ENGAGE_RANGE` eases you into a fixed-camera
duel (a Star Fox boss pass): a short ease-in dollies the camera to the lock
distance (the world keeps streaming), then the **heading never rotates** and the
enemy is framed on a fixed screen anchor. The camera **orbits that anchor** as you
flank, so the motion feel applies on the flank axis - flanking pans the starfield +
dust around the enemy - while rumble + plume stay live. It feels like maneuvering
at speed around the enemy, not a frozen diorama. **Range is locked** at the close
phase (you cannot push in or back off), so there are two controls: **analog flank**
(lean to ease around the enemy front -> flank -> rear, proportional to deflection,
continuous - keep leaning and you circle forever; quick jukes just dodge by
banking) and **up/down = vertical dodge**. The enemy pivots to face you and
re-renders from discrete front / side / rear views as you flank (no camera spin).
Position is tactical: the flank / rear is where fewer guns bear on you and where
boss limbs get exposed. You cannot flee, turn away, or disengage; the fight ends
only when the enemy dies. Commit, maneuver, do not run.

Control mapping (LOCKED): left/right = **analog flank** - lean to ease around the
enemy at a speed proportional to deflection (the same smooth feel as the flight
turn), continuous (keep leaning to circle past the rear and round again), with a
small deadzone so micro-jukes stay pure dodge and the ship banks into the lean;
up/down = vertical dodge. **Range is locked** at the close phase - throttle does
not move you in or out. Because flanking must reveal the enemy's side / rear, the
duel enemy is a **real procedural ship** ([[Ships]]) rendered per facing.

> Superseded: earlier cuts modelled combat as free-flight positioning with a
> build/decay lock, a constrained turn, an orbit-at-range model, a fully static
> head-to-head, and briefly a throttle = range duel. The fixed-camera flank duel
> above (orbital camera anchored on the enemy, **range locked** at the close phase,
> continuous flank + vertical dodge) supersedes them all; the flight motion feel
> (dust, rumble, plume) carries through it.

---

## How it plugs into what exists

Almost nothing is from scratch - this arc mostly wires existing pieces together:

- **Flight feel** (Ship Tuner, [[Space Integration Arc]]): the approach + ease-in, and the duel's flank + vertical-dodge (strafe), with the motion feel carried through.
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
covered by `test-harness/tests/ship-stats.test.mjs` (19 checks, in `test:fast`), and
shown in the Ship Tuner's COMBAT mode readout (FP / DUR / AGI). The absolute
HP / DPS scale is NOT baked into the stat function (it returns multipliers around
the Fighter baseline) - it lives in the combat sandbox. Exact numbers OPEN.

---

## Build phases (PROPOSED, one-by-one)

Same discipline as the ship work: design -> build -> tune -> lock -> next.

1. **Combat stats** - BUILT. firepower + durability in `shipStats` (+ harness, in
   the Tuner's COMBAT readout). Model A locked.
2. **Combat core (fixed-camera flank duel)** - BUILDING (COMBAT mode), one piece
   at a time:
   - **Piece 1 - BUILT.** Approach in free flight with the enemy visible as a real
     ship from afar (scaled by distance); closing inside `ENGAGE_RANGE` **eases**
     into the duel (`ENGAGE_BLEND_MS` dolly-in + sprite slide, not a hard stop).
     Range is **locked** at the close phase (throttle disabled in/out); left/right is
     pure analog flank that pans the world (the ship no longer slides laterally - it
     **banks** into the lean), up/down is vertical dodge, auto-fire back, no
     disengage. The enemy is a **real procedural ship** (one per target) rendered per
     facing (front / side / rear) and scaled by range. Sliders: FIRE_RATE,
     ENGAGE_RANGE, ENGAGE_BLEND_MS, ENEMY_FIRE_RATE, BULLET_SPEED, HIT_RADIUS,
     DUEL_START_RANGE (lock distance), FLANK_RATE, FLANK_DEADZONE, FRONT_ARC,
     REAR_ARC, ENEMY_Y_FRAC, ENEMY_SCALE_REF, TARGET_COUNT. (RANGE_RATE /
     DUEL_MIN/MAX_RANGE inert since the range lock.)
   - **Piece 2 - next.** Incoming fire that thins / changes by your angle (front
     dangerous, flank / rear safer).
   - **Piece 3 - later.** Boss limbs exposed by flanking.
   Incoming fire + enemy HP / death / loot are still placeholders (phase 4); arm /
   orbital firing visuals are phase 3.
3. **Hardpoint firing visuals** - BUILDING. The weapons fire from the actual
   deployed hardpoint pods (positions derived from the rear layout: `HP_BAY_Y`
   reach `HP_REACH`), one bolt per pod at the fire rate.
   - **Pulse beam (weapon type #1) - BUILT.** A non-continuous burst of pulsar
     energy: a detailed bolt that travels pod -> enemy (hot core -> sheath -> outer
     glow + pulsar nodes + head bloom + impact burst), coloured from the ship's own
     engine glow ramp (the plume colour). Tunables: FIRE_RATE, PULSE_TRAVEL_MS,
     PULSE_LEN. Fires only while the pods are deployed (combat-driven).
   - More weapon types + the orbital-system firing visuals: later, one-by-one, at
     the plume fidelity bar.
4. **Enemies** - procedural ships as foes: simple approach / strafe AI,
   dodgeable enemy bullets, taking damage (damage states) -> destruction (death
   state) + loot drop.
5. **Bosses** - a larger enemy with destructible, tappable highlighted limbs;
   limb damage drains boss HP.
6. **Feedback + overheat** - lock UI, hit feedback, overheat under sustained
   fire, loot pickup.

---

## Open decisions (OPEN)

- **Duel tuning:** lock distance (`DUEL_START_RANGE`), ease-in time, flank rate / deadzone, facing arcs, enemy scale + anchor, fire rate / bullet speed / hit radius. Tune in the sandbox.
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
- **Engagement control:** RESOLVED + BUILT - fixed-camera flank duel: range locked
  at the close phase, continuous analog flank on left/right, vertical dodge on
  up/down, auto-fire, no disengage. (The throttle=range / static head-to-head /
  orbit-at-range / constrained-turn / positioning-lock cuts were superseded.)
- **Disengage / extract:** RESOLVED - **you don't.** No extract from a fight; an
  engagement ends only when the enemy is destroyed (phase 4) or you die. Fits the
  hardcore nature.
