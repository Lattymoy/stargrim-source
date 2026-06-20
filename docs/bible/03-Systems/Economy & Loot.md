# Economy & Loot (Stargrim)

**Status:** BUILDING (2026-06-20, loop audited end-to-end). Pieces **1a (data
model)** + **1b (drops on kill)** + **1c (vacuum collect + bank)** are shipped --
the full **drop -> collect -> bank** loop works in-game. Remaining: the Glint HUD readout (2), the Warp Core
cost (3), the real Core sprite (4). Warp Cores (the travel currency) are owned by
[[Warp & Travel]]; this doc owns **Glint** and the loop that feeds both.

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
   over ~0.6s on a curved path** (not an instant sweep): Glint summed into
   `gameState.glint`, Cores added to `ship.cargo`, with a brief floating tally
   (`+N GLINT  +1 CORE`) reading off as loot lands. Designed + tuned in the
   loot-drops harness (below).
3. **Bank via the scene.** [BUILT -- 1c] `surfaceWorld` owns no gameState, so it
   buffers the swept loot and `surfaceScene` drains it into `gameState` -- the
   reverse of the weapon seed ([[Inventory]]).

**Win only.** Loot banks on a CLEARED arena. The defeat path (a knockout -- "a
sandbox knockout, not a run-end") banks nothing. Standard roguelite.

---

## Spend (where Glint goes) -- OPEN

Vendors and upgrades are not built. Glint accrues now; the sinks (weapon refinement,
stat / vocation upgrades, vendor purchases -- the DQ S/G model) land later. Glint is
plumbed and shown so the sink work has a live balance to draw on.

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

- **1a** [DONE -- c72fdcc] Data model: `gameState.glint` wallet, the `warpcore`
  item (kind `'warpcore'`), 3 starting Cores, cargo-panel rendering.
- **1b** [DONE -- 7b7ccce] Drops on kill: Glint always + a Core on a ~8% roll,
  popping off the body + settling; placeholder flecks; the 5-site `killEnemy`
  consolidation.
- **1c** [DONE -- `8a81a4e`] Collect + bank: the ~0.6s curved vacuum (locked
  harness tuning) + the tally floaters; banked via surfaceScene. The defeat
  knockout clears unswept loot (banks nothing).
- **2** Glint HUD readout (surface top bar + cockpit).
- **3** Warp Core cost on lateral warps (see [[Warp & Travel]] -- 1 core per solar
  system->system and galaxy->galaxy jump, blocked at 0).
- **4** The real Core drop sprite (placeholder -> generated).
