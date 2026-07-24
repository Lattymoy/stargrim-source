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

- **S3 SHIPPED 2026-07-24.** The curves go live on the surface. New pure seam
  `src/morph/loadout.js` (morphLoadout / drainPool / weaponDmgMulFor) between
  the ladder and the scene. setPlayerMorph stamps grade + pool + barrier
  (full on mounting -- the barrier is PER-MACHINE, encounters refill the pool
  only); hydratePlayerMorph stamps the weapon grades + the persistent plus
  from game state; every intake (slam, lancer bolts via the combined-pool
  adapter) drains shield-first through one helper; top speed multiplies per
  form at the one MAX resolution; every fired strike scales once at the bind
  (blade, slug, mortar, floater all read the wrapped step). gameState gains
  `weapons` (E-start) + `weaponPlus` 0; the HUD pool bar reads the graded max
  with a cyan barrier sliver whose presence itself reads as grade. Gate
  `grade-surface.test.mjs` (10 assertions over the REAL seams incl. a full
  game-tree mount), red-proven against an inverted intake and a form mix-up.
  97/97 fast.
- **S2 SHIPPED 2026-07-24.** Grade records on entities. Starfarers: S+ joins
  GRADES (weights sourced from the ladder -- C 34, S+ 1), the wage walk rides
  all seven rungs (S recalibrates 75 -> 65, the one seeded-price shift), the
  three stats derive from the grade, and the crew weapon (class + independent
  grade) rolls on a SALTED side-stream so every existing seed stays
  byte-identical -- two pre-change identities are pinned in the gate as the
  displacement guard. Morph specs roll a grade on a third salted stream; the
  authored starter is graded E (the ladder's floor) so restore == fresh. One
  load seam hydrates legacy saves (restoreGame: sanitize + hydrateSpecGrade),
  no version bump. Station + stargaze cards show the three stats + the rolled
  arm; the six-stat read path is retired. Gate `grade-records.test.mjs` (18
  assertions), red-proven against a main-stream displacement and a weights
  drift. 96/96 fast.
- **S1 SHIPPED 2026-07-24.** `src/grade/ladder.js` -- the seven-tier ladder +
  seventeen locked tables as frozen data with pure lookups. Gate
  `grade-ladder.test.mjs` registered (OWNERS: GRADE), red-proven against two
  break classes (a wrong table value; a ladder-order corruption) before its
  green was trusted.
