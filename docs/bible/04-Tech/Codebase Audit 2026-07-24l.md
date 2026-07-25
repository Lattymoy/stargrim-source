# Codebase Audit 2026-07-24l — "Double Tap Isn't Working For Anything"

**Status:** RECORD (2026-07-24). **Scope:** Mac's live bug report against the
[[Codex Arc]] S1 and the double-tap gesture wherever it is wired, plus the
audit of S1 he asked for. Follows [[Codebase Audit 2026-07-24k]].

---

## 1. THE BUG, and why every gate was green

**The window was too tight for a hand.** `DOUBLE_TAP_S` was 0.32s. An
end-to-end sweep of the REAL cockpit HUD -- render, hit rects, pointer
dispatch -- measured the boundary directly:

| gap between taps | result |
| --- | --- |
| 150ms | opens |
| 250ms | opens |
| **350ms** | **nothing** |
| **450ms** | **nothing** |

A natural double-tap runs 300-500ms, so most real attempts fell outside the
window and the gesture looked broken on every surface it was wired to --
palette chips, placed modules, and codex rows alike. Raised to **0.5s**, the
usual upper bound for double-tap recognition, which still leaves two
deliberate taps distinct (a 1s gap is proven to stay two taps).

**Why the suites missed it:** every gate drove the panels DIRECTLY and set
their own clocks, so they only ever tested the mechanism, never the human
cadence. Fixed by adding `hud-gestures-e2e.test.mjs`, which drives the real
HUD and pauses between taps the way a hand does. This is the same lesson as
audit k's named pattern, one level up: an assertion that cannot see the thing
it guards. Here the thing was the FEEL, and no controller-level test can see
feel.

## 2. Also found and fixed

1. **The HUD never forwarded `pointerUp` to the codex** -- my omission when
   wiring the panel. Harmless today (the codex resolves everything on the way
   down) but a live inconsistency. The codex now implements `pointerUp` as
   part of the panel family's shared interface rather than the HUD guarding
   defensively around a missing method; the TYPECHECK caught that guard for
   what it was.
2. **A time-dependent test, flaking under load.** Three `crew-unification`
   legs rendered the panel and read back its portraits -- and only passed
   because the open-ease had not progressed far enough to draw the crew
   layer. Drawing a SEATED figure needs `document.createElement('canvas')`,
   which Node has not got, so as soon as the suite count changed the timing
   and the legs painted further, they threw. Fixed properly: the legs assert
   what the CONTROLLER hands the painter (built before any pixel), the paint
   is allowed to stop where a DOM-less canvas must, and the reasoning is
   written at the helper. Verified stable across three solo runs and two full
   suite runs.

## 3. Hypotheses tested and DISPROVEN (recorded so they are not re-run)

- The cockpit bar swallowing panel taps: measured -- panel content ends at
  y=742, the bar begins at y=752. No overlap.
- The palette's 8px drag thresholds eating a tap: a tap does not travel 8px.
- `_press` blocking the panel dispatch: `_press` is only set for bay/PAN hits,
  so panel taps reach the panels.

## 4. Codex S1 audit

Clean. The entries derive from the live tables (proven by a leg that now
fails if a hardcoded string replaces the derived one), the accordion opens one
section at a time, a deferred section says so rather than being dead, and
CODEX is correctly no longer a deferred bay. 112/112.
