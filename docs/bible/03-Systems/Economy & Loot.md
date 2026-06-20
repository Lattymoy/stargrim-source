# Economy & Loot (Stargrim)

**Status:** DESIGN -- Glint (the soft currency) and the combat loot loop are LOCKED
(2026-06-20) and being built. Warp Cores (the travel currency) are owned by
[[Warp & Travel]]; this doc owns **Glint** and the **drop -> collect -> bank** loop
that feeds both.

Modeled on **Dragon Quest Smash/Grow** (Square Enix's mobile roguelite, released
2026-04-21 -- the same combat reference [[Ground Combat]] is built on). In DQ S/G,
killing monsters builds a soft-currency (Gold) payout **granted at the end of a run**,
scaled by kills + survival, alongside item/material drops; the currency feeds weapon
and skill upgrades. Stargrim mirrors that loop, per sealed arena.

---

## Two currencies

- **Glint -- the soft currency.** A running total (the wallet, `gameState.glint`).
  Earned from combat, spent on upgrades / vendors (the sinks land later). **Not an
  inventory item** -- a number on the HUD, like DQ S/G Gold.
- **Warp Cores -- the travel currency.** A precious cargo **item**, spent to cross
  space. Owned by [[Warp & Travel]]; sourced in part from this same combat loot.

---

## The combat loot loop (LOCKED)

The shared **drop -> collect -> bank** pipeline, in the surface combat
([[Ground Combat]]):

1. **Drop on kill.** When an enemy dies (the shared kill path in `surfaceWorld.js`),
   it spawns a **2D-sprite drop** at its position: **Glint always**, a **Warp Core
   on a rare roll**. Drops are world-space billboards (the `floaters` / `slashes`
   pattern), sitting in the sealed arena.
2. **Bulk-collect at the clear.** When the wave clears -- the arena unseals
   (`alive === 0`, all corpses faded) -- every drop is **swept at once**: Glint
   summed into `gameState.glint`, Cores added to `ship.cargo`, with a brief floating
   tally (`+N GLINT  +1 CORE`). This is DQ S/G's end-of-run payout, applied per arena.
3. **Bank via the scene.** `surfaceWorld` owns no gameState, so it buffers the swept
   loot and `surfaceScene` drains it into `gameState` -- the reverse of the weapon
   seed ([[Inventory]]).

**Win only.** Loot banks on a CLEARED arena. The defeat path (a knockout -- "a
sandbox knockout, not a run-end") banks nothing. Standard roguelite.

---

## Spend (where Glint goes) -- OPEN

Vendors and upgrades are not built. Glint accrues now; the sinks (weapon refinement,
stat / vocation upgrades, vendor purchases -- the DQ S/G model) land later. Glint is
plumbed and shown so the sink work has a live balance to draw on.

---

## Tuning knobs (OPEN -- set by feel)

Glint-per-kill, the Core drop rate, starting Core stock, any carry cap. Kept
**forgiving** while combat drops are Cores' only source (crafted / bought are unbuilt
-- see [[Warp & Travel]]), so a dry streak can't strand the player.

---

## Build order

1. The shared **drop -> collect -> bank** pipeline (the foundation) + Glint.
2. Glint HUD readout (surface top bar + cockpit).
3. Warp Core cost on lateral warps (see [[Warp & Travel]] -- 1 core per solar
   system->system and galaxy->galaxy jump, blocked at 0).
4. The real Core drop sprite (placeholder -> generated).
