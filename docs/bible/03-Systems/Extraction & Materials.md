# Extraction & Materials

**Status:** PARTLY BUILT. The material substrate is in code (`src/inventory/materials.js`,
gated, 21 assertions). The extraction *loop* — placing a device and defending it — is not.

> **History.** An earlier version of this document proposed a seven-material set with
> invented names, values and biome mappings, written in the voice of settled design. It
> was none of those things, and it contradicted the implementation almost entirely. It
> has been replaced by what the code actually does. Where this doc still records a
> proposal rather than a decision, it says so.

---

## The depth ratchet

The design is in `materials.js`, and the reasoning is the load-bearing part:

> Every body holds a **finite** deposit of one material, fixed by its type and quantified
> from its seed. Finite is the whole design: you cannot farm one planet to cap a weapon,
> so **how far you can UPGRADE is a function of how far you can TRAVEL**. That makes "how
> deep can you get" the actual progression curve rather than flavour on top of one.

This is what makes materials a *ratchet* rather than a grind. A single body cannot carry
you, so progress is bounded by reach, and reach is bounded by Warp Cores. The economy and
the travel system end up load-bearing on each other.

### Seeded, not stored

The apparent problem with a finite per-body deposit is that it needs mutable state, which
every placement system here avoids — `encounterZones` and `wreckSites` are both pure
functions of `(cell, seed)` with nothing stored.

The implementation splits it:

- **The total is derived** from `bodyRenderSeed` — the same seed the body's appearance
  comes from — so a planet holds the same amount on every visit for free.
- **Only what has been taken is stored**, as `game.mined['<systemSeed>|<bodyId>']`. That
  is one integer per body actually visited, which is the same bounded shape as
  `ZoneRuntime`'s set of cleared arenas.

Deposit size takes a second hash pass off the render seed so that how rich a body is does
not correlate with what colour it came out.

---

## The materials

**Two, deliberately.** From the module: *"one material, tuned, beats six untuned."*

| id | name | body type | band | rarity of the body | intent |
| --- | --- | --- | --- | --- | --- |
| `tit3` | Tit-3 | `barren` | 8–26 | 0.8 per system | **scarce** — a rich deposit compensates for how rarely you find one |
| `tung4` | Tung-4 | `moon` | 4–14 | 2.2 per system, in 190 of 200 | **abundant** — volume comes from frequency, not from stripping any one moon |

Both bands were verified against 3,000 seeded bodies and hold exactly, with means of 17.0
and 9.1.

The two are balanced against **how often the body itself appears**, not against each
other in isolation — which is why the abundant material is the thinner one per body. The
gate asserts that relationship directly rather than the literal numbers, so retuning does
not silently invert the design.

Both are registered items with `stack: 9999, value: 0`. **Materials are upgrade feedstock,
not something you sell** — that is why they carry no value, and it is the sharpest
difference from salvage (`scrap`, `alloy`, `power_cell`, `data_chip`), which does.

**Body types absent from `MATERIAL_BY_TYPE` hold nothing yet**, and that is deliberate
rather than unfinished. `gas_giant` is excluded on principle: it has no surface, so it
cannot be mined the way the others are and would need its own extraction method first.

---

## The loop (NOT BUILT — proposal)

Everything below this line is a proposal, not a decision.

**Prospect → place the extractor → defend while it mines → haul.**

[[Surface Loop]] lists the gap: *"NOT built: mining, material/loot-as-objective (vs combat
drop)"*, and notes the pickup radius is *"the seed of loot/material collection — extend it
from combat-drops to placed surface salvage + mined materials."*

The substrate above answers *what* is extracted and *how much is left*. What is missing is
the act of extracting.

Two arguments for the defend-while-mining shape:

**It inverts agency on combat.** Arenas currently seal when the player blunders into one,
so the fight happens *to* them. Placing an extractor means choosing when and where it
starts.

**It gives `confineToArena` a diegetic reason.** Today a hard energy wall boxes the player
in. An extractor is a reason to hold ground that is not a wall — you *can* run, you just
lose the yield.

---

## The haul, and its prerequisite

The haul step is already designed, in [[Morph Design]] Q6:

> **Storage** — inventory capacity the morph carries. Morphs carry inventory, and
> **extracting a loaded morph is how a haul comes home**.

So extraction needs no new haul mechanic — it ends where the wreck loop ends, and losing
the machine loses the cargo. That is also what gives the CRITICAL wreck state its meaning:
*"you only recover the Storage spill."*

**But Storage is not implemented.** `generateMorphSpec` rolls no stats at all — the spec is
`seed, name, archetype, tier, theme, palette, fx, shape, details, body`. There is no
`stats` block, so there is no capacity for anything to be limited by. **This is the
prerequisite for the extraction loop.**

It is also where the procedural body would finally have a gameplay consequence rather than
a silhouette: [[Buggy Audit 2026-07-19]] measured MULE and LONGHAUL as the two longest
chassis in the set, so "a hauler carries more than a SKIFF" is already in the vocabulary
the generator speaks.

---

## Note: a vestigial field is spreading

`tit3` and `tung4` both carry `w: 1, h: 1`. Those fields are left over from the retired
spatial inventory — [[Inventory]] settled *"every item is one slot, no footprints, no
rotation, no Tetris packing"*, and `src/inventory/grid.js`, the only code that reads them,
has **no live consumer** (one prototype and two gates). The inventory gate's
`RETIRED_FIELDS` list forbids `gridW` / `gridH` but not `w` / `h`, so new items keep
inheriting them. Recorded rather than changed, since the existing four salvage materials
carry them too and it is a catalog-wide decision.
