# Surface Survival (Stargrim)

**Status:** DESIGN, started 2026-06-02. The exposure layer: why you can't just
walk onto any world. Connects the already-CANON **ecosystem gradient** (see
[[Universe Objects]] — scorched/temperate/ice by orbital band) to the player —
i.e. _given_ a world's temperature, when do you need a suit and what does it do.
This is the "exposure-survival" half of the loop named in [[Starfarers]].

**Nothing built yet** — this is a spec to build against once surface gameplay
(objectives / time-on-surface) exists. The _inputs_ already exist in code (see
"What already exists" below); only the suit/exposure rules are new.

---

## Keystone decision: temperature is the ONE axis (CANON)

Real worlds need suits for four independent reasons (pressure, breathable gas,
temperature, radiation). **Stargrim collapses this to one: temperature.** It is
the most intuitive (players already read "ice = cold, scorched = hot"), and it
maps directly onto the planet types we already generate. Pressure / air / rad
are folded into the fiction of temperature, not modelled separately.

A world is **shirtsleeve** (no suit) or **hostile** (suit required) by its
ecosystem, which is already a function of orbital band × star class:

```
temperate  -> in the habitable band   -> SHIRTSLEEVE (no suit)
scorched   -> inner of band (too hot)  -> suit required (heat)
ice        -> outer of band (too cold) -> suit required (cold)
barren     -> appears in ALL bands     -> suit by default (decide by band pos)
gas giant  -> no surface               -> N/A (its MOONS run the same test)
```

So **`planetType` already _is_ the suit gate.** No new "temperature" value needs
to exist for the binary version — the type carries it.

---

## Two models (pick the depth)

### A. Binary gate (simplest)
A world is suit / no-suit. Have a suit → you're fine on the surface
indefinitely. No suit on a hostile world → you can't land (or take immediate
damage). Cheapest to build; flat once you own a suit (no ongoing tension).

### B. Exposure drain ("simple but complex" — the target)
One continuous "how far from comfortable" value drives a **thermal-integrity
drain**, instead of discrete safe/deadly states:

```
exposure  = | world.bandPosition - bandCenter |        # 0 = perfect, →1 = extreme
drain/sec = max(0, exposure - suit.tolerance) * RATE   # better suit = wider tolerance
                                                       # empties integrity → damage / forced off-surface
```

Why this is the sweet spot: it's **two subtractions and a comparison**, but it
yields a _spectrum_ of world danger automatically (a mild ice world is a slow
trickle; a molten inner world burns you down fast) with **zero per-world
authoring**. And it scales — a better suit widens `tolerance`, turning a
once-lethal world survivable. That is progression for free, from the same tiny
formula. The binary gate is just this with `tolerance = ∞` inside the band and
`0` outside.

**Caveat (honest):** a drain meter only _means_ anything against surface time
pressure — objectives, scavenging, a fight you must finish. Until that gameplay
exists, the meter would tick with nothing to spend it on. So Model B is the
right _target_, but it lands _with_ surface content, not before. Model A (or
just the labelled gate) is the correct first step.

---

## What already exists in code (build ON this, don't rebuild)

- **Ecosystem gradient is CANON + implemented.** `src/space/systemGenerator.js`
  assigns `planetType` by orbital band via probability tables
  (`inner`/`middle`/`outer`), and the star's `band`/`bandWidth` is the
  "thermostat" that shifts where the gradient sits (hotter star → band pushed
  out → inner system cooks; white_dwarf band negative → all-cold; neutron →
  never temperate, all irradiated). The doc comment there literally calls it the
  thermostat. See also [[Universe Objects]] §"ecosystem gradient".
- **The continuous input for Model B exists:** a planet's `orbitRadius` relative
  to the star class's `band` gives the 0..1 "distance from comfortable" — no new
  data to generate.
- **`planetType` reaches the surface scene already** — `surfaceScene.js` keys
  terrain/biome off `kind` (scorched/ice/temperate/barren/moon). The suit gate
  reads the same field.
- **NO suit concept exists yet.** The only "suit" in code is _cosmetic_ — a
  `crew-rig.mjs` helmet/material option for the sprite's look. A suit as an
  item/stat/gate is greenfield. (Note: when suits become real, the rig already
  has a suited-look to switch to — nice tie-in.)

---

## Open questions (to settle before building)

- **Barren worlds:** suit-always (simplest), or decide by the barren world's own
  band position (a barren world in the temperate band could be shirtsleeve)?
  The data supports either.
- **Where does the suit live?** A crew/loadout item? A ship-provided baseline
  everyone has? A stat on the starfarer? (Ties into [[Starfarers]] / [[Ships]].)
- **What is "no suit on a hostile world"?** A hard land-block (can't descend), or
  a land-but-bleed (you can go, you just take exposure damage)? Land-but-bleed
  pairs naturally with Model B.
- **Does the rig's suited look swap on automatically** when landing suited? (Free
  visual payoff if so.)
- **Moons:** run the same band test as planets (CANON says yes) — confirm the
  moon carries enough to compute it, or inherit the parent's band position.

See [[Universe Objects]] (the ecosystem gradient this extends), [[Starfarers]]
(the exposure-survival loop + the suited rig look), [[Ships]].
