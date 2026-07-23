# Cavern Contract Repair — 2026-07-23

**Status:** IMPLEMENTED ON `agent/cavern-contract-repair`; gated before merge.

This pass repairs the cavern as one transaction rather than another presentation layer. The
surface mouth pair, generated layout, interior scene, encounters, progression and excursion
inventory now consume one canonical identity.

## Root contracts

1. **One pair, one cavern.** `cavernFor` returns an order-independent seed, canonical
   `entrance`/`exit` surface endpoints and the opening kind owned by the mouth used.
2. **The entered end is real.** `resolveCavernEntry` walks inward from that composite opening
   to actual floor. The same point anchors nav, excludes the safe room and places the player.
3. **The opening chooses the return.** Climbing through `entrance` or `exit` maps directly to
   the matching canonical surface endpoint, including dead ends where both map to one mouth.
4. **One excursion owns the stash.** Landing starts an empty on-person inventory. Returning
   from a cavern does not; carried and underground loot survive until defeat or vessel stowage.
5. **Clear means the whole cavern.** Progress is written only after every rolled encounter is
   cleared. Re-entry into a cleared cavern mounts no encounters.
6. **Baseline enemies are combatants, not probes.** Slammer and Lancer now use the locked
   telegraph grammar. The live sim no longer damages enemies through player contact.
7. **Progress claims are honest.** `cavernProgress` is serialisable in-memory game state. It
   does not claim browser-restart persistence before the project-wide save layer exists.

## Gate

`cavern-contract-repair.test.mjs` spans all six runtime seams: pair symmetry and orientation,
walkable endpoint resolution, cleared encounter hydration, retry lifecycle, slammer/Lancer
truthfulness, loot reset ownership and scene wiring. It exists because isolated green tests did
not catch the previous cross-module contradictions.

## Deliberately separate

- The navmesh convex merge remains cubic in polygons per contour, although current inputs are
  bounded by the existing performance gate.
- Room dimensions were tuned before the current 112 u/s cavern sprint. Scale and pacing require
  an eye-locked content pass after correctness, not arithmetic inside this repair.
