# On-Foot Starfarer Arc

Exit the morph and become the piloted starfarer on foot: a fragile, one-hit-kill
figure that drives, auto-shoots, and can dive back into the morph at any time. In
the future you pick the starfarer to pilot before landing; this arc builds the
on-foot mode itself.

## Locked direction (Mac)

- **The model is the NPC-editor figure** (`src/ui/figure.js`), NOT the deleted
  on-foot surfaceScene and NOT the crew-rig. It is a true 3D voxel humanoid that
  renders at any heading through `renderRoverSprite` (the surface's own renderer).
- **Weapons come from the figure's pose layers**, not `src/starfarer/weapons.js`
  (DEPRECATED). On foot the weapon is the editor's `shoot` (two-handed rifle) or
  `pistol` (handgun) pose, nothing else. Default to one fixed weapon (rifle) for
  now; loadout-driven rifle / pistol selection arrives with pick-a-starfarer.
- **Combat is auto-shoot, same as the morph.** The figure fires automatically
  when an enemy comes into range, mirroring the morph's auto-combo trigger. No
  tap-to-fire.
- **No smash on foot.** The action button keeps its combat ring as a state read,
  but there is no smash ability behind it on foot.
- **One-hit-kill.** Any enemy hit drops the starfarer. With the morph you have an
  HP buffer; on foot you spend real risk. This aligns with the [[Starfarers]]
  permadeath spine (the death roll / blood marks), though that system is specced,
  not yet coded, so the death consequence starts as an interim.
- **Exit any time.** You can leave the morph, or dive back in, whenever,
  including mid-combat. Leaving the morph is the action button's out-of-combat
  job; leaving the PLANET (extraction) is a separate worldspace thing.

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

1. **Driver study + figure on the ground (static).** Read `figure-anim.js` and
   how `npc-editor.html` wires the poses. Then slot `buildFigure` into
   `surfaceWorld` as a new actor and render it through `renderRoverSprite` at a
   fixed surface spot + heading. Goal: the figure stands on the terrain, reads at
   the surface scale, lit by the same sun.
2. **Mode + exit / enter.** A morph-vs-foot state. The action button (out of
   combat) exits the morph: spawn the figure at the morph's position, park the
   morph there. Tapping again on foot dives back into the morph. Available any
   time.
3. **Drive the figure.** Joystick to `mov` / `phase` gait + heading, mirroring the
   morph driver (deadzone, run when pushed). The figure walks / runs and faces its
   travel.
4. **Auto-shoot combat.** When an enemy enters range the figure auto-fires the
   `shoot` (rifle) pose: projectiles + hit detection (its ranged attack), reusing
   the wave + the combat-state read. The combat ring shows; no smash.
5. **One-hit-kill + death.** Any enemy hit drops the figure (`dead` pose) and ends
   the on-foot life. Interim consequence until the [[Starfarers]] death roll
   exists (a down + back-in-morph, or a simple respawn). Diving back into the
   morph is the safety.
6. **Wear the starfarer.** Map a starfarer's palette onto `figure.js` so the
   on-foot body shows that pilot's colors. Can start from the generic look and
   layer this in.

## Open decisions (settle in-flight, do not invent past)

- **Weapon default:** rifle fixed for now; rifle-vs-pistol by loadout lands with
  pick-a-starfarer. Confirm rifle is the right default.
- **Action button across states:** morph + combat = smash (current); morph + no
  combat = exit-suit; on foot = enter-morph (no smash). Exiting DURING
  morph-combat (where the button is smash) needs a small decision: a separate
  gesture, or the rule that you re-enter only out of combat.
- **Death stakes:** the interim on-foot death (step 5) vs wiring the full
  permadeath roll when [[Starfarers]] lands.
- **Figure fidelity:** the simplified `figure.js` body (right colors, generic
  silhouette) vs investing in more faithful on-foot looks.

## Deferred

- **Pick a starfarer before landing** (the pre-landing selection + the loadout
  that drives rifle / pistol). The on-foot mode is built first; the selection
  layers on.
- **Exposure on foot** (temperature bleed without the morph as shelter) is the
  [[Surface Survival]] / [[Starfarers]] gear-and-tolerance system, separate and
  later.

Related: [[Surface HUD]], [[Surface Integration Arc]], [[Ground Combat]],
[[Starfarers]], [[NPC Figures]], [[Surface Survival]].
