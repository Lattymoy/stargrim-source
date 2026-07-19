# Station Arc

**Status:** IN PROGRESS 2026-07-19. Piece 0 (prototype) shipped; crew upkeep shipped ahead of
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

## Build plan

**Piece 0 — `prototypes/station-lab.html`.** [SHIPPED `3d9bdce3`, deployed `b4bc8774`]
Live at `/prototypes/station-lab.html`. Real captain (`figure.js`), real crew records driven
by `vesselCrew`'s own `stepCrew`, real `generate(seed)` starfarers on the card.
**Known gaps Mac flagged on first look, not yet fixed:** figure scale should be FOUR discrete
values rather than a continuous slider; figures must use the game's pixelation (`pix = 2`, as
every `drawCrewFigure` call in `shipPanel.js` does — the prototype passed `1`); and figures
must walk animated in ANY direction (`stepCrew` only sets heading on horizontal movement,
which suits ship corridors and not a free-roam floor, so the host has to derive an
omnidirectional heading itself).

Original scope: Per the house convention (`cockpit-hud.html`,
`cargo-panel.html`, `atmos-entry-lab.html`, `cavern-builder.html`): the look is tuned
standalone WITH Mac before anything is slotted in. Floor treatment on the cell grid, scale,
the captain at walking distance, building silhouettes along the top, how a starfarer reads
as approachable. This is the piece that decides whether a station feels like a place.

**Piece 1 — the panel shell.** Docking swaps the schematic for the station, reusing
descendPanel's expand mechanic and the controller's progress easing. Landing flow unchanged.

**Piece 2 — floor + captain.** Host `figure.js` on the cell grid with free-roam input. The
genuinely new part is that the panel becomes a PLACE with input and walkable extents rather
than a readout.

**Piece 3 — buildings as interaction points.** Approach, prompt, function fires. Mechanic
first (ship visual + colour language) since it is the only defined behaviour. Shop and the
rest are stubs with real affordances, not dead art.

**Piece 4 — the crew floor.** Host `vesselCrew` as the third surface. Approach opens the
card: face, grade, stats, wage.

**Piece 5 — the station's crew economy.** Per-station pool, hiring, persistence.

---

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

1. **Is a station's crew pool PERSISTED or REGENERATED?** Deterministic from the station seed
   means it reconstitutes identically for free and needs no save work. Persisting it means
   hiring, wages and departures leave a mark — but needs the save shape that is still SPEC
   DRAFT. This single answer is the difference between Piece 5 being an afternoon and being
   its own arc.
2. **The station's own term** (see the collision above) — still unresolved, and every grep
   for "station" stays ambiguous until it is.

---

## Correction record

An earlier pass at this plan claimed "there is no face renderer" and scoped portrait work
into the arc. That was wrong and Mac caught it: the grep was run, four files came back, and
none were opened. `figure.js`, `vesselCrew.js` and `shipPanel.js`'s portrait strip were all
already there. **The arc shrank by two pieces once they were actually read.** Recorded
because the failure was not the missing knowledge, it was answering from a file list.
