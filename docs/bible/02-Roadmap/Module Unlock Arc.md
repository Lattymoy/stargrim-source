# Module Unlock Arc

**Status:** IN PROGRESS (opened 2026-07-24). All of it is Mac's brief.

## The shape

Every module is **always present** in the palette. A locked chip carries no
grade and cannot be dragged. The **first upgrade unlocks it at E**, which makes
the chip draggable -- it does NOT place the module; the player still chooses
where it goes. The ladder runs from there.

A run begins with **COMMAND alone**, owned at E, with the starting crew member
stationed at it.

**Costs are RAW materials, never refined** (Mac). That keeps a clean split:
refined feeds the weapon forge, raw feeds the ship -- so the blade stays the
prestige sink (a full +15 is ~300 raw, against ~73 for a module's whole climb).

| step | cost |
| --- | --- |
| **E (unlock)** | 8x Mat-2 |
| D | 10x Mat-2 |
| C | 15x Mat-2 |
| B | 12x Iso-14 |
| A | 12x Fo-26 |
| S | 12x Dex-38 |
| S+ | 12x Mint-50 |

Ten modules fully climbed is ~730 raw: a campaign, not a checklist.

---

## Stages

- **S1 SHIPPED 2026-07-24 -- the ledger and the cost.** The vessel carries
  `ship.unlocks` (which types it owns, and at what grade) as the source of
  truth; a placed module wears whatever its entry buys. `MODULE_UPGRADE_COST`,
  `nextUpgradeCost`, `isUnlocked`, `unlockedGrade` and `hydrateUnlocks` live in
  `moduleEffects`. `startingShip()` is COMMAND alone. The panel's
  `upgradeType` is the ONE door: it prices the next step, spends the raw from
  the hold, writes the ledger, and refuses whole on a short hold -- taking
  nothing. Drag is gated on unlocked. Legacy saves rebuild the ledger from
  whatever is already placed, so no built module is ever stranded behind a
  lock it could not pay for. `upgradeModule` (the free-upgrade primitive from
  Grade Arc S5, superseded) retired, its climb-and-cap law re-anchored onto
  `nextUpgradeCost`. Six suites re-anchored to the COMMAND-only start. Gate
  `module-unlock.test.mjs` 10 assertions, red-proven. 110/110.

  **A break that could not break, recorded.** Severing the locked branch of
  `nextUpgradeCost` left the gate GREEN: `LADDER.indexOf(null)` is -1, so the
  fallthrough lands on `LADDER[0]` and happens to be right. A coincidence, not
  a contract -- the branch is now commented as deliberate so nobody
  "simplifies" it into fragility, and the law was proven with a break that
  actually changes behaviour.

- **S2 -- the new-game seed.** One RANDOM crew member on a new game, stationed
  at COMMAND from the start.
- **S3 -- the chip surface.** Grade top-left; the chip icon shows the REAL
  module visual rather than a glyph; double-tap opens an information popup.
