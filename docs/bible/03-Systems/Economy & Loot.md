# Economy & Loot (Stargrim)

**Status:** BUILDING (2026-06-20). The **drop -> collect -> bank** loop (1a/1b/1c)
is shipped, and the bank now feeds a **two-tier inventory**: loot is carried in an
on-person **ground stash** on the surface, then **stored to the vessel cargo on
return** (extraction-style). **Glint is now a stacking ITEM**, not a wallet --
same handling as Warp Cores. Going down drops the on-person stash. Remaining: the
rest of the death penalty (lose the equipped weapon + the morph, which also flips
today's knockout into a run-ender), the Warp Core cost, the real Core sprite. Warp
Cores are owned by [[Warp & Travel]]; this doc owns **Glint** + the loot loop.

Modeled on **Dragon Quest Smash/Grow** (Square Enix's mobile roguelite, released
2026-04-21 -- the same combat reference [[Ground Combat]] is built on). In DQ S/G,
killing monsters builds a soft-currency (Gold) payout **granted at the end of a run**,
scaled by kills + survival, alongside item/material drops; the currency feeds weapon
and skill upgrades. Stargrim mirrors that loop, per sealed arena.

---

## Two currencies

- **Glint -- the soft currency.** A **stacking inventory item** (`id: 'glint'`,
  stacks to 9999) -- carried, stored, and lost like any loot (revised 2026-06-20
  from the original wallet model). Earned from combat, spent on upgrades / vendors
  (the sinks land later).
- **Warp Cores -- the travel currency.** A precious **item**, spent to cross
  space. Owned by [[Warp & Travel]]; sourced in part from this same combat loot.

Both are stacking items, so the "wallet" is just their stack counts in whichever
inventory holds them -- the on-person ground stash, or the vessel cargo.

---

## The combat loot loop (LOCKED)

The shared **drop -> collect -> bank** pipeline, in the surface combat
([[Ground Combat]]):

1. **Drop on kill.** [BUILT -- 1b] When an enemy dies, it spawns a drop at its
   position: **Glint always** (`GLINT_PER_KILL = 8`), a **Warp Core on a rare roll**
   (`CORE_DROP_CHANCE = 0.08`). Drops are world-space billboards (the `floaters` /
   `slashes` pattern); they pop off the body (scatter + gravity) and settle in the
   sealed arena. All five enemy-kill sites in `surfaceWorld.js` were consolidated
   into one `killEnemy(e, charge = true)` helper that does this (the SMASH coup
   passes `charge = false` so it does not recharge its own meter). Art is
   **placeholder** for now -- an amber Glint diamond + a cyan Core orb; the real
   generated Core sprite is piece 4.
2. **Bulk-collect at the clear.** [BUILT -- 1c] When the wave clears -- the arena
   unseals (`alive === 0`, all corpses faded) -- every drop **vacuums to the player
   over ~0.6s on a curved path** (not an instant sweep), with a brief floating tally
   (`+N GLINT  +1 CORE`) as loot lands. Designed + tuned in the loot-drops harness
   (below).
3. **Bank into the on-person stash.** [BUILT] `surfaceWorld` buffers the swept loot
   (`pendingLoot`) and `surfaceScene` drains it into the **ground stash**
   (`gameState.surfaceInv`, stacking items via `addStack`) -- NOT straight to cargo.
   Loot is carried on your person until you return to the vessel. The carried
   stash is shown on the surface as a read-only top-bar dropdown ([[Surface HUD]]
   Component 5, `renderInventoryDropdown`), opened from the INVENTORY menu row.

### Store + lose (the two-tier inventory)

The ground stash is **transient -- one excursion's haul.** It is reset to empty on
every surface-enter (the invariant: a fresh excursion always starts empty), and
drained by the two exits:

- **Store at the vessel.** [BUILT] Returning to the vessel (the take-off ascent
  completing -- the `isExiting()` falling edge) merges the whole `surfaceInv` into
  `ship.cargo` (stacks merge) and clears it.
- **Lose on death.** [PARTIAL] Going down drops the on-person `surfaceInv` (the
  rising edge of `getCombatHud().dead`). The rest of the death penalty -- losing the
  equipped weapon + the morph, which also flips today's knockout ("a sandbox
  knockout, not a run-end") into a run-ender -- is still to wire.

**Win only.** Loot banks on a CLEARED arena. The defeat path (a knockout -- "a
sandbox knockout, not a run-end") banks nothing. Standard roguelite.

---

## Spend (where Glint goes) -- PARTLY BUILT

**CREW is the first real sink, and it arrived 2026-07-19** ([[Station Arc]]). Two
of them, priced off the same pair of numbers:

- **Hire fee** -- `hireFee(sf)` in `src/ui/stationPanelController.js`. Six systems of the recruit's
  upkeep, rounded to 5. Measured over 582 recruits across 60 stations: **min 25,
  p25 90, median 130, p75 210, max 600** -- an S-grade wanting paying every
  system costs 24x what the cheapest hand does, which is the spread the two wage
  dials were for. Taken from
  the **HOLD** (`game.ship.cargo`) at the moment of hiring, all-or-nothing via
  `spendStack`, and an unaffordable hire is not offered as a tap target at all.
- **Wages** -- `wageGlint` (15..100 by grade) every `payEvery` (1..4) **SYSTEMS
  VISITED**, both on the seeded starfarer record. Miss a payment and the crew
  LEAVE. `src/starfarer/wages.js` is written and gated (16 assertions), payment is
  cheapest-first so a short purse keeps the most hands.

  > **NOW CHARGED** (2026-07-20, `504c98b1`). `src/game/travelClock.js` is the
  > counter that was missing. `advanceTravel()` ticks on ARRIVAL AT A NEW SYSTEM
  > and settles any payroll that has come due, wired at `Runtime`'s transition
  > because that is the ONE place a location is committed. Moving between bodies
  > inside a system is not travel and does not tick. Payment draws on the hold via
  > `spendStack`, so every glint debit in the project goes down one path.

Wages bill against the **on-person stash**, which is DROPPED when you go down, so
a bad run can cost the crew as well as the loot. Mac, asked directly: _"That's the
idea, since permadeath is a thing."_ The hire fee deliberately comes from the hold
instead -- a signing fee should not be losable.

Vendors are still not built. The upgrade economy is BUILT (Grade Arc S5/S6):
weapon enhancement (+0..+15) costs **refined materials at the WORKSHOP, not
glint** -- glint stays the crew economy, discounted live by the GALLEY's grade
(0..40% off wages and hire fees, the 5-grain and 5-floor kept). The REACTOR's
free-jump chance rolls per hop on the core spend. Module upgrades are FREE for
now (Q11, Mac). Vendor purchases (the DQ S/G model) land later.

**Stack arithmetic** lives in `src/inventory/stacks.js` (`addStack` / `countStack`
/ `spendStack` / `STACK_CAP`), extracted 2026-07-19 from surfaceScene where
`addStack` was private. Anything with a price uses it, so the cap cannot be
enforced in one place and forgotten in another.

---

## Tuning knobs (OPEN -- set by feel)

Current values: `GLINT_PER_KILL = 8`, `CORE_DROP_CHANCE = 0.08`, starting Core
stock = 3. Plus (1c) the vacuum feel -- duration ~0.6s, curve/arc, ease, z-lift.
Kept **forgiving** while combat drops are Cores' only source (crafted / bought are
unbuilt -- see [[Warp & Travel]]), so a dry streak can't strand the player.

---

## Harness

`prototypes/loot-drops-prototype.html` (deploy: `/project-pace/prototypes/loot-drops-prototype.html`)
mirrors the live 1b fleck art + pop/settle and previews the 1c curved vacuum
(bezier arc + ease + z-lift) with live banking + tally. Sliders for fleck size,
pop/scatter, gravity, drop rates, and the full vacuum feel; additive-blend +
bright-ground toggles approximate the live additive-over-terrain look (the known
tuner-vs-game fidelity gap). COPY TUNING emits the values to port into the game.

---

## Notes

- **Naming overload:** `glint` is already a codebase term -- the "catches the light"
  sparkle flag on backdrop stars + surface particles (`surf.glint`, `pd.glint`,
  star-layer `.glint`). The currency (`gameState.glint`, a number) + the drop kind
  `'glint'` overload it. No functional collision (different objects/scopes), but a
  readability overlap to keep in mind.
- **Audit (1c, 2026-06-20):** the full loop verified end-to-end -- kill -> drop ->
  vacuum -> bank -> drain into `gameState`. The vacuum fires only on the WIN clear
  (the defeat knockout clears unswept loot, banks nothing); the trigger is
  idempotent; `createSurface` -> `resetMorphState` clears `drops` + `pendingLoot`
  on entry (no carryover); the bank is a benign 1-frame lag (the drops loop fills
  the buffer in render, surfaceScene drains it the next update); the drop-on-player
  `L = 0` divide is guarded (`|| 1`). Tests: zero new failures. Two notes for the
  eye (not bugs): all drops share `VAC_DUR`, so they converge + bank together
  (~0.6s, the harness feel) and the per-drop tally floaters stack at the player --
  consolidate to one `+N` or stagger arrivals if it reads cluttered live; and the
  in-game arc is world-space then projected (the terrain tilt), so it differs
  slightly from the flat harness -- retune via the harness if needed.

---

## Build order

- **1a** [DONE -- c72fdcc] Data model: items + cargo. (The `gameState.glint` wallet
  shipped here was later replaced by glint-as-item; see Inventory.)
- **1b** [DONE -- 7b7ccce] Drops on kill: Glint always + a Core on a ~8% roll,
  popping off the body + settling; placeholder flecks; the 5-site `killEnemy`
  consolidation.
- **1c** [DONE -- 8a81a4e] Vacuum collect + bank: the ~0.6s curved vacuum (locked
  harness tuning) + the tally floaters.
- **Inventory** [DONE -- ed0822b, ed4448d] Glint converted to a stacking item; the
  two-tier inventory -- the on-person `surfaceInv` ground stash; collect from the
  vacuum, store to cargo on take-off, dropped on the down-edge.
- **Death penalty** [NEXT] Lose the equipped weapon + the morph on death, flipping
  the knockout into a run-ender (back to the vessel).
- **Warp Core cost** 1 core per lateral warp (see [[Warp & Travel]] -- solar
  system->system + galaxy->galaxy, blocked at 0).
- **Core sprite** The real Core drop sprite (placeholder -> generated).
