# Core Descent Arc

**Status:** DESIGN, opened 2026-06-19. The macro game loop — what travel is FOR, and the shape of
long-term progression. Design-first; **nothing built yet**. The two load-bearing calls are LOCKED
(the descent + KEEP); the economy/reward knobs around them are OPEN. Built through conversation, one
question at a time.

> This doc **answers the [[Warp & Travel]] "Why travel at all" OPEN question** and **fills the open
> progression slot in [[Game Vision]]** (hub/progression model). It does NOT touch Pillars 1/3/4
> (surface traversal, the morph triad, the hub/dock extraction loop) — those are the moment-to-moment
> game and are untouched. This arc reshapes the **macro layer only** (how you move between galaxies +
> how difficulty escalates over a long run).

> Labels: **LOCKED** = settled with Mac, do not contradict. **PROPOSED** = drafted, change freely.
> **OPEN** = unresolved, do not invent past it.

---

## The gap it closes

[[Warp & Travel]] states outright that **"Why travel at all" is OPEN** — exploration is a placeholder
pull until the loop fills in. Lateral galaxy-to-galaxy browsing has no payoff on its own: filling a
sideways universe with reasons to look is a content treadmill a solo dev can't win, and **we are not
No Man's Sky**. The fix is to turn the macro layer from **horizontal** (browse outward) to
**vertical** (descend deeper), so "why travel" has a clean answer: you go DOWN to go deeper, not
sideways to sightsee.

## The core move (LOCKED with Mac, 2026-06-19)

- **No universe browse mode.** The black hole stops being a door UP to a navigable universe of
  galaxies. It becomes a **DESCENT**.
- **The galactic-core black hole is a jump down a tier.** Reach the core, jump, and you are dropped
  into a **NEW RANDOM galaxy** one level deeper. You do not pick a destination — the hole does.
- **Each jump raises galactic-core influence.** Difficulty **ratchets** with depth: deeper galaxies
  run hotter, and the core-ward danger pull sharpens. Depth is the difficulty curve.
- **One-way ratchet.** You push as deep as you can survive. (Whether any return/sideways move exists
  is OPEN, but the spine is one-way down.)

## KEEP, not reset (LOCKED 2026-06-19)

The descent **PRESERVES your accumulation** — the hangar of morphs, the crew roster, the vessel + its
modules, your Warp Cores. It is **not a roguelike reset-to-zero** on each jump.

- The endurance run **ends on ATTRITION, not a reset.** A full **crew wipe** ends the run; lost
  morphs and dead crew are **permanent costs paid along the way**, not setbacks that undo themselves.
- **Permadeath is already the across-the-board attrition spine**, so this arc does NOT add a new
  reset mechanic — it leans on what exists as the run-ender: the [[Starfarers]] injury /
  perma-death model (reconciled 2026-07-24: grade-weighted survival roll at zero; an injured
  crew member at zero dies for good; recruiting is your resilience buffer) and
  [[Morph Design]] destructible, hangar-stored morphs (extract-or-lose).
- **Why keep, grounded:** it fits "survival RPG" + an endurance fantasy, **reuses every built
  system**, and matches Mac's lean. The game also has **no seam for a roguelike meta-layer today**
  (see _Grounding_): there is no save system, so a reset model would be net-new scaffolding, while
  keep is the path of least resistance.

## Grounding — what this lands on (researched 2026-06-19)

The idea is cheap because the architecture already leans this way:

- **Core influence is nearly already a system.** `galaxyDanger(nx, ny, g)` (`src/space/map/
  galaxyField.js`, the LOCKED difficulty model) already carries a **core-ward gradient**:
  `CORE_STRENGTH * (1 - r)^CORE_POWER` when the galaxy `hasBlackHole`. So danger already rises toward
  the core. **Depth escalation = raise `CORE_STRENGTH` per descent** (a depth multiplier): the whole
  galaxy runs hotter AND the core-ward pull sharpens, and the per-body derivation already locked in
  [[Morph Design]] (enemy count, class mix, elite chance, loot tier) escalates **for free**. One-knob
  extension of something shipped and tested.
- **The black-hole gate already exists.** galaxy → core → warp is WIRED (`enterUniverse`, fired at
  the core). The change is to **repoint its destination** from "the universe view" to "a fresh random
  galaxy seed (derived from depth)". The warp transition is LOCKED ([[Warp & Travel]]), and the
  cross-scale nebula field ([[Nebula Field Arc]]) can drive the jump visual — the recent reflect work
  feeds this rather than going to waste.
- **Depth is a new state value.** A `depth` counter on `game` (0 at start, +1 per descent) drives
  `CORE_STRENGTH`, the next galaxy seed, and (later) the reward curve. `gameState` already holds the
  cosmos-spine `location` + dynamic state in memory; depth slots in beside it.
- **No save system exists** — the only `localStorage` in the codebase is a cosmetic editor palette.
  `game` state rebuilds fresh each session. So persistence + run-boundary are **greenfield**: KEEP
  has zero built constraints, and so would reset (we just chose keep).

## What it retires

- **The universe as a browse layer** → retires the **AS-BUILT universe galaxy↔galaxy route-web** (the
  RNG link graph between galaxies, `linkGraph.rngEdges`). With no galaxy-picking, that web has no job.
  (The **galaxy-tier system↔system web stays** — that's in-galaxy navigation, untouched.)
- **The galaxy↔galaxy lateral Warp Core sink.** Cores still pay for **system↔system** lateral jumps
  inside a galaxy; the descent is a vertical move (free, or its own gate — see OPEN).

## As-built — first step + byte-level audit (2026-06-19)

The first implementation step shipped and was audited byte-level (behavior `1c6d548`, dead-plumbing
sweep `0e2c809`, header/comment hygiene `c97c69e`).

**Wired:** the galactic-core black hole + cockpit MENU now calls `mapScene._descendThroughCore` (was
`galaxyMap.enterUniverse`). It picks a new random galaxy seed → `galaxyMap.bindStandaloneGalaxy` (a
standalone galaxy: no universe node, null position → a varied seed-patch nebula) → finds the
OUTERMOST node (the rim) → sets `game.location` via `locationOf` (standalone) → orbits that rim
system (vessel + camera). The universe browse VIEW is removed: `enterUniverse` + `_renderUniverse` +
the render dispatch + the mapScene RECENTER button / overlay / `_updateRecenter` / `_lastMode`
subsystem + the galaxyMap universe-camera math (`uni` / `uZoomOf` / `universeProject` / `_updateMode`)
are all gone. `mode` is retained (always `'galaxy'`) only because mapScene reads it. `universeRender.js`
is kept solely because the class-editor's universe-tuning panel imports it — the game no longer does.

**Descent properties (verified headless):**
- Galaxies are dense (≥59 systems across samples). The core is an unconditional node at (0,0) tagged
  `core:true`, so a galaxy always has ≥1 node (no empty-galaxy crash, even theoretically) and exactly
  one core.
- The descent is **repeatable**: every galaxy has a core that `isCoreSystem` detects, so you fly to it
  and descend again, deeper (verified across 12 random galaxies).
- The rim arrival is **never** the core (core r=0, rim r≈0.9): you always land at the galaxy edge and
  must traverse inward toward the next black hole. This is the descent loop. (2026-06-20 `7b52962`: the
  outermost-node pick now also skips `neutron_star` nodes, so a descent never drops you IN a neutron
  return-valve system; the (unreachable at 2%)
  all-neutron case falls back to the outermost node of ANY class, never the core, node 0 (`314de95`).
  **2026-07-19:** that skip now means "never arrive in a GATE" — a neutron IS a gate since the
  return-valve network was built ([[Universe Objects]] § Neutron gates). Two live consequences for
  this arc: the descent **costs a Warp Core** ([[Warp & Travel]]), and a freshly descended galaxy
  carries **no gates at all** until traversal spawns one — the rope home is something you find
  down there, not something waiting at the door.)
- Re-entry is **deterministic + coherent**: returning to the map rebuilds the identical galaxy from
  the seed and re-orbits the rim system.
- The in-system nebula reflect holds for descended galaxies (galaxy view + `vesselScene` both anchor
  via `galaxyFieldAnchor`, which falls back to a seed-patch for the null position).

**Byte-level finding — the galaxy view is preserved exactly.** Every change to `galaxyMap.js` /
`mapScene.js` classifies as: universe-removal (provably dead — nothing sets `mode='universe'` anywhere
in the tree), the descent add, a comment, or the one intentional behavior change (`setHomeBySeed`'s
standalone fallback → null position, which only affects the descent path). **No galaxy-view logic line
was altered** — the zoom floor (`Z_CROSS`), drag-pan, vessel-follow, selection, enter-binding, and
exit-persist are byte-identical; the removed universe branches were never reachable (`mode` is always
`'galaxy'`), so peeling them off is behavior-preserving. `home.r` / `home.type` are now read nowhere
(vestigial universe-view fields). Full gates green; full test suite passes except two pre-existing
unrelated terrain failures (VERDANT, SCORCHED).

**RESOLVED (`8d42347`):** re-entry to a descended galaxy used to run a universe-wide node search
(`_findUniverseNodeForSeed`, ~2100 nodes, ~7ms / ~15–20ms mobile) that always missed before falling to
the standalone bind — a one-time hitch on the now-primary path. Fixed at the source:
`setHomeBySeed`'s null-position branch now binds standalone directly (the search is removed and
`_findUniverseNodeForSeed` deleted). Provably behavior-identical: that branch is reached only by
descended galaxies (universe galaxies carry their position via `locationOf`; the initial location has
no `galaxySeed` so it binds via `buildGalaxy`/`pickHomeNear`), the search never succeeded for a
descended seed, and the dropped `home.r`/`home.type` are read nowhere — so descent and re-entry now
produce the identical home object `{ galaxySeed, wx:null, wy:null }`. Gates + full suite green
(bar the 2 pre-existing terrain fails). (Minor leftover: `cycleType`, a debug type-cycler, still reads
the undefined `home.x` on descended galaxies and no-ops there — harmless, debug-only.)

## Open questions (the queue — settle one at a time)

1. **Does the descent cost anything?** Vertical moves are free + position-gated today (reach the
   core, jump). A free infinite ratchet may want a **gate for pacing** — a Warp Core cost, a
   consumable "key", or a found item to open the hole. Or stay purely positional. OPEN.
2. **The reward curve (the carrot for going DOWN).** Difficulty is the stick; what's the pull?
   Deeper = better loot tiers / rarer morphs / more cores / unique finds? The descent needs a reason
   beyond bravado. OPEN — likely ties to the `galaxyDanger` → loot derivation (deeper raises loot
   with danger, already coupled).
3. **One-way, or any return/sideways?** Strictly one-way down is cleanest and kills browsing for
   good. Any return path risks reintroducing the horizontal layer. OPEN (spine assumes one-way).
4. **Depth → difficulty curve shape.** Linear `CORE_STRENGTH` ramp, or accelerating? Soft cap? OPEN.
5. **Run-end + cross-run carry.** Within a run = KEEP (locked). After a **full wipe**, is it a clean
   new game (pure permadeath, no meta-carry — the leaning, given "permadeath across the board"), or
   does ANYTHING survive (a meta-progression layer)? OPEN — flag before building a run boundary.
6. **Fate of the universe route-web tech.** Delete, or repurpose `linkGraph.rngEdges`? (The in-galaxy
   web already uses `linkGraph`; the RNG-edge variant may have no consumer left.) OPEN.
7. **First descent / surfacing depth.** Where you start (a shallow galaxy), and how depth + rising
   core influence are shown to the player (a depth counter? a core-influence / "pressure" readout?).
   OPEN.
8. **Does the SURFACE run change with depth,** or only the danger scalar + rewards? (Leaning: only the
   derived danger + loot move; the surface loop itself is depth-agnostic — keeps it legible.) OPEN.

## Reconciliation flags (cross-doc edits this implies — NOT yet made)

- **[[Warp & Travel]]** — the "Why travel at all" OPEN section is now answered here; and the
  **universe galaxy↔galaxy route-web** + the **galaxy→universe gate** are reframed (the gate becomes a
  descent into a random galaxy, not an ascent to a browsable universe). Its Integration-status table
  + the two-axes model need an update to the descent model.
- **[[Game Vision]]** — the open "hub features, progression model" slot is partially filled by this
  macro-loop (the descent spine + KEEP/endurance). Pillar 2's universe-tier framing narrows (no
  universe browse).
- **[[Space Map Arc]]** — the universe tier as a navigable layer is retired; the galaxy + system tiers
  stay.

(Holding these until Mac greenlights — capture, don't sprawl.)

## Related

[[Game Vision]] (fills the open progression slot), [[Warp & Travel]] (answers "why travel"; retires
the universe route-web + reframes the gate), [[Morph Design]] (the locked danger → encounter
derivation that escalates with depth), [[Starfarers]] (permadeath = the run-ender), [[Galaxy Redesign Arc]] (the black-hole-first core = the gate), [[Nebula Field Arc]] (the cross-scale field can drive
the descent visual).

---

## The descent has a transition now (2026-07-19)

The core jump no longer snaps. Reaching a galactic core and jumping plays the
**collapse transition** ([[Warp & Travel]] § The black-hole jump): the picture
you are looking at is dragged into the hole *where the hole actually is on
screen*, the screen dies like a CRT, the galaxy is swapped at the one moment
that is invisible, and the sequence runs backwards to reveal where you landed.

Two consequences for this arc specifically:

- **The jump is FREE** (Mac): it is not a lateral hop you buy, it is the descent
  itself, the thing the run is for. Warp Cores gate lateral travel only.
- **A freshly descended galaxy carries no neutron gates at all** until traversal
  spawns one ([[Universe Objects]] § Neutron gates), so the rope home is
  something you find down there rather than something waiting at the door. That
  is the descent's risk curve doing its own work, without a difficulty dial.
