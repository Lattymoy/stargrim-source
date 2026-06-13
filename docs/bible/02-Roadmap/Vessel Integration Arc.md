# Vessel Integration Arc

**Status:** STEPS 1-5 SHIPPED + AUDITED (2026-06-12). LAND (vessel→surface descent) deferred at Mac's call. The authored mothership
(`src/vessel/vessel.js`, extracted from the vessel editor) becomes **the player
object inside a solar system**, replacing the pixel-sprite free-flight layer.
This is the system tier of Pillar 2 made flesh: _locked traversal, never
free-form_.

## The directive (canon, Mac 2026-06-12)

1. **The vessel is the new main player object within the solar system.** No
   more pixel-sprite flying — the free-flight ship (thumbsticks, throttle) is
   dead inside systems.
2. **Every system visited starts with the vessel orbiting the main star.**
3. **Stargates are no more** — removed from the generator, the celestial
   renderers, the schematic, and every map surface.
4. **Selecting a body auto-navigates and auto-orbits.** No free flight: the
   transit is an authored sequence, arrival locks into orbit of the target.
5. **The view is the only manual control:** slight zoom in/out and rotation.
6. **Leaving a solar system is a WARP from the vessel** (a vessel action — the
   gate's travel role moves onto the ship), returning to the map tier.

## What this replaces / keeps

- `FlightScene` (2,330 lines: free flight, throttle, thumbsticks, the stargate
  warp sequence) is **unbooted, not deleted** — the same deactivation pattern
  as the starfarer entry. The `'flight'` registry key now mounts the new
  `VesselScene`, so the map's existing `{to:'flight', effect:'warp'}` handoff
  and the surface's return path keep working unchanged.
- Stargates are **removed for real** (Mac: "should be removed"): the system
  generator stops emitting one, the schematic/star-map stop laying one out,
  `celestial/stargate.js` goes, and the suites asserting it are updated.
- The Runtime's `effect:'warp'` galaxy-expand transition is generic and
  survives — the vessel's warp-out reuses it.
- LAND keeps the shipped contract: `{to:'surface', location, effect:'fade'}`
  with the body carried in the location (gameState `enterBody` helpers).

## The scene (src/vessel/vesselScene.js)

- **enter:** build the system from the location's seed (`systemGenerator`),
  anchor the vessel **in orbit of the star**, camera at the framing default.
- **update:** advance orbits (`computeOrbits`), drive the transit state
  machine (below), ease the camera.
- **render:** backdrop → bodies (existing celestial renderers) → the vessel
  via `renderVesselInto` (z-buffered, plumes driven by transit burn) → UI
  (body labels, the contextual LAND, WARP).
- **input:** drag = rotate the view; pinch/wheel = zoom within a **narrow
  clamped band** (Mac: "slightly"); tap a body = select → auto-navigate.
- **transitions:** LAND (orbiting a landable body) → surface; WARP → map with
  the galaxy-expand.

## The transit state machine (src/vessel/transit.js — pure, harnessed)

`ORBIT(anchor) → DEPART(burn ramps) → CRUISE(eased path, plume sustained) →
ARRIVE(brake flip, burn falls) → ORBIT(target)`. Position is an authored
curve from the departure orbit point to the target's _predicted_ orbit point;
duration scales with distance (clamped to a mobile-honest band). The module is
pure (state in, state out) so the harness can prove: star-orbit on entry,
selection always converges to target orbit, no NaN across the sweep, burn
envelope correct per phase, re-selection mid-transit re-targets cleanly.

## Sequencing (each step ships verified)

1. ✅ Design lock (this doc).
2. ✅ Stargate removal — generator / renderers / schematic / scale / palette /
   suites. Self-contained, harness-proven (0 stargates across 200 seeds).
3. ✅ `transit.js` + its harness (the pure core; 17 assertions).
4. ✅ `VesselScene` + registration swap (`flight` key; FlightScene unbooted, preserved).
5. ✅ Full driven audit + Dashboard entry + gallery. (LAND→surface deferred.)

## As built (steps 4-5, 2026-06-12)

`src/space/vesselScene.js` — mounted under the runtime `flight` key. A top-down
orbital camera (the schematic/map pattern, NOT the retired first-person flight
projection): translate by the camera centre, scale by zoom, squash Y by a view
pitch, spin the plane by the view rotation. The camera eases to follow the
vessel while keeping the system framed.

- **Entry:** `enter()` builds the system from the location seed, computes the
  opening orbit frame, and parks the vessel on the star's ring. (Computing the
  frame in `enter` — before the first `update` — is load-bearing: the runtime
  can `render` a freshly-mounted scene first, and an audit caught the crash.)
- **Bodies:** real `renderBody` sprites, far→near, star-lit discs, the shared
  render canvas blitted immediately per body.
- **Vessel:** z-buffered via `renderVesselInto`; on-screen scale 0.17 so it
  reads as a ship beside the star (not overlapping); the plume follows the
  transit burn envelope.
- **Input:** tap a body → `selectTarget` (auto-navigate + auto-orbit); drag →
  rotate the view; wheel/pinch → slight zoom clamped to fit × [0.82, 1.6].
  Two runtime plumbing facts handled: `pointerUp` carries no coords (last
  pointer position is tracked) and dpr arrives via `setSceneDpr`.
- **WARP** → `{to:'map', effect:'warp'}` (the gate's old role).

**Audit:** real runtime round-trip (schematic→vessel→select→arrive→warp→map),
~52fps, zero errors; transit stress 120 seeds × 636 transits × 636 mid-flight
retargets, zero NaN, worst ring-park error 9.2e-14. Gallery:
`public/visual-changes/vessel-integration/`.

**Open follow-ups (Mac's eye / later arcs):** the star-orbit ring sits at the
star's own radius so the parked vessel rides its edge (parking distance is one
dial); vessel feature legibility at 0.17; and LAND (the deferred vessel→surface
descent).
