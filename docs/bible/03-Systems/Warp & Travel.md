# Warp & Travel (Stargrim)

**Status:** DESIGN — the **model is LOCKED** and **both route webs are AS-BUILT**
(galaxy + universe, the pixel-hyperlane look, 2026-06-16). The **warp transition
(visual + audio) is LOCKED** (prototype, 2026-06-17). **Warp Cores are now
IN-RUNTIME** (2026-07-19: the MVP below is wired — a hop costs a core, an empty
purse halts the route, the medallion reads NO CORES). The **NEUTRON GATE
network is IN-RUNTIME** (2026-07-19) — see [[Universe Objects]] § Neutron gates.
Still **OPEN**: the economy numbers (drop rate, craft, buy), the galaxy→universe
gate, and the Piloting fog reveal. The solar→galaxy warp is **IN-RUNTIME**.
Started 2026-06-16.

How the player crosses space. **There is no fuel** in Stargrim (Mac's call) —
**warping** is the cost model, and **Warp Cores** are the currency. Cores are the
**first new item** in the game and the facilitation of travel.

> Labels: **AS-BUILT / IN-RUNTIME** = shipped in code. **LOCKED** = settled with
> Mac. **PROPOSED** = drafted, change freely. **OPEN** = unresolved, do not invent
> past it.

---

## Two axes of movement (LOCKED)

Travel is two different kinds of move:

**Vertical — ascend a tier. Free, position-gated.** Return to the centre of your
current structure to ascend:

- **Solar → galaxy:** orbit a star. **IN-RUNTIME** (the vessel view's WARP leaves
  the system to the map).
- **Galaxy → universe:** sit at the **galactic core** (now always a black hole: the in-system core body you descend toward, see [[Universe Objects]]) and warp. **WIRED** as an instant view-switch (`enterUniverse`, fired from the bay menu when orbiting the core); this is the sole access since the zoom-out preview was removed 2026-06-18. The polished cinematic gate (matching solar→galaxy) is still **OPEN**.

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
- **Fog of war (LOCKED; re-keyed 2026-07-24):** the network is **fogged** — you do
  not see the whole web. The **SENSORS module's grade** lifts it: visible hop radius
  1..whole-galaxy ([[Grade System]]), visited systems stay revealed forever. You can
  only warp along links you can see, so sight gates where you can go. (The old
  Piloting reveal is retired with the aptitude set.)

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
(mixed sources, precious-but-not-blocking) is locked -- the numbers are all OPEN.

---

## As-built (MVP -- 2026-06-20 designed, 2026-07-19 WIRED)

The first build slice simplifies the locked model **additively** -- the full economy
drops in later, never a teardown:

- **Item:** a Warp Core is a `kind:'warpcore'` cargo item (the [[Inventory]] slot
  panel), held in `ship.cargo`.
- **Cost:** a **flat 1 core per lateral jump** -- both **solar** (system->system) and
  **galaxy** (galaxy->galaxy, the black-hole-core descent `mapScene._descendThroughCore`).
  Deducted on the jump, **blocked at 0** with feedback. The hop-scaling and the
  REACTOR / Engineering cost factor are **deferred**.
- **Source:** **combat drops only** for now -- a rare roll on an enemy kill, swept up
  at the arena clear (the loot loop in [[Economy & Loot]]). Crafted + bought stay unbuilt.
- **Stock:** starts with a small stash (~3) so a first warp is possible before any
  find. Tunable.
- **Vertical stays free** (orbit star -> WARP -> map; the core descent's tier-ascent
  role), per the two-axes model above.

**As wired, 2026-07-19** (`src/space/warpCores.js` — the one place cores are
counted or spent):

- **THE HOP IS THE UNIT.** A route across the link graph is several system->system
  jumps and **each is charged as it starts**. A purse that cannot cover the whole
  route does not fail at the door: it carries you as far as your cores reach and
  **HALTS you at the last system you made**. The purse is the range — which is
  what a flat per-jump cost means over a multi-hop graph.
- **The core descent costs one** warp core, blocked at zero. (`CORES_PER_DESCENT` never existed as a named constant; the cost lives in the descent path itself.)
- **`spendCores` is all-or-nothing**: a short purse changes nothing at all, so no
  caller can leave the ship half-paid. Emptied stacks are removed, never left at
  qty 0.
- **Feedback is the medallion**, not a toast (the HUD has no toast channel and
  this needed no new subsystem): with a route staged or the core selected and an
  empty purse, the context button reads **NO CORES** — the refusal is read
  *before* the press rather than being a press that silently does nothing.
- **The NEUTRON GATE warp is FREE.** A return valve you can be stranded outside
  of is not a return valve, so the rope home always works whatever the purse
  says. (Fable's call, 2026-07-19 — reversible, one constant.)
- Suite: `test-harness/tests/warp-cores.test.mjs` (21 asserts at ship, 23 today).

---

## Stat ties (reconciled to [[Grade System]], 2026-07-24)

The aptitude set is retired; module grades carry the warp roles, boosted by the
stationed crew member's Proficiency:

- **SENSORS → sight (LIVE, Grade Arc S5).** The SENSORS grade sets the
  fog-of-war hop radius (1..whole galaxy); visited systems stay revealed
  forever; render and route-targeting are both gated. Proficiency at P5+ adds
  a step (the seat read pending).
- **REACTOR → cost (LIVE, Grade Arc S5).** A jump costs one core flat; the
  REACTOR grade is the chance a hop **consumes no core** (0..50%). Starting a
  route still needs a core in the purse (the NO CORES door); the roll fires
  per hop as it starts, so a lucky reactor can stretch a short purse PAST its
  count mid-route -- the free jump carries you further than the cores you
  hold, never from zero at the door.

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
| Galaxy → universe gate (galactic core)           | **REMOVED 2026-07** — the universe view is gone (`galaxyMap.js`: *"always 'galaxy' now (universe view removed)"*). Replaced by the black-hole-core descent into a new random galaxy (`mapScene.js`). No `enterUniverse` exists. |
| Warp Cores (item, sources, cost, carry)          | **BUILDING** (2026-06-20): cargo item, flat 1/lateral jump (solar + galaxy), combat-drop source; scaling + Engineering deferred |
| Fog of war + Piloting reveal                     | **OPEN**                                    |
| Engineering cost factor                          | **OPEN**                                    |

---

## The travel clock — what a jump COSTS (2026-07-20)

Warping has always cost a **Warp Core** to leave. Since `504c98b1` it also costs
**glint to arrive.**

`src/game/travelClock.js` holds `gameState.progress.systemsVisited`, the counter
crew wages are denominated in. `advanceTravel(game, prevSystemSeed)` ticks it on
ARRIVAL AT A NEW SYSTEM and settles the payroll that has come due, returning what
was paid, who walked out, and what it cost.

Wired at `Runtime`'s scene transition (`Runtime.js` ~170), because that is the
single place a location is committed: read the old system before `setLocation`,
advance after. **Moving between bodies inside one system is not travel** and does
not tick, so landing and taking off are free.

**This is what closes the loop.** Cores buy distance; wages charge for it. And
per [[Starfarers]] crew are not labour but LIVES -- the injury / perma-death model
means a roster is how many bad rolls you can absorb -- so running dry on glint does not just
cost money, it costs the buffer between you and the end of the run. When the last
starfarer walks out, `isRunOver()` is true.

It also opposes [[Extraction & Materials]]' danger meter rather than duplicating
it: **the clock charges you for MOVING, danger charges you for STAYING.** Sitting
still keeps the payroll cheap while the ground gets deadlier; running hard keeps
the ground quiet while the crew bleed you. Neither is free, which is the tension
the whole game sits on.

Gated by `test-harness/tests/travel-clock.test.mjs` (13 assertions), proven red
against three silent-failure classes: payroll never debiting, the clock ticking on
any move, and departures never applying.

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
standalone. The prototype stays the locked tuner. (**Option B dropped** — the warp plays
at the discrete jumps only. NB: the galaxy↔universe seamless zoom-out this references was
later removed, 2026-06-18; the universe is now reached via the black-hole-core warp.)

**Integration status (2026-06-17):**

**DONE + verified in-game** (the vessel→map vertical cinematic):
- **Aspect — parity, no letterbox:** the warp renders at a **dynamic width**
  (`warpW = RH × viewport aspect`, height fixed at `RH=640`). 9:16 portrait is
  exactly 360×640 (the lock); wider aspects widen the field (sun centred, streaks
  + cockpit HUD fill the width); the blit fills the viewport uniformly — no bars,
  no distortion, mobile or desktop. Exports `warpWidthFor(viewW, viewH)` +
  `WARP_REF_H` so the scene context + dest render at the matching size.
- **Cockpit chrome matches the live bar (`770c879` + `f16f066`):** the warp draws its OWN
  cockpit HUD at the `RH=640` frame, so to stop the bar shrinking / switching profile the moment
  a warp starts, the Runtime hands `startWarp` `chromeScale = WARP_REF_H / VIRTUAL_H` (the size
  match, the 640-vs-568 reference gap) + `chromeW = this.W` (the destination buffer width, the
  `mobile`/`desktop` profile match); the chrome builds its cfg via the same `cfgFor(chromeW,
  chromeScale)` the live HUD uses. See [[Cockpit HUD]] (Scaling).
- **Pinch lens around the ship (`8aa2242`):** a subtle wormhole-style bend -- the backdrop +
  star-streaks compress radially inward within a disc on the hull as the drive charges, so space
  appears to draw toward the ship. `drawPinchLens` (concentric scaled slices, same family as
  `drawDistorted`) reads a pre-ship snapshot of the field (`lensBuf`) and warps it; the ship +
  its glow/tear draw crisp on top. Ramps in on charge, holds through countdown, releases on
  launch (`lensK`); off in idle/distort/settle. Both warp modes carry it -- the full sequence
  holds it through the countdown, the condensed sequence (no countdown) is a quick charge ->
  launch pulse. Tuned values live in the `WARP_LENS` const
  (set in `prototypes/warp-lens.html`: radius / strength / edge softness / ring count).
- **`VesselScene.warpContext(W, H)`:** renders the system **ship-less** at W×H
  (`render()` takes `opts = {skipVessel, collectStars}`; `_drawVessel` is skipped;
  `_drawStars` pushes `{x,y,b}`) and projects the star + planets to `{x,y,r}`
  (star r ×1.8, planet ×1.3 for the glow margin). Returns
  `{backdrop, stars, bodies}`. The warp owns its lancing ship; the scene supplies
  a ship-less backdrop.
- **Runtime** (`src/game/Runtime.js`): `goto(effect:'warp')` captures
  `prev.warpContext(warpWidthFor(W,H), WARP_REF_H)` BEFORE teardown, then after
  `next.enter` captures the dest at live size (the module scales it uniformly —
  same aspect) and calls `startWarp(...)`; `_tick` drives the module
  (`tickWarp`/`renderWarp`, ends on `warpDone`). The old 620ms galaxy-expand is
  KEPT as the fallback for scenes WITHOUT `warpContext`. `_warpModule` flag.
- **Audio:** the module resolves audio against the Vite base
  (`import.meta.env.BASE_URL` → `…/audio/signature/…`), so the 3-sound arc loads
  in-game; a page-relative `../audio` path 404'd from the site root (fixed).
- **Audio hardening (2026-06-17 audit):** the warp audio is now preloaded the
  moment a warp-capable scene (one exposing `warpContext`) enters — the Runtime
  calls `preloadWarpAudio()` after `next.enter`, so the first warp's charge
  buildup is not silent. (`loadWarpAudio` was only called at the charge phase, and
  it decodes async while the charge sound fires synchronously at phase start, so
  on the first warp the buffer did not yet exist.) `stopAllAudio()` now also stops
  `_chargeSrc` (the buildup buffer source); it previously stopped only the synth
  voices, so an interrupted warp could leave the buildup playing. Verified: the 3
  signature mp3s fetch on the first warp-capable scene entry, before any warp;
  both warp directions still complete clean, no errors.
- **Verified:** drove a real `flight → goto('map', effect:'warp')` headlessly
  (390×844 portrait): the locked composition renders over the REAL system (sun +
  planets, ship-less), audio loads (no 404), the sequence completes to the map,
  no runtime errors.

**REMAINING:**
- **map→flight descend — DONE (2026-06-17):** the inward jump plays the locked
  warp as a CONDENSED cinematic (~2s, no countdown) instead of the galaxy-expand
  fallback. MapScene gained a `warpContext`: renders the ship-less galaxy view at
  the warp's render size (viewport restored after; `render()` only touches
  `_W/_H`, so `cam`/`mode` are safe), plus a seeded per-galaxy streak field; no
  large bodies to mask at galaxy scale, so `bodies: []`. `mapScene.js` requests
  `warpMode:'condensed'`. The chrome's from→to name transition reads
  galaxy→destination-system for this direction. Verified in-game (galaxy
  PCG-1OIFDIA → system KS6-OBSIDIAN; uses the module not the fallback; arrives at
  flight; no errors). PACING: condensed was chosen for an arrival feel (a
  countdown reads as "prepare to launch", which fits leaving, not arriving);
  flipping to `full` (symmetric with the outward warp + the solar↔galaxy=full
  framing) is a one-line change in `mapScene.js` — OPEN for Mac's pacing lock.
  Other knob: stream the galaxy's real system nodes instead of the generated field.
  (The `STATE.withShip` ship-less knob was **removed** -- `f1f2c85` -- with its dead
  branches + direction labels collapsed; the warp always carries the ship now.)
- **Navigation reality:** the only discrete scene jumps are flight↔map. There is
  no separate "system→system" / "galaxy→galaxy" transition — picking a system on
  the galaxy map and warping in IS the map→flight descend (above). Galaxy→galaxy
  would need universe-level travel that isn't built (see the Galaxy→universe gate,
  OPEN). Note (2026-06-17): the map itself is now a **piloted vessel space** -- you
  orbit a system, fly the ship between systems, and DESCEND in (that descend IS the
  map->flight warp); see [[Space Map Arc]] § Galaxy ship-traversal.
- **loc/HUD names — DONE (2026-06-17):** the warp chrome pulls real from/to
  location labels from the scenes' `hudState()` (origin system early -> dest
  galaxy at arrival); verified in-game (E82-VERTEX -> PCG-1OIFDIA, no stand-ins;
  in-game sub is null, so name-only, matching the real HUD). Stand-ins kept only
  as a fallback. The HUD-overlay option that would also remove the brief
  chrome-vs-realHUD swap at the warp boundaries is still open if wanted.

**Module ↔ prototype divergence (note):** `src/space/warp/warpTransition.js` (the
runtime module) has diverged from `prototypes/warp-sequence.js` (the locked LOOK
reference): the module added responsive `warpW`, `fromLoc`/`toLoc` injection, and
the audio preload + `stopAllAudio` completion, and a ship-pose ease (the ship
glides from its actual scene position to the launch anchor over the charge instead
of snapping to centre; `warpContext` returns `shipStart`, threaded via Runtime to
`startWarp`) — none of which are in the prototype.
The module is the source of truth for the integrated warp. A future LOOK re-tune
should happen in the prototype with the *visual* delta ported INTO the module, not
a wholesale re-extract (that would drop the integration changes).
- **Glow-mask tuning:** the star body-r ×1.8 padding may want a tweak once Mac
  eyes a live warp (streaks clipping the sun glow).

## The descent transition: vessel to surface (LOCKED 2026-06-18)

The space-side beat of an arrival. LAND from the parked vessel no longer cuts
straight to the surface; it launches. A sibling of the warp transition above, built
on the same Runtime machinery. Look reference and standalone player:
`prototypes/descent-flight.html` (vite `descentFlight`). The runtime module is
`src/space/descentTransition.js`.

**Shape:** orbit, LAND, the morpher pod fires from the ship into the body, flash,
then the surface arrival is revealed and plays the descent. Over the parked vessel
frame the pod streaks from the ship's ACTUAL screen position toward the body it is
orbiting (flaming trail, white-hot head); a flash masks the scene swap; then the
surface scene's arrival descent takes over under its own flight. The pod is the
morpher leaving the mothership, which stays in orbit.

**Pod fires from the ship (Mac, locked):** the launch origin is the ship's real
pose, not a fixed anchor. `vesselScene.landContext(W, H)` (mirrors `warpContext`)
renders the parked frame WITH the ship and returns `{backdrop, shipStart, target}`:
`shipStart` from `_pose`/`_project` is the launch origin, `target` is the orbited
body's screen position (`_landableBodyId`, `_objs`, `_project`), the pod's aim.

**Module** (`src/space/descentTransition.js`): `startDescent({backdrop, shipStart,
target, toFrame, viewW, viewH})`, `tickDescent`, `renderDescent`, `descentDone`:
the same start/tick/render/done shape as `warpTransition`. Two phases over ~1.05s.
LAUNCH (~0.55s): the pod-fire over the backdrop, the flash building. Reveal
(~0.5s): the captured surface frame with the flash fading out. The Runtime owns the
frame while it runs (scene and input frozen underneath), like the warp module.

**Runtime** (`src/game/Runtime.js`): a `'descent'` effect mirroring the warp path.
`goto` captures `prev.landContext(W,H)` BEFORE teardown, swaps to the surface scene,
captures its first (arrival) frame as `toFrame`, then `startDescent(...)`; `_tick`
drives the module (`tickDescent`/`renderDescent`, ends on `descentDone`); the
`_descentModule` flag freezes the scene and the six pointer guards. Both LAND paths
in `vesselScene` switched `effect:'fade'` to `'descent'`. TAKE OFF (surface to
orbit) stays the instant transition for now, with no reverse-launch.

**Surface handoff:** the surface arrival is the existing ship-flight at a high drop
altitude (see [[Surface Loop]], *Arrival*). The flash masks the cut from "pod
entering the body" to "ship high in the atmosphere"; the surface is frozen through
the module so its first live frame matches the revealed one.

**Verified (2026-06-18):** the module render (pod, flash, reveal) and the full
`goto('surface',{effect:'descent'})` path via a mock-scene wiring test (swap on
LAND, module owns the frame ~1.05s, hands off clean to the live scene); check and
build green; Mac confirmed the live in-game LAND. **Re-tuning the launch (timing,
pod read, flash) is a quick dial; the look is not yet hard-locked.**

---

## The black-hole jump — WIRED (2026-07-19)

The core descent no longer snaps. `mapScene._descendThroughCore` now runs the
collapse transition (`src/space/warp/collapseTransition.js`, MAC-LOCKED look and
mix) around the rebind.

**The transition lives in the SCENE, not in the Runtime's `goto` dispatch**,
because the descent is not a scene change — it is a rebind in place. The map
never stops being the map; the galaxy under it is swapped. The sequence:

1. capture the frame you are looking at,
2. collapse it into the hole **where the hole actually is on screen**
   (`_corePoint` projects the core node, so the picture is eaten by the object
   you are orbiting rather than by the middle of the frame),
3. swap the galaxy at the ONE moment it is invisible — the dead screen,
4. run the same sequence backwards to reveal where you landed.

`hud = false` for the duration: a cockpit bar floating over a dead screen breaks
the entire idea, and the Runtime already gated the overlay on that flag.
`update()` freezes the vessel, the orbit and the camera while the screen is
being eaten — only the transition advances. `_capturing` guards re-entry, since
`_capture()` calls `render()` to take its own snapshot and would otherwise draw
the collapse into the frame the collapse is about to eat.

**Verified by driving a real descent in the live runtime** (not the tuner): the
galaxy seed changes, the arc measures full frame → bending → a 6 % point →
black → unwinding → 95 % of the frame restored, the HUD returns, the vessel is
orbiting, and a second descent runs clean from the restored state. Render cost
0.2 ms median / 0.6 ms p95 — the performance law is untroubled.

**A headless note worth keeping:** under swiftshader the sequence appears to
take ~2.3x its wall-clock length. It is not a bug — the Runtime feeds scenes an
accumulated frame `dt`, and software rendering fires fewer frames while each
still reports ~16.7 ms, so scene time lags real time. At 8 s of wall clock only
3.5 s of scene time had passed. Any headless timing assertion on a transition
must allow for it.

### Audit (2026-07-19, same day)

Full pass over the wired jump. The integration itself traced clean — the swap
lands on the dead frame, the HUD gate works, the capture guard holds, render
cost is 0.2 ms median. **Two real faults were found in paths that had not been
driven**, both now fixed and both of the same family: *state that outlives the
thing that owned it.*

1. **A jump abandoned by leaving the map stranded the scene.** A scene instance
   is REUSED across entries, and `exit()` cleared nothing — so walking out
   mid-jump left `hud = false` and `_collapse` stuck at stage `'in'`, which
   `update()` could never clear because it only cleared on `'out'`. Coming back
   gave a headless, frozen map with no way out. Closed in three places rather
   than one: `enter()` clears stale state on the way in, `exit()` abandons
   cleanly on the way out, and the update guard now clears on ANY finished
   stage so the scene can always recover. Driven and verified: leave mid-jump,
   return, jump again — all clean.
2. **Audio kept playing into the next scene.** `abortCollapse()` now silences
   the schedule and drops the completion callback, so nothing is left
   half-played and no caller waits on a completion that is never coming.

**Three dead exports removed** rather than left looking load-bearing:
`collapseProgress` (no caller anywhere), `alignOf` (none, including the suite),
and `stopAudio` un-exported (internal callers only; `abortCollapse` is the way
in from outside). `ALIGN_BY` lost its only reader with `alignOf` and became
data nothing reads — it is now **prose in the header of the table it explains**,
which is where someone re-measuring a take will actually look.

Assets verified: 30 stems referenced, 30 on disk, no orphans and nothing
missing. The retired single-file pair and the `bh-static` / `bh-flyback` layers
are gone from disk as well as from the code.

### Testing the jump (debug flags)

Reaching a galactic core in normal play means traversing there and paying a
Warp Core a hop, which makes the transition awkward to look at. Two
query-string flags, following the house convention (`?worker`, `?fieldcache`)
and only ever ADDING reach — a boot with no flags is byte-for-byte the normal
one:

| flag | does |
| --- | --- |
| `?cores=N` | set the Warp Core stash |
| `?atcore=1` | boot into the MAP already orbiting this galaxy's core, so the jump is one tap |
| `?start=KEY` | boot straight into `map` / `flight` / `surface`. `surface` also seeds a landing body — a cold boot has no `bodyId`, so `_resolveBody` finds nothing and the surface renders BLACK, which it did until this seeded the system's first planet |

`?atcore=1&cores=99` puts you on the button.

**And it exposed a real gap.** While orbiting a core the centre medallion read
**MENU** — it fired the descent correctly, but the one action the entire run is
aimed at was the least discoverable thing on screen. It now reads **DESCEND**
(`core_jump` in `CENTER_BY_CONTEXT`, the same table the gate labels use). Found
only by pressing the button the way a player would rather than calling the
method directly.

### Two faults Mac caught in game (2026-07-19)

Both were mine, and both were invisible to every test I had run, because every
test drove the pieces rather than the experience.

**1. The first jump in game was SILENT.** `startCollapse` on a cold cache kicked
off a load and *skipped the play outright*. In the tuner that never showed:
pressing PLAY had already primed the buffers. In game the first descent — often
the only one you see — had no sound, so it could not possibly match the
prototype. Fixed twice over: the map **primes the audio on `enter()`**, long
before a core is reached, and a cold start now **awaits the load and joins the
schedule LATE**, dropping cues whose moment has passed and keeping the rest in
place, rather than going quiet.

**2. Black bars ate the frame during the drag.** Three distinct causes, found by
measuring the edge band rather than looking:

- *The lens was inverted.* It shrank the OUTER rings hardest, so the picture
  pulled away from the edges and left a growing black frame — the effect was
  throwing the map away instead of bending it. The mapping is now `d = s^(1+a)`:
  the corner is FIXED and everything inside is drawn in, which is what a
  gravitational lens does.
- *The twist swung off-image area into the border.* Rotating a ring samples the
  source about the hole; near the edge that exposes nothing. Twist now falls to
  zero at the frame edge — also the more physical read, since lensing
  concentrates near the mass.
- *The hole is not the frame centre.* Rings are radial about the CORE'S SCREEN
  POSITION, so "radius from the hole" stops matching "distance from the edge",
  and an inner ring can reach a near edge while sampling past the image. An
  **undistorted far-field pass** now sits under the rings: anywhere a ring does
  not cover correctly shows the MAP rather than a hole in the screen.

Measured through the drag, in game and in the tuner: **edge-black 0.0 %** where
it had been 29–51 %.

**The lesson, and it is not a small one:** every check up to here called
`_descendThroughCore` directly and measured the module in isolation. The audio
silence and the black bars both live in the seam between the pieces and the way
a player actually meets them. Drive the experience, not the parts.
