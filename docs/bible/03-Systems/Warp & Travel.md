# Warp & Travel (Stargrim)

**Status:** DESIGN — the **model is LOCKED** and **both route webs are AS-BUILT**
(galaxy + universe, the pixel-hyperlane look, 2026-06-16). The **warp transition
(visual + audio) is LOCKED** (prototype, 2026-06-17). Still **OPEN**: the economy
numbers, the galaxy→universe gate, Warp Cores, and the fog/cost wiring. The solar→galaxy
warp is **IN-RUNTIME**. Started 2026-06-16.

How the player crosses space. **There is no fuel** in Stargrim (Mac's call) —
**warping** is the cost model, and **Warp Cores** are the currency. Cores are the
**first new item** in the game and the facilitation of travel.

> Labels: **AS-BUILT / IN-RUNTIME** = shipped in code. **LOCKED** = settled with
> Mac. **PROPOSED** = drafted, change freely. **OPEN** = unresolved, do not invent
> past it.

---

## Two axes of movement (LOCKED)

Travel is two different kinds of move:

**Vertical — zoom out a tier. Free, position-gated.** Return to the centre of your
current structure to ascend:

- **Solar → galaxy:** orbit a star. **IN-RUNTIME** (the vessel view's WARP leaves
  the system to the map).
- **Galaxy → universe:** sit at the **galactic core** (now always a black hole: the in-system core body you descend toward, see [[Universe Objects]]). **OPEN** (gate not built).

No item, no cost — purely where you are.

**Lateral — jump to a sibling. Costs Warp Cores, linked neighbours only.**

- **Solar → solar** (within a galaxy): a core, to a **linked** system.
- **Galaxy → galaxy** (within the universe): a core, to a **linked** galaxy.
- **Cost scales with hops** — a route across several links costs more cores than a
  single jump.

The **link graph IS the route network**: you can only warp to a neighbour you are
linked to, and can **see** (fog of war, below).

---

## The route network — links + fog of war

- **Universe (galaxy↔galaxy): AS-BUILT.** `linkGraph.rngEdges` builds a deterministic
  **Relative Neighbourhood Graph** over the galaxy field (edge iff nothing sits in the
  lune between two galaxies) — connected, sparse, organic, and computable from each
  galaxy's neighbourhood so it works on the **infinite chunked field** without a global
  MST. `universeRender` draws it, cached per padded chunk-range (no flicker on pan).
  **Look (LOCKED 2026-06-16):** the same **pixel hyperlane** as the galaxy tier, so the
  two read as one system. Mac-approved.
- **Galaxy (system↔system): AS-BUILT.** `linkGraph.js` builds a deterministic
  MST backbone (every system reachable) + a few loops + **4 spokes into the core**;
  `generateGalaxy` carries it, `galaxyMap` draws it. **Look (LOCKED 2026-06-16):**
  a **pixel hyperlane** — a faint lane with crisp travel-pips marching along it (a
  star-chart, not plain lines), Mac-approved.
- **Fog of war (LOCKED):** the network is **fogged** — you do not see the whole web.
  **Piloting** lifts it (below). You can only warp along links you can see, so sight
  gates where you can go.

---

## Warp Cores — the first new item

- **Sources — a mix (LOCKED):**
  - **Found / looted** — rare; the exciting drops (the precious part).
  - **Crafted** and **Bought** — both **dependable fallbacks**: when finds dry up you
    can always work toward one, so a player is **never hard-stranded**.
- **Feel (LOCKED):** precious to **spend**, never impossible to **get**. The find
  rate is not the wall.
- **Spend:** cores per lateral jump — the **REACTOR** powers the warp and the
  REACTOR's **Engineering** sets the cost ([[Vessel Management]]); more hops, more
  cores (above).

**OPEN economy knobs** (settle when we build it): base cost per hop, found drop rate,
the crafting recipe, the vendor price, the carry limit. Only the economy's **shape**
(mixed sources, precious-but-not-blocking) is locked — the numbers are all OPEN.

---

## Stat ties (per [[Vessel Management]]; into the parked stat model)

Warp wires into two of the four Starfarer **aptitudes** (assigned per-seat stats —
[[Starfarers]]). The module specifics are locked in [[Vessel Management]] (COMMAND +
REACTOR, 2026-06-16); the full stat model is still parked (Q4, [[Morph Design]]).

- **Piloting → sight (COMMAND seat).** Higher Piloting extends how far the
  **branching warp pathways** on the map are visible — more lookahead into the route
  tree. This **is** the fog-of-war reveal. Piloting **no longer sets ship speed**
  (that COMMAND role was retired 2026-06-16; travel is warp, not a speed/time cross).
- **Engineering → cost (REACTOR seat).** Warp between systems is **powered by the
  REACTOR** module; each jump consumes Warp Cores, and the REACTOR Starfarer's
  **Engineering** sets the cost — higher Engineering → cheaper warp (fewer cores).

Clean split: **Piloting (COMMAND) = how much of the route web you can read;
Engineering (REACTOR) = how cheaply you can cross it** — where you *can* go vs the
*cost* of getting there.

**OPEN / reconcile when the stat model lands:**

- Routes belong to **Piloting** now; whether **Wayfaring** keeps a body scan /
  detection role (its PROPOSED nav/scan in [[Starfarers]]) or is absorbed is OPEN —
  the two read as overlapping nav roles until the stat model resolves it.
- The [[Starfarers]] Piloting row is updated to the route-visibility role; the old
  "speed / fuel-range" framing is gone (no fuel, speed retired).

---

## Integration status

| Piece                                            | State                                       |
| ------------------------------------------------ | ------------------------------------------- |
| Solar → galaxy warp (orbit star → WARP → map)    | **IN-RUNTIME** (`vesselScene.js`)           |
| Universe galaxy↔galaxy link web                  | **IN-RUNTIME** (`linkGraph.rngEdges` RNG, hyperlane look) |
| Galaxy system↔system link-graph + lines          | **IN-RUNTIME** (`linkGraph.js`, MST + loops + 4 core spokes) |
| Galaxy → universe gate (galactic core)           | **OPEN**                                    |
| Warp Cores (item, sources, cost, carry)          | **OPEN — design locked, unbuilt**           |
| Fog of war + Piloting reveal                     | **OPEN**                                    |
| Engineering cost factor                          | **OPEN**                                    |

---

## Why travel at all

**OPEN.** The reason to cross space is still the unknown — exploration is the
placeholder pull while the game systems develop. The warp _mechanics_ (cost, cores,
stats) can be built without the _motivation_ locked; the "why" lands as the loop
fills in.

---

## The warp transition — visual + audio (LOCKED 2026-06-17)

The look + sound of a jump, locked to Mac's eye. Prototype:
`prototypes/warp-sequence.html` (vite `warpSequence`). Tier-agnostic — one
treatment serves every crossing.

**Shape (simplified):** charge -> punch -> arrive. The old busy layers (the
full-screen fracture-tear, warp-tunnel, cockpit-UI warp, chroma fringing,
telemetry) are OFF; the recognisable flow + pacing stay.

**Streaks:** the **real background stars** (captured positions, not a synthetic
field) stretched directionally toward a point AHEAD of the ship — **no radial
burst around the ship** — and **masked off every body** (sun / planet / galaxy
core), so a streak never crosses a body.

**Ship warp:** an engine-core bloom that builds with the burn, the hull
stretching forward into a blue-white **light-lance**, and a detailed **FTL rip**
(hot core + glow halo + crackling arcs + punch-through flare) the ship lances
into. Launch window ~900ms so the tear has room; streaks thinned so the additive
bloom does not flood it.

**AI audio (ElevenLabs, in `public/audio/signature/`):** the full arc —
**buildup** `warp-charge.mp3` (spool-up through the charge) -> **jump**
`warp.mp3` (the punch) -> **arrival** `warp-arrival.mp3` (drop-out resolve on
settle). All preloaded at init; the `aiAudio` toggle gates the old procedural
voices off.

**Tuning:** Mac's COPY TUNING is folded into the prototype defaults (filaments
off, preShake 2, shipStreak 2 for the long lance, flicker 0.1, the tear set).
**Re-tuning this requires Mac's approval.**

**Extracted to a runtime module (2026-06-17):** `src/space/warp/warpTransition.js`
is the locked sequence as a parameterized module — `startWarp({fromBackdrop,
toFrame, stars, bodies, mode, onComplete})` / `tickWarp` / `renderWarp` /
`warpDone`, `full` + `condensed` modes, AI-audio arc, deps on the real `src/ui`
HUD + promoted Title/Header fonts. Gate-passing; verified to reproduce the lock
standalone. The prototype stays the locked tuner. (**Option B dropped** — galaxy
↔universe keeps the seamless continuous zoom-out; the warp plays at the discrete
jumps only.)

**Wiring plan (the remaining integration, resumable):**
- **Aspect (resolved — parity, no letterbox; verified 2026-06-17):** the warp
  renders at a **dynamic width** (`warpW = RH × viewport aspect`, height fixed at
  `RH=640`). 9:16 portrait is exactly 360×640 (the lock, untouched); wider aspects
  widen the field (sun centred, streaks + cockpit HUD fill the extra width). The
  blit fills the viewport uniformly — no bars, no distortion, mobile or desktop.
  Module exports `warpWidthFor(viewW, viewH)` + `WARP_REF_H` so `warpContext` +
  the dest render at the SAME `warpW × RH`.
- **`VesselScene.warpContext()`** (new): render the system **ship-less** at
  360×640 (add a `skipVessel` flag to `render()` skipping the `renderVesselInto`
  at ~735) + collect the starfield positions (add a `collect` array to
  `_drawStars`, the seeded 160-star loop at ~675, pushing `{x,y,b}`) + project the
  star + planets to `{x,y,r}` (via `_project` + `_bodyWorldRadius`·zoom·BODY_PX).
  Returns `{backdrop, stars, bodies}`.
- **MapScene** (dest): render the galaxy at 360×640 for the `toFrame` (its
  `render(ctx, 360, 640, game)`, captured once at warp start).
- **Runtime** (`src/game/Runtime.js`): replace the 620ms galaxy-expand `_warp`
  block (~188-218) — in `goto(effect:'warp')` grab `prev.warpContext()` + capture
  the dest at 360×640, then `startWarp(...)`; in `_tick`, drive `tickWarp(dt)` +
  letterboxed `renderWarp`, end on `warpDone`/`onComplete`. Import the module.
- **Routing:** solar↔galaxy = `full`; system→system + galaxy→galaxy = `condensed`
  (pass `mode` in the transition request; `VesselScene` already requests
  `{to:'map', effect:'warp'}` at ~845/1034/1050).
- **loc/HUD (follow-up):** the module renders its own cockpit chrome with
  stand-in names (KEPLER-442 etc.); inject the real `loc`/`hudState` (or layer the
  real persistent HUD) so in-game shows real system/galaxy names.
- **Verify:** in-game parity — drive a real solar↔galaxy warp headlessly,
  screenshot vs the locked frames.
