# The morph icon + tap-to-morph (2026-07-23)

Mac: "proper icons for this reflecting the morph design in bot form. With the
ability to morph by tapping a button."

Captured off the REAL CargoPanelController against a real createGameState via
`test-harness/cargo-panel.html`. Open these yourself; `icons-4up.png` is the
icon region at 4x across all four states.

1. **1-starter-bot.png** -- the MORPH slot live: the equipped machine's own
   name (MORPHER) and its procedural icon in BOT form, the default. The sub
   line teaches the tap: `BOT FORM - TAP TO MORPH`.
2. **2-starter-buggy.png / 3-starter-ship.png** -- the same machine after one
   and two taps: the ICON morphs through the forms. Measured: each cycle
   changes a compact ~150x86px region (867px, then 1164px) and nothing else.
3. **4-rolled-bot.png** -- MK-88 JUGGERNAUT equipped: the icon and the name
   both track the SPEC (1247px changed, covering the name row and the hull).

**Scope, stated plainly:** the cargo panel rides `scene.hud`, which only the
vessel scene sets -- there is no body here to re-form, so the tap morphs the
DISPLAY. A field morph-button would live on the surface HUD, which already
morphs on swipe; that is a separate call, recorded on the Dashboard.

The icon module (`src/ui/morphIcon.js`) is the FOURTH consumer of the dims-less
spec, proven at birth: the starter builds in all three forms, the buggy routes
on `body.buggy.family` to the authored builder. Cached per (spec, form); an
equip swap repaints by identity.

Look dials: heading 0.7 (three-quarter view), scale 0.82, sun 35, the icon's
right-alignment in the slot.
