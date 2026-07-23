# NPC Figures (Stargrim)

**Status:** IN-RUNTIME (model + poses), PROTOTYPE (scenes). Started 2026-06-13. An
**omnidirectional voxel character figure** — a small soldier built from the morph's
box/face geometry and rendered through the same `renderRoverSprite` path as the
buggy/mech/ship. It is a **pose + animation + interaction** system (a library of
poses, a transition controller, two-figure scenes) with a single consolidated
editor. The MODEL is live: `buildFigure` is drawn by the surface
(`surfaceWorld.js`), the cavern player and foes (`cavernPlayer.js`,
`foeFigures.js`) and the ship's crew (`vesselCrew.js`). The two-figure SCENES and
the CARRY assignment remain editor-only.

This is **distinct from the crew rig** (the side-profile billboard in `src/sprite/`
that the [[Starfarers]] data layer drives). The crew rig is strictly side-on — a
top-down 8-direction sprite was explored there and abandoned (see
[[abandoned-explorations]]). The figure here is the **voxel** answer to the same
need: a character that reads from any angle because it is real geometry rotated
in the renderer, not painted frames. ~~Whether it becomes the in-game character renderer (player + NPCs) or stays an
NPC-only layer is **OPEN**.~~ **ANSWERED 2026-07-23: it is the in-game character
renderer.** It is the player on foot on the surface, the player in the cavern, the
ship crew (amber-tinted through `crtMorphSprite`), and now **every dungeon foe** --
Mac: *"replace the current enemy types in the dungeons with our NPC characters."*
Archetype identity is rebuilt on palette, silhouette (`tall`/`legT`/`hipW`) and pose
in `src/dungeon/foeFigures.js`; `figure.js` itself needed no change, because
`vesselCrew` had already proved the palette is a free parameter. The baked voxlight
billboards it replaces are parked, not deleted -- `public/foes/` is untouched and
`loadFoeAtlas` is ledgered in `knownDead`.

Files: `src/ui/figure.js` (the model + poses -- MOVED from `prototypes/`), `prototypes/figure-anim.js`
(the transition controller), `prototypes/figure-interact.js` (two-figure scenes),
`prototypes/npc-editor.html` (the editor). Renderer shared from
`src/morph/rover.js` (`renderRoverSprite`). Harness
`test-harness/tests/figure.test.mjs` (27). Before/after galleries under
`public/visual-changes/figure/`.

---

## The model — pose layers (`figure.js`)

`buildFigure(P, opt)` returns a flat list of faces (each a 4-point quad + unit
normal + `[r,g,b]`), which `renderRoverSprite` paints. Exports alongside it:
`figurePalette(opt)`, `FIGURE_H = 16.05`, `figureGait`, `figureStrikePhase`,
`PUNCH_RATE = 1.4`, `IMPACT_PH = 0.3`.

**Every animation is an independent weighted pose layer.** Each is a single
`opt.<name>` clamped to `0..1`, **defaulting to 0**, and contributes either as an
additive term or as a sequential blend on a shared pose variable
(`theta = theta + (target - theta) * weight`). Layers compose: a dragged figure
that is also struggling keeps its leg-kick (`dragged` scaled by `1 - struggle`);
the execution victim is `kneel + beg` at once. Nothing is a fixed frame.

**Proportion dials** reshape the body without touching choreography:
`tall / shoulderW / chestD / armT / legT / hipW / headS`. The palette has a
`flatBlack` mode that collapses every tone to one ink (silhouette read).

**Geometry notes that constrain pose authoring:**

- `z(v) = v * tall` is **linear** (default `tall = 1`), so vertical placement can
  be computed exactly rather than dialed by eye.
- Legs are IK'd hip→foot (`ikYZ`, thigh `l1` = shin `l2` = `3.42 * legT`); the
  knee bends **forward** (`+y`). Standing hip sits at `z(7.2)`, foot on the ground
  at `z(0.72)`; the boot block extends a hair below that (its sole is the ground
  contact). `legX = 0.92 * hipW`.
- A pose that moves the legs overrides the **foot** position; the knee follows
  from the IK. (Worked example: **kneel** — see below.)

**Post-build transforms** apply after the limbs are placed: a **waist hinge**
(`lean`, exposed as `opt.lean` for scenes), a **collapse buckle** (knees give
mid-fall), **tip-to-ground** (`tipAng = max(lay, knockdown, dead, dragged) * 1.52`
lies the whole figure flat), and **smoosh** (crush flat). Breath/idle-life is
`life = 1 - max(knockdown, dead, dragged, smoosh)` — a downed figure does not
breathe.

### The gait (`figureGait`)

Returns the two foot positions for a given `mov` (0..1) and `phase`. The planted
foot sweeps straight **back at constant speed** (no skate — the harness asserts
the backsweep is linear), the swing foot lifts on a `sin` arc, the legs run 180°
out of phase, and `mov = 0` returns feet together on the ground (a clean idle).
Stride and lift scale up for run/frantic: `stride = 1 + 0.6*run + 0.28*frantic`.

---

## The pose vocabulary

**Solo poses** (selectable in the editor, driven by the animator):

| Group | Poses |
| --- | --- |
| Move | `walk` (`mov`+`phase`), `run`, `frantic` |
| Rest | `sit`, `lay` |
| Work | `fixing`, `cooking`, `tinker` (console) |
| Combat | `shoot` (rifle), `pistol` (handgun), `slash` (melee blade), `struggle` |
| React | `kneel`, `beg` |
| Downed | `knockdown`, `dead`, `smoosh` |

- **run / frantic** ride the gait at a faster cadence (run ≈ 2.5× walk, frantic
  ≈ 3×). Run leans into the sprint with a bent-elbow arm pump; frantic throws the
  arms up **over the head**, waving fast and asymmetrically, lurching off-balance.
- **shoot** draws a two-handed **rifle** through the hands and recoils on each
  shot (the muzzle climbs, the arms jerk back). **pistol** is a two-handed
  **handgun** aim with a short gun silhouette drawn at the hands.
- **slash** swings a two-handed **melee blade**. `figureSlashPhase(t)` is the
  swing's single source of truth (mirroring `figureStrikePhase` for the unarmed
  punch, so a defender's flinch can be synced to the exact impact). The cycle is
  SHAPED, not sinusoidal, because a heavy weapon is not a jab: a slow WIND-UP up
  and back over the shoulder, an accelerating STRIKE (quadratic — the shortest
  beat), then RECOVERY to guard. The arms track the blade's pitch so the shoulders
  carry the swing rather than the weapon sliding in static hands. The follow-through
  stops just past horizontal: the first cut drove the tip to z = -3.4, straight
  through the floor.
- **WEAPONS ARE A MODIFIER, NOT A POSE.** A weapon is carried THROUGH whatever you
  are doing, so `blade` / `pistol` / `rifle` ramp on their own channel in the
  animator (`setWeapon`) and layer over any pose. Pose states are mutually
  exclusive, so while weapons were states there was no way to see one carried at a
  sprint — and `rifle` was not in the pose list at all. The editor has a
  NONE/BLADE/PISTOL/RIFLE selector.
- **SPRINTING ARMED drops the weapon to a low carry.** Nobody sprints with a weapon
  levelled: at a run the rifle's barrel pitches to -0.62 rad (butt up, muzzle down),
  the pistol's muzzle swings from level to pointed at the ground, and the blade's
  point trails at the hip. Aiming overrides it — `shoot` keeps the rifle in the
  shoulder at a dead run, and a `slash` cancels the blade's carry. This is live in
  the cavern, where the player passes `run`, `rifle` and `shoot` together. The rifle
  needed real geometry work for it: it had been drawn as a strictly HORIZONTAL line
  through the hands and could not point anywhere.
- **kneel** drops the hips and folds the shins flat back so the figure is down on
  both knees (the knee on the floor, thigh near-vertical). **beg** raises both
  hands forward, pleading, trembling slightly.
- **knockdown / dead / lay** tip the figure flat; **smoosh** crushes it to a stub.

**Interaction-only poses** (scene-fed, not solo states): `guard`, `punch`, `hit`,
`dragging`, `dragged`, `handshake`, `talk`, `argue`, `hug`/`hugHigh`, and
`recoil` (a transient muzzle-kick spike the execution scene feeds on the shot).

---

## The animator (`figure-anim.js`)

`createFigureAnimator(opt)` is an **interruption-safe, through-idle** transition
controller: switching pose A→B winds A down and ramps B up, routing through the
neutral stand so there is never a broken in-between. `FIGURE_STATES` (the 16 solo
poses above) drives the editor. A `CYCLIC` set (walk, run, frantic, struggle,
fixing, cooking, shoot, pistol, kneel, beg, sit, lay, tinker, idle) keeps a
subtle idle-life once settled; the end-states (`knockdown`, `dead`, `smoosh`) sit
still. A `DOWNED` set (`lay`, `knockdown`, `dead`) eases **in** slower — a
collapse has weight. `gaitRate = 5.4` rad/s; the gait phase advances while any
locomotion weight is up, faster for run/frantic. `opts()` returns smoothstepped
weights for `buildFigure`; the API is `setState` / `toggle` / `update(dt)` /
`opts()` / `isSettled()` / `setTransition`.

---

## Two-figure scenes (`figure-interact.js`)

`INTERACTIONS` is a registry of named scenes; each `frame(t, cfg)` returns, per
participant, `{ role, opts, x, heading }`, and `placeParticipant` positions them.

**Heading convention (critical):** `heading = -π/2` faces **+x** (right);
`heading = +π/2` faces **-x** (left). For two figures to face each other, the one
at **+x** faces -x (`+π/2`) and the one at **-x** faces +x (`-π/2`). (Getting this
backwards puts them back-to-back — the bug caught + fixed in `execute`.)

The scenes (grouped as in the editor):

- **Combat** — `melee` (guard / punch / hit trade), `execute` (the execution
  below).
- **Care** — `drag` (a limp body hauled by the ankles, rescue), `dragResist` (the
  captive thrashes — `dragged` + `struggle` — while hauled).
- **Social** — `greet` (handshake), `converse` (talk), `argue` (argue + jabs),
  `embrace` (hug).

**`execute`** is the worked example of a sequenced (non-cyclic) scene. On a ~6s
loop: the shooter stands over a kneeling, begging victim and **fires** (a `recoil`
spike kicks the muzzle up) → the victim **slumps** from `kneel + beg` to `dead`
and topples → a held beat → repeat. The shooter is `pistol` at `x:+gap/2`
facing -x; the victim is `kneel/beg → dead` at `x:-gap/2` facing +x; the gap is
tuned so the two read as separate figures rather than overlapping at point-blank.

---

## The editor (`npc-editor.html`)

The **single consolidated home** for posing, scenes, and the carry interaction —
it folded in three retired prototypes: `figure-tuner.html` → **SOLO**,
`figure-duo.html` → **SCENE**, `station-drag.html` → **CARRY** (all three files +
their vite entries removed; `npcEditor` is the only figure vite input).

Two live-tuning panels sit alongside the modes:

- **RUN GAIT sliders** — the sprint's feel was seven constants buried in the pose
  code (cadence / stride / kneeLift / lean / bob / sway / chin). They now live in an
  exported `RUN_GAIT` object the editor drives live, with RESET and COPY VALUES to
  lift the numbers back into source. The extraction was proven behaviour-preserving
  before it shipped: 149,040 vertex components compared against the pre-change
  build across the run/phase/mov space, max deviation 0. Mac then retuned by eye to
  stride 1.3 / kneeLift 2.55 / cadence 2.05 / lean 0.24 / bob 1.6 / sway 0.32 /
  chin -0.5, and those are the defaults in source. Idle and walk cannot drift with
  them: every term is multiplied by the `run` weight.
- **WEAPON selector** — NONE / BLADE / PISTOL / RIFLE, the modifier channel
  described above. Its first cut put all seven gait sliders in one `.sliderrow`,
  which is `display:flex`, so they laid out side by side and ran off the screen;
  the panel is a stacked two-column grid now.

**Retired:** `walk-cycle-studio.html` (frame-by-frame authoring for the deprecated
crew rig) was deleted 2026-07-23 as old — file, vite entry and README row. It
imported nothing, so nothing was orphaned.

Three modes via a segmented control:

- **SOLO** — single-figure pose editor; every `FIGURE_STATES` pose via the
  animator; drag rotates the figure's heading.
- **SCENE** — two-figure scenes; drag orbits the camera; scenes tapped directly.
- **CARRY** — **tap-and-drag pickup**: grab a figure by the head and it lifts and
  follows the pointer, **struggling** (joints thrash, ramping while held) and
  **swaying** (tilts with the drag, springs back upright when still — carried, not
  ragdolling). Dropping it on a **station** slot (REACTOR / GYM / GALLEY) assigns
  it there. The intent is **Fallout-Shelter-style work assignment** — drop a
  character into a room to put them to work. (Earlier ragdoll + dangling-marionette
  models were both rejected in favour of this carried-upright-and-sway model.)

The category strip is **data-driven** (`POSE_GROUPS` / `SCENE_GROUPS`): any
`FIGURE_STATES` or `INTERACTIONS` key not placed in a group auto-appears in a
"More" tab, so the editor can never silently drop a pose. Stage/render controls
(palette, background, zoom, sun, spin, floor, and the **PIXELIZE** slider) live
behind a gear drawer; the context slider (TRANSITION in solo / RATE in scene) is
always visible. Mobile-first (44px targets, safe-area insets).

**Render resolution:** the figure renders at `scale/5` and is upscaled
nearest-neighbour **5×** (PIXELIZE 5×) — the standard chunky-voxel look for the
character sprite.

---

## Tests + workflow

`test-harness/tests/figure.test.mjs` (27 assertions): face structure (every face
a 4-pt quad + unit normal + `[r,g,b]`), the vertical band (feet on the ground,
crown at `FIGURE_H`), idle left/right symmetry, palette slots + `flatBlack`, the
gait (linear backsweep, swing lift, out-of-phase, clean idle), **every pose in
the vocabulary** (valid quads + finite coords + sane face count + feet on the
floor across several phases), and the scene compositions (kneel+beg, pistol+gun,
dragged+struggle). Run before every figure commit. The model adds no geometry for
a pure pose (idle and the pose-only states all build to 138 faces); tool/weapon
poses add their prop (pistol +12, rifle +30).

New visual-treatment commits ship a before/after gallery under
`public/visual-changes/figure/<feature>/` (Playwright capture + PIL pairs);
rollout/bugfix commits do not need one.

---

## Status + open work

- **Built:** the model + full pose vocabulary, the animator, the eight scenes,
  the consolidated editor (SOLO / SCENE / CARRY), the harness. Verified by eye in
  the editor; galleries shipped.
- **Open:** wire `createFigureAnimator` + the figures into the **runtime** (the
  surface/hub characters) — they are editor-only today. The relationship to the
  [[Starfarers]] crew rig (which renderer the in-game character uses, and whether
  the figure carries the starfarer appearance/equipment) is **unresolved** and
  ties into the Starfarers "appearance is not persisted" gap. The CARRY
  station-assignment is an interaction sketch, not a game system yet.

## Foe gait + pose dials (2026-07-23, UNLOCKED)

- **Stride is mechanical, not a dial.** `FOE_U_PER_RAD` in `cavernBodies` is the
  player's own world-units-per-gait-radian, and the foe phase advances on distance
  covered, so a foot plants instead of skating at any speed. Gated. Changing it
  desyncs foes from the player and should not be a look decision.
- **The palette was rebuilt after the FIRST PLAYTEST, 2026-07-23.** The first cut
  tinted the player's swatches toward each kind's hue, normalising the hue to the
  swatch's luminance. Rendered, it produced grey: a husk body measured `(96,94,90)`
  and a flicker `(97,98,100)`, and across all six kinds the closest pair of suits
  sat **3 apart out of 441**. The suit is built AT a target luminance FROM the hue
  now, shading rebuilt as ratios beneath it -- closest pair 19, rendered separation
  4 -> 38. `SUIT_L` / `NEUTRAL_MIX` / `DARK_STEP` / `BOOT_STEP` are the dials.
  Gallery: `public/visual-changes/foe-figures/`. **Husk and idol remain the closest
  pair**, which is inherent in amber against pale gold rather than in the maths.
- **`run: 0.55` while walking IS a dial** (`foeFigures.foePose`). It blends the run
  pose -- longer reach, higher knee, more forward lean -- into a chasing foe, so the
  roster reads as advancing rather than strolling. Mac's eye owns it; it has never
  been seen rendered.
