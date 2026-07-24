# On-Foot Starfarer Arc

**Status:** PARTLY SHIPPED (steps 1-3 + polish, 2026-06-17); the remainder is parked —
the doc records twelve parked items and one deferred. Header added 2026-07-21 from the
doc's own build sequence.

Exit the morph and become the piloted starfarer on foot: a fragile figure (their
Hitpoints 1-7 are the pool since 2026-07-24) that drives, auto-shoots, and can
dive back into the morph at any time. In
the future you pick the starfarer to pilot before landing; this arc builds the
on-foot mode itself.

## Locked direction (Mac)

- **The model is the NPC-editor figure** (`src/ui/figure.js`), NOT the deleted
  on-foot surfaceScene and NOT the crew-rig. It is a true 3D voxel humanoid that
  renders at any heading through `renderRoverSprite` (the surface's own renderer).
- **Weapons come from the figure's pose layers**, not `src/starfarer/weapons.js`
  (DEPRECATED). On foot the weapon is the editor's `shoot` (two-handed rifle) or
  `pistol` (handgun) pose, nothing else on foot today. **Each starfarer rolls a
  random weapon at generation** -- since 2026-07-24 the pool is **Melee, Pistol
  or Rifle** (equal thirds), never swappable, the weapon's grade rolled
  independently ([[Grade System]]); the on-foot figure uses the piloted
  starfarer's roll. (CORRECTION 2026-07-24: the melee pose was NEVER missing --
  figure.js has always carried the two-handed blade layers, `blade` + `slash`
  with authored figureSlashPhase timing; the cavern wears them since Grade Arc
  S4's correction pass.) Until
  pick-a-starfarer exists, a stand-in starfarer's roll is used.
- **Combat is auto-shoot, same as the morph.** The figure fires automatically
  when an enemy comes into range, mirroring the morph's auto-combo trigger. No
  tap-to-fire.
- **No smash on foot.** The action button keeps its combat ring as a state read,
  but there is no smash ability behind it on foot.
- **Hitpoints (reconciled 2026-07-24; supersedes the one-hit-kill rule).** The
  starfarer's Hitpoints (1-7 by grade) are the on-foot pool -- any enemy hit costs
  exactly 1. At zero: the [[Grade System]] injury roll (grade-weighted injury vs
  death; injured crew perma-die at zero). Until that lands, the interim (drop +
  back in the morph) stands.
- **No mode change during combat.** The morph / foot toggle is the action
  button's OUT-OF-COMBAT job: morph + no combat = exit-suit, on foot + no combat =
  enter-morph. In combat you are committed to your current mode (morph + combat =
  smash on the button; on foot + combat = no button ability, the ring is just a
  state read). Leaving the PLANET (extraction) is a separate worldspace thing.

## What already exists (build ON this, do not rebuild)

- `figure.js`: the 3D figure + composable pose layers. Move: `walk` / `run` /
  `frantic` (a real gait, planted-foot backsweep + contralateral arm swing + knee
  IK). Combat: `shoot` (rifle, recoils per shot), `pistol` (handgun). Downed:
  `knockdown` / `dead`. Layers blend, so `walk` + `shoot` / `pistol` compose into
  walking-while-aiming. Authored in `prototypes/npc-editor.html`, driven by
  `figure-anim.js`. Today wired only into the hangar crew (`vesselCrew.js`).
- `renderRoverSprite(buf, faces, C, {heading,...})` (`rover.js`): rotates any face
  set through a heading and paints it with a depth buffer. The surface already
  calls this for the morph (`buildRover` / `buildWalker`) and the enemy wave. The
  figure (`buildFigure`) is just another face set fed to the same call.
- The surface actor + combat substrate (`surfaceWorld.js`): the morph state
  (`buggy`: heading, position), the rover-class enemy wave, the auto-combo
  trigger, and the action button's `getCombatHud` hook.
- `figurePalette` is a generic tactical look today (no starfarer identity);
  mapping a starfarer's colors onto it is a step, not a blocker.

## The reconciliation (known)

The piloted starfarer's IDENTITY (generated appearance, outfit, the old weapons)
lives in the 2D `crew-rig.mjs` system (portraits / crew UI), which cannot render
at an arbitrary heading on the top-down surface. The on-foot surface body is
therefore the 3D `figure.js`, wearing the starfarer's palette mapped onto it: a
recognizable, simplified representation, not the full crew-rig detail. A
deliberate portrait-vs-gameplay-sprite split.

## Build sequence (one piece at a time, Mac's eye locks each)

1. **DONE - figure on the ground.** `buildFigure` + `figurePalette` (the
   `src/ui/figure.js` game copy) render through the surface's own
   `renderRoverSprite`, lit by the same sun, rotating with heading. Scale locked
   with Mac at **20px** blit height (`scale = 20 / 16`); a 38px first pass read
   too large once integrated. `figure-anim.js` is the editor's pose state machine
   and stays prototype-only; the game drives the figure's pose opt directly.
2. **DONE - mode + exit / enter** (commit `83f72f5`). `surfaceWorld` carries an
   `onFoot` flag; `renderMorph` paints the figure at the morph's ground spot and
   bails when on foot, `updateMorph` freezes the morph there (driving is step 3).
   `exitMorph` / `enterMorph` / `isOnFoot` (all blocked while a fight is sealed)
   are driven by `surfaceScene._onActionButton`: out of combat it toggles the
   suit, in combat it stays the smash (morph) or does nothing (foot). The morph now
   stays parked + visible where you step out (commit `d348867`, see Parked morph
   below). The figure's contact shadow and terrain occlusion (`depthClipDraw`) landed
   in the step-3 polish pass.
3. **DONE - drive the figure** (commit `3152706`). Joystick to `mov` / `phase` gait
   + heading, mirroring the morph driver (deadzone, run when pushed): the figure
   walks / runs and faces its travel, and the camera tracks it (`cam` + `camZ`, since
   the morph's own follow is skipped on foot). A polish pass added the contact shadow
   + terrain occlusion. Feel constants `FIG_RUN_SPEED` / `FIG_GAIT_RATE` are
   live-tunable.
4. **Auto-shoot combat.** When an enemy enters range the figure auto-fires its
   rolled weapon's pose (`shoot` rifle / `pistol`): projectiles + hit detection,
   reusing the wave. The combat ring shows; no smash. NOTE: the arena trigger and
   enemy render currently live inside `updateMorph` / `renderMorph`, both skipped
   on foot, so the figure needs its OWN in-range trigger + render path in the
   on-foot branch (see Audit follow-ups).
5. **Hitpoints + the injury roll (reconciled 2026-07-24).** Hits drain the 1-7
   pool one per hit; zero triggers the [[Grade System]] injury roll (interim: a
   down + back-in-morph until that lands). Diving back into the morph is the
   safety.
6. **Wear the starfarer.** Map a starfarer's palette onto `figure.js` so the
   on-foot body shows that pilot's colors. Can start from the generic look and
   layer this in.

## Terminology (avoid the collision)

"On foot" here means **the starfarer figure**: you have left the morph entirely
for the small voxel humanoid. This is NOT the morph's **walker form** (the bipedal
mech), whose surface fights ([[Ground Combat]]: greatsword / heavybolt + the smash
coup) are confusingly also called "on-foot combat" in older notes. The walker is a
morph FORM; the starfarer is OUT of the morph.

## Reconciliation with [[Interior Scenes Arc]]

That arc moves **deep, structured** combat OFF the surface into separate interior
scenes; the surface keeps only **light** encounters. So step 4 above (auto-shoot
the surface wave) is the surface-LIGHT tier. The starfarer figure is plausibly the
body you also control INSIDE those interior scenes (open: confirm when that arc
reaches combat). The two arcs share the figure; keep them cross-linked.

## Audit follow-ups (2026-06-17)

FIXED (commit `208ea7c`):

- **`resetMorphState` now resets `onFoot`** (+ `figMov` / `figPhase` / `figRun`), so
  a fresh surface always seeds in the morph, never on foot.
- **`morphInput` now bails when on foot**, so a morph-form swipe no longer queues a
  parked-morph `buggy.form` change.

Integration audit (2026-06-17, post step-3 polish): every on-foot seam verified
correct in static analysis - the combat-gated toggle, the render path (`renderMorph`
-> `renderFigure` with shadow + `depthClipDraw` occlusion), the update path
(`updateMorph` -> `driveFigure` + early return, which correctly skips the morph
physics AND the arena trigger), the camera follow, and the lifecycle reset
(`resetMorphState`, wired from `createSurface`). All 10 `onFoot` touchpoints
accounted for; the dropped-icon experiment code is fully removed. Both minor seams
the audit found are now FIXED (commit `d4a2329`):

- The figure's contact shadow is now occluded by terrain. It is drawn into the figure
  buffer with `destination-over` (behind the figure, since `renderRoverSprite`'s
  `putImageData` would erase a pre-drawn shadow), so the single `depthClipDraw` that
  occludes the figure's feet now occludes the shadow with them. Verified
  pixel-identical to the old shadow on open ground across ~29 captured frames (the
  render only differs behind a crest, the case the fix targets).
- `exitMorph` now zeros the morph-driven camera offsets (`camVert` / `camShX` /
  `camBob` / `camShakeAmp` / `camKickX` / `camKickY`), so exiting the morph while
  moving no longer freezes a small bob/shake offset on the figure view. (`updateMorph`,
  which recomputes them each frame, is skipped on foot; `resetMorphState` already
  zeroed the same set on a fresh surface.)

## Parked morph (2026-06-17, commit `d348867`)

Per Mac: the morph stays parked + visible where you step out instead of vanishing.
`renderMorph` previously early-returned to just the figure on foot. Now `exitMorph`
snapshots the exit spot (`parkX` / `parkY`) and a new `renderParkedMorph` re-blits the
morph's last-rendered sprite + cast shadow (frozen in `roverBuf` / `shadowBuf`) at that
spot each frame, projected through the live camera so it recedes + occludes with terrain
as the figure walks off. Surgical by design: no position decoupling (the figure still
drives `buggy.x/y`) and no running the ~1388-line morph block on foot. It replays the
rest blit the live render uses (`sq` = 0, no tilt / lift, `ZV` frozen at the exit form's
scale, `roverGroundH` for the ground), draws back-to-front against the figure by depth
(`parkY` vs `buggy.y`), with an off-screen cull. A static pose is correct for a parked
machine; the frozen sprite carries the exit form + heading. Harness-verified on LUNAR.

Mount (commit `38ddb61`): you walk back to the parked morph and climb in where it sits.
`enterMorph` gates on `Math.hypot(figure - park) <= MOUNT_RANGE` (18 world units, the
figure overlapping-to-touching the morph body; out of range the tap is a no-op so you
walk back) and re-takes the morph at its parked spot + heading (`parkHeading`, snapped on
exit) so the live morph matches the frozen parked sprite with no teleport-to-you and no
snap-rotate. The proximity gate also means no camera jump, since you are standing at the
morph when you enter.

## Audit + exit gate / mount cue (2026-06-17, commit `6e8a31a`)

Comprehensive static-analysis audit of the parked-morph + mount/dismount system passed:
`renderParkedMorph` replicates the live rest blit term-for-term, the frozen `roverBuf` /
`shadowBuf` are untouched on foot, `updateMorph` skips the arena trigger on foot, and the
full cycle is clean across all four biomes (12 suites green). Two surfaced edges fixed:

- Exit gate: `exitMorph` returns false unless the morph is grounded + settled
  (`!buggy.air && buggy.morphS <= 0.05 && Math.abs(buggy.morph - buggy.form) <= 0.02`),
  so stepping out mid-jump or mid-transformation (rover<->walker on the `morph` axis, or
  ground<->ship on the `morphS` axis) cannot freeze a non-rest pose in the parked sprite.
- Mount cue: `renderParkedMorph` draws a soft amber pulsing ground ring under the parked
  morph when the figure is within `MOUNT_RANGE`, so the enter action is legible (out of
  range the tap is a no-op). First-pass visual, tunable.

Edges left (Mac's call): parked-on-water uses the land blit (no bob / submerge); the
parked sprite + shadow shape are frozen at the exit sun (only the shadow alpha tracks the
live sun), so they can drift slightly over a long on-foot stint.

## Open decisions

The weapon (per-starfarer rifle / pistol roll), the no-mode-change-in-combat rule,
and the interim death are all settled above. Remaining:

- **Figure fidelity:** the simplified `figure.js` body (right colors, generic
  silhouette) vs investing in more faithful on-foot looks. Revisit at step 6.

## Deferred

- **Pick a starfarer before landing** (the pre-landing selection + the loadout
  that drives rifle / pistol). The on-foot mode is built first; the selection
  layers on.
- **Exposure on foot** (temperature bleed without the morph as shelter) is the
  [[Surface Survival]] / [[Starfarers]] gear-and-tolerance system, separate and
  later.

Related: [[Surface HUD]], [[Surface Integration Arc]], [[Ground Combat]],
[[Starfarers]], [[NPC Figures]], [[Surface Survival]].
