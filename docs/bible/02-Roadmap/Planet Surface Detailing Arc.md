# Planet Surface Detailing Arc

**Status:** ACTIVE (opened 2026-06-07). Two worlds LOCKED: LUNAR + BARREN. LUNAR shipped: crater bowls + bowl ambient occlusion + the occasional massive crater + a drop-launch off steep rims. Surface-scatter boulders were tried then removed (Mac: no debris). General rover-rendering systems shipped alongside (depth occlusion w/ bilinear anti-pop crest, raycast headlights, beam-lit dust).

The companion arc to the [[Surface Traversal Polish Arc]] (now complete). Where the polish
arc made the rover traversal feel and read well in general, this arc gives each world its
own bespoke surface character: the features that make LUNAR read as the moon, BARREN as a
dune sea, ICE as a fractured shelf, and so on. Built one world (and one feature) at a time,
designed with Mac, his eye locking each before the next, mirroring the Celestial Bodies
cadence.

## Principle

Features are carved into the ONE height field (`elevAt`) wherever they should affect driving,
so they shade, cast shadow, and drive from a single source of truth -- never a render-only
overlay that the physics does not see. Each world's feature set is gated by its `feature`
tag (or planet index) so a world only pays for its own detail. Perf is part of the feature:
every field added to `elevAt` is hot (walk + slope normal + shadow march all call it), so
each gets a cheap hash, a tight reach bound, and an edge-conditional cell scan.

## Per-world plan (designed + locked one at a time)

- **LUNAR (craters)** -- impact craters: bowls with raised rims. SHIPPED `1d171a6`.
  Detailed further: **crater-bowl ambient occlusion** (`6fd8727`, bowl interiors darken
  toward their floors so craters read as deep, not just slope-shaded), the **occasional
  massive crater** (`0debdc8`, a separate coarse grid of giant bowls, see below), and a
  **drop-launch** (`0debdc8`, the rover arcs off a steep crater lip at speed instead of
  snapping down the wall). Surface-scatter boulders were tried (`24d86f8`) then removed at
  Mac's call (`8c29a74`) -- no debris. Remaining candidates: ejecta rays, regolith fines.
  Crater look awaiting Mac's on-device lock (density/depth/rim).
- **BARREN (peaks)** -- **LOCKED** (Mac, on device, 2026-06-07). Composed landscape, not stacked
  noise: flat lands are the default connective ground; a very-low-freq region field places big
  features spaced out with flatland between; within a feature zone a type field makes it EITHER a
  mountain range OR a deep pit (never both, mid band = flatland buffer); smoothstep masks so
  flatland rises into a range / drops into a pit; pits use a sqrt profile (steep walls, flat cavern
  floor) with a ridged bridge field keeping narrow flatland-height LAND BRIDGES across them. Surface
  reads as rock vs dust by slope, with height-banded sedimentary strata on cliff faces, and a
  mid-scale broken-ground layer so the whole surface is rugged (not bare flats). Shipped across
  `1bd0b73` (recompose), `cb4e45f` (rock/dust), `d1537dc` (strata), `98caeab` (broken-ground detail).
  Dials if ever revisited: `PEAK_H` 64, `PIT_D` 56, region/type/bridge thresholds, `ROCK_LO` 0.28,
  `BED` 0.12, broken-ground amplitudes.
- **ICE / METHANE ICE (ice)** -- pressure ridges, crevasses (narrow deep cuts), pancake
  fracture plates, sastrugi.
- **SCORCHED (lava)** -- cooled lava flows / pahoehoe ropes, basalt columns, fissure vents
  (tie to the existing ember system).
- **VERDANT (flora)** -- low vegetation mounds, water/mud hollows, eroded soil banks.
- **ALIEN (flora)** -- crystal spires, alien growths, unusual erosion -- the most bespoke.

## Locked decisions

- Crater field: integer-hash cell scatter, CCS 150, ~78% cell occupancy, R 20-50, parabolic
  bowl + exp rim ring at u~0.96, carved into `elevAt` gated by `craterAmt`. Params packed
  into one hash per cell; neighbour cells pulled in only within 40u of a cell edge.
- Crater-bowl AO: the walk's single `elevAt` is split into `baseElev` + `craterField`
  (+ `megaCraterField`) (same cost) to expose the crater contribution `cvEff`; bowls
  (`cvEff < 0`) darken by depth (floor ~0.62), rims (`cvEff > 0.6`) catch a faint highlight up
  to 1.06. No extra terrain sampling.
- Mega craters: a SECOND coarse grid `megaCraterField` (`MCCS=700`, ~18% occupancy, R 90-190,
  depth 16-40, rim 3-8), added to `elevAt` + the AO split, gated by `craterAmt`. Needs its own
  WIDE edge-conditional scan (`REACH 260`) because a giant bowl reaches far past a regular cell
  -- the tight 40u neighbour scan would clip it. Rare + far apart -> the occasional massive
  crater among the regular field.
- Drop-launch (vertical physics): grounded, the rover pins `buggy.z = gz` and eases `vz` toward
  the ground rise rate (`climb`); it launches on an upward crest (`vz > 16 && vz > climb+12`)
  OR off a steep drop (`climb < -30 && speed > 38`, clean separation, gravity arcs it in) so it
  ramps off a crater lip instead of snapping down the wall. The drop threshold is the feel dial.
- Surface scatter: TRIED (cell-hash sun-lit boulders) then REMOVED at Mac's call -- no debris on
  the surface. (`renderScatter` gone.) If revisited, gate density per world, not global.

## Rover rendering systems (general, shipped alongside this arc)

These are not per-world features but the rendering machinery the detailed surfaces lean on;
they emerged while building the LUNAR detail and apply on every world.

- **Height-based depth occlusion** (`a768c3d`). `renderTerrain` writes `depthBuf` (world relY)
  AND `heightBuf` (world z) per terrain pixel. `occluded(sx, sy, relY, baseH)` hides an element
  only where terrain is nearer (`depthBuf > relY+1.5`) AND higher than the element's base
  (`heightBuf > baseH + HOCC`, `HOCC=4`). `depthClipDraw(buf,...,relY,baseH)` blits the rover /
  its shadow, clearing each column from the crest of any nearer+higher terrain down. Used by the
  rover, shadow, dust, tracks, and lamp glows so the whole stack hides behind a rim together.
  Gating on world HEIGHT (not screen depth) is what separates real rims from gentle undulations
  -- the fix for the flicker/sinking chase (see Dashboard 2026-06-07). `depthClipDraw`'s crest
  is **bilinear** (`8c29a74`): the sub-row-interpolated crest is scanned once per terrain column,
  then horizontally lerped per buffer column, so the clip edge slides smoothly on both axes
  instead of snapping in 3px terrain cells -- the fix for popping on a crater's near (south) wall.
  Occlusion ONSET is a smoothstep ramp over a height band (`baseH+1.5 .. +11`, `4b293a5`) rather
  than a hard `+HOCC` gate, so it fades in with rim height instead of snapping at the rim/ground
  edge. The booster flame is occluded the same way (rendered to a buffer, additive
  `depthClipDraw`, keyed to `buggy.z`, `bc01543`).
- **Raycast headlights** (`091411e`, beam look `f5c1ee6`). The beam marches from the glacis
  lamps along their forward+down direction (`beamDown=0.14`, eased by clamped+damped chassis
  pitch) until `lampWorldH - dzSlope*d <= elevAt(ahead)` -- the hit distance is the throw
  `reach`, eased into the module-level `beamReach` for a smooth sweep, bounded by `MAXR`. So the
  beam loses range against a wall/uphill (pools on it), runs out downhill, and reaches further
  from height on a jump (`lampWorldH = z+3.5`). Drawn as a soft penumbra cone + brighter inner
  cone + a hot ground pool that lands where the beam hits and tightens when blocked.
- **Beam-lit dust** (`848b868`). A forward/lateral cone test on `beamReach` in the dust loop
  adds a warm additive glow to motes inside the throw -- brightest at the cone centre, near the
  rover, low to the ground.

## Performance

Profiled 2026-06-07: terrain rendering (the voxel walk) is ~90% of the frame (day ~28ms / night
~40ms headless; everything else -- rover, dust, occlusion, headlights -- combined ~4ms). The walk
calls `elevAt` (3-octave fbm + `craterField` + `megaCraterField`) several times per visible
column-step plus 3x in the sun-shadow march, so the master lever is terrain resolution `RS`
(cost ~1/RS^2). `RS` is now ADAPTIVE (`9d01d63`): pinned at the tuned baseline `RS_BASE=3` on
capable hardware, stepping coarser (up to 5) only under sustained <~42fps and returning when there
is headroom -- graceful degradation for weak devices and future heavier surface load, look
unchanged on a device that holds 60. Controller: smoothed wall-clock interval (`dtEMA > 24` ->
coarsen) + smoothed non-vsync-capped `render()` cost (`renderEMA < 7` -> recover), wide dead band
+ 90-frame cooldown + 2s settle. Open opportunity (look-coupled, needs an eyes-on pass): night
terrain is heavier than day because the sun-shadow march runs with the sun below the horizon,
where it also darkens the night -- skipping it needs the night ambient retuned.

## Open / next

- Mac to lock the LUNAR look on device: crater size mix / depth / rim / density (CCS + the
  mega-crater grid), the bowl-AO depth, and the drop-launch feel (`climb < -30 && speed > 38`
  is the dial; the `HOCC=4` occlusion margin is another).
- Then: the next LUNAR detail (ejecta rays / regolith fines), or move to the next world
  (BARREN peaks). One at a time.
