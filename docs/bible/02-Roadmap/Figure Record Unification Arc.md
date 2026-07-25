# Figure/Record Unification Arc

**Status:** COMPLETE (2026-07-24, S1-S3 + residuals). **Mac's ruling: option A --
starfarers ARE the crew.** Closed by [[Codebase Audit 2026-07-24i]].

## The contradiction this arc closes

Two populations existed. The ship panel spawned an ANONYMOUS figure per work
seat (any module with a pose), identified by a numeric callsign; the roster
held the recruited STARFARERS, who carry grade, Proficiency, Hitpoints and
injuries. The population that occupied seats had no Proficiency, and the
population with Proficiency never occupied a seat -- which is why
`stationedProf` floored at P1. That was never an unwired function; it was a
model contradiction, and it made the [[Grade System]]'s stationed-hand
multiplier decoration by construction.

Three tells, all found in the research pass: `starfarer.seat` existed on the
record and was sanitized every load but **written nowhere**; an earlier attempt
to map `starfarers[i]` onto seat `i` had been made and REVERTED, its reasoning
left in the code ("A ship crew member is CREW, not a starfarer"); and
[[Vessel Management]] argued both sides within one document.

**THE SEAT IS THE MODULE TYPE.** Graded modules build once, so the type is
unique -- and unlike an index it survives the re-indexing that removing a
module already performs on every figure's `home`.

---

## Stages

- **S1 SHIPPED 2026-07-24 -- one population.** `initCrew` (per-seat spawn) and
  `spawnCrew` retired; `makeCrewFigure(sf)` + `syncCrewToRoster(crew, ship,
  starfarers)` replace them. A figure exists per LIVING starfarer, starts
  STORED, and its post is restored from the record's own `seat` on every
  construction and every panel open -- so hires, deaths and injuries all land
  without a bespoke event. `_seat`/`_unseat` on the controller are now the only
  ways a figure takes or leaves a post, and both stamp the record; a module
  removed under a worker unseats them. Portraits and labels key off the RECORD
  (an injured hand reads as injured wherever they stand). Gate
  `crew-unification.test.mjs` 10 assertions, red-proven twice (the seat stamped
  by index instead of type; dead crew keeping their figures). 108/108.

  **A superseded LAW, deliberately inverted.** `crew-portraits` asserted the
  opposite of this arc -- that the panel must NOT read the roster. That guard
  was written against the earlier bad wiring and hardened the wrong model with
  it. Both legs were inverted in place with the full reasoning kept, rather
  than quietly deleted: the record is the person now.

- **S2 SHIPPED 2026-07-24 -- Proficiency is LIVE.** `stationedProf(modules,
  type, crew)` is a straight lookup now: whoever is seated at that module type
  lends their Proficiency. An INJURED hand still works their post (injured crew
  are fully usable, [[Starfarers]]); a DEAD one does not -- the roster drops
  them and the seat empties. The roster threads through all seven effect
  functions and **every one of the eight call sites** (ship panel, station
  panel x2, travel clock, hold, surface scene, warp cores, map scene);
  `rollShiftK` picks the roster off the game itself, so the S8 tilt gained a
  stationed ENGINE hand without a single caller changing. The `crew` parameter
  is optional and absent means P1 -- exactly the pre-arc behaviour -- so no
  seam could break silently while being wired.

  What this turns on, after being decoration since the Grade System locked:
  the GALLEY discount and REACTOR free-jump multiply by up to x1.6 at S+;
  HANGAR / QUARTERS / SENSORS / CARGO take a full +1 GRADE step at P5+ (a
  stationed A-grade hand or better); the ENGINE's roll tilt widens with its
  operator. Gate grew to 17 assertions, red-proven twice (the lookup severed
  back to the floor; a dead hand still counted). 108/108.

- **S3 SHIPPED 2026-07-24 -- the surfaces. THE ARC IS COMPLETE.** The strip
  now answers "who is hurt" at a glance: an injured hand's slot burns the same
  hurt red the cavern pips use, across three surfaces (frame colour, frame
  weight, label colour). This closes the unfinished wire audit i recorded --
  the `injured` flag S1 populated had no reader. A placed hand labels its POST,
  a stored one its NAME (the record's, not a synthetic callsign).
  `hangarCrewed`/`workshopCrewed` inherited the model change for free, and the
  QUARTERS cap needed nothing: it already counted LIVING crew (built S5,
  threaded S2), so a death frees a bunk. Gate at 26 assertions. 108/108.

  **A second coarse-probe caught, on the record.** The first injured leg
  asserted `entry.injured` appeared in the renderer at all -- and severing the
  frame left it GREEN, because two other uses kept the string alive. Each
  surface is now asserted separately and each was red-proven on its own. Same
  class as the S2 displacement pin: an assertion that cannot see the thing it
  guards.

---

## Residuals resolved (Mac, 2026-07-24)

Two loose ends the arc left, both closed rather than documented around:

1. **A record is a person, so its identity holds.** `applySettlement` replaced
   every PAID record with a shallow clone, so a starfarer became a different
   object after each payday. Harmless while a record was just a bag of stats;
   not harmless once it owns a seat, an injury and a post -- anything holding
   one across a travel tick was reading the corpse of the old object. The
   settlement now stamps the pay date IN PLACE. The slice stays pure where
   purity buys something (a new array, the cleared activeId when the active
   member walks out); the person is not swapped out to write a date on them.
   Red-proven by restoring the clone.
2. **The stargaze card's MARKS row could never populate.** Marks retired in
   the [[Vestige Retirement Arc]], so the row rendered an em dash forever. It
   now carries what a starter actually brings: their rolled weapon class and
   the wage they will want. The scene's header comments still promised the six
   stats and `getComputedStats`; both corrected.

**Still open for Mac:** the stargaze screen itself. A run now SEEDS one random crew
member (Module Unlock Arc S2) while stargaze still rolls three candidates to
pick from -- so the two paths would hand the player two people. Either stargaze
retires (random start, straight into the galaxy) or it becomes the way that one
crew member is chosen. Not guessed.
