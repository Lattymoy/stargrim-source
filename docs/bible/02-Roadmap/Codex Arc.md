# Codex Arc

**Status:** IN PROGRESS (opened 2026-07-24). Mac's brief.

## The shape

The CODEX bay opens a drop-down of SECTIONS, more to be added. Each expands to
show its content; opening one collapses the others, so a phone-sized console
never scrolls two lists at once.

| section | state |
| --- | --- |
| TUTORIALS | deferred (Mac) |
| **MATERIALS** | **LIVE (S1)** |
| DISCOVERIES | deferred (Mac) |

A deferred section still gets a header and still opens -- it says plainly that
it is not written yet, rather than being invisible or dead to the touch.

**MATERIALS** lists the currency, the warp cores and every raw and refined
resource, each with its tile and the count held; **double-tap opens the full
entry**, including where the thing is found.

---

## The law this arc sets: the codex DERIVES, it does not restate

Every fact in an entry is read from the tables the simulation actually runs
on -- `MATERIAL_BY_TYPE` for where a material is found, `DEPOSIT_BAND` for how
much a deposit holds, `REFINE_TOP_TIER` and `REFINE_RATIO` for what refining
costs and which workshop can do it. Nothing is retyped into a lore table.

That is the whole point: a hand-written codex drifts the moment the world is
tuned, and then the game is lying to the player in its own help screen. Here,
retuning a deposit band or moving a material to a different body type updates
the codex in the same commit, because there is only one copy of the fact.

---

## Stages

- **S1 SHIPPED 2026-07-24 -- the shell and MATERIALS.**
  `src/inventory/codexEntries.js` (the derived entries),
  `src/ui/codexPanel.js` (the accordion + the entry card) and
  `src/ui/codexPanelController.js` (headless state and taps) are new. CODEX
  stops being a deferred bay: it now owns a live panel beside CARGO and SHIP,
  mutually exclusive with both. The gesture matches the ship panel's on
  purpose -- double-tap for detail, any tap dismisses. Gate
  `codex-materials.test.mjs` 13 assertions, red-proven. 111/111.

  **A coarse probe caught, the pattern audit k named.** The first
  "where to find it" leg only checked the line was non-empty -- a hardcoded
  `FOUND ON: everywhere` passed it green. It now asserts the DERIVED labels
  are the ones printed, and that the invented string is not.

  **Flagged, not invented:** the material tiles are drawn from the item's kind
  (the cargo panel's idiom), because no icon ART exists in the tree. When art
  lands the tile is the seam to swap.

- **S2+ -- the deferred sections**, on Mac's word: TUTORIALS and DISCOVERIES.

---

## The gesture bug (2026-07-24, Mac)

"Double tap to open the popup isn't working for anything." It was not the
codex: `DOUBLE_TAP_S` was 0.32s everywhere it was wired, and a measured sweep
of the real HUD showed 350ms and slower silently doing nothing while a natural
double-tap runs 300-500ms. Raised to 0.5s and covered by a new end-to-end
suite that drives the cockpit HUD and pauses between taps like a hand -- the
gates had all driven the panels directly with their own clocks, so they could
only ever test the mechanism, never the feel. Full write-up:
[[Codebase Audit 2026-07-24l]].
