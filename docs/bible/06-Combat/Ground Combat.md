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

---

## SURFACE COMBAT v2 — AS BUILT (2026-06-11 → 12)

**Status:** LIVE in surface-view. The Dragon Quest **Smash/Grow** model, built
ground-up across one arc: _you only attack when stopped; moving cancels the
string; movement is survival, standing still is damage._ Encounter zones seal a
hard energy-wall arena; the wave fights inside; the finisher launches bodies
into **pinball** off the wall; kills charge the **SMASH meter** for a
screen-clearing coup de grâce; HP 0 is a DOWNED beat that releases the seal.

### The string contract (`src/space/combatCore.js`)

A weapon is an ordered **string of steps**, each a full swing with its own
duration — not a uniform cycle:

- `seq · dur · strikeAt` — the damage instant sits **exactly on the animation's
  impact frame** (a harness assertion locks anim↔strike alignment forever; the
  old `windups` offset is deleted).
- `stepIn` — a **real world-space stride** toward the mark through the wind-up
  (the gap-closer; knockback used to push the target out of the next hit's
  reach — the combo defeated itself).
- `grace` (0.5s) — the string survives a full hopper hop-arc of target gap
  instead of hard-resetting on one empty frame (the old reset is why the
  finisher _never fired in play_: measured 92% idle / 8% hit-1 / 0% finisher).
- `rest` — a settle beat after the finisher; the bot drops to the live carry
  stance before the string loops.

**Greatsword** (engages ~40u): RISING CUT 0.46s → **BOOSTER AERIAL CUT** 0.52s
(leap, descending sweep crosses mid-air in 8% of the move) → **BOOSTER SLAM**
0.8s (rocket up, apex hang at full lift, the crash drives through in 10% into
the deepest plant in the kit — the launching pinball beat).

**Heavy bolt** (engages ~100u — a real ranged identity): SLUG 0.55s → SLUG →
**MORTAR LOB** 0.95s. Slugs fire **LONG BOLTS — real projectiles** (340 u/s)
from the bore mouth down the barrel line (the line the barrel is drawn on),
with a simple lead solve (mark position + velocity × time-of-flight) so a
hopping target meets the round; the bolt **carries the punch** — damage, knock
along its line, the impact pop, and the hitstop bite land **on arrival** (the
lob's grammar), and a clean miss flies the lane and fizzles at max range. The
lob is a charged ballistic shell (solved to land on the mark in 0.9s) whose
**blast** is the launching AoE finisher. *(2026-06-12: bolts replaced the
original hitscan tracer lines — Mac's call, and the right one.)*
The cannon **tracks** (heading ease ×30 vs the sword's weighty ×12) so the
bore is on target by the shot frame. Weapon switch lives on the toolbar
(GREATSWORD | HEAVY BOLT | ⚙ debug drawer); a mid-fight swap re-arms the
string; **morphing is combat-locked** (you fight in the form you brought).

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
- Glowing-tip **event markers**: spawn burst per enemy at the seal (red =
  telegraph attacker, amber = hopper), hopper approach-leap blips, telegraph
  wind-up beacons.

### The enemy lifecycle — the contract future enemies inherit

Every enemy is one state object; new enemy KINDS only write a grounded-AI
branch — **everything below comes free** (the bounce-and-fade dynamic Mac
called out lives here, so future roster work builds on it, not beside it):

- **Fields:** `x y z · vx vy vz · heading walkPh · hp hitT · dead deadT
  fadeT · kind · launched hitCd` (+ per-kind: `hop hopCd · teleT teleX teleY
  lungeT`). `ENEMY_HP 60 · ENEMY_R 6`; spawn ring 0.45–0.85 × arena radius,
  ~1 in 4 telegraph; every spawn fires a seal beacon (red = tele, amber =
  hopper).
- **Hit reaction:** a hit sets `hitT` (slug 0.14 / melee 0.18 / blast 0.22)
  → white flash + a recoil **flinch** pitch (−0.5 · hitT/0.18) in the body
  draw; knockback adds straight into `vx/vy`.
- **LAUNCHED (the pinball):** `launched > 0` means **physics owns the body
  — the AI is suspended**. It arcs on `vz` under gravity, drags out at
  e^(−1.7t), **tumbles** (heading += 11/s), and **bounces off the energy
  wall** via `bounceInArena` (restitution 0.6, a spark burst + camera shake,
  z popped ≥ 3 so the ricochet reads airborne). A flying body **bowls
  through the pack**: any grounded enemy within 2.2 × R takes a 90-impulse
  radial shove + 0.4 × the carrier's velocity, is itself launched (0.7s,
  vz 28), eats 8 chip damage (chain kills charge SMASH), and the carrier
  keeps 0.6× — the momentum chain. It **settles** (grounded + speed < 9) and
  the AI resumes.
- **Death → the fade:** `dead = true` starts `deadT`; **corpses run no AI
  and no separation** (they hold position — the depth probe exploits this).
  The fade **waits for the body to land**: `fadeT` only accrues while
  `launched ≤ 0`, so a body killed mid-flight completes its full arc and
  wall bounces FIRST, then fades over **0.4s** (body + shadow alpha
  1 − fadeT/0.4). The wave clears only when every corpse has faded > 0.4 —
  the arena release never pops visible bodies.
- **Kinds today:** `hop` (slime hopper — approach leaps from threat range
  with an amber blip, settle hops when adjacent, contact bite) and `tele`
  (telegraph attacker — commits a 0.65s ground-disc wind-up at the player's
  CURRENT spot with a red beacon, lunges, 1.7s cooldown). The Smash/Grow
  read: dash off the disc, punish the recovery.

### The roster — AS BUILT (walker-tier)

**SLIME HOPPER** (`kind: 'hop'` — ~3/4 of a wave, amber beacons). HP 60.
Approaches in **hops** (vz 40, cadence 0.55–0.95s); a committed approach-leap
from threat range (14 < d < 52) fires an amber blip — *they're jumping at
you*. Adjacent it settle-hops and **bites for 6** on contact. The fodder of
the pinball: light knocks slide it, the chain bowls it, the slam launches it.
Counter: it dies to the string; the threat is the *crowd*.

**TELEGRAPH ATTACKER** (`kind: 'tele'` — ~1/4 of a wave, red beacons). HP 60.
Closes to lunge range, then **roots and winds up 0.65s**, committing a red
ground disc at the player's position *at commit time* + a red beacon — then
**lunges at 150 u/s for 0.32s** and **bites 14** on connect (1.4s cooldown).
The Smash/Grow read: the disc marks where the hit lands — *dash off it,
punish the recovery*. The heavy threat that forces movement.

---

## BUGGY COMBAT — THE SELECTION (2026-06-12, spec to build)

**The form's law inverts Smash/Grow:** the walker deals damage *standing
still*; the buggy deals damage **moving** — the vehicle IS the weapon, and
*stopping* is the danger state. Same seal, same pinball, same lifecycle.

**Attack kit (the string, speed-gated):**
- **BULL RAM** — contact ≥ 70% top speed is a strike: damage + LAUNCH along
  the velocity line (the player's bumper is a pinball flipper). Below the
  gate, contact only shoves (and the pack can swarm a slow buggy).
- **DRIFT CUTTER** — the handbrake drift sweeps a side crescent (the light
  arc; the drift state already exists in the driving model).
- **BOOST SHUNT** *(the heavy)* — a short nitro burst that turns the next ram
  into the launching finisher: bigger knock, blast ring, the full hitstop
  bite. Charges like a step in the string (cooldown-paced, not stop-paced).

**Enemy selection (inherit the lifecycle; only grounded-AI branches are new):**
- **TUMBLER** (amber) — a rolling boulder-bot that charges in straight lines
  and *wall-bounces itself* (pinball-native; dueling rams). Mid HP.
- **POUNCER** (amber) — leaps onto the hull and clamps (a DoT tick); a drift
  or a wall-scrape shakes it. The reason to keep moving *sharply*.
- **CALTROP CRAB** (red) — scuttles ahead of the player's line and lays a
  spike patch (the telegraph-disc analog for wheels: read the patch, steer
  off it; driving it pops a tire-stagger slow).

## SHIP COMBAT — THE SELECTION (2026-06-12, spec to build)

**The form's law:** the ship fights the seal **from the air** —
*hover-to-fire*: holding position channels the guns (the stop-to-attack
analog), moving dodges the flak. The arena's energy wall caps as a dome.

**Attack kit (the string):**
- **TWIN RAIL** — paired long bolts down the nose lane while hovering (the
  slug grammar, already built: bolts, lead, impact-carried punch).
- **SCATTER FLAK** — a close-ring burst that shoves the swarm off the hull
  (the crowd-control light).
- **ORBITAL PIN** *(the heavy)* — a charged lance into the ground mark:
  blast ring + the full radial LAUNCH from above (the pinball beat, dropped
  vertically — bodies scatter off the dome wall).

**Enemy selection:**
- **AA THISTLE** (red) — a rooted ground turret that telegraphs **flak
  rings** in the air (the disc analog at altitude): hover off the ring,
  punish between volleys.
- **SKY MITE** (amber) — a chasing swarm; individually fodder, collectively
  the reason SCATTER FLAK exists. Launch-chains beautifully midair.
- **TETHER KITE** (red) — lashes the hull and **drags the ship down** toward
  the ground pack; sever it (focused rail damage) or out-boost the tether.

Both selections reuse: the seal/arena, the string contract (per-step `dur /
strikeAt / dmg / knock / arc`, grace, rest), the launched/pinball ownership +
momentum chain, land-then-fade, beacons (red = the threat that forces a read,
amber = the crowd), SMASH charging, and the DOWNED beat. A form's combat is
its **law + kit + roster** — everything else is already built.

### Encounters (`src/space/encounterZones.js`)

- `ZONE_CHANCE 0.36`, cell 320 — measured **~1 encounter per 980u** of travel
  (was ~1890 at 0.18). `CELL_JITTER 0.3` caps centre wander so adjacent zones
  can never **stack** (min centre distance ≥ max radius; stacking tripped the
  one-fight-at-a-time stress invariant and meant back-to-back fights with no
  travel).
- Every undiscovered zone shows an **always-on landmark** in every form — a
  breathing holo ring at the true arena bounds + a tall pulsing cyan beacon —
  so fights can be **spotted from the air** and flown to (they rendered
  _nothing_ before; flying never found combat). Unfightable centres (water /
  cliff) never advertise; sealed/cleared zones go dark. The seal stays
  walker-only by design: spot → land → morph → step in.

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
