# Dungeon Combat Arc

**Status:** OPENED 2026-07-12 (planning). Working name; Mac to finalize ("Dungeon
Combat" vs "Deep Combat" vs a caverns-specific name). Builds directly on the
[[Dungeon Assembler Arc]] (parked, prototype-complete through GEN LAYOUT) and the
[[Ground Combat]] contract. Donor systems come from Mac's project-final (the Raum
voxel FPS), which proved them in production this cycle.

The assembler turns a block library into a walkable baked cavern. This arc turns
that cavern into a **fight**: enemies that pathfind through the assembled dungeon,
encounters that seal and release on the blocks' combat masks, a translated enemy
roster that obeys Stargrim's charge-and-telegraph grammar, and (proposed) 3D
billboard sprite rendering for the enemies in the top-down view.

---

## The decision this settles

The assembler ships composites with a `combat` mask nothing consumes. Surface
combat (the two morphs, the seal lifecycle, the wave) is proven but flat-arena:
enemies walk straight lines on an open ellipse. A dungeon is corridors, bends,
branches, and rooms, and an enemy that cannot route through them is a wall
ornament. The missing pieces are exactly the ones project-final built and shipped
this cycle:

- **A navmesh + pathfinding pipeline** (heightfield in, convex-poly mesh out,
  `findPath` A* + funnel string-pulling) that already eats a ground field, which
  is precisely what a baked dungeon composite is.
- **A precompute pattern** (bake the navmesh offline, hydrate at load in ~0.1s)
  proven on a 600m map this week, byte-identical paths, with a staleness drift
  guard. Assembled dungeons bake nav at BAKE time for free.
- **An encounter system** (zones, waves, dormant bosses, spawn placement against
  the walkable mask, a director) that maps onto the blocks' seal-zones.
- **A five-archetype enemy roster + a boss** with distinct silhouettes and
  behaviors, which this arc translates rather than ports (see the grammar law
  below).

We adopt all four, in that dependency order. Nothing works without nav; nothing
spawns without encounters; the roster is the content; the billboard render is the
look.

---

## The binding law: Stargrim's combat grammar (the translation constraint)

Project-final is an FPS: strafing gunfights, suppression, hitscan beams, cover
duels. **None of that grammar crosses over.** Stargrim ground combat is
charge-based and telegraphed, and that is a law, not a style. Per [[Ground Combat]] as built:

1. **Every attack is wind-up, commit, resolve, recover.** The wind-up draws a
   fixed boundary (a circle, a lane) with a growing fill that races to meet it.
   The dodge is always "clear the shape before the fill lands."
2. **The commit is locked.** Aim locks at ignition (the Lancer's lane, the
   slammer's circle at your spot). No re-tracking, no lead after lock. The
   telegraph is truthful: where the shape shows is where the hit goes.
3. **Enemies root to attack.** Movement and attacking never overlap; the rooted
   recovery after a resolve is the punish window.
4. **The enemy lifecycle contract is inherited whole:** one state object per
   enemy, new kinds write only a grounded-AI branch; `hitT` flinch, knockback
   **only on kill**, the LAUNCHED pinball (physics owns a killed body, it bounces
   the arena, bowls the pack, settles, fades only after landing), and every kill
   routes through `killEnemy`.
5. **No untelegraphed damage, ever.** A hitscan resolve is legitimate only when
   the locked lane was drawn during a full charge (the Lancer precedent).

Every translated archetype below is a proposal expressed inside this grammar.
Per the house workflow, **each kind is designed, prototyped, and locked one at a
time with Mac**; the table sets direction, it approves nothing.

---

## The roster translation (proposals, one lock each)

Project-final's five archetypes + boss, restated in Stargrim grammar. What each
kind KEEPS is its role identity and approach behavior; what each kind LOSES is
any FPS-ism (free-fire projectiles, re-tracking, untelegraphed contact damage).

- **HUSK (melee bruiser) -> the second slammer.** Walks in, roots, growing-circle
  maul: nearly the existing melee slammer's shape, so it translates almost 1:1.
  Its identity add is the **pounce**: a locked-target leap whose LANDING circle
  telegraphs during the crouch (fill races the boundary; clear it before
  touchdown). Two circles, two dodges, one kind.
- **BULWARK (shielded major) -> positional pressure + a punish window.** Presses
  in slowly behind an impenetrable front shield (movement needs no telegraph,
  the shield IS the readable threat); its attack is a **charged ballistic lob**
  with a landing circle, the mortar grammar. The exposed back **core** is the
  weakspot; its fast turn rate is what makes the flank a real play, and the lob's
  rooted recovery is when you take the flank.
- **FLICKER (blink melee) -> the blink is the telegraph.** It never walks. It
  dematerializes, and a **materialize circle grows at the destination before it
  appears**: clear the circle and the strike whiffs on arrival. The both-arm
  crystal strike plays as a rooted beat with recovery, and the destructible
  blade-arms carry over as the weakspot economy (shoot an arm off, the strike
  gates down; arms regrow after an undamaged lull).
- **RAVAGER (burst ranged) -> the mobile Lancer.** Charges with the honest
  aim-lane telegraph (faint full beam + racing fill, locked at ignition), fires
  its 6-round burst straight down the locked lane, then **repositions using the
  dungeon**: the nav mesh finally gives "works cover like a trooper" a real
  meaning, ducking behind block geometry between volleys. Cornered, it falls back
  to a rooted telegraphed melee circle. This is the kind the dungeon itself makes
  interesting.
- **IDOL (beam sniper) -> the long lane.** Perches at range and charges a
  piercing beam. Project-final already snapshot-locks its aim line at charge
  start, so the translation is native: the locked line becomes a **full-length
  lane telegraph** racing to the far wall, and the beam resolves down that line
  only. Two dodges, exactly as designed: clear the line, or break LOS behind
  dungeon geometry. Squishy; punish the perch.
- **WARDEN (boss) -> the boss block's anchor.** Phases become telegraph SETS
  (circles + lanes + rings composed per phase). Deferred to its own slice; the
  boss is designed with Mac from scratch once the five kinds are locked.

---

## Phases

Prototype-first throughout, matching how the assembler itself was built: every
phase proves in the layout builder's BAKE -> WALK harness (where Mac's eye
already lives), runtime wiring is its own final phase, and nothing touches the
locked surface combat.

- **Phase A: nav into baked dungeons.** Port project-final's `navmesh.js` (pure
  JS, dependency-light): the ground-aware `buildNav` eats the baked composite
  heightfield as its ground field, walls reject naturally via the step limit, so
  a dungeon needs **zero colliders**. Regions anchored on the entrance + every
  combat mask; polymesh + `findPath` on top. The precompute pattern comes with
  it: BAKE bakes the navmesh into the composite (the assembler's output grows a
  `nav` block), the walk view hydrates. Headless-verify with the flood-fill
  oracle the assembler already uses: every mask cell nav-reachable from the
  entrance on N seeded layouts.
- **Phase B: encounters on the seal-zones.** The block combat mask becomes the
  encounter zone: enter, seal (the existing seal lifecycle), waves spawn on
  walkable cells inside the mask, release when every corpse has faded (the
  surface law). Port the wave/dormant-boss structure from project-final's
  encounters; the director (spawn pacing off player pressure) comes along as a
  tunable. Enemies route to the player via Phase A's `findPath` instead of the
  straight-line walk-in.
- **Phase C: the roster, one kind at a time.** Each archetype above is its own
  slice: design against the grammar with Mac, solo-tune in a standalone
  prototype, lock, port, next. HUSK first (nearest the existing slammer, so it
  proves the pipeline cheapest), then Mac picks the order. The two existing
  morphs (slammer, Lancer) stay untouched as the surface roster.
- **Phase D: 3D billboard sprites (top-down).** Proposed render treatment:
  enemies as camera-facing billboard sprites standing in the compact renderer,
  replacing flat top-down draws in dungeons. Open look question to prove FIRST
  in a standalone prototype: whether an upright billboard reads under the
  near-top-down camera, and whether sprites come from pre-rendered direction
  sheets (the morph rigs baked to 8-direction frames) or live voxel draws.
  Nothing is committed here until Mac sees it.
- **Phase E: runtime wiring.** The assembled-dungeon-with-combat enters the live
  game through the entrance -> scene machinery ([[Interior Scenes Arc]], ON
  ICE). This phase un-ices that wiring and is gated on Mac calling it; phases
  A-D neither need it nor touch the live runtime.

---

## What is explicitly NOT in this arc

- No changes to surface combat, the two live morphs, or the locked feel layer.
- No port of project-final's FPS grammar: no free-fire projectiles at the
  player, no re-tracking aim, no suppression, no player-side changes at all.
- ~~No new player weapons or loadout work (the greatsword/heavybolt strings are
  the player kit here too).~~ **SUPERSEDED 2026-07-24 ([[Grade System]]):
  caverns are CREW-ONLY -- the morph never enters. The cavern kit is the crew
  weapon classes (Melee / Pistol / Rifle) on the crew-weapon balance table; foe
  HP rescales to hit-counts (slammer 8, lancer 5, husk 8, ravager 5, idol 14,
  flicker 5); one foe hit costs the piloted crew exactly 1 Hitpoint.**
- The assembler's generation levers (loops, recipe constraints) stay in the
  [[Dungeon Assembler Arc]]; this arc consumes its output.

---

## Decisions (locked 2026-07-12)

1. **Arc name: Dungeon Combat Arc** (Mac).
2. **Phase C order (Mac delegated the lead): husk -> ravager -> idol -> flicker
   -> bulwark -> warden.** Husk proves the pipeline on the cheapest translation
   (nearest the existing slammer); ravager stresses nav + cover hardest; idol
   adds the LOS/lane dimension; flicker is the most novel telegraph so it lands
   on a mature harness; bulwark is positional/shield complexity; the warden
   composes everything last.
3. **Billboards: pre-rendered direction sheets**, under the arc's performance
   law (below). Each kind's rig bakes to an 8-direction sheet once; per-frame
   cost is one blit per enemy, and the billboard direction pick (enemy heading
   minus camera view) comes free. Live per-frame rig draws scale with actors x
   rig complexity and were rejected for wave-sized fights.
4. **The dungeon roster is ADDITIVE to the surface morphs** (Mac): slammer +
   Lancer remain the baseline wave inside caverns; the translated kinds are the
   spice on top.
5. **No live director. Waves roll from the dive seed at BAKE and are fixed in
   play.** Same seed = same dungeon = same fights, matching GEN LAYOUT's
   seeded-reproducibility value; a reactive heat director breaks seed repro and
   muddies the deliberate telegraph read. Heat is parked, revisited only if
   locked fights feel flat.

---

## Mac's grammar rule (locked 2026-07-12): ranged units stand still

Ranged kinds are PLANTED. They hold their ground, gate on reach + line of
sight, and fire in place; the room's geometry is the player's cover, and
closing the gap is the counterplay. Movement identities belong to melee /
skirmish kinds (the husk). This binds every ranged kind ahead (idol included)
and reshaped the ravager same day (below).

---

## The performance law (what project-final did right, adopted whole)

**Static work never runs per frame.** In project-final the world mesh uploads
to the GPU once at load, everything deterministic bakes offline (the navmesh
precompute shipped this week: ~16s of load-time work moved to compile time,
hydrated in ~0.1s), and the per-frame budget belongs exclusively to actors, FX,
and UI. Even a 4Hz gate pulse got its own tiny buffer specifically so it would
never re-upload the world (the holo lag-spike fix).

Stargrim's cavern walk view currently violates this: `renderView` raymarches
every pixel column through `elev()` + `shadeRGB()` (including the per-biome
value-noise treatments) every frame. Adopted here as binding:

- **BAKE-time:** the navmesh (Phase A), the wave rolls (decision 5), the shaded
  wall color map (the biome ramp + noise treatments are per-cell deterministic,
  so they bake to a lookup instead of re-running per pixel per frame), and the
  enemy direction sheets.
- **Scroll-cache the terrain:** render the raymarched cavern to a world-space
  strip buffer and blit as the camera pans, re-rendering only newly revealed
  strips (the surface renderer's per-body render cache philosophy, applied to
  the dungeon view).
- **Per-frame:** enemy sheet blits, telegraphs, FX, the player. Nothing else.
- Phase D step one is a profile of the walk view proving the cache + sheet
  numbers, not intuition.

---

## Phase A as built (shipped 2026-07-12)

Three modules + the prototype wiring + a 25-assert suite. The precompute pattern
is live end to end: BAKE pays the full pipeline once, the walk view hydrates.

- **`src/dungeon/composite.js`** -- the layout builder's `bake()` + `portWorld()`
  extracted verbatim (blit, connector carve, 2-pass blur, per-type steepen,
  doors) so the prototype, the headless tests, and the future runtime scene
  share ONE implementation. Extraction is checksum-verified against a verbatim
  transcription of the original math (grid dims, origin, cells/combat/hf sums,
  door count all pinned in the suite).
- **`src/dungeon/navmesh.js`** -- the project-final port, kept as close to the
  donor as possible so its production proof carries (72/72 paths byte-identical
  donor-vs-port on a shared collider fixture; the new base64 emits
  character-identical output to the donor's Buffer codec). Three deliberate
  diffs, each marked `STARGRIM DIFF` inline: (1) nullable `ground.at` = no
  floor at that cell -- Stargrim walkability is a threshold on the blurred
  field, which a height + step-limit floor cannot express (the blur's ramps
  climb gently); (2) a self-contained base64 codec -- browser BAKE bakes >50k
  masks where Buffer and btoa-spread both fail; (3) `surfaceY` inlined from the
  donor's terrain.js so the file is dependency-free. The donor's (x, z) frame
  is kept VERBATIM inside the file; only the adapter maps.
- **`src/dungeon/dungeonNav.js`** -- the one place Stargrim's world meets the
  nav frame (world y <-> nav z). THE WALKABILITY LAW, mirrored not reinvented:
  `walkable(x, y) = inside the 8u border && hfAt(x, y) < -2`, exactly the walk
  view's player predicate; the ground adapter IS that predicate, so an enemy
  can never stand where the player couldn't. Heights are flat (2D movement);
  four thin border-wall colliders both give `buildNav` its grid bounds and
  enforce the border in the mesh. Region anchors = the entrance + one anchor
  per combat-mask component (the donor's UNION rule: every seal-zone keeps its
  nav, anchorless scenery is culled). Agent: cs = CELL (6u), radius = 6u (one
  erosion ring; surface `ENEMY_R` parity).
- **Prototype** (`prototypes/layout-builder.html`): the duplicated bake math is
  gone (imports the extracted module); BAKE runs the nav precompute and logs
  polys + ms; **NAV** button toggles the mesh overlay over the layout;
  **PATH** button (walk view) routes a probe from the player to the farthest
  combat anchor and walks it along the funnel path -- the living proof.
  The layout EXPORT stays a recipe (instances + connectors); the nav block
  ships with the baked composite in memory and will serialise at Phase E when
  the runtime consumer exists.
- **Numbers** (3-room jinked gauntlet, 114x202 cells): fresh pipeline ~380ms,
  2195 polys; hydrate ~15ms; 0 law violations across 92k samples; every
  clear-interior point findPath-reachable from the entrance; funnel paths cut
  0 rock across dense per-segment sampling; bake -> hydrate paths
  byte-identical (the atoll drift-guard pattern).
- **Suite**: `test-harness/tests/dungeon-nav.test.mjs` (25 asserts at ship, 34 today, in
  `test:fast`): extraction parity, codec determinism, the law (subset +
  coverage), path containment, the precompute drift guard, the cull (detached
  scenery dies, detached seal-zones keep honest island nav, severed connectors
  sever routes), overlay geometry sanity.

---

### Slice 9 (dynamic nav obstacles) — PORTED, NOT WIRED

Recorded 2026-07-19 after a dead-code sweep nearly removed it twice. `navmesh.js`
carries the donor's dynamic-obstacle layer: runtime circles that BLOCK or cost-scale
polys without touching the baked mesh — the boss's body, a bulwark corpse while it
physically exists. Registry on `chf`, every add/remove bumps `chf.navEpoch`, the
per-poly overlay rebuilds lazily on the next query after a bump, and A* consumes it
so that **obstacles STEER, never SEVER**: a route existing only through a blocked
disc is taken rather than reported impossible. The start poly is always exitable, so
an enemy standing in a freshly-dropped disc walks out instead of stranding, and a
per-query `ignore` id lets the boss path over its own footprint.

**Nothing calls it here.** `syncNavObstacles` has no caller; the boss AI, enemy
repathing (`repathToward` / `e.pathEpoch`) and the `bulwark` foe are all on
project-final's side and arrive with Phase B+. So the slice reads as dead to any
export-level scan, and it is not: the registration side (`syncNavObstacles`,
`addNavObstacle`, `removeNavObstacle`) is uncalled, but the **consumption** side —
`navOverlay` plus the overlay branches in `findPath`/`polyAStar` — is live and
reachable. Deleting only the uncalled half leaves ~115 lines that compile and can
never fire, which is worse than either extreme.

Mac's call (2026-07-19): keep the slice whole. Cost while unwired is nil — `findPath`
skips the overlay entirely when the registry is empty, byte-identical to pre-slice.
When Phase B lands the boss and the bulwark, this is already built; the subtle parts
(steer-never-sever, epoch invalidation without a geometry test) do not need
re-deriving. The header comment in `navmesh.js` carries the same warning.

### Phase A audit (2026-07-12, same day)

Full pass over the shipped slice: static read of every new module + the prototype
wiring, numerical traces on the risky seams, suite grown 25 -> 31 asserts.

**Bugs found + fixed (both prototype staleness, both root-caused):**

1. **Stale PATH probe across re-bakes.** A probe kept walking its old route after
   any re-bake (biome change while walking, GEN LAYOUT, WALK re-entry), drawing a
   path through the new world's walls. Fix: `bake()` kills the probe -- a probe's
   path belongs to the previous bake, never the next.
2. **Stale nav across layout mutations.** NAV / PATH guarded on `if (!navBlock)`,
   so a mesh baked for a previous layout would overlay + route over a mutated
   one. Fix at the root: one `invalidateNav()` choke point (nulls composite +
   nav block + hydrated chf + probe) called from every mutation class -- place,
   drag-move, connect, delete room, delete connector, `generateLayout`, biome
   change (CLEAR already reset). The overlay silently vanishes on mutation
   (draws only when a live chf exists); NAV re-bakes on demand.

**Verified sound, now pinned in the suite:**

- Hydrated mesh verts are shape-identical to fresh (`{x, z, y}` objects), so the
  overlay reading a HYDRATED chf is safe -- pinned: hydrated `navPolysWorld`
  rings byte-equal fresh rings.
- The self-contained base64 emits output identical to node's Buffer for lengths
  0..64 and a 200,003-byte stress (scratch trace), and the suite now pins
  encoder-vs-Buffer across all three padding modulos through the public surface.
- The two walkable read paths (fresh spans vs hydrated walkmask) agree cell for
  cell across the gauntlet grid.
- The STATION composite path (building blit + k=6.5 sheer steepen) is now
  checksum-pinned against its own verbatim-oracle run (was cave-only).
- The eslint `prefer-const` autofixes on the port are proven harmless: the
  72/72 donor path parity ran AFTER them.

**Semantics documented (Phase B contracts):**

- **Endpoint snap:** `findPath` locates endpoints by containment, else
  nearest-edge snap within 2 nav cells (12u at cs=6); beyond that, null. So a
  player standing in the eroded wall band still routes; only a point buried in
  rock fails. Enemy routing inherits this.
- **Query budget:** on an 8-room GEN-LAYOUT-scale chain (132x386 cells, 5565
  polys): nav bake 1.1s (BAKE-time, lawful), hydrate ~20ms, warm queries
  ~0.8ms short-range / ~4.3ms full-dungeon, first query +24ms one-time (lazy
  poly-centroid build -- worth a forced warm-up at hydrate if Phase B ever
  feels it). Nav block ~175KB as JSON at that scale.

---

## Phase B as built (shipped 2026-07-12)

The seal-zone fights, pure core first, prototype proof second. Decision 5 is now
code: every wave rolls from the dive seed at BAKE and is fixed in play.

- **`src/dungeon/encounters.js`** -- `rollEncounters(comp, chf, seed, opts)`:
  one encounter per combat component, component-salted mulberry32 streams
  (raster order + member-order scans = byte-identical rolls per (comp, chf,
  seed)); waves 2-4, spawns 2-5 each, slammer/lancer at 35% lancer (the
  surface baseline; Phase C kinds are the spice); every spawn on a
  NAV-WALKABLE cell inside its own component, 24u wave-internal spacing, 36u
  door standoff. `opts.excludeAt` makes the entrance room safe (the donor's
  spawn-room law). **THE SEAL IS AN ARENA (superseded 2026-07-19, Mac: "reuse
  the same system as the surface. Visuals and everything").** It was door
  gates -- `gateRects` returning thin rects across each door opening, with
  `pointInGates` as the movement clause -- and that failed twice over: gates
  built from the door list missed openings the list never knew about (32 of 52
  zones escapable, under a suite that stayed green because it asserted gate
  WIDTH rather than containment), and gates built from the component's own rim
  were airtight but drew as a staircase of fields at odd angles. A zone now
  carries an `arena` {x, y, radius} and the player is confined by
  `confineToArena` from `src/space/encounterZones.js` -- the SAME module the
  surface uses, so a dungeon fight is the same size and shape as a surface one
  and the two cannot drift. The gate code is deleted (04ec49f9); its history is
  here and in git. `DungeonZoneRuntime`: the surface ZoneRuntime law (one fight at a
  time, enter-to-seal, cleared never re-arms) + the donor's wave ladder
  (spawn latch fires exactly once per step; the next wave needs living AND
  fading both zero; the seal lifts only off the final faded wave).
- **`combatComponents(comp)`** (dungeonNav.js) -- the Phase A anchor flood
  grown into the full component surface: id grid, member cells, bbox, anchor,
  and each component's DOORS. Door mapping survived a real trace: the
  connector carve is a BOX with half-width w/2 on BOTH axes, so it eats w/2
  world units BACKWARD into the room (a 96u door strips 8 combat rows), so
  doors probe inward past the carve depth. `combatAnchors` delegates;
  Phase A pins unchanged.
- **Prototype**: BAKE rolls encounters off the seed box (the dive seed) and
  logs the roll; in WALK, stepping onto a fight room's combat floor SEALS it
  -- pulsing red bars span every door and the gate rects become walls to the
  player -- the wave spawns (kind-tinted slabs; the LOOK is Phase D's job),
  slammers chase along the navmesh with ~0.5s repaths, lancers hold, contact
  kills (the harness law until Phase C brings the grammar), corpses fade
  0.4s, the ladder advances only over a clean floor, and the seal lifts on
  the last faded wave. The hint line narrates: SEALED wave i/n -> CLEARED.
- **Suite**: `test-harness/tests/dungeon-encounters.test.mjs` (23 asserts at ship, grown to 24 with the kind-mix pin, in
  `test:fast`): roll determinism + seed divergence + per-seed fight
  guarantees + the safe entrance room; spawn legality (walkable, own
  component, standoff, spacing) across 25 seeds; door mapping counts +
  junction exclusion + gate rect geometry; a 10k-op lifecycle hammer holding
  every invariant (one seal, no re-arm, no advance over bodies, exact-once
  spawns, no tick past a pending spawn); a clean full run with per-spawn
  routing to the anchor.

---

## Phase C, slice 1: the HUSK -- **LOCKED by Mac 2026-07-12** (numbers as shipped)

The kind framework + the first archetype, translated into the grammar. Locked
same day at the shipped numbers; the husk now rolls into the seeded waves
(HUSK_CHANCE 0.25 -- the spice on the slammer/lancer baseline, decision 4).

- **`src/dungeon/foes.js`** -- the framework: one state object per enemy
  (`makeFoe`), kinds write only their own AI branch (`updateFoe`), `hitFoe`
  carries the hitT flinch + the corpse fade, telegraphs are the grammar
  contract made data: `{x, y, r, total, t}` stamped at ignition and NEVER
  re-tracked. dt-driven throughout (30fps and 120fps walk the identical state
  timeline -- pinned). Slammer/lancer remain Phase B contact probes until
  their own slices.
- **THE HUSK** -- "a second slammer + a telegraphed pounce": a faster
  skirmisher (WALK 42 vs the slammer's 36) that leaps from mid-range. Idle ->
  in the 40-96u band it ROOTS (0.25s crouch read, aim LOCKS on the player's
  position), the landing circle (R 22) fills over ROOT + FLIGHT (0.85s
  total), the leap flies the locked line (0.6s, render-only arc 26), lands
  exactly on the circle: inside = 14 dmg + 140 knock outward (a dead-centre
  hit knocks along the flight heading -- traced: the zero normal left the
  player at dist 0 and contact suicided the husk in 3 frames), outside =
  clean dodge. Then the punish window: 0.9s ROOTED recovery, 2.2s cooldown.
  **The skirmish spacing law** (traced same day): inside the band minimum it
  backs off toward the band, facing the player; a CORNERED husk (backpedal
  blocked by rock) ignites point-blank rather than face-hugging forever.
- **Harness**: ~~player HP 100~~ (superseded 2026-07-24: the piloted crew's
  1-7 Hitpoints, one hit = one point -- [[Grade System]]) + hit flash + knock
  (wall/gate aware) + downs
  counter; contact "hits" foes ONE per touch event (separate 12u to reset --
  the husk takes 3); the HUSK button spawns one near the player for
  solo-tuning. **OPEN QUESTION for Mac: the player's dungeon weapon** --
  contact-kill is the harness stand-in; the real kill mechanism is a design
  call.
- **Suite**: `dungeon-foes.test.mjs` (21 asserts at slice 1, in `test:fast`; grown 21 -> 71 across the roster slices): ignition
  band, aim lock under a sprinting player, the fill race landing at fill = 1,
  the dodge law both ways, the dead-centre normal, the spacing law + the
  cornered ignition, the full punish window (rooted, no re-ignition under
  cooldown), the lifecycle contract (flinch, mid-flight kill drops the
  telegraph, the fade law), frame-rate honesty.
- **Live-verified** (Playwright): eats the pounce dead-centre (hp 100 -> 86,
  survives, punish window observed), re-spaces + re-ignites, a dodge past the
  locked circle costs zero, three separated touches kill + fade. Zero page
  errors.

### HUSK tuning block (every number is Mac's)

| knob | value | note |
| --- | --- | --- |
| WALK | 42 u/s | slammer is 36; the husk skirmishes |
| POUNCE band | 40-96 u | roots + ignites inside it |
| ROOT | 0.25 s | the crouch read |
| FLIGHT | 0.6 s | fill total = 0.85 s |
| RADIUS | 22 u | slammer's circle is 30 |
| DMG / KNOCK | 14 / 140 | slammer is 18 / 175 |
| RECOVER | 0.9 s | the punish window |
| COOLDOWN | 2.2 s | between pounces |
| HP | 3 | harness touches |

---

## Phase C, slice 2: the RAVAGER -- **LOCKED by Mac 2026-07-12** (single-lane, final)

Built as the mobile Lancer, reshaped three times same day on Mac's calls --
(1) ranged units stand still (traversal deleted whole), (2) twin lanes, (3)
twin split parallel lanes -- then **Mac's final call: ONE lane, simple,
works, lock it.** The shipped kind:

- **A planted single-lane turret.** Holds its ground, tracks while idle;
  player inside RANGE (280u) AND in line of sight -> the 1.0s charge stamps
  ONE locked lane (origin, bearing, width 10u, length to the first wall) and
  the fill races it; the volley rides the LOCKED lane blind (3 rounds,
  0.16s apart, 220 u/s, 9 dmg + 70 knock down-lane, walls stop rounds);
  0.6s recover; the next charge fires from the same ground. No sight =
  holds fire -- the room's geometry is the player's cover, closing the gap
  is the counterplay. Dodge grammar: the sidestep clears it (Lancer-style).
- **Rolled into the seeded waves at lock**: husk 0.22 / ravager 0.18 /
  lancer 0.25 / slammer 0.35.
- **Suite** (44 asserts): the planted law, single-lane lock + blind-fire
  honesty, volley timing + stand-eats/sidestep-cleans, walls, LOS
  hold-then-ignite-in-place, same-ground pacing, mid-charge kill, honesty.
- The twin-lane exploration (angular V, then split parallel barrels) lives
  in this doc's history + git (9bba2c5f, ca943ebf) if ever wanted back.

### RAVAGER tuning block (every number is Mac's)

| knob | value | note |
| --- | --- | --- |
| RANGE | 280 u | reach; ignites only in sight |
| CHARGE | 1.0 s | both lanes lock at ignition |
| LANE_W / MAX | 10 / 320 u | per lane; walls cut the length |
| VOLLEY | 3 x 0.16 s | Lancer parity |
| SHOT | 220 u/s, R4 | rounds die on rock |
| DMG / KNOCK | 9 / 70 | per round, down-lane |
| RECOVER | 0.6 s | the between-volley approach window |
| HP | 2 | fragile -- close the gap, flush it |

---

## Phase C, slice 3: the IDOL -- **LOCKED by Mac 2026-07-12** (numbers as shipped)

The long locked lane, hitscan honest. A planted anchor with the roster's
biggest read and its widest punish window. Locked same day at the shipped
numbers; rolled into the seeded waves (IDOL_CHANCE 0.10 -- rare, heavy; mix
now husk 0.20 / ravager 0.16 / idol 0.10 / lancer 0.22 / slammer 0.32).

- **The grammar**: planted (the ranged rule), tracks while idle; player
  inside RANGE (340u) + LOS -> the lane stamps at ignition, effectively
  wall-to-wall (cap 600u, rock cuts it, width 12u), and fills over the LONG
  charge (1.4s -- the biggest read in the roster). At the instant the fill
  meets the boundary the beam fires HITSCAN: in the strip at that instant =
  one heavy hit (16 dmg + 120 knock down-lane), out = clean -- no travel
  time, no post-fire dodge. Hitscan is legit because the lane is honest:
  the read is long and the strip is exact. Stepping in AFTER the beam costs
  nothing (one instant, not a lingering wall). Then 1.1s rooted RECOVER --
  the widest punish window -- and HP 4 makes it the anchor worth committing
  to. A render-only 0.12s beam afterglow flashes the fired strip.
- **Suite** (58 total): planted + one-hit-exactly at the fill instant
  (timing measured), knocked down-lane, honesty both ways (clear early =
  zero, enter after = zero), the long lane (rock-cut vs full cap), behind
  the muzzle is outside the beam, mid-charge kill drops the lane, LOS holds
  fire planted, frame-rate honesty.
- **Live-verified** (Playwright): standing eats exactly the beam (100 ->
  84), the afterglow renders, clearing the strip during the charge costs
  zero.

### IDOL tuning block (every number is Mac's)

| knob | value | note |
| --- | --- | --- |
| RANGE | 340 u | reach; ignites only in sight |
| CHARGE | 1.4 s | the roster's longest read |
| LANE_W / MAX | 12 / 600 u | wall-to-wall; rock cuts it |
| DMG / KNOCK | 16 / 120 | one heavy hit, down-lane |
| RECOVER | 1.1 s | the widest punish window |
| HP | 4 | the anchor |

---

## Phase C, slice 4: the FLICKER -- **LOCKED by Mac 2026-07-12** (numbers as shipped)

The materialize circle IS the telegraph. Locked same day at the shipped
numbers; rolled into the seeded waves (FLICKER_CHANCE 0.12 -- mix now husk
0.18 / ravager 0.14 / idol 0.09 / flicker 0.12 / lancer 0.19 / slammer
0.28).

- **The grammar**: it spawns SOLID with its window already running, then
  PHASES OUT of the world entirely -- untouchable (hitFoe is a no-op, the
  law lives in foes.js, not the harness), undrawn -- for a 0.5s disorienting
  gap. Then the circle stamps ON the player's position (aim locks at the
  stamp, the circle never re-tracks) and fills over 0.7s -- the twitchiest
  read in the roster. At the fill it MATERIALIZES at the locked centre with
  the blade strike: inside the circle = 12 dmg + 120 knock outward (the
  husk's traced dead-centre fallback carried over), outside = clean. Then
  it stands SOLID for 1.4s -- the ONLY time it can be touched, the punish
  window that carries the kind (~~HP 2~~ -> the ladder's rescale, flicker 5
  since 2026-07-24: five clean touches in windows kill -- [[Grade System]]).
  Out of range at window end = it stays solid and waits.
- **Suite** (71 total): the full cycle with the solid window measured, the
  circle stamped on the player + locked under a sprint, dodge = zero, eat =
  exactly once with unit knock, solid touchable / phased untouchable (no
  damage, no flinch, no kill at 99), the kill inside the window, the range
  gate, frame-rate honesty.
- **Live-verified** (Playwright): it vanishes, the circle stamps, the
  strike eats 12 exactly, and the hunt kills it in its windows (hp 2 -> 1
  -> 0, instrumented).

### FLICKER tuning block (every number is Mac's)

| knob | value | note |
| --- | --- | --- |
| RANGE | 220 u | phases toward a strike only inside it |
| SOLID | 1.4 s | the window -- the whole counterplay |
| GAP | 0.5 s | gone, before the circle stamps |
| CHARGE | 0.7 s | the twitchiest read |
| RADIUS | 18 u | the strike circle |
| DMG / KNOCK | 12 / 120 | outward from the centre |
| HP | 2 | only touchable while SOLID |

---

## Phase D, slice 1: voxlight billboards (built 2026-07-12 -- awaiting Mac's eye)

The roster's REAL bodies, ported from voxlight (project-final's internal
name) per Mac's direction: 3D-billboard the current kinds + their
animations, re-cameraed for the top-down walk view.

- **The bake** (lives in project-final: `tools/stargrim-spritebake.mjs`):
  a fork of voxlight's own enemy sprite pipeline (enemyBody + the
  per-faction action drivers + shelf-pack atlas + manifest). The ONLY
  optical change is the projection -- stargrim's oblique (screen y = depth
  x 0.6 - height x 0.86, exactly layout-builder's projY) in the cell
  rasterizer AND the bounds pass. 8 yaw views x per-action frames; husk /
  ravager / flicker / idol (bulwark omitted -- on hold). Atlases + manifest
  committed into stargrim at `public/foes/`. **Regenerate**: in
  project-final run `node tools/stargrim-spritebake.mjs`, then copy
  `public/sprites-stargrim/*` into stargrim `public/foes/` (rename the
  manifest stays `stargrim-sprites.json`). Fully pre-rendered, zero
  runtime cost beyond drawImage (THE PERFORMANCE LAW).
- **The billboard runtime** (layout-builder walk view): loader with a
  dev/deploy path fallback; state->action mapping per kind (husk
  root+flight ride voxlight's leap arc, ravager charge = the gun-raise
  aim, idol charge = the emitter swell, flicker phase = the blink dissolve
  out + a 0.2s re-form on materialize, death frames ride the corpse fade);
  loops on the wall clock via loopSec, one-shots on time-in-state
  (f._atkT0 stamped on atk change); heading -> the 8 bake yaws; flinch =
  a brightness filter flash; slabs remain the fallback (and slammer /
  lancer keep slabs -- no voxlight body assigned yet, Mac's pick).
- **Scale knob**: FOE_HEIGHT_U = 42 (Mac-tuned upward from the measured player match at 33 -- the foes loom over the human).
- **Open with Mac**: (1) facing calibration under motion (the yaw offset
  is a constant, one look tells us), (2) slammer + lancer bodies
  (voxlight's generic rifle grunt is the natural lancer; the slammer
  needs a pick). Size is settled (42).

---

## Dungeon pixel-art pass (opened 2026-07-12 -- piece-by-piece, Mac locks each)

Mac's direction: transform the walk view's granular look into pixel art.
Four pieces, locked one at a time: (1) the global PIXEL GRID, (2) palette
banding (4-5 shade bands per material ramp), (3) deliberate texture
(world-aligned stone courses / seams / cracks + ordered dither replacing
hash speckle), (4) ledge ink (1px dark edges on height steps).

**Frame coherence SHIPPED 2026-07-12 (Mac's eye: still movement when
walking).** Root cause: the TWO-CAMERA split -- terrain stepped on the
snapped camera while overlays (sprites, figure, shadows, slabs, shots)
glided on the smooth follow, a per-frame relative slide reading as ground
movement. Fix: ONE display camera (the smooth follow snapped once per
frame to the lo quanta) feeds projX/projY AND the terrain, and every
world-anchored draw floors to the PIX grid. The whole frame steps as one.
**Proven**: a sub-quantum walk step changes ZERO pixels outside the
animated figure zone; a quantum crossing translates the frame at exactly
12 view px with 100% match (42% at +-3px). Telegraphs stay smooth (they
animate by design).

**The SCROLL-CACHE SHIPPED 2026-07-12 (the performance law delivered;
Mac: "bake the dithering and motion look").** The lo terrain raster now
persists between frames, made EXACT by the snapped camera + world-locked
texture: same quantum key = pure blit (zero march); a horizontal crossing
= whole-block row shift + marching only the exposed columns (columns are
occlusion-independent); a depth or height crossing = full re-march at
crossing rate only. Emissive treat flicker updates at crossings -- the
look bakes. Live profiler in the __lb hook. **Proven**: idle 2s = 120
frames, ZERO columns marched, 0.0ms; scroll exactness = 7 differing
pixels in 32,400 vs a forced full re-march (the sparse tNow glow cells);
walking east 2s = 26 columns marched total vs 9,900 under the old
every-frame march (~380x fewer).

**Dither removal REVERTED same day (Mac).** The removal was tried and
reverted whole (git revert 3662b348); the ordered dither + surface
variation stand as piece 3 shipped them.

**Piece 4 SHIPPED 2026-07-12 -- ledge ink.** One lo pixel of flat
near-dark (a whisper of the material hue kept) on every height-step rim:
a per-column CREST tracker in the march accumulates climbing rise (any
span of 2+ rows), and when the run flattens (or meets the backdrop) with
total rise >= 4 rows, the run's top row is inked post-hoc -- the
terrain's answer to the sprites' rim line. Gradual ramps never ink; the
rim correctly leaves the frame when the camera stands under a wall.
Measured: 61 rim blocks across 53/90 columns tracing the start room's
ledges (doorways + open floor account for the rest). The 4-piece
pixel-art plan is COMPLETE pending Mac's overall eye. Knob: INK (0.2
family; the flat dark).

**Movement-jitter fix SHIPPED 2026-07-12 (Mac's eye: too much jitter).**
Root cause: the lo-res terrain re-rasterized under a CONTINUOUS camera --
every sub-block move re-rolled which world sample each block got
(shimmer). Fix: the terrain pass snaps each camera axis to its own
lo-pixel quantum (x: 1/ZVL, depth: 1/(T_CT*ZVL), height: 1/(T_HS*ZVL));
between crossings the raster is frame-identical, a crossing is a whole-
block translation -- clean pixel-art scroll. Overlays keep the smooth
camera (residual offset bounded by one lo block). Proven: 0.5u steps diff
at 22 / 0 / 38787 / 2 changed pixels -- identical between quanta, one
clean block step at the 2.27u crossing.

**Piece 3 SHIPPED 2026-07-12 -- deliberate texture.** Noise becomes
structure, all of it WORLD-ALIGNED: (a) ordered Bayer dither at the ramp
band transitions (world-indexed 4x4 -- edges step in pattern, never
noise); (b) floor slab SEAMS on a 12u world grid + rare diagonal crack
runs (8% of cells), flat one-step darkenings, floor-gated by the normal;
(c) wall stone COURSES -- mortar lines every 3.2u of world height with
brick joints staggered per course (7u bricks), applied in the slab fill
via inverse-projected world height; (d) the block variation swaps
screen-space ihash for world-height Bayer -- WHICH FIXES A REAL DEFECT:
the old texture swam against camera motion (screen-static pattern under a
scrolling world). Proven: a block-exact 9.09u camera shift aligns at
exactly 4 lo blocks with 97% match (33-41% at every other shift) -- the
texture rides the world. (e) a post-treat channel snap (QCH 10) collapses
the biome accents (strata, grit, tints) into flat pixel clusters: 536 ->
223 distinct colors. Knobs: SEAM_S, COURSE_H, BRICK_W, QCH.

**Piece 2 SHIPPED 2026-07-12 -- palette banding.** The continuous
gradients snap to flat cel bands, the sprites' own language: the biome
ramp lookup quantizes to SHADE_BANDS (9 as of 2026-07-19; shipped at 5, and
BAND_SCALE still carries the note that the TEX deltas were tuned against the
original 5-band ramp) levels inside shadeRGB (the
lambert + height factor fold in before the snap), the slab's vertical
falloff x block-variation factor snaps to FALLOFF_STEPS (4) quarter
steps, and the backdrop gradient bands (4 row steps + quarter-step
variation). Measured on the same terrain window: 2253 distinct colors ->
536 (4.2x fewer); the residual variety is treat()'s biome texture accents
+ door glows -- deliberately piece 3's territory. Knobs: SHADE_BANDS,
FALLOFF_STEPS.

**Piece 1 SHIPPED 2026-07-12 -- the pixel grid.** The terrain renders into
a buffer 1/PIX the view size (PIX = 3: 90x160 inside the 270x480 view) and
upscales nearest: ONE sample per 3x3 block, so the per-pixel hash grain
becomes a chunky per-block mosaic mechanically. Sprites, telegraphs, the
figure, and UI stay at view res on top (they carry their own pixel
identity). Proven live: 1398/1400 sampled floor blocks perfectly uniform
3x3 AND differing from their neighbors (mosaic variation intact; the two
outliers are overlay-covered blocks). Side effect: 9x fewer terrain
samples per frame (the performance law smiles). PIX is Mac's chunkiness
knob (2 subtler, 4 chunkier).

---

## Resume / state

- **Planning locked 2026-07-12.** Arc opened off Mac's direction (integrate
  project-final's dungeon systems; enemy combat TRANSLATES into the
  charge/telegraph grammar, never ports FPS behavior). All five open questions
  answered same day (see Decisions): name locked, roster order Fable's lead,
  direction sheets + the performance law adopted, roster additive to the
  surface morphs, seeded fixed waves with no live director.
- Donor systems verified shipped in project-final this cycle: ground-aware nav +
  bake/hydrate precompute (commit `3d93c69`, byte-identical hydrate, drift
  guard), encounters/waves/dormant bosses, the five-archetype roster + warden.
- **Phase A SHIPPED 2026-07-12** (see "Phase A as built"): composite extraction
  + the navmesh port + the adapter + prototype NAV/PATH proof + the 25-assert
  suite. The precompute pattern is live: BAKE bakes, the walk view hydrates.
- **Phase B SHIPPED 2026-07-12** (see "Phase B as built"): the seeded
  encounter roll, the seal/wave/release lifecycle, and the walk view fight
  proof. The seal shipped as door gates and was **replaced by the surface's
  arena on 2026-07-19** -- see "Phase B as built" for why.
- **Phase C slices 1-4 LOCKED by Mac 2026-07-12**: HUSK, RAVAGER
  (single-lane planted turret, final), IDOL, FLICKER -- all at the shipped
  numbers in their tuning tables. **The CURRENT wave mix** (chances shifted
  as each kind rolled in; this is the live set): husk 0.18 / ravager 0.14 /
  idol 0.09 / flicker 0.12 / lancer 0.19 / slammer 0.28. Open design
  question for Mac: the player's dungeon weapon (contact-kill is the
  harness stand-in).
- **Slice 5 (BULWARK) ON HOLD by Mac 2026-07-12.** Working state parked on
  the `wip/bulwark` branch (shield law + pressure walk + ignition-stamped
  mortar; 87/87 headless, with ONE open discrepancy: the live frontal-touch
  block failed while headless passes -- resume there before any lock). Not
  on main, not in the rolls.
- **Phase D slice 1 (voxlight billboards) SHIPPED 2026-07-12** -- the four
  locked kinds render as voxlight bodies in the walk view. Size settled by
  Mac same day (FOE_HEIGHT_U 42, tuned up from the measured player match at
  33). Still open: facing calibration under motion + the slammer/lancer
  body picks.
- **Frame coherence shipped 2026-07-12**: one snapped display camera for
  terrain AND overlays + grid-floored anchored draws; sub-quantum steps
  change zero pixels, crossings translate 100% whole-frame.
- **The terrain SCROLL-CACHE shipped 2026-07-12** (the performance law's
  walk-view item): idle = zero march, horizontal motion = exposed columns
  only (~380x fewer column-marches walking east), depth/height crossings
  re-march at crossing rate. Exact by construction; glow flicker bakes.
- **Dungeon pixel-art pass COMPLETE 2026-07-12** (pending Mac's overall
  eye): pieces 1-4 all shipped same day -- PIXEL GRID (blocks proven
  uniform, jitter fixed via the snapped terrain camera), PALETTE BANDING
  (2253 -> 536 colors), DELIBERATE TEXTURE (world-locked at 97%, 536 ->
  223), LEDGE INK (61 rims / 53 columns traced).
- The warden remains the last roster kind when Phase C slices resume.
- ~~Pre-existing test failures on main~~ **RESOLVED 2026-07-19** (`71655367`,
  "repair three gates"): surface-world, class-editor-audit and inventory-items
  all pass, and the runner is un-chained so one red no longer hides the rest.
  `test:fast` is fully green (33/33 suites). The note above described the state
  on 2026-07-12 and is kept only as history — do not plan around it.
