# Warp Network Arc

Connected-node traversal with a path-planning UI, and inter-galaxy travel gated
behind the black-hole core. Builds on [[Space Map Arc]] (the three-tier map) and
[[Warp & Travel]] (the warp model travels the route graph). **Design LOCKED with
Mac 2026-06-18; build not started.**

## The vision (Mac, confirmed)

**Within a galaxy.** The real vessel stays parked in its current orbit while you
PLAN. A **transparent ghost ship** plus a **colored branching path** preview the
route. Selecting a node that is not directly connected routes the path **multi-hop
through connected nodes** to reach it (it follows the branching path, it does not
cut straight there). The path **recolors as you move your selection**; commit and
the real ship flies the route.

**Across galaxies.** Zooming out stays **view-only** -- you can look at other
galaxies but cannot travel. The only way across is **orbiting the black-hole core**,
which warps you and **auto-transitions to universe view**. There you use the _same_
planning UI (colored pathways + ghost ship) to pick a destination galaxy, warp, and
land on a **random outer-rim system** of that galaxy.

## Grounded facts (the graphs already exist -- verified 2026-06-18)

- **Galaxy edges:** `buildLinkGraph(nodes, { coreSpokes: 4 })` in `linkGraph.js`
  returns `{ edges: [i,j][], adj: number[][] }` -- an MST backbone (every node
  reachable) + a few short loops + 4 approach spokes to the **core (node index 0,
  the black hole)**. Deterministic. `galaxyGen` attaches it as `galaxy.edges` /
  `galaxy.adj`. The galaxy tier already RENDERS these as hyperlanes (`galaxyMap.js`
  ~481-495, "the warp graph").
- **Universe pathways:** `rngEdges(nodes)` in `linkGraph.js` -- a Relative
  Neighbourhood Graph (sparse, connected, ~2.5 avg degree), the inter-galaxy route
  web. Returns `[i,j][]` edges only (no adj). Deterministic. `universeRender.js`
  already RENDERS them.
- **Black hole = gateway:** every galaxy carries a central black hole; the core node
  is the designed "galaxy-exit gate" (`galaxyGen` `isCoreBlackHole`, `hasBlackHole`).
- So none of this is missing data. The bugs are that traversal IGNORES the galaxy
  graph and the universe crossover SWITCHES galaxies for free (see [[Space Map Arc]]
  audit). This arc enforces the graphs + builds the planning UI + the black-hole gate.

## Build plan (one piece at a time)

1. **Connectivity + pathfinding** (within a galaxy) -- **DONE (`c9d0a0c`).** `shortestPath`
   (Dijkstra over `galaxy.adj`, edge-length weighted, deterministic) + the map walks the
   route hop by hop. Kills the "fly to unconnected nodes" bug. Pure logic, node-tested.
2. **Planning UI** (within a galaxy): transparent ghost ship + colored branching path
   that recolors on selection; commit to fly. Solo-tuned in a prototype first.
3. **Black-hole gate:** orbit the core -> warp -> auto-transition to universe view; make
   zoom-out view-only (stops the free galaxy-switch; also fixes the ship-in-other-galaxy
   bug). The crossover (`galaxyMap._updateMode`) stops calling `pickHomeNear` to re-home.
4. **Universe pathways:** the same planning UI over `rngEdges` at galaxy scale; select ->
   warp -> land on a random outer-rim system of the destination.

## Done so far

- **Piece 1: graph traversal (`c9d0a0c`).** Tapping a system routes the ship along the
  hyperlane graph (multi-hop) instead of a straight cut. `shortestPath` in `linkGraph.js`
  (Dijkstra over `adj`, edge-length weighted, deterministic); `mapScene` queues the
  waypoints (`_route`) and advances on each orbit-arrival, re-routing on a fresh tap.
  Verified in node: 1183 path pairs across 7 galaxies + 48 end-to-end traversals against
  the real transit core (the ship orbits exactly the path nodes in order; re-route converges).
- **Arrival HUD flicker fixed (`13874f1`).** Tangential but found while auditing this:
  `hudReboot` strobed the cockpit chrome on/off with jitter over the settle (read as the
  solar-system view "flickering in and out" after warping); softened to a clean fade-in.
