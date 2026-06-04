# Inventory (Stargrim)

**Status:** DRAFT, started 2026-06-04. The grid-inventory + gear system —
spatial, extraction-game style. Companion to [[Starfarers]] (who carries gear),
[[Ships]] (the ship as shared stash), and [[Combat Prototype]] (where on-foot
weapons are used).

Sources: [[Game Vision]], [[Starfarers]] (the gear/exposure lane), [[Combat
Prototype]] (ground weapons), [[Ships]] (ship-shared cargo).

> Labels: **CANON** = Mac's stated direction, do not contradict. **PROPOSED** =
> drafted for ratification, change freely. **OPEN** = unresolved, do not invent
> past it. **LOCKED** = settled with Mac this session.

---

## The two-tier model (CANON)

Inventory mirrors an extraction game's stash/raid split, mapped onto the
existing ship/surface loop:

- **Ship hold = the persistent shared stash.** One large grid that lives on the
  ship and survives between expeditions. Safe. (Resolves the long-standing
  "ship-as-shared-cargo" open question in [[Starfarers]].)
- **Starfarer carry = the at-risk grid.** What a starfarer takes onto a surface:
  pockets + the suit's built-in grid + a backpack. TAKE OFF is the extraction;
  **die on the surface and the carry is at risk, the ship hold stays safe.** The
  existing Soulbound trait ("gear survives death once", [[Starfarers]] data.js)
  already assumes exactly this split.

This also settles the combat-lane question from [[Starfarers]]: on-foot weapons
are **gear** (they own their own damage); the **ship** still owns *ship* weapon
damage. Two separate combat lanes, no conflict.

---

## Equipped slots (CANON)

A starfarer has five equipped slots, one item each, sitting on top of the carry
grid:

| Slot         | Holds                                                              |
| ------------ | ----------------------------------------------------------------- |
| **Primary**  | main ranged weapon                                                |
| **Sidearm**  | secondary ranged weapon                                           |
| **Melee**    | melee weapon                                                      |
| **Suit**     | the gear lane — environmental rating + on-foot defense + a small built-in grid |
| **Backpack** | the big haul space — provides the largest carry grid              |

**Armor is deliberately lean (PROPOSED):** the Suit is one slot that does
environmental + defense + a small grid, rather than splitting Tarkov-style into
separate armor / chest-rig / helmet. Easy to deepen later if wanted.

---

## Item schema (LOCKED 2026-06-04)

Every item template carries a universal block; each `kind` adds its own fields.
The grid core (below) is schema-agnostic — it reads only `id`, `w`, `h`, `stack`.

**Universal:** `id`, `name`, `kind`, footprint `w`×`h` (cells), `stack` (max per
cell-stack; 1 = non-stackable), `value` (haul/sell worth).

**Per kind:**

| kind            | adds                                                  |
| --------------- | ----------------------------------------------------- |
| **weapon** (Primary/Sidearm) | `damage`, `fireRate`, `ammoType`, `magSize`, `slotClass` |
| **melee**       | `damage`, `swingSpeed`                                |
| **suit**        | `envRating`, `defense`, `gridW`×`gridH` (built-in)    |
| **backpack**    | `gridW`×`gridH` it provides                           |
| **ammo**        | `ammoType` (stacks high)                              |
| **consumable**  | `effect` (heal / patch suit), stacks                  |
| **material/loot** | universal only — pure haul                          |

**Forks settled with Mac (LOCKED):**

- **No `weight` field anywhere.** Encumbrance is grid-space only (Tetris-pack
  gating), not a weight stat — Stargrim has no speed-from-weight yet, so a
  `weight` field would be dead. May be added as its own pass later if wanted.
- **Ammo is itemized** — occupies cells and stacks (extraction-standard), not an
  abstract counter.
- **On-foot damage is flat** from the weapon's `damage` + positioning. None of
  the six starfarer stats touch it (all six are ship-seat aptitudes; there is no
  ground-combat aptitude, and we are not adding one — confirmed).

---

## Grid core (BUILT 2026-06-04)

`src/inventory/grid.js` — pure, schema-agnostic. A Grid is W×H cells; items
occupy rectangular footprints, rotate 90°, pack Tetris-style, and identical
stackables merge into one footprint with a `count`. It is the data contract
every container is built on (pockets / suit grid / backpack / ship hold).

Pure geometry helpers never mutate (the UI uses them for hover-preview);
stateful ops mutate and return a result, mirroring `src/game/gameState.js`.

- **Pure:** `footprint`, `cellsAt`, `cellsOf`, `inBounds`, `regionFree`,
  `canPlace`, `placementAt`, `firstFit`, `freeCells`, `allPlacements`,
  `maxStack`, `isStackable`.
- **Stateful:** `createGrid`, `place`, `removePlacement`, `removeAt`, `move`
  (geometry only — no merge), `rotateInPlace`, `merge` (identical stackables, up
  to cap, drains src), `addItem` (top up existing stacks → place remainder via
  firstFit).

A placement is `{ pid, item, x, y, rot, count }`; the grid keeps a dual index
(`cells[y][x]` → pid for O(1) lookup, plus a `pid → placement` map). `pid` is a
per-grid monotonic counter → deterministic by op order.

Harness `test-harness/inventory-grid.test.mjs` (25, in `test:fast`): bounds,
overlap rejection, place/remove round-trip, rotation + blocked-rotation, move
collision + ignore-self, stack-merge (partial/full/cap/non-stackable/diff-id),
firstFit packing + rotation fallback, addItem top-up + spill + full-grid
leftover, the cell-sync invariant, and pid determinism.

---

## Feel prototype (BUILT 2026-06-04)

`prototypes/inventory-prototype.html` — one backpack container (10×8) to get the
packing feel right before layering the rest. Responsive cell size, dark theme.
All input unified through pointer events (mouse + touch): tap a tray chip to
auto-pack (firstFit) or drag it onto the grid; drag a placed item to move it;
tap a placed item to rotate in place; drop onto a matching stack to merge; drop
outside the grid to discard; hold a dragged item and press ROTATE/R to rotate
before dropping. Valid/invalid snap preview (green/red) + a ghost on the pointer.
Demo catalog is inline (the real catalog is a later layer).

---

## Open / deferred

- **OPEN — item catalog.** A real `src/inventory/items.js` (or registry) of item
  templates. Schema is locked; the catalog is its own slice.
- **OPEN — equipped-slot model in code.** The five slots as data + how Primary/
  Sidearm/Melee feed the [[Combat Prototype]] weapon, and how equipping a
  Backpack/Suit grows the carry grid.
- **OPEN — multi-container carry.** Pockets + suit grid + backpack as linked
  grids; cross-container move/merge.
- **OPEN — ship hold grid.** Wire `ship.cargo` (currently a flat array in
  `gameState.js`) to a grid stash; the stash/raid transfer on LAND / TAKE OFF.
- **OPEN — loot + economy consumers.** What `value` buys; on-surface loot
  spawning; the death-loss rule (which tier is lost, Soulbound interaction).
- **DEFERRED — weight/encumbrance** (see schema). **DEFERRED — drag-from-hold to
  carry UI**, attachments/mods, durability.
