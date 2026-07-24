# Morph Design — what Morphs ARE in the game

**Status:** SPEC COMPLETE — core settled (Q1-8, 2026-06-15) + the difficulty
model and the suit→Survivability resolution LOCKED (2026-06-16). Remaining work is
the few parked sub-system conversations (none blocking) + the eventual code. The
procedural genome (`[[Procedural Morphs]]`) is now understood as **cosmetic-only**
— it dresses morphs; the systems here are what make morphs a GAME. Built through
conversation, one question at a time.

This doc records DECISIONS as they're settled (one question at a time). Open
questions sit in the queue at the bottom. Nothing here is code yet.

---

## What we're building on (the existing substrate)

The genome already gives us latent structure these decisions can hang on:
- **Archetypes** — 10 families (cosmetic identity today; the natural peg for
  *class*).
- **Tiers** — NORMAL / ALIEN / EXOTIC, ~68/26/6% rarity (already shaped like a
  rarity/power ladder).
- **One identity, three forms** — a morph is the *machine*; rover / walker / ship
  are its modes. A "class" likely spans all three forms, not per-form.
- **Enemies are already morphs** — combat waves field rover-class bodies (the
  crimson `ENEMY_PAL`). "What enemy types use morphs" has a hook already.

---

## Decisions (settled)

### Naming convention (NEW — supersedes old terms everywhere going forward)
- **Morph** — the machine itself (unchanged).
- **Starship** — the flight form (formerly "ship").
- **Chassis** — the bipedal combat form (formerly "bot"/"walker").
- **Rover** — the ground-traversal form (formerly "buggy").
- **Starfarer** — an NPC who pilots a morph (existing term).

_(Code/asset rename is its own task — tracked for the integration arc, not done
in this design doc. Old terms in code: ship→starship, bot/walker→chassis,
buggy→rover.)_

### What a morph IS (Q1 — settled)
A morph is **the player's primary instrument of combat and of traversing
celestial bodies.** It is not a collectible toy or a pure cosmetic — it's the
thing you fight and travel in. **NPCs (Starfarers) pilot morphs too** — so the
morph is a category both the player and NPCs instantiate (player pilots one;
the world is full of others).

### Stakes / permanence (settled)
- **Morphs can be PERMANENTLY DESTROYED.** They are not respawning avatars.
- **Starfarers can be injured and can die.** (The crew is mortal too.)
- This creates the core upkeep loop: the player must carry **the right modules
  and crew** to maintain, repair, and resupply their **vessel** (the mothership)
  as they journey — scavenging resources in the field to keep everything running.
- So the game has real attrition: lose a morph, lose a crew member — these are
  permanent costs the player manages, not setbacks that undo themselves.

### Storage / acquisition (settled)
- The vessel has a **hangar** (upgradeable). Its upgrade level governs **how many
  morphs the player can store.**
- Morphs are **found in the field** and can be **rebuilt anew** (scavenge →
  rebuild). So the genome's procedural generation has a concrete job: it's how
  found/rebuilt morphs come to exist. The player builds up a stored set, bounded
  by hangar capacity.

### Classes (Q2 — SETTLED)
Three classes form the morph's **mechanical spine AND its cosmetic envelope** —
class carries rarity, combat role, *and* the visual build language. This replaces
the genome's old NORMAL/ALIEN/EXOTIC tier ladder (class IS the ladder now — no
separate tier axis).

- **Bantam** — lightweight, **common**. Fast, fragile. Reads as lean/agile.
- **Magnum** — heavyweight, **common**. Slow, durable. Reads as bulky/armored.
- **Amalgam** — balanced, **RARE**. No speed/armor tradeoff — the hunted reward.
  Reads as a deliberate, refined balance.

So Bantam/Magnum are the common poles (a real build choice: speed vs. armor) and
Amalgam is the rare middle that escapes the tradeoff.

**Two axes, not three (the anti-over-engineering call):** rather than archetype ×
tier × class = 90 cells to balance, the system is:
- **Class** (3 values) = the mechanical spine (rarity + combat role) + the
  cosmetic envelope (light / heavy / balanced silhouette).
- **Archetype** (the genome's families) = **cosmetic variety WITHIN a class's
  envelope.** Two Bantams look different from each other, but both read as
  Bantam-light. Archetype = flavor; class = function + weight-class look.

**Frames must cosmetically fit their class (settled constraint):** the look
telegraphs the class — no dainty Magnum, no tank-like Bantam. So the genome
generates "a look appropriate to THIS class," not "any look." Class is the
visual envelope; archetype + seed vary the details inside it. Generation order
becomes: class → (sets stats-role + visual weight) → archetype + seed vary
details within that envelope.

_(Folding ALIEN/EXOTIC into class: their mechanical role is absorbed by Amalgam's
rarity. If their FLAVOR (alien = weird/organic, exotic = ultra-rare) is worth
keeping, it lives on as archetype families or as Amalgam character — not as a
separate tier axis. Mac OK'd the collapse.)_

**⚠ Integration question — ANSWERED 2026-07-20, measured over 4,000 seeds.** *Can the
genome's existing archetypes + `applyShape` + body grammars already express distinct
light/heavy/balanced silhouettes?*

**Yes — the range is there and nothing needs reshaping.** Pooled across all classes, buggy
bodies span **1.73x in length (p5 9.8 → p95 17.0)** and **2.04x in height (5.2 → 10.6)**,
which is ample room to carve three envelopes out of.

**Class had zero influence on it** — mean dimensions by class were effectively identical,
BANTAM 13.2 / MAGNUM 13.3 / AMALGAM 13.1 on length, and equally flat on width, height and
wheel count. The envelope was available and unused. So the visual half was the cheap
version the note hoped for: bias the existing rolls, don't rewrite how `morphbody.js`
rolls bodies.

**BUILT 2026-07-20.** `CLASS_BUGGY_FAMILIES` / `CLASS_BOT_FAMILIES` / `CLASS_SHIP_FAMILIES`
narrow the archetype's pool before it picks, and `narrowToClass()` **falls back to the
class list on an empty intersection, so class wins when the two disagree** — an IRONCLAD
Bantam still has to read as light, or the envelope is advisory. `pick()` draws once
whatever the list length, so changing *what* is picked does not shift the stream.

| | buggy | bot | ship |
| --- | --- | --- | --- |
| Bantam | WEDGE, MANTIS, SKIFF, SCARAB | SCOUT, STALKER | DART, KESTREL |
| Magnum | BRICK, MULE, LONGHAUL, CRAWLER, BULLNOSE | JUGGERNAUT, BULWARK, WARDEN | BARGE, LANCE, MANTA |
| Amalgam | all | all | all |

Result: **a Magnum stands 1.57x taller than a Bantam** (mean buggy height 9.5 against 6.0).

**Width did NOT differentiate — it came out 1.00x.** `CLASS_PROPORTION` nudges the stance
band by ±8%, but the lean families happen to carry wider `W` bands than the slab families,
and the two effects cancel almost exactly. Height and family silhouette carry the whole
read. Worth knowing before anyone widens the nudge to compensate: the cancellation is a
property of the family tables, so the honest fix would be to widen Magnum's `W` bands
rather than to scale harder from outside.

**Scale the BAND, not the rolled result.** The first version multiplied width and height
after rolling, which moved the hull out from under details already placed against it —
the genome gate caught a floating `bullBar` with a 0.68 root gap. Scaling the band keeps
every downstream measurement consistent, and `rf()` draws once whatever the band.

That fault also exposed a real latent one. `bullBar` sized itself with `Math.max(1.2, …)`,
an **absolute floor**, so on a narrow hull the bar came out wider than the face it bolts
to. Now clamped to the mounting face's own reach: a bull bar can be modest, but it cannot
be broader than the thing holding it.

### Stats (Q3 — SETTLED, revised at Q6)
A morph has **three stats** — still lean:
- **Integrity** — the machine's durability / HP. Magnum high, Bantam low.
- **Speed / Mobility** — movement (rover + chassis now; starship flight later).
  Bantam high, Magnum low.
- **Storage — RETIRED (2026-07-24, [[Grade System]]).** On-ground inventory is
  unlimited; the CRITICAL wreck spill re-keys to the wrecked morph's **grade**
  (4..14 units). The five graded morph stats are Armor, Shield, Driving / Flight /
  On-Foot Speed.

**Power is NOT a morph stat — it lives on WEAPONS.** The morph is the chassis
(toughness + speed + carry); the weapon is the damage. This cleanly separates the machine
you maintain from the armament you equip: a Bantam and a Magnum can carry the same
weapon but play completely differently (Bantam darts in/out, Magnum stands and
trades). Weapons become their own equipment axis (now defined in [[Weapons]]:
authored types + rarity + modifiers) without bloating morph stats.

**Class is the single dial across both stats:** Bantam = fast/fragile, Magnum =
slow/tough, Amalgam = balanced (good at both). **Archetype does NOT touch stats**
— it's purely cosmetic, so two Bantams play identically but look different, and
balance stays trivial (3 class profiles, not 90 cells).

One stat block per machine (not per form); each form expresses the stats it uses
(speed → rover/chassis movement + later starship flight; integrity → shared HP).

### Form roles in gameplay (settled)
- **Chassis (bot) is the MAIN combat initiative** — combat is fought in chassis
  form.
- **Rover is for traversal** — and is the FALLBACK when atmospheric conditions
  don't permit Starship flight (so the rover always has a traversal job).
- **Starship traversal is conditional** — atmosphere/conditions gate whether you
  can fly a body; when you can't, you rover it.
- **Starship combat is DEFERRED** — comes later; not part of the initial combat
  design. Ground (chassis) combat is the focus.

### Morph ↔ Starfarer relationship (Q4 — SETTLED)
**The morph is its own thing.** Morph and Starfarer are **separate lanes** — the
morph performs purely on its OWN stats (Integrity, Speed/Mobility + its weapon).
The deployed Starfarer does **not** cross-feed the morph's combat/traversal
performance (no crew-stat → morph-stat buffs; the crew's Proficiency boosts
MODULES, never the machine -- [[Grade System]]). Clean lanes; dodges the
pilot × machine balancing trap.

The Starfarer is its own layer: a pilot with **weighted specialization stats**.
**All Starfarers can pilot any morph** — specialization *weights* a Starfarer
toward things, it does not gate which morphs they can pilot.

**⚠ Scope guard (Mac, explicit):** the existing 6 Starfarer stats in
`src/starfarer/` (`hlth/tol/pilot/gun/eng/way`) are **STUBBED — not the final
selection.** Do NOT treat them as canon, do NOT build the morph design around
their specific names/meanings, and do NOT pull the "how specialization weights
things" thread yet. The Starfarer stat model is a separate, later conversation.
Settled here is only the *relationship*: separate lanes, all can pilot.

### Enemy Starfarers + morphs (Q5 — SETTLED)
**Enemies field the SAME 3 classes** the player can pilot (an enemy Bantam =
fast/fragile attacker, Magnum = slow/armored bruiser, Amalgam = rare elite). No
separate enemy taxonomy — the classes ARE the enemy types. Coherent (the world is
morphs), reuses the genome, and means what you fight is what you could
salvage/rebuild (ties into the find/rebuild loop).

**Factions (NEW — settled):** there are **4 factions, each with its own color
coordination.** Enemy morphs are faction-affiliated; the color-coding is how the
player reads who they're fighting. **The player is NOT a faction**, and **faction
CREATION is explicitly OUT OF SCOPE** here. Faction is an *enemy/world* axis only.
(The existing crimson `ENEMY_PAL` is effectively one faction's color already; the
genome produces palettes, so faction color-coordination is a cosmetic-layer job.)

So an NPC morph carries three cosmetic/identity layers atop the mechanical spine:
**class** (silhouette + stats — the spine), **archetype** (cosmetic family,
genome), and **faction** (color identity, NPC-only).

**Amalgam-as-enemy = the natural elite/mini-boss (settled):** since Amalgam is the
rare balanced class, a rare enemy Amalgam reads as an elite encounter — a free
payoff from the rarity already defined.

**Encounter difficulty → now LOCKED** (see _Difficulty model — LOCKED_ below):
one authored 0..1 danger scalar per body (`galaxyDanger`) derives enemy count,
class mix, elite chance, and loot. (This was parked when Q5 was first written;
resolved 2026-06-16.)

### Found + claimed morphs — the field loop (Q6 — SETTLED; old-morph fate resolved via extraction device, extraction-defend deferred)
Morphs (Starship / Chassis / Rover) exist as **physical props in the field** —
buried or parked on a body's surface. Finding one is a read-on-approach gamble:

- **Functional morph found → SWAP IN.** You exit your current morph as the
  **Starfarer ON FOOT** — and on foot you are **extremely fragile (one hit in the
  field, real risk)** — then enter the found morph and pilot it. The on-foot
  window is the tension: you're never more exposed than between morphs. *(This
  gives the Starfarer-on-foot state a concrete PURPOSE — a high-risk swap window,
  not a general traversal mode — and ties straight into the permadeath stakes.)*
- **Husk / other variant found → LOOT POPUP** with valuables (resources/items)
  instead of a pilotable machine.

**Ownership = EXTRACTION (settled).** Claiming a morph in the field is NOT
ownership. **A found morph is yours only if you EXTRACT with it.** Surviving the
trip out with it is the acquisition — which is what connects field-swap to the
hangar (extract with it → it's yours → stored in the hangar, capacity-limited).
So field-swap and hangar storage are ONE pipeline: swap in the field → extract →
own → store.

**Morphs carry inventory.** You can exit a morph with a full inventory;
extracting a *loaded* morph is how a haul comes home — so the choice of which
morph to extract carries both the machine AND its cargo. (The old Storage STAT
is retired; on-ground carry is unlimited and the ship-side cap lives at the
CARGO module — [[Grade System]].)

> **⚠️ SUPERSEDED 2026-07-23 — Mac is SIMPLIFYING this.** The device-and-beacon
> model below is no longer the plan. The new rule, from Mac's brief:
>
> - **A free hangar slot means the morph you leave EXTRACTS ITSELF.** It switches to
>   FLIGHT form and flies off the surface under its own power as you enter the other
>   machine. No consumable, no cost, no defend.
> - **A full hangar means you are PROMPTED**: switching costs you the machine you are
>   driving, stated plainly before it happens.
> - So **capacity is the whole price**, and the [[Vessel Management]] HANGAR module is
>   what buys it. A run starts at ONE slot.
>
> What this costs: the extraction device loses its main job, and the Q7 **beacon**
> (summon a stored morph to you) is left asymmetric against a now-free extraction --
> free out, consumable in. Mac's call, taken knowingly.
>
> **RETIRED 2026-07-23 (Mac: "cleanup").** The extraction device and the Q7
> summon-beacon are out of the design. The swap loop as built -- free-slot
> fly-off, priced forfeit, hangar re-equip -- covers every case they existed
> for. The Q6/Q7 blocks below stay as history only.
>
> **AS-BUILT 2026-07-23, both directions:** the free-slot swap launches the old
> machine on the player's own exit-ascent curve (`launchMorphDeparture`), and the
> full-roster CONFIRM leaves it standing as a **FUNCTIONAL dynamic wreck at the
> park** (`forfeitMorphWreck`) -- Mac: *"it should stay put, like all the other
> wreckages."* The forfeit is symmetric, claimable again at the price of the
> machine now driven. ~~Session-scoped~~ **PERSISTENT since Persistence Arc S2
> (2026-07-23):** forfeited hulls, claims and loot flags ride `game.surfaces`
> per body and survive both landings and refreshes.
>
> Everything below is kept as the record of the model it replaces.

**~~RESOLVED~~ RETIRED 2026-07-23 (history only) — old-morph fate = the EXTRACTION DEVICE.** The
autonomy/follower idea is dropped (no companion AI, no blurring "you pilot one
morph"). Instead:
- **A consumable EXTRACTION DEVICE.** Deploy it on a **functional** morph — your
  abandoned old one, or any found functional morph — and it extracts straight to
  your hangar with its cargo intact. A clean pull, **no defend**.
- **Without a device, swapping ABANDONS the old morph** (forfeit — chassis + any
  cargo left in it), as before. With one, you keep both.
- **It generalizes the field loop:** devices let you claim **extra** functional
  morphs found in a run, gated by how many you carry. Extracted morphs land in the
  capacity-limited hangar; husks stay loot popups. Destroyed/critical morphs are
  NOT device-extractable — the chassis is gone, you only recover the grade-keyed
  spill (4..14 by the wreck's grade; Storage retired 2026-07-24).
- The device is a one-use item carried in inventory ([[Inventory]]; the item-kinds
  taxonomy is parked, but it slots in like any consumable regardless).

**⏸ DEFERRED — extraction-defend mode.** The device decision decoupled it from
field-swap (extraction is now a clean pull). Kept as a future idea, NOT abandoned —
may still earn a place on its own (e.g. a chance-triggered haul-risk when
extracting loaded cargo). Revisit later; do not build unprompted.

### Wreck state — the found-morph read (BUILT 2026-07-19)

`src/morph/wreck.js`, `wreckMorph(faces, { state, seed, phase })`. A post-process over
a built face list rather than a fourth builder: buildRover / buildWalker / buildShip
already cover every family, topology and fold state, and a wreck is what the world did
to one of those, so the pass applies to whatever it is handed and never asks which form
it was.

The three states exist because [[Universe Objects]] requires that **function be legible
in form**, and here the function is a rule this doc already sets — a FUNCTIONAL find is
device-extractable, a CRITICAL one is not ("the chassis is gone"), and a husk is a loot
popup. The player has to read which from a distance, so the states are separated on the
axes the derelict row names, *"Powered flicker vs dead-dark; breaches"*:

| state | silhouette | lights | charring |
| --- | --- | --- | --- |
| FUNCTIONAL | whole (100% of faces) | live, stuttering | patchy scuffing |
| CRITICAL | breached (~72–84%) | nearly out, sputtering | over half |
| HUSK | heavily breached (~54–63%) | **dead-dark, zero lit** | most of the hull |

Measured on the ship: 402 faces / 61 lit intact, 402 / 56 functional, 339 / 9 critical,
252 / 0 husk.

Notes on the implementation worth keeping:

- **Damage colours are fixed**, reusing the `DMG` values from
  `src/sprite/ship/modules.js` so the 2D vessel sprites and the 3D morphs char to the
  same palette. Fire is fire regardless of hull paint.
- **Breaches are clusters, not scattered faces.** A hull missing random single faces
  reads as a rendering fault; two or three ragged holes read as something that was hit.
- **Scorch is blotchy**, driven by a low-frequency spatial hash. A flat darken reads as
  a palette swap — it needs clean metal between the burns.
- **Buckling runs on unique vertices.** The builders share corner arrays between
  adjacent faces (the ship's sweep pass carries the same warning); displacing per-face
  would tear every welded seam apart.
- **A settled wreck re-seats on the ground.** Rolling a wide body raises its vertical
  extent — canting the ship turned 31 units of span into height and left it hanging
  above the spot it fell on. The pass finds the new lowest point and drops the machine
  back onto the original ground line.
- **Deterministic in `seed`:** the wreck at a location is the same wreck every time it
  is looked at. `phase` drives flicker only.

**No flicker; detailed fire (2026-07-19).** Two decisions, both Mac's.

**The lights hold one state.** They previously stuttered on `phase`, chosen per face
and binary. On a low-poly hull every emissive face is a whole *panel*, so that did not
read as a light stuttering — it read as 21 panels of 402 switching independently every
step, a strobing patchwork bolted to the machine. Cut. Lights are now static per state:
running warm when functional, barely alive at critical, dead-dark on a husk. **On a
wreck the only thing that moves is the fire**, and that is asserted.

**Fire is detailed, and it smokes.** Tongues rise from the breach rims, seven segments
each, interpolated across `flameRamp('smoky')` rather than stepping through its four
stops — a white-hot core at the root cooling into smoke at the tip. Widths fall on a
curve, fat at the base and drawn to a point. Tips curl and sway independently of the
base so tongues are not straight sticks. Embers lift off and cool as they rise.

**The smoke column is the part seen first.** The flame sits at hull scale; the plume
above it runs several times the machine's own height and is what reads across a field.
It is built to behave nothing like flame: it **expands** where flame narrows, **drifts**
steadily off-axis instead of swaying about a root, **billows** more as it climbs, and
cools from the ramp's smoke stop toward scorch so the top dissolves rather than ending
on an edge. It runs on every second tongue, so it reads as a few fat volumes rather than
a comb of thin ones, and its base still carries heat from the flame beneath it.

Measured on a critical ship: 339 hull faces, 249 flame, 154 smoke. The plume reaches
**4.5× hull height** (3.9× on the buggy, 1.8× on the taller bot) and widens from 15
units across at the base to 25 at mid-column.

Things that had to be right, most of them wrong first:

- **Fire is emitted AFTER the settle.** Before it, flames rotated with the hull, so a
  wreck canted 25 degrees burned sideways.
- **Flame scales to the MACHINE, not the hole.** Scaling tongue width off the breach
  radius produces slabs — breaches run 5–8 units on a 44-unit ship.
- **`0.72 + 0.28 * sin(x)` is not a floor of 0.72.** Sine runs −1 to 1, so the real
  floor is 0.44 and every flame comes out half height.
- **Scorch radiates from the damage**, on smooth summed sines. An earlier version
  hashed position into cells of `size * 0.18` — about five cells across the hull —
  which paints hard-edged axis-aligned rectangles rather than blotches.

Gated by `test-harness/tests/morph-wreck.test.mjs` (64 assertions): state separation on
every form, that the hull holds one colour across phase, and that flame runs a
continuous gradient. That last one is measured on the **tongue faces only** — counting
all fire faces let the embers carry it, and flattening the tongues to flat bands still
passed.

### Permanent destruction (Q7 — core SETTLED, degradation parked)
The destruction sequence (morph Integrity → critical):
1. **Morph goes CRITICAL** — a state, not an instant delete.
2. **The Starfarer EJECTS** — survives, now **on foot** (their Hitpoints 1-7 are
   the pool, one hit = one point; [[Grade System]]). Morph-destruction and Starfarer-death stay DISTINCT: you lose the
   *machine* here; you lose the *person* only if the on-foot escape then fails. The
   on-foot fragility from Q6 is exactly what this state runs against.
3. **The morph's STORAGE spills as a PICKUP** — its cargo survives as a
   recoverable pickup even though the machine is gone. Meaningful-but-not-total:
   you lost the morph; you can still recover the haul if you brave it.
4. **Get back into a morph**, two ways:
   - **Recover a morph in the FIELD** (a found field-prop, per Q6), or
   - **Call a morph in from the VESSEL** — the vessel delivers a STORED morph to
     the stranded Starfarer mid-run.

**Two NEW capabilities this introduces (noted, light-design later):**
- **Vessel morph call-in (~~RESOLVED~~ RETIRED 2026-07-23, history only) = a consumable BEACON.** The
  inbound mirror of the Q6 extraction device: deploy a beacon to summon a chosen
  STORED morph from the hangar to your position mid-run. **Finite + carry-gated** —
  no cost, no cooldown; how many beacons you packed is the only limit. With none,
  you're down to finding a field morph or dying (permadeath stakes). **Not
  instant** — the morph drops from orbit over a few seconds, so you stay exposed on
  foot while it arrives, keeping the one-hit risk window real. Beacon (call down) +
  extraction device (send up) are the symmetric consumable pair of morph logistics.
- **Storage-spill pickup** — destroyed-morph cargo becomes a field pickup.

**✅ RESOLVED (2026-06-16):** **exposure tolerance is a Starfarer stat —
`Survivability`** ([[Surface Survival]]), the `tolerance` term in the drain
formula (maps to the stubbed `tol`). **No "suit" item, no morph buffer** —
survival is purely the pilot's, in their own lane. The morph stays combat +
carry only. (Broader Starfarer "degradation" beyond exposure is not a thing
unless raised later; the full Starfarer stat model stays parked, Q4.)

### Starfarer appearance on the morph (Q8 — SETTLED)
The pilot's look shows in **two contexts, never layered on the morph** (the morph
has its own look — class silhouette + archetype + genome palette):
1. **On foot in the field** — the exposed moments (the Q6 swap window, the Q7
   post-ejection state). You see the *person* only when they're out of the morph.
2. **In the hub / roster UI** — crew management, picking who deploys.

**Key correction to existing canon:** the canonical Starfarer in-world look is the
**VOXEL Starfarer** — **one cohesive BLACK figure** (rendered **AMBER in the new
ship UI**) — **NOT** the deprecated procedural-appearance system
(`appearanceFor` / `src/starfarer/appearance.js`). Every Starfarer uses the same
voxel figure; there is **no per-character procedural look** to resolve or surface.

This **moots the [[Starfarers]] "appearance not persisted" TBD/gap** entirely:
nothing per-character to persist — everyone is the voxel figure. The "derive
`appearanceFor(getActive(crew))` at render so the look survives reload" concern
dissolves. **⚠ Flag: reconcile [[Starfarers]]** — its appearance section (the
`appearanceFor` look + the persistence gap) is superseded by the voxel figure.
(The procedural-appearance system is deprecated, as the procedural-morph genome is
now cosmetic-only.)

---

## Open questions (the queue)

### ✅ Difficulty model — LOCKED (2026-06-16)

**One authored number per body. Everything else derived.** A planetoid's
difficulty is authored as a SINGLE 0..1 danger scalar — the already-built,
already-tested `galaxyDanger(nx, ny, g)` in `src/space/map/galaxyField.js`. The
planet authors nothing else. From that one value we DERIVE:
- **enemy count**
- **class mix** (Bantam / Magnum / Amalgam — higher danger pulls the mix up)
- **elite chance** (rare Amalgam)
- **loot tier**

The scalar is never a naked number: it is read IN CONTEXT of the already-canon
3-tier model ([[Universe Objects]]) — body type (moon < planet/gas-giant), star
class, neutron-region warp all bend the effective value. That context is where
world-to-world variety comes from, for free, with zero per-planet authoring.

**Resolved sub-questions (the things that made this hard):**
- **NPC survivability is NOT a separate dial.** It falls out of the class mix —
  a tougher world pulls toward higher-HP classes, so "harder to kill" is already
  expressed. No survivability number.
- **Environment hazard = the survival clock ONLY.** Exposure is the temp/O₂
  hostility value [[Surface Survival]] already owns. It is NOT a combat-math
  modifier.
- **NO environmental combat-damage modifier in v1.** Combat math is consistent
  on every world so every fight stays legible. If play proves it thin, a
  damage-feel change enters LATER as a RARE, hand-authored per-body twist (flavor
  on one specific planet — e.g. heavy-grav, everyone hits harder), never a dial
  derived from danger. That per-body twist hook is also the escape valve for a
  deliberate "swarm world vs. duel world" if one is ever genuinely needed.
- **Faction is a SEPARATE territorial axis, not derived from danger.** Which of
  the 4 colors controls a body is a region-level property of the map (painted
  like neutron regions), so the hardest worlds are not all one color. Keeps
  variety independent of intensity.
- **Player strength is the counterweight, not part of planet difficulty.** Morph
  class + weapon + Starfarer condition is what you BRING; the planet's number
  describes only the planet.

**Why this and not more knobs:** a per-planet shape-knob (count↔strength) was
considered and rejected as over-engineering — a second authored input + a second
thing to balance, solving a problem we can't even confirm exists until the
derived model is running. The model is fully reversible: every cut piece returns
later as an additive flavor twist, never a teardown.


1. ✅ What IS a morph — settled.
2. ✅ Classes — settled.
3. ✅ Stats — settled.
4. ✅ Morph ↔ Starfarer relationship (separate lanes; all can pilot) — settled.

> **Reconciliation note (after reading the existing system docs):** much of the
> *surrounding* design already exists as CANON — don't re-derive it here:
> [[Starfarers]] (mortal, permadeath, solo-start + recruited roster, one deployed),
> [[Vessel Management]] (the ship IS its modules, build grid, crew assigned to
> modules — the hangar/bay is a module here), [[Surface Loop]] (scavenge → survive
> → extract), [[Surface Survival]] (one hostility value → temp + O₂). The genuinely
> NEW layer this doc owns is **the morph as a MANAGED, DESTRUCTIBLE, STORED asset**
> and how it connects to those systems. Remaining questions are mostly those
> *connections*.

5. ✅ Enemy Starfarers + morphs (same 3 classes; 4 color-coded factions; player
   not a faction; Amalgam = elite) — settled. Difficulty/danger model LOCKED
   (see above): one authored danger scalar per body, all else derived.
6. ✅ Found + claimed morphs (field props; functional → on-foot swap at the
   Hitpoints risk window; husk → loot; ownership = extract with it; the Storage
   stat is RETIRED 2026-07-24, carry is unlimited) — core settled; deeper ideas
   parked.
7. ✅ Permanent destruction (morph critical → NPC ejects on foot → storage spills
   as pickup → recover field morph or call one in from vessel) — core settled;
   degradation parked.
8. ✅ Starfarer appearance (voxel figure — black, amber in ship UI; shows on foot
   + in hub; corrects/supersedes the deprecated procedural-appearance canon) —
   settled.

**✅ The core morph spec is COMPLETE (first pass).** What a morph IS, its classes,
stats, the morph↔pilot relationship, enemies/factions, the find/claim loop, the
destruction model, and appearance are all settled. What remains is the parked
list below — each its own conversation, none blocking — plus the eventual code
(the integration arc + the naming rename) once Mac wants to build.

### Parked topics (their own conversations, not lost)
- **Starfarer stat model** — the real (non-stubbed) specialization stats (Q4).

### Doc reconciliation flags
- ✅ **[[Starfarers]]** (done 2026-06-16) — appearance/persistence gap RESOLVED:
  superseded by the voxel figure (in-world) + [[Crew Portraits]] pool (UI); the
  `appearanceFor` persistence concern is moot (nothing per-character to persist).
- ✅ **[[Game Vision]]** (done 2026-06-16) — naming updated to rover/chassis/
  starship; the crew/allies "open slot" marked RETURNED; the hub/progression slot
  marked partially filled by the morph-asset loop; Morph Design noted as canonical
  for Pillar 3.
- ⏳ **Naming rename in CODE** — ship→starship, bot/walker→chassis, buggy→rover —
  still tracked for the integration arc, a careful separate task (NOT a doc edit).

---

## Discipline

Design first, code later. No integration resumes until the function is concrete.
Decisions captured here become the spec the Morph Generation Integration Arc (and
combat/progression) build toward.

---

## The player's machine (2026-07-20 — Mac: fixed on starting)

`playerSpec` in `surfaceWorld.js` is the identity. **`null` means the ISSUED machine** —
`buildRover`'s hand-built hero — which is what every run starts in. Set it and all three
forms build from that spec exactly as a wreck does.

**Why fixed rather than rolled.** Finding has to be the event. Q6 calls a found morph *a
read-on-approach gamble* and makes ownership mean surviving the extraction; none of that
reads without a baseline to compare against. Start on a rolled machine and a found one is
just a different roll. Start on the issued one and every variation the player ever sees is
something they went and got — which is also what makes *"function must be legible in
form"* work, since legibility needs a reference silhouette.

It is not a way of dodging a downgrade either: the hand-built hero is **698 faces against
a procedural mean of 376 and a procedural maximum of 681**, so putting the starter on a
generated spec would visibly lose detail.

### What wiring it exposed: the driving model assumed six wheels

The player's call sites had never passed `dims`/`topo`. The walker and ship builders have
always accepted them, so the geometry silently fell back to a default and nothing looked
wrong; `buildRover` has no such parameter at all.

Threading a spec through surfaced a real defect one layer down. **Procedural buggies run
4, 6, 8 or 10 wheels**, and 14% of them tag a wheel past index 5 — but `buggy.susp` was
a six-entry literal, the sampling loop ran `i < 6`, and `WHO` was a six-entry constant
built from `ROVER.WX`. The renderer reads `susp[f.w]`, so an uncovered wheel resolved to
`undefined` and put **NaN straight into a vertex**.

Fixed at the root rather than clamped:

- `wheelOffsets()` derives the layout from the machine being driven — axle by axle,
  `-ty` then `+ty`, which is the order `buildProcBuggy` emits its tags in, so the two
  agree by construction rather than by coincidence.
- The sampling loop, the suspension loop and the reset all follow that length.
- Front/rear now read the **first and last axle pair**, and the side means average the
  odd/even tags. The old code used fixed indices `0,1 / 4,5 / 0,2,4`, which on a
  four-wheeler read wheels that do not exist and on an eight-wheeler ignored half the
  machine.

Gated by `test-harness/tests/player-morph.test.mjs` (13 assertions), which asserts what
BUILDS rather than what the spec says — the distinction that let the same class of fault
survive for months in the wreck renderer.

### The roster: what you own (2026-07-20 — Mac)

`src/game/morphRoster.js`, held at `game.morphs`. **A run starts with two slots**, and
`hangarCapacity(level)` adds one per hangar upgrade, which is the settled rule above
turned into a number.

An empty roster with nothing equipped **is** the issued machine: `playerSpec` stays null
and `buildRover`'s hero is what you drive. Owning nothing and driving the starter are the
same state, so there is no separate "no morph" case to handle.

**Claiming past capacity is priced, not blocked**, and what it costs is **the morph you
are driving**. That is not an arbitrary eviction rule — it falls out of Q6. A swap happens
in the field, on foot, beside the machine you found. The morphs in the hangar are on the
vessel and in no danger; the one at risk is the one you drove out there, because taking
the new machine means *"swapping ABANDONS the old morph (forfeit chassis + cargo)"*.

So `claimOutcome()` reports `{ needsConfirm, forfeits }` and `claim()` **refuses without
an explicit `confirmed`**. A player can spend a whole run acquiring a machine; losing it
to an unprompted call is unrecoverable for them and invisible in a test that only walks
the happy path, so the refusal is gated directly — an unconfirmed claim on a full roster
must leave the roster byte-identical, not merely fail.

---

## S3: standing at a wreck (2026-07-20)

**The world answers what is in reach; the scene decides what to do.** `wreckInReach()`
mirrors `enteredMouth()` exactly, including the two rules that matter:

- **On foot only.** Q6's design, not a convenience: a swap means climbing out and crossing
  open ground *"extremely fragile, one hit"*. Looting is held to the same rule so a wreck
  is never something hoovered up in passing.
- **The button, not the walk.** A rule that fires by walking is a rule nobody can see —
  the cave mouth learned this the hard way, where it silently did nothing in the rover.

It returns the **nearest** qualifying site, not the first. Two can overlap in reach, and
acting on whichever the cell walk happened to yield first would make the control
unpredictable exactly where the player is being asked to choose.

### The three branches

| state | the button | what you get |
| --- | --- | --- |
| FUNCTIONAL | TAKE IT | the **machine**, through the roster |
| CRITICAL | RECOVER CARGO | salvage **plus the hold** — `stats.storage` becomes a pile |
| HUSK | SALVAGE | scrap, and the least of it |

`src/space/wreckYield.js` is pure and deterministic in the site seed, like placement:
nothing is stored, and the same wreck offers the same pile until it is taken. Composition
carries the story, not just quantity — a husk gives what nobody bothered to strip; a
critical wreck gives what a working machine had aboard.

**The spill is where Storage stops being a number on a sheet.** It scales with the wrecked
machine's own `stats.storage`, so a downed Magnum is worth crossing the map for and a
downed Bantam is not — measured, Magnum spills 1.5x a Bantam. The **body** decides what was
in the hold, so a wreck is never a way around the materials ladder: a rich world's wreck
carries the rich material rather than being a shortcut to it from a poor one.

### Precedence

The wreck branch sits above the default morph toggle, on the same reasoning as the deposit
ring: it is the rarer, more deliberate act, and you crossed open ground on foot to be here.
Without it the default fires instead — and on foot that means climbing back into your own
machine, the exact opposite of what standing beside a derelict asks for.

The prompt rides the **extraction label slot**. The two share one control and can never be
live together (one needs a deposit ring underfoot, the other a derelict in reach), and the
alternative is a second text line competing for the same few pixels. **The state is the
prompt**, because the state is the promise Q6 makes.

### Not yet wired

- **The full-roster confirmation.** `claimOutcome()` reports it and `_wreckConfirm` is
  set, but nothing renders it and nothing calls `_confirmWreckClaim()`. Until that modal
  exists, claiming with two morphs already held does nothing rather than doing something
  destructive — which is the right way round to leave it, but it is a gap.
- **`_enterCaveMouth()` has no caller either**, so the cave and wreck jobs cannot yet be
  ordered against each other. If both are ever in reach at once, one has to win, and that
  is a design call.
