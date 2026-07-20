# Rendering & Display

**Status:** LIVE (2026-05-29). Coordinate system, responsive virtual buffer, render pipeline, and screen shake. The buffer + coordinate model are the foundation every Stargrim scene should build on. **Note (2026-07-19):** this was written against `prototypes/combat-prototype.html`, which no longer exists — its mechanics ported into the live surface combat (`src/space/surfaceWorld.js`) and the file was removed. The model below is still what the runtime does; only the reference has moved.

See [[Critical Rules]] for universal conventions and [[Combat Prototype]] for the systems that draw into this pipeline.

---

## Virtual buffer (full-screen, no letterbox)

The game renders into a virtual canvas buffer that is then CSS-stretched to fill the viewport. To avoid distortion AND letterboxing, the buffer aspect always matches the viewport aspect:

- Virtual HEIGHT is fixed (`VIRTUAL_H = 568`). This keeps the corridor layout, character size, and `ZOOM` identical on every device.
- Virtual WIDTH tracks the live viewport aspect: `W = max(180, round(VIRTUAL_H * innerWidth/innerHeight))`, recomputed in `resize()` on load and on every `resize` / orientation change.
- `canvas.width/height = W/H`; CSS `#stage` is `width:100% height:100%` with `image-rendering: pixelated`. Because buffer aspect == viewport aspect, the stretch is uniform.

Result: portrait phones get a true narrower slice of the world; desktop / landscape gets a wider one. Both fill the screen edge-to-edge, no black bars, ever.

Notes:

- Setting `canvas.width` resets the 2D context state, so `resize()` re-disables `imageSmoothingEnabled`.
- `W` / `H` are `let` (not const) and read live by `sx`, the floor stripes, off-screen spawn margins, etc., so everything adapts for free.
- Trade-off: horizontal reveal varies by aspect (ultrawide sees more world at once). If a cap is ever wanted, add a max-width or per-aspect zoom clamp. Not currently clamped.

This pattern is portable to every future scene (maps, UI). Build in-world UI against the live `W`, never a constant.

---

## Coordinate system

Flat 2D corridor (NOT true iso, despite the "slight-iso" pitch language - there is no perspective scale by depth).

- **World x is 1:1 with screen x.** `sx(wx) = round(wx) - camX + (W >> 1)`.
- **Depth maps linearly to screen y** (feet Y), no perspective: `sy(depth) = round(CORRIDOR_TOP + depth)`.
- **Camera** follows the player horizontally only: `camX = round(camFollowX + lookAheadX)`. `camFollowX` eases toward `player.x`; `lookAheadX` leans the view in the facing direction. The float camera (`camFollowX + lookAheadX`) drives the sub-pixel floor scroll; actors snap to the integer `camX`.
- **Corridor band:** the walkable floor runs from `CORRIDOR_TOP` (far edge) to `CORRIDOR_BOTTOM` (near edge). `corridorDepth() = BOTTOM - TOP`; `player.y` / `enemy.y` are depths clamped to `[0, corridorDepth()]`.
- **Rig scale:** the character rig draws at `pose.zoom = ZOOM` (2.5). 1 rig-unit = 2.5 buffer px.

### Facing convention (important)

- Pose / joint coordinates are **facing-neutral world space**. The horizontal flip is applied **only at render time** via `ctx.scale(facing, 1)` (facing = +1 right / -1 left).
- Corollary: a local +x offset always means "forward in the facing direction" after the scale. Do NOT bake `* facing` into joint / pose coords AND apply `scale(facing)` - that double-flips (facing^2 = 1) and cancels.
- This bit the shared rig's walk legs: `interpWalkKeyframes` baked `* fc` into the foot stride and `drawWalkLegsHalf` also rendered inside `scale(facing)`, so the legs strode the same screen direction whichever way the body faced (a moonwalk when facing left). Fixed by multiplying `stepDx` by `facing` in `drawWalkLegsHalf` to undo the baked flip. facing=+1 is unchanged, so right-facing walks are byte-identical. See `src/crew-rig.mjs`.

---

## Render pipeline (order)

`render()` draws back-to-front, the whole frame wrapped in the screen-shake translate:

1. `drawArena()` - background bands (far wall / floor / near foreground) + sub-pixel floor stripes. Overscans by the shake margin so the shifted edge never reveals unpainted canvas. This fill is the de-facto frame clear (`clearBeforeRender:false`, `backgroundColor:null`).
2. Pickups (floor, behind actors).
3. Particles (foot dust, skid scuffs, speed lines).
4. Ground litter: shell casings + dropped mags. World-anchored, drawn BEHIND the actors so the player / enemies walk over them.
5. Depth-sorted actors (player + enemies), back-to-front by corridor `y`. One shared sorted list.
6. Smoke puffs.
7. Pixel bullets.
8. Melee impact sparks.

---

## Screen shake

Trauma model, hooked on `fire()` and on melee impact:

- `shakeTrauma` (0-1) bumps by `SHAKE_FIRE` per shot / `SHAKE_MELEE` per melee impact, decays by `SHAKE_DECAY`/sec in the tick.
- `render()` offsets the whole frame by `round(random * shakeTrauma * SHAKE_MAX)` on each axis, rounded to stay pixel-crisp.
- `drawArena` overscans its fills by `ceil(SHAKE_MAX) + 1` so no edge gap shows.
- During a melee hitstop the tick (and so the trauma decay) is skipped, so the shake holds at full through the freeze for max punch.
- Tuned restrained: single shots = quick punch, sustained fire = light vibration. `SHAKE_FIRE` / `SHAKE_MELEE` / `SHAKE_MAX` / `SHAKE_DECAY` are sliders.

---

## Key file

~~`prototypes/combat-prototype.html`~~ (removed) - `resize`, `sx` / `sy`, `camX`, `drawArena`, `render`, `shakeTrauma`. The live equivalents are in `src/space/surfaceWorld.js`. The old GitHub Pages URL for this prototype is dead; do not link it.

---

## The black-hole lens — the tree's first WebGL (2026-07-19)

Mac, on the collapse: *"instead of it chopping the screen into frames.
Everything visual and detailed distorts."*

He was describing exactly what a ring-based warp IS. Drawing N concentric
copies of the frame, each at its own scale, gives N discrete steps, and the eye
reads them as bands because that is what they are. Adding rings does not fix
it, it only makes the steps smaller. **A continuous warp has to be computed per
pixel**, and at full detail and full frame rate that means the GPU.

`src/space/warp/lensGL.js` is the first WebGL in the tree. It is deliberately
confined: one file, one transition, and the 2D ring path survives behind it as a
real fallback (a worse effect, and meant to be, rather than the thing anyone
sees). The captured frame goes up as a texture; a fullscreen triangle comes back
through a fragment shader solving the lens for every fragment. Bilinear
filtering is free, and `CLAMP_TO_EDGE` is what guarantees the frame can never
show a hole — a sample landing outside returns the border pixel.

The lens, with `r` normalised so 1 is the frame's furthest corner:
`source = r^(1/(1+a))` — the corner is FIXED and everything inside is drawn
outward from further away. Swirl decays as `(1-r)^1.25` so the border never
rotates, and the camera push divides the sample radius.

**Measured against the ring version, angle-averaged** (a ring edge survives
angular averaging; map texture cancels): band peaks **23 → 15**, **25 → 21**,
**33 → 19**, with the worst discontinuity a third weaker. The lens adds no black:
the base map's own edge vignette reads 14.5 % and mid-drag reads 14.5 %.

**THE PERFORMANCE LESSON, and it was a big one.** The first cut uploaded the
frame as a texture EVERY FRAME — ~1.4 MB across the bus per frame for an image
that never changes, since the source is a still capture. Measured under software
WebGL it took the render to a **4.5 SECOND frame**. Hoisting the upload to the
start of the sequence took p95 from **4531 ms to 9.7 ms**, median 0.3 ms. Static
work never runs per frame; this is precisely the case that law exists for, and I
walked straight into it.

### Detail pass + audit (2026-07-19, same day)

**AUDIT — one real robustness hole, and it was mine to introduce.** The lens had
**no WebGL context-loss handling**. On mobile that is not hypothetical:
backgrounding the app or memory pressure takes the context, and `_gl` would stay
non-null, `lensReady()` would keep answering true, and every frame for the rest
of the session would draw nothing. Now `isContextLost()` gates readiness (so a
lost context falls back to the 2D path *that frame*), the `webglcontextlost`
default is prevented so restoration is allowed, and `ensure()` rebuilds from
scratch. The last uploaded frame is kept so a rebuilt context re-uploads
silently — a loss mid-jump costs a frame, not the rest of the sequence.

**THE FALLBACK WAS VERIFIED, not assumed.** Demoting the ring path made it the
code least likely to be exercised and most likely to rot. Driven with WebGL
genuinely disabled (`--disable-webgl`): the jump runs, the rings draw (58.7 % of
the frame lit), it completes, the HUD returns, no errors.

**DETAIL — two additions, both measured in the output rather than admired in the
source.**

- **Chromatic aberration.** Gravity does not bend every wavelength equally, and
  the split is what makes a warp read as *lensing* rather than as a smeared
  image. Each channel solves the lens at its own strength, separating hardest
  where the gradient is steepest and converging to nothing at the frame edge.
  Measured `|R−B|` near the hole against the far field: **1.07× on the
  undistorted map, rising to 2.17× as the collapse deepens.** Dial: `ABER`.
- **The photon ring.** Light grazing the horizon at the right angle orbits
  before escaping, so a thin very bright ring sits just outside the shadow — the
  single most recognisable feature a black hole has, for one exponential.
  Measured as a local peak in the angle-averaged radial profile with darkness
  inside it: **contrast 1.00× on the flat map, 1.66–2.39× during the
  collapse.**

Both are in the tuner (`ABER` beside `ZOOM`), so the split is Mac's to set.

### Audit — the shared jump + the lens (2026-07-19, close of day)

Driven, not reasoned about. **No new faults found in the code**; two findings,
both about how it is TESTED.

| driven | result |
| --- | --- |
| rapid double-press of DESCEND | safe — the `_collapse` guard holds, stage stays `in`, no second jump |
| **resize mid-jump** (a phone rotating) | survives: the canvas resizes, the frame keeps drawing with no black corner, and the sequence completes and restores the HUD. The captured frame stretches to the new aspect, which is the honest degradation for a still |
| a gate warp chained after a core descent | seeds agree across the descent (map and location both land on the new galaxy) and a gate planted in it reads as `field` |
| WebGL disabled entirely | the 2D ring fallback runs the whole jump and completes |
| exports / assets | every export has a caller; 35 stems referenced, none missing, none orphaned |

**THE FINDING THAT MATTERS IS ABOUT MY OWN HARNESS.** Twice now a gate warp
"failed" in a test and both times it was a **stale reference across a
`goto()`** — the scene object survives, but the galaxy it holds and the node
indices into it do not, so a key built before the round-trip points at a system
that is no longer there. It looks exactly like a real bug and it is not.

Two rules for any future test that touches the map:

- **Seed run state, then let the map bind.** Do not rebuild the galaxy
  mid-session to plant something; that leaves the scene's selection stale and
  the action silently does nothing. Traversal does it the first way anyway.
- **Re-fetch the scene and its nodes after every `goto()`.** Never carry an
  index or a node across one.
