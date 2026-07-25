# Codebase Audit 2026-07-24j — The Day's Three Arcs, Whole-Tree

**Status:** RECORD (2026-07-24) — findings and fixes. **Scope:** a whole-tree
pass over the day's completed work: the [[Grade Arc]] (S1-S8), the
[[Vestige Retirement Arc]] (S1-S3) and the [[Figure Record Unification Arc]]
(S1-S3). Follows [[Codebase Audit 2026-07-24i]].

---

## 1. Verified whole

- **108/108 fresh**, before and after every fix below.
- **No new dead code across three arcs**: the scan still reports 47, all
  verdicted — the arcs' new exports (`hasSeat`, `makeCrewFigure`,
  `syncCrewToRoster`, the refining and injury modules) are all consumed by
  shipped code, not just by their gates.
- **A stale seat cannot leak a bonus.** Probed directly: with no module
  present, every effect floors out (`stepped` returns null, the percent
  modules return 0), so a record pointing at a post that does not exist is
  inert rather than dangerous. This is what made find 1's fix safe.

## 2. THE FINDS (both fixed, both red-proven)

1. **Constructing a view MUTATED the model.** `syncCrewToRoster` cleared
   `sf.seat` for any claim it could not resolve — so merely constructing a
   ShipPanelController wiped a hand's post if the module was not there yet:
   built before the layout loaded, or a hangar the player had not rebuilt.
   Reconciling is not a licence to destroy state. Fixed by separating a
   **missing** post from an **impossible** one: a missing module keeps the
   record's intent (the figure simply stands nowhere, and resumes its post
   the moment the module is built), while a seatless type or a post another
   hand already holds is cleared, because those claims can never be honoured.
2. **The dead held their posts.** `kill()` cleared `alive` and `deployed` but
   left `seat` stamped, so a corpse still read as stationed at the reactor.
   Harmless today — every effect filters on `alive` — but a lie any future
   consumer would read as truth. The dead now vacate their post in the record
   primitive, beside the flags it already clears.

## 3. Bible corrections

- **[[Starfarers]]: an OPEN question CLOSED, not deferred again.** "Solo seam:
  empty seats" asked what an unmanned post does — penalty, off, or autopilot
  floor — and deferred it until the ship-interior systems existed. They exist
  now, and the answer is the third option: **an unmanned post is the FLOOR,
  not a penalty.** A module always delivers its grade at P1; a stationed hand
  multiplies the percent modules and adds a grade step at P5+. Solo play is
  never punished into unplayability, it simply never collects the crew bonus —
  which is the difficulty knob the seam was reaching for, now fitted to a
  built system instead of guessed.
- The same doc's "ports" list still promised marks, blood marks, the
  death-roll spiral and `getComputedStats`; all four retired 2026-07-24.
- Its stat-wiring item still called the seat Proficiency read parked. Live
  since the unification's S2.

## 4. Standing

Nothing is blocked. The parked ledger is purely design: exposure, COMMAND,
GUNNERY, crafting, crew abilities, the crew-rig class ruling. The strongest
next move is a **live playtest pass** — the E-hold refining squeeze, melee's
swing weight, injury lethality and now the seat economy all want to be felt
rather than reasoned about.
