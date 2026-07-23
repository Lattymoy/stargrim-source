# Cavern Integration Arc

**Status:** COMPLETE 2026-07-21. All five phases shipped. You can stand on a
planet, find a sinkhole, climb down into a cavern that is the same place on every
visit, fight in it under the surface's own combat, walk through it, and come out
somewhere else on the planet — and it survives closing the game.

Opened 2026-07-19 (planning, Mac). Took the prototype-complete walk view from the
[[Dungeon Combat Arc]] and put it in the game. Mac's framing decision, which the
whole arc is built around:

> "Planet surfaces will be cavern entrances and exits."

| phase | what shipped |
| --- | --- |
| **0** | the walk view becomes `CavernScene`: nine extraction slices, seven at 0 bytes against a pinned frame oracle |
| **A** | mouths as seeded surface features, a cavern from a seed, and entry |
| **B** | `caveTransition` — the descent, and the climb back out |
| **C** | the pairing: a cavern is one place with two doors |
| **D** | persistence — and almost nothing stored |

**Mac's parity call, mid-arc:** *"it all needs to be 1 to 1."* Movement, combat
and the HUD are the surface's own code rather than a copy of its behaviour —
`driveFoot`, `combatCore`, `surfaceHud`. See "1 to 1" below.

A cavern is not a separate place you teleport to. It is a hole in a planet's
ground, entered at a mouth you can see and stand on, and left at another one —
so a cavern is also a way of getting somewhere on the surface.

---

## Where this starts from (the true state, 2026-07-19)

Half the integration is already done, because the work went into shared modules
rather than into the prototype's HTML. **These link today, unchanged:**

| module | what it gives the game |
| --- | --- |
| `src/dungeon/composite.js` | the bake: cells, combat mask, heightfield, doors, openings |
| `src/dungeon/dungeonNav.js` | navmesh + the combat-component flood |
| `src/dungeon/encounters.js` | zones, waves, the arena seal |
| `src/dungeon/foes.js` | the roster (husk, ravager, idol, flicker) |
| `src/morph/rover.js` | the machine itself |
| `src/morph/drive.js` | its movement — shared with the surface as of `cf37a9d1` |
| `src/space/combatCore.js` | its combat — shared with the surface as of `3a23ae9f` |
| `src/space/encounterZones.js` | the arena confinement, shared with the surface |

**What is NOT linkable** is the walk view's renderer and loop: roughly a thousand
lines living inside `prototypes/layout-builder.html` — the samplers over the
composite, the day clock, the band shading pipeline, the projection, the march
with its scroll cache and sub-pixel blit, the entrance painting, the arena ring,
the player draw, and the update/fight wiring. Nothing of that exists anywhere
else; it **is** the cavern's look. Linking without extracting it means the game
re-draws the cavern itself, which is the duplication that produced
`composite.js` in the first place — the bake lived in two places and drifted.

The layout editor (the top ~850 lines of the prototype) does **not** cross over.
It is an authoring tool and stays one.

---

## Phase 0 — the scene comes out of the prototype

**The prerequisite. Nothing else in this arc can start.**

`src/dungeon/cavernScene.js` — a `CavernScene extends Scene`, the shape
`SurfaceScene` and `VesselScene` already use: `enter(game, ctx, W, H)`,
`update(dt, game)`, `render(ctx, W, H, game)`, `exit(game)`. It takes a baked
composite and owns its canvas. Registered by key in `startRuntime.js` beside the
others.

The extraction is mechanical, not a rewrite: the functions move verbatim and the
prototype then imports them back, so there is exactly one copy and the prototype
keeps working as the tuning surface.

**Verified the way `composite.js` was:** render one pinned frame — fixed seed,
fixed biome, fixed camera, fixed `tod` — in both the prototype and the extracted
scene, and compare byte for byte. A port that changes the picture fails the
check. This is the whole reason the extraction is safe to do at all.

**Not crossing over:** `__lb`, the URL dials (`?tod`, `?t`, the TEX knobs), the
tuner probes. The scene takes what it needs as constructor options; the rest is
prototype-only.

### Phase 0 progress

**The oracle exists and is deterministic** (`test-harness/cavern-frame.mjs`):
one pinned frame -- seed 42326501, biome 34, camera (0, 120), `?tod=0.45`,
`?t=1000` -- captured as raw pixels. Two independent runs now differ by **0 bytes
of 518400**.

Building it uncovered a defect that had nothing to do with extraction and
mattered more than it did: **the dungeon was not reproducible from its seed.**
Two boots with an identical seed field produced different encounter anchors.
Three causes, all fixed:

1. `prototypes/dungeonModules.js` rolled every room on `Math.random()` --
   `caRoom`, `blobRoom`, `riftRoom`, `hubRoom`. A seed fixed the ARRANGEMENT of
   rooms and never the rooms themselves. They take a seeded stream now, and
   `genModuleRoom(kind, size, rough, type, seed)` is a pure function of it.
2. The room LIBRARY was built at boot from the seed field, which is randomised on
   every load by design -- so the starter set was different every time. It is
   pinned to `LIB_SEED` now; GEN SET still rolls a fresh library from the live
   seed.
3. The library keyed its entries by `Date.now()`, so a saved layout referred to
   rooms that no longer existed. Keyed by kind now.

Without this, Phase C's "a cave is a place, not a roll" was not implementable:
the same mouth pair would have opened a different cavern every visit.

Two smaller things the oracle needed, both prototype-only: `?t=` pins the world
clock (a frame carrying pulses and gaits cannot be diffed), and `__lb.set` zeroes
velocity, because the machine has momentum now and a teleport that leaves it
running keeps sliding.

**Slices landed.** Each one moves code out verbatim, has the prototype import it
back so there is one copy, and is checked against the oracle before it ships.

| slice | what moved | oracle |
| --- | --- | --- |
| 1 | `cavernShade.js` — the pipeline's pure half: `smooth`, `hash2`, `ihash`, `norm3`, `rampRGB`, `vn`, `mix3`, `seamF` | 0 bytes |
| 2 | `cavernDay.js` — the day clock: `todFor`, `sunElFor`, `dayAmtFor`, `skyGroundAt` | 0 bytes |
| 3 | `cavernSurface.js` — the world-facing half: `treatBand`, `shadeRGB`, `doorDetail`, the `TEX` dials and the shading constants | 0 bytes |
| 4 | `cavernField.js` — the samplers over the bake: `hfAt`, `elev`, `walkable`, `combatAt`, and the composite state itself | 0 bytes |
| 5 | `cavernTerrain.js` — the march: the snapped camera, the column raymarch with its courses and ledge ink, the scroll cache, the sub-pixel blit, and the view's geometry | 0 bytes |
| 6 | `cavernOverlay.js` — the projection, the opening painted on wall, and the arena ring | 0 bytes |
| 7 | `cavernBodies.js` — the roster's rendering: the locked telegraphs, the billboard bodies with their slab fallback, the volleys, and the sprite atlas | 0 bytes / 1960 px |
| 8 | `cavernPlayer.js` — the morph: its buffer and coat, the walker build, the swing, the pixel-grid blit | 0 bytes |
| 9 | `cavernSim.js` — the world's step: the drive, the arena confinement, the greatsword string, the gait, the seal lifecycle, the wave ladder, the camera follow | behavioural |

Slice 3 is the first that could not simply be lifted: `shadeRGB` reads the
composite, the biome, the openings and the doors. Its world is **handed** to it
now — `createCavernSurface(deps)` takes the things that do not change across a
run (the samplers over the bake, its bounds, the zone flag), and six FRAME fields
are set once per frame (`biome`, `openings`, `doors`, `t`, `el`, `day`). That
split is the scene's constructor, stated early: everything a cavern needs to
shade itself is either a sampler over its own bake or one of six values.

The move was made by mechanical substitution on the extracted text rather than by
retyping — `activeBiome → S.biome`, `openings → S.openings`, `doors → S.doors`,
`tNow → S.t`, the samplers and bounds to `deps`, and `sunEl()/dayAmt()` to the
frame's precomputed values (identical arithmetic; the clock does not move
mid-frame). **Lint caught three faults the eye would not have:** `projX`/`projY`
came along as dead code and went back (they belong to a later slice), `SHAFT_LIP`
did not come along and had to, and one `sunEl()/dayAmt()` pair had been reflowed
by the formatter past the substitution and escaped it. `src/` is linted and the
prototype is not, which is the second time this arc that moving code into `src/`
has surfaced something the prototype was hiding.

The `TEX` dials are exported as one object so the prototype's URL switch can keep
mutating them in place for on-device tuning. That switch reads `location` and
stays in the prototype: a module has no business knowing about a query string.

The day's functions take their inputs rather than reading globals, which is what
lets the scene own a clock without the prototype's URL pins coming with it. The
pins stay behind.

A field is a baked composite plus the four questions the renderer asks of it, and
it is the other half of what `createCavernSurface` needs — the surface takes
`elev` and `combatAt` as deps, and this is where they come from. Between the two,
**a cavern can shade itself from nothing but its own bake.** The field also
carries the bounds as live properties, so it simply *is* the bounds object the
surface wanted, with no getters to keep in step across a rebake.

`walkable` imports `WALK_T` from `dungeonNav.js` rather than repeating `-2`: the
walkability law has one source, and the navmesh is built against the same number.

The field has a contract test of its own now
(`test-harness/tests/cavern-field.test.mjs`, 413 assertions): ROCK off the grid,
bilinear interpolation between cells, a stable and bounded `elev` jitter, the
border inset, and the mask lookup. The frame oracle proves the pixels did not
move; this proves the contract holds on its own, which is what the scene will
depend on.

Slice 5 is the piece the rest of the phase was clearing a path for. It needs only
two things from outside itself — a FIELD to sample and a SURFACE to colour with —
and it hands back the DISPLAY camera, because the snap happens inside it and the
overlays must project through the same quanta or they slide against the ground.
The view's geometry moved with it (`RW`, `RH`, `ZV`, `T_CT`, `T_HS`, `camZ`,
`HORIZON`, `PIX`, `ZVL`, `RWL`, `RHL`, `BW`, `BH`), because the march is what
defines it. The backdrop table stays in the caller and is handed over with
`setBackdrop`, since it is world-independent.

Slice 6 took the projection with it, because everything that projects is an
overlay — the terrain does its own in lo space, inside the march. These use the
TRUE camera rather than the snapped one: the sub-pixel blit draws the raster
where the true camera says, so an overlay pinned to the quantum would slide
against the ground it stands on.

**The oracle grew a second frame, and lost a third.** The original single frame —
open floor, no seal, no mouth in view — would have passed slice 6 at 0 bytes
without the opening or the ring drawing at all. An oracle only proves what it
covers. So an ENTRANCE frame was added, stood at a mouth, and it is byte-exact.

A SEALED frame was added too and then removed. A sealed zone has foes walking on
wall-clock dt, and two identical runs measured 0.4% drift once and **7.75%** the
next; nothing can be proved against that. Two rescues were tried and both failed
honestly: a colour detector for the ring fired about as often on ring-free
terrain (427 against 355), because the ring draws with `lighter` compositing and
ADDS rather than tints; and a percentage tolerance would have had to be raised
until it passed, which is not a test. The arena is covered where it *can* be
exact — the encounters suite asserts its geometry and confinement headlessly,
with no renderer in the way.

`test-harness/cavern-frame-diff.mjs` compares two captures with no tolerance
anywhere in it, deliberately.

Slice 7 took the sprite atlas with it, because it exists for nothing else; its
search paths are passed in rather than baked, so the prototype looks beside
itself and a scene will look wherever it is served from.

**The oracle had to grow before that slice could be trusted.** Both existing
frames were foe-free, so extracting the bodies would have passed at 0 bytes with
nothing drawing. A FOES frame was added — one of each kind spawned into a FROZEN
world (`__lb.freeze`: the sim stops, the frame keeps drawing) — and the freeze
has to land *before* the spawns, since a body created into a stopped world has
never been stepped.

It still would not sit still: 79 bytes of drift, 35 with the freeze moved
earlier, 60 after waiting on the atlas (a real race — a body draws as a slab
until it loads — just not this one). So it is not compared across captures at
all. It is compared to a **control inside the same capture**: the terrain frame
is the same camera with no bodies, so the pixels differing between them ARE the
bodies. 1960 of them, before the slice and after.

That is the discriminating test the arena ring never got, and the difference is
the control. Without one, a detector cannot tell a thing from its absence — every
colour test tried on the ring fired about as often on ring-free terrain.

**Slice 9 needed two things the eight before it did not.**

*A different move.* The regex pass that carried the others renames symbols across
the extracted text — harmless where those words were rare in prose, ruinous here,
where the sim's comments are all "player" and "foes" and "the zone ladder". The
first attempt produced `S.foes.js` and "the S.player weapon", and double-applied
to method declarations it had already rewritten. It was reverted whole. The
second pass substitutes on CODE ONLY, skips object-literal keys, and leaves the
functions as plain declarations so no brace surgery is needed.

*A different proof.* The frame oracle pins a static camera, so a broken drive or
a dead combo would photograph identically — it cannot cover a sim.
`test-harness/sim-behaviour.mjs` covers it instead, with the two facts that
matter: the speed curve ramps in ~200ms, caps at 51.5 against
`WALKER_DRIVE.MAX` 54, and halves every 100ms on release (`FRIC` 7.0); and a
husk standing in reach dies to a string that swings itself, with no input at all.

Input arrives as a vector. Keys and the touch stick are the caller's surface — a
scene reads them from the runtime, the prototype from its own listeners — and the
sim only ever wanted the direction they add up to.

**The prototype is 1,486 lines, from 2,605 when the arc opened.** Nine slices.

---

### Phase 0 is CLOSED

`src/dungeon/cavernScene.js` — `CavernScene extends Scene`, registered in
`startRuntime.js` beside `SurfaceScene`. It owns nothing of its own beyond the
wiring: a field to sample, a surface to shade with, a terrain to march, an
overlay to project through, bodies, a morph, and a sim to step them. That is the
whole point of the phase — everything that draws or steps a cavern lives in a
module the game imports, and the prototype imports the same ones.

Proved by mounting it standalone (`test-harness/cavern-scene.html`, registered in
`vite.config.js` as every HTML must be): given a two-room layout and nothing
else, it bakes, navs, rolls its encounters, and renders — **206 tones, the full
frame lit**, with no prototype anywhere in the page.

The repo's own orphan guard then failed it, correctly: a scene no entry point
reaches is dead code. Registering it is what made it real.

**It does not choose where it is, deliberately.** A cavern's seed will derive
from the pair of surface mouths it connects (Phase C); until those exist, the
scene takes its layout from `game.cavern`. `exit()` persists where the player
stood.

**Phase A is next**: mouths as seeded features of a planet's surface.

(That list is spent: slices 6&ndash;9 took the projection, the overlays,
`drawPlayer` and the sim, and the wrapper closed the phase.)

---

## Phase A — the mouth on the surface

A cavern mouth is a real feature of a planet's ground, not a menu entry.

- **Placement.** Seeded per planet, from the planet's own seed, so a world's
  mouths are stable across visits and identical for every player. Density and
  siting rules (terrain slope, biome, distance apart) are a tuning question and
  belong on Mac's eye, on a dial.
- **The visual.** A dark opening in the terrain with the surface's own lighting
  on its lip. The cavern side already paints an opening on rock with a day-driven
  shaft (`c521e863`, `e47e799b`); the surface side should read as its outside
  face, not as a different object.
- **The trigger.** Walking into the mouth enters, the way the surface already
  handles its own contact events. No prompt, no button, unless Mac wants one.

### Phase A as built

**Placement** — `src/space/caveMouths.js`, on the pattern `wreckSites` and
`encounterZones` already use: a coarse cell grid, a hash gate, every mouth a pure
function of `(cell, seed)`, nothing stored. Rarer than a wreck on purpose: a
wreck is something you drive past, a mouth is a door out of the scene, and a PAIR
of them is a route. At 0.035 per 900-unit cell the mean distance to the nearest
other mouth measures **2,616 units**.

**A cavern from a seed** — `src/dungeon/cavernLayout.js`. The layout generator
came out of the prototype's editor so the game can build a cavern from a mouth's
`cavernSeed` alone. `makeFootprint` stayed behind: it builds a canvas thumbnail,
which is editor decoration, and a module the game imports has no business making
canvases. Reading that code found a live bug &mdash; the generator identified a
hub by whether a block carried L/R ports, which stopped discriminating the day
every room opened on all four edges. `type === 'junction'` still means it.

**The room library moved** — `prototypes/dungeonModules.js` &rarr;
`src/dungeon/modules.js`. It was always a real module; while it sat under
`prototypes/` the game could not import it.

**The biome list moved** — `src/dungeon/cavernBiomes.js`, 61 biomes, with
`biomeForRolls` turning `layoutFromSeed`'s own rolls into one. So a seed is the
whole place: its rooms AND its colour. It had been built inside the editor, which
was fine until entry made the *scene* pick a biome too.

**The visual** — Mac picked SINKHOLE from four treatments on
`prototypes/cave-mouth-tuner.html`: a ring of broken rock around a hole falling
inward, which is the one that reads from directly above. Drawn in `surfaceWorld`,
lit by `SUN.day`, the hole falling in five flat bands so it posterises with the
ground rather than being a gradient over it.

**Entry** — the world answers `enteredMouth()`, the scene decides. On foot only.
`HOLE_FRAC` is shared between the renderer's ellipse and `atMouth`'s radius,
because they were separate numbers once and a 130-unit mouth accepted you only
within the middle 47% of the hole you could see &mdash; Mac found a sinkhole and
could not walk into it.

**A sinkhole is a HOLE** (Mac, 2026-07-21). It scales with distance — the
surface's projection is orthographic, so nothing on it shrinks with range, and a
hole in the ground reads wrong that way; the falloff is 1 at the camera's own
position, which keeps what you can USE the same as what you can SEE where it
matters. It blocks movement, per axis, beside deep water: you walk to the rim and
slide along it, and the rover is blocked too. And the INTERACT BUTTON descends,
ahead of the suit toggle like the extractor, because it is the rarer and more
deliberate act.

That last one retired an invisible rule: walking in used to do nothing at all if
you happened to be in the rover, and said nothing about why. ~~**Open, and Mac's
call:** entry requires being on foot.~~ The button is simply not offered in the rover, which is a rule you can see.

---

## Phase B — the transition

`src/space/caveTransition.js`, on `descentTransition.js`'s exact shape:
`startCave / tickCave / renderCave / caveDone`, the module owning the frame while
it runs with the Runtime frozen underneath.

The beat: the surface frame darkens toward the mouth, the light narrows to the
opening, a flash masks the swap, and the cavern's first frame is revealed with
the day's own colour still in its entrance shaft — so walking in at dusk arrives
at dusk. Reversed on the way out.

---

### Phase B as built

`src/space/caveTransition.js`, on `descentTransition.js`'s shape:
`startCave / tickCave / renderCave / caveDone`, the module owning the frame while
the Runtime freezes the scene underneath. The Runtime drives it as
`effect: 'cave'`, beside `fade`, `descent`, `ascent` and `warp`.

**There was no transition at all before this, and nothing said so.** Entry
requested `effect: 'descent'` — whose branch the Runtime only takes when the
outgoing scene provides a `landContext`, which `SurfaceScene` has never had. The
branch fell through and the swap was an instant CUT: one frame a hillside, the
next underground. It failed silently for as long as entry existed.

The beat: the world outside the mouth darkens inward while the mouth itself
warms — the light you are walking into becoming the only light there is — then
the aperture swallows the frame and the cavern is revealed through it, opening
from the same point on screen. The scene hands over the mouth's SCREEN position
(`mouthScreenPos`), because the surface drew that sinkhole and a transition that
recomputes a projection is one that can disagree with the picture it is leaving.

**The way out (completed 2026-07-21).** Going down worked and coming up did not
exist — you could enter a cavern and never leave it. Standing at an opening, the
button climbs, on the shape entry uses: proximity, not collision, because you
cannot walk *through* an opening — the wall is solid and the mouth is painted on
it. Never while sealed: a seal is the promise that you finish the fight, and the
button is the coup until you have. An opening facing +y is skipped, the same rule
the painting and the shaft already follow.

The transition is the descent's own beat run outward — `caveTransition` had
threaded `outward` from the start and nothing ever called it. `placeAtMouth` puts
the player on the ground beside the mouth, on foot, facing it: south of it, so
the hole sits up-screen, which is the direction this camera looks. You come out
facing what you just left. `SurfaceScene` consumes `game.cavernReturn`, an
address already being written on the way in that had **never been read**.

---

## Phase C — the pairing

This is the part Mac's framing actually decides, and it is worth stating plainly:
**a cavern connects two surface mouths.** Its entrance is the one you came in by;
its exit puts you out somewhere else on the planet.

- The cavern's seed derives from the **mouth pair**, so the same two mouths
  always yield the same cavern — a cave is a place, not a roll.
- `bakeComposite` already chooses and returns `openings`: the free port nearest
  the spawn is the entrance, the farthest is the exit (`3ff4bd4c`). Those two
  bind to the two surface mouths.
- Coming back out at the entrance returns you to the mouth you entered by.
  Reaching the exit puts you at its partner — which makes a cavern a shortcut
  through terrain, and gives a reason to go through rather than around.

### Phase C as built

**Symmetry is the whole contract.** Nothing is stored, so both ends must compute
the same cavern from geography alone — if A's partner is B but B's partner is
some third mouth, the cavern you walk out of is not the one you walked into.

The rule is **mutual best**: each mouth scores every other within reach and takes
its favourite, and a pair exists only when the two choose each other. That is
symmetric for free, where "nearest" or "first found" is not — measured, dropping
the mutual confirmation produces **60 asymmetric pairings out of 250 mouths**.
The score prefers DISTANCE, ties broken on the cell index identically from either
end: a cave that surfaces fifty metres away is a hole, one that surfaces across a
mountain is a route. Median tunnel **3,200 units**.

`pairSeed` sorts the two cells before hashing, so either end computes the same
number and finds the same rooms — verified end to end.

The pairing is asked of the WORLD rather than the scene, because it needs the
planet's placement seed and `mouthSpotOk`: a partner that failed its siting was
never drawn, and surfacing inside a cliff is worse than a dead end.

**~~Open for Mac~~ — answered by geography.** 56% of mouths pair into through
routes and 44% are dead ends, decided by where they happen to be rather than by a
roll. A dead end opens the cavern it always opened (its own `cavernSeed`), so
nothing about single-mouth caverns changed.

---

## Phase D — persistence

`src/dungeon/cavernProgress.js`, on the shape `createGateState` already uses.

**The interesting property is NEGATIVE: almost nothing is stored.** Where mouths
are, what a cavern's rooms look like, which two mouths pair, what biome it wears
— all of it derives from a planet's seed and a mouth's cell, and storing any of
it would create a second answer that can disagree with the first. This arc was
bitten by exactly that four times (a flinch constant, a room size, an entry
radius, a hub test), so the suite asserts the ABSENCE as firmly as the presence:
`cavernProgress` names no instances, connectors, rooms, biome, partner or
openings anywhere. Verified by storing a biome — it fails, by name.

What IS written down is only what the player did:

- **found** — mouths stood at, so a map draws what has been seen and nothing else
- **cleared** — keyed on the cavern's SEED, which Phase C makes the mouth PAIR
  decide, so clearing a through route from one end clears it from the other
- **inside** — the mouth CELL and the seed, never a position: a cell is the same
  fact on every device and at every scale, where a float is something a later
  change to placement would silently invalidate

**A session that ends underground resumes underground.** `startRuntime` rebuilds
the cavern from `inside.seed` and boots into it, which is only possible *because*
the contents were never saved. An explicit `?start=` still wins.

The sim REPORTS a clear and the scene RECORDS it — the same split the world/scene
seam uses for entry, and why the sim needs no knowledge of save state at all.

---

### Phase D as built

`src/dungeon/cavernProgress.js`, on `createGateState`'s shape: a small state
object, stable keys, and helpers that own the key-building.

**The interesting property is negative — almost nothing is stored.** Where mouths
are, what a cavern's rooms look like, which two mouths pair, what biome it wears:
all of it derives from a planet's seed and a mouth's cell, and storing any of it
creates a second answer that can disagree with the first. This arc was bitten by
that four times (a flinch constant, a room size, an entry radius, a hub test), so
the suite asserts the ABSENCE as firmly as the presence — `cavernProgress` must
mention no instances, connectors, rooms, biome, partner or openings. Verified by
storing a biome: it fails, by name.

What is written down is only what the player did:

- **found** — mouths stood at, so a map draws what has been seen and no more
- **cleared** — keyed on the cavern's SEED, which Phase C makes the mouth PAIR
  decide, so clearing a through route from one end clears it from the other
- **inside** — the mouth CELL and the seed, never a position: a cell is the same
  fact on every device and at every scale, where a float is something a later
  change to placement would silently invalidate

**A session that ends underground resumes underground.** `startRuntime` rebuilds
the cavern from `inside.seed` and boots into it — possible only *because* the
contents were never saved. An explicit `?start=` still wins.

The sim REPORTS a clear and the scene RECORDS it: the same split the world/scene
seam uses for entry, and why the sim needs no knowledge of save state.

---

## THE ARC IS COMPLETE (2026-07-21)

Stand on a planet, find a sinkhole, climb down into a cavern that is the same
place every visit, fight in it, walk through, and come out somewhere else on the
surface — and it survives closing the game.

---

## Order, and why

0 → A → B → C → D. Phase 0 is a prerequisite for everything and carries no design
risk, so it should go first even though it is the least visible. A and B together
are the first thing that is actually playable end to end: stand on a planet, walk
into a hole, and be somewhere else. C is what makes it matter. D is what makes it
survive a session.

---

## 1 to 1 with the surface

Asked for mid-arc and worth recording as a list, because "the same" turned out to
mean the same MODULE four separate times:

- **Movement** — `driveFoot` in `src/morph/drive.js`, the surface's own on-foot
  motion AND gait. Sharing only the top speed was not enough: the cavern ramped,
  coasted and eased its turn where a person starts, stops and turns instantly.
- **Combat** — `combatCore` supplies the string, cone, reach, step-in and
  hitstop; `hitFoe` delegates to `applyHit`; `killFoe` means one thing whatever
  landed the blow; `bounceInArena` holds the ring; both weapons run off the
  ship's loadout; the smash gauge charges and spends on the surface's numbers.
- **The HUD** — `renderSurfaceTopBar`, `renderFloatingStick`,
  `renderActionButton`, and the `renderSettingsMenu` / `renderInventoryDropdown`
  dropdowns, all from `src/ui/surfaceHud.js` on `SURFACE_HUD_CFG`. The pointer
  order is the load-bearing part: inventory, menu, bar, button, joystick — the
  joystick claims the whole canvas, so anything after it never sees a tap.
- **Loot** — `src/space/combatDrops.js`: a kill drops glint (rare core), the blob
  falls and settles, and a cleared room VACUUMS it to the player. The cavern paid
  nothing at all until this — the prototype's fights never did, and Phase 0
  carried the silence across.
- **Death** — HP gone means DOWNED, on the surface's rule: a 1.4s freeze, then the
  seal lifts, the bodies go, and the unswept loot and the on-person stash are
  lost. It had been a harness convenience that refilled you to 100 in place.
- **Feedback** — damage floaters (`combatFloaters.js`), the attack-reach ring
  (`combatRing.js`, tracking the LIVE step so nothing inside it is whiffed at;
  see _Dungeon reach_ below for why the cavern scales it),
  camera shake on the same events, the weapon pose (the machine had been
  hardcoded to the greatsword), and the full combat-audio cue set with the music
  building as the wave thins.

**That is the twelve.** Movement, combat mechanics, HUD, loot, death, shake,
floaters, the reach ring, the weapon pose, audio, the menus — and a real BUG
underneath: 20% of every fight spawned outside the ring the player is clamped in,
because the arena was sized after its candidates were chosen.

What each fix exposed is the pattern worth keeping: two constants that happened
to be equal (`FLINCH_S` and `MELEE_HIT_FLASH`, both 0.18), then two that had
DRIFTED and nobody saw (`VAC_DUR` 0.6 on the surface against 0.55 in the module I
had just written to unify it); two damage paths where only one finalised a death;
a coup that refilled its own gauge because a second argument was missed; a bot
swinging an invisible sword because its weapon was a literal. None looked wrong.

**What is NOT parity, and remains:** the loop has never been driven end to end in
a browser — walk to a sinkhole, press the button, fight, cross, climb out the far
side. Every seam is guarded by a test; the feel is a playtest.

---

## Rules this arc inherits

- Anything shared with the surface comes from the surface's module, never a copy.
  Movement and combat already do; the transition and the mouth visuals should.
- Every extraction is checksum- or frame-verified against what it extracted from.
- The prototype stays alive as the tuning surface after Phase 0, importing the
  same modules the game does.

---

## Dungeon reach (2026-07-23)

The player's attack ring read over-long in the cavern, and the cause was not the
ring: the combo definitions are SHARED with the surface, but the cavern renders at
`ZV` 1.45 against the surface rover's 1.25, so the identical world reach drew ~16%
bigger on screen (60.9px against 52.5px).

`PLAYER_REACH_SCALE` (0.8, `cavernSim.js`) trims the blade in the dungeon only —
reach 42.0 → 34.8 world units, 60.9 → 50.5px, which now reads close to the surface.
The surface is untouched: `stepRing`'s new scale argument defaults to 1.

**The ring is not shrunk on its own.** It exists to promise that an enemy inside it
is not whiffed at, so the scale is applied from that ONE constant to every place
that reads reach — the melee hit test, the ring, and the `inReach` test that holds
the combo string (that last one would otherwise have kept the string alive for
enemies the shortened blade could no longer touch). Verified the ring settles at
exactly the hit-test reach.

Two things deliberately NOT scaled: the enemy body radius, which is the foe's size
rather than our reach, and the **heavybolt**, which draws a firing lane whose target
marking still uses full range — shrinking that lane alone would misreport it.
