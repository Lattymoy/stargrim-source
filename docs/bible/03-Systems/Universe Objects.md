# Universe Objects (Stargrim)

**Status:** DRAFT, started 2026-05-29. The function + influence layer of the
cosmos. Companion to the celestial polish pass: that pass gives each object
its FORM (visuals); this doc defines its FUNCTION (what the player does with
it) and its INFLUENCE (how it shapes the universe around it). The three feed
each other - an object's function should be legible in its form.

Sources: [[Game Vision]], [[Celestial Bodies]] (form + polish targets),
[[Space Map Arc]] (the map the objects live on), [[Space Integration Arc]].

> Labels in this doc: **CANON** = Mac's stated vision, do not contradict.
> **PROPOSED** = a framework drafted for ratification, change freely.
> **OPEN** = unresolved decision, do not invent past it.

---

## Vision (CANON)

**Stargrim** (formerly Project Pace) is a hardcore survival, extraction-lite
space RPG. The player chooses from a selection of starfarers and is thrust
onto a desolate planet devoid of life. On the brink of survival, they
scavenge for gear and hope for a ship.

Once offworld, they are thrust into the stars: encountering wild creatures
and horrors, enemy foes, friendly recruitable allies, and maintaining their
starship as they long for survival.

A planet's ecosystem is determined by its distance from its star and the
star's type. Neutron star systems present unprecedented challenges, and the
black hole at the centre of each galaxy holds the greatest mysteries.

**The loop:** survive -> scavenge -> escape -> traverse -> maintain -> survive
deeper. Death (or loss of the ship) is the failure that ends a run; the
universe is indifferent and mostly hostile.

---

## The three faces of every object

Every object in Stargrim is defined on three axes. The polish pass and this
doc advance together, one class at a time.

1. **Form** - the procedural visuals ([[Celestial Bodies]]). Already built for
   16 classes; polish pass adds detail.
2. **Function** - what the player can DO with/to it: land, scavenge, mine,
   dock, fight, recruit, refuel, fast-travel, investigate.
3. **Influence** - what it DOES to the universe regardless of the player:
   sets a system's ecosystem, projects a hazard field, anchors a galaxy,
   gates travel, seeds threats.

Design rule (PROPOSED): **function must be legible in form.** A resource-rich
asteroid looks mineral-veined; an irradiated star looks violent; a derelict
that still has power flickers. The polish pass implements the visual cues that
this doc assigns meaning to.

---

## Classification (PROPOSED)

A taxonomy, not a flat type tag: **Category -> Class -> Traits**. Traits are
seeded modifiers that vary an instance's function/influence (a star can be
`flaring`; an asteroid `metallic`; a derelict `powered` / `infested`).

| Category | Classes | Role in Stargrim |
|---|---|---|
| **Stars** | yellow dwarf, red dwarf, white dwarf, blue giant, red giant | System anchor + light source; sets the ecosystem gradient + system hazard |
| **Worlds** | scorched, rocky, temperate, ice, gas giant (+ moons) | Survival surfaces: where you land, scavenge, fight, and nearly die |
| **Minor bodies** | asteroid / field, comet, cracked planetoid | Raw + volatile resources; navigation hazards; ambush/anomaly sites |
| **Structures** | station, derelict | Player-facing function nodes: trade/recruit/repair, scavenge |
| **Phenomena** | neutron star, black hole, rings | Extreme-challenge + endgame mystery; resource/hazard bands |
| **Ambience** | backdrop / panorama | Non-interactive mood + lore (never a target) |

---

## Keystone: the ecosystem gradient (CANON mechanic, PROPOSED model)

> "A planet's ecosystem is determined by its distance from its star and the
> star's type." This is the rule the whole world model hangs on.

**Model (PROPOSED):** each star class emits an energy profile that defines a
**habitable band** at some orbital-distance range. A world's ecosystem is a
function of where its orbit falls relative to that band:

```
ecosystem(world) = bandPosition(world.orbitRadius, star.class)
   inner of band  -> scorched / molten     (too hot: heat + radiation kill)
   within band    -> temperate / habitable  (life possible: the rare green)
   outer of band  -> ice / frozen           (too cold: exposure kills)
   no atmosphere  -> rocky / airless         (variable, always exposure-lethal)
   gas giant      -> no surface; its MOONS run the same band test
```

Star class shifts + scales the band (PROPOSED starting intuitions, to tune):

| Star class | Band character |
|---|---|
| Red dwarf | Dim: tight, close-in band; habitable worlds are tidally stressed |
| Yellow dwarf | The "kind" star: a clean, moderate band (best odds of green) |
| White dwarf | Cooling remnant: faint, shrunken band; mostly frozen system |
| Blue giant | Violent + bright: band pushed far out, brutal inner radiation |
| Red giant | Bloated: inner worlds scorched/engulfed, band far out |
| **Neutron star** | **No habitable band. Entire system hostile (radiation, pulsar sweeps). Unprecedented challenge; rare high-value resources.** (DRAFT) |

This means **planet type should be an OUTCOME of (star class, orbit), not
rolled independently.** Current `generateSystem` assigns types more freely; a
generation pass (later) should derive type/ecosystem from the gradient so the
map reads as a coherent system. (OPEN: how hard to retrofit vs regenerate.)

### Three-tier influence (CANON model, 2026-05-30)

Each scale has one object that sets its danger/reward band, and they nest:

| Scale | Influencer | What it sets |
| --- | --- | --- |
| **Galaxy** | **Black hole** (core singleton, one per galaxy) | The galaxy-wide gradient band: danger + reward rise as you move inward toward the core. The black hole is the fixed apex (endgame). Not a rollable system - it IS the core. |
| **Region** | **Neutron star** systems | A neutron star is a real, rollable star class with its own (brutal) system, AND it projects a regional influence band over its part of the galaxy - a local hazard/reward warp layered on the black hole's galaxy gradient. |
| **System** | **Star class** | Sets the in-system habitable band (the ecosystem thermostat, already built): inner scorched -> band temperate -> outer ice. |

A system's final danger/reward context = galaxy gradient at its radius + any
nearby neutron-region influence; then its own star class decides what's livable
inside it. Bands nest galaxy -> region -> system.

**Core black hole, AS-BUILT (2026-06-17; galaxy-map redesigned 2026-06-18):** Every
galaxy carries a central black
hole at its core node (`galaxyShape.hasBlackHole` is always true: the core is the
galaxy-exit gate you descend through, and astronomically nearly every large
galaxy has a central supermassive black hole; only small irregulars are the
real-life gray area). It shows two ways. On the **galaxy map** (2026-06-18
black-hole-first redesign), the galaxy renders around its hole: `galaxyRender`
carves a dark event-horizon void at the galactic centre so the bulge light
gathers into a hot ring around it (an Einstein-ring / accretion glow), instead of
a solid white bulge. This is a **visual** brightness/colour remap only --
`galaxyDensity`, which places the star nodes, is never touched, so node layout +
navigation are byte-identical. The live `blackHoleField` then renders **diskless**
in that carved centre (just the dark void + photon ring, no accretion disc) as
the core marker -- a clean dark sphere ringed with light that blends into the
galaxy. The core-ward danger apex (`galaxyField` gradient) still applies. Both are
gated on `hasBlackHole`. **In-system** (descend into the core),
`vesselScene` renders it live as the central body via
`src/space/celestial/blackHoleField.js`: a software-rendered, gravitationally
lensed, Doppler-beamed tilted accretion disk with a double photon ring, orbiting
hot-spot flares, bloom and a warm heat-haze; the void occludes bodies behind it
while the disk adds light; the surrounding starfield bends around it
(`lensBackgroundPoint`); and bodies orbit much faster (`CORE_ORBIT_RATE`,
currently 4x for the steep gravity well, on a separate orbit clock so the
ship/transit stay real-time). The core is detected by the shared
`isCoreSystem(galaxySeed, systemSeed)` helper (`galaxyGen`): the core's
deterministic seed (`childSeed(galaxySeed, CORE_SALT)`, 0xc04e, the seed
`galaxyGen` tags the core node with) gated on the galaxy's `hasBlackHole`. This
one helper is the single source used by the in-system render, the map VIEW, and
the schematic static. The void size is `VOID_FRAC` (0.2 of
the star draw size); both it and the rate are one-line tunables. Navigation is
unaffected: the black hole sits static at center (always reachable), and even at
4x the fastest planet (~90 world u/s) is well under the ship's 420 u/s cruise, so
every body stays catchable with large headroom. The galaxy-map core now uses the
same `blackHoleField` (diskless: dark void + photon ring) as a clean dark sphere
ringed with light; the in-system core uses the full field (disc + flares +
heat-haze). The older `blackHole.js` sprite is no longer used for the galaxy-map
core (kept only as the celestial-index exotic sprite). The side-on
schematic view (VIEW from the map) and the in-flight descend panel render a core
system's readout as **PURE STATIC** (amber-phosphor snow): the black hole
corrupts the signal, so you cannot scope a core system out before committing to
it (`drawSchematic` draw-time flag, gated on the shared `isCoreSystem`). This
turns the renderer mismatch into the lore: the core is the great unknowable.

**Neutron star (CANON):** the MOST DANGEROUS class and RARE. Exists at two
scales - a generatable star class with its own no-habitable-band hostile system
(radiation, pulsar sweeps; rare high-value reward), and a galaxy-level regional
influencer. STATUS: the star class is BUILT (`systemGenerator`: rare 2% weight,
hostile orbit table so a neutron system is never temperate - scorched/barren/ice
only, damageRadius 90; appears as galaxy nodes via the shared `pickStarClass`). As of 2026-06-20 a neutron system also renders as a LARGE prominent sprite on the galaxy map (the redesigned `neutronStar.js` render -- blinding core, photon ring, Doppler disk, swept beams, halo -- like the black-hole core, NOT a plain node dot; `galaxyMap` `NEUTRON_SIZE` 0.42 / `NEUTRON_CAP` 190, `fb0fbc9`), and the game NEVER auto-spawns or auto-arrives you IN one (the startup outer-rim spawn + the black-hole descent both skip neutron nodes, `7b52962`) -- you reach a neutron system only by deliberately travelling to it. **The RETURN-VALVE role is now BUILT (2026-07-19) and it changed what a neutron IS — see § Neutron gates below.**
The REGIONAL INFLUENCE band is now BUILT, together with the galaxy danger/reward
gradient, as one pure field: `src/space/map/galaxyField.js` -> `galaxyDanger(nx, ny,
g)` returns a 0..1 intensity = core-ward gradient (black-hole apex; every galaxy
now carries its core black hole, so this term always applies) + a sum of regional warps from influencer nodes
(Gaussian falloff). Influencers live in `REGIONAL_INFLUENCE` keyed by starClass
(neutron_star seeded); adding a class there gives it a regional warp automatically -
future-proofing for the classes still to come. Consumer: the galaxy map draws it as
an opt-in danger tint (`renderGalaxy({ dangerOverlay: true })`). Tested
(`galaxy-field.test.mjs` in test:fast). GAMEPLAY COUPLING (difficulty / loot / spawn
scaling) deliberately deferred until those systems exist, so the curve is fitted to
real use rather than guessed.

- **Object-local:** hazard/benefit fields with a radius (star heat + flare
  radiation, black-hole pull, neutron pulsar sweep).
- **Universe:** which galaxies are reachable / themed (later).

---

## Per-class Function + Influence

> Planet gameplay roles below are DRAFTS (design intent). No gameplay system exists yet to validate them; building it will likely revise specifics. (PROPOSED, living table)

Filled + ratified as we polish each class. `Function` = player interaction;
`Influence` = effect on universe/survival; `Form hook` = the visual cue the
polish pass should add so the function reads at a glance.

| Class | Function (player) | Influence (universe/survival) | Form hook |
|---|---|---|---|
| **Star** | Navigation landmark; possible solar charging in-band; lethal if approached | Defines the system's ecosystem band + hazard temperature; flares irradiate inner orbits | Hotter/violent stars show flares + heavy corona |
| **Scorched world** | Hot, minimal atmosphere; resource-heavy - better chance of rare resources than barren; rare chance of a settlement; heat-exposure risk (DRAFT) | Inner-band heat zone; ambient heat/radiation drains survival | Lava rivers, ember glow = "this will cook you" |
| **Rocky world** | Airless scavenging for minimal, rare resources; no settlement presence; pure exposure survival (DRAFT) | Temperature varies by orbit; no safe harbour | Cratered, barren, no atmosphere rim |
| **Temperate world** | Wild card (DRAFT): looks safe/habitable, but the look does NOT predict danger - high variance reward and threat (rich haven w/ settlements + allies, or a deadly trap) | The rare green band; supports ecosystems (and horrors) | Inviting biome tints, clouds, night-side life cues |
| **Ice world** | Water/volatiles; medium resource rarity; low settlement chance; heavy atmosphere; cold-exposure survival (DRAFT) | Outer-band freeze zone | Fracture lines, frost, cryo plumes |
| **Gas giant** | Ship-traversal section: dive into the atmosphere to search for resources while encountering strange beings (DRAFT) | Most dangerous + richest planet (risk/reward) | Bands + storms; ring opt-in |
| **Moon** | Medium risk / medium reward (DRAFT): usually the safest expedition pick when avoiding the strain of planets/gas giants; difficulty inherited from its parent planet/gas giant; ground-combat based | Runs the band test around its planet; common station/outpost host | (inherits world hooks at small scale) |
| **Asteroid / field** | Mine raw ore; navigate the field; ambush cover | Resource band; navigation hazard | Mineral-vein tints, metallic glint |
| **Comet** | Harvest volatiles (water/fuel?); transient window | Moving hazard; seasonal resource | Tail streamers, nucleus jets |
| **Cracked planetoid** | High-risk extraction of exposed core riches | Catastrophe site; molten hazard; possible anomaly | Molten rift, lava plumes |
| **Station** | Trade, **recruit allies**, repair/refuel ship, missions | Safe harbour or faction node; rare civilisation | Blinking lights, docking glow = "alive/safe" |
| **Derelict** | **Scavenge gear + ship parts** (early "hope for a ship"); danger aboard | Wreck; may harbour horrors; lore | Powered flicker vs dead-dark; breaches |
| **Neutron star** | Endgame-tier system: brave the hazard for rare loot | Whole-system radiation; no habitable band (DRAFT) | Pulsar beams, magnetic arcs = menace |
| **Black hole** | Galaxy-centre mystery; greatest risk + secrets (DRAFT) | Anchors the galaxy; gravitational menace; endgame | Accretion + lensing; deepest dread |
| **Rings** | Skim for resources; hazard band | Resource/debris band around a giant | Density waves, shepherd gaps |
| **Backdrop** | None (ambience) | Mood + lore only | Nebula, star bands |

### Gas giant gameplay (DRAFT - design intent, pre-gameplay, 2026-05-30)

A gas giant is primarily a **ship-traversal section**, not a landing. You orbit it
like any planet, then **dive into the atmosphere** - a piloted flight section where
you search for resources while encountering strange beings. It is the **risk/reward
planet**: extremely dangerous, rich in resources.

This supersedes the earlier "no landing; go for the moons/rings" framing. Build is
deferred: the dive leans on the flight system + the solar-system exploration pillar
(both still prototype/spec), so the role is recorded now and the section is built
when those land.

### Moon gameplay (DRAFT - design intent, pre-gameplay, 2026-05-30)

Medium risk / medium reward. The safer expedition pick when a player wants to
avoid the strain of a full planet or a gas-giant dive. Usually the safest choice,
but difficulty varies - **inherited from its parent** (the planet or gas giant it
orbits): a moon of a scorched world or a gas giant is harsher than one of a calm
world. **Ground-combat based** (on-foot surface, like the rocky/temperate worlds).

### Rocky / barren gameplay (DRAFT - design intent, pre-gameplay, 2026-05-30)

No atmosphere - pure exposure survival. Resources are minimal and rare (low
reward). No settlement presence (no trade, repair or allies). Temperature varies
by orbital position. A low-reward airless scavenging world.

### Scorched gameplay (DRAFT - design intent, pre-gameplay, 2026-05-30)

Hot world with a minimal atmosphere. Resource-heavy: a better chance of rare
resources than a barren world. Rare chance of a settlement (the occasional
outpost), unlike barren's none. Heat / exposure is the main risk.

### Ice gameplay (DRAFT - design intent, pre-gameplay, 2026-05-30)

Heavy atmosphere. Medium resource rarity (mid reward - richer than barren, not as
forged-rich as scorched). Low settlement chance. Cold-exposure survival in the
outer freeze band.

### Temperate gameplay (DRAFT - design intent, pre-gameplay, 2026-05-30)

The wild card. Visually the safe, inviting, habitable "prize" - but appearance does
NOT predict the danger. High variance: one temperate world may be a rich haven
(settlements, allies, the best scavenging), the next a deadly trap. You cannot tell
which from how it looks; you only find out by committing.

---

## Data model sketch (PROPOSED, not built)

Single source of truth in `src/space/` that the renderer, the map, AND the
survival sim all read - one definition, no drift:

- An **object taxonomy module** (e.g. `src/space/objects/taxonomy.js`):
  category, class, default traits, and the function/influence metadata
  (resource kinds, hazard type + radius, can-land, dockable, travel-node).
- The **ecosystem function** (`src/space/ecosystem.js`): **first slice BUILT
  2026-05-30** — `habitableBand(starClass, refRadius)` + `classifyOrbit(orbitRadius,
  starClass, refRadius) -> scorched|habitable|frozen|hostile`, pure + deterministic,
  bands as per-class fractions of the system's outer reach (PROPOSED numbers).
  Built for the System Schematic's habitable-band wash ([[System Schematic Arc]]).
  STILL OPEN: the full `ecosystem(orbitRadius, starClass) -> { band, type, hazards,
  resources }` (type/hazards/resources) and having `generateSystem` call it so a
  world's type is a consequence of its place, not an independent roll.
- The map/renderer read taxonomy for icons/labels/visual hooks; the sim reads
  it for hazards, resources, and interactions.

Keep it pure + harness-tested like the rest of the space layer
(`test:fast`).

---

## Open decisions (OPEN)

- **Resource taxonomy:** what categories exist (ore, volatiles, salvage, bio,
  data/lore?) and how they feed survival vs ship vs progression.
- **Survival pressures:** what actually drains (heat/cold/radiation/hunger/
  oxygen/ship integrity?) and which objects relieve vs worsen each.
- **Ecosystem retrofit:** derive planet type from the gradient by reworking
  `generateSystem`, or regenerate the cosmos under the new rule. Determinism +
  any saved seeds must survive the change.
- **Allies + creatures + horrors:** where they spawn (which ecosystems), and
  whether they are objects in this taxonomy or a separate entity layer.
- **Extraction-lite specifics:** what "extraction" means here (extract WHAT, to
  WHERE, with what risk-on-death). Defines the core risk/reward.
- **Pillar reconciliation:** the old [[Game Vision]] pillars (crew-first) need
  re-alignment to the Stargrim solo-survival + recruitable-allies framing.

---

## Scale and the ship anchor (CANON intent, PROPOSED numbers)

Scale is a REQUIRED data field on every physical class, pinned from the
moment the class is defined, so the universe stays internally consistent
even though no single view can show a ship next to both a derelict and a
star. The objects span an absurd dynamic range (tens of metres to
light-years), so there is no one ruler: scale is always relative to context.

**The ship is the anchor unit.** `1 ship-length` is the reference stick
(PROPOSED: `SHIP_LENGTH_M = 30`). Every class carries its true physical size;
its on-screen size is derived from that true size relative to whatever it is
shown against, then clamped to a sane range.

Each physical class stores:

```
scale: {
  realSize: number | [min, max],   // canonical physical size
  unit: 'm' | 'km' | 'Rsun' | 'ly',
  perimeterMul: number,            // no-fly standoff as a multiple of body radius
}
```

**Render rule per context** (how true size maps to pixels):

| Context | Rule |
|---|---|
| Proximity / flight | Near-to-scale for ship-scale objects (derelict, station, asteroid, comet nucleus). Planets/stars are deliberately NOT to scale (they would fill the sky): a compressed apparent-size curve + the readout carries the truth. The Punch-Out trick: honest where it reads, stylised where honesty is useless. |
| Star map | Markers sized by RANK, not true scale (already how `starMap` draws planets). |
| Galaxy / universe | Pure icon scale (node sprites). |

Special cases: a black hole's and neutron star's "size" is the visible
phenomenon (disk / magnetosphere), not the tiny true radius. A comet's size
is its nucleus; the coma/tail are separate visual extents.

---

## Perimeter: the no-fly standoff (CANON)

The player can NEVER fly directly into an object. Each object carries a
**perimeter** (a no-fly boundary); approaching the ship is held at the
perimeter, so it is never right at the sprite. Consequences:

- Interaction (scavenge, dock, mine, scan) happens FROM the perimeter, not
  by touching the object.
- The perimeter is the closest the player ever gets, so it is the honest
  reference distance for "how big does this look up close" - the scale
  overlay places the ship ON the perimeter ring.
- Stored as `perimeterMul` (PROPOSED: a multiple of the body's visual radius,
  e.g. 1.2-2.0). In-game this maps to the existing `collisionRadius` /
  `damageRadius` on generated bodies. (OPEN: whether the standoff also needs
  an absolute ship-length floor so tiny objects keep a sane minimum gap.)

---

## Class Editor scale overlay (spec)

A `SCALE` toggle in the Class Editor. When on, for physical classes it draws:

1. The **perimeter ring** around the body (the no-fly boundary, at
   `perimeterMul` x the body's drawn radius).
2. The **player-ship silhouette** sitting on the perimeter ring, sized to
   true relative scale (`shipPx = bodyDrawPx * shipReal / bodyReal`). When
   that is sub-pixel (planets, stars) it collapses to a marker and the
   readout carries the truth.
3. A **readout**: real size + ship-length ratio + perimeter, e.g.
   `1.4 km / 47 ship-lengths / perimeter 1.4x`.

N/A for the map tiers (galaxy, universe) and ambience (backdrop).

The scale data is the SSOT in `src/space/scale.js` (anchor + per-class
realSize/unit/perimeterMul + helpers), read by the editor overlay now and by
the flight view + sim later. Per-class numbers are PROPOSED until ratified
as each class is defined.

---

## Neutron gates — the return-valve network (AS-BUILT 2026-07-19)

Mac's four-point brief turned the planned return-valve role into the system it
implies, and in doing so **moved neutron stars out of terrain entirely**.

**THE LAW: a neutron star exists iff the run's gate state says it does.** It is
never generated. `systemGenerator.starClassFor()` substitutes any seed that
rolls neutron to a stable non-neutron class, and BOTH consumers of a system
seed's class call it — the galaxy node (`galaxyGen`) and the system itself
(`generateSystem`) — so the map and the system it opens can never disagree.
Placement lives in run state (`game.gates`, `src/space/neutronGates.js`) and is
applied by ONE overlay choke point every galaxy bind passes through
(`GalaxyMap._overlayGates`), which promotes gate nodes to neutron.

**A gate is not a place. Entering IS the warp** — the enter branch is replaced
for a gate, not fenced off, so there is no interior and no dead affordance:

| | Where it is | Entering it |
| --- | --- | --- |
| **HOME gate** | exactly ONE, in the starting galaxy | resumes your bookmark — back to the field gate you left |
| **FIELD gate** | spawns as you traverse | returns you to the system you started in, and bookmarks where you left |

The rope is two-ended and spans galaxies (the destination galaxy binds on the
way, overlay and all). A home gate with **no bookmark yet is inert** — there is
nowhere to resume, so the action is not offered rather than failing when
pressed. The medallion reads **RETURN** at a field gate and **RESUME** at home.
Gate warps are **free** ([[Warp & Travel]]).

**Placement rules.** The home gate is seated once the start system is known, on
the node that *would* have rolled neutron nearest the start (`rollsNeutron`), so
the map still reads naturally; a galaxy that rolls none falls back to the
nearest node outside the core radius. It is never the core and never the system
you spawn in. Field gates roll on each system reached — deterministic per
(galaxy, traversal count), so a run replays identically — never on the core, the
system you just arrived at, or a system already holding one.

**Consequence for the regional gradient.** Neutron systems are still the
[[Universe Objects]] regional influencer and `galaxyField` picks them up
straight off the overlaid nodes, so the danger band follows the real gates for
free. But there are now **far fewer of them**: a galaxy averaged 2.93 rolled
neutrons (0–7 across 60 sampled, ~148 nodes); it now carries one in the starting
galaxy and only what traversal spawns elsewhere. **The regional layer is
correspondingly thinner** — named here rather than discovered later; if the
gradient wants more influencers, that is a knob (`FIELD_GATE_CHANCE`, 0.18) or a
second influencer class, not a bug.

**Tunables:** `FIELD_GATE_CHANCE` 0.18, `FIELD_GATE_MIN_R` 0.25.
**Suite:** `test-harness/tests/neutron-gates.test.mjs` (76 asserts).

### The gate warp plays the jump (2026-07-19)

Mac: *"the neutron star should use the same warp."* It does now — entering a
gate runs the same collapse-and-reveal the black-hole descent runs, with the
picture falling into **the gate you are actually orbiting** rather than the
middle of the frame.

The two are genuinely one move, so they are one code path: `_jumpThrough(game,
hole, rebind)` owns the sequence — capture, collapse, swap on the DEAD frame,
reverse to reveal — and takes only the singularity's screen position and what
happens while the screen is dead. The core descent passes its rebind; the gate
passes `_applyGateWarp`. `_corePoint()` collapsed into `_nodePoint(0)`, since
the core is just node 0.

**Verified by driving both ends in the live runtime**: standing at a field gate
the medallion reads RETURN, pressing it plays the jump and lands you at your
origin with the gate bookmarked; standing at home it reads RESUME, and the jump
puts you back at exactly the gate you left. HUD dies and returns both times, no
state left stuck.

One test-harness lesson worth recording: rebuilding the galaxy mid-session to
plant a gate leaves the scene's selection stale, and the warp then silently does
nothing. Seed the gate into RUN STATE and let the map bind with it present —
which is what traversal actually does anyway.
