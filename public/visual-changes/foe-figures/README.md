# Dungeon foes: billboards -> the NPC figure (2026-07-23)

`*-before.png` is the first cut of the figure swap; `*-after.png` is the palette
rebuilt to a legibility target. `zoom-*` are the same bodies at 8x, before on the
left.

## Why there was a second cut

The first palette tinted the player's own swatches toward each kind's hue,
normalising the hue to the swatch's luminance to protect the body's shading.
Reasoning said that kept the figure reading as a person. Rendering said otherwise:

| | husk body | flicker body | closest suit pair, all six kinds |
|---|---|---|---|
| first cut | `(96,94,90)` | `(97,98,100)` | **3** of 441 |
| rebuilt | `(154,146,129)` | `(135,155,161)` | **19** of 441 |

Rendered separation between the two bodies that can be isolated cleanly went from
4 to 38. The player's suit is near-black (`40,43,51`), so normalising a bright
amber to that value and mixing 30% of the way produces grey -- six archetypes you
are meant to name on sight were one dark shape, with hue surviving only across a
pixel or two of visor.

The suit is now built AT a target luminance FROM the hue, with the shading
rebuilt as ratios beneath it, so the value structure (suit > suitD > boot) still
holds and the body still shades like cloth.

**NOT LOCKED.** `SUIT_L`, `NEUTRAL_MIX`, `DARK_STEP` and `BOOT_STEP` in
`src/dungeon/foeFigures.js` are look dials and want Mac's eye. `husk` and `idol`
remain the closest pair at 19, which is inherent in the two hues themselves
(amber against pale gold), not in the maths.
