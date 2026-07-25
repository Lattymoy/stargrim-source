# Starfarers (Stargrim)

**Status:** DESIGN, started 2026-05-30; **reconciled to the [[Grade System]]
2026-07-24** -- three stats (Proficiency / Hitpoints / Speed) on the 1-7 ladder,
the seven-tier grade table, the injury model. The character layer: who the
player IS and who they recruit. Adapted from the vestige-gps **survivor system**
(`core/survivorGenerator.js`); the six-stat / aptitude / blood-mark shapes it
arrived with are retired below.

**Built so far:** the generator / roster / data (`src/starfarer/`) — procedural
records with grade, personality, the six stats (hlth/tol/pilot/gun/eng/way),
marks, and the permadeath blood-mark spiral. One-word codenames come from a
curated pool of real words (`src/starfarer/codename.js`) assigned procedurally
by seed: deterministic with roster dedup; the ported vestige `NAMES` list is
removed. As of 2026-06-02 the **new-game
pick is wired** (`src/game/stargazeScene.js`, the runtime's first scene):
`rollStarterCandidates` rolls three, each shown with their identity (grade,
personality, stats via `getComputedStats` so marks fold in, marks) and a
distinct look, and the chosen one seeds the persistent roster via the existing
`createRoster`. Appearance is a DISPLAY-LAYER helper (`src/starfarer/appearance.js`,
deterministic from the seed) — deliberately NOT on the record yet. Deferred
(touch later): appearance promoted onto the record, stat→system wiring,
recruitment, equipment.

> **RESOLVED (2026-06-16) — the persistence gap is now MOOT.** The canonical
> Starfarer look is no longer the per-character procedural `appearanceFor` system.
> Per [[Morph Design]] Q8, a Starfarer is represented two ways, neither
> per-character-procedural:
>
> - **In-world: the VOXEL figure** — one cohesive BLACK figure (rendered AMBER in
>   the ship UI), shown on foot (the morph swap/ejection windows) — the same figure
>   for every Starfarer.
> - **In the roster/hub UI: a PORTRAIT** drawn from the [[Crew Portraits]] pool by
>   callsign (the locked amber-halftone look).
>
> Because neither is a per-character generated look, **there is nothing per-character
> to persist** — the old "set `appearanceFor(chosen)` once, not stored on
> `game.crew`, resets on reload" concern dissolves entirely. (`appearanceFor` /
> `src/starfarer/appearance.js` still exists and is referenced by
> `stargazeScene.js`, but it is **no longer the canonical Starfarer appearance** —
> deprecated like the procedural-morph genome is now cosmetic-only.) The
> deleted on-foot `surfaceScene` that once consumed the procedural look is replaced
> by the voxel figure surfacing in the Q6/Q7 on-foot moments.

Sources: [[Game Vision]], [[Universe Objects]] (ecosystem band = the exposure
pressure), [[Ships]] (the hardware the crew operates), [[Ship Combat]],
[[Combat Prototype]] (on-foot), [[Space Integration Arc]]. Port source:
vestige-gps `core/survivorGenerator.js` + its `docs/bible/02-Systems/Survivors.md`.

> Labels (same as [[Universe Objects]] / [[Ships]]): **CANON** = Mac's stated
> vision, do not contradict. **PROPOSED** = a framework drafted for ratification,
> change freely. **OPEN** = unresolved, do not invent past it.

---

## The fantasy (CANON)

You start and play as a **single starfarer**. You will recruit others, switch
between them, and take them along on expeditions. The game holds a roster
(`starfarers[]`) with one **active/deployed** at a time - seeded with one curated
starting character, grown by recruitment. (This is the same array+deploy-flag
seam vestige already had; Stargrim seeds it with one instead of a rolled pile.)

**Solo for now (CANON, 2026-05-30).** Expeditions deploy ONE starfarer; the rest
stay with the ship. A party on the surface at once is deferred - it is purely
additive on top of this model (the array already holds many), so starting solo
paints into no corner. It also keeps the first port decision-free: the
squad-on-surface question was the one piece the source could not answer.

This partially resolves the [[Game Vision]] **pillar reconciliation** (crew-first
vs solo + recruitable allies): the answer is **solo protagonist who crews a ship
and recruits allies**, not a crew-from-the-start.

---

## The lane rule, one level deeper (CANON)

Vestige's rule: survivors own survival + economy, never combat math (weapon
damage / gear defense). Stargrim keeps the spirit but deepens it, because combat
and piloting are now **crew jobs**:

- The **ship** owns the combat + traverse **hardware** - weapon damage, hull,
  thrust, range. An unarmed ship does no damage no matter who sits at the gun.
- The **starfarer** (via Proficiency) governs how well the crew **operates**
  that hardware - the stationed hand's Proficiency is the multiplier on their
  module's effect.
- **Gear** owns on-foot defense + the environmental threshold (below).

Person + machine, both required. A great Gunner on an unarmed ship is wasted; a
heavily-armed ship with no Gunner runs degraded. This is the reason recruiting
matters: **you cannot crew four stations alone.**

---

## Stats (reconciled to [[Grade System]], 2026-07-24)

**Three stats, all grade-driven on the 1-7 ladder** (E=1 .. S+=7), one value per
grade. Personality and marks may still offset them (mark table pending re-fit).
The six-stat model below this line and the aptitude set are RETIRED.

| Stat            | Scale                     | Governs                                                                                                                |
| --------------- | ------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| **Proficiency** | 1-7                       | the stationed module's bonus: x1.1 per point above 1 on percent modules, +1 step at P5+ on integer modules, P1 nothing |
| **Hitpoints**   | 1-7                       | hits taken on foot until death / injury -- one foe hit costs exactly 1                                                 |
| **Speed**       | curve in [[Grade System]] | on-foot pace, 95..125% of the cavern 112 u/s                                                                           |

**Retired with the six-stat model:** HLTH (Hitpoints replace it), TOLERANCE and
the exposure design (below, kept as historical prose until Mac revisits
survival pressure), and all four aptitudes -- Piloting's map reveal moved to the
SENSORS module as fog-of-war, Engineering's warp discount became the REACTOR's
free-jump grade, Gunnery and Wayfaring wait on the space-combat revisit.

**Crew weapons (LOCKED):** each starfarer rolls a weapon at generation --
**Melee, Pistol or Rifle** (equal thirds), never swappable, plus the weapon's
own grade rolled independently on the recruit weight table. Damage / Ticks /
Range ride the weapon's grade ([[Grade System]] cavern balance).

---

## Exposure: the on-ground survival pressure (RETIRED 2026-07-24 with TOLERANCE; kept as historical prose)

There is no hunger/thirst. The pressure on a planet surface is **temperature /
exposure**, set by where the world sits in its star's ecosystem band
([[Universe Objects]]): scorched inner-band cooks you, frozen outer-band freezes
you. **Gear sets the wall; TOLERANCE bends time at the wall** - one number each
side, no overlap:

- **Gear (the threshold).** A suit carries an environmental rating - the band of
  conditions it neutralizes. Inside the rating you take **zero** exposure. This
  is the gear lane (gear = defense), unchanged.
- **TOLERANCE (the rate past it).** Step past your suit's rating (push into a
  world you are under-rated for) and a **bleed timer** starts draining HLTH.
  TOLERANCE multiplies how fast that bleed runs. High = slow bleed, more minutes
  in the red to grab loot and leave; low = fast bleed, the red zone is a death
  sentence. **The stat never makes an unsafe world safe** - only gear raises the
  wall. The stat only governs your grace period once you choose to cross it.

This makes exposure a **risk you spend**, not a wall you bonk: bring the better
suit, or push a high-TOLERANCE starfarer into an under-rated world because the
reward is worth the bleed. It reuses what exists - the band gives the threshold
meaning, gear is the existing defense lane, TOLERANCE is the new stat slot.

---

## Grades (LOCKED, reconciled 2026-07-24)

Seven tiers: **E, D, C, B, A, S, S+.** The recruit spread at stations is
**E 8 / D 20 / C 34 / B 22 / A 12 / S 3 / S+ 1** (%), weighted upward by the
vessel's ENGINE grade. Wages scale by grade (the shipped 15..100 band). The
starting starfarer stays hand-placed, not rolled. Born-mark counts and
unique-mark chances still port from the vestige `GRADES` table; base-stat
spreads are superseded by the three-stat model above.

---

## Personalities (port from vestige)

The 10 personalities port as-is: each offsets the stat block (now six keys) and
carries quips. The `stats:{}` + `randomStat` mechanism works unchanged over six
stats. **Quips become crew barks** - free flavor on the ship and on expeditions.

---

## Marks (CANON: marks boost any of the six)

**Decision (2026-05-30): marks can boost ANY of the six stats** (HLTH, TOLERANCE,
and the four aptitudes), including making someone a better Gunner/Pilot/Engineer/
Wayfarer. This is the **main lever of crew identity** - a "Deadeye" (+Gunnery) is
a natural gunner, an "Iron Gut" (+TOLERANCE) is your expedition specialist. The
lane rule survives in spirit: a mark never grants raw weapon/gear numbers, only
bends the **person** operating them.

Bucket-by-bucket against the vestige table:

- **Survival marks** (was one-per-stat: Ironclad/Efficient/Pathfinder/Shadow) ->
  now span all six. Same mechanism, more marks to author.
- **Economy marks** (Scavenger +loot, Pack Rat +backpack) -> port as-is, still
  pure economy.
- **Negative marks** -> port, and now able to **tank an aptitude** (e.g. a
  "Shaky Hands" -Gunnery), which makes liabilities interesting beyond just -HLTH.
- **Combat-utility flag-marks** (vestige's Quick Hands / Thick Skin / Slippery /
  Resilient - flags that reached into weapon/gear math) -> the one place the lane
  wall still stands. **OPEN:** re-point each at an aptitude, or drop. Decide when
  the mark table is authored.
- **Unique marks** -> Soulbound (gear-survives-death) ports; **Leader** (squad
  aura) ports as **data-only - no consumer while solo** (exactly as vestige left
  `getSquadBonuses` NOT WIRED); **Sixth Sense** (detection) moves into Wayfaring's
  lane.

Squad-scoped marks finally get a real consumer when "take them along" expands to
a crewed ship / party - an **expansion** of the source, not just a port.

---

## Death and injury (LIVE since Grade Arc S7 -- replaces the blood-mark spiral)

The vestige blood-mark death roll is SUPERSEDED by the [[Grade System]] injury
model, live in `src/starfarer/injury.js` (its legacy code path is
consumer-less; retirement rides the mark re-fit):

- At **0 Hitpoints**, a random roll: **injury or death**, weighted toward
  injury by the crew member's grade (survive-as-injured E 50% -> S+ 90%).
- **Injuries heal after 3 systems visited** (the wage clock -- healing takes
  travel). No treatment room exists; healing is passive.
- Injured crew are **fully usable**; the injury is the exposure: an injured
  crew member reaching 0 Hitpoints **dies permanently, no roll.**

**Solo still sharpens it (CANON consequence).** With a single starfarer, your
first bad roll can be the whole run. A roster is the buffer you earn --
**recruiting allies IS your resilience.** The knife's-edge early game falls
straight out of the model and is leaned into, not smoothed.

---

## Solo seam: empty seats (ANSWERED 2026-07-24)

One starfarer fills one seat; every other post runs **unmanned**. Recruiting
lights them up -- the ship gets no wider, it gets better staffed.

**The old OPEN is closed** by the [[Grade System]] and the
[[Figure Record Unification Arc]], and the answer is the third option that was on the table:
**an unmanned post is not a penalty, it is the FLOOR.** A module always
delivers its grade at Proficiency 1; a stationed hand multiplies the percent
modules (x1.0 .. x1.6) and adds a whole GRADE STEP to the integer ones at P5+.
So solo play is never punished into unplayability -- it simply never collects
the crew bonus, which is exactly the difficulty knob the seam was reaching
for, fitted to a built system rather than guessed.

The record owns its seat (`starfarer.seat`, keyed by module TYPE), and two
invariants hold by construction: **no seat, no operator** (capacity-only
modules refuse a hand) and **one hand per post**.

---

## What ports, adapts, leaves behind

**Ports (pure logic, decision-free):** the generator skeleton - grades,
personalities, the seeded RNG. (Marks, blood marks, the death-roll spiral and
`getComputedStats` were RETIRED 2026-07-24, [[Vestige Retirement Arc]].) Pure-functioned into `src/starfarer/`, harness-tested like
`src/space/` (mirror vestige's tests + a `sanitizeSpec` idempotency stress).

**Adapts:** the stat list (four -> six, new domains), grade base shape, the mark
table (six-stat span + aptitude marks), `getSquadBonuses` (kept, data-only).

**Leaves behind:**

- **Rations / META** - no consumption pressure.
- **STLH-as-stealth** - detection moves to Wayfaring on the ship.
- **Appearance gen** - Stargrim has the crew rig (`src/crew-rig.mjs` + `src/sprite/`);
  only the trait _fields_ map onto it, not vestige's renderer.
- **Per-starfarer equipment + backpack** - deferred; tangled with the
  ground-combat gear ([[Combat Prototype]]) AND the ship-as-shared-cargo question.
- **Phaser texture / CONFIG coupling** - pure-functioned out, like the rest of
  `src/`.

---

## Build order (PROPOSED, one piece at a time)

Same discipline as the ship + celestial work: design -> build -> tune -> lock -> next.

1. **Pure core port.** [SHIPPED 2026-05-30] `src/starfarer/` (`data.js` + `generator.js`
   - `index.js`) - grades, personalities, marks, blood marks, death spiral,
     `getComputedStats` over the six stats. Vestige coupling stripped. Harness
     `test-harness/tests/starfarer.test.mjs` (in `test:fast`), incl. a 10k idempotency
     stress. Deep-audited: fixed sanitize dedupe + cap + squad-disable consistency.
2. **Roster operations.** [SHIPPED 2026-05-30] `src/starfarer/roster.js` - roll
   starter candidates (the "choose from a selection" set), `createRoster`, active/
   deploy tracking + switching (solo: one deployed, `deployed` flag synced to
   `activeId`), `recruit`, and `handleDeath` (the permadeath spiral with active
   reassignment to the next living member, or run-over). Pure over a minimal
   `{ starfarers, activeId }` slice (commits no save schema). Harness
   `test-harness/tests/starfarer-roster.test.mjs` (in `test:fast`). The logic layer the
   starter-select + recruitment + permadeath sit on.
3. **Stat -> system wiring.** DONE where the model kept the stat: the three
   Grade System stats are fully live (Grade Arc S1-S8). What remains rides
   parked systems only: the exposure hook (Mac's future call). The seat
   Proficiency read went LIVE 2026-07-24 ([[Figure Record Unification Arc]]).
   Aptitudes were RETIRED in the 2026-07-24 reconciliation.
4. **Appearance.** Map the trait fields onto the crew rig.
5. **Recruitment economy.** BUILT (stations: seeded books, hire fees under
   the GALLEY discount, QUARTERS cap, pools frozen at first visit under the
   S8 tilt). What remains is flavor breadth, not mechanism
   (stations? - [[Universe Objects]]). Lights up the empty seats. (Roster ops in
   #2 are the substrate; this is the world-side source + cost.)
6. **Inspector / tuning surface.** A durable editor (`editors/`) that generates +
   renders starfarers and simulates the spiral - where the OPEN balance (grade
   aptitude-spread, mark magnitudes) gets eyeballed. Wants #4 (appearance) to draw.
7. **Later:** per-starfarer equipment; party-on-surface (additive); save shape
   (roster + active + per-starfarer state; will want a `sanitizeRoster`).

---

## Open decisions (OPEN)

- **Empty-seat behavior** - the solo-difficulty knob (penalty / off / autopilot).
- **Exposure's fate** - TOLERANCE retired with the six-stat model; whether the
  gear-wall / bleed pressure returns in another shape is Mac's future call.
- **Mark table** - re-fit to the three stats; fate of the combat-utility
  flag-marks.
- **Party-on-surface** - deferred; additive when it lands. (Recruitment economy
  is CLOSED: stations, wages, hire fees, GALLEY relief -- see [[Grade System]].)
