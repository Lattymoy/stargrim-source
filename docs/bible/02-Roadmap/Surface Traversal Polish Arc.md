# Surface Traversal Polish Arc

**Status:** WS1-WS6 SHIPPED + deployed (2026-06-07). The omnidirectional rover traversal
prototype (`prototypes/surface-view.html`) had its polish pass: full-bleed landscape, motion
feel, slope-aware driving, a terrain-shadow perf rework, dust/ember finish, and night
vignette + lamp bloom + fading tracks. Tread-berm shading is the one deferred minor item.
The companion **Planet Surface Detailing Arc** is the next arc.

Shipped this arc: WS1 full-bleed landscape `47fad3a` (haze fog, no sky/horizon, full desktop)
· WS2 motion feel `277767c` (weight via pose+camera, minimal squish) · WS3 gentle slope
driving `6ff65ca` · WS4 cast-shadow perf `9a93a50` (dusk 24->37fps) · WS5 dust/ember finish
`bc694b1` (glints, embers, streaks) · WS6 night vignette + bloom + fading tracks `1b52224`.

See [[Surface Loop]], [[Rendering & Display]], [[Critical Rules]], [[Celestial Bodies]],
[[Dashboard]].

---

## What this is

`prototypes/surface-view.html` is the **planet traversal** layer of the two-layer ground
game: drive an omnidirectional faux-3D rover across a limitless world. It is a separate
prototype from the on-foot surface/combat scene; this arc is only about the traversal feel
and look. The rover model is shared via `src/morph/rover.js` (moved out of `prototypes/` since; the buggy-modeler is the
locked authoring tool for it; `rover.js` is an acknowledged duplicate of that module).

Deploy: `https://lattymoy.github.io/stargrim-source/prototypes/surface-view.html`

### Already shipped + live (the baseline this arc polishes)

- **2.5D voxel-column heightmap terrain.** One shared `elevAt(wx,wy)` field (smooth fbm
  base + an authored ramp test-piece) drives both the render and the physics. Rendered as
  per-column near-to-far voxel spans into a 1/3-res buffer (`RS=3`), upscaled nearest, with
  slope-shaded lighting.
- **Time-of-day sun.** Single source of truth `SUN {dir,az,el,day,intensity,ambient,
  lightCol,skyCol}` from a `tod` 0..1 clock (dawn/noon/dusk), driven by a slider. Feeds
  terrain diffuse + warm-lit/cool-shadow tint + near cast shadows on the terrain.
- **Planar rover shadow.** True ground-projected silhouette (`renderRoverShadow`): every
  rover vertex projected onto the ground along the sun ray, filled solid; pools tight at
  high sun, stretches at low sun, detaches toward anti-sun when airborne.
- **Model-accurate lamps.** Headlights, front light bar, and tail/brake lights emit from
  their real positions on the model (projected through the pose via `roverRotate`); a warm
  beam cone fans from the two glacis headlights onto the ground and pivots with the lamps
  during traversal; tail lights run dim and flare red on braking. Headlights fade in as the
  sun drops.
- **6-wheel tire trails + terrain dust.** Left and right gauge ribbons at the real wheel
  offset (the three same-side wheels share a path, so two ribbons = all six wheels) with
  perpendicular tread ticks; 3D dust particles kicked from the rear wheels. A per-terrain
  `surfaceProfile()` derives track colour/alpha, tread, and dust colour/amount/rise/gravity
  from each planet's ramp + feature.
- **Momentum-launch physics.** Per-wheel terrain sampling for pitch/roll, a lagged vertical
  momentum model (sustained ramps fling the rover, gentle bumps do not), brake state, and a
  camera that smooths to the ground height.

---

## The locked viewpoint principle (Mac, this session)

**The landscape is the main viewpoint. There is no sky and no horizon.** The terrain fills
the entire screen, edge to edge, top to bottom. The current build draws the ground from a
horizon line at 62% of screen height with sky above it; that band goes away. The world
should read as looking out across the surface itself, not a floor under a sky.

**Full-screen on desktop.** The traversal canvas must cover the full desktop viewport edge
to edge (same intent as the responsive virtual buffer in [[Rendering & Display]]): no
letterbox, no max-width gutter, the landscape bleeds to every edge on any screen.

This principle gates Workstream 1 below and frames the whole arc: every effect is judged on
the full-bleed landscape, not a framed diorama.

---

## Workstreams (build order)

Each is built, iterated privately, presented once, and locked by Mac's eye before the next.

### WS1 - Full-bleed landscape (foundational, do first)

Remove the sky/horizon band so the terrain fills the screen, and make the canvas cover the
full desktop viewport.

- Retire the `HORIZON = BH*0.62` split and the `skyCol` fill above it. The voxel-column
  walk should carry the terrain all the way to the top edge (the far distance recedes to
  the top of the frame instead of meeting a horizon line). Decide how the far distance
  resolves at the top (atmospheric fade into a far haze tone derived from the terrain, or a
  hard far clip) without reintroducing a "sky".
- Re-derive the near/far walk extents and the projection origin from "top of screen" rather
  than the horizon constant, so the column march covers the full buffer height.
- Verify the canvas + CSS fill the full desktop viewport edge to edge (no gutter / no
  max-width), and that the responsive buffer keeps the landscape undistorted at any aspect.
- Re-check that the cast-shadow march, dust, tracks, and lamp projections still read with
  the taller ground area (more terrain on screen = more draw load; informs WS4).

**Acceptance:** no visible sky or horizon line at any time of day; landscape fills the frame
on phone and desktop; no distortion at portrait/landscape/ultrawide.

### WS2 - Motion feel (Mac is curious; minimal sprite squish)

**Hard constraint from Mac: do not squish the sprite too much.** The current landing uses a
sprite squash (`buggy.sq` scales the blit). The direction here is to express weight and
impact through the rover's **suspension + 3D pose + the camera**, not by scaling the sprite.
Keep `buggy.sq` minimal (cap it low, or retire it in favour of a suspension dip).

The ideas, all built on systems that already exist (`pitchOut`/`roll` via `roverRotate`, the
per-wheel `susp[6]`, `camZ`, the dust system) so nothing distorts the sprite:

- **Weight transfer via suspension pitch.** On hard throttle the nose lifts a touch (pitch
  back); on brake it dips (pitch forward). A small dynamic pitch added to the terrain pitch,
  eased in/out. Reads as the body rocking on its suspension, no sprite scaling.
- **Lean into turns via roll.** A small roll into a heading change (body leans through the
  turn), proportional to turn rate, eased. Again pose, not squish.
- **Squat under load.** A tiny global suspension compression (body lowers via `susp`/lift,
  wheels take up the travel) on hard acceleration and on landing, instead of squashing the
  sprite. The wheels splay/compress; the body dips.
- **Camera dip + settle on landing.** Land impact drives a short `camZ` overshoot (camera
  dips and springs back) plus the existing dust burst, so the hit lands through the camera
  and suspension rather than the sprite.
- **Speed cues on the camera.** A subtle speed-scaled camera rumble at high speed and slight
  settle when coasting to a stop (the flight scene's rumble is a reference, kept gentle).
- **Wheel-spin dust burst on hard launch.** An extra dust kick from the rear wheels on a
  hard standing start / launch (wheelspin), via the dust system. Pure particles.

**Acceptance:** the rover feels weighty and responsive (accel, brake, turn, land all read)
**without** noticeable sprite distortion; Mac signs off that the sprite is not over-squished.

### WS3 - Slope-aware driving (gentle, not punishing)

Today elevation only affects z / pitch / roll, not xy speed. Make grade matter to driving,
but **not insanely punishing** (Mac).

- Uphill drag: climbing a grade gently reduces acceleration / top speed, scaled by how
  directly the heading opposes the downhill gradient.
- Downhill assist: descending gently adds speed (a mild gravity component along the slope).
- Clamp both: a steep grade slows you noticeably but never stalls the rover dead; downhill
  never runs away. Tunable factor with a hard cap; the flat-ground feel (already locked,
  "the feel is perfect") stays the baseline at zero grade.
- Use the existing per-wheel `elevAt` samples / the slope already computed for pitch, so no
  new terrain sampling cost.

**Acceptance:** hills read in the driving, not just the visuals; never feels like a
handicap; flat-ground feel unchanged.

### WS4 - Perf pass on terrain cast shadows (approved)

The one weak spot: the terrain cast-shadow march at low sun is the frame-time bottleneck
(headless drops to ~29fps at dusk vs ~45 midday; device is faster but this is the load to
cut, and WS1 adds more ground area). Rework before piling on more draw load.

- Options to evaluate: a precomputed per-column / per-ray **horizon-angle** (the max
  elevation angle toward the sun along each world ray), so shadowing becomes a cheap compare
  instead of a per-pixel march; a coarse cached shadow term; or reducing march cost with a
  better stride / early-out. Pick the approach that keeps the near-shadow look.
- Hold the shadow look from the current build (near cast shadows that ground the relief);
  this is a cost rework, not a visual change.

**Acceptance:** dusk frame time materially improved with no visible loss in the shadowing;
measured before/after.

### WS5 - Dust + ember finish (approved)

Take the kicked particles from functional to alive.

- Soft-falloff particles (radial alpha) instead of hard `fillRect` blocks, with size
  variety.
- Ember flicker + twinkle on lava worlds (alpha noise, occasional bright pop), embers that
  rise and cool.
- Ice-chip glint on ice worlds (occasional bright specular pixel on a chip).
- Faint speed streaks at high speed (short motion lines), tasteful.
- Landing-burst polish (terrain-coloured, soft, size-varied).

**Acceptance:** dust reads as a material reacting to the rover, distinct per terrain, no
hard-pixel "static" look.

### WS6 - Lower priority (approved, after the above)

- Subtle night vignette + light bloom on the lamps at true night.
- Fade very old tire tracks (currently persistent + capped; let the oldest fade out).
- Tread berm shading (a faint raised-edge shade on the tire ruts so they read as displaced
  ground, not just a colour band).

---

## Companion arc: Planet Surface Detailing (its OWN arc)

Mac: fleshing out each planet's surface with its own details is **its own arc**, taken with
time and care, one planet (and one feature) at a time. This is captured here as the seed;
it gets its own roadmap doc when it begins. It mirrors the [[Celestial Bodies]] cadence:
bespoke, designed **with Mac**, his eye locks each before the next (not ported, not
auto-generated and called done).

The seven worlds today carry only a colour ramp + a `feature` tag + the shared dust/track
profile. The detailing arc gives each a real surface character built on top of `elevAt` +
feature scatter:

- **LUNAR (craters).** Rimmed crater bowls, boulder scatter, fine regolith ripples, ejecta
  rays.
- **BARREN (dunes).** Dune ridgelines + wind ripples, scattered rock outcrops, sand sheets.
- **ICE (ice).** Pressure ridges, crevasse fields, glassy sheen patches, sastrugi wind
  carving.
- **METHANE ICE (ice).** Bluish methane plains, frost pools, fracture networks, a colder
  palette read distinct from plain ICE.
- **SCORCHED (lava, emissive).** Emissive lava flows + cracks, basalt columns, ash plains,
  glowing vents (pairs with the ember dust).
- **VERDANT (flora).** Flora clusters, moss/grass patches, water, rock; the `flora` palette.
- **ALIEN (flora).** Alien flora + crystal formations + strange terrain on the violet
  `flora` palette.

Plus, as their own threads inside that arc: authored landmarks (the current authored ramp is
the seed - crater bowls, ridgelines, canyons placed in the world), feature scatter density
driven by `elevAt` + noise, and per-planet ground texture. Built feature-by-feature, world
by world, locked by eye.

---

## Sequencing

1. **WS1 full-bleed landscape** - foundational; everything else is judged on it.
2. **WS2 motion feel** - highest game-feel payoff; respects the no-squish constraint.
3. **WS3 slope-aware driving** - makes the terrain matter to driving.
4. **WS4 perf pass** - before more draw load lands.
5. **WS5 dust + ember finish.**
6. **WS6 lower-priority polish.**
7. **Then** the Planet Surface Detailing Arc opens as its own arc.

Order can flex if a piece unblocks another, but WS1 leads and the detailing arc follows the
polish.

---

## Locked constraints + acceptance bar

- **Viewpoint:** no sky, no horizon; full-bleed landscape; full-screen on desktop.
- **Sprite:** do not over-squish; weight comes from suspension + pose + camera.
- **Slopes:** gentle, never punishing; flat-ground feel (locked) unchanged.
- **Design deference:** surface details are designed **with Mac**, locked one at a time by
  his eye (the [[Celestial Bodies]] cadence). Mac's eye is authoritative over any math.
- **Process:** build, iterate privately, present once; each piece shipped to main on its
  own (one feature at a time, no scope creep); root-cause fixes only.
- **Render rules:** raw-canvas, the responsive full-bleed buffer ([[Rendering & Display]]);
  `Date.now()` not `performance.now()` in `src/`.

---

## Open questions

- **Far-distance resolution (WS1):** how the receding ground resolves at the top of the
  frame without reading as sky - far atmospheric haze tone derived from the terrain, vs a
  hard far clip. Decide on the full-bleed build.
- **Perf approach (WS4):** horizon-angle precompute vs coarse shadow cache vs march
  early-out - pick after profiling the full-bleed frame.
- **Squat implementation (WS2):** global suspension compression vs a small body-lift dip -
  whichever reads as weight without touching sprite scale.
- **Detailing arc scope:** how authored landmarks vs scattered features split, and the
  world-anchoring of placed landmarks - resolved when that arc opens.
