# Vessel Management (Stargrim)

**Status:** DESIGN + PROTOTYPE (slice 1), started 2026-06-14. The **hub** — the
ship interior you manage and crew between surface runs. A fixed ship silhouette
drawn as a side-on cutaway (Fallout-Shelter floors inside a hull); you install
**modules** into its decks, and the **crew** ([[NPC Figures]]) walk the decks to
work them. Built as a **VESSEL mode** inside the NPC editor (`npc-editor.html`)
so it shares the figures, the CARRY pickup, and the render path — which makes the
eventual runtime integration cheap.

Files: `prototypes/vessel.js` (the model — hull silhouette + grid; modules +
pathing land here next), the VESSEL mode in `prototypes/npc-editor.html`.

> Labels (as elsewhere): **CANON** = Mac's stated direction, do not contradict.
> **PROPOSED** = a framework drafted for ratification, change freely. **OPEN** =
> unresolved, do not invent past it.

---

## Where it fits (the third pillar)

The pitch ([[Dashboard]] / [[Game Vision]]) is *"surface runs are the game, the
morph is how you play them, the **hub** is where they begin and end."* This is
that hub. It closes the loop between the systems already built:

- **Exterior** — the orbiting mothership in the flight view (built).
- **Interior** — this. The same ship, opened up.
- **Crew** — the [[Starfarers]] roster lives and works here; one deploys.
- **Morph** — launches from a bay here for a surface run, returns here.

It also unblocks two stalled threads. The Starfarer **aptitudes**
(Piloting / Gunnery / Engineering / Wayfaring) are flagged "blocked on consumers"
— **modules are the consumers**: a crew member assigned to a module is the
aptitude→system wiring finally landing. And the [[Inventory]] "ship hold =
persistent shared stash" becomes a **physical module** (the cargo hold) you can
see and walk to.

**CANON (Mac, 2026-06-14):** the management silhouette is **decoupled** from the
small orbiting vessel sprite (indistinguishable at that scale), giving full
creative freedom — **one canonical hull** to design the expansion language
around. **Connectivity is purely crew pathing** (no power routing). The
resource/economy **sim is deferred — design first.**

---

## The silhouette + the grid (CANON: one fixed hull)

A side-on **cutaway**: horizontal **decks** stacked inside a ship hull, a cell
**grid** masked per deck. The hull shape is fixed; what changes is what you build
into it.

- `COLS × DECKS` grid (currently **18 × 5**). Col 0 = aft (left), col 17 = nose
  (right); deck 0 = top, deck 4 = keel.
- Each deck has a column **span** `[c0, c1]` — the cutaway outline. The spans are
  shaped as a ship: a short **BRIDGE** tower up top-forward, a long **MAIN** spine
  that runs to the nose, tapered **UPPER / LOWER** crew decks, a **KEEL** belly,
  the aft squared where the engines mount. **Deck length varies on purpose** —
  that variation is the expansion-design freedom (the bridge fits a couple of
  modules; the main deck fits a row of them).
- `inHull(col, deck)` is the build mask. Cells inside the hull are buildable
  (corridor by default); cells outside are hull/space.
- The hull renders as a stepped silhouette (`hullOutline`) with a pointed bow off
  the MAIN deck and exhaust nozzles off the aft engine decks — in space, with
  deck-name tags. **(Slice 1, shipped.)**

The hull is authored data (`DECK_SPAN`), so the shape is one edit to retune; it
was tuned by eye in the editor.

---

## Modules (PROPOSED catalog — design first, stubs OK)

A module occupies a horizontal **run of cells on one deck** (1 deck tall, N wide
— Fallout-Shelter rooms). Two functional lanes plus the structural pieces. The
**work pose** column is the [[NPC Figures]] pose an assigned crew member plays —
all of these already exist.

### Ship systems (← Starfarer aptitudes)

| Module | Role | Aptitude | Deck | Work pose |
| --- | --- | --- | --- | --- |
| **BRIDGE** | command / helm — fly the ship, plot transit | Piloting (+ Wayfaring) | top | console (`tinker`) |
| **GUNNERY** | weapons control | Gunnery | any | console / `shoot` |
| **ENGINEERING** | the reactor + drive, upkeep | Engineering | aft / keel | `fixing` |
| **SENSORS** | scan the system, find bodies/POIs | Wayfaring | upper | console (`tinker`) |

### Life + run support

| Module | Role | Deck | Work pose |
| --- | --- | --- | --- |
| **QUARTERS** | bunks; off-duty crew rest here | any | `sit` / `lay` |
| **GALLEY** | mess; food | any | `cooking` |
| **MEDBAY** | heal injured crew; treat the blood-mark spiral ([[Starfarers]]) | any | `fixing` |
| **TRAINING** | drill room; crew grow aptitudes over time | any | (training pose — a candidate new pose) |
| **CARGO HOLD** | the ship-hold stash grid made physical ([[Inventory]]) | keel | `fixing` (sorting) |
| **MORPH BAY** | the morph docks here; **LAUNCH a surface run** — the hub→runs hinge | keel / aft | console |

### Structural

| Piece | Role |
| --- | --- |
| **CORRIDOR** | the default buildable cell — walkable, connects modules along a deck |
| **LIFT** | a vertical shaft spanning decks; how crew change decks (the connectivity) |

**Module schema (PROPOSED):** `{ id, name, w (min cells), color, pose, aptitude?,
lane }`. The aptitude field is laid in now for the deferred stat→system wiring;
nothing reads it yet.

**OPEN:** module sizing (fixed-width vs growable like Fallout Shelter's merged
rooms), whether duplicates stack a bonus, the TRAINING pose, and the exact
starting loadout.

---

## Connectivity = crew pathing (CANON)

"Connect" is **mechanical only for crew movement** — no power/resource routing.

- Each deck is a horizontal **corridor** (the floor line is the walk surface).
- **Lifts** are vertical shafts; a crew member changes decks only through a lift.
- The **walkable graph**: nodes = buildable cells; edges = horizontal adjacency
  within a deck (always) + vertical adjacency at lift cells (only where a lift is
  built). A module is **reachable** only if a corridor+lift path exists to it —
  so you must build lifts to connect decks. That reachability is the only thing
  "connection" gates.
- A crew member assigned to a module **paths** to it (walk to the nearest lift →
  lift to the module's deck → walk to the module) and plays its work pose;
  off-duty crew idle in QUARTERS or a corridor.

**Assignment = the CARRY mechanic, evolved.** The existing CARRY pickup (grab a
figure by the head, it lifts + sways) becomes: drag a crew member → drop onto a
**module** → it walks there (pathing) and starts working. Same gesture as the
station-assignment sketch CARRY already does, now over the ship grid with real
movement instead of a teleport.

---

## Deferred (the sim — design first, per Mac)

Not being built until designed: power/heat economy gating operation, food/morale,
incidents (fires, hull breaches, boarders), repair loops, and any module that
*produces* a resource. The whole first build is the **layout + crew-movement**
problem with **zero economy** — a living ship you crew, not a sim you balance yet.

---

## Build phases

- **Slice 1 — the hull + grid (SHIPPED 2026-06-14).** VESSEL mode; the ship
  silhouette (stepped cutaway, bow, engines, deck tags) + the buildable deck grid,
  in space. Static.
- **Slice 2 — modules.** The catalog (stubbed) + placing modules into deck cells
  (a module palette; tap a type, tap a cell) + lift shafts. Modules render as
  coloured rooms with an icon/label.
- **Slice 3 — pathing + crew.** The walkable graph (corridors + lifts); figures
  walking it; CARRY-to-assign (drag a crew member → drop on a module → it paths
  there → works).
- **Slice 4 — polish.** A populated, living ship — crew at their stations, idle
  routines, the read locked with Mac.

Then (separate, deferred): the runtime port (this mode → a real hub scene) and
the resource sim.

---

## Status

- **Built:** the VESSEL mode + the hull silhouette + the deck grid (slice 1).
- **Open:** everything from slice 2 on (modules, lifts, pathing, crew), the
  module catalog ratification, and the deferred sim. The figure/Starfarer
  relationship (which record the crew here come from, how appearance/aptitude
  flow in) ties into the [[Starfarers]] "appearance not persisted" gap and the
  [[NPC Figures]] runtime-wiring open item.
