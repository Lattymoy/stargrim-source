# Vessel Management (Stargrim)

**Status:** DESIGN + PROTOTYPE (slice 1), started 2026-06-14. The **hub** — the
ship you build, crew, and manage between surface runs. **The ship IS its modules**
(Pixel Starships-style): rectangular module rooms placed on a build grid, the
ship's silhouette the EMERGENT union of them — no fixed hull. Built as a **VESSEL
mode** inside the NPC editor (`npc-editor.html`) so it shares the figures, the
CARRY pickup, and the render path — making the eventual runtime integration cheap.

Files: the model — the grid, the module catalog, the ship — is now
`src/vessel/moduleModel.js` (relocated from `prototypes/vessel.js`, which is now a
re-export shim); the VESSEL mode in `prototypes/npc-editor.html`. The in-game
SHIP-panel render stack also lives in `src/` (`src/ui/shipPanel.js` /
`shipRooms.js` / `vesselCrew.js` / `consolePanel.js` / `figure.js`), with shims at
the old prototype paths.

> Labels (as elsewhere): **CANON** = Mac's stated direction, do not contradict.
> **PROPOSED** = a framework drafted for ratification, change freely. **OPEN** =
> unresolved, do not invent past it.

---

## Where it fits (the third pillar)

The pitch ([[Dashboard]] / [[Game Vision]]) is _"surface runs are the game, the
morph is how you play them, the **hub** is where they begin and end."_ This is
that hub. It closes the loop between the systems already built:

- **Exterior** — the orbiting mothership in the flight view (built).
- **Interior** — this. The ship you actually build and run.
- **Crew** — the [[Starfarers]] roster lives and works here; one deploys.
- **Morph** — launches from a bay here for a surface run, returns here.

It also unblocks two stalled threads. The aptitude set was RETIRED by the
[[Grade System]] (2026-07-24): crew carry one **Proficiency** stat, and a
stationed crew member's Proficiency is what boosts a module -- the
crew-to-module wiring finally has its consumer. And the [[Inventory]] "ship
hold = persistent shared stash" becomes a **physical module** (the cargo hold)
you can see and walk to, capped by the CARGO grade.

**CANON (Mac, 2026-06-14):** the managed ship is **decoupled** from the small
orbiting vessel sprite (indistinguishable at that scale), giving full creative
freedom. **Connectivity is purely crew pathing** (no power routing). The
resource/economy **sim is deferred — design first.**

---

## The ship = its modules (CANON: modular, Pixel-Starships-style)

There is **no fixed hull shape.** The ship is whatever modules you place; its
silhouette is the union of them, outlined with a hull skin. You start small and
**grow the ship by adding modules.**

- A **build grid** (currently **14 × 8**) — the buildable area, with room to grow.
- **Modules** are rectangular rooms; each placed module carries its own `w/h`.
  Free-build footprints are **1×1 / 2×2 / 3×3 / 4×4**, but the **designed modules now
  have fixed, purpose-built footprints** — some non-square, some larger: COMMAND
  **3×4**, REACTOR **4×4**, HANGAR **6×6**, CARGO **2×2**. A bigger module = a
  bigger/upgraded room.
- The **starting ship** was specced as **four 2×2 modules in a flat row** (ENGINE aft
  with the nozzles, REACTOR + QUARTERS mid, COMMAND forward), but the **designed sizes
  have since grown** (COMMAND 3×4, REACTOR 4×4), so the **exact starter loadout is
  OPEN** — settled as the modules lock one-by-one. Still a flat block — **no taper / no
  cone.**
- Modules render as cutaway **rooms** — a recessed interior with a per-type colour
  wash + accent bar, an internal floor grid (the crew walk surface), a label, and
  a room border. The whole assembly gets a bright **hull skin** traced around its
  emergent boundary (handles any shape — verified on a grown ship mixing all four
  sizes). **(Slice 1, shipped.)**

---

> **2026-07-24 (reconciled):** the [[Grade System]] is LOCKED and is the law for
> module roles, grades and caps. The catalog below is rewritten to it; the
> value curves live in [[Grade System]].

## Module catalog (reconciled to [[Grade System]], 2026-07-24)

Ten graded modules plus two exempt structural pieces. **Every graded module
builds ONCE**; it starts at grade **E** and upgrades along the seven-tier ladder
(E, D, C, B, A, S, S+) -- the grade is the only growth path. A stationed crew
member's Proficiency boosts the module ([[Grade System]] holds the bonus rule
and every curve). The **work pose** is the [[NPC Figures]] pose an assigned
crew member plays.

### Ship systems

| Module      | Role (grade-driven)                                                       | Base         | Work pose          |
| ----------- | ------------------------------------------------------------------------- | ------------ | ------------------ |
| **COMMAND** | solar-system flight speed -- DEFERRED until in-system flight exists       | 3x4 (LOCKED) | console (`tinker`) |
| **ENGINE**  | weights the grade rolls of world drops (weapons, morphs) and station crew | 2x2          | `fixing`           |
| **REACTOR** | free-jump chance (a warp consumes no core), 0..50%                        | 4x4 (LOCKED) | `fixing`           |
| **GUNNERY** | store and remove -- DEFERRED until the space-combat revisit               | 2x2          | `shoot`            |
| **SENSORS** | fog-of-war hop radius on the galaxy map, 1 hop .. whole galaxy            | 2x2          | console (`tinker`) |

### Life + run support

| Module                    | Role (grade-driven)                                              | Base         | Work pose          |
| ------------------------- | ---------------------------------------------------------------- | ------------ | ------------------ |
| **QUARTERS**              | crew cap, 2..10                                                  | 2x2          | `sit` / `lay`      |
| **GALLEY**                | discounts all crew glint costs (wages + hire fees), 0..40%       | 2x2          | `cooking`          |
| **WORKSHOP** (was MEDBAY) | refining, weapon upgrading (+0..+15, ceiling by grade), crafting | 2x2          | `fixing`           |
| **CARGO**                 | distinct-slot cap on the hold, 8..32                             | 2x2          | -- (no operator)   |
| **HANGAR**                | morph slots, 1..6; **LAUNCH a surface run** (hub -> runs hinge)  | 6x6 (LOCKED) | console (`tinker`) |

TRAINING is STRUCK (2026-07-24): never built, and its purpose died with the
aptitude set. Crew healing needs no room -- injuries heal passively over travel
([[Starfarers]]).

### Structural (exempt: no grade, cosmetic, multiples allowed)

| Piece        | Role                                                            |
| ------------ | --------------------------------------------------------------- |
| **CORRIDOR** | a plain walkable room -- connects modules                       |
| **LIFT**     | a vertical shaft; how crew change decks/rows (the connectivity) |

**Module schema (in `vessel.js`):** catalog `{ name, base, color, pose, lane }`;
a placed module is `{ type, col, row, w, h }`. The schema needs a `grade` field
(per the [[Grade System]]); `lane`/`pose` stay presentational.

**THE LEDGER IS THE TRUTH (audit 2026-07-24k).** `ship.unlocks` records what a
run OWNS of each module type and at what grade; a placed module's own `grade`
is a copy for the renderers and effects, kept in step by `syncPlacedGrades` and
reconciled BOTH ways at the load door. Never write one without the other: a
placement stamped from the ladder's floor instead of the ledger silently voided
every upgrade bought before the module was dropped.

**OPEN:** whether a grade upgrade grows the footprint (fixed sizes or free
sizing) and adjacency/door rules. The starter loadout is AS-BUILT since S5:
ENGINE, REACTOR, QUARTERS, COMMAND in a strip, all grade E. Duplicates are settled: graded modules build once, structural pieces
stack freely.

---

## Module specs — locked one-by-one

Detailed per-module designs as Mac defines them. Each locked module also gets a
UI-interface refresh pass before moving to the next.

### COMMAND (LOCKED 2026-06-16)

- **Size:** 3×4. (Supersedes the 2×2 in the catalog/starter description above —
  the "starting ship = four 2×2 modules" line is now stale for COMMAND; the exact
  starter loadout is still OPEN.)
- **Starfarer slots:** 1.
- **Required for traversal:** YES — no pilot in the COMMAND slot, no flight.
- **Function (reconciled 2026-07-24):** solar-system flight speed by grade --
  **DEFERRED** until in-system flight exists ([[Grade System]]). The old
  Piloting-reveals-the-map role moved to **SENSORS** as the fog-of-war hop
  radius; the aptitude itself is retired.
- **Travel between systems** is **WARP**, which is the REACTOR's job — costed in
  **Warp Cores** and modulated by the REACTOR Starfarer's **Engineering** (see the
  REACTOR section below). This supersedes the old speed/fuel framing.
- **UI refresh:** the SHIP panel (the whole CREW/BUILD menu) is now **in-game** —
  it opens from the SHIP bay and COMMAND places at 3×4 there. Its **bridge interior**
  (`rCommand` in `src/ui/shipRooms.js`) is reworked for the tall room (2026-06-16):
  no chair, a **large forward viewscreen** on the back wall, a **raised two-tier
  platform** centred on the deck, and the operator standing **back-on to the screen**
  (the `tinker` / CONSOLE pose at `heading: 0`), lifted onto the platform only when
  AT station (`state === 'work'`) — in transit they walk the deck.
- **Connector doors (every module):** the **hull outline** (`drawHull`,
  `src/ui/shipPanel.js`) carries doorways at the **bottom-left + bottom-right
  corners** — the hull line itself recedes UP to open (the bottom border stays
  whole), driven by how close the nearest **walking** crew is to that corner (shut
  otherwise). Generic in `drawHull`, so any module gets it as it is built out.
  Pathing crew specifically through the door cells is a later refinement.

### REACTOR (LOCKED 2026-06-16)

- **Size:** 4×4. (Like COMMAND, supersedes the 2×2 in the catalog/starter
  description above — the "starting ship = four 2×2 modules" line is now stale for
  REACTOR as well; the exact starter loadout stays OPEN.)
- **Starfarer slots:** 1.
- **Required for traversal:** YES.
- **Function — WARP (reconciled 2026-07-24):** the REACTOR powers **warp**
  between systems. A jump costs one core flat; the REACTOR's **grade** is the
  chance a jump **consumes no core** (0..50%, [[Grade System]]), boosted by the
  stationed hand's Proficiency. Engineering is retired with the aptitude set.
- **Warp Cores:** a consumable resource. Sources are a **mix** — rare **found**
  drops plus dependable **crafting** and **buying** (precious to spend, never
  impossible to get); the full economy + the whole travel model live in
  [[Warp & Travel]].
- **Split from COMMAND:** Piloting (COMMAND) governs how far out the **branching
  warp pathways** are visible — where you _can_ go; REACTOR (Engineering + Warp
  Cores) is the _cost_ of actually warping there. Piloting no longer touches ship
  speed.
- **Interior (LOCKED 2026-06-16):** `rReactor` (`src/ui/shipRooms.js`) — a large
  searing plasma core (corona + hot centre, pulsing) wrapped in a heavy segmented
  containment ring with bolted joints, arcs crackling across the gap, energy pulsing
  down a stem to the console. The Engineering operator works it **back-on** (the
  `tinker` / CONSOLE pose at `heading: 0`), lifted onto a **compact two-tier dais**
  so the deck/walkway stays clear for crew passing through — at a control console
  (`consolePro`) with lit readout panels flanking the operator + a slanted control
  surface + indicator lights. Inherits the hull connector doors. Before/after:
  `public/visual-changes/reactor/`.

### HANGAR (LOCKED 2026-06-16)

- **Size:** 6×6. (Replaces the old 3×3 MORPH BAY in the catalog above.)
- **Starfarer slots:** 1.
- **Required:** YES.
- **Function — morph storage:** the HANGAR stores the player's **morph fleet**.
  The **HANGAR's grade sets the capacity** — 1..6 slots per the [[Grade System]]
  curve (supersedes the old ENG-aptitude plan and the per-installed-count model,
  2026-07-24). A stationed crew member's Proficiency can add a step at P5+.
- **Interior (LOCKED 2026-06-16):** `rHangar` (`src/ui/shipRooms.js`) — six bots
  hang **holstered from two overhead crane rails** (three per row), front-facing,
  each drawn as the **actual walker sprite** (`buildWalker`, `m:1`) rendered in the
  **same amber CRT phosphor as the crew**: `crtMorphSprite` re-tints the morph
  palette to amber by luminance (`amberize`) and applies the crew bloom + scanline
  post (`crtPost`), tight-cropped + cached. It is **generic over the form's faces**,
  so future shape variations drop straight in. A **flat, front-on control terminal**
  (`hangarConsole` — cabinet + lit readout screen + button row, square to the viewer,
  no faked 3/4 top) sits on **each side of the deck**. The tech **works one console
  back-on** (`heading: 0`), then **walks** (profile, left/right only) to the other and
  back — a two-station patrol (`stations` on the crew, stepped in
  `vesselCrew.stepCrew`; the crew renders at its live position via the default crew
  layer). Inherits the hull connector doors. Before/after:
  `public/visual-changes/hangar/`.

### CARGO (LOCKED 2026-06-16)

- **Size:** 2×2.
- **Starfarer slots:** None — **no seat, no operator** (the first capacity-only
  module). The seat test is single-homed in `moduleModel.hasSeat` (the work pose IS
  the seat), and since the [[Figure Record Unification Arc]] it is ENFORCED both ways:
  a seatless module refuses a hand at the drop target AND at the model door, so it can
  never earn a stationed-hand bonus by accepting an operator it has no post for.
- **Required:** No. **Build multiple** to expand vessel storage — more CARGO = more
  capacity.
- **Function:** the ship-hold stash made physical ([[Inventory]]); each module adds
  storage capacity.
- **Walkable:** crew path straight through, so it keeps the crew-driven hull
  connector doors (inherited from `drawHull`).
- **Interior (LOCKED 2026-06-16):** `rCargo` (`src/ui/shipRooms.js`) — a packed shelf
  rack (uprights + three shelves of labeled amber-lit containers) reading as organized
  capacity. Replaces the old loose X-braced crate stack + its operator. Before/after:
  `public/visual-changes/cargo/`.

### Cross-cutting (as built across the locked interiors)

These hold for every module interior, not just one:

- **Crew-driven hull doors.** Every module's hull outline (`drawHull`) carries
  doorways at its bottom-left + bottom-right corners — the hull line itself recedes
  UP to open, driven by how close a **walking** crew is to that corner (shut
  otherwise; stationed/idle crew don't trigger it). Generic, so any module gets them;
  walkable modules (corridor, CARGO) rely on this for pass-through.
- **The crew ARE the starfarers** (Mac, 2026-07-24,
  [[Figure Record Unification Arc]]). A figure exists per LIVING recruited starfarer — not per work seat — and it
  starts STORED: a module is worked only if somebody is actually standing at it. The
  RECORD owns its seat, keyed by module **type** (graded modules build once, so the
  type is unique and survives module re-indexing), and `syncCrewToRoster` reconciles
  figures against the roster on construction and every open, so hires, deaths and
  injuries all land without a bespoke event. Two invariants hold by construction:
  **no seat, no operator** and **one hand per post**.
- **Console interaction is back-on; walking is profile.** An operator working a
  console faces **back-on** (`heading: 0`); while walking it faces **left/right**
  (profile). The HANGAR tech runs a **two-station patrol** — works one console
  back-on, walks to the other, repeats (`stations` on the crew, stepped in
  `stepCrew`).
- **One amber CRT for everything.** Crew figures (`drawCrewFigure`) and stored morphs
  (`crtMorphSprite`) render on the **same amber phosphor** — voxel sprite + bloom halo
  - scanlines. `crtMorphSprite` is **generic over a form's faces** (`amberize` the
    morph palette + the crew `crtPost`, cropped + cached), so future morph shapes drop
    straight into the HANGAR.

---

## Connectivity = crew pathing (CANON)

"Connect" is **mechanical only for crew movement** — no power/resource routing.

- Adjacent modules **connect** where they share an edge (a doorway); crew walk
  between them along the floor grid.
- **Lifts** carry crew between stacked rows; a module is **reachable** only if a
  walk+lift path exists to it — so the ship has to stay connected as it grows.
  That reachability is the only thing "connection" gates.
- A crew member assigned to a module **paths** to it and plays its work pose;
  off-duty crew idle in QUARTERS or a corridor.

**Assignment = the CARRY mechanic, evolved.** The existing CARRY pickup (grab a
figure by the head, it lifts + sways) becomes: drag a crew member → drop onto a
**module** → it walks there (pathing) and starts working — same gesture, now over
the ship grid with real movement instead of a teleport.

---

## Deferred (the sim — design first, per Mac)

Not being built until designed: power/heat economy gating operation, food/morale,
incidents (fires, hull breaches, boarders), repair loops, and any module that
_produces_ a resource. The whole first build is the **build + crew-movement**
problem with **zero economy** — a living ship you assemble and crew, not a sim
you balance yet.

---

## Build phases

- **Slice 1 — the modular grid + starting ship (SHIPPED 2026-06-14).** VESSEL
  mode; the build grid + the starting four-2×2 ship (engine/reactor/quarters/
  command) as cutaway rooms with the emergent hull skin, engine exhaust, in space.
  Static. (The render is general — proven on a grown ship mixing 1×1…4×4 modules.)
- **Slice 2 — building (SHIPPED 2026-06-14).** A module palette (every catalog
  type + a MOVE tool) + a footprint **SIZE** selector (1–4); **place** modules by
  dragging a ghost onto the grid (green/red validity — in bounds, no overlap, and
  the ship must stay one connected region), **move** a placed module by dragging
  it, **remove** by dragging it off the grid (only if the rest stays connected).
  **LIFT** shafts place as 1-wide × N ladder columns. Validity + connectivity live
  in `vessel.js` (`placeValid` / `removeValid` / `connected`, flood-fill).
- **Slice 3 — pathing + crew (SHIPPED 2026-06-14).** A **BUILD / CREW** sub-mode
  toggle. In CREW: figures live in the ship (one per **crewed seat** — any module with
  a work pose; seatless modules like CARGO get none, updated 2026-06-16 — playing that
  module's work pose), and a **CARRY-to-assign** — drag a crew member
  onto a workable module and they **path there and start working**. Crew walk
  horizontally along a deck and change rows **only through a LIFT** (vertical
  movement needs a lift built between the decks — the connectivity rule made
  literal); the path is a BFS over the walk graph (`findPath` in `vessel.js`).
  Crew store their work **pose**, not a module index, so building doesn't strand
  them; `reconcileCrew` snaps anyone whose floor cell was removed onto the nearest
  one. Crew wear a warm jumpsuit to read against the dark interiors.
- **Slice 4 — polish.** A populated, living ship — idle routines, multiple crew
  per station, the read locked with Mac.

Then (separate, deferred): the runtime port (this mode → a real hub scene) and
the resource sim.

---

## In-game surface — the SHIP panel

The editor (npc-editor VESSEL mode) is the _workshop_. In the game, the managed
ship surfaces through the **cockpit HUD's SHIP bay** (`LAYOUT.right`) as an
**expandable menu** that grows up out of the bar's top edge into a luminous amber
console panel — the same theme as the HUD (shared `PALETTE` from
`src/ui/cockpitHud.js`: warm `#1c1409`→`#0c0904` material, `#ffc463` lit edge,
`#f7b34d`/`#ffd584` amber, bracket corners, glow). Inside, the ship renders as an **amber schematic** — module rooms + a glowing
hull outline, **no engine/exhaust**,
Each room also carries a **detailed side-view interior** (`src/ui/shipRooms.js`): distinctive equipment per type — a pulsing reactor core, an engine turbine, a captain's console + viewport, bunks, a cannon + shells, a sweeping radar scope, a galley range with steam, a med bed with a vitals trace, a CARGO shelf rack, a HANGAR of holstered morphs — everything animated off a shared clock so the ship reads as alive. A depth pass adds **energy coursing around the hull** (a bright wave travelling the outline), **ambient dust**, **equipment light-pools** cast on the decks, amber-monochrome with intensity tiers (systems brightest, support mid, structural
dim) instead of the editor's per-type colours. Pure renderer in
`src/ui/shipPanel.js` (`renderShipPanel`), reusing the [[Vessel Management]]
model (`src/vessel/moduleModel.js`) + the pixel font. **Wired into the live runtime** via `src/ui/shipPanelController.js` — the CockpitHud opens it from the SHIP bay (the controller holds the ship/crew/view + the CREW/BUILD subtab, renders the panel under the bar, routes input). Still solo-tunes in `prototypes/ship-panel.html`.
The panel **fills the screen** (grows from the bar to the top). The **build grid
spans the whole canvas** (drawn everywhere, not just behind the ship) so the open
buildable space reads at a glance; the schematic is drawn at a fixed readable cell
size and **pans** (drag, clamped to the grid bounds, with edge fades) so a larger
assembly scrolls within the viewport. Promote to `src/ui/` alongside
the HUD when wired. This is the read for the bottom-bar menu system Mac is
building; the editor's build/crew interactions feed the same model behind it.

### The crew + the portrait roster — deploy / store (SHIPPED 2026-06-15)

The crew live inside the panel, rendered on the **same amber CRT as the console** —
each placed starfarer is its voxel figure drawn directly in amber phosphor with an
additive bloom halo + scanlines, finished sprites cached per pose/heading so a full
crew stays cheap (`drawCrewFigure`, `src/ui/vesselCrew.js`). They walk the decks
and ride lifts via the shared sim.

Docked at the **foot of the panel is a horizontally-scrolling portrait strip — the
starfarer roster**, one slot per NPC. **Each slot is a crew member** (its face drawn
from the portrait pool, below), and the vessel
**starts empty**: every starfarer begins **stored** in the strip. Two gestures move
them:

- **Deploy** — drag a portrait **up** out of the strip onto a module; the starfarer
  **appears there working** (instant placement, `placeCrew`).
- **Store** — drag a crew figure **down** onto the strip; they leave the ship and
  return to the roster (`storeCrew`).

A **deployed slot brightens and its label becomes the module it mans** (a stored slot
shows the starfarer's callsign), so the strip reads at a glance who is stationed where
and who is free. Drops only land on **non-structural, unmanned** modules; a green
**store-hint** lights the strip while a carried crew hovers it; a strip touch
disambiguates by direction (**up = pick up to deploy, sideways = scroll**).

This is the in-game evolution of the editor's CARRY-to-assign. The editor drags a crew
over the grid and they **walk** to the module (`assignCrew`, pathing); the panel
**deploys/stores instantly** from the roster (`placeCrew` / `storeCrew`) — you're
managing the crew complement, not nudging a figure across a deck.

**Portrait art — SHIPPED (full-field amber halftone, drawn from a pool).** Faces are
not authored per-crew. `prototypes/portrait-amber/` is a **pool** of baked portraits —
**any size** (12 at time of writing) — and each crew member draws a **stable** one from
the whole pool keyed by callsign (`poolPick` in `ship-panel.html`: FNV-1a hash → pool
index), so a given starfarer always shows the same face and the pool can grow without
touching code. Add 50 portraits and the same 9 crew keep drawing from all of them; the
slot count is the **crew count**, not the portrait count. A slot whose portrait hasn't
loaded (or an empty pool) falls back to the placeholder head-and-shoulders silhouette
(`drawPortraitSlot`). The locked portrait look + the generated-source → console-amber
bake pipeline + the "add a portrait" workflow are specced in [[Crew Portraits]].

---

## Status

- **Built:** the VESSEL mode + the modular grid + the starting ship (slice 1) +
  the build interaction (slice 2) + **crew + pathing** (slice 3 — a BUILD/CREW
  toggle, crew figures that walk the decks and ride lifts, CARRY-to-assign) + the
  **in-game SHIP panel** (amber expandable-menu render, no engine) — **now wired into the live runtime**, opening from the SHIP bay via `src/ui/shipPanelController.js` (render stack relocated to `src/`) — rendering the
  crew on the console CRT + the **bottom starfarer portrait roster** (vessel starts
  empty; deploy a starfarer by dragging its portrait onto a module, store it by
  dragging the figure back; deployed portraits name their module).
- **Module interiors — locking one-by-one (2026-06-16):** COMMAND (3×4), REACTOR
  (4×4), HANGAR (6×6 — the morph fleet in two crane bays + side consoles), CARGO (2×2
  — the no-seat capacity module) are **locked** (see _Module specs_ + _Cross-cutting_
  above). Remaining types keep placeholder interiors.
- **Open:** slice 4 (polish) and the deferred sim. **Grade consumers are BUILT
  (Grade Arc S5/S6, 2026-07-24):** every placed module carries a `grade`,
  six roles are live (HANGAR slots, QUARTERS cap, REACTOR free-jump, SENSORS
  fog, CARGO hold cap, GALLEY discount) plus the WORKSHOP's refining + forge;
  upgrades are free-for-now at the BUILD chip (Q11). The stationed-hand
  Proficiency READ is **LIVE since the [[Figure Record Unification Arc]]**
  (2026-07-24): the ship crew ARE the starfarers, the record owns its seat by
  module TYPE, and a seated hand's Proficiency multiplies the percent modules
  and adds the P5+ step to the integer ones.
  The figure/Starfarer relationship (which record the crew here come from, how
  appearance flows in) ties into the [[Starfarers]] "appearance not persisted"
  gap and the [[NPC Figures]] runtime-wiring open item.

Both surfaces run the **same crew sim** (`src/ui/vesselCrew.js` — `spawnCrew` / `stepCrew` / `crewAt` / `placeCrew` / `storeCrew` / `assignCrew` / `drawCrewFigure`): one source, no duplicate logic. The crew are the actual voxel figures (buildFigure + renderRoverSprite), play each station's work pose, and show the green drop-target highlight while carried — the npc-editor **walks** them to a module, the SHIP panel **deploys/stores** them from the roster.

## HANGAR -> morph roster capacity (2026-07-23)

Mac's brief: **a run starts with ONE morph slot and upgrades from there**, and the
HANGAR module is what buys the slots. Capacity is the whole price of a field swap --
a free slot means the morph you leave flies itself off the surface, a full one means
you are prompted that switching costs the machine you are driving. See
[[Morph Design]] (the 2026-07-23 supersession).

~~AS-BUILT, and it is a phantom~~ **RESOLVED 2026-07-23 (S3).** The phantom was
two-deep: `ship.hangarLevel` was written nowhere, and beneath it the module
layout itself was a private, session-only array inside `ShipPanelController` --
`startingShip()` had zero callers. Now `game.ship.modules` is run state seeded
with the starting strip, the controller binds it BY REFERENCE (BUILD-tab pushes
land in run state), and capacity derives from `hangarCapacity(hangarLevel(modules))`,
clamped to `HANGAR_SLOT_MAX = 6` (S6). Cost stubbed: `HANGAR_COST_STUB = 0`,
deferred at Mac's word -- no module anywhere has a price yet.

**Crew and the built hangar:** placing a module in BUILD spawns NO worker
(`initCrew` runs once, at construction), so manning a new hangar means
stationing one of the starting four. **Mac 2026-07-23: DEFERRED** -- _"we
haven't gotten this far."_ The trade-off stands as the behaviour until crew
hiring exists.

**The deck-walk, RESOLVED 2026-07-23 (Mac: keep it, wire it):** `placeCrew` now
installs the two-console patrol when the post is a hangar -- same stations
`spawnCrew` would set -- and CLEARS it on any other post, because the fields
ride the crew member and a worker moved to the engine was otherwise left
patrolling a room they no longer work. `storeCrew` clears it too. Behaviorally
gated: placed worker patrols, dwell flips the console, moving off clears.

~~There is also no interface to swap morphs~~ **RESOLVED 2026-07-23 (S6): the
HANGAR VIEW.** Tapping the hangar module in the SHIP panel's CREW view (on a
cell with no crew under the finger) opens the module's own feature panel --
the first module with one. Six slot rows (`HANGAR_SLOT_MAX`), five locked at
the start of a run; capacity clamps to six. Every action is gated on a crew
member being STATIONED at the hangar via the existing drag-to-place flow --
crew begin STORED in the strip, so the player physically mans the bay, which is
Mac's rule made literal. `equip()` has its first caller here; equipping takes
effect on the next surface entry through `hydratePlayerMorph`. Gallery:
`public/visual-changes/hangar-panel/`. `cargoPanelController`'s display-only
MORPH stub still stands and could now read the equipped name.
