# Vessel Integration Arc

**Status:** SHIPPED + AUDITED. In-system view is the **top-down `VesselScene`** as of the 2026-06-14 revert (take 1's scene, now matured — see _As built (top-down, LIVE)_ below). The arc went take 1 (top-down) → take 2 → take 3 (forward-perspective FlightScene) → **reverted to top-down** (the perspective view's vy-depth projection fought a long string of camera bugs). LAND (vessel→surface descent) deferred at Mac's call. The authored mothership
(`src/vessel/vessel.js`, extracted from the vessel editor) is **the player
object inside a solar system**, replacing the pixel-sprite free-flight layer.
This is the system tier of Pillar 2 made flesh: _locked traversal, never
free-form_. **FLEET (2026-06-20, extended 2026-07-19):** the mothership is now **four
selectable hulls** (freighter / destroyer / compact / dreadnought), picked at
random per save, with a fixed authored hull coat but seed-random booster trails
and per-hull boosters -- see _The fleet_ below.

> **PIVOT (2026-06-14): take 3 → back to top-down.** The forward-perspective
> FlightScene (take 3, "the vision") could not be made to read right: bodies
> shrank/grew/morphed when the camera rotated, the ship looked sideways during
> travel, planets you passed swung wildly across the screen, and orbit entry
> snapped — all rooted in the `vx/vy` depth projection (screen position + size
> keyed off depth-through-the-camera). Mac's call: revert to the **top-down
> VesselScene** we started with (take 1), which has no depth axis so none of
> those failure modes exist. The registration swapped back (`flight` key →
> `VesselScene`); FlightScene + SystemScene stay in-tree, retired. The top-down
> scene was then matured well past its take-1 state — see _As built (top-down,
> LIVE)_. The take-3 "As built" section below is kept as history.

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
>   and are kept as history; at this pivot the live scene became FlightScene —
>   **but note this was later reverted (2026-06-14): the live scene is again the
>   top-down VesselScene.** See _As built (top-down, LIVE)_ + the 2026-06-14
>   pivot box above.

## The directive (canon, Mac 2026-06-12)

1. **The vessel is the new main player object within the solar system.** No
   more pixel-sprite flying — the free-flight ship (thumbsticks, throttle) is
   dead inside systems.
2. **Every system visited starts with the vessel orbiting the main star.**
3. **Stargates are no more** — removed from the generator, the celestial
   renderers, the schematic, and every map surface.
4. **Selecting a body auto-navigates and auto-orbits.** No free flight: the
   transit is an authored sequence, arrival locks into orbit of the target.
5. **The view is the only manual control:** drag-to-pan (both view rotation AND
   zoom were later removed). A fixed world→screen scale; drag scrolls the system,
   clamped so it never scrolls fully out of view. The galaxy is reached from the
   map, not by zooming out here.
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
3. ✅ `transit.js` + its harness (the pure core; now 21 assertions — added
   star-avoidance + the orbit-insertion direction).
4. ✅ `VesselScene` + registration swap (`flight` key; FlightScene unbooted, preserved).
5. ✅ Full driven audit + Dashboard entry + gallery. (LAND→surface deferred.)
6. ✅ Maturation pass (2026-06-14): zoom removed → drag-to-pan; fixed
   zoom-scaled cosmetic body sizes (incl. stars); fixed static orbit bands; real
   asteroid textures; nose-first heading via `headingRad`; star-only path
   avoidance; seamless orbit insertion; close orbiting (`ORBIT_PAD` 1.05);
   unified desktop/mobile zoom. See _As built (top-down, LIVE)_.
7. ✅ Nav polish: silhouette-locked targeting reticle + separate nav route beam.

## As built (top-down, LIVE, 2026-06-14 — matured)

The live in-system scene is **`src/space/vesselScene.js`** — the top-down 2D
orbital view, reverted from the perspective FlightScene and then matured well
past its take-1 state over a long tuning session. Bodies are the real celestial
sprites (`renderBody`); the vessel is z-buffered (`renderVesselInto`); motion is
the pure `transit.js` core (ORBIT->TRANSIT->ORBIT, harnessed, 21 assertions).
The scene header carries the canonical summary.

**Projection.** Top-down: pan by camera centre, scale by zoom, squash Y
by a fixed view pitch (`CAM.PITCH` 0.62). **No view rotation.** Manual zoom was
later re-added as pinch/wheel zoom-**out** only: the framed scale is the zoom-IN
cap, and a pinch pulls back to a `CAM.ZOOM_OUT` floor (0.4, ~2.5x wider). Because
there is no depth axis, the perspective bugs that killed take 3 cannot occur.

**One fixed scale, unified across devices.** `_fitZoom()` returns a fixed
`BASE_ZOOM` (0.09); the opening scale is `BASE_ZOOM x START_ZOOM` (0.7), the
**same on desktop and mobile** (the earlier mobile-only zoom-out was folded into
one unified value so the layout reads identically and tunes once). There is no
screen-fit — a wide system genuinely reads wide and you drag to explore it.

**Drag-to-pan + pinch-zoom (the manual controls).** Drag scrolls the view:
`cam.panX/panY` is a world offset from the star, converted from the drag delta
(screen->world, grab-the-map direction), clamped by `_panLimit()` to `PAN_LIMIT`
(0.8) x the outer-orbit radius — so the system can be pushed to a screen edge but
never scrolled fully out of view. A tap (movement < 8px) still selects a body.
Pinch/wheel zoom-out (above) is the other manual control.

**Camera follows the vessel on traversal (2026-06-19).** During a transit the
camera follows the ship: each frame the pan eases toward the vessel's pose,
`cam.panX += (pose.x - centre.x - panX) * min(1, dt * CAM.FOLLOW_EASE)`
(`FOLLOW_EASE` 6), so the vessel stays roughly centred through the journey.
Because it EASES (not a hard set), engaging the follow glides the camera in
instead of snapping, and the residual lag is speed-proportional (`~ v/k`): the
ship leads slightly toward the travel direction during cruise and re-centres as
it slows into orbit. A real drag (`moved >= 8`) sets `_followReleased`, breaking
the follow for the rest of that trip (look around freely); selecting a new
destination clears it to re-engage. **Parked/orbiting is unchanged** — no transit
means the pan simply holds (star-centred, or wherever dragged, or the
returned-from-surface body lock via `_camFollowId`), so arrival leaves the camera
where the vessel stopped (no snap back to the star). Zoom is independent (the
follow only touches pan).

The galaxy view (`mapScene`) follows the vessel too, but harder:
`TRAVERSAL.FOLLOW_EASE` 1 PINS the camera to the ship every frame (zero lag) and
always (not gated on transit), so the galaxy is always vessel-centred. The vessel
scene eases instead, so it can keep the parked star-framing + drag between trips.

**Follow audit (2026-06-19).** The only `orbit->transit` transition is
`selectTarget` (tap-to-navigate, line ~1108), and `_followReleased` resets right
before it, so the follow engages on exactly the right event; `startOrbit` (entry,
surface-return) stays in orbit mode, so the follow never fires while parked.
Numerically traced the ease across a transit: smooth glide-in (no teleport),
bounded speed-proportional lag, convergence as the ship slows, pan holds on
arrival. Centring checks out: when the pan reaches `pose - centre`, `cam.x = pose`,
so `_project(pose)` lands the ship at screen centre. Drag, pinch, the parked
star-frame, and the surface-return body lock all verified intact; the ease is
frame-time scaled (`min(1, dt*rate)`), so it is FPS-independent.

**Bodies: ONE fixed cosmetic size per type, scaling with zoom.** `DRAW_CLAMP`
gives every body of a type a single fixed radius — planet 22, moon 12, station
9, asteroid 6, **star 34 (no per-class variation)** — identical in EVERY system
(the generator varies which bodies/types/how many; the drawn size never varies).
Critically the draw size is `cosmetic radius x zoom x BODY_PX` (5.6) — it
**scales with zoom**, same as positions/orbits — so zooming out shrinks bodies
and orbits together and the whole system fits any screen (this is what fixed the
"star wider than a phone screen" case). `scale.js` true-scale is untouched for
the sim path. Applied in `_bodyWorldRadius`, the single point the draw, orbit
distance, and tap-hit-test share.

**Orbit bands: FIXED static distances.** Planet *i* sits at a fixed slot
`BAND_BASE + i*BAND_STEP*orbitMul`, x`innerMul` — so orbit distances are
IDENTICAL across every system regardless of seed or planet count (was scaling
the generator's variable orbit radii, which made spacing differ every system and
sometimes land on the star). `BAND_BASE` 1000 / `BAND_STEP` 140 chosen so the
innermost band clears even the STAR-maxed star. INNER scales the whole layout;
ORBIT scales the inter-band gap. `MAX_OUTER` is an inert safety ceiling (100000,
never triggers). Belt + station remap onto the fixed slots.

**Orbit rings** are faint ellipses under the bodies (planet orbits around the
star; moon orbits around each planet's live position; station orbit around its
parent planet). **Asteroid belt** uses the **real `renderAsteroid` textures**
(routed through `renderBody` like every other body, fixed small size) — not flat
squares.

**The vessel.**
- **Flies nose-first** — heading turns the MODEL via `headingRad` (nose +Y, so
  `headingRad = heading - pi/2`), NOT the camera yaw (faking it with camera yaw
  smeared the hull and faced it backwards/thruster-first). The rendered heading
  EASES toward the pose heading along the shortest arc, so turns are smooth.
- **Routes around the star** — the transit path is straight unless the chord
  would pass within `STAR_CLEARANCE` (1.5x) of the star, in which case it bends
  along a quadratic curve lifted away from the star. ONLY the star is avoided;
  planets/moons/asteroids are overlapped freely.
- **Seamless orbit insertion** — on arrival the orbit drift DIRECTION (CW/CCW)
  is chosen to continue the incoming heading (not reverse it), so there is no
  ~90-180 deg snap at the handoff; with the eased render heading, the turn into
  orbit is gradual.
- **Orbits close** — `ORBIT_PAD` 1.05 parks the ship snug to the body's sprite
  edge (just clear of the glow). Stays > 1.0 so it never parks inside a body.
  Ship-clears-star is structural (ring/star ratio = ORBIT_PAD at any zoom), not a
  zoom workaround.

**Nav target (on selection, cleared on arrival) — two distinct designed
elements.** (1) A **silhouette-locked targeting reticle**: it traces the
target's ACTUAL edge (the body's true `surfaceR` captured during its draw,
scaled by the sprite scale `d/N`), built as a lock — a faint continuous seal
ring under four bright bracket arcs with wide gaps, slowly rotating, plus
cardinal ticks radiating at the gaps. (2) A **separate nav route beam**: a
directional flowing line from the ship — soft ghost base + traveling dashes
(flow toward target) + a bright leading chevron head — trimmed at both ends, its
own element rather than a tether to the ring. Amber `rgba(255,178,64)` + hot
`rgba(255,214,140)`, echoing the map's selection focus recoloured.

**Debug tuners** (`_buildControls`, DOM panel; persisted as constructor defaults
once Mac dials them): a SYSTEM switcher (prev / random / next reseeds) and seven
live sliders — **PLANETS** (`_sizeMul`, planet/moon size), **STAR**
(`_starMul`), **ORBIT** (`_orbitMul`, inter-band gap), **INNER** (`_innerMul`,
how far the whole layout sits from the star), **MOONS** (`_moonMul`, moon orbit
distance), **ST.ORBIT** (`_stationMul`, station orbit distance), **ST.SIZE**
(`_stationSizeMul`, station draw size). The panel swallows its own pointer
events. **Current defaults:** PLANETS 5.85, STAR 9.15, ORBIT 6.75, INNER 4.9,
MOONS 10.85, ST.ORBIT 27.5, ST.SIZE 8.4.

---

## The fleet -- three selectable player hulls (2026-06-20)

The mothership is no longer a single hull. There are now **three authored player
hulls**, all built into the same `src/vessel/vessel.js` pipeline, and the game
picks one at startup.

**The three designs.** All Mac-locked, all built into the shared module-level
`faces` buffer so `applyPaint` + `renderVesselInto` stay generic over `faces` (a
new hull needs only its geometry pushed; the others stay untouched):

- **Freighter (#1)** -- the original industrial hauler. Builds at module LOAD
  (top-level geometry), ~1400 faces: exposed truss, cargo containers, a
  four-bell drive. Authored in `prototypes/vessel-editor.html`.
- **Destroyer (#2)** -- `buildCombat()`, ~1196 faces. A solid armored warship:
  spinal cannon, dorsal + ventral twin-barrel turrets, sponson guns, a dorsal
  VLS missile rack, a stepped command tower (sensor mast + dish), a dorsal fin,
  a four-nozzle drive + corner maneuvering thrusters. Authored in
  `prototypes/combat-vessel-editor.html`.
- **Compact courier (#3)** -- `buildCompact()`, 496 faces, 92 half-length.
  **REBUILT 2026-07-19 (`52ff5908`) as an original design.** Mac asked whether it
  invited infringement; it did. The previous version was a Constitution-class
  starship and the source said so in Star Trek's own vocabulary -- saucer primary
  hull with a rim window ring, bridge dome, neck, separate engineering hull,
  deflector housing, twin warp nacelles on swept pylons with bussard collectors
  and a warp grille. That is a trademark exposure as much as a copyright one (the
  saucer / neck / nacelle silhouette functions as a source identifier), and it sat
  as one of the player's selectable hulls in a commercial game.

  The replacement is structural, not a repaint: ONE continuous stepped wedge (no
  saucer, no neck, no secondary hull), no deflector, drive pods faired LOW along
  the flanks rather than raised on pylons, a flat dorsal spine instead of a domed
  bridge, and a ventral cargo pannier that gives the silhouette its own reason.
  The `saucer()` and `pylon()` helpers were **deleted outright** rather than
  lint-silenced, so the tooling to rebuild that shape is gone.

  Pod placement lives in `COMPACT_POD_X / _Z / _AFT_Y / _R`, read by BOTH the
  geometry and `COMPACT_EXHAUST`. Previously only `COMPACT_SCALE` was shared and
  the positions were two hand-written lists, so moving the pods left the flames
  at the old coordinates. Still enlarged uniformly 2.2x from authored units.
- **Dreadnought (#4)** -- `buildDreadnought()`, 1262 faces, 166 half-length,
  **114 half-span**. NEW 2026-07-19 (`d2a8e94d`). The capital hull, and the wings
  are the design: six swept spanwise panels per side, each stepping outboard while
  raking aft and thinning toward the tip, with a dark leading-edge cap. That span
  against the freighter's 32 makes the silhouette read WIDE rather than long,
  which is what distinguishes it from three hulls that are all essentially
  fuselages. Heavy armoured keel, command tower with a forward bridge band and an
  upper observation deck, four inboard mains in a 2x2 bank plus two wing-root trim
  engines (six emitters), hardpoint pods under the mid wing, ventral hangar mouth,
  spinal battery. Authored at full scale like the destroyer, so no scale pass.

**The dispatch.** `selectDesign(id)` (`DESIGNS = ['freighter', 'combat',
'compact', 'dreadnought']`) swaps the shared `faces` + the active exhaust to any hull.
`buildCombat()` / `buildCompact()` clear `faces` then build; **`buildFreighter()`
restores the authored freighter from a load-time snapshot** (`FREIGHTER_FACES =
faces.slice()`, taken right after the freighter geometry) so the dispatcher can
return to it after a switch cleared the buffer.

**Random pick at startup.** `src/game/startRuntime.js` picks a hull off the
save's root seed -- `selectDesign(DESIGNS[hash(game.rootSeed) % 3])` -- so a
given save always flies the same ship, random across saves (`rootSeed` defaults
random per new game). "For the time being" = a plain random pick; a
start-of-game vessel **chooser** is the next step.

**Paint: fixed hull, random trails.** The game no longer rolls a random hull
livery per system. The flight (`vesselScene`) + map (`mapScene`) views call
**`paintBaseFlame(seed)`** instead of `applyPaint(seed)`: the hull keeps its
**authored coat** (every non-glow face stays its `src` ramp) but the booster
**flame** is still seed-random (`seedFlame(seed)` picks a `FLAMES` entry -> the
`eglow` / trail ramp), so the **jet-trail colour still varies per system** while
the hull livery is fixed (Mac: keep the coloured trails, drop the random hull
schemes). `applyPaint` -- the full per-seed livery genome -- is **untouched**,
so the three vessel editors still explore full liveries via the PAINT slider;
only the game scenes switched. The warp transition stays on `applyPaint(0)`
(base hull + classic flame).

**Boosters fitted per hull.** The plume emitters were hardcoded to the
freighter's aft Y (`-152.2`), so a new hull's trails fired from empty space
behind it. They are now **per-design exhaust tables** `[x, y, z, r]` --
`FREIGHTER_EXHAUST` (the four bell mouths), `COMBAT_EXHAUST` (the destroyer's
four aft bells), `COMPACT_EXHAUST` (the compact's two nacelle mouths) -- read by
the plume loop via `curExhaust`, which each builder sets. So every hull's
boosters fire from its own nozzles; the freighter is unchanged. Verified firing
in all three editors + an in-game boot (zero errors).

**NEXT.** A start-of-game vessel **chooser** (replace the random pick) + per-hull
stats / handling (the hulls are cosmetic-only today).

---

## As built (take 3 — RETIRED, history, 2026-06-13)

> **PIVOT (2026-06-13): take 2 → take 3.** Take 2 stripped FlightScene down to
> an auto-only rear-chase view. Mac's full vision (Quasimorph reference, the
> HIS Magnum side-on at a moon): the ORIGINAL flight view, the 2D ship sprite
> replaced by the 3D vessel, **a free orbit camera you rotate/zoom around a
> vessel that keeps its own heading** (not rear-locked), the ship **always in
> orbit** of a body, **seamless** auto-traversal that **routes around** other
> bodies, and the ship **flying nose-first** along its travel. Take 3 is that.

_(History — this was take 3. The forward-perspective FlightScene is now retired; the live scene is the top-down VesselScene above.)_ Take 3 restored `src/space/flightScene.js` — the original forward-perspective flight scene from `d32de1e~1`, with the 3D vessel and an orbit camera layered on.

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
