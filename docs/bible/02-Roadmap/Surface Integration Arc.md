# Surface Integration Arc

**Status:** OPEN (2026-06-13). Mac's mandate: land the morph on a planetoid and
have the surface you arrive on BE that planetoid — same biome type, same colour,
**1-to-1, no exceptions**. This connects the in-space flight view to the surface
for the first time, makes the morph-traversal surface a live runtime scene, and
unifies planet colour across orbit and ground.

Supersedes the on-foot surface entirely (see _Deletions_). Gas giants + stations
are deferred (a gas giant is a flight dive; stations dock).

---

## Context — verified state at arc open

> **Update (2026-06-14):** the in-system scene was reverted from the
> forward-perspective FlightScene back to the **top-down `VesselScene`** (see
> [[Vessel Integration Arc]]). LAND's contract is unchanged and
> scene-independent (`requestTransition({ to: 'surface', location })`), so the
> surface work below is unaffected — only the scene that _launches_ LAND
> changed. The snapshot below describes the state when this arc opened.

- **Live flight scene (at arc open):** `src/space/flightScene.js` (key
  `'flight'`) — the
  Vessel-Integration vessel view (final 2026-06-13): the original
  forward-perspective scene with the authored 3D **mothership** (`renderVesselInto`)
  and a free orbit camera, always circling a body, WARP → map. It **already has a
  LAND action** — `landAction()` → `requestTransition({ to: 'surface' })` + a LAND
  button — which currently no-ops (the runtime guards the unregistered `'surface'`
  key) until the morph surface mounts. (As of 2026-06-14 the live scene is
  `vesselScene.js`; FlightScene + `systemScene.js` are the retired iterations,
  kept in-tree.)
- **The surface** is the morph/rover **traversal** (`prototypes/surface-view.html`
  - `rover.js`): the buggy/mech driving procedural planetary terrain, with
    per-world detailing and a 58-variant biome COLOUR system. It is
    **prototype-only** — never ported to the runtime.
- **Biome colour — single source of truth:** `src/space/biomePalettes.js` — the
  five surface biome types (LUNAR / BARREN / ICE / SCORCHED / VERDANT), each an
  ordered variant list (`ramp` + `accent`, plus material keys: SCORCHED
  `lavaBase`/`lavaHot`; VERDANT `grass`/`dirt`/`water{…}`/`flora`), extracted
  verbatim from surface-view (byte-verified equal). surface-view reads it; the
  celestial renderers will too.
- **Deleted on-foot surface:** `surfaceScene.js` + `dungeonGen` / `dungeonRender`
  / `bulletHell` + the dungeon harness — removed completely (the on-foot
  starfarer ground-combat scene is deprecated, Mac 2026-06-13). LAND previously
  routed there; it now no-ops (the runtime guards a transition to the
  unregistered `'surface'` key — warn, not crash) until this arc re-registers it.

---

## The 1-to-1 rule

Every body carries a biome TYPE and a COLOUR VARIANT; the planetoid (in orbit)
and the surface (on the ground) show the **same** palette for the **same** body.

- **TYPE map:** `moon → LUNAR`, `barren → BARREN`, `ice → ICE`,
  `scorched → SCORCHED`, `temperate → VERDANT`.
- **VARIANT:** `bodyVariant(systemSeed, bodyId, biome)` — a deterministic FNV-1a
  hash mod the biome's variant count, mirroring the celestial body seed
  (`hashStr(systemSeed|bodyId)`) so the in-space renderer and the surface resolve
  a body to the identical variant → identical palette, with no worldgen change.
- **MATCH = the shared 6-stop ground `ramp` + `accent`.** Channels one side
  doesn't share (celestial cap/cloud; surface flora/dust) stay per-renderer.

---

## Plan — one step at a time, byte-verified, Mac's eye locks each

**Status (2026-06-14):** Step 1 **DONE** (`4fc63a5`). Step 2 — the **terrain foundation is in + 1-to-1 audited**: the integration spine (`2900632`), the faithful height pipeline (`f97ed58`, Layer 1 — `elevAt` + fields as a node-tested module), and the voxel terrain renderer (`764def7`, Layer 2 — `renderTerrain` + lighting/camera/palette) are ported into `SurfaceScene`; every extracted function whitespace-collapse-identical to `surface-view.html`, all 5 biomes visually verified (gallery `public/visual-changes/surface/terrain-render`). **The landed morph (`0965830`), grounded traversal (`7358973`), air/launch (`3113bc9`), and landing dust (`1c41237`) are in: the buggy drives the surface under a floating joystick — heading/velocity (ACCEL 280 / MAX 150 / FRIC 2.6), 6-wheel terrain sampling, slope-gravity, terrain-follow z, per-wheel suspension, slope pitch/roll + turn lean, and a follow-camera (look-ahead 0.35, camZ eased to ground) — all ported 1-to-1 from the prototype's rover-form loop; the rover also launches off crests/drop-offs and arcs under gravity (GRAV 42), landing with a camera kick + sprite squash, with air-variants of pitch/roll/suspension and a cast shadow that stays on the ground footprint + detaches/fades with height. On touchdown the rover kicks up impact-scaled debris (`nLand = min(22, 5 + impact·0.42)`) — the prototype's `surfaceProfile`-driven dust (floaty pale regolith on LUNAR, glowing embers on SCORCHED, the default profile on BARREN/VERDANT exactly as the prototype's switch falls through, ICE drives flat so makes none), with the spawn/update/render brought over byte-identical. Water/lava **movement drag** is in (`07be2b8`): the grounded rover loses speed + grip in deep water (traction 0.58 + drag) and lava (0.42 + heavier drag), ported 1-to-1 from the prototype's input block, establishing the `waterContact`/`lavaContact` flags the driving-dust slice will gate on; on-land driving is unchanged (traction 1). **Walker morph** is in (`5c09347`, slice 1): a swipe DOWN transforms the rover into a bipedal walking mech and back — the transformation state machine (eased `buggy.morph` over ~0.95s, seam sparks, a squash-pulse + dust ring at the crossover), the gait-phase advance (`buggy.walkPh`, cadence derived from the stride so the foot doesn't slide), and the `buildWalker` render (`liveFaces`, which IS `roverFaces` at `morph 0` — byte-identical rover path at rest), with the swipe wired through an exported `morphInput()` using the prototype's `flickCheck` thresholds. State machine (2076-2128), gait core (2528-2538), the `buildWalker` pose contract (3803-3823) and the kinetic-morph leap (5287-5294) are token-1-to-1; verified by Playwright (rover → mid-transform → standing mech → animated walk), gallery `public/visual-changes/surface/walker-morph`. **Walker traversal is complete** (`ce30241`) — the walker now moves like the walker, not a re-skinned rover: form-aware driving (ACCEL/MAX/FRIC walker 460/54/7.0 vs rover 280/150/2.6; TURN 18 vs 9 — verified rover tops ~150, walker ~54), the per-form camera zoom (ZV eased 1.45 vs 1.25), the auto-jump across drops (`doJump` + `walkerLaunchBlast`), the jump boosters (ember jets + retro-burn off the live walker joints), and the rover-only behaviors gated `!walker` (crest/drop-off launch, driving dust, wheel-spin kick). Every block token-1-to-1 with the prototype; runtime-verified, rover path unchanged at `morph 0`. **The ship form is COMPLETE** (`427bc99` flight/render/physics/exhaust/gear/routing + `18a6b67` banking screen-tilt + `535cde0` jet-trail ribbon): a swipe UP transforms the rover into a flying ship. It FLIES — a hover altitude (~30 idle → ~75 cruise) eased over a gliding terrain floor, idle bob, no terrain-follow/slope-gravity/contact/crest-launch (all `!shipLock`), level pitch/roll, camera tracking altitude, zoom 1.0 — with form physics (ACCEL/MAX/FRIC 430/235/1.4, TURN 6; verified top ~235), `buildShip` render (priority ship > walker > rover), ship exhaust off the nozzles, gear stowing above taxi speed, banking (3D wing-dip roll + the whole-sprite screen-tilt), the world-anchored luminous **jet-trail ribbon** (the bell writes its sky position under thrust — glued to the rendered bell via the `lampPos` pose-projection inverted back to world; hangs where burned, fades white→orange→smoke, curves through banked turns), and the through-buggy morph routing. Every block is token-1-to-1 with the prototype (modulo the documented groundSY-liftPx fold + the single-canvas `gctx === ctx` adaptation); runtime + visually verified; gallery `public/visual-changes/surface/ship-morph`. **Ground tracks are in** (`2650d71`): the rover lays two tire gauge ribbons + tread ticks, the walker plants heel-toe footprints, both per-biome coloured + age-faded + occlusion-culled, with `wasAir` breaking the ribbon at jump/morph seams. This also closed a walker gap — the foot-strike RESPONSE (per-step camBob kick + dust puff + the prints) had been deferred wholesale with "footfall prints" (the walker previously had only the `walkPh` advance); it is now ported in full (the per-step camera-shake line omitted, consistent with surfaceWorld's `camShX = 0` no-shake stance). Token-1-to-1 with the prototype (render byte-identical). **Combat is underway** (player melee combo shipped, `7a22606`): the last surface system, wiring the tested `combatCore.js` + `encounterZones.js` into surfaceWorld. Shipped so far: **foundation + arena seal** (`9a842b1`, confine velocity-cancel fixed in audit `5e2e76d`) → **enemy wave spawn + render** (`a687d26`) → **enemy AI** (chase/hop/telegraph-lunge/bite, `fb8fab7`) → **player melee combo** (`7a22606`): the stop-to-attack greatsword string — attack only while stopped with an enemy in reach, face + step in, resolve strikes on their impact frame (`inStrikeCone`/`applyHit`), kills charge the smash meter, every hit stops the world + kicks the camera; the swing drives the walker pose → **launch finisher + pinball** (`1c06a1f`): the heavy finisher LAUNCHES hit enemies airborne into the pinball state — they arc up, drag out, bounce off the arena wall (`bounceInArena`), and bowl into each other (the momentum chain: the struck body takes the flyer's momentum + launches in turn, a chain-kill charges the meter); a body killed mid-flight rides out its whole arc before fading → **weapon switch + heavy-bolt aim** (`05c8868`): the toolbar swaps greatsword ⇄ heavybolt (`setPlayerWeapon`), the walker equips the held weapon (the full pose contract — the greatsword now sits in hand between swings, the cannon shoulders on heavybolt), and `gunAim` levels the cannon as a fight seals → **heavy-bolt slug firing** (`78d41a6`): on a slug step the cannon looses a long bolt from the bore mouth (a real per-frame muzzle snapshot projected to world) that flies, leads a moving mark, and hits — `updateBolts` carries the damage, recoil kicks the camera back along the bore → **mortar lob** (`e317e39`): the heavy-bolt's third step lobs a ballistic shell that arcs onto the nearest mark and bursts — a shock ring, radial falloff damage, and a FULL LAUNCH that scatters the pack into the pinball state → **coup-de-grace** (`68d79fc`): a full smash meter (charged by kills, shown bottom-right) + the SMASH button detonates a screen-clearing radial launch — a white bloom and the whole wave thrown off the walls under 130 damage. All audited 1-to-1 (every divergence a documented adaptation or an intentional later-slice deferral). The full combat loop now plays — seal, fight with two weapons, smash. A full parity audit (token-level, every combat block vs the prototype) confirmed the port is faithful 1-to-1 — every divergence is either a documented adaptation (`w2sG` inlined, `ctx`→`gctx`, arrow→function, the `dtReal` time-source) or a tracked deferral; grepping for any deferred-FX name returns zero code matches, so the FX wiring is purely additive. **Combat FX is now underway:** pass 1 (`3e5fb01`) wired hit sparks + floating damage numbers at every damage event; pass 2 (`b4c7cfb`) added the greatsword's swing-arc crescents; pass 3 (`c824135`) added the attack-reach ring; pass 4 (`ec83c9c`) added the greatsword blade smear; passes 5-6 (`2f4951c`, `7d5e14f`) added the heavy-bolt gun flourish — impact pops, muzzle flash, brass shell-eject, lob charge orb. A mid-stream parity re-audit (`ccae000`) confirmed 1-to-1 and added the incoming-damage floaters. pass 7 (`9d42a28`) added the booster leap (`atkLift` — the sprite rockets up on a swing, shadow planted, the blade ribbon + muzzle flash folded back in to ride with it). pass 8 (`65683db`) added the telegraph beacons (glowing-tip beams flagging each threat — red tele attacker, amber hopper — on wave spawn, lunge commit, and hopper leap-in). **Combat FX is COMPLETE**, and the combat-lock (`95efa9d`) now gates morphing inside a sealed arena (the proto's 4th beacon site — a red blip + nudge says locked) so you fight in the form you brought. **Win/lose is DONE** (`1e91e9b` win check + `alive` counter, `5f59c43` defeat beat + DOWNED banner/wash + freeze, `6c237f1` combat HUD — HP bar + 'X LEFT' — + slamFlash). **★ THE SURFACE INTEGRATION ARC IS COMPLETE ★** — the full combat loop is 1-to-1 with the prototype: drive into a zone → seal → fight a wave with the greatsword (stop-to-attack combos, launch finisher, pinball) or the heavy-bolt (slug + mortar lob) → the coup-de-grace clears the arena → win lifts the seal / a knockout downs you. Every combat FX (hit sparks, damage numbers both directions, swing-arc crescents, attack-reach ring, blade smear, muzzle flash, impact pops, brass shell-eject, lob charge orb, booster-leap, telegraph beacons), the combat-lock, and the full combat HUD all ship. No deferrals outstanding. **Then:** win/lose (defeat beat + DOWNED banner, wave-cleared unseal, the HP bar + enemies-left HUD). That closes the surface arc. **Driving dust** is in (`dbea339`): the wheels kick up debris on dry ground (main kickup above speed 20 scaled by `surf.dustAmt`, plus a wheel-spin kick on hard throttle), gated off over water/lava by the contact flags — it reuses the existing dust update + render, so only the spawn was added. **Water hull-clip** is in (`bfaa07f`): over deep water the rover floats partially submerged — its hull rides DRAFT below the animated surface, hard-clipped at the waterline so it bobs with the swell, and casts no shadow — a render-only adaptation onto the buffer composite (buoyancy already rests it at the waterline), with the water values 1-to-1 with the prototype and the sprite-base z the projY fold of `groundSY - liftPx` (exact since projY is linear in z); the other half is **lava-sink**, now shipped (gallery `public/visual-changes/surface/water-hull-clip`). **Lava-sink** is in (`9cabff6`): in lava the rover sinks in as it comes to rest instead of perching — `lavaSink` (0..18u) ramps in molten lava and releases on solid ground, lowering the body by the sunk depth, hard-clipping the hull at the lava surface line so the submerged part is hidden, and fading the cast shadow as it goes under — completing the liquid render. 1-to-1 with the prototype: the sprite base, occluder and shadow-fade are token-identical and the lava clip is the `projY(buggy.y, gzr)` fold of the prototype's `groundSY` on lava (exact, projY linear in z); non-lava paths reduce exactly to the prior render. One finding (Mac OK'd shipping as-is): the rover art is ~15px tall, so at the max sink (18) the hull fully clips under the surface — a rover left sitting in lava fully submerges, faithful to the prototype (identical `renderRoverSprite`, sink cap, clip); lowering the cap to ~6-7 would keep it mid-body if later preferred (gallery `public/visual-changes/surface/lava-sink`). **Liquid FX** are in (`cc6e32a`): driving through a liquid disturbs it — water throws white foam spray off the bow/sides + spreading foam wake rings, lava throws glowing ember splatter + bright molten rings; spawned while grounded + moving (`speed > 12`), the spray as `water:true` dust the existing render already handled, the rings a capped `ripples[]` set drawn under the dust + rover, both blocks token-1-to-1 with the prototype (2645-2694, 3591-3613); gallery `public/visual-changes/surface/liquid-fx`. A **parity re-audit** (post water hull-clip + lava-sink) proved the whole port byte-identical to the prior audit except the two slices, both token-1-to-1, and fixed one divergence the water hull-clip slice had left (`bc864eb`): the cast shadow now references the water plane (`WATER_LVL` via `shSurf`/`shGY`) not the submerged rest line, so a rover airborne over water throws its shadow on the surface (proto 3876-3899; reduces to identity on land + lava). **Booster flame** is in (`9273195`): launching off a crest/drop-off and ascending fast (`buggy.air && vz > 8`) fires a downward blue-white jet plume under the rover, intensity scaled by ascent speed (`fi = (vz+6)/(JUMP_V+6)`, JUMP_V=30), rendered into a 28×34 buffer + depth-clipped against terrain like the rover — the flame drawing + buffer setup byte-1-to-1 with the prototype (3904-3951), `baseY` using the same projY fold; the walker/ship boosters stay deferred with their morphs (gallery `public/visual-changes/surface/booster-flame`). Scatter remains cut — see *Deferred / cut*.** Steps 3-4 -- the orbit -> LAND -> surface ENTRY is **wired + live** (`'surface'` registered in `startRuntime`; flight `landAction` carries `location`; surface `_resolveBody` -> biome -> `bodyVariant` -> matching palette). **The surface->orbit TAKE OFF is NOT in the current build** (2026-06-18 audit): the old takeoff DOM control was removed in the amber-HUD port (`1257a79`) and never re-added to the settings menu (`_onMenuItem` is a no-op; the rows are INVENTORY / SETTINGS / EXIT GAME stubs), and the runtime has a `'descent'` effect in but no ascent and no scene that requests an exit. Re-implementing the surface exit is the next surface slice.

1. **Recolour the planetoids** off `biomePalettes`: `rocky.js` splits BARREN
   (barren planets) vs LUNAR (moons); `ice.js` / `scorched.js` / `temperate.js`
   read their biome's variants. Variant count 3 → 11/12, so bodies recolour to
   the surface palettes (intended). Class-editor variant lists follow. Geometry /
   feature byte-identical; only colour changes. Before/after captures for Mac.
2. **Port the morph traversal → runtime `SurfaceScene`** (key `'surface'`),
   reusing `rover.js` + `biomePalettes`, following the Shell-Arc prototype→Scene
   pattern (runtime owns canvas / loop / input; the scene owns transient state and
   rebuilds seed-derived state from `game.location` in `enter()`).
3. **LAND** already exists as an in-system action (`landAction()` →
   `requestTransition({ to: 'surface', location })` + a LAND button), today no-op'd
   by the runtime guard. Once the morph surface registers `'surface'` (step 2) LAND
   reaches it; the work here is to confirm the carry of
   `location: { systemSeed, bodyId }` and that the surface resolves body → biome →
   `bodyVariant` → matching palette, plus a TAKE OFF return to orbit.
4. **Close-out:** verify the full orbit → LAND → surface → TAKE OFF loop; the
   guard from the deletion stops mattering once `'surface'` is registered.


## Post-completion — perf, input, and new features (2026-06-15)

After the arc closed, a run of work on the live surface (the scene is hosted in
the runtime; `surface-view.html` stays the reference source of truth):

**Adaptive render-scale (`34a2f09`).** Ported the prototype's framerate-protection
the hand-port had been missing: the terrain render-scale `RS` is now adaptive
(`RS_BASE` 2 → `RS_MAX` 5) instead of fixed. Each frame `renderSurface` times the
render + smooths a frame-interval EMA (`dtEMA`) and a render-cost EMA
(`renderEMA`); gated by a 90-frame cooldown it coarsens (`RS++`) under sustained
load (`dtEMA > 24`, ~<42fps) and refines (`RS--`) back toward baseline when
there's clear headroom (`renderEMA < 7`). The wide dead band + cooldown pin
capable hardware at `RS_BASE` so the look is unchanged there; only a struggling
device steps coarser. Reset to baseline on each landing (`createSurface`). Matches
the prototype's loop-tail logic exactly.

**Device-resolution attempt → REVERTED (`38cc1ff` then `a279ee9`).** A change to
render the surface at full device pixels (`fullRes` + a `resScale` dpr-cap on the
Runtime) was made to chase "the prototype looks sharper," then reverted: it 9×'d
the pixel/fill cost (262×568 → 780×1688 on a phone) — a real perf hit, and NOT
how the prototype runs inside the runtime (it was an invention, not parity). The
surface is back on the runtime's default virtual buffer; the Runtime `resScale`
path was removed (map scenes unchanged). **Lesson:** the softness was a real
observation but the fix was wrong; the resolution model is the runtime's, not the
standalone page's.

**Terrain rasterised into ImageData (`5b37681`).** Profiling (CDP sampler, rover
driving) put terrain at ~86% of frame time, the native `fillRect` + fillStyle-
string path ~18% of it. The terrain raster now writes straight into one
`ImageData` (a single `putImageData`/frame) instead of per-column-segment
`fillStyle` strings + `fillRect` — same opaque pixels, no string allocs, no CSS
colour parse: **~42% faster, bit-identical** output (the noise field, the real
cost, is untouched). The rover/scatter/UI `fillRect`s are unchanged — only the
terrain column raster moved to ImageData.

**Night-lamp parity restoration (`d0cf24a`).** An exhaustive surface-vs-prototype
diff found the vehicle's night lamps + vignette had been dropped in the port;
restored 1-to-1 (the warm pool the rover/walker casts in low light + the screen
vignette).

**Multi-touch — drive + swipe-to-morph at once (`a3b9675`).** The port had locked
the joystick to the first pointer and ignored all others, so you couldn't swipe-
to-transform while driving like in the prototype. Reworked to the prototype's
model: a per-pointer `_swipes` map tracks EVERY finger for flick detection, the
joystick binds only to the first, and each finger is flick-checked on its own
release; if the driving finger lifts while another is down, driving hands over to
it (re-anchored, no jolt). Verified the drive stays steady through a second-finger
morph swipe.

**Landing-assist boosters — NEW FEATURE (`a3b9675`).** Not parity: when airborne
and descending near the ground (e.g. after a mid-air transform), both the buggy
AND bot fire a retro-burn that eases the fall so touchdown is cushioned instead of
a slam. It scales with proximity × descent speed, easing `vz` toward a soft ~−7
u/s and cancelling gravity as it nears the deck; drives `boostHeat` and widens the
visual retro plume to fire through the assist band so the boosters show. Not
form-gated. Math-verified: a ~50 u/s slam lands at ~7 u/s (86% softer). Feel is
for Mac to judge on a real device.

**Parity audit + beacons/booster fixes — and the divergence CLASS the prior
token-diffs missed (`95b0fac`, `ce8005f`).** Mac flagged three surface gaps.
**Combat beacons (`95b0fac`):** the idle encounter-zone landmarks — a holo ground
ring + a tall pulsing beacon for EVERY undiscovered zone near the camera, so a
fight reads from the air before you walk into it — were missing entirely. Ported
the prototype's block (3707-3768) into renderMorph, after the litGlow decals and
before the rover sprite (the prototype's order), `w2sG` inlined to `projX`/`projY`;
the advertise rule IS the seal's own walkable filter
(`!(tempAmt>0 && zc<WATER_LVL+2) && hypot(grad)<10` — water + steepness; lava
banks are steep so the rule covers them), cached per zone key in a new
`zoneWalkCache` and cleared in `resetMorphState` (the verdict is
terrain-dependent, so it must reset per biome). Verified BARREN + VERDANT — rings
+ tips before entry, none over VERDANT's river. **Ship booster (`ce8005f`):**
rendered a hard saturated orange-red core streak; the prototype shows ONLY a soft
pale additive-bloom plume with sparse embers. The cause is a class token-diffs
cannot see: the prototype draws the whole scene into an OFFSCREEN frame buffer
(`gctx`) and blits it over the visible canvas at the end of its loop
(`ctx.drawImage(frame, …)`, proto 4892); the ribbon's hard `fillRect` CORE loop
draws to `ctx` (the VISIBLE canvas) *before* that blit, so it is overwritten every
frame and never shows — the prototype's burn is the bloom alone. This port
FLATTENS that indirection (`gctx === ctx`, rendering straight to the canvas), so
faithfully reproducing the core loop painted a streak the prototype never
displays. Fixed by dropping the dead core loop and keeping the bloom; verified
headless against the prototype DRIVEN to the same north heading. **Audit of the
class:** grepped EVERY bare-`ctx` draw in the prototype — the booster core
(4059-4073) was the ONLY one before the blit; all others (4890+) are post-blit
screen-space HUD overlays (HP bar / DOWNED / slam+smash flashes), which this port
already renders LAST (after enemies + the arena wall). So the `ctx`/`gctx`
flattening class is now CLOSED; the port holds only sprite/element buffers (no
main scene frame buffer). A visual sweep across all 5 biomes (rover) + ship showed
no missing elements and no garbage. **Lesson (important for this port):**
token-level source-diffs are necessary but NOT sufficient — the booster bug
matched line-for-line and was invisible to a code diff; only a PIXEL comparison
against the rendered prototype caught it, because the divergence was architectural
(the flattened frame buffer), not textual. The earlier "1-to-1" sign-offs
(combat, booster-plumes, lamps) were token-diffs — sound for logic, but a true
parity pass must render BOTH and compare pixels. The in-arena combat FX and the
deep update/AI logic have been token-diffed but not yet pixel-compared this way.

**Follow-up — the combat layer IS now pixel-compared too (see Dashboard).** Drove a
sealed arena in both the prototype (its built-in `?probe=1` hooks) and this port (a
temporary matching `__probe`, since removed), at matched resolution (mine rendered
through the prototype's `PS=3`→3× pipeline so the scale + chunkiness line up), and
compared **seal / melee (greatsword) / coup / heavy-bolt** — every element, FX, and
behaviour matches (attack-reach ring, 6-enemy layout, arena wall, HP/`X LEFT`/SMASH
HUD, telegraph + spawn beacons, escalating damage numbers, foot plumes, the coup
white-flash + radial corpse launch, the cannon firing-lane + muzzle flash + slug
hits). The combat FX render to `gctx`, so they were never exposed to the booster's
`ctx`-flattening class. **The one remaining difference is the resolution model** —
the runtime's `VIRTUAL_H 568` virtual buffer (CSS-upscaled) vs the prototype's
`PS=3` + post-blit HUD, so the in-game surface is finer + less-zoomed with a chunkier
HUD — a settled, cross-cutting runtime decision (the device-pixel variant was already
reverted), NOT a combat bug. The deep update/AI logic remains token-diffed (not
separately pixel-traced).

---

## Surface HUD (2026-06-17)

The amber surface HUD was built and ported into the live scene. It is documented
in full in [[Surface HUD]]; this is the milestone summary.

Built one component at a time, each solo-tuned in the SURFACE tab of
`prototypes/cockpit-hud.html` and locked by Mac's eye:

- **Top bar** (`renderSurfaceTopBar`): body NAME / TYPE / hazard, rounded
  brackets, tappable. Hazard is derived from the biome plus the star's hostile
  flag (`deriveHazard`).
- **Floating joystick** (`renderFloatingStick`): a transparent stick visual drawn
  at the live touch point (the drag input already existed).
- **Action button** (`renderActionButton`) + **weapon-type icons**
  (`weaponIcons.js`): the bottom-right circle. COMBAT shows the SMASH meter as a
  charge ring with the weapon's icon at the center; IDLE shows a 2x2 glyph. The
  greatsword and heavy-bolt icons are solid silhouettes traced from the
  `rover.js` rigs.
- **Settings menu** (`renderSettingsMenu`): the top bar expanding downward like
  the descend panel, INVENTORY / SETTINGS / EXIT GAME in a bordered field over the
  terrain.

**The live port (`1257a79`).** All four render in `src/space/surfaceScene.js`
over the real terrain (`_renderHud`), and taps route in the pointer handlers (HUD
hit rects claimed before the joystick / flick, client converted to buffer via
`setSceneDpr`). `surfaceWorld` gained `getCombatHud()` (in-combat / smash /
weapon). The old blue weapon / smash / takeoff DOM controls are gone:
**weapon-swap is removed** (not a thing; weapon is the loadout default) and
**extraction will live in worldspace**, not the HUD. TAKE OFF is parked as an
amber DOM button. Verified in a harness mounting the real scene over real terrain
(no runtime errors).

NEXT on the arc: the out-of-combat button becomes interactions / exiting the suit
to the on-foot voxel npc; re-skin the `surfaceWorld` combat readouts (HP bar,
enemies-left) into amber; TAKE OFF's permanent home.

---

## Deferred / cut

- **Scatter — CUT (2026-06-14, Mac's call).** The prototype's grouped surface
  scatter (boulder clusters / rock debris / luminous crystals) is **not** being
  ported. It was never in the runtime (the terrain port scoped it out), so nothing
  is removed from the live surface; the `flora` colour sets in `biomePalettes`
  stay (they're for future ground vegetation, not scatter). The scatter system
  remains in `prototypes/surface-view.html` only as dormant reference.
- **Gas giants** (flight dive) + **stations** (dock) — not landable in this arc.
  (Gas giants now built as an atmosphere flight dive — see [[Gas Giant Arc]].)
- **Surface gameplay loop** (exposure / mining / loot / interiors / extract) —
  [[Surface Loop]] + [[Surface Survival]] were designed for the on-foot scene;
  re-grounding that design on the morph is a separate, later question.

---

## Discipline

Byte-level verify every commit (extract render bodies pre/post; diff geometry vs
colour). Push to main, working commits. No guesswork — every claim here is
grounded in the code at arc open.
