# Morph Design — what Morphs ARE in the game

**Status:** IN DESIGN (opened 2026-06-15). A living doc, built through
conversation. The procedural genome (`[[Procedural Morphs]]`) answered how morphs
*look* and *vary*; this doc defines what a morph IS as a game entity — its
function in the world, its class, its stats, and who fields it. The Morph
Generation Integration Arc is **paused** pending this design.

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

**⚠ Integration question (not design — verify later in code):** can the genome's
existing archetypes + `applyShape` (scale/height/width) + body grammars already
express distinct light/heavy/balanced silhouettes, or does class-appropriate
framing require reshaping how `morphbody.js` rolls bodies? Must read the genome's
body-roll ranges before claiming the class-envelope is cheap. Tracked for the
integration arc.

### Stats (Q3 — SETTLED)
A morph has **two stats** — deliberately lean:
- **Integrity** — the machine's durability / HP. Magnum high, Bantam low.
- **Speed / Mobility** — movement (rover + chassis now; starship flight later).
  Bantam high, Magnum low.

**Power is NOT a morph stat — it lives on WEAPONS.** The morph is the chassis
(toughness + speed); the weapon is the damage. This cleanly separates the machine
you maintain from the armament you equip: a Bantam and a Magnum can carry the same
weapon but play completely differently (Bantam darts in/out, Magnum stands and
trades). Weapons become their own equipment axis (defined later, with
combat/equipment) without bloating morph stats.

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
performance (no pilot-aptitude → morph-stat buffs). Clean lanes; dodges the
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

---

## Open questions (the queue)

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

5. **Enemy Starfarers + morphs** — which enemies field which classes, how does
   that scale encounter difficulty? (Connects morph classes → combat.) **← NEXT**
6. **Found + rebuilt morphs** — the field loop: what's scavenged, what's the
   rebuild cost, how does the hangar (stored-morph cap, a [[Vessel Management]]
   module) gate it? (Connects morph → vessel modules + [[Surface Loop]] scavenge.)
7. **Permanent destruction** — what's lost when a morph is destroyed (whole
   machine? salvageable parts?), how does the stored set buffer it?
8. **Starfarer appearance on the morph** — [[Starfarers]] flags this TBD (the
   on-foot scene that showed the look was deleted). How/whether the pilot's look
   surfaces on the morph. (Cosmetic; lower priority.)

---

## Discipline

Design first, code later. No integration resumes until the function is concrete.
Decisions captured here become the spec the Morph Generation Integration Arc (and
combat/progression) build toward.
