# Cockpit HUD (Stargrim)

**Status:** Hub **IN-RUNTIME** (the cockpit + LAND/ORBIT); panels **PROTOTYPE**.
Started 2026-06. The in-game **interface shell** — the always-present cockpit bar +
location visor over the world, and the full-screen panels (cargo, ship, log) that
grow up out of the bar. This is the surface of the **player hub** (see the Pitch in
[[Dashboard]]): the morph docks to the hub between surface runs. The HUB itself —
the bar + visor + **LAND/ORBIT** — is a **persistent overlay**
(`src/ui/cockpitHudController.js`), drawn over the scenes that opt in via
`this.hud = true`, **not a standalone scene**. There is no `cockpit` scene key:
`startRuntime` boots into `'flight'` (the top-down `src/space/vesselScene.js`) and
the HUD rides it; the bar's MAP takes you out to the galaxy. The cargo/ship/log
**panels** are now wired in-game — `cargoPanelController` drives the live weapon
swap (see [[Inventory]]) — while the log panel stays stubbed. Panel content beyond
cargo is **UI scaffolding**, not the real economy/faction systems.

Surfaces three existing systems: cargo → [[Inventory]], ship → [[Vessel Management]] / [[Ships]], log → discoveries + [[Starfarers]] faction standing.
Text renders in the [[Typography]] Body face.

The surface scene has its **own** HUD in this same amber language, documented
separately in [[Surface HUD]]: its top bar echoes this location visor, and its
settings menu echoes the descend panel below.

> Labels (as elsewhere): **AS-BUILT** = shipped in the prototype, the recorded
> behaviour. **LOCKED** = settled with Mac. **PROPOSED** = drafted, change freely.
> **OPEN** = unresolved, do not invent past it.

---

## The amber theme (LOCKED)

Everything in the HUD is **amber-monochrome**: elements differ by **intensity**,
never by hue. The house palette lives in `prototypes/cockpit-hud.js` as the
exported `PALETTE` (panel fills `panelTop`/`panelBot`, edges `edge`/`edgeDim`,
accents `accent`/`accentBright`, `divider`, `label`/`labelActive`); every panel
and the shell import it so the whole interface reads as one console. The look is a
warm dark material panel with a luminous lit top edge, corner brackets, and side
rails fading into the bar. Mac's reaction locked it ("So beautiful :,)").

---

## The cockpit bar + visor — `cockpit-hud.js` (AS-BUILT)

The persistent HUD frame, present over the world and under any open panel.

- **The bar** (`renderCockpitHud(ctx, W, H, cfg, state)`): a swept wing-shape
  pinned to the bottom. `LAYOUT = { left: ['MAP','CARGO'], center: 'MENU', right:
  ['SHIP','LOG'] }` — two bays per wing split into equal slots, plus a raised
  central **MENU** medallion. `state.active` highlights the open bay; `state.context`
  selects the medallion label + glyph (`CENTER_BY_CONTEXT`): `orbit_planet` /
  `view_system` -> **EMBARK**, `orbit_star` -> **WARP**, `plan` -> **PLAN** (a staged
  galaxy-map route, [[Warp Network Arc]]), `descending` -> **RETRACT**, else **MENU**.
- **The visor** (`renderVisorHud(ctx, W, H, cfg, loc)`): a top-of-screen location
  readout — a scale icon (`system`/`galaxy`/`sector`) + the occupied location name
  + faction sub. `loc = { icon, name, sub }`.
- **Config** (`DEFAULT_CFG`): per-device `desktop`/`mobile` profiles (`barH`,
  `centerRise`, `centerWidthFrac`, `rampFrac`, `padX`, `labelScale`, `glow`,
  `visorTop`, …). Tuned in `prototypes/cockpit-hud.html`.

Bar geometry (for pointer hit-testing the bays): `wingTopY = round(H - barH)`;
`cStart/cEnd` from `centerWidthFrac` about the middle; `ramp = round(W·rampFrac)`;
`lWingEnd = cStart - ramp`, `rWingStart = cEnd + ramp`; each wing's `[x0,x1]` splits
into `n` equal slots. The medallion rises to `centerTopY = wingTopY - centerRise`.

### Scaling -- the live bar + the warp chrome (AS-BUILT)

The bar draws into a buffer whose height is `VIRTUAL_H` (568) for virtual scenes (flight,
combat) or the full client viewport for full-res scenes (map / galaxy / universe). The
runtime hands the controller `hudScale = bufferH / VIRTUAL_H` so the bar holds the same
on-screen size everywhere (= 1 on the virtual buffer). One helper resolves both profile and
scale: `cfgFor(W, scale)` = `scaleCfg(DEFAULT_CFG[W < 560 ? 'mobile' : 'desktop'], scale)`,
where `scaleCfg` multiplies the pixel fields (`barH`, `centerRise`, `accentW`, `popupH`,
`visorTop`, `padX`, `labelScale`) by the scale and the fractional fields track `W` on their
own. `W` is client px -- `window.innerWidth` for full-res, `568·aspect` for virtual.

The **warp** (`src/space/warp/warpTransition.js`) renders its OWN cockpit chrome at the
`WARP_REF_H` (640) frame, then blits that frame to the live buffer height. So it must
reconcile with the live bar, or the cockpit visibly changes when a warp starts. The runtime
hands `startWarp` two values: `chromeScale = WARP_REF_H / VIRTUAL_H` (the size match) and
`chromeW = this.W` (the profile match, the destination buffer width); the chrome then builds
its cfg with the SAME `cfgFor(chromeW, chromeScale)`. Without them it rendered `568/640 ~0.89x`
small and locked to `mobile` on every device. `cfgFor` is the single home for the `< 560`
threshold, so the live bar and the warp chrome can never diverge. The chrome buffer is keyed
on `loc.name | context | chromeW` and rebuilt (with `chromeLoc` reset in `ensureCanvas`) when
the warp width changes, so a rotate / resize re-renders at the right size + profile.

**Known edge:** the profile threshold reads the render width, which differs between virtual
(`568·aspect`) and full-res (client `vw`) scenes. On a device where these straddle 560 (a
~768px-wide tablet in portrait: `vw` 768 -> desktop, `568·0.75 ~426` -> mobile) flight and the
map pick different profiles, so the live bar itself differs between those scenes and a
flight <-> map warp can jump on the START side (the warp matches the DESTINATION, so the
hand-off END is clean). Not a warp bug; a HUD-consistency item if it ever matters.

Live: `src/ui/cockpitHud.js` (`cfgFor` / `scaleCfg` / `DEFAULT_CFG` / `CENTER_BY_CONTEXT`),
`src/ui/cockpitHudController.js` (applies `hudScale`), `src/game/Runtime.js` (picks the
buffer + feeds the warp), `src/space/warp/warpTransition.js` (`renderChrome`).

---

## The descend panel — `descendPanel.js` (IN-RUNTIME)

The **descend menu IS the visor expanding downward**: tap the top bar (visor) and
its frame grows down into the selected system's **schematic**, drawn backdrop-free
into a centred holo field. No header, no top edge — the visor is the top of the
box; side rails hand off from its brackets to a lit bottom edge. Tap the panel
again (without dragging) to retract.

- **Renderer** `renderDescendPanel(ctx, W, H, cf, { progress, bundle, pan, isCore })`
  (`src/ui/descendPanel.js`). `SCHEM_PANEL` is the frozen panel tuning (the Tuner's
  `schemCfg`, locked). The schematic comes from `getSchematicBundle(seed)`. When the
  descended system is a galactic core (`isCore`, the shared `isCoreSystem`), the
  readout is **pure amber static** instead of the orbital diagram: the black hole
  corrupts the signal, so a core cannot be scoped out before entering (see
  [[Universe Objects]]).
- **Owner** `CockpitHud` (`src/ui/cockpitHudController.js`) eases `progress` 0→1,
  caches the system bundle per seed, holds the pan state, and routes pointer input.
  Availability + open/close ride on the scene's `hudState().descend`.
- Tuned in `prototypes/cockpit-hud.html` (the Cockpit HUD Tuner).

Three holo treatments, **LOCKED** (Mac signed each off in the Tuner):

- **Band-fill** — the amber habitable-band wash **fills the whole field** (stretched
  past the system's orbital bounds), so the holo reads as a lit amber display rather
  than a thin band (`drawSchematic` opt `bandFill: true`).
- **Scrim** — a dark scrim (`THEME.void` at `SCHEM_PANEL.scrim`, **0.8**) fills the
  panel interior **under** the schematic, sinking the world view behind the panel so
  the bright planet horizon doesn't clash with the amber wash. Eases in with the panel.
- **Drag-to-pan** — drag the field to **pan the system**, clamped so it can't be
  dragged off the field (a content edge stops at the matching field edge; wider
  systems scroll to reveal their outer bodies). Fed to `fitView` as `panPxX/panPxY`.
  The panel clamps the pan + exposes the field rect; the controller claims a press
  inside the field as a `'PAN'` drag (a press that moves ≤8px is a tap → retract).
  Pan resets to centred each time the panel reopens.

---


Every full-screen panel grows up out of the bar's top edge with **identical
chrome**. That chrome is owned once, here, so the panels stay in lockstep:

- `consoleLayout(W, H, cfg, progress)` → the geometry. Content fields
  (`cvX0/cvW/cvY0/cvY1/cvH`) are **progress-independent** (the grow is applied by a
  translate), so hit-tests read them via `consoleLayout(W,H,cfg,1)`.
- `beginConsolePanel(ctx, L, { title, rightLabel })` — warm panel fill, then clip
  + translate + fade, then the header (title left, right-label right, lit divider).
  Leaves the context in the **content space**.
- The caller draws its content between `begin`/`end` using `L.cv*`, balancing its
  own save/restore for any inner viewport clip.
- `endConsolePanel(ctx, L)` — the lit top edge (bloom + crisp), side rails, two
  corner brackets.

Also exports the shared helpers (`clamp01`, `smooth`, `amber`, `amberB`,
`roundTopRect`, `bracket`). Cargo, ship, and log **all** render through this shell.

---

## The panels (AS-BUILT)

Each is a full-screen panel rendered through the console shell. Content is stubbed
(Mac: UI scaffolding only — real item/combat/economy/faction systems are deferred).

### Cargo — `cargo-panel.js` (surfaces [[Inventory]])
A **slot grid** (not spatial footprints — Mac switched to one-item-per-slot). Two
large equipped slots pinned at the top (the **morph** + the **weapon**,
corner-bracketed with name + stat line); below, a uniform grid of equal square
slots (name + stack badge, kind-tiered amber) that **pans vertically** (drag +
wheel, top/bottom fades). Header shows the slot count.
**Tap-to-inspect:** tapping a filled slot, the morph, or the weapon opens a centred
amber **item-detail card** over a dim backdrop (kind tag, title, stub description,
kind-appropriate stats from the item template, "placeholder data" marker); any tap
dismisses. `cargoHitTest(...)` returns `{ key, subject }`. Item templates in
`src/inventory/items.js`.

### Ship — `ship-panel.js` (surfaces [[Vessel Management]] / [[Ships]])
The **modular managed ship** as an amber schematic (from `prototypes/vessel.js`):
rooms on the build grid with detailed live interiors (`ship-rooms.js`), a glowing
hull union, **live crew figures** + **NPC carry-drag reassignment** + ambient dust
(`vessel-crew.js`). **2D-pannable** (drag, clamped). Hands back `opts.layout` so the
host maps pointer ↔ cell for room hit-testing + crew pickup. (Developed primarily
in a parallel session; the chrome was migrated onto the shared shell, the content
left 1-to-1.)

### Log — `log-panel.js`
The ship's record, one **vertically-scrolling** column: discovery entries (marker +
title + sub + optional NEW tag), faction standing rows (name + standing label +
a standing fill bar with a neutral centre tick — surfaces [[Starfarers]] relations),
and locked/planned rows (padlock + SOON). Header shows the logged count.

---

## The integration — `hud.html` (AS-BUILT)

The cockpit bar is the **hub** that opens the panels. One harness wires it all:

- **World view** (no panel): starfield backdrop + the visor (top) + the bar
  (bottom). The visor shows only here.
- **Open a panel:** tapping CARGO / SHIP / LOG grows that panel up out of the bar.
  `bayAt(...)` hit-tests the bar (mirrors `renderCockpitHud`'s geometry).
- **Tabs model (LOCKED):** tapping a *different* bay while open **crossfades** to
  it (the incoming panel renders to an offscreen buffer, composited over the
  outgoing one at a rising opacity, ~0.28s); tapping the *active* bay closes back to
  the world. MAP / MENU are **stubs** (no panel yet) that return to the world view.
- **Per-panel interactions, routed by which is open:** cargo tap-to-inspect +
  scroll; ship crew carry-drag + 2D pan; log scroll. Bar taps take precedence; the
  cargo detail card dismisses first.

---

## Constraints

- **Bitfont** ([[Typography]] Body, `src/ui/pixelText.js`): uppercase A–Z + 0–9 +
  a fixed punctuation set. The middle-dot `·` is **not** supported — separators use
  `-` or `/`.
- **Amber-mono:** intensity, never hue.
- **Both devices first-class:** every panel + the bar carry desktop + mobile
  profiles.

---

## Files

| File | Role |
| --- | --- |
| `src/ui/cockpitHudController.js` | **the persistent HUB overlay** (cockpit bar + visor + LAND/ORBIT), drawn over any scene setting `this.hud = true` — not a scene |
| `src/ui/cockpitHud.js` | bar + visor render + `PALETTE` + `DEFAULT_CFG` + `LAYOUT` |
| `prototypes/cockpit-hud.js` | bar + visor + `PALETTE` + `DEFAULT_CFG` + `LAYOUT` |
| `prototypes/console-panel.js` | the shared grow-from-bar chrome + helpers |
| `prototypes/cargo-panel.js` | the slot-inventory panel + item-detail card |
| `prototypes/ship-panel.js` | the modular-ship schematic panel (+ crew, parallel session) |
| `prototypes/log-panel.js` | the discoveries / factions / planned record |
| `prototypes/hud.html` | the integrated hub (bar opens the panels) |
| `prototypes/cockpit-hud.html` | the bar + visor tuner |
| `prototypes/{cargo,ship,log}-panel.html` | per-panel demo harnesses |

**Live:** integrated HUD `…/project-pace/prototypes/hud.html`; tuner
`…/prototypes/cockpit-hud.html`; per-panel demos
`…/prototypes/{cargo,ship,log}-panel.html`.

---

## Status / what's left

- **Stubbed content:** the panels are UI scaffolding. Real item/economy, combat
  stats, and faction systems are **deferred** (Mac wants the interface first).
- **MAP / MENU panels:** unbuilt (the bays close to the world view for now).
- **In the runtime:** the HUB overlay (`src/ui/cockpitHudController.js`) — cockpit bar +
  visor + working **LAND** (→ the current body's surface) and **ORBIT** (→ the
  orbital VesselScene) — ships in-game, drawn over any scene that opts in. The runtime
  boots into `'flight'` (VesselScene) and the overlay rides it. The current body
  resolves from `game.location`'s systemSeed (default home `0x5EED`) via
  `generateSystem`→`computeOrbits`. The bar's CARGO/SHIP/LOG/MAP/MENU bays render
  but are **inert**.
- **Remaining:** port the panels into the runtime (over live inventory/ship/log
  data), then MAP→the live map + MENU; real item icons, drag-to-equip.

---

## Commit trail (this work)

- `1114f9e` extract the shared `console-panel` shell; migrate cargo + log
- `bd5e4af` ship panel adopts the shared console shell
- `1f98e17` integrated cockpit HUD (prototype) — the bar opens the panels
- `c0a8a50` crossfade between the panel tabs (offscreen-composited)
- `c88d4da` cargo hit-test accounts for the grow translation
- `f99d3fe` **in-game HUB scene** — cockpit + LAND/ORBIT in the runtime, panels deferred
- `d88d013` `CENTER_BY_CONTEXT.plan` -> the **PLAN** medallion for a staged galaxy-map route
- `770c879` warp chrome matches the live bar size (`scaleCfg` + `chromeScale`) -- no shrink on warp
- `f16f066` warp chrome inherits the live `mobile`/`desktop` profile (`cfgFor` + `chromeW`)

See [[Inventory]], [[Vessel Management]], [[Ships]], [[Starfarers]], [[Typography]],
[[Dashboard]].
