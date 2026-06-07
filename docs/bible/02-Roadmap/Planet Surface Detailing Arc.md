# Planet Surface Detailing Arc

**Status:** ACTIVE (opened 2026-06-07). LUNAR shipped: crater bowls + bowl ambient occlusion + surface-scatter boulders. General rover-rendering systems shipped alongside (depth occlusion, raycast headlights, beam-lit dust).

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
  toward their floors so craters read as deep, not just slope-shaded) and **surface scatter**
  boulders (`24d86f8`, see below). Remaining candidates for this world: ejecta rays, regolith
  fines, sharper boulder variety. Crater look awaiting Mac's on-device lock (density/depth/rim).
- **BARREN (dunes)** -- wind-built dune ridges + ripples, lee-side steepening, the odd
  rock outcrop.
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
- Crater-bowl AO: the walk's single `elevAt` is split into `baseElev` + `craterField` (same
  cost) to expose the crater contribution `cvEff`; bowls (`cvEff < 0`) darken by depth (floor
  ~0.62), rims (`cvEff > 0.6`) catch a faint highlight up to 1.06. No extra terrain sampling.
- Surface scatter: cell-hash boulders (`RKS=17`, ~24% occupancy, size skewed small with the
  odd larger one), culled to a box around the camera (`cam.x +/-100`, `cam.y -150..+55`),
  occlusion-tested via `occluded()`, depth-sorted far->near; each = a dark base + sun-lit cap
  (ramp extremes, terminator toward the sun) + a soft directional cast shadow that fades at
  night. Currently GLOBAL (all worlds, tinted by the planet ramp); per-world density/style
  is a tuning candidate this arc can pick up. Drawn over tracks, under dust + the rover.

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
  -- the fix for the flicker/sinking chase (see Dashboard 2026-06-07).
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

## Open / next

- Mac to lock the LUNAR look on device: crater size mix / depth / rim / density (CCS), the
  bowl-AO depth, and the scatter density/size/colour (the `HOCC` occlusion margin is also a dial).
- Per-world scatter: gate density/style per planet (e.g. dense fields on BARREN/SCORCHED,
  sparse or none on icy/ocean worlds) rather than the current global default.
- Then: the next LUNAR detail (ejecta rays / fines), or move to the next world (BARREN dunes).
  One at a time.
