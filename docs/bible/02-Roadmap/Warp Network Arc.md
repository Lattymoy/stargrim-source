# Warp Network Arc

**Status:** PARTLY SHIPPED — Pieces 2 (planning UI, `902d1ec`) and 3 (black-hole gate,
`12c075f`) DONE; Piece 4 (universe pathways) open, and five items parked. Header added
2026-07-21 from the doc's own build plan.

Connected-node traversal with a path-planning UI, and inter-galaxy travel gated
behind the black-hole core. Builds on [[Space Map Arc]] (the three-tier map) and
[[Warp & Travel]] (the warp model travels the route graph). **Design LOCKED with
Mac 2026-06-18.** Pieces 1-3 shipped (warp committed from the cockpit MENU center button; zoom-out is
view-only + the black-hole core warps to the universe view); piece 4 (inter-galaxy
travel) pending. This doc is written to be
resumable cold -- every claim is anchored to current code.

## Vision (Mac, confirmed twice -- "absolutely correct")

**Within a galaxy.** The real vessel stays parked in its current orbit while you
PLAN. A **transparent ghost ship** plus a **colored branching path** preview the
route. Selecting a node that is not directly connected routes the path **multi-hop
through connected nodes** (it follows the branching path, it does not cut straight
there). The path **recolors as you move your selection**; commit and the real ship
flies the route.

**Across galaxies.** Zooming out is **view-only** -- you can look at other galaxies
but cannot travel. The only way across is **orbiting the black-hole core**, which
warps you and **auto-transitions to universe view**. There you use the _same_
planning UI (colored pathways + ghost ship) to pick a destination galaxy, warp, and
land on a **random outer-rim system** of that galaxy.

## How traversal works (grounded facts -- verified 2026-06-18)

**The two route graphs already exist and already render. None of this is missing data.**

- **Galaxy edges:** `buildLinkGraph(nodes, { coreSpokes: 4 })` (`linkGraph.js:25`)
  returns `{ edges: [i,j][], adj: number[][] }` -- an MST backbone (every node
  reachable) + short loops + 4 approach spokes to the **core (node index 0 = the
  black hole)**. Deterministic. `generateGalaxy` (`galaxyGen.js:260`) attaches it as
  `galaxy.edges` / `galaxy.adj` and the galaxy node carries `{x,y,systemSeed,starClass,mag}`.
  The galaxy tier RENDERS the edges as hyperlanes (`galaxyMap.js:483+`, faint lane + pips).
- **Universe pathways:** `rngEdges(nodes)` (`linkGraph.js:134`) -- a Relative
  Neighbourhood Graph (sparse, connected, ~2.5 avg degree), the inter-galaxy route web.
  Returns `[i,j][]` (no adj). Deterministic but computed per visible WINDOW (it is local
  -- a global graph over the endless field is not possible). `universeRender.js` RENDERS
  it. `universeGen.js` carries NO edges (just `universeChunk`/`queryUniverse` nodes).
- **Black hole = gateway:** every galaxy carries a central black hole; core = node 0
  (`galaxyGen` `isCoreBlackHole`, `hasBlackHole`; `isCoreSystem` is the shared check).

**The vessel state machine** (`transit.js`, PURE -- returns plain data, so it is
node-testable):

- `startOrbit(bodyId, posOf, tSec, T)` -> `{ mode:'orbit', bodyId, ang, ... }`.
- `selectTarget(state, targetId, posOf, tSec, T, starId)` -> begins a transit; no-ops if
  already orbiting / heading to `targetId`. `starId` (null in the map) is the keep-out body
  the transit chord lifts around.
- `stepTransit(state, dt, posOf, tSec, T)` -> advances; **on arrival flips transit -> orbit
  with `bodyId = toId`** (`transit.js:105`).
- `vesselPose(state, ...)` -> render pose.
- So the **current node** = `bodyId` when orbiting, `toId` when transiting; **arrival** =
  a transit->orbit flip in one step. `posOf(id)` must return `{x,y,r}` (`mapScene._posOf:126`).

## As-built

- **Core renders as its black hole (`6fff302`, corrected to the live field).** In the galaxy
  view the central core node (node 0, at (0,0)) draws as the SAME live black-hole field the
  player sees in-system (`renderBlackHoleField` in `src/space/celestial/blackHoleField.js`, the
  renderer `vesselScene` uses for the core body) instead of a star: node 0's star glow is skipped
  and the field is drawn live at the node (animated, time from `performance.now()`), over a dark
  radial clearing (radius `5*voidR`) because the galactic bulge is near-white at the core and the
  field's bright disk would otherwise wash out. `voidR = max(5, zoom*1.2)`. Fits the core being the
  warp-out gate, not a descendable system. The first pass used the wrong renderer (`renderBlackHole`,
  the celestial-index sprite) -- swapped to the field. Note `_ensureGalaxyTex` renders the galaxy
  texture with `BH_SIZE:0` + `POINTS:0`, so the texture has no black hole and nodes are drawn by
  galaxyMap's own loop -- that loop special-cases node 0.
  - **Superseded 2026-06-18 by the [[Galaxy Redesign Arc]]** (galaxy-map core look only; the
    warp-gate role is unchanged): the galaxy now renders black-hole-first -- `galaxyRender` carves a
    dark event-horizon void at the core, so the dark radial clearing above is **removed** (the carve
    provides the dark centre) and `voidR` is resized off the carve. The field renders **diskless**
    there (void + photon ring, no accretion disc).

- **Piece 3: black-hole gate (`12c075f`).** Zoom-out is view-only -- `galaxyMap._updateMode`
  no longer adopts a panned-over galaxy on zoom-in (fixes bugs #2 + #3); the return restores the
  galaxy zoom (`mapScene._lastMode`). Orbiting the core + the MENU button warps to the universe
  view (`galaxyMap.enterUniverse`, `cam.zoom = Z_CROSS * 0.5`). No ship is drawn at the universe
  tier yet, and there is no travel FROM the universe view -- both are piece 4.

- **Map controls -- MENU button for warp (`620253c`).** No DESCEND/WARP DOM buttons. The
  cockpit MENU center button is the map's context action via `mapScene.hudAction('bay:menu')`:
  commit a planned warp if one is active, else descend (condensed warp) into the orbited system.
  RECENTER (universe view) stays a DOM button. (`bay:menu` was previously inert in the map, so
  nothing else changed.) The center button renders as the shared HUD core dot -- no WARP/DESCEND
  label yet (would need a `surfaceHud` change; flag if wanted).
- **Piece 2: planning UI wired into the map (`902d1ec`).** Tap a system -> ghost + colored
  route preview, real ship parked; WARP commits to the multi-hop flight. `_planTo` previews
  `shortestPath`; `_drawPlan` renders the lane + pips + rings + the ghost (`_drawShip` gained an
  `alpha`); the `PLAN` const holds the look (the `WARP_PLAN` defaults). Look ported from the
  approved `prototypes/warp-planner.html`. Note: the galaxy camera is locked to the parked vessel
  (no pan while orbiting), so you can only tap on-screen systems; far travel is multi-hop via
  nearer systems. Revisit if planning needs free pan.
- **Piece 1: graph traversal (`c9d0a0c`).** Tapping a system routes the ship along the
  link graph, multi-hop, instead of a straight cut. Fixes bug #1 (could fly to unconnected
  nodes).
  - `shortestPath(adj, nodes, from, to)` (`linkGraph.js:203`): Dijkstra weighted by Euclidean
    edge length (geometrically shortest route along edges), O(n^2), deterministic (ties ->
    lowest index). Returns `[from,...,to]` inclusive, `[from]` if from===to, `null` if
    out-of-range/unreachable.
  - `mapScene`: `_route` (queued waypoint indices, init `:70`); `_flyRouteTo(best)` (`:517`)
    computes the path from the anchor (orbit bodyId / transit toId), queues `path.slice(1)`,
    and -- if orbiting -- starts the first hop; the update loop (`:174-182`) advances the
    queue on each orbit-arrival and re-routes on a fresh tap. `_flyToward` (`:494`) calls it.
    Falls back to a direct `selectTarget` if a galaxy lacks a graph.
- **Bug #4: arrival HUD flicker (`13874f1`).** `hudReboot` (`warpTransition.js`) strobed the
  cockpit chrome on/off with jitter over the settle -> softened to a clean alpha fade-in.

## Build plan (one piece at a time; solo-tune visuals in a prototype before wiring)

2. **Planning UI** (within a galaxy) -- **DONE (`902d1ec`).** Tapping a system PLANS a route
   (it no longer flies immediately): `mapScene._planTo` previews `shortestPath` from the parked
   node as a transparent ghost ship + a colored lane with marching pips + rings on the parked +
   destination systems (`_drawPlan`; look lives in the `PLAN` const = the `WARP_PLAN` defaults;
   `_drawShip` took an `alpha` for the ghost). The real vessel stays orbiting; a **WARP** button
   (shown while a plan is active, hidden mid-flight) commits via the piece-1 `_flyRouteTo`. Look
   ported 1:1 from + solo-tuned in `prototypes/warp-planner.html` (`warpPlanner`).
   _(2026-06-19 `d88d013`: that commit affordance is now the cockpit center medallion -- the
   standalone button was folded into the HUD bar -- and it reads **PLAN** while a route is staged
   (`CENTER_BY_CONTEXT.plan`, set when `_plan` is non-null); before that it fell through to the
   generic MENU, which is the quirk that prompted the fix. See [[Cockpit HUD]].)_
3. **Black-hole gate** -- **DONE (`12c075f`).** Fixed bugs #2 + #3: `galaxyMap._updateMode` no
   longer re-homes on zoom-in (the universe->galaxy branch dropped `pickHomeNear` + the seed
   swap), so zoom-out is view-only and zooming back in always returns to the home galaxy.
   Returning restores the galaxy zoom (`mapScene._lastMode` -> `cam.zoom = TRAVERSAL.ZOOM`). The
   gate: orbit the core (`mapScene._selectedIsCore`) + the MENU button -> `galaxyMap.enterUniverse()`
   opens the universe view. Inter-galaxy TRAVEL from there is piece 4.
4. **Universe pathways** -- the same planning UI over `rngEdges` at galaxy scale (already
   rendered by `universeRender`); select -> warp -> land on a random outer-rim system. NOTE the
   RNG edges are per-window/local, so inter-galaxy pathfinding needs a consistent edge set over
   the relevant window (decide when we get here).

## Open bugs / state

- #1 fly-to-unconnected-node: **FIXED** (piece 1).
- #4 post-warp flicker: **FIXED** (`13874f1`).
- #2 free galaxy-switch on zoom + #3 ship draws in another galaxy: **OPEN** -- both root in
  `_updateMode` re-homing (`galaxyMap.js:347-360`). Piece 3.

## Open questions / decisions (raise with Mac)

- **Route metric:** piece 1 uses geometrically-shortest (edge-length Dijkstra). Alternative is
  fewest-hops (matches "[[Warp & Travel]] cost scales with hops"). Easy to switch.
- **Transit keep-out at galaxy scale:** the map passes `starId = null`, so multi-hop transits
  can cross the core/black hole with no chord lift (pre-existing). Possible polish.
- **Planning visuals** (ghost opacity, path color ramp, recolor feedback): Mac's eye, solo-tune.

## Verifying without running the game (the test approach -- keep using it)

The live runtime CANNOT be run headless (the `__startRuntime`/Phaser boot + no DOM). So:

- `npm run build` (vite/rollup, ~14s) is the strong gate -- it bundles every file, so a broken
  import/syntax fails the build. Also run `npm run check` (lint + format + typecheck). Both are
  hard deploy blockers; the pre-commit hook runs `check`. NEVER `--no-verify`.
- **Pure modules are node-tested** with absolute imports: `node /tmp/x.mjs` importing
  `/home/claude/project-pace/src/...`. `linkGraph.js`, `transit.js`, and `generateGalaxy` are
  pure. Piece 1 was verified this way: (a) `shortestPath` over 1183 pairs across 7 galaxies
  (valid edges, correct endpoints, no revisits, deterministic, all reachable, edge cases); (b)
  an end-to-end traversal sim driving the REAL `startOrbit`/`selectTarget`/`stepTransit` with a
  galaxy's `adj`/`nodes`, asserting the ship orbits exactly the path nodes in order (48 routes +
  a mid-flight re-route). Re-run that style for any traversal change.

## Resume cold (checklist)

1. `git pull --rebase --autostash`; read this doc + the Dashboard active-arc line.
2. Last shipped: piece 1 (`c9d0a0c`). Next: piece 2 (planning UI) -- prototype first.
3. The graphs + state machine are in "How traversal works" above; the per-piece hooks + anchors
   are in the build plan. Re-grep anchors before editing (parallel sessions move line numbers).
4. Test via node (pure modules) + `npm run build`; you cannot playtest the runtime.

## Key files + anchors

- `src/space/map/linkGraph.js` -- `buildLinkGraph:25`, `rngEdges:134`, `shortestPath:203`.
- `src/space/map/galaxyGen.js` -- `generateGalaxy:260` (-> nodes/edges/adj; `buildLinkGraph` @289,
  coreSpokes 4); core = node 0.
- `src/space/map/mapScene.js` -- `_posOf:126`; vessel/route init ~68-70; update + arrival hook
  174-182; `_selectedLocation`/`_selectedIsCore` 202-209; ship draw ~304; `_flyToward:494`;
  `_flyRouteTo:517`.
- `src/vessel/transit.js` -- PURE; `startOrbit:44`, `selectTarget:60`, `stepTransit:84` (arrival
  flip @105), `vesselPose:123`.
- `src/space/map/galaxyMap.js` -- `_updateMode:340` (crossover; re-home @347-360), `pickHomeNear:83`,
  hyperlane render 483+, `Z_CROSS` 0.6.
- `src/space/map/universeRender.js` (renders `rngEdges`) / `universeGen.js` (no edges).
