# Ship Sprite System

**Status:** LIVE. Procedural, modular ship sprites in `src/sprite/ship/`, tuned in the **Ship Editor** (`editors/ship-editor.html`, main) and `prototypes/ship-side-tuner.html` (silhouette), with flight feel + handling tuned in the **Ship Tuner** (`editors/ship-tuner.html`). This is the ship that plugs into [[Space Integration Arc]] Phase 4. **Note (2026-06-20):** the LIVE in-system flight view (the top-down `VesselScene`, [[Vessel Integration Arc]]) flies the hand-authored `src/vessel/vessel.js` **mothership** -- now a fleet of three selectable hulls -- NOT this procedural sprite ship. Whether/how this sprite system surfaces in-game is an open reconciliation (see [[Ships]]).

> The FUNCTION + role layer (what a ship IS to the player, how classes and archetypes fold into the survival loop, and the design-to-code gap) lives in [[Ships]]. This doc is the FORM.

Shares the `src/sprite/grid.js` primitive and tone-ramp approach with the crew base body, but ships are their own pipeline: grid size and every module placement come from the resolved layout, so the whole ship is spec-driven.

---

## Pipeline

`src/sprite/ship/` (each stage is a pure step):

| File | Role |
|---|---|
| `palette.js` | 6-stop tone ramps per material. `makeShipPalette({hull,accent,glass,glow})` builds `{hull,accent,glass,glow}` ramps. Ramp banks: `HULL_RAMPS`, `ACCENT_RAMPS`, `GLASS_RAMPS`, `GLOW_RAMPS`. Ramp index enum `T` = DEEP/SHADOW/MID_SHADOW/BASE/LIGHT/RIM (0..5). |
| `anatomy.js` | `computeLayout(spec)` resolves the spec into per-view geometry `{side, rear, front, top}` (envelopes, anchors, edge functions, module anchor points). Holds the locked `SIDE_TUNING`. Exports clamp/mix/smoothstep/hash. |
| `modules.js` | Every drawable part as a per-view function, the `MODULES` registry, and `ZORDER`. Raster helpers (`setSpan` horizontal, `setCol` vertical, `disc`, `triFill`), `boost`/`flick` animation helpers, `FRAMES` (8). |
| `compose.js` | `composeBase` runs the z-order into a sized `Grid`. `composeView` branches to the death transform when `opts.dead`. `composeShipSide/Rear/Front/Top`. |
| `bake.js` | Sheet/frame baking path (palette-aware). |
| `names.js` | `shipName(spec, seed)` spec-aware, class-flavored name generator (folds in derived traits). |
| `archetypes.js` | `SHIP_ARCHETYPES` curated registry + `getArchetype(id)`. |
| `stats.js` | `shipStats(spec)` - pure, derived movement stats (mass/thrust -> speed/agility/weight). See [[Ships]]. |
| `index.js` | Public API + spec functions + constants. |

**Public API (`index.js`):** `defaultShipSpec()`, `randomShipSpec(seed)`, `sanitizeSpec(spec)`, `generateShipGrids(spec, opts)` (the runtime path, returns `{spec, layout, side, rear, front, top}`), `generateShip`/`generateShipFrames` (bake path), `makeShipPalette`, `shipName`, `shipStats`, `SHIP_ARCHETYPES`, `getArchetype`, plus the option-list constants.

All grids use the shared convention: y=0 is BOTTOM, x is signed with `anchorX` storing the column of x=0.

---

## ShipSpec schema

Every field has a default and is clamped by `sanitizeSpec` (which also drops legacy fields and migrates old values):

```
hull:    { length, beam, profile: 'spindle'|'wedge'|'slab' }
cockpit: { size, posT(0..1 toward nose), tint(GLASS key) }
engines: { count(1..3), size, glow(GLOW key), intensity(0..1),
           spread(0..1), style: 'single'|'twin'|'triple'|'none',
           shape: bell|ring|block|slot|cluster|long, anim: pulse|steady|strobe|surge|ripple }
wings:   { span, rootT(0..1), style: 'delta'|'straight'|'forked'|'none',
           spoiler: 'none'|'wing'|'swept'|'dual'|'vfin'|'whale', spoilerSlots }
weapons: { style: 'none'|'hardpoint', mount(legacy): 'wing'|'nose'|'hull', count, system: 'arm'|'orbital' }
greebles:{ density(0..1), seed }
palette: { hull(HULL key), accent(ACCENT key) }
```

`cockpit.tint` drives the glass ramp; `engines.glow` drives the glow ramp.

---

### Spoiler (dorsal aero feature)

`wings.spoiler` is a subtle, hull-integrated dorsal feature near the stern - a low faired strake/fin that grows out of the hull (1-3px proud, blended base, no struts), not a raised street-car wing. Five shapes: `wing` (low lip), `swept` (lip with a kicked-up tail), `dual` (twin ridges), `vfin` (small dorsal shark-fin), `whale` (lip with a subtle upturned ducktail + endplate ticks). Rendered low-profile in all four views, anchored to each view's dorsal line. Optional `wings.spoilerSlots` adds small engine-pod glow accents at the tips of the tip-bearing types (wing/dual/whale).

## Four views

`generateShipGrids` returns all four (plus `spec` + `layout`). The flight chase cam renders the **rear** grid.

| View | Role | Notes |
|---|---|---|
| **side** | hero / flippable profile | Always right-facing; mirror for left. Silhouette driven by `SIDE_TUNING`. |
| **rear** | chase | Engines face the camera. The view the Ship Tuner flies. |
| **front** | approach | Canopy faces the camera; engines drawn under the hull (occluded), corona spills past. |
| **top** | plan | Overhead. Used by tooling/baking; full module set (incl. weapons + spoiler from above). |

Each view has its own ordered module list (`ZORDER`), every list ending in `damage` so battle damage scars the finished sprite. Every module provides all four view functions (a few - cockpit on rear - are intentionally absent).

---

## Ship types (profile)

The hull profile is surfaced in the UI as the **ship type**:

| Profile (internal key) | Ship type | Character |
|---|---|---|
| `slab` | **Scout** | slim, thin envelope |
| `spindle` | **Fighter** | balanced (the default) |
| `wedge` | **Hauler** | broad, heavy |

The display relabeling lives only in the tools (`CTRL_LABELS`/`OPTION_LABELS`); internal keys are unchanged. The same `hull.profile` (with length/beam/engines) feeds the derived movement stats in [[Ships]] (`shipStats`), so a ship's class shapes both its silhouette and its handling.

**Confirmed intent:** `hull.profile` only drives the **side** silhouette (via `SIDE_TUNING`) plus chine shading. Rear/front outlines are profile-independent (a Scout and a Hauler share rear/front silhouettes; size differs via length/beam). Accepted because those views are foreshortened.

### SIDE_TUNING (locked)

`anatomy.js` holds a locked per-profile tuning table that shapes the side envelope (thickness curve, bow/stern sheer, belly bulge, stern chamfer, pointed prow). It is tuned in `prototypes/ship-side-tuner.html` (mobile-first, mirrors the envelope math 1:1) via the COPY ALL button, then pasted back as the `SIDE_TUNING` literal. The tuner labels profiles Balanced/Framed/Slim (shape-descriptive, kept distinct from the game-facing Scout/Fighter/Hauler).

---

## Render opts

`generateShipGrids(spec, opts)` accepts:

| Opt | Range | Effect |
|---|---|---|
| `phase` | 0..1 loop | Animates engine boosters and all flicker/pulse (drives `FRAMES`). |
| `thrust` | 0..1 | Main-engine burn intensity. |
| `rcs` | none/left/right/up/down | Fires maneuvering thrusters. L/R on rear+front (lateral flank ports); U/D as dorsal+ventral port clusters on rear+front and dorsal/ventral on side. |
| `deploy` | 0..1 | Weapon hardpoint stow to deploy (see below). |
| `overheat` | 0..1 | Bleeds the weapon energy colour toward red over the engine hue. |
| `damage` | 0..1 | Progressive battle damage (see below). |
| `dead` | bool | Renders the split-wreck death state. |

### Weapons: deployable pod-racer hardpoint

One symmetric pair of hull bays (left + right), driven by `deploy` (0..1) and `overheat` (0..1). The **front/rear/top** views render the bay pair (front the business end, rear the breech, top from plan); the **side** view shows a closed seam. `weapons.style` is on/off (`none`/`hardpoint`); `count` just gates active/inactive; `mount` is legacy (no longer places it - it is always the pair). The layout reserves a lateral envelope (`HP_REACH` + `HP_POD`) on the front/rear grids when weapons are present, so the deployed pod never clips; no-weapon ships are unaffected.

Sequence: bay panels hinge open -> a slim mechanical spine telescopes out first -> an engine-coloured **holographic tether** forms along it (wobbling centreline, travelling energy bands, holographic gaps, occasional flare streaks) -> at full reach the tip blooms into the hardpoint. `overheat` mixes the whole energy ramp toward red (engine hue kept in the mix). An emitter node at the hull fires the tether.

Two systems, chosen per ship by `weapons.system` (`arm`/`orbital`; randomised, sanitised, tuner-selectable):

- **arm:** the tip unfolds into a mechanical module where the glow only *fuels* the design (not *is* it). Six silhouettes by greeble seed: Bastion (octagon + lens/breech), Lance (breech + long barrel), Halo (hollow ring + suspended eye), Trident (three forward prongs), Coil (segmented rail with travelling charge seams), Spire (vertical blade + glowing edge). Front shows the business end, rear the breech.
- **orbital:** the tether feeds a glowing energy core with detailed mechanical shards (plate/rod/bracket/chip) tumbling around it, tied back by energy filaments with arc flashes. Three configs by seed: ring (even orbit), cluster (outboard swarm), binary (twin cores).

### Maneuvering thrusters (RCS)

Lateral ports sit on the lower-deck flank (rear) / mid-body (front), clear of the spoiler. Up/down are paired dorsal+ventral clusters flanking centre, clear of the main engine. The main engines carry no always-on verniers (those were removed; up/down are real RCS that only fire on input).

---

## Damage + death states

**Progressive damage** (`damageView`, last in every z-order, driven by `opts.damage`):

1. scorch / charring accrues across the hull,
2. electrical short-circuit arcs flicker on at mid damage,
3. hull breaches carve holes with fire embers,
4. smoke wisps drift up from breaches,
5. engine glow sputters and dies (thrusters giving out).

**Death / split** (`deathTransform` in `compose.js`, `opts.dead`): composes the heavily-damaged ship, tears it along a jagged seam, shears the two halves apart so they angle away with a slight tumble, renders into a larger grid, and surrounds the wreck with a drifting debris field, molten torn edges, lingering fire + smoke.

Damage and death use fixed hex colours (fire/spark/smoke), independent of hull paint. NOTE: these bypass the bake palette remap, so the bake/sheet path is not currently damage-aware (runtime/prototype path only). Low priority until sheets need damaged frames.

---

## Name generator

`shipName(spec, seed)` returns a deterministic, class-appropriate name. It takes the full spec (a bare profile string still works, back-compatible) and reads derived traits via `deriveTraits` - armed / fast / heavy / light / aero - folding matching modifier words into the per-class prefix pool, so an armed heavy Hauler names differently from a light Scout. Per-class `VOCAB` (Scout fast/recon, Fighter aggressive, Hauler heavy/industrial) plus `ROLE_SUFFIX`, Greek/phonetic fleet tokens, and a wide set of patterns (core, prefix+core, designation/roman, callsigns, "<Core>-class <Role>", numbered) keep ~37/40 unique per class. The seed is avalanche-mixed before the LCG (fixed an LCG low-bit weakness that collapsed sequential seeds onto one core). In the tools the name derives from the ship's identity (`greebles.seed`) so it is stable through detail rerolls, with a manual override.

---

## Archetype registry

`SHIP_ARCHETYPES` (in `archetypes.js`): nine hand-designed, named, frozen ShipSpec templates, three per class, each with a distinct size/palette/engine/armament. `getArchetype(id)` looks one up. The prototype loads them via the Archetype dropdown (grouped by class), locking the canonical name.

| Class | Ships |
|---|---|
| Scout | Wisp, Kestrel, Needle |
| Fighter | Striker, Talon, Warden |
| Hauler | Atlas, Mule, Behemoth |

The registry is a curated starter set, not a cap: `randomShipSpec` still produces unlimited procedural ships, and the registry is append-only (one literal per ship). Open question for when the list grows: tag ships beyond class (faction/role/tier) so the game can query e.g. "a mid-tier Hauler".

---

## Tools

- **Ship Editor** (`editors/ship-editor.html`) - main editor. All spec controls (grouped), Ship Type select, Archetype dropdown, name + reroll, Zoom/Thrust/Deploy/Overheat/Damage sliders, RCS buttons, Destroyed toggle, Randomize / Reroll detail / Copy tuning. Mobile-first.
- **`prototypes/ship-side-tuner.html`** - dedicated side-silhouette tuner; the source of the locked `SIDE_TUNING`.
- **Ship Tuner** (`editors/ship-tuner.html`) - flight-feel + handling sandbox. Flies the rear sprite under the Starfire chase-cam with direct (eased, weighted) steering, RCS fired from strafe input, and a speed/strafe near-field debris field + camera rumble. Sliders grouped SHIP & FEEL / MOVEMENT BOUNDS / FLIGHT SPACE with COPY TUNING. A STATS A/B toggle applies the derived `shipStats` per ship (per-ship SPD/AGI/WGT readout) so each ship flies its own design off the global Fighter baseline. A **FEEL / COMBAT mode tab** switches it into the ship-combat prototyping sandbox ([[Ship Combat]]): the flight surface stays live and the readout swaps to the combat stats (FP / DUR / AGI). See [[Ships]].

All registered in `vite.config.js` rollup inputs. Deploy URLs: `https://lattymoy.github.io/stargrim-source/editors/ship-editor.html`, `.../editors/ship-tuner.html`, and `.../prototypes/ship-side-tuner.html`.

---

## Validation gates (run before every ship commit)

- Bounds sweep: assert `toFlatPixels` col/row on-grid across all four views (side/rear/front/top) with every opt swept (phase/rcs/thrust/deploy/overheat/damage/dead); the standing audit runs ~2000 specs x opt-sets (~48k draws) at 0 throws / 0 oob.
- `sanitizeSpec` idempotency stress (10k random ops -> re-sanitize equal, 0 drift) and the `ship-stats` harness (`test-harness/tests/ship-stats.test.mjs`, in `test:fast`).
- `npm run typecheck` (gates deploy - no continue-on-error), `prettier --write` then `npm run lint` / `format:check`, `npm run build`.
- Headless Playwright smoke (serve `dist/`, capture pageerror/console errors, exercise the changed control).
- Render via node import to PIL zoom strips for eye review.

---

## Open / deferred

- **Larger classes (Corvette, Flagship)** - deferred. Needs structure the generator lacks (raised bridge/superstructure, multiple engine banks, hull segmentation), and "class" is currently welded to profile. Decide capital ships as new profiles vs a separate size-tier axis before building. See Dashboard open decisions.
- **Archetype taxonomy** - add faction/role/tier tags before the registry gets long.
- **Bake damage-awareness** - damage/death colours bypass palette remap (low priority).
- **`enginesSide` is shape-agnostic** - rear/top engine art varies by `engines.shape`; the side view does not. Minor cosmetic, low priority.
- **`weapons.mount`** - vestigial (sanitised + randomised but the deploy ignores it; the hardpoint is always the symmetric pair).
