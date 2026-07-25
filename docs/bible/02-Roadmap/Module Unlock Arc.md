# Module Unlock Arc

**Status:** COMPLETE (2026-07-24, S1-S3). All of it is Mac's brief.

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

- **S2 SHIPPED 2026-07-24 -- the starting crew.** `createGameState` seeds ONE
  random crew member through `rollStarterCandidates`, so THE E START's floor
  applies to them and their weapon exactly as to any starter; they are the
  active pilot and are **stationed at COMMAND** from the first frame, which
  the ship panel picks up without being told (the record owns its seat).
  Four suites re-anchored off the old empty-roster assumption. Gate at 14
  assertions, red-proven twice. 110/110.

  **A DESIGN PROPERTY worth knowing, found here:** `settlePayroll` is a pure
  slice transform -- every PAID record is replaced by a shallow clone and the
  caller assigns the new array back -- so **record identity is not stable
  across a travel tick**. Nothing in the tree is broken by it (the ship panel
  looks records up by id every frame, and `seat` copies through the clone),
  but any future code that caches a record REFERENCE across travel will read a
  stale object. Hold the id, never the object. Flagged for Mac rather than
  changed: making the payroll mutate in place would trade the module's purity
  for identity stability, and that is his call, not a silent refactor.
- **STARGAZE RETIRED 2026-07-24 (Mac: "Stargaze is old. Remove").** The
  new-game "pick your starter from three" screen is gone -- `stargazeScene.js`
  deleted, its registration and import removed, and three stale comments that
  still described it corrected. It was already UNREACHABLE: registered on the
  runtime but never the target of a `goto`, since the runtime opens on 'map'
  or 'flight'. A run's starter is the seeded random crew member (S2).
  Casualty, parked not deleted: `src/starfarer/appearance.js` was stargaze's
  only consumer. It is a designed display helper (a deterministic crew-rig
  palette per starfarer seed) and the unification just made it newly
  meaningful -- a panel figure IS a person now, so it ought to LOOK like one.
  **DELETED 2026-07-24 on Mac's word** -- along with its orphans verdict, its
  barrel export and a stale comment that still described the portrait as
  coming from it. It is in git history if crew appearance is ever wanted.

- **S3 SHIPPED 2026-07-24 -- the chip surface. THE ARC IS COMPLETE.** Each
  chip now draws the REAL room interior through `drawRoomInterior` -- the same
  renderer the ship grid uses -- so a chip looks like the thing it builds
  instead of a letter. The GRADE sits top-left on its own plate so the room art
  cannot eat it; a LOCKED chip is drawn dark and unlit with its unlock price on
  the face. The painter is fed the ledger and the live price of every next step.
  **DOUBLE-TAP opens an information popup** (name, owned grade or LOCKED, the
  next step's cost, and whether the module is installed and manned); a single
  tap still buys, and the double-tap window is 0.32s. Any tap dismisses the
  popup, checked above even the tab toggle so it can never trap the player.
  Gate at 23 assertions. 110/110.

  **A REGRESSION I caused and caught, on the record.** The popup's draw call
  first landed BETWEEN an `if` and its `else`, hijacking the strip's branch --
  so the popup REPLACED the portrait strip instead of overlaying it, and the
  strip drew on the BUILD tab where the palette belongs. Fixed by making the
  popup a true overlay drawn last, and both halves are now gate-proven
  (the paint exists; the if/else pairing is intact), each red-proven.

  **And a third coarse probe caught.** The first double-tap leg called
  `openInfo` directly, so severing the double-tap DETECTION left it green. The
  leg now drives the real pointer path -- `_paletteChip`, the pending tap, the
  window -- by supplying the palette geometry the controller reads, plus a
  companion leg proving two taps FAR APART are two purchases rather than a
  popup. Same class as the S2 displacement pin and the S3 injured-render leg:
  an assertion that could not see the thing it guarded.

---

## Double-tap extended to the ship itself (Mac, 2026-07-24)

The gesture now works on PLACED modules on the grid, not just palette chips:
double-tap any module to see its card (grade or LOCKED, next cost, installed
and manned).

The awkward case is a module that already owns its tap. HANGAR and WORKSHOP
open their feature view on the FIRST tap, and once open that view owns every
tap -- so the second half of a double would be swallowed. Deferring the view
by the 0.32s window was the wrong trade: it would put a delay on the gesture
players use constantly to pay for one they use rarely. Instead the double is
caught ABOVE both views: the first tap opens the view with no delay at all,
and the second closes it again and shows the card. Structural pieces and
capacity-only modules, which have no view, simply show their card on the
second tap.

Gate at 32 assertions, both halves red-proven (the grid detection severed; the
feature view swallowing the second tap again). `hangar-panel`'s source
contract re-anchored, since the open now sits behind the double-tap check.
