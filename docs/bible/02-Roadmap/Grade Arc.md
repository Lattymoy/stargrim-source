# Grade Arc

> **COMPLETE 2026-07-24 -- eight stages, one day, 106/106.** Closed by
> [[Codebase Audit 2026-07-24h]].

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

- **S8 SHIPPED 2026-07-24 -- THE ARC IS COMPLETE.** The tilt: `tiltWeights`
  in the ladder (geometric by LADDER index, k = 0 the identity, nothing
  zeroed -- QO's shift-never-cap made mechanism), ENGINE_ROLL_SHIFT +
  DANGER_ROLL_SHIFT authored (flagged), composed by
  `engineShiftK`/`rollShiftK` in moduleEffects (percent bucket, x stationed
  multiplier, danger band added). Wired: `generate` + `rollCrewWeapon`
  (stream-safe: the same single draw remapped, every displacement pin
  byte-identical at k = 0) + `generateMorphSpec` (opts.rollK;
  `hydrateSpecGrade` deliberately untouched -- the legacy replay stays k = 0
  faithful). Station pools FREEZE into the books at first visit (a recruit
  never changes grade between visits); wreck specs are born ONCE per session
  through the new `wreckSpec.js` seam, the tilt fixed at surface entry --
  which also closed a reroll hole the tilt would have opened between the
  render's fallback and the claim (the claim suite re-anchored on the seam).
  Gate `grade-engine.test.mjs` 10 assertions; red-proven twice (a BACKWARDS
  tilt -- the exact class the first live probe caught when GRADES' display
  order fed the tilt S+-first, now a permanent leg -- and a dropped danger
  stack). THE BALANCE SWEEP (numbers reviewed, nothing silently changed):
  E melee 2.03 dps vs E rifle 1.67 at range -- and E melee two-combos a
  lancer, exactly the design quote; foe HP 5-14 sits right against grade x
  class damage; the E-hold squeeze stands as designed cap pressure (8 slots:
  glint + cores + five raws leaves ONE refined slot); E galley 0% and E
  injury survival 50% keep the early knife's edge Mac leaned into. FOR MAC'S
  EYE: the two S8 curves, the books-freeze law, and the
  world-moved-on wreck re-roll across sessions. 106/106 fast.
- **S7 SHIPPED 2026-07-24.** Injury + travel. `src/starfarer/injury.js` is
  the zero-Hitpoints law with an INJECTABLE rng (both branches proven, never
  sampled): grade-weighted survive-as-injured (E 50 .. S+ 90), the record
  stamped { at: wage-clock }, and INJURED AT ZERO DIES WITH NO ROLL -- the
  gate spies the rng to prove it never fires. The cavern sim asks a verdict
  at the defeat beat (onPilotDown): respawn refills the pool, death freezes
  the combatant (S.pilotDead) and the scene carries the body out through the
  arrival opening, promotes a surviving pilot or leaves the roster empty
  (isRunOver's state). The stash still drops either way. The heal clock
  rides the arrival seam (healInjuries at advanceTravel, exactly
  HEAL_SYSTEMS, boundary red-proven). The wreck spill re-keys onto the
  wreck's GRADE -- the locked 4..14 table exactly, no jitter, Storage's last
  consumer gone. Injured pips burn red underground; station rows read
  INJURED; sanitize keeps a valid stamp and drops a corrupt one.
  `wreck-interaction` re-anchored (grade-spill exactness replaces the
  Storage-scaling legs). Gate `grade-injury.test.mjs` 9 assertions,
  red-proven twice. The legacy blood-mark path (`rollDeathBloodMark` /
  `handleDeath`) is now consumer-less -- retirement rides the mark re-fit.
  105/105 fast.
- **S6 SHIPPED 2026-07-24.** The WORKSHOP is open. The MEDBAY -> WORKSHOP
  rename finally lands in CODE at every seam (catalog, GRADED_TYPES, the
  room render key, and a legacy-medbay rename at the one load door). Five
  refined item ids registered (mat2r..mint50r -- naming mine, flagged).
  `src/inventory/refining.js` is the pure law: tier gating by workshop
  grade (E T1 .. A+ T5), ratios 5:1/4:1/3:1, refineOnce all-or-nothing
  THROUGH the CARGO-capped hold door (banks the refined before spending the
  raw so a full hold refuses untouched); the FORGE walks the plus bands
  (+1 2xT1 .. +15 6xT5), ceilinged by the workshop grade, materials only.
  The workshop VIEW is the hangar's sibling panel: tap the room, stationed-
  hand gate (Mac's hangar law applied), refine rows with live counts +
  LOCKED tiers, the forge block with the next cost. Gate
  `grade-workshop.test.mjs` 14 assertions, red-proven twice (ratio
  inverted; ceiling ignored). 104/104 fast.
- **S5 SHIPPED 2026-07-24.** Modules are LIVE. New pure seam
  `src/vessel/moduleEffects.js` (grades E-default, build-once for the ten
  graded types, structural exempt, the upgrade ACTION with the S+ cap -- its
  COST is Q11, posed to Mac; the SEAT GAP flagged: stationedProf floors at 1
  until the seat->starfarer mapping exists). Wired whole: HANGAR slots
  through the grade curve at both capacity call sites (the count model
  retired; E grants nothing over hangarless BY LAW); QUARTERS cap blocks a
  full-bunk hire from even being a tap target; REACTOR free-jump rolls
  inside spendCores, the one spend seam, before the purse check so a free
  hop can carry an empty purse; SENSORS fog is real -- pure `hopsWithin`
  BFS in linkGraph, visible = radius-set UNION everything ever discovered,
  discovery marked at the travelClock arrival seam + home marked at boot,
  galaxyMap render + targeting gated, S+ = no fog at all; CARGO's
  distinct-slot cap on the hold (overflow stays in surfaceInv, still
  droppable); GALLEY discounts every crew glint cost (wages + hire fee) on
  the 5-grain with the 5 floor. startingShip seeds every module E; legacy
  saves hydrate at restoreGame. Gate `grade-modules.test.mjs` 19
  assertions, red-proven twice (a discount inverted to a surcharge fired
  three; a BFS off-by-one fired the radius walk -- the first break attempt
  missed the real loop and was redone against it, recorded here).
  `wreck-claim-confirm` re-anchored on the seam (its hangar leg now climbs
  E->C to earn the free slot, honoring E-grants-nothing). 102/102 fast.
- **S4 CORRECTION 2026-07-24 (Mac caught it):** the "melee pose is an
  authoring need" claim was WRONG -- figure.js has always carried the
  two-handed blade (`blade` carry + `slash` swing, figureSlashPhase's
  authored wind-up/impact/recovery with SLASH_RATE / SLASH_IMPACT_PH exported
  as the one source of truth for flinch sync). The needless pistol-borrow is
  gone: melee crew wear the blade, the swing PHASE-LOCKS to the combo clock
  (morph.t = comboT while slashing), and the melee step's rhythm IS the
  authored cycle -- dur = 1 / SLASH_RATE, strikeAt = SLASH_IMPACT_PH -- so
  the hit lands on the pose's impact frame by construction. Gate leg added,
  red-proven (an invented cadence fires). The error's root: trusting the
  On-Foot arc's prose over an exhaustive read of the pose keys.
- **S8 SHIPPED 2026-07-24 -- THE ARC IS COMPLETE.** The tilt: `tiltWeights`
  in the ladder (geometric by LADDER index, k = 0 the identity, nothing
  zeroed -- QO's shift-never-cap made mechanism), ENGINE_ROLL_SHIFT +
  DANGER_ROLL_SHIFT authored (flagged), composed by
  `engineShiftK`/`rollShiftK` in moduleEffects (percent bucket, x stationed
  multiplier, danger band added). Wired: `generate` + `rollCrewWeapon`
  (stream-safe: the same single draw remapped, every displacement pin
  byte-identical at k = 0) + `generateMorphSpec` (opts.rollK;
  `hydrateSpecGrade` deliberately untouched -- the legacy replay stays k = 0
  faithful). Station pools FREEZE into the books at first visit (a recruit
  never changes grade between visits); wreck specs are born ONCE per session
  through the new `wreckSpec.js` seam, the tilt fixed at surface entry --
  which also closed a reroll hole the tilt would have opened between the
  render's fallback and the claim (the claim suite re-anchored on the seam).
  Gate `grade-engine.test.mjs` 10 assertions; red-proven twice (a BACKWARDS
  tilt -- the exact class the first live probe caught when GRADES' display
  order fed the tilt S+-first, now a permanent leg -- and a dropped danger
  stack). THE BALANCE SWEEP (numbers reviewed, nothing silently changed):
  E melee 2.03 dps vs E rifle 1.67 at range -- and E melee two-combos a
  lancer, exactly the design quote; foe HP 5-14 sits right against grade x
  class damage; the E-hold squeeze stands as designed cap pressure (8 slots:
  glint + cores + five raws leaves ONE refined slot); E galley 0% and E
  injury survival 50% keep the early knife's edge Mac leaned into. FOR MAC'S
  EYE: the two S8 curves, the books-freeze law, and the
  world-moved-on wreck re-roll across sessions. 106/106 fast.
- **S7 SHIPPED 2026-07-24.** Injury + travel. `src/starfarer/injury.js` is
  the zero-Hitpoints law with an INJECTABLE rng (both branches proven, never
  sampled): grade-weighted survive-as-injured (E 50 .. S+ 90), the record
  stamped { at: wage-clock }, and INJURED AT ZERO DIES WITH NO ROLL -- the
  gate spies the rng to prove it never fires. The cavern sim asks a verdict
  at the defeat beat (onPilotDown): respawn refills the pool, death freezes
  the combatant (S.pilotDead) and the scene carries the body out through the
  arrival opening, promotes a surviving pilot or leaves the roster empty
  (isRunOver's state). The stash still drops either way. The heal clock
  rides the arrival seam (healInjuries at advanceTravel, exactly
  HEAL_SYSTEMS, boundary red-proven). The wreck spill re-keys onto the
  wreck's GRADE -- the locked 4..14 table exactly, no jitter, Storage's last
  consumer gone. Injured pips burn red underground; station rows read
  INJURED; sanitize keeps a valid stamp and drops a corrupt one.
  `wreck-interaction` re-anchored (grade-spill exactness replaces the
  Storage-scaling legs). Gate `grade-injury.test.mjs` 9 assertions,
  red-proven twice. The legacy blood-mark path (`rollDeathBloodMark` /
  `handleDeath`) is now consumer-less -- retirement rides the mark re-fit.
  105/105 fast.
- **S6 SHIPPED 2026-07-24.** The WORKSHOP is open. The MEDBAY -> WORKSHOP
  rename finally lands in CODE at every seam (catalog, GRADED_TYPES, the
  room render key, and a legacy-medbay rename at the one load door). Five
  refined item ids registered (mat2r..mint50r -- naming mine, flagged).
  `src/inventory/refining.js` is the pure law: tier gating by workshop
  grade (E T1 .. A+ T5), ratios 5:1/4:1/3:1, refineOnce all-or-nothing
  THROUGH the CARGO-capped hold door (banks the refined before spending the
  raw so a full hold refuses untouched); the FORGE walks the plus bands
  (+1 2xT1 .. +15 6xT5), ceilinged by the workshop grade, materials only.
  The workshop VIEW is the hangar's sibling panel: tap the room, stationed-
  hand gate (Mac's hangar law applied), refine rows with live counts +
  LOCKED tiers, the forge block with the next cost. Gate
  `grade-workshop.test.mjs` 14 assertions, red-proven twice (ratio
  inverted; ceiling ignored). 104/104 fast.
- **S5 SHIPPED 2026-07-24.** Modules are LIVE. New pure seam
  `src/vessel/moduleEffects.js` (grades E-default, build-once for the ten
  graded types, structural exempt, the upgrade ACTION with the S+ cap -- its
  COST is Q11, posed to Mac; the SEAT GAP flagged: stationedProf floors at 1
  until the seat->starfarer mapping exists). Wired whole: HANGAR slots
  through the grade curve at both capacity call sites (the count model
  retired; E grants nothing over hangarless BY LAW); QUARTERS cap blocks a
  full-bunk hire from even being a tap target; REACTOR free-jump rolls
  inside spendCores, the one spend seam, before the purse check so a free
  hop can carry an empty purse; SENSORS fog is real -- pure `hopsWithin`
  BFS in linkGraph, visible = radius-set UNION everything ever discovered,
  discovery marked at the travelClock arrival seam + home marked at boot,
  galaxyMap render + targeting gated, S+ = no fog at all; CARGO's
  distinct-slot cap on the hold (overflow stays in surfaceInv, still
  droppable); GALLEY discounts every crew glint cost (wages + hire fee) on
  the 5-grain with the 5 floor. startingShip seeds every module E; legacy
  saves hydrate at restoreGame. Gate `grade-modules.test.mjs` 19
  assertions, red-proven twice (a discount inverted to a surcharge fired
  three; a BFS off-by-one fired the radius walk -- the first break attempt
  missed the real loop and was redone against it, recorded here).
  `wreck-claim-confirm` re-anchored on the seam (its hangar leg now climbs
  E->C to earn the free slot, honoring E-grants-nothing). 102/102 fast.
- **S4 CORRECTION 2026-07-24 (Mac caught it):** the "melee pose is an
  authoring need" claim was WRONG -- figure.js has always carried the
  two-handed blade (`blade` carry + `slash` swing, figureSlashPhase's
  authored wind-up/impact/recovery with SLASH_RATE / SLASH_IMPACT_PH exported
  as the one source of truth for flinch sync). The needless pistol-borrow is
  gone: melee crew wear the blade, the swing PHASE-LOCKS to the combo clock
  (morph.t = comboT while slashing), and the melee step's rhythm IS the
  authored cycle -- dur = 1 / SLASH_RATE, strikeAt = SLASH_IMPACT_PH -- so
  the hit lands on the pose's impact frame by construction. Gate leg added,
  red-proven (an invented cadence fires). The error's root: trusting the
  On-Foot arc's prose over an exhaustive read of the pose keys.
- **S4 SHIPPED 2026-07-24.** Crew-only caverns are REAL. `crewWeapons.js`
  turns the fixed-for-life roll into a live combatCore string (damage = grade
  x class factor, steps = Ticks, range = the class band; rhythm is feel);
  `cavernSim` mounts the ACTIVE crew whole -- Hitpoints pool with the one-hit
  law (foe DMG retires underground), the crew speed curve, the rolled class,
  E-floor when no record exists; the scene plumbs `getActive`, drops the
  morph strings from entry, and draws 1-7 hitpoint pips; `foes.js` HP rides the ladder's rescale. TWO gate repairs the stage
  forced, both re-anchored on the law rather than magic numbers:
  `dungeon-foes` (its spec-HP kill blows under-killed the rescaled pools and
  hung a fade-wait forever -- blows now spend the foe's own pool) and
  `cavern-onfoot` (the 2026-07-22 rifle-hardcode contract superseded by the
  crew roll; the figure + descent legs stand). Gate
  `grade-cavern.test.mjs` (11 assertions incl. a real generated starfarer
  driving a live sim), red-proven against a broken one-hit law and an
  unwired rescale. 99/99 fast.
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
