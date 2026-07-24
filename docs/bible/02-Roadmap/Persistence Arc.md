# Persistence Arc

**Status:** COMPLETE (opened and closed 2026-07-23)

A run survives a refresh. Before this arc, nothing did: roster, modules,
discovery, surface verdicts -- all gone on reload. Only graphics settings
persisted. Every session-scoped compromise in the morph-swap arc (forfeited
hulls vanishing, claims resetting per landing) traced to this missing layer.

## As-built

**S1 -- the core** (`src/game/saveGame.js`). The game tree is pure JSON by
construction, probed not assumed (~2KB fresh, ~3.7KB per rolled spec), so the
format IS the tree in a version envelope (`SAVE_VERSION`, `stargrim-save-v1`).
**Restore forward-fills:** the saved tree deep-merges over a fresh
`createGameState(savedSeed)`, saved values winning, arrays replacing wholesale
-- fields added after a save was written restore to fresh defaults, so old
saves keep working across development. Corrupt text, a wrong version, or a
gutted spine refuse with `null`, loudly, never guessing. Lifecycle: boot
continues from the save (an explicit `opts.game` and the cavern-debug URL both
outrank it); autosave rides every scene switch (`Runtime`, immediately after
`prev.exit`) and the tab hiding (`visibilitychange`).

**S2 -- per-body surface verdicts.** `game.surfaces` keys claimed sites, looted
sites and dynamic wrecks per `galaxySeed/systemSeed/bodyId` (`surfaceKey`).
The scene loads them AFTER `createSurface` -- whose `resetMorphState` clears
exactly these, so load-before-wipe is a gated break class -- and stores them in
`exit(game)`, which Runtime calls right before the switch autosave: **the
ordering is the persistence.** Restored `dynN` keys advance the counter so the
next forfeit cannot collide. The travel clock rides too: `saveToStorage`
snapshots `gameClock`, boot restores it -- and audit #4 found the clock had
ZERO tick callers (a Phaser-era port whose driver never came), so `Runtime`'s
frame loop now drives `gameClock.update(dt)`.

**S3 -- the reset.** `?newgame` wipes the save before the load (Mac: dev hook
for now; a menu is a future look call). `window.__game` is the dev handle, in
the same spirit -- audits probe the live tree through it.

## The proof

Three levels, each gated: unit round-trips against a PLAYED game (`save-game`,
16 asserts, OWNERS/CORE, eleven break classes red across the arc); source-seam
asserts on the ordering; and a **live browser end-to-end** -- boot `?newgame`,
mutate the tree, hide the tab, genuinely reload the page, and every mutation
came back (hangar module, discovery flag, per-body verdict) with the clock
carrying real elapsed seconds. Zero page errors.

## Hazards, known and accepted

- Playtest harnesses hitting `index.html` share the localStorage origin with
  real saves on the same machine; a future smoke test could eat a run. An
  `opts` guard is one line when needed.
- `game.surfaces` grows unbounded with full wreck specs per visited body. Fine
  against the 5MB quota; worth a ceiling if body counts explode.
- A mid-surface reload boots to ship/flight (scene derives from the URL, not
  `game.scene`) with `surfaceInv` intact -- minor free banking on refresh.
  Flagged 2026-07-23; Mac's call.
- `?newgame` left in a bookmarked URL wipes on every visit -- dev hook
  behaviour, by design.

## Horizon

A real new-game/continue menu; save export/import (the format is already a
single JSON string); a `surfaces` size ceiling; scene-of-record on the tree if
mid-surface resume is ever wanted.
