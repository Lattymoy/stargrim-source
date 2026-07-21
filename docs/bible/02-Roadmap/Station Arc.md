# Station Arc

**Status:** SHIPPED 2026-07-19 (S1-S7). Docking opens the station panel in the running game; the mechanic works, hiring costs glint, and each station keeps its own books. Remaining work is content and one naming decision -- see _Still open_.
its piece because Mac specified it directly.

Docking at a space station. The headline decision, and the reason this arc is small
rather than large: **a station is a PANEL, not a scene.**

---

## The shape (Mac's brief, 2026-07-19)

Orbiting a station, the ship shoots and lands exactly as it does at a planet. The screen
does NOT transition. The **top UI panel** — the one that normally shows the star system
schematic — expands to show the station interior.

Inside it:

- **Top of the panel:** station buildings. You do NOT enter them; you walk up and interact
  to use their function.
  - **Station Shop** — deferred, stub with a real affordance.
  - **Station Mechanic** — the only one with defined behaviour for now: change the main
    ship's visual and colour language.
  - Others, unnamed, for later.
- **The rest:** a social floor. Each station has its own **persistent crew economy**. You
  approach a starfarer to talk, and see their face, grade, stats, and wage.
- **The crew are ALIVE on that floor** (Mac, 2026-07-19): they walk around dynamically,
  idle, interact with each other, and generally go about their business. This is not set
  dressing behind the cards -- the floor should read as populated before you talk to anyone.

Movement is **full top-down free roam**, as on a planet surface, and the floor **keeps the
cell-grid theme** the ship interiors use (Mac, 2026-07-19).

Reference: The Last of Us Factions — specifically **how the crew are presented in the UI**,
a readable roster of people you look at and act on. NOT its clan-survival metagame.

---

## What this DELETES

[[Space Integration Arc]] sequences `dock at station -> ShipInteriorScene` as a later arc
and lists `ShipInteriorScene.js` among its out-of-scope files. **That file should never be
written.** A panel that expands in place has no scene transition, no loading seam, no
camera handoff, and no second renderer. This arc supersedes that line.

---

## Grounding (what already exists — verified 2026-07-19)

This arc is mostly HOSTING existing systems, not building new ones.

- **`src/ui/descendPanel.js` is the precedent, exactly.** The descend menu IS the top bar
  expanding: the visor is the top of one continuous box, the body grows downward from where
  the visor's bracket arms end, the interior is transparent so the scene shows through, and
  the content is drawn into a centred holo field. `cockpitHudController` eases `progress`
  0->1 and hands it a cached bundle. The station panel is a SIBLING of this.
- **`src/ui/figure.js` — the captain already exists.** An omnidirectional voxel model of the
  on-foot pilot, rendered through the shared `renderRoverSprite` rasterizer, sun-shaded and
  band-quantized, drawing at ANY heading so it turns with the camera. Top-down free roam is
  what it was built for.
- **`src/ui/vesselCrew.js` — the crew sim is already shared and already cell-space.** It
  spawns crew, steps them along paths, hit-tests, and renders the actual figure. It is
  explicitly "the single crew sim shared by the npc-editor and the in-game SHIP panel —
  there is one source", and deliberately coordinate-agnostic: the sim works in cell space,
  hit-testing takes a point in continuous cell coords, and rendering takes a screen position
  + scale the host computes. **A station floor is a THIRD HOST on this sim.** Walking up to
  a starfarer is its existing hit-test. Because Mac's floor keeps the cell grid, this ports
  without a second movement model.
- **`src/ui/shipPanel.js` has a portrait strip.** "The portraits ARE the NPCs" — index-aligned
  with crew, drag one up into a module to deploy, placed/unplaced framing, scroll clamped
  back to the host. The card layer has a working precedent.
- **`src/starfarer/generator.js` — a starfarer is already most of the card.** The record
  carries `name`, `grade` (from a weighted `GRADES` table), `gender`, `personality {id,
  label, stats}`, `baseStats`, `marks`, `uniqueMark`, and career counters.
- **`src/starfarer/roster.js`** — roster ops (roll candidates, active/deployed, recruit,
  death resolution) as pure logic over `{starfarers, activeId}`, with the caller owning
  persistence and the save shape still SPEC DRAFT.
- **`src/starfarer/appearance.js`** — deterministic crew-rig palette per seed. Display-layer,
  explicitly not on the record yet.
- **`generateSystem(seed)` already emits an optional `station` per system**, `validateSystem`
  already accepts it, shipped 2026-05-29 — and nothing has ever consumed it.

### Naming collision (settle before any code)

**"station" already means a CREW CONSOLE.** [[Vessel Management]] and [[Starfarers]] use it
throughout — the two-station patrol, "you cannot crew four stations alone" — and
`shipRooms.js` draws "a little amber crew figure tinkering at the station". That is shipped,
load-bearing vocabulary. The space station needs its own term in code, or every grep from
here is ambiguous. (Candidate: `port`, `dock`, `hab`, `waystation`.)

---

## What shipped

The plan below was written for a WALKABLE FLOOR. Mac tried it, then asked for a
panel menu instead, and that is what shipped. The floor prototype is kept
deployed rather than deleted -- it is the reference for what a station could
become if it ever earns a place you stand in.

**Piece 0 -- `prototypes/station-lab.html`** [`3d9bdce3`, `6d62a0a0`]. The
walkable version. Real captain (`figure.js`), real crew records driven by
`vesselCrew`'s own `stepCrew`, real `generate(seed)` starfarers. **It proved the
sim seam:** `stepCrew` follows `k.path` and does not care where the path came
from, so a station supplies paths from its floor exactly as a ship supplies them
from its module graph. It also disproved half the "third host" framing -- a
station hosts vesselCrew's SIM unchanged but NOT its renderer, because
`drawCrewFigure`'s cache key collapses heading to `heading < 0 ? 'L' : 'R'`.
Fine for side-on ship corridors, useless for free roam. Omnidirectional needs
`blitFigure`.

**Piece 0b -- `prototypes/station-menu.html`** [`719f1900` onward]. The panel
menu, and the direction Mac chose. Bays across the top, field in the middle,
portrait strip at the foot. Rebuilt against the real primitives once the shape
settled [`9fb51f2d`]: the 5x7 bitmap font (`pixelText.js`, NOT canvas
`fillText`), descendPanel's frame recipe exactly, `cockpitHud`'s PALETTE.
Portraits are the 69 baked amber PNGs already in `prototypes/portrait-amber/`.
The mechanic bay drives the REAL mothership (`src/vessel/vessel.js`), not the
`src/sprite/ship/` sprite system -- a distinction that cost a full rebuild to
learn.

**S1 -- docking is a HUD context** [`08408432`]. `cockpitHud`'s
`CENTER_BY_CONTEXT` gains `orbit_station -> DOCK`, and
`vesselScene._dockableBodyId()` is the station counterpart to
`_landableBodyId()`. A station is DOCKABLE, not landable: no descent, no biome,
no surface. Stations had been orbitable since 2026-05-29 with nothing consuming
them; 110 of 200 seeded systems have one.

**S2 -- the panel module** [`8bba77a6`]. `src/ui/stationPanel.js`, sibling of
descendPanel, same frame recipe. **It owns the frame, not the contents:**
`drawField` and `drawStrip` are passed in, so it has no roster, wage or vessel
concerns and cannot grow them. `layoutStationPanel()` RETURNS its geometry
because that is what the controller hit-tests -- one source for where things are,
not a renderer and a hit-tester that drift. 11 assertions.

**S3 -- the controller** [`f90b013b`]. `src/ui/stationPanelController.js`, state
and input, interface mirroring `ShipPanelController` so `cockpitHudController`
drives it the way it already drives SHIP. Uses the shipped ops: `recruit()`,
`glintPerSystem()`, `generate()`. 14 assertions, proven red against two break
classes.

**S4 -- live wiring** [`6737f1ee`]. DOCK opens the panel in the running game.
**Open/close is SCENE state, not HUD state:** `vesselScene` holds `_station` and
publishes it on `hudState()`, so flying away drops the dock without the HUD being
told. `hudAction('bay:menu')` gains a dock branch that deliberately does NOT call
`requestTransition` -- there is nowhere to go.

**S5 -- the MECHANIC bay** [`2f2e66c3`]. The one bay with defined behaviour, live
in the game. DESIGNS as the silhouette, applyPaint as the colour language, every
option shown rather than cycled. **It mutates the real ship** -- `faces` is the
one mothership -- so there is no cancel and no preview. Preview scale is derived
from the measured model extent, since the hulls differ nearly 2x in their own
units and any constant frames one while overflowing another.

**S6 -- persistence** [`b3fed69f`]. `game.crew` backs the roster, `game.ship`
gains `design` + `paintSeed`. **Two places were silently undoing the player's
choice**: startRuntime picked the hull off the root seed unconditionally, and
`_buildSystem()` repainted to base on every system build, so the first warp would
have reverted a mechanic visit. Both now defer to a recorded choice.

**S7 -- the hire fee and per-station books** [`525a1add`]. `hireFee()` from the
same two wage factors, measured min 25 / median 130 / max 600; `game.stations[id]` holds `taken` + `left` as a delta.
Also extracted `src/inventory/stacks.js` (addStack/countStack/spendStack +
STACK_CAP) from surfaceScene, where addStack was private and would otherwise have
been copied.

## Original build plan (for reference)

Kept because Pieces 3-5 still describe work that has not happened, and because
the floor is a live option rather than a rejected one.

## Decided (Mac, 2026-07-19)

**WAGES ARE PAID IN GLINT, and they are a field on the starfarer record.** [SHIPPED
`207388d6`] Crew cost glint to keep; miss a payment and they LEAVE the vessel. Two factors,
because the same total cost feels different depending on its cadence -- a cheap
every-system hand is a steady drain you plan around, an expensive every-fourth one is a lump
sum you must have saved:

- `wageGlint` — **15..100**, scaled by grade. Measured across 4000 rolls: E 15-40, D 25-50,
  C 40-65, B 50-75, A 65-90, S 75-100.
- `payEvery` — **1..4**, counted in **SYSTEMS VISITED**.

Both are rolled in `generate()` so they are part of the seeded record: the same seed is the
same person at the same price wherever you meet them. `lastPaidAt` is run state, stamped by
the caller, not by `generate()`.

The clock being SYSTEMS VISITED means upkeep is charged by how far you travel — sitting
still is free, and a long haul across a chain of systems is what drains you.

> Mac first called the currency "bits". It is Glint. Recorded because the search that went
> looking for "bits" was itself wrong (filtered against bitwise noise, scanned only `src/`)
> and reported absence from a narrowed grep.

**WAGES BILL AGAINST SOMETHING LOSABLE, AND THAT IS THE POINT.** Glint is a stacking
inventory ITEM, not a wallet (`gameState.glint` was deliberately removed in favour of the
item model — see [[Economy & Loot]]), and the on-person stash is DROPPED when you go down.
So a bad run can cost you the crew as well as the loot. Mac, asked directly: *"That's the
idea, since permadeath is a thing."*

**A STARFARER WHO QUITS DISAPPEARS.** No record, no re-hire, no trace. This is deliberately
NOT how death works: `handleDeath` keeps the dead in the roster as `alive: false` records
("like vestige"). **Death leaves a mark; desertion does not.**

*Consequence, accepted:* departure shrinks the roster array, so losing your last crew to
unpaid wages drives `livingCount` to zero and trips `isRunOver` — the same terminal
condition as death. Starving them out ends the run exactly as watching them die does.

## Still open

1. **The station's own term.** Unresolved, and it got WORSE with S1-S7 rather than
   better: `_station` on vesselScene is the docked SPACE station, `_stationMul`
   two hundred lines above it is that station's ORBIT tuner, `game.stations` is
   the per-station ledger, and "station" in [[Vessel Management]] is a crew
   CONSOLE. Four meanings, one word. Every grep stays ambiguous until this is
   settled, and the cost compounds with each slice.
2. **SHOP is a stub** -- the only bay besides MECHANIC that Mac has named, and the
   natural home for the glint the hire fee now drains.
3. **No disk persistence exists anywhere in the project.** Not a station problem:
   there is no localStorage, no saveGame/loadGame in the tree at all, so
   "persistent" means _surviving scene transitions on the `game` object_ and
   nothing survives a browser reload. The station panel now persists everything
   it can, up to that ceiling.
4. **The mechanic has no CANCEL.** Browsing designs IS changing your ship, because
   `faces` is the one shared mothership model. Deliberate for now (a mechanic
   changes your ship) but worth a confirm step if it ever costs glint.
5. ~~**Wages are computed but never CHARGED.**~~ **RESOLVED 2026-07-20**
   (`504c98b1`). `src/game/travelClock.js` is the counter that was missing:
   `advanceTravel()` ticks on arrival at a new system and settles the payroll,
   wired at Runtime's transition. Crew now cost glint to keep, and running dry
   loses them. See [[Warp & Travel]].
   Fixed in the same pass: `hire()` never stamped `lastPaidAt`, so a recruit taken
   on at system 40 arrived owed 40 systems of back pay and was billed on the very
   next jump regardless of `payEvery` -- worse the deeper the run, which is
   backwards (`f402cb5c`).

---

## Resolved since the first draft

- **Wage schema** -- `wageGlint` 15..100 by grade + `payEvery` 1..4 systems, both
  on the seeded record (S0, `207388d6`).
- **Crew pool persisted or regenerated** -- BOTH. The pool regenerates from the
  station's id, and `game.stations[id]` stores only the DELTA (`taken` ids,
  `left` records). A station you have never visited costs nothing to remember;
  one you have keeps exactly your footprint (S7, `525a1add`).
- **Hiring is free** -- no longer. `hireFee()` prices off the same two factors as
  the wage, six systems of upkeep (measured min 25 / median 130 / max 600), taken
  from the HOLD
  (S7).
- **The panel does not persist** -- it does now, to the project's ceiling. Hires
  and dismissals live on `game.crew`; mechanic choices on `game.ship.design` /
  `paintSeed`, which outrank both the seeded hull pick in startRuntime and the
  per-system repaint in `_buildSystem` (S6, `b3fed69f`).

---

## Correction record

Kept in full because the same failure recurred all session and the pattern is more
useful than any one instance: **answering from a partial look instead of the
source.**

1. **"There is no face renderer."** The grep was run, four files came back, none
   were opened. `figure.js`, `vesselCrew.js` and `shipPanel.js`'s portrait strip
   were all already there. The arc shrank by two pieces once they were read.
2. **"There is no currency called bits."** True as stated, but the search was
   filtered against bitwise noise and scanned only `src/`. The currency is Glint,
   and Mac had to say so.
3. **"There are no baked portraits."** `prototypes/portrait-amber/` holds 69 of
   them, and `prototypes/ship-panel.html` had been loading them all along. The
   claim came from trusting a code COMMENT ("portraits aren't authored yet")
   instead of the directory.
4. **The mechanic bay was built against the wrong ship system entirely.**
   `src/sprite/ship/` matched the name; `src/vessel/vessel.js` is what the game
   flies. Mac: "those aren't the ships." Rebuilt.
5. **The prototype was never registered in `vite.config.js`**, whose own header
   states the rule, so it existed in the repo and nowhere Mac could open it.

The through-line: `NEW-PROJECT-INSTRUCTIONS.md` names GREP FIRST as the #1
repeated failure across sessions, and every item above is a variant of it --
trusting a file list, a filtered grep, a comment, or a filename over the code.
