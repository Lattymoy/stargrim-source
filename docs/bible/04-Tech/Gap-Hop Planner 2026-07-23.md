# Gap-Hop Planner 2026-07-23

**Status:** LIVE (2026-07-23). The closed-loop jump planner for surface gap and
hazard crossings, both ground forms.

Mac: "when attempting to jump/drive over rivers, craters, etc you dont
properly jump over and instead sink in. No guesswork. Take your time."

## The measurement

A faithful copy of the updateMorph integrator (grounded stick + vz ease,
crest/drop-off launches, the walker auto-jump, air gravity + landing-assist,
per-form ACCEL/MAX/FRIC, lava contact/drag) was driven over the real kernel:
three seed-fixed river crossings on the lava world, three approach angles
(0/35/55 degrees), a 28u runway so arrival speed is the tested speed, held
stick, rover at 45/70/100/140 and walker at 30/44/54.

**Original code: 36 of 63 runs sank.** The failure anatomy, from flight
traces rather than inference:

- The walker's auto-jump measured DEPTH to decide and then fired a fixed
  JUMP_V=30 open-loop. Angled crossings widen the effective gap; the arc came
  down in the lava by fractions of a unit (-0.1 to -1.7 measured).
- The rover never hopped at all. Its crest launch depends on the levee's
  slope shape priming vz above 16, and its drop-off launch clamps vz to ~0 --
  a flat throw off the lip, gravity's coin flip.
- One meander bend runs nearly parallel to the travel direction and UPHILL:
  ground at deck height 50u ahead was still river bed (riverLava 0.87 at gz
  +18.8). Height cannot identify safe ground.
- Firing while the approach still climbs re-grounds the machine one frame
  later (`z <= gz` lands an ASCENDING machine on rising ground) -- a stutter
  chain, not a jump.

## The fix: planGapHop (src/morph/drive.js)

Closed-loop, pure (ground + hazard are parameters), consulted by BOTH ground
forms every grounded frame at speed. Three lessons, each encoded:

1. **Hazard, not height.** "Landable" is a caller predicate; hazard ahead also
   TRIGGERS a hop even with no deep drop (uphill lava tongues). The live
   closure: lava band + molten pools via riverLava/lavaHeat aux on scorched
   worlds, and ANY water on temperate -- a hop must come down DRY. A deep-only
   water predicate let the planner target submerged shallow shelves out at
   sea; wading stays legal on the ground, but the flight lands on land. The
   planner keeps a `triggerHazard: false` mode (hazard guards landings only,
   dry ravines still trigger) for a caller whose hazard is an impassable wall;
   the surface no longer uses it -- see the traversal-wall law below.
2. **The run-up is part of the flight.** The impulse is RAISED until the
   whole parabola clears the march from launch to lip, with the demanded
   clearance RAMPING: a 0.05 skim before/at the edge (full margin 3u out
   divides by a tiny t and demands absurd vz), growing 0.35/u to the full
   2.5 margin. The validity march runs at HALF the 3u search step (a rise's
   last meter between search samples is where flight verification touched
   down), plus one probe just shy of the edge with 0.3 margin -- ramps rise
   INTO gaps here, so the run-up's supremum sits at the cliff's brink, and
   the extra margin also covers the live integrator's per-step Euler deficit
   against the continuous parabola.
3. **Refuse honestly.** `{vz,dist}` | `{blocked, hazard}` (something there,
   cannot clear -- and whether it bears hazard) | `null` (nothing to jump). A
   hop that cannot clear must not fire; mid-channel is strictly worse than
   the grounded crawl. `hopSeen` suppresses the blind crest/drop-off launches
   only for a planned hop or a HAZARD-bearing blocked gap -- an open-loop
   launch preempting the planned one was measured grazing into lava at -0.9,
   but a dry canyon beyond range keeps today's drop-off arc (landing low on
   safe ground is fine).

The lip predicate is the gap predicate: any safe ground less than `deep` (7)
below the deck is landable -- only the bed itself, and hazard, are not lips.
Caps: HOP_CAP_WALKER = 34, HOP_CAP_ROVER = 40 (under the grounded vz clamp of
44), both beside JUMP_V and both tunable. doJump(vz = JUMP_V) carries the
planned impulse.

Two laws landed after the first draft, both found by measuring:

4. **The traversal wall is for the GROUND.** blockX/blockY zeroed horizontal
   velocity at the deep-water/cave boundary with no air gate -- a hop over a
   water gap died at the shoreline MID-FLIGHT and dropped straight in, at any
   impulse. Both axes now carry `!buggy.air`: rolling machines still cannot
   enter deep water or the cave mouth; flight passes over, which is the whole
   point of the hop. This retired the `triggerHazard: tempAmt === 0` wiring
   (written when the wall stalled flights) -- every biome hops its gaps now,
   and at open sea the plan simply comes back blocked.
5. **The plan flies against what the machine lands on.** hopGround clamps the
   bed to WATER_FLOOR on temperate, the same clamp the landing check applies.
   Marching the raw bed let a parabola "clear" deep-water samples while
   descending below the SEA SURFACE -- the flight splashed on the waterline
   35u short of a legal dry bar it had targeted. With the clamped surface the
   validity march sees the sea, and a flight that would splash raises its
   need past the cap and refuses.

## After (all numbers re-measured on the shipping tree, seed-fixed worlds)

Rivers, same 63-run sweep: **12 sank -- every one an honest walker refusal**
(cap 34 cannot span 55-degree effective widths of ~100u; ballistic reach
~89u). The walker walks in grounded exactly as it sank before: no regression,
and the cap is Mac's dial. Every rover run clears, including vaulting OUT of
a lengthwise channel entry at speed.

Craters (6 real bowls including two shallow ~8.6/9.4u dishes and one wide
composite, 2 angles, both forms, 84 runs): **81 cleared, 3 roll-throughs
(shallow dish, no plan fires; grounded crossing as today), 0 planned-hop
failures.** Verdicts span-bounded to the target bowl -- an early matrix
counted a neighbouring crater 360u downrange against the wrong bowl.

Temperate (5 real water gaps, widths 45-54u, both forms, 35 runs with
verified-dry spawns): **0 in deep water; 15 crossed dry, 20 held at the
shoreline** where the far shore is not reachable dry land within ballistic
range -- the wall holds a machine the planner refuses to launch.

Gate: gap-hop.test.mjs, 14 assertions (synthetic width x speed sweeps flown
under the real air equations with refusals justified by flying the cap
itself; blocked verdicts dry and hot; hazard trigger + hazard-aware lip; both
rise branches -- shallow cleared strictly in flight, steep refused then
planned from the crest; a mid-gap spine only the validity march sees; a
real-kernel crossing landing on safe ground only; source ties for the
wiring, the suppression, the hazard closure, the landing-surface clamp, and
the air-gated wall). Seven break classes proven red on the shipping modules:
hazard gutted from the lip search, clearance ramp flattened, cap check
dropped, rover wiring removed, hopSeen suppression removed, wall air-gate
removed, landing-surface clamp dropped.

## Open dials for Mac

- HOP_CAP_WALKER 34 / HOP_CAP_ROVER 40: raise the walker's to clear
  steep-angle crossings, or accept the refusal.
- Rover planner threshold speed 26 (walker keeps its 22).
