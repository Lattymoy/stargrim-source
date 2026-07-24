# Inventory (Stargrim)

**Status:** RECONCILED 2026-06-16 to the as-built model; the CARGO panel was WIRED into the runtime 2026-06-19 -- the weapon swap is live (see the changelog). The earlier
extraction-grid + Starfarer-gear design (DRAFT 2026-06-04) is SUPERSEDED by the
morph-combat pivot — see *Superseded model* at the foot. Companion to [[Weapons]]
(the armament axis), [[Morph Design]] (the combat unit),
[[Vessel Management]] (the Cargo Hold module), and [[Surface Survival]]
(Survivability).

> Labels: **CANON** = Mac's stated direction, do not contradict. **PROPOSED** =
> drafted for ratification. **OPEN** = unresolved, do not invent past it.
> **LOCKED** = settled with Mac this session.

---

## The model (LOCKED 2026-06-16 — as built; WIRED into the runtime 2026-06-19)

Inventory is **slot-based**, not spatial. The cockpit CARGO bay opens the panel
in-game: renderer `src/ui/cargoPanel.js` (ported from `prototypes/cargo-panel.js`),
driven by `src/ui/cargoPanelController.js` off the live `gameState`. The WEAPON slot
holds the equipped weapon; tapping a weapon in the stash equips it (writes
`gameState.ship.weapon`, which the surface seeds into combat on the next landing).
The **same view represents the surface** (Mac):

- **Every item is one slot.** No footprints, no rotation, no Tetris packing, no
  weight. Empties read as open slots. Capacity is a **slot count**.
- **Two equipped slots only: MORPH + WEAPON** — the combat machine and its
  armament, pinned at the top of the panel. The old five-slot gear model is gone.
- **Below: a uniform grid of equal slots that pans vertically** — the stash.

### Where capacity lives

> **As-built surface display (2026-06-20):** the cockpit CARGO bay opens this full
> slot panel (`cargoPanel.js` + `cargoPanelController.js`). The SURFACE does NOT
> reuse that panel: it shows the on-person stash (`gameState.surfaceInv`) in a
> separate, read-only top-bar dropdown ([[Surface HUD]] Component 5,
> `renderInventoryDropdown`) -- a manifest of carried items, no equip. The unified
> slot view above is the design target; the dropdown is the current surface
> representation.

- **On a run, carry is unlimited** (Storage RETIRED 2026-07-24, [[Grade System]]).
- **The persistent safe stash = the CARGO HOLD module** on the ship
  ([[Vessel Management]]); its **grade** caps the hold at 8..32 distinct item
  slots (stacks stay 9999) -- **LIVE since Grade Arc S5** (`src/inventory/hold.js`,
  the one banking door; overflow stays in the on-person stash, still droppable).
  This is the old "ship hold" idea, now a physical graded module.
- **Risk = morph destroyed → a grade-keyed material spill (4..14) as a field
  pickup → recover it or lose it** ([[Morph Design]] Q7). The ship hold stays
  safe.

### Settled rules

- **No ammo.** Ranged weapons run on energy/cooldown ([[Weapons]]); there is no
  ammo kind and no magazine economy.
- **Survivability is the pilot's, not gear.** Exposure tolerance is a **Starfarer
  stat** ([[Surface Survival]]), not a suit item — there is no suit slot and no
  morph buffer. (Only that one stat is pinned; the full Starfarer stat model
  stays parked, [[Morph Design]] Q4.)
- **Weapons defer to [[Weapons]].** A weapon item is its type + rarity +
  modifiers, not a `damage/fireRate/ammoType/magSize` block.

---

## Item kinds (PARKED — revisit later)

`weapon` and `morph` are locked (they are the two equipped assets). The rest of
the taxonomy is **PARKED** at Mac's call — revisit later, not the immediate next
step. The as-built panel tiers items by `kind`; entailed cleanups so far:

- **Retired (deleted from the catalog 2026-07-19):** `ammo` (no ammo), `suit`
  (Survivability is a stat), `backpack` (carry is unlimited on the ground since
  2026-07-24; the hold is the constrained container).
- **`melee` folds into `weapon`** — melee is a weapon *type* now (Greatsword), not
  a separate kind. Also deleted 2026-07-19.
- **As-built, pending the kinds pass:** `weapon`, `consumable`, `material`,
  `warpcore`, `glint`. `morph` is a kind in the panel's label map but not in the item
  catalog — the morph is carried on `inv.morph`, not as a template.

The positive taxonomy — what kinds exist and what each does — is OPEN. Do not
invent past it.

---

## Superseded model (DRAFT 2026-06-04 — kept for reference)

The original design was a spatial extraction inventory: a Tetris grid (item
footprints `w`×`h`, rotation, stack-merge), a Starfarer carry split (pockets +
suit grid + backpack), five equipped gear slots
(Primary/Sidearm/Melee/Suit/Backpack), itemized ammo, and a weapon schema with
`damage/fireRate/ammoType/magSize`. The morph-combat pivot replaced all of it:
combat is fought in the morph on the surface and by the crew in caverns, ground
carry is unlimited, weapons own their power via [[Weapons]], and survival is
the crew's Hitpoints ([[Grade System]]).

**Built code from that model still exists** (flag for housekeeping). Orphaned:
`src/inventory/grid.js` (the Tetris grid) and `prototypes/inventory-prototype.html`.
`inventory-grid.test.mjs` still runs, but it tests the grid algebra against local shape
fixtures, not the catalog, so it survived the cleanup untouched.

**Catalog cleanup DONE 2026-07-19** (`be6ba2a`..). The seven superseded entries —
`rifle`, `machete`, `ammo_light`, `ammo_heavy`, `scout_suit`, `satchel`, `rucksack` —
are deleted, along with `ammoForWeapon` (with the ammo kind gone it could only ever
return empty). `src/inventory/items.js` is WIRED and now holds eleven items in five
kinds: `weapon` (greatsword, heavybolt), `warpcore`, `glint`, `consumable` (medkit,
bandage, stim), `material` (scrap, alloy, power_cell, data_chip).

The cargo panel went with it: `KIND_TIER` / `KIND_LABEL` / `STUB_DESC` lost their
`melee` / `suit` / `backpack` / `ammo` rows, and `STAT_LABELS` + `statsOf` lost
`fireRate` / `magSize` / `swingSpeed` / `envRating` / `defense`. The weapon blurb had
still called a weapon a *kinetic firearm field-stripped in seconds* — which is what the
panel printed under a plasma greatsword — and is now written for the morph mount.

`inventory-items.test.mjs` guards the retirement rather than describing it: **no item
carries a retired kind** and **no item carries a retired pre-pivot field**
(`fireRate`, `magSize`, `ammoType`, `slotClass`, `swingSpeed`, `envRating`, `defense`,
`gridW`, `gridH`). The `rifle` equip coupling closed with the entry — `cargoPanelController`
gates the equip tap on `kind === 'weapon'`, and the only items carrying that kind are now
the two `setPlayerWeapon` actually understands.
