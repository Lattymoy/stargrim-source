# The hangar interface (S6, 2026-07-23)

Mac's spec, verbatim intent: six slots in the interface, five locked at the
start; a true design of our first module; a crew member must be stationed to
access the hangar features.

Captured off the REAL ShipPanelController against a real createGameState via
`test-harness/hangar-panel.html`. Open these yourself.

1. **1-unmanned.png** -- the view open with NO crew stationed: all six rows
   visible (one filled, one OPEN under the pushed hangar's capacity, four
   LOCKED), the gate named out loud: CREW REQUIRED - STATION A CREW MEMBER HERE.
   Taps refuse with the error tone.
2. **2-crewed.png** -- a crew member placed at the hangar (the existing
   drag-to-station flow): BAY CREW ON STATION, names brighten, taps live.
3. **3-equipped.png** -- slot 0 tapped: EQUIPPED moves to MORPHER. `equip()`'s
   first caller. Takes effect on the next surface entry through
   hydratePlayerMorph.

Measured: the unmanned->crewed transition re-tints the whole slot column
(48,834px, y 121-645); crewed->equipped touches exactly the first two slot rows
(47,522px, y 142-305 -- the tag and highlight moving). Zero page errors across
the three states. The playtest also caught a REAL first-frame crash in the
harness rig: a stub cfg fed consoleLayout NaN and createLinearGradient threw --
the real DEFAULT_CFG shape is required.

Look dials, unlocked: row chrome alphas, the LOCKED dimming (0.42), the gate
line wording.
