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

> **AS-BUILT NOTE (2026-06-12):** on-foot combat is now **BUILT and live** in the
> open overworld (`prototypes/surface-view.html`) as **Surface Combat v2** -- the
> Smash/Grow model. See the section directly below. The spec from 2026-06-02
> onward (drag-to-aim record, fodder/boss roster) remains the design history for
> the separate [[Combat Prototype]] scene and the enemy-roster questions it left
> open.

> **DISAMBIGUATION (2026-06-17):** "on-foot" in this doc has historically meant the
> morph's OWN surface fighting (Surface Combat v2 above: the walker form, the smash
> coup, greatsword / heavybolt on the action button). That is SEPARATE from the
> **on-foot starfarer** - leaving the morph entirely for the small voxel figure,
> which auto-shoots a per-starfarer rolled rifle / pistol and has NO smash. That
> figure and its combat are the [[On-Foot Starfarer Arc]] (the figure + exit /
> enter shipped 2026-06-17; its auto-shoot is step 4, not yet built). Where this
> doc says "on-foot combat" it means the morph / walker, not the starfarer figure.

---

## SURFACE COMBAT v2 — AS BUILT (2026-06-11 → 12)

**Status:** LIVE in surface-view. The Dragon Quest **Smash/Grow** model, built
ground-up across one arc: _you only attack when stopped; moving cancels the
string; movement is survival, standing still is damage._ Encounter zones seal a
hard energy-wall arena; the wave fights inside; a **killing blow** launches the
body into **pinball** off the wall (survivors hold position -- knockback is a
kill effect now, not a per-hit shove); kills charge the **SMASH meter** for a
screen-clearing coup de grâce; HP 0 is a DOWNED beat that releases the seal.
(Since Grade Arc S3 the player's pool is the ARMOR-graded max with a shield
barrier that drains first -- [[Grade System]]; the feel layer here is
unchanged.)

> **Reference + loot.** DRAGON QUEST Smash/Grow is Square Enix's mobile roguelite
> (released 2026-04-21) -- the live reference for this combat. As of 2026-06-20 a
> **killing blow also drops loot** (Glint always, a rare Warp Core), swept up when
> the arena clears; the drop -> collect -> bank loop lives in [[Economy & Loot]].

### The string contract (`src/space/combatCore.js`)

A weapon is an ordered **string of steps**, each a full swing with its own
duration — not a uniform cycle:

- `seq · dur · strikeAt` — the damage instant sits **exactly on the animation's
  impact frame** (a harness assertion locks anim↔strike alignment forever; the
  old `windups` offset is deleted).
- `stepIn` — a **real world-space stride** toward the mark through the wind-up
  (the gap-closer; knockback used to push the target out of the next hit's
  reach — the combo defeated itself).
- `grace` (0.5s) — the string survives the target briefly opening a gap (striding out of reach)
  instead of hard-resetting on one empty frame (the old reset is why the
  finisher _never fired in play_: measured 92% idle / 8% hit-1 / 0% finisher).
- `rest` — a settle beat after the finisher; the bot drops to the live carry
  stance before the string loops.

**Greatsword** (engages ~40u): RISING CUT 0.46s → **BOOSTER AERIAL CUT** 0.52s
(leap, descending sweep crosses mid-air in 8% of the move) → **BOOSTER SLAM**
0.8s (rocket up, apex hang at full lift, the crash drives through in 10% into
the deepest plant in the kit -- the pinball beat, now a launch **on a kill only**).

**Heavy bolt** (engages ~100u — a real ranged identity): SLUG 0.55s → SLUG →
**MORTAR LOB** 0.95s. Slugs fire **LONG BOLTS — real projectiles** (340 u/s)
from the bore mouth down the barrel line (the line the barrel is drawn on),
with a simple lead solve (mark position + velocity × time-of-flight) so a
moving target meets the round; the bolt **carries the punch** — damage, knock
along its line, the impact pop, and the hitstop bite land **on arrival** (the
lob's grammar), and a clean miss flies the lane and fizzles at max range. The
lob is a charged ballistic shell (solved to land on the mark in 0.9s) whose
**blast** is the AoE finisher; like every attack it now **launches only the
enemies it kills** -- survivors in the radius take the damage but hold position.
_(2026-06-12: bolts replaced the
original hitscan tracer lines — Mac's call, and the right one.)_
The cannon **tracks** (heading ease ×30 vs the sword's weighty ×12) so the
bore is on target by the shot frame. In the surface-view prototype, weapon
switch lived on a toolbar (GREATSWORD | HEAVY BOLT | ⚙ debug drawer) and a
mid-fight swap re-armed the string; **morphing is combat-locked** (you fight in
the form you brought).

**Weapon selection + controls in the live game (2026-06-17).** Weapon-swap is
not a thing: the live scene has no swap toggle (the old DOM button is removed).
Both weapon strings remain in the code and `setPlayerWeapon` can still set the
equipped weapon, but the player does not choose it in the UI; it stays the
loadout default (greatsword) until a loadout system sets it. The equipped weapon
shows as the [[Surface HUD]] action button's center icon, and the SMASH coup de
grace is fired by that action button in combat (a tap when the meter is full),
not a separate SMASH button; the old on-canvas SMASH meter bar was removed too,
so the button's charge ring is the only smash readout. Extraction will live in
worldspace, not the HUD (and the TAKE OFF button is gone, so the surface has no
DOM controls). See [[Surface HUD]].

### The feel layer (surface-view)

- **Hitstop per beat** (the blade/slug BITES): melee 0.045 / 0.05 / 0.12;
  slug 0.045; lob landing 0.13. World dt crawls to 8%; smear and flash decay
  on real time so they burn through the freeze.
- **Directional camera punch** along the cut; the cannon kicks **backward**
  along the bore (recoil). Both are impulses with fast spring-back.
- Enemies **flinch** (hitT-driven recoil pitch), white **contact flash** on the
  slam and the blast, floating damage numbers (gold + big on heavies), blade
  smear ribbon + filled tapered slash crescents, muzzle flash (white core in a
  big amber bloom), **long bolts in flight** (white-hot core in an amber shell,
  fading two-segment tail, leading glow) with impact pops where rounds land,
  shell ejects, charge orb through the lob raise, shells burn a spark trail
  over the arc, expanding blast rings.
- The **attack indicator is truthful, per-weapon**: it eases to the LIVE
  step's actual reach (the old ring showed the max step's range — enemies
  'inside the ring' whiffed hits 1–2), showing the engagement radius at idle;
  the **cannon draws its firing LANE** — a wedge down the barrel line at the
  live step's range + arc (a circle was the wrong shape; slugs only hit the
  lane), widening + lengthening on the lob beat. String pips sit at a fixed
  south offset.
- **Hit reach = the per-step ring you aim with** (`range + ENEMY_R`; fixed
  2026-06-19, `6404843`): the cone hit (`surfaceWorld` ~4213) tested the enemy
  CENTER against bare `w.range`, while the ring (above) + the swing visual both
  reach `range + ENEMY_R` -- a 6u dead shell where an enemy inside the ring,
  visibly under the blade, took no hit (the "in range but no hit" finisher
  whiffs + the general melee non-registration). Now the hit reaches `range +
ENEMY_R`, matching the per-step ring + visual and consistent with the
  `comboReach` engage (the max step's `range + ENEMY_R`). The greatsword has one
  melee damage site (`applyHit` ~4222 behind that cone), so this also covers the
  heavy finisher (its launch is downstream of the same hit). _Audit ruled out
  knockback as a co-factor:_ a knock deviation relaxes toward the enemy's
  approach at 8/s (tau ~0.13s, ~12-14u max shove) and the AI re-closes (ground
  walk-in 36u/s) -- the dead shell was the
  cause.
- Glowing-tip **event markers**: spawn burst per enemy at the seal (red =
  telegraph attacker, amber = melee slammer), telegraph
  wind-up beacons.

### The enemy lifecycle — the contract future enemies inherit

Every enemy is one state object; new enemy KINDS only write a grounded-AI
branch — **everything below comes free** (the bounce-and-fade dynamic Mac
called out lives here, so future roster work builds on it, not beside it):

- **Fields:** `x y z · vx vy vz · heading walkPh · hp hitT · dead deadT
fadeT · kind · launched hitCd` (+ MELEE: `slamT slamX slamY
slamRec`; + RANGED: `chargeT shotsLeft fireT muzzleT aimX aimY volleyCd`).
  `ENEMY_HP 60 · ENEMY_R 6`; spawn ring 0.45–0.85 × arena
  radius, **~1 in 3 ranged**; every spawn fires a red seal beacon.
- **Hit reaction:** a hit sets `hitT` (slug 0.14 / melee 0.18 / blast 0.22)
  → white flash + a recoil **flinch** pitch (−0.5 · hitT/0.18) in the body
  draw. **Knockback is gated on the kill** (2026-06-19): a survivor takes the
  damage + flash but NO velocity -- it holds position; only the killing blow
  adds knock into `vx/vy`, and that is what carries the body into the
  launch/pinball. `applyHit`'s `knockOnlyOnKill` flag enforces this on every
  player attack; enemy fire vs the player still knocks on every hit.
- **LAUNCHED (the pinball):** a body is launched **only when killed** -- every
  kill path (melee, slug, blast, the coup, a chain kill) sets `launched` + a
  `vz` pop; the old finisher-launches-everyone behavior is gone. While
  `launched > 0`, **physics owns the body — the AI is suspended**. It arcs on
  `vz` under gravity, drags out at e^(−1.7t), **tumbles** (heading += 11/s),
  and **bounces off the energy wall** via `bounceInArena` (restitution 0.6, a
  spark burst + camera shake, z popped ≥ 3 so the ricochet reads airborne). A
  flying body **bowls through the pack**: any grounded enemy within 2.2 × R
  eats 8 chip damage (chain kills charge SMASH) and the carrier keeps 0.6×. A
  **melee** body is launched by the shove (0.7s, vz 28, a 90-impulse radial +
  0.4 × the carrier's velocity); a **stationary Lancer holds its ground** --
  the chain only launches it if that chip damage KILLS it (then the
  death-pinball fires). It **settles** (grounded + speed < 9) and the AI
  resumes.
- **Death → the fade:** every kill path routes through one
  `killEnemy(e, charge = true)` helper (2026-06-20) -- it sets `dead = true` +
  `deadT`, charges the SMASH meter, and drops loot ([[Economy & Loot]]); the
  **coup passes `charge = false`** so it cannot recharge its own meter.
  **Corpses run no AI
  and no separation** (they hold position — the depth probe exploits this).
  The fade **waits for the body to land**: `fadeT` only accrues while
  `launched ≤ 0`, so a body killed mid-flight completes its full arc and
  wall bounces FIRST, then fades over **0.4s** (body + shadow alpha
  1 − fadeT/0.4). The wave clears only when every corpse has faded > 0.4 —
  the arena release never pops visible bodies.
- **Kinds today:** `melee` (booster-slam morph) and `ranged` (Lancer) -- the
  two combat morphs detailed in the next section. (They replaced the
  prototype-era `hop` slime + `tele` lunger, 2026-06-18.)

### The two combat morphs -- AS BUILT (2026-06-18)

The wave is two enemy kinds, both **morphs that carry a weapon** (bench parity:
the same articulated rig + greatsword / heavybolt as the player). Built + tuned
in `surface-view.html`, then ported 1-to-1 into the runtime
(`src/space/surfaceWorld.js`, `a462b99`). Roughly **1 in 3 is a Lancer**; the
rest are melee slammers.

**MELEE slammer** (the heavy-hit morph): walks in from range at `MELEE_WALK 36`
ground speed (changed 2026-06-21: the old booster-hop approach -- `vz 56` -- is
removed; it now walks the whole way in), and at `d < 16`
ROOTS to commit a **booster-slam** -- the greatsword's seq-2 finisher played at
natural speed. A **growing red circle** (radius `SLAM_R 30`) telegraphs at your
spot: a fixed full-radius boundary ring with a fill that grows to meet it over
the wind-up (`SLAM_TOTAL` = a 1.0s lead + the rocket-up). Step off the circle
before the fill lands. The crash (the seq-2 strike frame) hits for **18**
in-radius, knocks you back (175 impulse), freezes (the slam's hitstop), and
pulses the get-hit vignette; then a recovery tail (`SLAM_REC`) plays out, still
rooted, before it acts again (1.7s cooldown). The Smash/Grow read: clear the
circle, punish the rooted recovery.

**RANGED Lancer** (the ranged-threat morph): carries the **heavy bolt**, faces
you the whole time, and is a **STATIONARY turret** -- it roots where it spawns
and never repositions (changed 2026-06-19: the old booster-hop kiting to hold a
`0.62R-0.95R` band -- retreat when crowded, close when too far, strafe in-band --
is removed; only the bore tracks you). It **charges a 3-round volley**. The charge
(1.0s) LOCKS the aim onto your spot at ignition and draws a **long aim-lane
telegraph**: a fixed faint full beam from the bore down the locked firing line to
the arena wall, plus a bright charge fill that races along it to the wall as the
wind-up completes. It fires the instant the fill lands. The volley is **3 rounds,
0.16s apart, straight down the locked lane** (no per-shot re-tracking, no lead),
so the lane is honest: clear it during the charge to dodge, exactly like stepping
out of the slam circle. Each round is a real projectile (`dmg 9`, knock 70; the
player's bolt via `spawnBolt` / `updateBolts`); then it **reloads in place**
(`volleyCd 1.7-2.3s`) and charges the next volley. Because it never moves it is
also **excluded from the pack separation push** (a crowding enemy can't shove it;
others still avoid it). You dodge by clearing the lane and breaking line; the
Lancer holds its spot.

**Why the locked lane (not a lead).** The Lancer used to re-track + lead each
shot; the lane telegraph is the analog of the slam circle done as a LINE -- a
fixed boundary that a growing fill races to meet. Firing down the locked aim
makes the telegraph truthful: where the beam shows is where the rounds go, so the
dodge is "clear the lane during the charge," not "juke at fire time vs a tracking
lead." (Locked + approved 2026-06-18.)

**FX (both carry the player's combat-FX vocabulary, recolored hostile).** Enemies
have NO booster plumes (removed 2026-06-21 -- no jets on movement, on the slam, or
on knockback; the slam still rockets the body up, just without a plume). The slam circle +
the aim-lane telegraphs; the Lancer's swelling bore **charge orb** + a hard
**muzzle flash** per round (the blaster is now **audible** too -- a charge wind-up
telegraph + a harsh per-round shot, hostile-coded vs the player's heavybolt; see
[[Sound]]); **red bolts** in flight (the player's slug draw in
hostile red). Enemy rounds run the same `updateBolts` law against a
**player-shaped target adapter** (HP is a scalar in combat), so a hit deals
damage + knock + the sharp red **get-hit edge-vignette**; rounds that leave the
ring are dropped. Weapon split: Lancer = `heavybolt`, slammer = `greatsword`.

### Encounters (`src/space/encounterZones.js`)

- `ZONE_CHANCE 0.36`, cell 320 — measured **~1 encounter per 980u** of travel
  (was ~1890 at 0.18). `CELL_JITTER 0.3` caps centre wander so adjacent zones
  can never **stack** (min centre distance ≥ max radius; stacking tripped the
  one-fight-at-a-time stress invariant and meant back-to-back fights with no
  travel).
- Every undiscovered zone shows a landmark — a breathing holo ring + a tall
  pulsing cyan beacon — **split by where you are** (2026-06-19), and **never on gas
  giants** (no ground combat). The **ring** (the arena bounds, a ground ellipse)
  shows only when **grounded** (`onFoot || morphS <= 0.5`) — it would otherwise sit
  over the cloud deck in flight. The **beacon** shows only in **free flight**
  (`morphS > 0.5 && arrivalT == null && exitT == null`), so fights stay **spottable
  from the air** while you cruise, but it stays out of the scripted arrival /
  take-off (no clutter over the cloudy descent/ascent). Unfightable centres (water /
  cliff) never advertise; sealed/cleared zones go dark. The seal stays walker-only
  by design: spot from the air → land → morph → step in.

### Animation engineering (rover.js — the rules that hold it together)

- **Snap timing:** ~40% committed load, the entire positional travel crossing
  in **8–12%** at contact, overshoot, settle — never evenly-spaced keys.
- **The weld, completed:** the greatsword is welded to the forearm; the heavy
  bolt is a **rigid mass** — its faces are tagged and take ONE transform per
  body pass, sampled at the stock anchor. The per-point height-blended twist
  scissored the cannon about its own length every stride, and the z>9 lean
  gate (which the bobbing gun crossed each step) crawled a kink along the
  barrel — _the walking wiggle_. Proof: stock↔muzzle distance variation over a
  full stride, **1.283 → 0.000000** model units (0.813 → 0 at full aim). The
  shoulder pad + recoil ram keep their articulation (the mechanism _between_
  body and gun); muzzle/receiver exports ride the same transforms so the flash
  stays glued mid-stride.
- **The pose snapshot:** `walkerPose` is a shared singleton and the depth
  split renders behind-the-player enemies between the player's build and the
  emitter block — every player emitter (smear, plumes, muzzle, sprite lift)
  reads an immediate **snapshot** (`pSnap`), so an enemy build can never steal
  the player's anchors mid-frame.
- Walk speed: walker MAX 72 → **54** (the gait cadence derives from real
  speed, so the legs slowed in perfect sync — zero animation edits, bench
  parity intact).
- **Bench parity is law:** the weapon is equipped whenever the walker is up
  (m > 0.5) for player _and_ enemies; stance/carry/run formulas mirror the
  editor's contract exactly.

### Coverage & proofs

137 rig invariants (lockstep reach computed against the cap, velocity
continuity, weld) + 39 combat-core (incl. the anim↔strike lock, loop firing
exactness, grace/rest structure) + 26 zone assertions. Driven-playtest matrix:
string runs through to the slam (equal per-step time share), morph lock holds,
cancel-on-move exact, both weapons NaN-free, coup/re-engage/defeat clean, FX
pools bounded and drained on arena clear.

### The dials (tune by hand, one number each)

Per-step `dur / strikeAt / dmg / range / knock / arc / stepIn`, string `grace
/ rest`, hitstop table, camera kick strengths, walk MAX, `ZONE_CHANCE` /
`CELL_JITTER`, landmark brightness/height, lob flight time + blast radius.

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

> **As-built (2026-06-18):** the live wave is the two combat morphs (melee
> slammer + ranged Lancer) documented under SURFACE COMBAT v2 above. The
> Fodder / Boss framing below is the original design intent -- the slammer is
> the close threat, the Lancer the telegraphed ranged threat.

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
