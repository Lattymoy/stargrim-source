# Prototypes — index + integration status

Every standalone page under `prototypes/` and `editors/`. All are registered in
`vite.config.js` (`rollupOptions.input`) and deploy to
`https://lattymoy.github.io/stargrim-source/<path>` — a page must be registered
there or it 404s on gh-pages.

**Status** = whether the system is wired into the live runtime game
(`src/game/startRuntime.js` → the registered scenes + the persistent cockpit
overlay). "Integrated" means the prototype's system runs in the actual game and
the page is its tuner / editor / spec. Items flagged `[confirm]` are my
best read from the code, not certain — correct as needed.

## Integrated — live in the game

| Page | Live system (src/) |
| --- | --- |
| `prototypes/surface-view.html` | SurfaceScene — `space/surfaceWorld.js`, `morph/rover.js`, `space/combatCore.js`, `space/encounterZones.js`, `space/biomePalettes.js`. The surface spec. |
| `prototypes/morpher-editor.html` | `morph/rover.js` — the three-form Morpher (rover / chassis / starship). |
| `prototypes/npc-editor.html` | `morph/rover.js` — enemy mech bodies, live in surface combat. |
| `prototypes/cockpit-hud.html` | `ui/cockpitHud.js` + `ui/descendPanel.js` — the cockpit overlay; this is its tuner. |
| `prototypes/hud.html` | `ui/cockpitHudController.js` — the cockpit hub overlay; this is its harness. |
| `prototypes/system-schematic.html` | `space/map/schematicRender.js` — the system diagram render, used by the cockpit descend panel. (The standalone full-screen schematic scene was removed.) |
| `prototypes/galaxy-overworld.html` | `space/map/galaxyMap.js` — the MapScene overworld. |
| `prototypes/vessel-editor.html` | `vessel/vessel.js` — the mothership, rendered in VesselScene (`renderVesselInto`/`applyPaint`). |
| `editors/ship-editor.html`, `editors/ship-tuner.html`, `prototypes/ship-side-tuner.html` | `sprite/ship/` — the ship spec (held in `game/gameState.js`). |
| `editors/class-editor.html` | `space/celestial/*` + `space/map/*Render.js` — celestial bodies, live in the flight / map / schematic views. |
| `prototypes/body-font.html`, `prototypes/pixel-font-specimen.html` | `ui/pixelText.js` — the live in-canvas UI font (Body / Techno). |

## Runtime launchers — boot the actual game

Not feature prototypes; these start the integrated runtime via
`game/startRuntime.js`.

| Page | Boots into |
| --- | --- |
| `prototypes/shell.html` | The standalone runtime host (the live Title handoff also calls `startRuntime`). |
| `prototypes/flight-playtest.html` | The flight (VesselScene) view. |
| `prototypes/surface-combat.html` | The surface + combat loop. |
| `prototypes/vessel.html` | The runtime in a vessel context. |

## Not yet wired — prototype-only

System exists as a prototype but is not in the live runtime yet.

| Page | Note |
| --- | --- |
| `prototypes/ship-panel.html`, `prototypes/cargo-panel.html`, `prototypes/log-panel.html` | The cockpit SHIP / CARGO / LOG bays render but are inert in the runtime; panel logic lives only in `prototypes/` (not extracted to `src/`). |
| `prototypes/title-font.html`, `prototypes/header-font.html` | Title + Header faces authored, not yet wired into the live UI (the title screen / section headers will adopt them). |
| `prototypes/rover-tuner.html`, `prototypes/buggy-modeler.html` | Rover / buggy model tuners. The model itself is integrated via `morph/rover.js`, but these pages are self-contained and predate that extraction — `morpher-editor.html` is the current editor. `[confirm]` |

## Deprecated — superseded

| Page | Superseded by |
| --- | --- |
| `prototypes/inventory-prototype.html` | The grid (Tetris) inventory model; replaced by the slot model (`cargo-panel`). `src/inventory/grid.js` + `items.js` are flagged orphaned. |
| `prototypes/arena.html` | Early standalone combat; superseded by `space/combatCore.js` + the surface-view combat. |
| `prototypes/space-flight-prototype.html` | The forward-perspective flight view ("the vision"); retired in favour of the top-down VesselScene. Its celestial / ship sub-systems are integrated; the view approach is dead. |
| `prototypes/crew-rig-prototype.html`, `prototypes/movement-prototype.html`, `prototypes/weapon-stance-prototype.html`, `prototypes/walk-cycle-studio.html`, `prototypes/rogue-hood-prototype.html`, `prototypes/scrap-armor-prototype.html`, `prototypes/suit-spacesuit-prototype.html` | The crew rig — a procedural humanoid figure, its locomotion / stance / walk explorations, and its outfit prototypes (rogue hood / scrap armor / spacesuit; the outfit ones are unregistered in `vite.config.js`). Deprecated, together with `src/crew-rig.mjs` + `src/starfarer/outfits.js`. The canonical starfarer look is the in-world voxel figure + the crew-portrait pool. (`src/starfarer/appearance.js` is NOT deprecated — it is still wired into the live StargazeScene and is independent of crew-rig/outfits.) |
| `editors/starfarer-editor.html` | Edits the procedural starfarer figure / outfits (crew-rig + `outfits.js`) — the deprecated procedural approach. Canonical starfarer look is the in-world voxel figure + the crew-portrait pool. |
