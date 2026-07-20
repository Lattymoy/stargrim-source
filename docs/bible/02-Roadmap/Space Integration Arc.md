# Space Integration Arc

**Status:** PARTLY SHIPPED (opened 2026-05-29; header corrected 2026-07-19 — three items below are marked SHIPPED, so PLANNED was stale). Port Project Starfire's flight + solar-system layer into Pace and use it as the spine that integrates everything built so far: the crew rig, the ground-combat prototype, the ship sprite system, and the full-screen display foundation.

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
   |-- dock at station -> SUPERSEDED. A station is a PANEL, not a scene: see
   |   [[Station Arc]], shipped 2026-07-19. ShipInteriorScene.js was never written
   |   and must not be.
```

The space layer is where the **ship sprite system** lives; the planet layer is where the **crew rig + combat prototype** live. Flight stitches them together. `SpaceScene._landOnPlanet()` is the literal handoff point from space to ground.

---

## Locked decisions

1. **Ship sprite:** Pace's own ship sprite system (`src/sprite/ship/*`) plugs into the flight scene. Do NOT port Starfire's `ShipSpriteBuilder` / `assets/ships/*`.
2. **Scale / display:** the flight scene uses the same responsive full-screen virtual buffer as combat (fixed virtual height, width tracks viewport aspect, no letterbox). See [[Rendering & Display]]. NOT Starfire's full-window `Scale.RESIZE`.
3. **Procedural systems:** the galaxy is procedurally generated, not hand-authored. Reconciled with Pillar 2 ("a known galaxy... discover what's already there, not generate it") by **deterministic seeding**: a system's seed produces the same star, planets, orbits, and names every time. The galaxy exists and is fixed/discoverable; it just was not placed by hand.

4. **Engine model:** flight (and gameplay generally) is built **raw-canvas** on the responsive virtual buffer, the same model as the combat prototype - NOT a Phaser display-list scene. Decided 2026-05-29: the locked combat gameplay is raw-canvas and `Rendering & Display.md` calls that buffer the foundation for every scene, so building flight the same way gives flight and ground combat one shared rendering foundation (clean Phase 6 handoff) instead of two engines bolted together. Phaser stays a thin shell for title/menu; whether gameplay ever lives inside Phaser is a separate, later decision. This supersedes the earlier "SpaceScene becomes a Phaser scene" framing below.

5. **Faithful system ports.** Starfire systems are ported faithfully: their perspective, look, and feel are preserved; only code-level adaptations (raw-canvas, responsive buffer, our data layer) are allowed. Design changes to a ported system are NOT made without Mac. (Recorded after a top-down flight redesign was reverted 2026-05-29.)

6. **Celestial bodies are bespoke pixel art, not ports.** Planets, stars, moons, stations, stargates, asteroids are designed as detailed pixel art in Pace's own visual language - matching the ship renderer + crew prototype scale and lighting - NOT Starfire's Three.js shaded spheres. This is a deliberate design track done WITH Mac (one body type at a time, tuned in a prototype like the ship sprite was), then slotted into the flight renderer. The flight prototype ships placeholder projected discs until that art lands.

---

## What ports vs what is net-new

**Ports cleanly (pure logic, no decisions):**

- `OrbitalMechanics.js` - `validateSystem` (hard-fail on missing orbit/rotation periods) + `computeOrbits(sys, elapsedSeconds)` (live body positions each frame). Generic, works on any system definition.
- `GameClock.js` - elapsed game time that drives orbits.
- `SystemRegistry.js` - system lookup (adapts to resolve generated systems by seed instead of a hand-authored map).
- `SystemGenerator.js` - seeded RNG + procedural name generation (planet/moon/star) + planet-type-by-orbit-band + star classes.
- System definition **shape** (from `TryhornSystem.js`) - the data contract `computeOrbits` consumes: `center` (star), `planets[]` (each with `orbitPeriod`, `rotationPeriod`, type, optional `moon`), optional `station`.

**Adapts on port (conform to Pace):**

- Flight core (Starfire `SpaceScene.js`) - port the LOGIC (nav modes, momentum, drag, collision, live orbits, nearby-target detection) into a raw-canvas prototype on the responsive buffer. Starfire's forward-perspective `SpaceRenderer` + Three.js `CelestialRenderer` are NOT ported; Pace renders top-down (flat-2D fit, draws our orbital data directly).
- `SpaceRenderer.js`, `CelestialRenderer.js` - space + celestial-body rendering, on the responsive buffer / Pace coordinate conventions.
- `VirtualJoystick.js` - flight input (Pace's combat joystick is prototype-local; the Phaser shell needs this one).
- `Compass.js`, `SystemMap.js` - flight UI. The in-canvas pixel font now exists (`src/ui/pixelText.js`, shipped with the System Schematic Arc); flight UI adopts it instead of placeholder text when ported.

**Net-new (NOT a port - never finished in Starfire):**

- **Full system generator.** Starfire's `SystemGenerator` only makes names, planet types, and star classes - it never assembled a complete system definition. We build seed -> full system: star class, planet count + orbits + types + moons + station, all `validateSystem`-passing. This is the actual "procedural solar systems" feature.
- **PlanetScene** - the surface scene `_landOnPlanet` hands off to, hosting the combat-prototype systems + crew rig. The biggest integration piece.

**Explicitly not porting:**

- `ShipSpriteBuilder.js` + `assets/ships/*` (Pace ship sprite plugs in).
- ~~`ShipInteriorScene.js` (station docking - later arc)~~ **CANCELLED.** Docking
  expands the top panel in place -- no transition, no loading seam, no camera
  handoff, no second renderer. See [[Station Arc]].
- `vestigeFont` (Pace has its own in-canvas pixel font, `src/ui/pixelText.js`; flight UI uses it instead).

---

## Phased build order

Each phase ships independently, byte-verified where it is a port, with a pure-logic test harness where possible. Phases 1-2 are decision-free foundation; later phases depend on earlier ones.

1. **Solar-system data layer.** [SHIPPED 2026-05-29] Ported `OrbitalMechanics`, `GameClock`, and the `SystemGenerator` name/type/class generators into `src/space/`, plus a Node harness (`test-harness/tests/space-data.test.mjs`, wired into `test:fast`). Design changes during the port: extracted the seeded RNG into `src/space/rng.js` (Starfire coupled mechanics->generator through it); tightened `validateSystem` to also check `orbitRadius` + `orbitOffset` (the fields `computeOrbits` dereferences - the original only checked periods, so a missing radius/offset silently produced NaN positions). `SystemRegistry` moved to Phase 2, where it pairs with `generateSystem` (resolve a seed to a generated system) instead of wrapping authored systems.
2. **Full procedural generator.** [SHIPPED 2026-05-29] `generateSystem(seed)` -> complete `validateSystem`-passing definition (star class, N planets with orbit radii / periods / types / optional moons, optional station), plus a `SystemRegistry` that resolves a seed to a generated system. Deterministic. Harness: same seed -> identical system; generated systems always pass `validateSystem`; sane orbit spacing / counts.
3. **Flight prototype.** [SHIPPED 2026-05-29 - `prototypes/space-flight-prototype.html`] FAITHFUL Starfire flight on the responsive raw-canvas buffer (an earlier top-down redesign was reverted). Forward-perspective projection verbatim, backdrop sky stars + grid-parallax dust + projected orbit lines, swipe-turn (+-90) / swipe-throttle (STOP/CRUISE/PULSE) / bottom-joystick ship-offset controls, smooth angle chase, collision push-out, nearby-target detect. Fed by our procedural systems; NEW SYSTEM reseed + TUNE/COPY TUNING over flight feel. Bodies are PLACEHOLDER projected discs (celestial pixel-art track is separate, decision 6). Placeholder ship until Phase 4. Orbit/lock nav MODES + land/dock deferred (Phase 5 UI / Phase 6 land).
4. **Ship sprite plug-in.** Pace's ship sprite system renders the player ship in `SpaceScene` (facing / rotation from the flight heading).
5. **Flight UI.** `Compass` + `SystemMap`, placeholder font.
6. **Planet landing handoff.** `_landOnPlanet` -> `PlanetScene`. Stand up the surface scene and mount the combat-prototype systems (rig + combat) on it. The space-to-ground integration. **[BEGUN 2026-06-01 at prototype level]** the flight prototype's **LAND** (orbiting a solid planet/moon; gas giants + star excluded) now hands off to `combat-prototype.html?seed=<systemSeed>&surface=<bodyId>`, which renders that body's per-type surface and shows **TAKE OFF** back to flight. It's a URL hand-off between the two standalone prototypes (forward-perspective flight vs 2D side-view ground can't share a renderer); the in-engine `_landOnPlanet` / `PlanetScene` version follows when the scenes are unified under one shell.
7. **Later arcs (out of scope here, sequenced after):** station docking -> ship interior; crew aboard ship; save/persistence (seed + clock + position); galaxy-level map (multiple systems / jump).

---

## Open questions (resolve as phases approach, do not block phase 1)

- **Galaxy scope.** One system first. Multi-system + jump/travel is a later layer; `SystemRegistry` resolving systems by seed is the seam for it.
- **Save shape.** What persists: galaxy seed, game clock, current system id/seed, ship position/state. Decide before the save layer (already a Dashboard SPEC DRAFT).
- **Planet surface generation.** LARGELY RESOLVED for terrain/biome — the combat prototype now generates a full per-type surface (palette, ground features, parallax backdrop, atmosphere, near-terrain, clustered formations) from the orbited body's `planetType` + instance colour + seed, sourced from the **canonical celestial ramps** so the ground reads as the same material as the body overhead. See [[Combat Prototype]] §Surface & environment. Remaining: enemy/encounter selection by biome.
- **Bitmap font.** RESOLVED — `src/ui/pixelText.js` exists (author-fresh, shipped with the System Schematic Arc). Remaining: adopt it in the flight UI when that ports (no longer blocked on a font decision).
- **Star damage / hazards.** `SystemGenerator` defines star `damageRadius`; whether flight uses it is a phase-3 design call.

---

## Key files

- **Starfire source (reference, cloned to survey):** `client/scenes/SpaceScene.js`, `client/engine/space/{SpaceRenderer,CelestialRenderer}.js`, `client/data/{OrbitalMechanics,SystemRegistry}.js`, `client/data/systems/TryhornSystem.js`, `client/engine/generation/SystemGenerator.js`, `client/engine/time/GameClock.js`, `client/engine/{input/VirtualJoystick,ui/Compass,ui/SystemMap}.js`.
- **Pace target (as planned 2026-05-29; superseded — see below):** new `src/space/` for the data + generator, `src/scenes/SpaceScene.js` (+ `PlanetScene.js` later), wired into `src/main.js` and `src/scenes/SceneContracts.js`; ship via `src/sprite/ship/*`; ground via the combat-prototype systems + `src/crew-rig.mjs`.
- **What was actually built (2026-07-19).** The scene half of that target never happened. `src/space/` for the data + generator is real and shipped, but there is no `src/scenes/SpaceScene.js`, no `PlanetScene.js`, no `src/main.js` and no `src/scenes/SceneContracts.js` — the Phaser branch was dead and was deleted whole. The live spine is the raw-canvas runtime: `index.html` calls `startRuntime` (`src/game/startRuntime.js`), which boots into `VesselScene` (`src/space/vesselScene.js`). Scene contracts are the `enter` / `update` / `render` / `exit` interface in `src/game/Scene.js`, not a Phaser lifecycle. See [[Shell Arc]] and [[Critical Rules]].
