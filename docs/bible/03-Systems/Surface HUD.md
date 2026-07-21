# Surface HUD (Stargrim)

**Status:** LIVE — `src/ui/surfaceHud.js` (978 lines) is in the runtime. Header added
2026-07-21.

The surface scene's own on-canvas HUD, in the same amber language as the
[[Cockpit HUD]]. It reuses cockpitHud's `PALETTE` and the Techno pixel font
(`pixelText.js`), and it is rendered by the surface scene itself. The cockpit bar
is a separate persistent runtime overlay that the surface scene does NOT opt into
(`surfaceScene` sets no `hud` flag), so this is the only HUD on the surface.

Built one component at a time, each solo-tuned by Mac's eye in the SURFACE tab of
`prototypes/cockpit-hud.html`, then ported into the live `surfaceScene`.

Status: AS-BUILT and live. The five HUD components render in
`src/space/surfaceScene.js` over the real terrain, plus a TAKE OFF confirm modal.

## The amber theme (shared)

Same palette and font as the cockpit HUD, so the two read as one system. See
[[Cockpit HUD]] for the locked amber tokens. The surface HUD adds no new colors.
Corner brackets are rounded (radius 9), matching the cockpit visor and the
descend panel.

## Config profiles, `SURFACE_HUD_CFG`

Two independent device profiles (`desktop`, `mobile`), mirroring the cockpit
HUD's `DEFAULT_CFG` shape so the SURFACE tab tunes them the same way. The scene
picks the profile by aspect: portrait (`W < H`) uses `mobile`, landscape uses
`desktop`. The cfg is currently used at the runtime's virtual buffer size with no
extra scaling (the editor tuned at 360x640, the live buffer is `W x 568`, about
an 11% size difference, left to tune on-device if it reads wrong).

Mobile: `topPad` 10, `labelScale` 1, `stickR` 50, `stickKnobR` 18, `btnR` 30,
`btnRingW` 4 (plus pip and alpha fields).
Desktop: `topPad` 16, `labelScale` 2, `stickR` 60, `stickKnobR` 22, `btnR` 34,
`btnRingW` 5.

## Component 1, top bar, `renderSurfaceTopBar`

A top frame (rounded corner brackets + a rim with an amber bloom) over a centered
readout: planet TYPE, the body NAME, then the hazard (filled pips + a word).
Tappable: returns its hit rect `{ x, y, w, h }` so the scene routes a tap to the
settings menu. The live data is the resolved body: `body.name`, the planet type
(`body.planetType`, or `MOON` for a moon), and the hazard.

### Hazard model, `deriveHazard(biome, hostile)`

A deterministic 0..4 rating, shown as a word plus that many filled amber pips (4
pips max). The level reads from `BIOME_HAZARD` (temperate 0, barren / rocky 1,
ice 2, scorched / lava 3, gas / gas_giant 4) and bumps one step when the system
is hostile (a neutron system, via the star's `hostile` flag). Labels: SAFE, LOW,
MODERATE, HIGH, EXTREME.

## Component 2, floating joystick, `renderFloatingStick`

A transparent floating-stick visual: a faint well ring and a knob offset by the
joy vector. The INPUT already existed in the scene (the prototype's drag-to-drive,
radius 46 client px, deadzone 0.12, with a second finger free to flick-to-morph).
The HUD only draws the visual, and it draws at the LIVE touch point (the anchor
where the finger went down, converted client to buffer), so the stick appears
under the thumb rather than at a fixed spot. It renders only while a finger
drives.

## Component 3, action button, `renderActionButton`

The bottom-right circle: a bloom, a faint disc, and a rim, in one of two states.

- COMBAT: a charge-fill arc around the rim (brightening to accentBright when
  full) with the equipped weapon's icon at the center. The arc tracks the SMASH
  meter; a tap when full fires the coup de grace.
- IDLE: a blank center (the disc + rim only, no glyph). Out of combat the button
  **toggles the morph**: tap to exit the suit to the on-foot starfarer figure, tap
  again to climb back in (`exitMorph` / `enterMorph` in `surfaceWorld`, both blocked
  while a fight is sealed). See [[On-Foot Starfarer Arc]]. The toggle carries no idle
  icon by Mac's call: an icon pass (figure / rover amber silhouettes, then door /
  arrow log-in/log-out glyphs, then a figure-through-a-hatch) was tried and dropped
  for the clean blank button (see [[abandoned-explorations]]).

### Weapon-type icons, `weaponIcons.js`, `drawWeaponIcon`

One solid amber silhouette per weapon, sized to the button and rotated to a
shared `ICON_ANGLE` so each reads dynamically. Both are traced from the actual
`rover.js` weapon rigs, so the icon IS the game's weapon, not an invented shape:

- Greatsword: a broad industrial slab blade tapering to a point with a
  counterweight pommel and NO crossguard (in the rig the blade face is wider than
  the guard, so none shows in profile). A single filled polygon. Locked.
- Heavy bolt: the drum-fed repeater cannon. A chunky receiver, the rotary drum
  mag bulging from the flank (the signature), a ribbed heat-jacket barrel into a
  flared muzzle brake, a fore grip and a stock. Composed filled blocks + the drum
  circle. Locked (can iterate later).

The equipped weapon is read from combat state, not chosen in the HUD: weapon-swap
is not a thing (the old toggle is gone), and the weapon stays the loadout default
(greatsword) until a loadout system sets it. See [[Ground Combat]] / [[Weapons]].

## Component 4, settings menu, `renderSettingsMenu`

The top bar expanding downward, mirroring the cockpit's descend panel
(`descendPanel.js`): a full-width body growing from the bracket arms, side rails
continuing the arms to a lit rounded bottom edge, eased open over the scene. The
rows (INVENTORY, SETTINGS, EXIT GAME, each an amber icon plus a label) sit in a
bordered inner content field inset within the panel. The dark stays inside that
field so the margin shows terrain through the frame, not a black slab. The field
height is trimmed independently of the (frozen) dropdown height. Returns the
per-item hit rects `{ items: [...] }` for tap routing.

Live state: INVENTORY opens the inventory dropdown (Component 5, below). SETTINGS
and EXIT GAME are deferred stubs, kept visually uniform with INVENTORY.

## Component 5, inventory dropdown, `renderInventoryDropdown`

The on-person stash, shown in the SAME top-bar dropdown as the settings menu (it
is a sibling of `renderSettingsMenu`, not the cockpit cargo panel). Same frame: a
full-width body growing down from the visor bracket arms, a translucent inset
field (the margin shows terrain through the frame, not a black slab), side rails
to a lit rounded bottom edge, content sliding down + fading in. Each row is one
stash item -- an amber item icon (`drawItemIcon`: a gem for Glint, a hex core for
a Warp Core, a square otherwise), the item name, and a right-aligned `x` + count.
An empty stash shows a single EMPTY row. The panel height tracks the row count
(unlike the menu's frozen height); the stash currently only holds Glint + Warp
Cores, so it never exceeds two rows.

It is **read only** -- there is no per-row tap target; the scene dismisses it on
any tap. The data is `gameState.surfaceInv` (the on-person ground stash; see
[[Economy & Loot]] / [[Inventory]]), passed in each frame. Distinct from the
cockpit CARGO panel (`cargoPanel.js`), which is the full slot grid with weapon
equip; the surface dropdown is just a read-only manifest of what you are carrying.

## The live integration, `surfaceScene.js` (AS-BUILT)

The scene renders the HUD in `render()` via `_renderHud(ctx, W, H, r)` after the
terrain, and routes taps in its pointer handlers.

Rendering: pick the profile by aspect; draw the top bar (storing its hit rect),
the floating stick if a finger drives, the action button bottom-right (storing a
tap rect built from its center and radius, since `renderActionButton` returns
nothing), the settings menu if it is open or animating (storing the row hit
rects), and the inventory dropdown if it is open or animating. The menu and the
dropdown each ease (`_menuProg` / `_invProg`) toward their open flag
(`_menuOpen` / `_invOpen`). `_renderHud` is gated on the HUD fade-in
(`_arrFade`), so both are suppressed -- not drawn, no hit rects -- through the
arrival descent and the exit ascent.

Tap routing: the runtime forwards client coords plus a dpr (pushed via
`setSceneDpr`); the HUD renders in buffer space, so a tap converts client to
buffer (`x * dpr`). In `pointerDown`, HUD hit rects are checked BEFORE the
joystick or flick claims the pointer, so a tap on the bar, button, a menu row, or
the inventory never also drives the walker. A tap is ignored entirely during the
arrival descent or the exit ascent, then:

1. if the TAKE OFF confirm modal is open, CONFIRM starts the exit
   (`startSurfaceExit`) and any other tap dismisses it;
2. else if the inventory dropdown is open, any tap dismisses it (read only);
3. else if the menu is open, a tap on a row selects it and any tap closes the menu;
4. else a tap on the top bar opens the menu;
5. else a tap on the action button: in combat fires `requestSmash` (morph only,
   consumed when the meter is full); out of combat toggles the morph
   (`exitMorph` / `enterMorph`);
6. else the joystick / flick takes the pointer as before.

Claimed pointers are tracked in a set so `pointerMove` and `pointerUp` skip them
(no drive, no flick).

Combat hooks: `surfaceWorld` exposes `getCombatHud()` returning
`{ inCombat, hp, smash, weapon }`, a snapshot read each frame. The action button
drives off `inCombat`, `smash`, and `weapon`. See [[Ground Combat]] for the
Smash / Grow model the meter belongs to.

Removed:

- Weapon-swap: removed (the GREATSWORD / HEAVY BOLT toggle DOM button is gone).
- The whole DOM control layer is gone, including the DOM TAKE OFF button. The
  surface now has NO DOM controls. Extraction (leaving the PLANET, back to orbit)
  is now an up-swipe in ship flight that arms a TAKE OFF confirm modal
  (`renderExitConfirm`); CONFIRM runs the ascent (`startSurfaceExit`) and the
  `isExiting()` falling edge hands back to orbit, stowing the on-person stash into
  ship cargo on the way (see [[Economy & Loot]]). This is distinct from exiting
  the SUIT (the morph), which the action button does out of combat -- see
  [[On-Foot Starfarer Arc]].
- The old on-canvas SMASH meter in `surfaceWorld` was removed: the action button's
  charge ring is the only smash readout now. The remaining `surfaceWorld` combat
  readouts (HP bar, enemies-left) are unchanged this pass; re-skinning them into
  the amber HUD is queued.

## The tuner, `prototypes/cockpit-hud.html` SURFACE tab

Each component was designed and solo-tuned in the SURFACE tab (a MENU
CLOSED / OPEN toggle, a GREATSWORD / HEAVY BOLT selector for the button icon, a
charge slider, a COMBAT / INVENTORY state toggle), over a mock terrain mottle.
The tab remains the tuning surface for the cfg and the component look.

## Files

- `src/ui/surfaceHud.js`: the render helpers (`renderSurfaceTopBar`,
  `renderFloatingStick`, `renderActionButton`, `renderSettingsMenu`,
  `renderInventoryDropdown` with `drawItemIcon` for the row glyphs, and
  `renderExitConfirm`) plus `SURFACE_HUD_CFG` and `deriveHazard`. Pure render
  helpers: the caller supplies the data and the per-frame cfg; nothing here owns
  state.
- `src/ui/weaponIcons.js`: `drawWeaponIcon` (the greatsword + heavy-bolt
  silhouettes) plus `ICON_ANGLE`.
- `src/space/surfaceScene.js`: the live integration (`_renderHud`, the tap
  routing, the action / menu handlers, `setSceneDpr`).
- `src/space/surfaceWorld.js`: the `getCombatHud()` accessor.
- `prototypes/cockpit-hud.html`: the SURFACE tab tuner.

## Status / what's left

Live, with the icons and the settings menu locked by Mac's eye. Queued, in order:

1. DONE (commit `83f72f5`): the out-of-combat action button exits the suit to the
   on-foot starfarer figure and back. See [[On-Foot Starfarer Arc]].
2. DONE: the surface exit -- an up-swipe in ship flight arms a TAKE OFF confirm
   modal (`renderExitConfirm`) whose CONFIRM runs the ascent.
3. DONE: INVENTORY is wired -- the menu row opens the inventory dropdown
   (Component 5), a read-only manifest of the on-person stash.
4. Re-skin the `surfaceWorld` combat readouts (HP bar, enemies-left) into the
   amber HUD.
5. Optional: scale the cfg to the live buffer if the unscaled size difference
   reads wrong on-device.

Related: [[Cockpit HUD]], [[Surface Integration Arc]], [[Ground Combat]],
[[Surface Loop]], [[Inventory]], [[Weapons]].
