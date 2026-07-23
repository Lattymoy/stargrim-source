# Morph swap: the starter, and the claim confirmation (2026-07-23)

Captured off the real `SurfaceScene` via `test-harness/surface-scene.html`, which
boots it against a real `createGameState`. **Open these yourself** -- the numbers
below are measured, but the judgement is Mac's.

## claim-modal-mobile.png / claim-modal-desktop.png

The full-roster claim confirmation, armed through `_openWreckConfirm` exactly as
`_actOnWreck` arms it, forfeiting the longest generated name in the pool.

Measured against `measureText`, ink widths matched the font metrics exactly:

| | title | subtitle | inner panel |
|---|---|---|---|
| desktop 900x700 | scale 3, 225px | scale 2, **250px** | 258px |
| mobile 390x844 | scale 2, 150px | scale 1, **125px** | 258px |

Nothing overflows at either scale. **The subtitle fit loop never engages** --
even `LOSE MK-88 JUGGERNAUT` clears the panel by 8px on its own. The guard is
dormant and correct; it earns its place against the next name, not this one.

## machine-starter.png / machine-rolled-mk88.png

The same ground, same camera, same mount path (`enterFoundMorph` in `buggy`
form): the authored STARTER, then a rolled `MK-88 JUGGERNAUT`. `machine-starter-
vs-rolled-5x.png` is the two side by side at 5x, starter on the left.

The starter renders through `buildRover` (the authored hero, 698 faces) because
its spec carries no buggy geometry; the rolled one renders through
`buildProcBuggy`. That routing is what [[Critical Rules]] § "the dims-less spec"
records, and it is gated.

## What was NOT verified by eye

The image viewer used during capture would not display these composites, so the
modal and machine checks above are **measurement against font metrics and pixel
diffs, not a look**. The foe palette in `../foe-figures/` WAS looked at directly.
If any of this is wrong, it will be wrong in a way measurement cannot see -- the
same way the foe palette measured fine and rendered grey.

## departure-*.png (S4b, 2026-07-23)

The machine the player leaves on a free-slot swap extracting ITSELF: flight form,
the player's own exit-ascent curve (`EXIT_DUR` 2.6s, smootherstep to
`ARRIVAL_SPEED`, climb to `ARRIVAL_ALT`), despawn off the right edge. Frames at
+0s (parked), +0.4s (liftoff), +1.8s (climbing, up and right), +2.7s (gone --
23px of ambient residue). `swap-mid.png` is the real sequence: launch then
`enterFoundMorph` into the new machine in one action.

**The first build froze mid-air.** The step lived in `updateMorph`, below its
on-foot early-return -- and the player is ALWAYS on foot when a claim launches
one, so stepping out of the new machine froze the old one where it hung. Caught
by this playtest (four frames, zero movement), root-fixed by moving the step to
the render pass on `V.dtReal` -- the combat overlays' own answer to the same
problem -- and the freeze class is now a gate assertion.

## forfeit-wreck.png (2026-07-23)

Mac: the forfeited machine "should stay put, like all the other wreckages." A
full-roster CONFIRM now leaves a FUNCTIONAL dynamic wreck at the park, carrying
the machine's own spec (a forfeited STARTER has no seed to reroll it from), and
claimable again at the same price as any other find -- the machine you are now
driving. In this harness frame the new machine and the wreck overlap because the
swap happened in place; in play they separate the moment you drive off. Probed
live: `dyn1 FUNCTIONAL` in the same `wrecksNear` list as the procedural sites,
persisting across frames, and the dims-less starter hull rendered with ZERO page
errors -- the `buildProcBuggy` throw class routed to the authored builder.
