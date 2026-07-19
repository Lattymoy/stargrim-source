# Starfarers (Stargrim)

**Status:** DESIGN, started 2026-05-30. The character layer: who the player IS
and who they recruit. Adapted from the vestige-gps **survivor system**
(`core/survivorGenerator.js`) - the procedural-character + grades + personalities
+ marks + permadeath-blood-mark model proven there - reshaped for Stargrim's
solo-start, ship-crewed, exposure-survival loop. This doc is the spine the
port builds against.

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
- The **starfarer** (via aptitudes) governs how well the crew **operates** that
  hardware - how sharply you fly it, how well you run the weapon, how fast you
  repair it, how far you see.
- **Gear** owns on-foot defense + the environmental threshold (below).

Person + machine, both required. A great Gunner on an unarmed ship is wasted; a
heavily-armed ship with no Gunner runs degraded. This is the reason recruiting
matters: **you cannot crew four stations alone.**

---

## Stats (CANON shape, PROPOSED numbers)

Six numbers, read as "two about the body, four about the job." Grade sets the
base across all six; personality offsets them; marks bend them; blood marks
penalize them. (Same pipeline as vestige, just six keys instead of four.)

### Universal (every starfarer, seat-independent)

| Stat | Domain | Notes |
|---|---|---|
| **HLTH** | on-foot HP + the death brackets | **No regen** (CANON). The permadeath spine runs through it. |
| **TOLERANCE** | exposure bleed-rate past gear's environmental wall | The expedition-survival stat. See Exposure below. |

### Aptitudes (one per ship seat; **assigned, not innate**)

A starfarer carries a profile across all four; you **slot them into a seat** and
the matching aptitude drives that station. The same person is a great Gunner and
a mediocre Engineer depending on their numbers - flexible people, not locked
classes.

| Aptitude | Seat | Governs (PROPOSED) |
|---|---|---|
| **Piloting** | Pilot | warp route-web visibility — fog-of-war reveal ([[Warp & Travel]]) |
| **Gunnery** | Gunner | how well ship weapons are run (not their damage) |
| **Engineering** | Engineer | repair rate / power / overheat tolerance |
| **Wayfaring** | Wayfarer | nav / scan / **detection** (the dropped STLH idea, relocated from foot to ship) |

**Removed from vestige:** META (rations) - no food/water consumption (CANON).
STLH-as-on-foot-stealth - detection leaves the surface and returns as **Wayfaring**
on the ship. On-foot threat is now **combat + exposure**, no sneak layer (a
deliberate consequence of dropping STLH, not a side effect).

---

## Exposure: the on-ground survival pressure (CANON model, PROPOSED numbers)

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

## Grades (PROPOSED, port from vestige)

Grades set base stats (now across six), born-mark count, and unique-mark chance.
The vestige weighted roll (S 3% ... C 35% ... E 8%) stays - but it is the
**recruit spread**: who you find out in the universe is graded by that table.
Your **starting starfarer is hand-placed**, not rolled (the player "chooses from
a selection of starfarers" - a curated handful, not a random S-or-E pull).

Grade base values, born-mark counts, and unique chances port from vestige's
`GRADES` table; whether the six stats share one base per grade (as vestige's four
did) or split universal-vs-aptitude bases is **OPEN** (tune once aptitudes have
consumers).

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

## Permadeath + blood marks (CANON, kept whole)

The vestige **blood-mark permadeath spiral** ports intact - it IS the
hardcore-survival spine and aligns 1:1 with no-regen:

- On death, roll an HLTH-gated tier: sprained / broken / amputated / permadeath
  (HLTH-based table from vestige `rollDeathBloodMark`).
- A blood mark disables a random existing mark and tanks HLTH; one blood-mark
  slot. **Dying with a blood mark already = permadeath.**
- Lower HLTH -> worse next-death bracket -> the spiral. HLTH-boosting grades/
  marks are literal life insurance.

**Solo sharpens it (CANON consequence).** With a single starfarer, your first
death is the whole run, early. A roster is the buffer you earn - **recruiting
allies IS your resilience.** Early game is knife's-edge; that difficulty arc
falls straight out of the model and is leaned into, not smoothed.

---

## Solo seam: empty seats (CANON intent, OPEN behavior)

One starfarer fills one seat; the other three run **unmanned / degraded**.
Recruiting lights them up. **OPEN:** exactly what an empty seat does (ship runs at
a penalty? stations simply off? an autopilot floor?). This is the solo-difficulty
knob and it needs the ship-interior systems to exist - correctly deferred until
then, so the curve is fit to real use, not guessed.

---

## What ports, adapts, leaves behind

**Ports (pure logic, decision-free):** the generator skeleton - grades,
personalities, marks, blood marks, the death-roll spiral, `getComputedStats`,
the seeded RNG. Pure-functioned into `src/starfarer/`, harness-tested like
`src/space/` (mirror vestige's tests + a `sanitizeSpec` idempotency stress).

**Adapts:** the stat list (four -> six, new domains), grade base shape, the mark
table (six-stat span + aptitude marks), `getSquadBonuses` (kept, data-only).

**Leaves behind:**
- **Rations / META** - no consumption pressure.
- **STLH-as-stealth** - detection moves to Wayfaring on the ship.
- **Appearance gen** - Stargrim has the crew rig (`src/crew-rig.mjs` + `src/sprite/`);
  only the trait *fields* map onto it, not vestige's renderer.
- **Per-starfarer equipment + backpack** - deferred; tangled with the
  ground-combat gear ([[Combat Prototype]]) AND the ship-as-shared-cargo question.
- **Phaser texture / CONFIG coupling** - pure-functioned out, like the rest of
  `src/`.

---

## Build order (PROPOSED, one piece at a time)

Same discipline as the ship + celestial work: design -> build -> tune -> lock -> next.

1. **Pure core port.** [SHIPPED 2026-05-30] `src/starfarer/` (`data.js` + `generator.js`
   + `index.js`) - grades, personalities, marks, blood marks, death spiral,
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
3. **Stat -> system wiring.** [BLOCKED - needs consumers] TOLERANCE -> exposure
   bleed (needs the survival sim + gear rating); aptitudes -> their stations
   (needs ship interior + ship combat). Each wires as its consumer lands - not
   buildable yet without inventing the unbuilt systems.
4. **Appearance.** Map the trait fields onto the crew rig.
5. **Recruitment economy.** Where/how you find + recruit graded starfarers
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
- **Exposure numbers** - suit rating bands, bleed rate, TOLERANCE curve.
- **Mark table** - final list across six stats; fate of the combat-utility
  flag-marks (re-point to aptitude vs drop).
- **Grade stat shape** - one base per grade across six, or universal-vs-aptitude
  split bases.
- **Recruitment economy** - where allies come from and what they cost.
- **Per-starfarer equipment** - on-foot gear vs ship-shared cargo.
- **Party-on-surface** - deferred; additive when it lands.
