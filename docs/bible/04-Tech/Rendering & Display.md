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
