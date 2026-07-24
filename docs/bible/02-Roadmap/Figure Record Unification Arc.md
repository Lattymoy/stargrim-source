# Figure/Record Unification Arc

**Status:** IN PROGRESS (opened 2026-07-24). **Mac's ruling: option A --
starfarers ARE the crew.**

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

- **S2 -- Proficiency goes live.** `stationedProf(modules, type, crew)` reads
  the seated record's `prof`; thread the roster through the effect functions
  (optional param, P1 default, so nothing breaks before it is wired) and their
  call sites. This is the payoff: every percent module and every P5+ integer
  step stops being decoration.

- **S3 -- the surfaces and the laws.** `hangarCrewed`/`workshopCrewed` already
  read figures, so they inherit the change; QUARTERS cap ties to roster size at
  the hire door; the strip shows who is stationed where, injured included.
