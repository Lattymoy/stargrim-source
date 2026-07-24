# Cockpit bay icons, third pass (2026-07-23)

Mac: two prior passes disliked. Order left to right: FACTIONS, CARGO, SHIP,
DISCOVERIES. `0-previous-8x.png` is the pass being replaced; `1-new-8x.png`
the new set at 8x; the in-situ shots are the live bar at both profiles.

**The design rule this pass follows: detail is RECESS, never texture.** Dim
pixels live INSIDE a bright mass (carved straps, a carved lid seam, a recessed
canopy, a recessed core) instead of alternating tone cell by cell. Stated
honestly: a horizontal-transition metric does NOT separate the two sets (old
factions measures 38, new measures 50 -- long border rails score calm even
when they read as clutter), so there is no number here pretending to prove the
look. The claim is the design rule and the shapes; the proof is your eye on
these PNGs. Same 14x10 contract, same two-tone amber, no layout changes.

- FACTIONS: two swallowtail standards, full height, empty centre field.
- CARGO: solid crate, two carved straps, one carved seam, feet.
- SHIP: slim dart, recessed canopy, swept wings, side pods, twin exhausts.
- DISCOVERIES: a compass rose -- discovery as navigation, not a magnifier.

The grids are data (`ICON_PIXELS`); any glyph Mac dislikes is a ten-line swap.
Authored blind: the image viewer failed on these captures, so the craft is
pixel-disciplined and measured, and the look call is entirely Mac's.

## DECISION 2026-07-23: naming restored (Mac)

Three icon passes declined; the bar paints bay NAMES again in the pre-icon
style (`4-` / `5-naming-restored-*.png`). The pixel grids are deleted; the bay
MODEL -- ids, deferred contracts, the MENU medallion dispatch that embark rides
-- is untouched and gated in `cockpit-bays`.
