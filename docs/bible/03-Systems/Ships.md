# Ships (Stargrim)

**Status:** DRAFT, started 2026-05-30. The FUNCTION + role layer for ships, the
ship equivalent of [[Universe Objects]]. Companion to [[Ship Sprite System]]
(the FORM): that doc defines how a ship is drawn; this one defines what a ship
IS to the player and how its class and archetypes fold into the survival loop.

Sources: [[Game Vision]], [[Universe Objects]] (the object model this mirrors),
[[Ship Sprite System]] (form + code), [[Space Integration Arc]] (flight).

> Labels (same as [[Universe Objects]]): **CANON** = Mac's stated vision, do not
> contradict. **PROPOSED** = a framework drafted for ratification, change
> freely. **OPEN** = unresolved, do not invent past it.

---

## What a ship is (CANON)

From [[Game Vision]] and [[Universe Objects]]: the player is stranded, scavenges,
and "hopes for a ship"; once offworld they "maintain their starship as they long
for survival." Loss of the ship is a run-ending failure alongside death.

So a ship is three things at once:

- **Vessel** - it crosses the void between [[Universe Objects]] (the only way to traverse).
- **Home** - it houses and protects the crew (Pillar 1, crew-as-lifeline).
- **Lifeline** - its condition IS the run's health; keeping it running is itself a survival pressure.

The ship is also the universe's measuring stick: `SHIP_LENGTH_M = 30` is the
anchor unit every object's scale is expressed against (see [[Universe Objects]]
scale section).

---

## The three faces of a ship

Mirrors the object model in [[Universe Objects]], and obeys the same rule:
**function must be legible in form.**

1. **Form** - the procedural sprite ([[Ship Sprite System]]): hull / cockpit /
   engines / wings / weapons / palette, four views, damage + death states.
2. **Function** - what the player does with and on it: pilot it (flight),
   maintain and repair it, house the crew, carry cargo and salvage, fight or
   flee, dock / land / extract.
3. **Influence** - how it shapes the run: **range** (how far between refuels),
   **capacity** (crew berths + cargo + salvage), **survivability** (hull
   integrity against hazards and combat), **threat** (whether it can fight
   back). A slim fast hull should read scout; a broad hull, hauler; armed bays,
   fighter.

---

## Classes to role (PROPOSED, maps onto `hull.profile`)

The three hull profiles already in code are the role spine. These are loop
**specializations**, not a power ladder:

| Class (profile) | Form | Role in the loop | Trades away |
|---|---|---|---|
| **Scout** (`slab`) | slim, light | **Traverse** - range, speed, evasion; cheap to run; reach deeper systems | low capacity, thin hull, little firepower |
| **Fighter** (`spindle`) | balanced, armed | **Survive hostile space** - combat, escort, brave contested or neutron systems | middling capacity and range |
| **Hauler** (`wedge`) | broad, heavy | **Scavenge / extract** - crew berths, cargo, salvage hold; the mobile home | slow, fuel-hungry, needs protection |

The loop (survive -> scavenge -> escape -> traverse -> maintain) wants different
ships at different moments, which is the reason classes exist rather than one
"best" ship. PROPOSED that a run lets the player change or upgrade their ship
over time; **OPEN:** how (buy at stations, salvage from derelicts, rebuild?).

---

## Archetypes (the curated ships)

Nine frozen templates in `src/sprite/ship/archetypes.js`, three per class,
hand-designed to be distinct in size, palette, engine, spoiler, and weapon (the
armed ones now showcase the hardpoint range: lance / trident / spire / bastion /
orbital cluster / orbital dual). They are a **curated starter set, not a cap** -
`randomShipSpec` produces unlimited procedural ships and the registry is
append-only.

PROPOSED reading of the three-per-class as a rough within-class spread (lighter
to more capable), useful once they carry stats:

- **Scout:** Wisp (minimal) -> Kestrel (twin-engine) -> Needle (armed recon)
- **Fighter:** Striker (line fighter) -> Talon (aggressive) -> Warden (heavy, orbital)
- **Hauler:** Mule (light freighter) -> Atlas (freighter) -> Behemoth (heavy, orbital)

**OPEN:** whether the three are tiers, side-grade variants, or faction-flavored.
Resolving this is blocked on the archetype-taxonomy question (tag ships beyond
class with role / tier / faction) flagged in [[Ship Sprite System]]; settle it
before the registry grows long.

---

## How ships fold into the system

- **Flight** ([[Space Integration Arc]] Phase 4): the sprite replaces the
  placeholder; `thrust` and `rcs` opts already drive the piloting feel.
- **Maintenance + combat:** `generateShipGrids` already exposes `damage` (0..1),
  `dead`, `deploy`, and `overheat`. These are the function-bearing **hooks** -
  `damage` is the ship's running condition made visible (the lifeline meter as
  art), `deploy` / `overheat` are weapons in use. The form already animates the
  function; gameplay only needs to drive these opts from real run state.
- **Crew** (Pillar 1): the ship houses and shields the crew; capacity is a ship
  attribute (not yet modeled). Ship condition and crew safety are coupled.
- **Traverse:** the ship is the thing that moves between [[Universe Objects]];
  stargates gate the longer hops.
- **Scale anchor:** `SHIP_LENGTH_M = 30` pins the universe's relative sizes
  ([[Universe Objects]]).

---

## Design-to-code (the gap)

**Today the `ShipSpec` is cosmetic only.** It fully describes a ship's FORM but
carries no gameplay attributes - no capacity, range, hull integrity, firepower,
or crew berths. The only function-bearing inputs are the `generateShipGrids`
opts (`damage` / `deploy` / `overheat` / `thrust` / `rcs`), and today those are
driven by the editor, not by game state.

**PROPOSED bridge** (mirrors the "Data model sketch (not built)" in
[[Universe Objects]]): a pure derived-stats function, so function stays legible
in form - stats are **read off the visual spec**, never authored separately:

```
shipStats(spec) -> {
  role,        // from hull.profile (scout | fighter | hauler)
  capacity,    // from hull.length * beam (berths + cargo + salvage)
  agility,     // from engines.count + intensity vs hull mass
  range,       // from engine output vs hull mass
  durability,  // from hull size (the integrity pool the `damage` opt depletes)
  firepower,   // from weapons.style + count + system
}
```

Pure, deterministic, and harness-tested like the rest of `src/space`. **NOT
BUILT yet** - the gameplay it would feed is OPEN (crew, survival pressures, and
extraction specifics are all unresolved in [[Universe Objects]]). Build it when
the survival sim actually needs numbers, so we do not bake balance assumptions
past OPEN. When built, it likely lives beside the object taxonomy
(`src/space/`), read by both the sim and any ship-select UI.

---

## Open decisions (OPEN)

- **Acquisition / upgrade:** how a run gets and changes its ship (station
  purchase, derelict salvage, rebuild) - ties directly to the "hope for a ship"
  beat.
- **Stats source:** derived (`shipStats`), authored per ship, or both.
- **Capacity model:** crew berths vs cargo vs salvage, and how each pressures
  the loop.
- **Archetype taxonomy:** tier / faction / role tags beyond class (blocks
  growing the registry - see [[Ship Sprite System]]).
- **Larger classes** (Corvette / Flagship): new profiles vs a size-tier axis -
  deferred in [[Ship Sprite System]].
- **Pillar reconciliation:** crew-first vs solo + recruitable allies changes how
  central "ship as home" is (shared OPEN with [[Universe Objects]]).
