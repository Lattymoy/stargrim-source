# Cavern Contract Repair — 2026-07-23

**Status:** IMPLEMENTED on `agent/cavern-contract-repair-v2`; gated before merge.

This pass repairs the cavern as one transaction. Surface pairing, generated layout, interior
spawn, encounter identity, clear state, exit routing and excursion inventory now consume one
canonical route instead of reconstructing separate answers.

## Root contracts

1. **One pair, one cavern.** `cavernFor` returns an order-independent seed, canonical
   `entrance`/`exit` endpoints and the opening owned by the mouth used.
2. **The entered end is real floor.** `resolveCavernEntry` walks inward from that opening to
   the shared `WALK_T` floor. That point anchors nav, excludes the safe room and places the
   player.
3. **The opening chooses the return.** Climbing through `entrance` or `exit` maps directly to
   its canonical surface endpoint. Dead ends map both openings to one mouth.
4. **One excursion owns the stash.** A landing starts an empty on-person inventory. A cavern
   return restores the same inventory after the base surface mount, preserving carried and
   underground loot until defeat or vessel stowage.
5. **Clear means the whole cavern.** Progress is written only after every rolled encounter is
   cleared. Re-entry into a cleared cavern mounts no encounters.
6. **Baseline enemies are combatants.** Slammer and Lancer now obey the locked telegraph
   grammar. The live sim no longer damages enemies through player contact.
7. **Resume metadata is explicit.** The active progress address retains endpoint orientation
   and surface destinations. `cavernProgress` remains serialisable game state; browser storage
   still belongs to the project-wide save layer.

## Integration shape

`surfaceSceneVisual` extends the live base scene and owns the cross-scene transaction. This
preserves every current surface behavior—including hangar capacity and the free-slot morph
fly-off—without forking or rewriting `surfaceScene.js`.

## Gate

`cavern-contract-repair.test.mjs` spans pair symmetry, endpoint resolution, cleared encounter
hydration, retry lifecycle, Slammer/Lancer truthfulness, stash ownership and the source joins.
It exists because isolated green tests did not catch the previous contradictions.

## Separate work

The navmesh freeze and cubic merge were already closed before this pass by the bounded lattice
and edge-indexed merge work. Cavern room scale versus the current 112 u/s sprint remains an
eye-locked pacing decision, not part of this correctness repair.
