# Space Integration Arc

**Status:** PLANNED (2026-05-29). Port Project Starfire's flight + solar-system layer into Pace and use it as the spine that integrates everything built so far: the crew rig, the ground-combat prototype, the ship sprite system, and the full-screen display foundation.

This is the arc where the separate prototypes become one game: fly a procedurally-generated solar system in your ship, orbit a planet, land, and fight on the surface with the combat systems.

See [[Combat Prototype]], [[Rendering & Display]], [[Equipment Layering]], [[Game Vision]].

---

## The throughline

```
TitleScene
   |
   v
SpaceScene (flight)  ---- Pace ship sprite, procedural system, live orbits
   |   orbit a body
   |-- land on planet  -> PlanetScene  -> ground combat (combat-prototype systems + crew rig)
   |-- dock at station -> ShipInteriorScene (later arc)
```

The space layer is where the **ship sprite system** lives; the planet layer is where the **crew rig + combat prototype** live. Flight stitches them together. `SpaceScene._landOnPlanet()` is the literal handoff point from space to ground.

---

## Locked decisions

1. **Ship sprite:** Pace's own ship sprite system (`src/sprite/ship/*`) plugs into the flight scene. Do NOT port Starfire's `ShipSpriteBuilder` / `assets/ships/*`.
2. **Scale / display:** the flight scene uses the same responsive full-screen virtual buffer as combat (fixed virtual height, width tracks viewport aspect, no letterbox). See [[Rendering & Display]]. NOT Starfire's full-window `Scale.RESIZE`.
3. **Procedural systems:** the galaxy is procedurally generated, not hand-authored. Reconciled with Pillar 2 ("a known galaxy... discover what's already there, not generate it") by **deterministic seeding**: a system's seed produces the same star, planets, orbits, and names every time. The galaxy exists and is fixed/discoverable; it just was not placed by hand.

---

## What ports vs what is net-new

**Ports cleanly (pure logic, no decisions):**
- `OrbitalMechanics.js` - `validateSystem` (hard-fail on missing orbit/rotation periods) + `computeOrbits(sys, elapsedSeconds)` (live body positions each frame). Generic, works on any system definition.
- `GameClock.js` - elapsed game time that drives orbits.
- `SystemRegistry.js` - system lookup (adapts to resolve generated systems by seed instead of a hand-authored map).
- `SystemGenerator.js` - seeded RNG + procedural name generation (planet/moon/star) + planet-type-by-orbit-band + star classes.
- System definition **shape** (from `TryhornSystem.js`) - the data contract `computeOrbits` consumes: `center` (star), `planets[]` (each with `orbitPeriod`, `rotationPeriod`, type, optional `moon`), optional `station`.

**Adapts on port (conform to Pace):**
- `SpaceScene.js` - the flight core. Rework to Pace's scene contract (`fadeIn` in `create`, `cleanup` in `shutdown`, `init` resets guarded refs, add a `SpaceScene` entry to `SceneContracts`) and the responsive buffer.
- `SpaceRenderer.js`, `CelestialRenderer.js` - space + celestial-body rendering, on the responsive buffer / Pace coordinate conventions.
- `VirtualJoystick.js` - flight input (Pace's combat joystick is prototype-local; the Phaser shell needs this one).
- `Compass.js`, `SystemMap.js` - flight UI. Text uses placeholder fonts until the bitmap font lands (deferred, see Dashboard).

**Net-new (NOT a port - never finished in Starfire):**
- **Full system generator.** Starfire's `SystemGenerator` only makes names, planet types, and star classes - it never assembled a complete system definition. We build seed -> full system: star class, planet count + orbits + types + moons + station, all `validateSystem`-passing. This is the actual "procedural solar systems" feature.
- **PlanetScene** - the surface scene `_landOnPlanet` hands off to, hosting the combat-prototype systems + crew rig. The biggest integration piece.

**Explicitly not porting:**
- `ShipSpriteBuilder.js` + `assets/ships/*` (Pace ship sprite plugs in).
- `ShipInteriorScene.js` (station docking - later arc).
- `vestigeFont` (Pace defers the bitmap font; flight UI uses placeholder text for now).

---

## Phased build order

Each phase ships independently, byte-verified where it is a port, with a pure-logic test harness where possible. Phases 1-2 are decision-free foundation; later phases depend on earlier ones.

1. **Solar-system data layer.** [SHIPPED 2026-05-29] Ported `OrbitalMechanics`, `GameClock`, and the `SystemGenerator` name/type/class generators into `src/space/`, plus a Node harness (`test-harness/space-data.test.mjs`, wired into `test:fast`). Design changes during the port: extracted the seeded RNG into `src/space/rng.js` (Starfire coupled mechanics->generator through it); tightened `validateSystem` to also check `orbitRadius` + `orbitOffset` (the fields `computeOrbits` dereferences - the original only checked periods, so a missing radius/offset silently produced NaN positions). `SystemRegistry` moved to Phase 2, where it pairs with `generateSystem` (resolve a seed to a generated system) instead of wrapping authored systems.
2. **Full procedural generator.** [SHIPPED 2026-05-29] `generateSystem(seed)` -> complete `validateSystem`-passing definition (star class, N planets with orbit radii / periods / types / optional moons, optional station), plus a `SystemRegistry` that resolves a seed to a generated system. Deterministic. Harness: same seed -> identical system; generated systems always pass `validateSystem`; sane orbit spacing / counts.
3. **SpaceScene + renderers.** The flight scene on the responsive buffer, conforming to the scene contract. `computeOrbits` drives `CelestialRenderer`. Nav modes (free / orbit / locked), joystick + throttle. Player ship is a placeholder rect until phase 4. Wire into `src/main.js` + `SceneContracts`.
4. **Ship sprite plug-in.** Pace's ship sprite system renders the player ship in `SpaceScene` (facing / rotation from the flight heading).
5. **Flight UI.** `Compass` + `SystemMap`, placeholder font.
6. **Planet landing handoff.** `_landOnPlanet` -> `PlanetScene`. Stand up the surface scene and mount the combat-prototype systems (rig + combat) on it. The space-to-ground integration.
7. **Later arcs (out of scope here, sequenced after):** station docking -> ship interior; crew aboard ship; save/persistence (seed + clock + position); galaxy-level map (multiple systems / jump).

---

## Open questions (resolve as phases approach, do not block phase 1)

- **Galaxy scope.** One system first. Multi-system + jump/travel is a later layer; `SystemRegistry` resolving systems by seed is the seam for it.
- **Save shape.** What persists: galaxy seed, game clock, current system id/seed, ship position/state. Decide before the save layer (already a Dashboard SPEC DRAFT).
- **Planet surface generation.** What `PlanetScene` builds from the orbited planet's type/seed (the combat arena, biome, enemies). Net-new; design when phase 6 approaches.
- **Bitmap font.** Flight UI uses placeholder text until the Fight Life font port lands (Dashboard open decision).
- **Star damage / hazards.** `SystemGenerator` defines star `damageRadius`; whether flight uses it is a phase-3 design call.

---

## Key files

- **Starfire source (reference, cloned to survey):** `client/scenes/SpaceScene.js`, `client/engine/space/{SpaceRenderer,CelestialRenderer}.js`, `client/data/{OrbitalMechanics,SystemRegistry}.js`, `client/data/systems/TryhornSystem.js`, `client/engine/generation/SystemGenerator.js`, `client/engine/time/GameClock.js`, `client/engine/{input/VirtualJoystick,ui/Compass,ui/SystemMap}.js`.
- **Pace target:** new `src/space/` for the data + generator, `src/scenes/SpaceScene.js` (+ `PlanetScene.js` later), wired into `src/main.js` and `src/scenes/SceneContracts.js`; ship via `src/sprite/ship/*`; ground via the combat-prototype systems + `src/crew-rig.mjs`.
