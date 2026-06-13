# Vessel Integration Arc

**Status:** SHIPPED + AUDITED (2026-06-13), via two mid-arc pivots (take 1 → take 2 → take 3 — see the boxes below). LAND (vessel→surface descent) deferred at Mac's call. The authored mothership
(`src/vessel/vessel.js`, extracted from the vessel editor) becomes **the player
object inside a solar system**, replacing the pixel-sprite free-flight layer.
This is the system tier of Pillar 2 made flesh: _locked traversal, never
free-form_.

> **PIVOT (2026-06-12): take 1 → take 2.** Take 1 built a NEW top-down
> orbital-map scene (`vesselScene.js`) — the vessel circling the star on a
> 2D orrery, tap-to-select, the pure `transit.js` core driving an authored
> ORBIT→TRANSIT→ORBIT curve. Shipped + audited. But Mac's vision (Quasimorph
> as reference) was the **original first-person FlightScene perspective** with
> free flight _removed_, not a new top-down view. Take 2 reverted to
> FlightScene as the base: re-booted it under `flight`, stripped the joystick
>
> - throttle, made the existing autopilot the ONLY pilot (it now drives
>   throttle + auto-orbits on arrival), wired the schematic's TRAVEL to carry
>   the selected body, and swapped the placeholder ship for the authored
>   mothership (`renderVesselInto`). **`vesselScene.js` + `transit.js` are
>   retired** (kept in-tree, unimported; transit.js is a clean reusable core).
>   The sections below marked _(take 1)_ describe the retired orbital-map scene
>   and are kept as history; **the live scene is FlightScene** — see _As built
>   (take 2)_.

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

## The scene _(take 1 — RETIRED)_ (src/space/vesselScene.js)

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

## The transit state machine _(take 1 — RETIRED, kept reusable)_ (src/vessel/transit.js)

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

## As built (take 3 — LIVE, 2026-06-13)

> **PIVOT (2026-06-13): take 2 → take 3.** Take 2 stripped FlightScene down to
> an auto-only rear-chase view. Mac's full vision (Quasimorph reference, the
> HIS Magnum side-on at a moon): the ORIGINAL flight view, the 2D ship sprite
> replaced by the 3D vessel, **a free orbit camera you rotate/zoom around a
> vessel that keeps its own heading** (not rear-locked), the ship **always in
> orbit** of a body, **seamless** auto-traversal that **routes around** other
> bodies, and the ship **flying nose-first** along its travel. Take 3 is that.

The live in-system scene is **`src/space/flightScene.js`** — the original
forward-perspective flight scene restored from `d32de1e~1`, with the 3D vessel
and an orbit camera layered on. Everything below is current and verified.

**The 3D vessel replaces the 2D sprite.** `renderVesselInto` (from the vessel
editor, `src/vessel/vessel.js`) draws the authored mothership — real geometry
through a per-pixel z-buffer — into a reused full-screen buffer at the ship
anchor. `applyVesselPaint(seed)` gives a deterministic per-system livery. The
old procedural ship is kept as `drawProceduralShip` (combat/reference; no
longer the player craft). The renderer gained an optional `headingRad` that
rotates the MODEL about its own vertical before the view transform (rigid
in-world turn, applied to verts + normals) — the editor passes none, so it is
byte-identical there.

**The camera orbits the vessel, fully decoupled (`camAngle = viewYaw`,
ABSOLUTE).** Drag rotates the view (`viewYaw`) around the ship; wheel/pinch
zooms slightly (`viewZoom`, clamped). Camera movement does NOT move the ship —
the world + 1:1 background rotate around a vessel that holds its own heading.
The old joystick/swipe free-flight input is inert (never armed).

**Ship heading = direction of actual travel (one rule, every state).** Each
frame the heading is derived from the change in world position (velocity) and
eased toward it, so the nose always leads where the ship is moving — flying
straight at a target, or curving around a body in orbit. Computed AFTER the
collision push-out (using the final committed position) and ignoring large
single-frame shoves, so collisions can't spin the hull. Drawn as
`-shipHeading + orbitHeading + viewYaw`: the negate fixes world-vs-model
handedness (world atan2 is CW with screen-Y down, the model rotates CCW);
`orbitHeading` is a dial-by-eye offset on the **ROTATE slider** (default 3.14);
`+ viewYaw` keeps the camera decoupled.

**Always in orbit — and orbit means CIRCLING the body.** On spawn the vessel
sits in orbit of the star (never open space). Orbit mode captures the ring
radius then advances an orbit ANGLE over time (`ORBIT_ANG_SPEED = 0.05` rad/s,
a slow drift) and recomputes its position on the ring each frame, so the ship
genuinely circles the body (it used to park at a fixed offset — the long-
standing "not really orbiting" bug). `orbitBound = cr*1.4 + 5` (brought in
closer at Mac's call). Moons generate at `orbitRadius` 60–90 (was 22–36) so
they sit clear of their planet.

**Seamless travel that routes around obstacles.** Selecting a body on the
schematic (`closeMap`) departs the current orbit and arms the autopilot — no
separate AUTO press (always-orbit had blocked `toggleAutopilot`). The autopilot
drives throttle and auto-enters the destination's orbit on arrival; departure
and arrival headings ease (no abrupt swing). Autopilot travel is 5× the base
`MOVE_SCALE` so cross-system trips are brisk (~12s) while manual feel is
unchanged. **Smart traversal:** `autopilotSteerAngle` looks 240u ahead, keeps a
40u clearance margin, steers at 1.4 strength, and routes around the MOST
blocking body across all bodies in the corridor (not just the first) — so the
ship navigates around the star/planets/moons instead of plowing through and
getting shoved.

**Other:** screen shake removed; background panorama scrolls 1:1 with the
camera (parallax damping removed). **PERF (pre-existing solar-system cost):** a
per-body render cache (`bodyCache`) keyed by spec quantized to ~0.02 rad
rotation — each body re-renders only when its frame meaningfully changes,
reusing its canvas otherwise. Pixel-identical output, steady 60fps (was
re-rendering every body's procedural surface 60×/s). Cache cleared on system
change. **WARP** → map. LAND deferred.

**Audit (take 3, driven real runtime, 2026-06-13):** camera decouple holds
(HDG steady across a hard drag while the world sweeps); orbit circles the body
(bearing sweeps, radius constant); heading follows travel nose-first; seamless
select→fly→orbit-lock verified end to end; smart traversal held min ~136u
clearance from every body across a cross-system trip; 60fps; zero console
errors. test:fast green except the 2 pre-existing inventory-items fails (an
unrelated concurrent weapon-stat WIP). Take-1 galleries under
`public/visual-changes/vessel-integration/` are superseded (orbital map).

---

## As built _(take 2 — RETIRED, history)_

Take 2 stripped FlightScene to an auto-only rear-chase view: joystick/throttle
disabled, autopilot the only pilot, the schematic's TRAVEL carrying the body,
the mothership swapped in rear-3/4. Superseded by take 3 (orbit camera + the
circling orbit + velocity heading + smart traversal). Kept as the pivot record.

---

## As built _(take 1 — RETIRED, history)_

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
