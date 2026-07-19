# Shell Arc

**Status:** ✅ COMPLETE + deployed (2026-06-01). The arc that turned the pile of strong
prototypes (flight, ground combat, the galaxy/universe map, the system schematic) into one
game: a single raw-canvas runtime that owns the canvas, loop, input, and persistent game
state, with scenes that mount/swap in memory and seamless in-memory transitions (no page
reloads). All 5 phases shipped + audited. Live: `https://lattymoy.github.io/stargrim-source/`.

Phase status — **0** ✅ (spine/state/Scene contract, `956bde6` audit) · **1** ✅ (runtime
harness + map, `1d4a659`) · **2** ✅ (flight scene + DOM controls + stargate warp,
`a9d144b`→`48da6de`) · **3** ✅ (ground combat → SurfaceScene + flight↔surface loop,
`81c8bee`→`413f238`) · **4** ✅ (schematic star tier + Phaser→runtime handoff,
`af096e5`+`1c2cbc5`). The recipes below are kept as the as-built record.

See [[Space Map Arc]], [[Space Integration Arc]], [[Combat Prototype]], [[Critical Rules]],
[[Rendering & Display]], [[Game Vision]].

---

## Why now

The pieces are individually strong and the integrations work, but they're held together
by two patterns that don't scale:

1. **Copy-pasted infrastructure.** The flight and combat prototypes have a
   **byte-identical** virtual-buffer + resize + loop scaffold (`VIRTUAL_H=568`, same
   resize math, `imageSmoothingEnabled=false`), each with its own RAF loop and input
   handling. The map prototype has a third copy (full-res `vw×vh`). Four copies that
   already drift — the universe squish bug lived in one render path and not another.
   Every new scene adds another copy.
2. **Navigate-by-URL-reload.** Scene transitions today are full page loads carrying
   seeds: flight LANDs via `combat-prototype.html?seed=<systemSeed>&surface=<bodyId>`;
   combat detects `arrivedFromFlight` and offers TAKE OFF (`history.back()`). This is
   honest and works **because the thing crossing the boundary is a seed** — a surface
   regenerates deterministically from `systemSeed + bodyId`, so a reload loses nothing.

The URL pattern has a hard ceiling: it assumes the world is **stateless between
scenes**. The real game accumulates state that is NOT derivable from a seed — ship
damage/fuel/cargo, crew health + roster, discovered systems, mission progress, enemy
positions. The moment any of that must survive a transition, the URL pattern forces
serialize-to-query-string + rehydrate at **every** boundary, forever. And a page reload
can never be _seamless_ — there's teardown, a blank frame, asset re-init. The
transitions we most want continuous (the stargate warp expanding into the galaxy;
orbit→land; land→takeoff) are exactly the ones the page model cannot make continuous.

**Long-term call (decided): build the runtime shell.** Not because the URL pattern is
wrong today, but because persistent state and seamless transitions are both load-bearing
for the game we're building, and both are things the page model structurally cannot do.

---

## THE core decision — RESOLVED, and the Phaser branch is now DELETED (2026-07-19)

**Final state: raw-canvas is the whole shell. Phaser is gone from the repo.** Option A
below (2026-06-01) kept Phaser as a title-only shim; in practice the shim was never
wired — `index.html` imported `startRuntime` directly and `src/main.js` was imported by
nothing, so `BootScene` / `TitleScene` / `SceneContracts.js` / `sceneTransition.js` were
reachable only from a module no entry point loaded. The 2026-07-19 audit found the whole
branch dead (294 lines plus a 148 MB dependency, zero Phaser references in `dist/`), Mac
confirmed no reliance, and it was removed along with the `phaser` dependency and the
eslint `Phaser` global. `test-harness/tests/shell.test.mjs` now gates the decision: no
phaser dependency, no src import of phaser, the retired files stay absent, `index.html`
resolves to a real `startRuntime`, and nothing orphans inside `src/game`.

_The historical framing below is kept as the record of how the fork was posed and
decided. It described the state at 2026-06-01, not the state now._

## THE core decision (as posed, 2026-06-01 — historical)

The live app was **Phaser** (`src/main.js` → `Phaser.Game`; `BootScene`/`TitleScene`
extend `Phaser.Scene`; a real `SceneContracts.js` + `sceneTransition.js` existed then).
The gameplay prototypes are **raw-canvas**, and [[Critical Rules]] + [[Rendering & Display]] lock gameplay as raw-canvas with "Phaser a thin shell for title/menu." These
are two different worlds that have never been connected. The shell is the bridge, and
how it bridges is the fork everything rests on:

## THE core decision — DECIDED: Option A (2026-06-01, Mac)

**Locked: Option A — raw-canvas runtime, Phaser stays title-only.** A small raw-canvas
runtime owns one `<canvas>`, one RAF loop, one input layer, one persistent `game` state
object, and a SceneManager that mounts raw-canvas scene modules
(`enter/update/render/exit/handleInput`). Flight, combat, map, schematic become scene
modules. Phaser keeps doing only the Title/Boot splash and hands off to the runtime
once; gameplay never re-enters Phaser. This honours the locked "gameplay is raw-canvas"
rule, ports the prototypes with minimal change (they already draw with raw `ctx`), and
delivers seamless in-memory transitions + one shared state. Rationale below kept for
the record.

### Option A — Raw-canvas runtime, Phaser stays title-only (CHOSEN)

A small raw-canvas **runtime** owns one `<canvas>`, one RAF loop, one input layer, one
persistent `game` state object, and a **SceneManager** that mounts raw-canvas scene
modules (`enter/update/render/exit/handleInput`). Flight, combat, map, schematic become
scene modules in it. Phaser keeps doing only what it does today (Boot/Title splash),
and hands off to the runtime once — title → runtime — after which gameplay never
re-enters Phaser.

- **Pro:** honours the locked "gameplay is raw-canvas" rule exactly; the prototypes port
  with minimal change (they're already raw-canvas with the same buffer); transitions are
  in-memory and seamless; one place for canvas/loop/input/state; no Phaser-in-gameplay
  coupling. The existing `SceneContracts` validation pattern ports to the runtime's
  scene contracts.
- **Con:** we build the SceneManager + input layer ourselves (small, ~one focused
  module each). Phaser's scene machinery goes unused for gameplay (fine — it was only
  ever the title shell).

### Option B — Everything becomes a Phaser scene

Gameplay scenes become `Phaser.Scene`s drawing to a Phaser canvas/texture.

- **Pro:** one engine; reuse Phaser's scene lifecycle + the existing transition system.
- **Con:** directly contradicts the locked raw-canvas decision; the prototypes would
  need real adaptation to live inside Phaser's display list / texture model; couples all
  gameplay to Phaser. The bible explicitly recorded a top-down-flight redesign being
  reverted to avoid exactly this kind of re-framing without Mac.

**Recommendation: Option A.** It's the one that matches what's locked and ports the
prototypes with the least disturbance, while still delivering seamless in-memory
transitions and a single shared state. The rest of this doc assumes A, pending sign-off.

---

## Shared `game` state (the spine)

One object, owned by the runtime, passed to every scene. The seed nesting becomes a
single shared module (`universe → galaxySeed → systemSeed → bodyId`) so every scene
derives the same cosmos the same way — this is also the fix for the map↔flight seam
(today the map invents galaxies in one seed space while flight derives its galaxy via
`childSeed(systemSeed, 0x5a1)` in another; see [[Space Map Arc]] integration note).

Rough shape (to be refined in Phase 0):

```
game = {
  seeds: { universeSeed, galaxySeed, systemSeed, bodyId },  // current location in the cosmos
  ship:  { hull, fuel, cargo, ... },        // persistent, NOT seed-derived
  crew:  [ ...starfarers ],                 // roster + health, persistent
  progress: { discovered, missions, ... },  // persistent
  // transient per-scene state lives in the scene, not here
}
```

Persistent vs transient is the discipline: anything that must survive a transition lives
on `game`; anything a scene can rebuild from seeds + `game` stays local to the scene.

## Scene contract (raw-canvas)

```
class Scene {
  enter(game, ctx)        // mount: build from game.seeds + game state
  exit(game)              // teardown: persist anything needed back onto game
  update(dt, game)        // sim step
  render(ctx, W, H, game) // draw to the shared buffer
  handlePointer / handleWheel / handleKey   // input forwarded by the runtime
}
```

Mirrors the `GalaxyMap` module shape we already proved (no DOM/RAF/canvas ownership) —
`GalaxyMap` is effectively the first scene already written to this contract.

## Display layer

One responsive virtual buffer (the `VIRTUAL_H=568` model, extracted from the duplicated
flight/combat code) with a per-scene opt-out for full-res scenes (the map runs full
`vw×vh`). One resize handler, one `imageSmoothingEnabled` discipline.

## Transitions

In-memory: the runtime cross-fades / animates between the outgoing scene's last frame
and the incoming scene. The stargate warp becomes a transition effect (ship revs/shakes
→ shrinks into the gate → galaxy expands from the gate point → GalaxyMap scene), not a
page load. orbit→land and land→takeoff likewise become in-memory scene swaps.

---

## Phased plan (incremental — everything works at each step, no big-bang rewrite)

- **Phase 0 — spec + spine (no behaviour change).** Lock Option A with Mac. Write the
  `game` state shape + scene contract as code stubs. Extract the seed spine into one
  shared module and **unify the map↔flight seed space** (a system's galaxy IS a real
  universe node). Prove the spine with a harness. Nothing user-facing changes yet.
  - **(DONE 2026-06-01)** Option A locked. `src/space/map/cosmosSpine.js` — the single
    source for the seed hierarchy: a `CosmosLocation { universeSeed, galaxySeed?,
systemSeed?, bodyId? }` carried together so nothing re-derives upward (the old
    flight `childSeed(systemSeed, 0x5a1)` inverted a child→parent, which is why map and
    flight disagreed). Downward builders `universeLocation/withGalaxy/withSystem/
withBody` enforce the dependency (withSystem throws without a galaxy). Lossless
    `locationToParams/locationFromParams` for the page handoff (until the runtime lands).
    Harness `cosmos-spine.test.mjs` (10) proves the documented chain matches the
    generators (a galaxy node's systemSeed == `childSeed(galaxySeed, index)`), the
    downward-only invariant, and param round-trips; wired into `test:fast`.
  - **(NEXT in Phase 0)** point the flight prototype's `buildSky` at a real
    galaxySeed from a `CosmosLocation` instead of `childSeed(seed, 0x5a1)`; have the map
    TRAVEL emit a `CosmosLocation` (universe+galaxy+system) so the loop shares one cosmos.
    Then the `game` state shape + scene-contract stubs.
  - **(DONE 2026-06-01)** flight `buildSky` now uses the real galaxy from a
    `CosmosLocation`; at boot it resolves the location from URL params (the map handoff)
    or synthesizes a real one (a universe galaxy near origin + one of its system nodes),
    so even standalone flight is a real child of a real galaxy. NEW SYSTEM jumps to a
    fresh real galaxy+system. The map's `triggerTravel` emits the full location
    (`locationOf(node)`) and the overworld TRAVEL navigates to flight with
    `locationToParams` — so picking a system in the map loads the EXACT system in the
    SAME galaxy. LAND carries the full location (u/g/s/b) alongside the seed/surface
    combat reads. **map↔flight cosmos is now unified** (no upward re-derivation anywhere).
  - **Comprehensive audit (2026-06-01):** over 576 real universe galaxies every location
    round-trips losslessly through params and the galaxy is always a real universe node;
    generators 0-issue over 1500 galaxies (core at origin, in-disc, on-structure,
    deterministic) + universe (1/chunk, min nbr ~1.85, 0 overlap/orphan, Lite node-free);
    shared render byte-identical to baseline (`194714409`/`2530356191`/`2028988260`);
    GalaxyMap API incl. new `triggerTravel`/`locationOf` exercised no-throw; flight
    boots into a real system, MAP/NEW work, combat parses the longer LAND URL and shows
    TAKE OFF (handoff intact); `test:fast` all green (cosmos-spine 10, space-map 29); only
    the guarded `childSeed(seed,0x5a1)` _fallback_ remains, no orphaned imports.
  - **(DONE 2026-06-01)** the `game` state spine + Scene contract stubs:
    `src/game/gameState.js` (`createGameState(rootSeed)` — deterministic ship spec +
    crew from their real generators, location a bare universe address; persistent
    ship/crew/progress/location crosses transitions in memory, seed-derived is rebuilt,
    transient stays in the scene; descend helpers carry the downward-only invariant) and
    `src/game/Scene.js` (the raw-canvas `enter/update/render/exit` + `pointer*`/`wheel`/
    `keyInput` interface, `requestTransition`, `isScene`; GalaxyMap is the reference
    scene). Harness `game-state` (10, in test:fast). **PHASE 0 COMPLETE.**
- **Phase 1 — runtime harness.** Build the SceneManager + shared display buffer + input
  layer as a new thin runtime (its own entry, e.g. `prototypes/shell.html` first, so the
  live app is untouched). Mount ONE existing scene in it cleanly — the map (`GalaxyMap`,
  already contract-shaped) — to prove the contract end-to-end. Verify identical to the
  standalone overworld.
- **Phase 2 — migrate flight.** Port the flight prototype into a flight scene module on
  the runtime (drop its private buffer/loop/input; keep all flight logic). The map↔flight
  loop now closes in-memory: map TRAVEL → flight scene for that `systemSeed`; stargate →
  warp transition → map scene. Verify against the standalone flight prototype.
  - **Survey (2026-06-01):** the prototype is ~2235 lines, ~55 top-level functions over
    module-level state. It OWNS (the runtime now provides, so strip): `resize()` +
    `canvas.width/height` (211-221), the `frame(now)` RAF loop (2215), and canvas/window
    input listeners (pointer/wheel/key at 1860-1971). It also has **DOM controls** (HTML
    buttons MAP/ORBIT/LAND/NEW/TUNE/FIGHT/DUEL/SWITCH + touch thumbsticks at 2116-2180)
    and an in-flight **schematic-map overlay** (`openMap/closeMap/drawMap`, the `map.open`
    pause branch) — these are flight's own, NOT the galaxy map. The loop body is clean:
    `step(dt)` (sim) + `updateHud()` + `render()`, with a `map.open` pause branch — maps
    directly onto Scene `update`/`render`.
  - **Plan (sub-staged, each verified vs the standalone prototype before the next):**
    (2a) extract the script into `src/space/flightScene.js` as a real FlightScene (replace
    the placeholder), keeping all ~55 functions intact, operating on scene-instance state
    instead of module globals; `update(dt)=step` (or the map.open pause), `render()`.
    No DOM controls yet — verify it draws + flies + sky/system correct under the runtime
    loop. (2b) Scene owns its DOM: create/show the HTML buttons + thumbsticks on `enter`,
    hide/remove on `exit` (Option 1 — preserves the working controls; the runtime handles
    canvas input, the scene its own DOM). Verify MAP/ORBIT/LAND/FIGHT/DUEL/thumbsticks.
    (2c) transitions: stargate orbit → `requestTransition('map', warp)`; the map→flight
    warp already lands here. LAND → in-memory surface scene (Phase 3 target) instead of
    the URL reload. Verify the full loop. Then deep-audit + byte-check the standalone
    prototype still matches (it stays a dev harness).
  - **2a execution recipe (worked out 2026-06-01, ready to run):** the body to relocate
    is lines ~210-2201 of the prototype (state + ~55 fns), EXCLUDING the import block
    (164-208) and the boot/loop (2203-2232). Concrete counts: `ctx` 126 refs, `W` 40,
    `H` 37, `canvas` 12 — too many to `this.`-prefix, so **keep `ctx`/`W`/`H` as closure
    vars inside the scene factory** and assign them at the top of each `render(ctx,W,H)`
    and `update` from the runtime's args; the ~55 fns reference the closure vars unchanged.
    STRIP: the buffer block (211-221 `canvas`/`ctx`/`VIRTUAL_H`/`resize`), the boot/loop
    (`resize()`, the resize listener, `frame(now)` + its rAF), and `performance.now`
    (use the runtime's dt). The `frame` body becomes the scene: `if (map.open) { fill;
drawMap(); } else { step(dt); updateHud(); render(); }` → `update(dt)` runs
    `map.open ? (pause) : step(dt)` and `render()` runs the matching draw. INPUT: the
    `gesture` pointer handlers (1640-1751) hold the steering/swipe + map-pan logic — keep
    the _functions_ (`joyUpdate`, `releasePointer`, `inJoyZone`, the pointer bodies) and
    call them from the scene's `pointerDown/Move/Up` (translate `e.clientX/Y` → the
    handlers; the runtime already passes client coords). DEFER to 2b (stub as no-ops or
    skip wiring): all `getElementById` button/thumbstick/tune-panel listeners (map-btn,
    orbit-btn, land-btn, new-btn, fight-btn, combat-mode-btn, switch-btn, tune-btn/close,
    copy-tune, sliders, the touch thumbsticks 1941-1960). `loadSystem`/`resolveLocation`/
    `buildSky` already use the spine — keep verbatim; `enter(game)` calls them from
    `game.location` instead of URL params. Verify: scene flies under the runtime
    (`shell.html` register FlightScene as 'flight'), sky/system correct, byte-ish match to
    standalone. Scratch transform built in /tmp this session (buffer strip done, input/DOM
    cut identified) — re-run from the prototype, don't trust the /tmp files (cleared).
  - **2a DONE + audited (2026-06-01).** `src/space/flightScene.js` (1958 lines) is the
    real flight prototype as a runtime Scene: ~55 fns kept verbatim inside `_setup()`
    closure; ctx/W/H from the runtime each frame; buffer/loop/listeners stripped;
    `enter(game)` drives the system from `game.location` (map handoff) else the scene's
    resolver; the 3 gesture handlers re-authored as `pointerDown/Move/Up` using the scene
    dpr. Verified in `shell.html`: map TRAVEL → FlightScene mounts the EXACT system
    (M16-DRIFT), renders identically to standalone, throttle (W) flies + fires the plume
    (STOP→CRUISE), in-flight map (M) toggles — ZERO errors. **Audit:** step/render/
    combatStep/drawShip/buildSky LOGICALLY IDENTICAL to the prototype (only diffs:
    `performance.now`→`Date.now`, lint `let`→`const`, prettier rewraps); all
    `getElementById` guarded; shared render hashes byte-identical; spine/generators/
    game-state 0-issue; test:fast exits 0; standalone prototype still boots (dev harness).
  - **Two carry-forward notes:** (1) `combatMode` is now `const` (its only reassignment
    was the deferred combat-mode button) — **2b must restore it to `let`**. (2) the real
    FlightScene has NO map-return yet (placeholder tap-to-return gone; stargate→map warp
    is 2c) — runtime loop is map→flight one-way until **2c** closes it.
- **Phase 3 — migrate ground combat.** Port combat into a surface scene module. _(The resulting on-foot `surfaceScene` was later DELETED in the [[Surface Integration Arc]], 2026-06-13; the surface is being rebuilt as the morph/rover traversal.)_
  orbit→LAND becomes an in-memory scene swap (no reload); TAKE OFF returns to flight in
  the same runtime, ship/crew state intact on `game`. Verify against the standalone
  combat prototype.
  - **Survey (2026-06-01):** `prototypes/combat-prototype.html` is ~4439 lines, 82
    top-level fns — the biggest port (≈2× flight). Global rebind counts: `ctx` 319, `W`
    46, `H` 8, `canvas` 27, `performance.now` 10. OWNS (runtime provides → strip): the
    canvas/buffer block (`getElementById('stage')` 411, `resize()` 442 with `canvas.width/
height`), the `tick(now)` RAF loop (4106/4433/4436), window/canvas input listeners.
    DOM controls (built on enter, removed on exit): HP bar `hp-fill`, `ammo-txt`,
    `wpn-line`, `enemy-cnt`, `swap-wpn`, `surface-btn`/`surface-label` (surface cycler),
    `joystick-zone`/`joystick-visual`, `tune-panel`/`tune-btn`/`tune-close`/`sliders`/
    `copy-tune`, and `takeoff-btn`. NOTE: unlike flight (buttons only), combat also has
    LIVE HUD-fill elements (`hp-fill` width, `ammo-txt`/`wpn-line` text) updated each frame
    — these route through a ctrlEls refs object too (no getElementById in the loop).
    ENTRY: parses `?seed`+`surface` (1905-1920) → `game.location` already carries these
    (systemSeed + bodyId), so `enter(game)` drives `skySeed = location.systemSeed`,
    `surfaceParam = location.bodyId`. EXIT: `arrivedFromFlight` gates TAKE OFF (3896-3904),
    which today does `history.back()` → becomes `requestTransition({to:'flight', location,
effect:'fade'})` (ship/crew persist on game; flight rebuilds from systemSeed).
  - **Recipe (same technique as flight 2a/2b, staged, each verified vs standalone):**
    (3a) extract the script to `src/space/surfaceScene.js` as a `SurfaceScene extends
Scene` — keep all 82 fns verbatim inside a `_setup(ctx,W,H)` closure (`const
self=this`); `ctx/W/H` closure vars assigned each `render()` via an exposed `setCtx`;
    strip buffer/loop/listeners; `performance.now`→`Date.now`. `update(dt)=tick body`
    (movement/combat/spawns), `render()`=draw. The 3 gesture/joystick handlers →
    `pointerDown/Move/Up` using scene dpr (like flight). Drive surface from
    `game.location` (systemSeed+bodyId). Verify it renders + the character walks/fights
    under the runtime. (3b) scene owns its DOM controls + LIVE HUD (build on enter via a
    `#surface-controls` bar + HUD; `bindControls(els)` so the loop updates hp/ammo/wpn
    through refs, no getElementById; teardown on exit). Verify HP/ammo/weapon-swap/surface-
    cycle/joystick. (3c) wire transitions: register SurfaceScene as 'surface' in the
    runtime; FlightScene `landAction` surface branch → `requestTransition({to:'surface',
location:{...,bodyId}, effect:'fade'})` instead of the URL reload; SurfaceScene TAKE
    OFF → `requestTransition({to:'flight', effect:'fade'})`. Verify the full
    flight→surface→flight loop with ship state intact, then deep-audit + byte-check the
    standalone still matches (stays a dev harness). **Risk: 319 ctx refs + live HUD — do
    NOT port in one commit; each sub-step ships verified or reverts.**
- **Phase 4 — schematic + star tier + Phaser handoff.** Mount the system schematic as
  the star tier of the map (retiring legacy `starMap`). Wire Phaser Title → runtime as
  the single handoff. The standalone prototype pages stay as dev harnesses (tuning),
  but the live app now runs the unified shell.

Each phase: prototypes remain runnable as standalone dev harnesses until their scene is
proven in the runtime, so we never have a half-migrated dead end. Commit per phase,
verify green, byte-check shared renderers unchanged.

## Known gaps (logged from the 2026-06-02 audit)

- **Player appearance isn't persisted; surface depends on stargaze running first.** _(SUPERSEDED 2026-06-13: the on-foot `surfaceScene` was deleted in the [[Surface Integration Arc]]; this gap is moot — the surface is being rebuilt as the morph traversal, which derives the look at enter from the deployed starfarer.)_
  The new-game pick (StargazeScene) sets the player's look by mutating the rig's
  live palette once (`setPalette(appearanceFor(chosen))`); `surfaceScene` reads
  that live palette. Nothing stores the look on `game.crew`. So (a) a page reload
  resets the player to the rig default, and (b) the only correct player look
  assumes stargaze ran before surface — true now (sole new-game path:
  stargaze → flight → land → surface), but the first thing to revisit when a
  load/continue path can reach surface directly. Fix: derive the look at
  `surfaceScene` enter from the deployed starfarer (`appearanceFor(getActive(game.crew))`)
  rather than the one-time mutation. See [[Starfarers]] KNOWN GAP for detail.

## Principles (carried from the rest of the bible)

- Gameplay stays raw-canvas (Critical Rules); Phaser stays the title shell.
- Determinism is sacred: same seeds, same cosmos — now derived through one shared spine.
- Persistent state lives on `game`; seed-derivable state is rebuilt, never serialized.
- One canvas, one loop, one input layer — kill the copy-paste divergence permanently.
- Migrate incrementally; standalone prototypes survive as dev harnesses until replaced.
