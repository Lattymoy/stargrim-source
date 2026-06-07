# Planet Surface Detailing Arc

**Status:** ACTIVE (opened 2026-06-07). First feature shipped: LUNAR crater bowls.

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

- **LUNAR (craters)** -- impact craters: bowls with raised rims. SHIPPED `1d171a6`. Next
  candidates for this world: scattered boulders (small sharp bumps the rover bonks over),
  ejecta rays, regolith fines. Lock the crater look first.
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

## Open / next

- Mac to lock the LUNAR crater look on device (size mix, depth, rim strength, density CCS).
- Then: boulders for LUNAR, or move to the next world. One at a time.
