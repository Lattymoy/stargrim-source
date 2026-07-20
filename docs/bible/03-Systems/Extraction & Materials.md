# Extraction & Materials

**Status:** DESIGN. Not built. Mac's direction, 2026-07-19. This doc plans the loop and
fixes the material set; nothing here is code yet.

---

## What this fills

Not a new system bolted on. [[Surface Loop]] already lists the hole:

> **NOT built:** mining, material/loot-as-objective (vs combat drop)

and, two lines above, about the pickup radius:

> the seed of loot/material collection — extend it from combat-drops to placed surface
> salvage + **mined materials**.

[[Economy & Loot]] shows why it matters: glint is *"earned from combat"*, and Warp Cores
are *"sourced in part from this same combat loot"*. **Every material in the game
currently comes from killing something.** The tuning notes even admit the strain — the
drop rates are kept "forgiving" precisely because combat is the only source, so a dry
streak can strand the player.

[[Warp & Travel]] already wants the fix: **Crafted** and **Bought** are specced as
*"dependable fallbacks: when finds dry up"*, both unbuilt. Mining is what makes crafted
cores possible, which lets the drop rates stop carrying the whole economy.

---

## The loop

**Prospect → place → defend → haul.**

1. **Prospect.** Deposits sit out in the world. Finding one is driving and reading the
   ground, helped by a planet-level readout (below) that says whether this world is
   worth landing on at all.
2. **Place.** Put the extractor down on the deposit. The spot has to be *suitable* —
   see below — so this is a decision, not a button.
3. **Defend.** Extraction draws attention. Waves come, and the extractor can be
   attacked, so you hold a point rather than a clock.
4. **Haul.** Yield accrues while it runs. Leaving early keeps what it already pulled.

### Why this is worth building

**It inverts agency on combat.** Arenas currently seal when the player blunders into
one — the fight happens *to* them. Placing an extractor means choosing when and where
it starts. That is a better loop from the same parts.

**It gives `confineToArena` a diegetic reason.** Today a hard energy wall boxes the
player in, which is arbitrary. An extractor is a reason to hold ground that is not a
wall — you *can* run, you just lose the yield.

**It gives terrain a job.** Right now terrain is scenery plus a walkable predicate.
Once placement quality matters, the ground becomes a decision space.

---

## Placement: deposits, not a planetary meter

Mac's first shape was a per-planet meter of how much material is available and how much
is left. The loop is right; the meter is the part to change, for two reasons.

**Architectural.** Every placement system here — arenas in `encounterZones`, wrecks in
`wreckSites` — is a pure function of `(cell, seed)` with *nothing stored*. A depleting
planet-wide total needs persistent mutable state per world, which is the one thing this
design has deliberately avoided everywhere else.

**Design.** The surface is an infinite chunked plane. A finite total over infinite
terrain is a category mismatch — "how much is left" has no answer. It also makes worlds
disposable: mine it out, never return.

**So: deposits are sites on a hash-gated cell grid**, exactly like wrecks. Each carries
its own material and richness. A worked-out deposit is a cleared key, the way
`ZoneRuntime` already tracks cleared arenas — bounded state that grows with what the
player actually touched, not a per-world ledger.

This also makes "find a suitable location" literal. You are prospecting for a site, not
draining a number.

### What makes a spot suitable

Three gates, in rising order of interest:

- **On the deposit.** Within the site's radius.
- **Walkable.** The same injected predicate arenas already use — no water, no cliff.
- **Defensible.** The interesting one. Flat enough to anchor, and the surrounding
  terrain shapes the fight: a bowl is easy to hold and easy to get cornered in, a ridge
  is exposed but gives sightlines. This is where terrain stops being scenery.

---

## The planet readout

Mac's meter, kept as the useful half. **Richness is a property of the seed, not a
depleting total** — a scouting stat that says whether to bother landing.

The slot already exists: the surface HUD's top bar shows **body NAME / TYPE / HAZARD**.
Richness belongs beside hazard, and the two together are the whole pitch for a world:
*how good is this, and what will it cost me.*

---

## Materials

Two families, kept separate on purpose.

**Salvage** — what already exists, from combat and wrecks. Unchanged.

**Raw** — new, pulled from the ground. These are what the extractor produces.

### The currency is SLOTS, not value

[[Inventory]] settled this: *"Every item is one slot. No footprints, no rotation, no
Tetris packing, no weight. Capacity is a slot count."* So the number that matters is
**value per slot at full stack**, and the existing catalog spreads across a band:

```
scrap        20 × 1  =  20 per slot
data_chip     1 × 25 =  25
power_cell    5 × 9  =  45
alloy        10 × 5  =  50
```

Raw materials are pitched to start at the low end and climb past it, so that holding
ground on a dangerous world beats picking over a safe one — while a slot of bulk from a
starter world is still worth carrying.

| id | name | value | stack | **per slot** | what it is for |
| --- | --- | --- | --- | --- | --- |
| `regolith` | Regolith | 2 | 12 | 24 | bulk sell — the "always something" floor |
| `biomass` | Biomass | 3 | 10 | 30 | consumables, life support |
| `ferrite` | Ferrite | 4 | 9 | 36 | repairs, low-tier weapon refinement |
| `volatiles` | Volatiles | 7 | 7 | 49 | fuel, coolant, warp-core input |
| `rare_earth` | Rare Earth | 12 | 5 | 60 | stat / vocation upgrades |
| `iridium` | Iridium | 22 | 3 | 66 | high-tier weapon refinement |
| `core_dust` | Core Dust | 48 | 2 | 96 | warp-core crafting |

Every one has a sink, and the sinks are the ones [[Economy & Loot]] already names as
unbuilt: *weapon refinement, stat / vocation upgrades, vendor purchases*. A material
with no purpose is just a number, so none are proposed without one.

Schema is the universal block only — `{ id, name, kind: 'material', stack, value }`.
The inventory gate forbids materials carrying any kind-specific field, so nothing else
is available and nothing else is needed.

> **Do not add `w` / `h`.** The existing four materials carry them, but they are
> vestigial: `src/inventory/grid.js` is the only code that reads them and it has **no
> live consumer** — its importers are one prototype and two gates. The spatial grid is
> the retired pre-pivot design ([[Inventory]]), and the gate's `RETIRED_FIELDS` list
> already forbids `gridW` / `gridH` while missing `w` / `h`. Recorded here so the new
> materials do not inherit a dead field.

### Biome mapping

Each landable biome has a **primary** it always yields and a **secondary** that only
richer sites carry. Risk and reward ride the hazard ladder `BIOME_HAZARD` **already
defines**, so this needs no new difficulty concept:

| biome | hazard | primary | secondary |
| --- | --- | --- | --- |
| VERDANT | 0 | `biomass` | `ferrite` |
| LUNAR | 1 | `regolith` | `rare_earth` |
| BARREN | 1 | `ferrite` | `rare_earth` |
| ICE | 2 | `volatiles` | `rare_earth` |
| SCORCHED | 3 | `iridium` | `core_dust` |

The ladder reads cleanly: the safest world pays in bulk organics, the deadliest is the
only place `core_dust` comes out of the ground. That puts the warp-core supply at the
far end of the risk curve, which is the right place for the resource that lets you
leave.

**GAS is not minable.** You never disembark — a ship-locked dive at hazard 3, where
`canFight` can never be satisfied. Left as an open question below.

---

## The haul, and the one prerequisite

Step 4 of the loop is already designed, in [[Morph Design]] at Q6:

> **Storage** — inventory capacity the morph carries. Morphs carry inventory, and
> **extracting a loaded morph is how a haul comes home**.

So extraction does not need a new haul mechanic. It ends where the wreck loop ends —
you drive the loaded machine out, and losing it loses the cargo. That also gives the
CRITICAL wreck state its meaning: *"you only recover the Storage spill."*

**But Storage is not implemented.** `generateMorphSpec` rolls no stats at all — the spec
is `seed, name, archetype, tier, theme, palette, fx, shape, details, body`. There is no
`stats` block, so there is no capacity for anything to be limited by.

**This is the prerequisite for extraction, and it should land first.** It is also the
piece that makes the buggy genome pay off: the families are already named for it.
[[Buggy Audit 2026-07-19]] measured MULE and LONGHAUL as the two longest chassis in the
set — a hauler should carry more than a SKIFF, and the vocabulary to say so already
exists. Storage is where the procedural body finally has a gameplay consequence rather
than a silhouette.

---

## Open decisions (Mac's call)

1. **Is the extractor recoverable?** Consumed per use, or picked up and re-placed? A
   consumable makes each placement a commitment; a recoverable one makes the decision
   about time rather than stock.
2. **One at a time, or several?** Multiple extractors would turn this into managing a
   perimeter rather than holding a point — a different game, not necessarily a worse
   one.
3. **Do worked-out deposits ever come back?** Never (cleared forever) is simplest and
   matches arenas. A long refresh keeps a good world worth returning to.
4. **Gas giants.** No mining at all, or a ship-based skim that trades the defend beat
   for a flight-hazard beat? The dive already exists.
5. **Does extraction seal an arena, or spawn its own waves?** Reusing the seal is
   cheapest and the lifecycle already exists, but the hard wall fights the "you can run,
   you just lose the yield" premise that makes this loop good.
6. **Does yield scale with time survived, or is it banked in chunks?** Continuous is
   smoother; chunks give the player clean moments to decide whether to push on.
7. **Does Storage scale with the chassis, or is it flat per morph?** Family-scaled makes
   the genome matter and makes MULE a deliberate choice; flat is simpler and avoids a
   dominant hauler.
8. **What happens to the cargo if the extractor is destroyed?** Lost, spilled on the
   ground, or already banked into the morph as it mined.
