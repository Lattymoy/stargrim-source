# Grade Arc

**Status:** OPENED 2026-07-24. Builds the LOCKED [[Grade System]] into the game.
The design doc is the contract; this arc is the construction order. Root-fix
law for the whole arc (Mac): no guesswork, no band-aids -- every stage lands
with its gate proven red against a real break class before its green is
trusted, and every value comes from ONE module, never scattered.

## The root decision: one ladder module

Every curve, weight, cost and cap lives in **`src/grade/ladder.js`** -- pure
data + pure lookups, no imports from game code. Everything else (starfarer
generator, morph spec, modules, caverns, warp, hold, workshop) consumes it.
The existing six-tier `GRADES` in `src/starfarer/data.js` (S..E, base stats,
bornMarks, uniqueChance) is REWIRED in S2 to source its ladder identity
(order, weights, colors) from the new module; bornMarks / uniqueChance stay
starfarer-local since they are mark-system fields, not ladder fields.

## Stages

- **S1 -- The ladder + every locked value (DATA).** `src/grade/ladder.js`:
  the seven tiers, index + integer-stat mapping (E=1..S+=7), and every table
  the design locked: morph armor/shield/speeds, weapon damage + the plus
  system, crew speed, roll weights, injury chances + heal clock, quarters cap,
  hangar slots, reactor free-jump, sensors hops, cargo slots, galley discount,
  workshop forge ceiling, refining tiers/ratios/plus-costs, wreck spill band,
  proficiency bonus rules, cavern class table + foe HP rescale. Gate:
  `grade-ladder.test.mjs`, every table asserted against the bible values,
  red-proven.
- **S2 -- Grade records on entities.** Starfarer generator: S+ joins the roll
  (new weights), the three stats (Proficiency/Hitpoints/Speed) derived from
  grade, weapon roll pool gains Melee + an independent weapon grade.
  `generateMorphSpec` + weapon records gain a `grade` field. Save-shape
  migration for existing records.
- **S3 -- Morph + weapon curves live on the surface.** Armor pool, shield
  barrier, speed multipliers, weapon damage x (grade + plus).
- **S4 -- Crew-only caverns.** The cavern player becomes the piloted crew
  member whole: Hitpoints pool (one hit = one point), crew Speed, the rolled
  class weapon (melee pose flagged as an authoring need), morph removed from
  cavern entry, foe HP rescale.
- **S5 -- Modules live.** `grade` on placed modules + the upgrade action;
  HANGAR slots, QUARTERS cap, REACTOR free-jump, SENSORS fog, CARGO hold cap,
  GALLEY discount, Proficiency bonus wiring.
- **S6 -- WORKSHOP: refining + the forge.** Five refined item ids, refine flow
  (tier gating + ratios), the persistent plus track + costs.
- **S7 -- Injury + travel integration.** The zero-Hitpoints roll, the
  3-systems heal clock riding `travelClock`, wreck spill re-key.
- **S8 -- ENGINE weighting + balance pass.** Drop/crew rolls weighted by the
  ENGINE grade; a playtest tuning sweep.

Deferred outside the arc: COMMAND (needs in-system flight), GUNNERY (space
combat revisit), crafting (named future block).

## Log

- **S1 SHIPPED 2026-07-24.** `src/grade/ladder.js` -- the seven-tier ladder +
  seventeen locked tables as frozen data with pure lookups. Gate
  `grade-ladder.test.mjs` registered (OWNERS: GRADE), red-proven against two
  break classes (a wrong table value; a ladder-order corruption) before its
  green was trusted.
