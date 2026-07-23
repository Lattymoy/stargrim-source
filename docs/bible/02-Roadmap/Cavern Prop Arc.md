# Cavern Prop Arc

**Status:** EXECUTING (opened 2026-07-23 at Mac's word: revisit the surface
cavern prop, started and never finished; "I want to see it first. It'll be a
replacement for the sinkhole"). Related: [[Surface Props]] ·
[[Props Removal Audit 2026-07-22]] · [[Cave System Audit 2026-07-22]].

---

## What was found (the unfinished state, on evidence)

`src/dungeon/cavernModels.js` survived the surface-props removal deliberately
(its header says "SAME RULES AS the retired propModels.js") and is COMPLETE:
six sculpted voxel formations — stalagmite, stalactite, column, rubble,
crystal, and **mouth**, the surface cave mouth (64×64×26, wide and shallow
for the oblique camera, overhang anchoring reasoned through the prune rules).
`tools/cavern-spritebake.mjs` is complete too, targeting
`public/foes/cavern.png` + a manifest merge. **Neither had ever run to
output, and nothing at runtime consumed any of it** — the models sat
finished and dark. That is the "never finished."

## S0 — first bake + the look review: SHIPPED 2026-07-23

The bake ran for the first time: `public/foes/cavern.png`, 536×3060, 36 rows
(6 kinds × 6 seed-variants) × 8 yaws = 288 indexed cells, origin (33,64).
The retired resolver was **recovered verbatim from history** (`a0581528^`)
into its new permanent home `src/space/formationPalette.js`
(paletteForVariant + resolveAtlas — the exact repaint the runtime will do),
and `tools/cavern-mouth-gallery.mjs` renders the MOUTH resolved against five
surface default variants (BARREN / LUNAR / ICE / SCORCHED / VERDANT) on each
world's own mid rock tone: six seeds at yaw 0 plus one seed's full 8-yaw
strip, published to `public/visual-changes/surface/cavern-mouth/`.

Verified by eye before handover: the mouth reads — raised sculpted rim, dark
descending void, biome-true rock, seeds varying the lip.

## Staging (S1+ gated on Mac's eye)

- **S1 — the mouth replaces the sinkhole.** Wire the baked sprite into the
  surface's mouth render (variant-resolved via formationPalette, cached per
  variant, depth-clipped like the wrecks); retire the procedural sinkhole
  draw. The cave-mouths gate and the surface golden adjudicate, with a
  deliberate documented re-baseline since the look changes.
- **S2 — the five interior kinds.** Placement rules (floor-growers,
  ceiling-hangers, columns, rubble, crystals as EMIT light sources) + the
  depth-correct blit in the cavern render.

Open on Mac's eye: the S0 gallery verdict (any sculpt/tuning changes before
wiring), and whether S2 rides immediately after S1.
