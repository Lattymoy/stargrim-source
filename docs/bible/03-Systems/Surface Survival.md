# Surface Survival (Stargrim)

**Status:** DESIGN, started 2026-06-02 (model LOCKED). **Reconciliation
banner (2026-07-24):** the stat side of this model (`Survivability` /
TOLERANCE) was RETIRED with the six-stat set ([[Grade System]] /
[[Starfarers]]). The environmental model below stands as design; its stat
hook is OPEN -- Mac's call whether the bleed pressure returns in another
shape. The exposure layer: why
you can't just walk onto any world. Connects the already-CANON **ecosystem
gradient** (see [[Universe Objects]] — scorched/temperate/ice by orbital band) to
the player. One internal **hostility** value per world drives survival, shown to
the player as **temperature + oxygen** readouts. This is the "exposure-survival"
half of the loop named in [[Starfarers]]; the drain runs against the mining /
loot / extract loop + interior shelter specced in [[Surface Loop]].

**Nothing built yet** — this is a spec to build against once surface gameplay
(objectives / time-on-surface) exists. The _inputs_ already exist in code (see
"What already exists" below); only the suit/exposure rules are new.

---

## Keystone (LOCKED 2026-06-02)

Real worlds need suits for four reasons (pressure, gas, temperature, radiation).
Stargrim surfaces **two** to the player — **temperature + oxygen** — and drives
both from **one** internal `hostility` value (pressure/radiation fold into the
fiction). Decisions:

- **One value, not per-type severity.** Every world is unique: severity is the
  hostility _number_ (orbital band distance + seed jitter), NOT the type label. A
  scorched world at the band edge can be survivable; one hugging the star is
  lethal. `planetType` is flavour + the temperature SIGN, not the danger itself.
- **Shown as real-ish units** — °C and O₂ %, decoded from hostility + seed (see
  next section), so readouts feel like instruments and differ per world.
- **Land-but-bleed, not a hard gate** — you can always descend; without enough
  suit you take exposure (drain). Suits are a clock you race / extend, not a wall.
> **Reconciliation (2026-06-16):** after the morph-combat pivot, exposure
> tolerance is the **Starfarer's `Survivability` stat** — NOT a suit item. There
> is **no suit** and **no morph buffer**: survival is purely the pilot's, in their
> own lane (the morph is combat + carry only). Survivability maps onto the stubbed
> `tol` in `src/starfarer/`. Read every "suit" / "SUIT REQUIRED" below as the pilot
> needing high Survivability for that world. The hostility model and drain formula
> are unchanged; only the `tolerance` source moved from gear to a stat.

## The model: one hostility value, two readouts (LOCKED 2026-06-02)

Each world has **one internal `hostility` value** (0 = shirtsleeve, →1 = lethal)
that drives survival. The player never sees it directly — it is **decoded back
into two real-ish readouts** (temperature + oxygen) that read like instruments
and differ per world. One value in, two readouts out: flavorful + unique, but
only one system to author.

```
hostility = bandDistance(world.orbitRadius, star.class)   # |orbit - band centre|, 0..1
          + small per-world seed jitter                   # two same-distance worlds still differ
# 0 ≈ temperate green world ... →1 ≈ molten/frozen lethal
```

**Decoded for display (hostility + world seed):**

```
TEMP  magnitude from hostility; SIGN from which side of the band:
        inner of band (scorched) -> positive (+310°C)
        outer of band (ice)      -> negative (-140°C)
        in band (temperate)      -> mild (+18°C)
      seed jitters the exact number.
O₂ %  high hostility -> low %, seed variance; temperate lands near ~20%.
```

So a scorched inner world reads `TEMP +310°C / O₂ 0%`, a green one
`TEMP +18°C / O₂ 19%` — both generated from the same hostility + seed. Type
(scorched/ice/temperate) is just flavour + the temp SIGN; **severity is the
number, not the label** — a scorched world at the band edge can be survivable, a
scorched world hugging the star is lethal.

## Where it appears to the player

- **Before landing** (orbit / schematic): each world shows `TEMP` / `O₂` plus a
  verdict — **SHIRTSLEEVE** or **SUIT REQUIRED** — so you decide before committing.
- **On the surface**: TEMP / O₂ sit in the HUD; if hostile, an **exposure /
  thermal-integrity bar** drains at the rate hostility sets (mild world = slow
  trickle, lethal = burns down fast). Higher **Survivability** widens tolerance →
  previously lethal worlds become survivable (progression via the pilot you bring).

```
drain/sec = max(0, hostility - survivability) * RATE   # survivability = Starfarer stat (was suit.tolerance); empties integrity -> damage / forced off-surface
```

**Land model:** land-but-bleed (you can always descend; without enough suit you
just take exposure) — pairs with the drain and creates the "do I risk a quick
raid bare?" decision. (A hard land-gate is the fallback: drain with tolerance = ∞
in-band, 0 out.)

**Caveat (honest):** the drain only MEANS something against surface time
pressure — objectives, scavenging, a fight you must finish. Until that surface
content exists, the bar ticks with nothing to spend it on. So this is the
TARGET; the first build step is the readouts + the SUIT REQUIRED verdict
(decode + display), with the drain wired in once there's a reason to linger.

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
- **`planetType` reaches the surface already** — the morph traversal surface
  (`prototypes/surface-view.html`; the old on-foot `surfaceScene.js` was DELETED
  2026-06-13) keys terrain/biome off the body type (scorched/ice/temperate/barren/
  moon), now via the shared [[Surface Integration Arc]] biome map. The suit gate
  reads the same field.
- **NO suit concept exists yet.** The only "suit" in code is _cosmetic_ — a
  `crew-rig.mjs` helmet/material option for the sprite's look. A suit as an
  item/stat/gate is greenfield. (Note: when suits become real, the rig already
  has a suited-look to switch to — nice tie-in.)

---

## Open questions (to settle before building)

- **Barren worlds:** RESOLVED — no special case. Barren has a band position like
  any world, so its hostility (and thus temp/O₂/suit verdict) comes from the same
  formula. Severity is the number, not the label.
- **Land model:** RESOLVED — land-but-bleed (above).
- **Where does the suit live?** RESOLVED in principle (2026-06-02), **not built.**
  **Look = per-starter outfit** (cosmetic — each starter pick gets its own suit
  outfit). **Protection = one shared `suit.tolerance` constant** for everyone
  for now; per-suit tolerance / upgrades are a deliberate LATER hook (don't build
  the economy before the loop). **Correction (2026-07-19):** this used to read
  "already how outfits work… the existing outfit system gives unique looks for
  free." There is no outfit system in `src/`. `src/starfarer/outfits.js` was ported
  in on 2026-06-04, never wired to a consumer, and was deleted at Mac's call. The
  recolor-on-rig standard is real and proven, but it lives in the three prototypes
  listed in [[Equipment Layering]] — porting it is unbuilt work, not a free ride.
- **Helmet:** RESOLVED. Auto-ON when on a hostile surface (`hostility > 0`), OFF
  when shirtsleeve — a swap-on-land trigger using the crew-rig's existing
  suited/helmet look. Reads the suit need at a glance.
- **Moons:** run the same band test as planets (CANON says yes) — confirm the
  moon carries enough to compute it, or inherit the parent's band position.

See [[Universe Objects]] (the ecosystem gradient this extends), [[Starfarers]]
(the exposure-survival loop + the suited rig look), [[Ships]].
