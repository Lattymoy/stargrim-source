# Cavern Prop Arc

**Status:** COMPLETE (S2d shipped 2026-07-24; opened 2026-07-23 at Mac's word: revisit the surface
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

## S1 — the mouth replaces the sinkhole, with proper shadows: SHIPPED 2026-07-23

Mac's verdict on the S0 sheets: "perfect... a replacement for the sinkhole,"
with proper shadows. **A joint landing across both sessions, in the shared
tree**: the S0 foundation (the bake, formationPalette, the gallery, the
gameplay-true void-scale mapping) came from this session; the runtime came
from the parallel one, and it is better than the draft it superseded —
load-time MEASUREMENT of the cell's void/rim (a re-sculpt re-tunes the
mapping with no code change), a day/night resolve pair crossfading with
SUN.day exactly as the old rubble's k-curve did, the PROPER SHADOW (a soft
sun-away multiply ellipse at the rim's outer radius seating the lip on the
ground), the procedural sinkhole kept verbatim as the cold-load fallback
(the extractor's own law: absent is worse than plain), and a parity-honesty
hook — the harness awaits atlas resolve before hashing, closing the blind
spot where every atlas sprite would have been captured mid-fetch as its
fallback.

Instruments grew with it: a MOUTH parity partition + baseline, a MOUTH perf
group (inside budget), and the cave-mouths gate repointed to the new laws
(56 asserts). One collision paid for the shared tree: this session's
duplicate loader draft briefly aliased the other's imports; caught by lint,
repaired to their shape. **Proof: full parity 21/21, 89/89 bare-exit,
check 0.** The in-situ shot lives beside the gallery.

## Pre-S2 — the crew-scale gallery: SHIPPED 2026-07-24

Mac's word: gallery first, and Mac asked whether the cave props were ever
integrated — they were not (verified against the tree: the five interior
kinds sit baked in cavern.png with no consumer). The gallery renders all
five, three seeds each at yaw 0, across BARREN / ICE / SCORCHED, resolved
exactly as the mouth resolves — and beside every cell stands a **crew figure
silhouette at true scale** (PIXEL = 1.0; the rig's native figure ~17 world
units), because the caverns are crew-only now and scale IS the judgment.
The reads off the sheet: the column (64u) dwarfs the figure nearly 4:1;
stalagmites run ~2.3× figure height; crystals ~1.7×; rubble is shin-height
scatter. `public/visual-changes/surface/cavern-formations/` +
tools/cavern-formations-gallery.mjs. S2 cuts on Mac's verdict.

### THE YARDSTICK WAS WRONG (2026-07-24) — the shrink was judged on bad information

The crew-scale gallery drew its silhouette at **17 world units**: the rig's
native SPRITE height. The cavern renders that same figure at
`PLAYER_HEIGHT_U = 33`. Every scale claim made to Mac off those sheets was
therefore ~2x too generous — the column read as "~4x the figure" when it was
1.94x, stalagmites "~2.3x" when they were 1.21x — and Mac's "maybe slightly
smaller" was decided against a person drawn at half true size.

Cured at the root: the tool now IMPORTS `PLAYER_HEIGHT_U` instead of carrying
a typed constant, so the yardstick cannot drift from the renderer again. The
true ratios, post-shrink: stalagmite **1.03x** the figure, stalactite 0.88x,
column **1.64x**, crystal 0.79x, rubble 0.42x. The formations are now
roughly person-sized and the column is under two people tall. Whether that is
the intent is Mac's call to re-make on corrected sheets; the pre-shrink set
(1.21x / 1.94x) is one revert away.

### The shrink pass (2026-07-24, Mac: "maybe slightly smaller")

The five grids down ~15% (the sculpts are normalized over w/h, so the
volumes shrank proportionally and the bake stays 1px = 1u — no fractional
blit downscale, the pixel-art law holds). The re-bake moved the shared
cell geometry (the column drove cellH 85→76, origin y 64→54) and **the
mouth's parity HELD 1/1 through it** — the S1 runtime's load-time
measurement design proving itself in anger. Both gallery tools became
manifest-driven (the bake owns the geometry; nothing hardcodes cells
again). New reads: column ~3.2× the figure, stalagmites ~2×, crystals
~1.5×, rubble ankle-height. cave-mouths 56/56.

## S2a — placement + terrain: SHIPPED 2026-07-24

Mac locked both design calls: **formations block movement**, and **crystals
are real light**. S2a answers the first.

**Placement derives from the heightfield, not a scatter.** The composite
already separates floor from wall in one continuous number, so one
multi-source BFS from the wall cells gives every floor cell its distance to
rock, and the five kinds read that band: stalactites and rubble at the wall
(edge 1), stalagmites on the drip line (2-4), crystals in the mid band AND
past the far half of the walk from the entry (glow belongs where the light
you came in by has gone), columns on open floor (edge 5+) where a landmark
reads and blocking bends the path into something worth walking. Pure and
seed-driven like `layoutFromSeed`: same cavern, same rock, every visit and
after every save, nothing stored.

**Blocking is a heightfield write, not a new collider.** `stampFormations`
raises hf to `WALK_T + 0.25` under the blockers' trunks, and it runs in the
seam between `resolveCavernEntry` and `buildDungeonNav` — so the navmesh,
player collision and every foe's pathing obey the rock from ONE write, none
of them having to learn a new shape. The raise is deliberately small rather
than ROCK, so the per-pixel shader does not paint a second stone pillar under
the sprite that is already drawing one. Blockers are refused from arenas (the
fight keeps its ground) and from the entry apron.

Gate: `cavern-formations.test.mjs`, 14 asserts against a REAL baked cavern —
and the first assert is the pool itself (252 formations, every kind present),
because a placement gate over an empty set is the "probes that measure
nothing" failure this codebase has burned twice. Proven red against two
distinct break classes: a neutered stamp, and the stamp moved after the
navmesh. 94/94 bare-exit.

## Staging (S2b, S2c)

### S2b — the formations draw: SHIPPED 2026-07-24

Three facts, all measured rather than assumed, and each one would have been a
wrong guess:

1. **The atlas was already loaded.** `cavern-spritebake` writes
   `factions.cavern` into the SAME manifest the foe bake writes, and
   `loadFoeAtlas` walks every role in it -- so `SPRITES.img.cavern` lands for
   free. A second loader would have re-fetched a file already in memory.
2. **The bake is in this camera's own projection.** `DEPTH_K = 0.6` and
   `HEIGHT_K = 0.86` are `T_CT` and `T_HS` exactly: the sprite already carries
   the cavern's tilt and needs a UNIFORM scale, never a second
   foreshortening. Both facts are now gated (see the tilt drift guard).
3. **The scale calibrates to the FIGURE, not to ZV.** The terrain's world
   scale is ZV, but the crew figure is deliberately blitted at PIX ("the
   surface's size", Mac 2026-07-19) and does not obey ZV. Formations stand
   next to figures and every scale judgement Mac has made is figure-relative,
   so `calibrateToFigure()` renders one figure, measures its ink, and derives
   screen-px-per-world-unit from its declared `PLAYER_HEIGHT_U`. **No typed
   constant** -- that is exactly what caused the yardstick error the same day.

`formationPalette` gained a second door: cavern biomes carry PARSED rgb and a
nullable tint, so `paletteForRGB` is the law's RGB entry and
`paletteForVariant` parses and delegates (MOUTH parity held, proving the
surface's output is unchanged). A 'rock' cavern has no tint, so its crystals
take the ramp's lightest stop as their accent: pale mineral glow, which is
what calcite looks like. Underground has no sun, so the resolve dims every
slot to 0.62 EXCEPT the EMIT band, which makes its own light.

### S2d — one painter's list, and a darker cave: SHIPPED 2026-07-24 (ARC COMPLETE)

**The depth gap is closed.** The cavern had no depth sort at all: foes drew in
array order, the player drew last and always on top. S2b's player-split was an
honest half-measure; this is the whole one. `cavernBodies` split into
`drawGround` (telegraphs and beams -- decals that lie ON the floor),
`jobs()` (every unphased foe as a depth-sortable job) and `drawShots`
(volleys, which read as tracers over the scene), with `draw()` preserved
exactly so nothing else had to change. The scene now merges rock + foes +
player into ONE list sorted by world y. A crew member can stand behind a
column and be occluded by it; a foe can walk in front of the same column and
paint over it.

**A darker cave (Mac: "I want to make dungeons feel darker").** `CAVE_DARK =
0.66` scales the AMBIENT term only -- the lambert off the rock's own shape --
and deliberately not the material layer or the crystals. Dimming what is lit
from outside while leaving what makes its own light is the whole difference
between a dark cave and a grey one: lava veins still burn, crystals still
pool, and the rock between them goes properly black. Unlit rock now tops out
at band 5.3 of 8 while a crystal core still reaches 8, so `LIGHT_BANDS` rose
to 3.4 to carry that contrast. **At CAVE_DARK = 1.0 the cave is exactly what
it was**, so the look is one number to tune or revert. No committed pixel
baseline covers the cavern (frame-diff is a slice tool, not a golden), so
this is a look change judged by eye and recorded as such.

**The typechecker earned its place here.** Rock jobs carried `{y, kind,
draw}` and foe jobs `{y, draw}`, so the merged list had no single shape --
caught by `tsc` at the commit hook, not by any test. Cured by making the job
contract UNIFORM across all three sources rather than casting the difference
away: `{ y, kind, draw }`, with the player's job carrying `kind: 'player'`.

Two gates followed laws rather than spellings: foe-figures' phased-flicker
rule is now enforced at THREE gates instead of one `continue`, and the S2b
split assert became the merged-pass assert. 31 asserts total, proven red
with the sort removed. 96/96 bare-exit.

**Arc ledger:** the surface mouth replaced the sinkhole (S1); the five
interior kinds place from the heightfield, block movement, draw calibrated
to the figure, and light the rock (S2a-S2d). Every landing byte- or
law-gated; two of my own wrong claims caught and corrected in the doc rather
than left standing.

**Superseded note:** the merged depth pass. Foes remain approximate
against rock (the player is correct). That is the last honesty gap in the
arc.

**The draw is honest about the renderer it lives in.** There is no
depth-sorted sprite pass here, so rather than pretend, the rock splits by
world y about the PLAYER -- the one body the camera is about -- and walking
behind a column occludes you. Foes remain approximate against rock until a
merged pass lands (S2c).

Gate: 21 asserts, seven of them the render contract, including **the tilt
drift guard** (bake constants vs camera constants -- proven red by moving
HEIGHT_K), the uniform-scale law, the no-second-loader law, and the
delegation law. 94/94 bare-exit.

- **S2b (superseded by the above) — CORRECTION (2026-07-24)** — an earlier
  line here said formations would join "cavernBodies' existing sorted draw."
  Verified against the code: **no depth sort exists anywhere in the cavern
  render.** `cavernScene` draws terrain → arena → foes (array order) →
  player (always last), and nothing sorts by world y. There is nothing to
  join, so S2b must either introduce a sorted sprite pass across formations +
  foes + player, or accept figures always drawing over rock. That is a design
  fork for Mac, not an implementation detail.
### S2c — the crystals are real light: SHIPPED 2026-07-24

Mac's design lock, honoured literally: the crystals light the rock, they are
not bright sprites.

**The light is baked, not walked.** The shading runs per PIXEL and a cavern
carries ~25 crystals, so asking every pixel to visit every crystal was never
affordable. The light bakes ONCE onto the composite's own grid
(`buildCrystalLight`) and `field.lightAt` samples it bilinearly -- the exact
shape `hfAt` already has, for exactly the same reason. Squared falloff over
`LIGHT_R = 72` world units, summed and clamped, so overlapping crystals pool
without blowing out. No occlusion term: shadow casting is a different order
of work, and the radius is short enough that bleed into a neighbouring space
stays rare.

**It enters the ONE luminance sum.** `bandF += lightAt(wx, wy) * LIGHT_BANDS`
lands beside the material layer, BEFORE the single cel snap -- so a lit pool
falls on the ramp's own steps instead of floating above them the way a
blended overlay would. Authored directly in 9-band units, so it deliberately
does NOT take `BAND_SCALE` (which exists to rescale TEX deltas tuned against
a 5-band ramp). A cavern with no crystals bakes an all-zero field and the
term costs one multiply.

Gate: eight more asserts (29 total), **the light field's reality asserted
first** -- lit cell count and peak, not merely "a function returned" --
plus the no-crystals-is-dark case, the clamp, the falloff bound, the
bilinear sampler, and three source ties. Proven red against two distinct
breaks: the term removed from the shader, and the bake neutered. 95/95.

- **S2c (superseded) — crystals as real light**: the term enters `bandF` in
  `cavernSurface`, the single luminance sum where everything that changes
  brightness is added in band units BEFORE the one cel snap.

## Staging (superseded)

- **S1 — the mouth replaces the sinkhole.** Wire the baked sprite into the
  surface's mouth render (variant-resolved via formationPalette, cached per
  variant, depth-clipped like the wrecks); retire the procedural sinkhole
  draw. The cave-mouths gate and the surface golden adjudicate, with a
  deliberate documented re-baseline since the look changes.
- **S2 — the five interior kinds.** Placement rules (floor-growers,
  ceiling-hangers, columns, rubble, crystals as EMIT light sources) + the
  depth-correct blit in the cavern render.

Open on Mac's eye: whether S2 (the five interior kinds) rides now.
