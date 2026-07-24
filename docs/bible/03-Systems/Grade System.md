# Grade System (Stargrim)

> **THE ARC IS COMPLETE (2026-07-24, audit f).** Every law in this document is
> LIVE: the ladder (S1), the records (S2), the surface curves (S3), crew-only
> caverns (S4), the ten modules (S5, upgrades free per Q11), the workshop's
> refining + forge (S6), the injury law + the grade spill (S7), and the
> ENGINE + danger tilt (S8). Eight gates guard it; every displacement pin
> stands. Parked by Mac's word: the exposure hook, COMMAND, GUNNERY,
> crafting, the mark re-fit, crew abilities, the seat Proficiency read.

**Status:** DESIGN (OPEN) -- Mac's baseline brief, 2026-07-24. Captured as given,
nothing invented; the open questions below await his rulings before anything
builds. Nothing here is live in code.

## Precedence (Mac, 2026-07-24)

**This brief overrides any existing decision it conflicts with** -- locked bible
canon, prior module roles, prior crew models. Where the old design and this doc
disagree, this doc is the law. Collapsed by that rule:

- **Proficiency replaces the aptitude set** (Piloting / Engineering / Gunnery /
  Wayfaring) as crew identity. One Proficiency stat, as briefed.
- **Crew Hitpoints replace the blood-mark HP model.** (Injury handling and where
  treatment lives: still open below.)
- **The bracketed module roles supersede prior designed roles** (e.g. COMMAND's
  route-web-visibility framing gives way to Flight Speed, solar system).
- **HANGAR storage rides the module's grade**, superseding the live
  per-installed-count capacity.
- **QUARTERS is the crew-capacity driver** (cap 10), superseding per-seat spawn
  as the model.

## The scale

Seven tiers, worst to best:

**E, D, C, B, A, S, S+**

One ladder for every graded element. All modules start at E grade and must be
upgraded.

## What carries a grade

### Morphs

| Stat |
| --- |
| Armor |
| Shield |
| Driving Speed |
| Flight Speed |
| On-Foot Speed |

### Weapons (morph-mount)

| Stat |
| --- |
| Damage |
| Range |

### Crew

| Stat |
| --- |
| Proficiency |
| Hitpoints |
| Speed |

### Crew weapons

Three classes: **Melee, Pistol, Rifle.**

| Stat |
| --- |
| Damage |
| Ticks |
| Range |

## Locked curves

### Armor + Shield (LOCKED, Mac, 2026-07-24)

**Armor IS the morph's health pool** -- the grade raises max health. Base pool:
the surface `arenaPlayerHP` 100 (`surfaceWorld.js:715`). **Shield** is an
additive, non-regenerating barrier on top, sized as a percent **of the
armor-graded max health**; it rolls with the morph and an E roll grants nothing.
**Granularity (LOCKED, Mac, 2026-07-24 -- supersedes the S3 per-mount
reading and the earlier non-regen line):** the barrier **refills anytime out
of combat**, a steady climb back to max (empty-to-full in ~5s, feel-tunable),
and never refills inside a sealed fight. Mounting still grants full pool +
full barrier; encounters refill the POOL only.
The cavern on-foot pool (100, `cavernSim.js`) is separate and untouched by morph
stats -- these apply wherever the morph itself takes damage (the surface arena
today).

| Grade | Armor (max health, % of base) | Shield (barrier, % of max health) |
| --- | --- | --- |
| E | 100 | 0 |
| D | 110 | 5 |
| C | 120 | 15 |
| B | 135 | 30 |
| A | 150 | 50 |
| S | 170 | 75 |
| S+ | 200 | 100 |

At double-S+: 200 health + 200 barrier.

### Speeds (LOCKED, Mac, 2026-07-24)

Percent of current top speed. Currents: buggy 150, ship 235, walker 54 (u/s).

| Grade | Driving / Flight | On-Foot |
| --- | --- | --- |
| E | 85 | 100 |
| D | 90 | 104 |
| C | 95 | 108 |
| B | 100 | 113 |
| A | 108 | 118 |
| S | 116 | 124 |
| S+ | 125 | 130 |

B restores today's driving / flight feel; S+ runs 25% over. On-Foot climbs
gentler -- the walker's 54 is the combat-tuned form. Absolutes at S+: buggy
187.5, ship 293.75, walker 70.2.

### Crew Speed (LOCKED, Mac, 2026-07-24)

Percent of the cavern foot speed 112 u/s (`CAVERN_FOOT_SPEED`). Same delta shape
as the morph On-Foot curve, floored at E = 95%.

| Grade | % | u/s |
| --- | --- | --- |
| E | 95 | 106.4 |
| D | 99 | 110.9 |
| C | 103 | 115.4 |
| B | 108 | 121.0 |
| A | 113 | 126.6 |
| S | 119 | 133.3 |
| S+ | 125 | 140.0 |

C passes today's pace; S+ runs a quarter over. The vessel stroll is cosmetic,
ungraded.

### QUARTERS crew cap (LOCKED, Mac, 2026-07-24)

| Grade | Crew cap |
| --- | --- |
| E | 2 |
| D | 3 |
| C | 4 |
| B | 5 |
| A | 6 |
| S | 8 |
| S+ | 10 |

Crew are hired at space stations; their grade rolls weight by the ENGINE.

### GALLEY upkeep relief (LOCKED, Mac, 2026-07-24)

The crew economy is the shipped Station Arc one: wages in glint, clocked in
systems visited (`wageGlint` 15..100 by grade, `payEvery` 1-4; miss a payment
and they walk, cheapest paid first; hire fee = six systems of upkeep, min 5).
The GALLEY's grade discounts **all crew glint costs** -- wage bills and hire
fees -- keeping the 5-glint grain:

| Grade | Discount |
| --- | --- |
| E | 0% |
| D | 5% |
| C | 10% |
| B | 15% |
| A | 20% |
| S | 30% |
| S+ | 40% |

E starts useless like Shield; S+ nearly halves upkeep without erasing it.

### HANGAR slot curve (LOCKED, Mac, 2026-07-24)

Total morph slots, cap 6. A hangarless vessel holds only the 1 active morph.

| Grade | Slots |
| --- | --- |
| E | 1 |
| D | 1 |
| C | 2 |
| B | 3 |
| A | 4 |
| S | 5 |
| S+ | 6 |

E grants nothing over hangarless -- the E-useless pattern (Shield, GALLEY).

### REACTOR free-jump chance (LOCKED, Mac, 2026-07-24)

Warp cost stays one core per jump; the REACTOR's grade is the **chance a jump
consumes no core**.

| Grade | Free-jump chance |
| --- | --- |
| E | 0% |
| D | 5% |
| C | 10% |
| B | 15% |
| A | 25% |
| S | 35% |
| S+ | 50% |

### SENSORS visible hop radius (LOCKED, Mac, 2026-07-24)

Fog of war lands on the galaxy map: only systems within the SENSORS' hop radius
of your position are shown. Systems you have visited stay revealed forever (the
dormant `discovered` flags in gameState become the consumer). This replaces the
never-built "Piloting reveals the route web" prose.

| Grade | Visible radius |
| --- | --- |
| E | 1 hop |
| D | 2 |
| C | 3 |
| B | 4 |
| A | 5 |
| S | 6 |
| S+ | whole galaxy |

### CARGO hold slots (LOCKED, Mac, 2026-07-24)

The hold today has no constraint (unlimited slots, stacks capped 9999). CARGO
introduces one: **the hold carries at most N distinct item types**, and the
grade raises N. Stacks stay capped at 9999.

| Grade | Hold slots |
| --- | --- |
| E | 8 |
| D | 10 |
| C | 12 |
| B | 16 |
| A | 20 |
| S | 26 |
| S+ | 32 |

**Crew roll weights (LOCKED, Mac, 2026-07-24):** E 8 / D 20 / C 34 / B 22 /
A 12 / S 3 / **S+ 1** -- the point for S+ comes out of C; the ENGINE's weighting
shifts mass upward from this base. The shipped grade-base stats (80..120 +
personality + marks) are superseded by Proficiency / Hitpoints / Speed per
precedence.

### Weapon Damage (LOCKED, Mac, 2026-07-24)

Percent of current damage. Currents: greatsword 32, heavybolt 26.

| Grade | Damage |
| --- | --- |
| E | 90 |
| D | 95 |
| C | 100 |
| B | 107 |
| A | 115 |
| S | 125 |
| S+ | 140 |

C restores current; the top runs hotter than the speed curves -- damage is the
grind's payoff. S+: greatsword 44.8, heavybolt 36.4.

### Workshop weapon enhancement: +0 to +15 (LOCKED, Mac, 2026-07-24)

On top of its grade, a morph weapon can be **upgraded at the WORKSHOP up to
+15**. **LOCKED (Mac): each plus adds +2 percentage points** of the weapon's
current-base damage, additive with the grade -- final = base x (grade% + 2 x
plus) / 100. Pluses touch **Damage only**; Range stays pure grade. A maxed E
(120%) lands between B and A: the forge carries a bad roll partway, a found S
still beats a forged E. Ceiling S+ +15 = 170% (greatsword 54.4, heavybolt 44.2).
**Material cost per plus: waits for the refining design.**

**The forge ceiling rides the WORKSHOP's grade (LOCKED):** E +2, D +4, C +6,
B +8, A +10, S +12, S+ +15.

**The plus is persistent and carries across weapons (LOCKED, Mac):** the
enhancement level is a player-side value, not bound to one weapon -- a newly
found morph weapon inherits your current plus.

## Cavern balance (LOCKED, Mac, 2026-07-24 -- LIVE since Grade Arc S4)

**One hit = one Hitpoint.** The piloted crew's pool IS their Hitpoints (1-7);
any foe hit costs exactly 1. Foe DMG numbers (9-18) retire in caverns;
knockback stays.

**Weapon output rides the grade twice:** per-shot damage = grade x class
factor; Ticks = grade (shots per combo); Range = class band stepped by grade.

| Class | Dmg / shot | Range (tier 1 -> 7) | Feel |
| --- | --- | --- | --- |
| Melee | grade x 3 | 22 -> 40 | slow arcs, hardest hit |
| Pistol | grade x 2 | 60 -> 120 | mid everything |
| Rifle | grade x 1 | 130 -> 190 | current rifle base, fast cadence |

**Foe HP rescaled to hit-count territory:** slammer 8, lancer 5, husk 8,
ravager 5, idol 14, flicker 5. An E rifle plinks; E melee two-combos a lancer;
S+ shreds -- that is the grind's payoff. Crew weapon Damage TBD: closed by this
table.

## Refining (LOCKED, Mac, 2026-07-24 -- LIVE since Grade Arc S6)

The five materials tier by scarcity, deposit bands descending: **T1 mat2, T2
iso14, T3 fo26, T4 dex38, T5 mint50.** Refining at the WORKSHOP turns raw into
**refined stock**, one refined form per material (five new item ids).

**WORKSHOP gating:** the grade gates the highest refinable tier, then improves
the ratio. E -> T1 only, D -> T2, C -> T3, B -> T4, A -> T5, all at **5:1**
raw-to-refined. S refines all tiers at **4:1**, S+ at **3:1**.

**Plus costs (QH closed):** each plus consumes refined stock of a rising tier
band. Materials only -- glint stays the crew economy.

| Plus | Tier | Refined per plus |
| --- | --- | --- |
| +1..+3 | T1 | 2 |
| +4..+6 | T2 | 3 |
| +7..+9 | T3 | 4 |
| +10..+12 | T4 | 5 |
| +13..+15 | T5 | 6 |

Full +15 = 60 refined (~300 raw at 5:1); the S / S+ ratios and grade-scaled
wreck spills shorten the grind. Crafting remains a named future block.

## The E start (LOCKED, Mac, 2026-07-24)

**Everything begins at E on a new game.** The starter morph is authored E, the
starter crew candidates roll E with E weapons (the law lives in
`rollStarterCandidates`, not at a call site), and every starting module is E.
The world rolls the full weight table from the first station and drop onward --
the whole game is the climb off the floor.

## The Proficiency bonus (LOCKED, Mac, 2026-07-24)

A stationed crew member's Proficiency boosts their module. P1 grants nothing.

- **Percent modules** (REACTOR free-jump, GALLEY discount, **ENGINE's
  roll-weighting strength** -- QM locked 2026-07-24): effect multiplied by
  **+10% per Proficiency point above 1** -- P7 = x1.6 (an S+ REACTOR with a P7
  hand: 80% free jumps).
- **Integer modules** (SENSORS hops, HANGAR slots, QUARTERS cap, CARGO slots,
  WORKSHOP forge ceiling): **+1 grade-step of effect at Proficiency 5+**,
  nothing below.

## Crew abilities -- DEFERRED (Mac, 2026-07-24)

The on-foot smash is gone (the locked no-smash rule, enforced audit c). Crew
abilities of their own -- likely per weapon class -- **might come later**;
parked until Mac opens them. Until then the underground ring stays a state
read.

## Caverns are crew-only (LOCKED, Mac, 2026-07-24)

**In a cavern you are the crew, never the morph.** The piloted crew member on
foot is the only cavern combatant -- this OVERRIDES the current build, where the
walker morph fights in caverns with the greatsword string. Morph stats and
morph-mount weapons apply on the surface only. Crew weapons (Melee / Pistol /
Rifle) are the entire cavern arsenal, balanced against the six-foe roster
(slammer / lancer / husk / ravager / idol / flicker, HP 2-4, DMG 9-18, all
wind-up / telegraph / root grammar). The piloted-one-at-a-time model from the
On-Foot Starfarer Arc stands: you pick the crew member you pilot.

Tuning baseline found in research: today every player hit one-shots every foe
(min dmg 9 vs max HP 4) -- foe HP is vestigial. Crew-weapon Damage and foe HP
get tuned together against Mac's cavern balance target.

## Module roles (Mac's brief)

| Module | Role | As built today |
| --- | --- | --- |
| **COMMAND** | Flight Speed, solar system -- module kept, role DEFERRED until in-system flight exists (Mac) | warp route-web visibility only; in-system moves are menu navigation, no flight mechanic |
| **REACTOR** | free-jump chance, curve LOCKED (0..50%) | cosmetic; warp cost is a flat 1 core |
| **HANGAR** | Morph storage | live: capacity = installed hangar count, clamped 6 |
| **ENGINE** | weights the grade rolls of world drops (weapons, morphs) and of crew candidates at space stations (LOCKED, Mac) | cosmetic |
| **GUNNERY** | store and remove -- DEFERRED until the space-combat revisit (Mac) | cosmetic |
| **SENSORS** | visible hop radius on the galaxy map, curve LOCKED (1 hop .. whole galaxy) | cosmetic; no fog exists yet |
| **QUARTERS** | crew storage | cosmetic; crew spawn per work seat |
| **GALLEY** | reduce crew cost and maintenance | cosmetic; no crew economy exists |
| **WORKSHOP** (was MEDBAY) | refining, upgrading, crafting; forge ceiling by grade LOCKED (E +2 .. S+ +15); the plus is persistent across weapons | medbay interior, cosmetic |
| **CARGO** | distinct-slot cap on the hold, curve LOCKED (8..32) | cosmetic; the hold is unconstrained today |

**One of each (LOCKED, Mac, 2026-07-24): every module can only be built once.**
The grade is the only growth path -- no stacking. **Structural pieces (CORRIDOR,
LIFT) are exempt (LOCKED): no grade, purely cosmetic, buildable in multiples.**

## Caps (locked in the brief)

- **10 crew total max.**
- **6 morph storage total max.**

## Rules (as briefed)

- All modules start at **E** grade and must be upgraded.
- Crew slotted with high **Proficiency** grant increased bonuses to the module
  they are stationed on.

## Base values (E grade) -- Mac, 2026-07-24

The E grade is the floor every element starts at. "Current" pinned from live code.

### Morphs

| Stat | E base (Mac) | Current in code | E absolute |
| --- | --- | --- | --- |
| Armor | 100% | damage taken as-is (no armor stat exists) | unchanged |
| Shield | 0% | no shield exists | none (E rolls grant no barrier) |
| Driving Speed | 15% less than current | buggy MAX 150 u/s (`surfaceDrive.js:379`) | 127.5 |
| Flight Speed | 15% less than current | ship MAX 235 u/s (same line) | 199.75 |
| On-Foot Speed | current | walker `WALKER_DRIVE.MAX` 54 u/s (`drive.js:200`) | 54 |

All five stats ride every morph (the machine morphs between the three forms), which
settles old Q3.

### Weapons (morph-mount)

Range is a **circle** (radius).

| Stat | E base (Mac) | Current (`items.js`) | E absolute |
| --- | --- | --- | --- |
| Damage | 10% less than current | greatsword 32 / heavybolt 26 | 28.8 / 23.4 |
| Range | current | greatsword 36 / heavybolt 95 (world px) | unchanged |

### Crew

| Stat | Scale | E base (Mac) | Notes |
| --- | --- | --- | --- |
| Proficiency | 1-7 | E = 1 | affects the stationed module's extra stat performance |
| Hitpoints | 1-7 | E = 1 | hits taken on foot until death / injury |
| Speed | grade-stepped | E = 5% less than the cavern foot 112 u/s | LOCKED -- see Crew Speed curve below; the vessel stroll (2.8 cells/s) stays cosmetic and ungraded |

### Crew weapons

**Random rolled.** Classes: Melee, Pistol, Rifle. Balance target: cavern gameplay
between enemies and player (crew fight in the caverns -- settles old Q12).

| Stat | Scale | E base (Mac) |
| --- | --- | --- |
| Damage | -- | TBD |
| Ticks | 1-7 | how many shots in a combo |
| Range | 1-7 | circle radius; base is current |

## Open questions (Mac's rulings pending)

Answered 2026-07-24: old Q1 half (bases locked; per-grade steps below), Q3 (all
five stats per morph), Q11 (Ticks = shots per combo), Q12 (crew fight in caverns).

**New, raised by the bases:**

- **QA. RESOLVED (Mac, 2026-07-24): the integer stats run 1-7**, one value per
  grade -- E=1, D=2, C=3, B=4, A=5, S=6, S+=7. Applies to Proficiency, Hitpoints,
  Ticks, crew-weapon Range.
- **QB. RESOLVED (Mac): crew Speed keys to the cavern foot 112** -- curve locked
  above.
- **QC. RESOLVED: all percent curves locked** (Armor, Shield, Speeds, weapon
  Damage -- see Locked curves).
- **QD. RESOLVED: Shield defined and curve locked** -- see Locked curves. Percent
  of the armor-graded max; non-regen; rolls with the morph; morph stats apply
  where the morph fights (surface arena today).
- **QH. RESOLVED whole:** +2 points per plus, Damage only; costs locked in the
  Refining section.
- **QI. RESOLVED (Mac): S+ rolls at 1%,** taken from C -- weights locked above.
- **QE. RESOLVED (Mac, 2026-07-24): crew weapons roll at generation** (the
  shipped On-Foot model), **Melee joins the pool** alongside Rifle and Pistol
  (equal thirds unless Mac reweights), and the roll is **not swappable** -- the
  weapon is fixed to that crew member for life.  The weapon's own grade rolls
  independently at generation on the crew weight table (ENGINE-weighted),
  untied to the wielder's grade (LOCKED, Mac).
- **QF. RESOLVED (Mac): caverns are crew-only** -- see the locked section. The
  morph never enters; you pilot one crew member on foot.
- **QG. RESOLVED implicitly:** the locked speed table keys On-Foot to the
  walker's 54.

**Still open from the first pass:**

1. **ENGINE's find-chance** -- RESOLVED (Mac, 2026-07-24): world drops (weapons,
   morphs) and **crew at space stations** roll grades weighted by the ENGINE.
   Materials excluded -- they do not roll grades. This also names the hiring
   venue: crew come from space stations.
2. **Morph Storage stat** -- RETIRED (Mac, 2026-07-24). On-ground inventory is
   unlimited. **QK RESOLVED: the CRITICAL wreck spill scales by the wrecked
   morph's grade instead,** same cap -- E 4 / D 6 / C 8 / B 10 / A 12 / S 13 /
   S+ 14 units.
3. ~~Proficiency vs aptitudes~~ -- RESOLVED by precedence: Proficiency replaces
   the set.
4. **Injury -- SHAPE LOCKED (Mac, 2026-07-24):** at 0 Hitpoints the outcome is
   **random: injury or death, with higher crew grade weighting toward injury**
   (LIVE since Grade Arc S7: `src/starfarer/injury.js`, injectable rng).
   Injuries **heal over time**; injured crew stay fully usable; an injured crew
   member reaching 0 Hitpoints **dies permanently** (no roll). No stat penalty
   while injured -- the injury IS the perma-death exposure. No treatment room:
   healing is passive. This supersedes the old blood-mark death roll per
   precedence. **Values LOCKED (Mac): injury chance by crew grade E 50 / D 55 /
   C 60 / B 65 / A 70 / S 80 / S+ 90%; an injury heals after 3 systems visited**
   (the wage clock -- healing takes travel, not waiting).
5. **GUNNERY "Store and Remove"** -- DEFERRED (Mac, 2026-07-24): parked until
   space combat is revisited.
6. **HANGAR capacity + multiples** -- RESOLVED: the grade drives capacity (curve
   to 6), and **all modules build once** (Mac, 2026-07-24). One of each, grades
   the only growth.
7. **QUARTERS** -- RESOLVED (Mac, 2026-07-24): the grade sets the crew cap,
   locked 2/3/4/5/6/8/10 E->S+. Crew hired at space stations (per the ENGINE
   ruling).
8. **GALLEY** -- RESOLVED (Mac, 2026-07-24): the shipped glint-per-systems
   economy is the substrate; the GALLEY discount curve is locked (0..40%).
9. **TRAINING** -- STRUCK (Mac, 2026-07-24). Dead: never built, and its purpose
   (growing aptitudes) died with the aptitude set.
10. **CORRIDOR / LIFT** -- RESOLVED (Mac, 2026-07-24): no grade, purely
    cosmetic, multiples allowed.
11. **Q11 -- RESOLVED (Mac, 2026-07-24): module upgrades are FREE at the
    moment.** The BUILD tab's chip is the surface: a placed graded module's
    chip wears its grade and a plain tap climbs it one rung, capped S+;
    build-once is enforced at the same chip. A future cost (WORKSHOP +
    refined materials was the presumed shape) is Mac's call when he wants
    one -- the hook is `upgradeType` in the panel controller.
12. **QM -- RESOLVED (Mac, 2026-07-24): ENGINE is a percent module.** Its
    grade sets the roll-weighting strength (S8); Proficiency multiplies it on
    the one shared rule. No third bucket.
13. **QO -- RESOLVED (Mac, 2026-07-24): danger SHIFTS, never caps. LIVE
    since Grade Arc S8.** The mechanism: one knob `k` tilts the recruit/drop
    weights geometrically -- weight_i x (1+k)^i over the ladder -- so k = 0
    is the identity, no rung is ever zeroed or walled, and rising k slides
    the whole distribution upward. The ENGINE's grade curve (E 0 .. S+ 0.50,
    x the stationed multiplier) and the galaxy's DANGER BAND (quiet 0 ..
    overrun 0.38) STACK additively into k. Both curves are AUTHORED (flagged:
    Fable, S8) -- one word retunes them. Where it bites: station recruit
    pools (frozen into the books at first visit so a recruit never changes
    grade between visits), wreck morph specs (born once per session at the
    wreckSpec seam, the tilt fixed at surface entry -- an unclaimed wreck
    found after the galaxy hardened may roll higher; the world moved on),
    and crew weapon rolls (the same single draw, remapped).
14. **QN -- RESOLVED and BROADENED (Mac, 2026-07-24): everything starts at E
    on a new game.** Starter crew, their weapons, the starter morph, every
    starting module -- the ladder's floor, no exceptions. See The E start.

## Pointers

- [[Vessel Management]] -- the module catalogue this reworks; carries a
  breadcrumb to here, not yet reconciled.
- [[Starfarers]] -- the aptitude and blood-mark model Q5 / Q6 touch.
- [[Economy & Loot]] -- glint / warp cores, the only economy that exists today.
- [[Morph Design]] -- morph specs and the hangar swap loop.
