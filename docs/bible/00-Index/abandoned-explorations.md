# Abandoned explorations

Things tried and deliberately **not** built (will not be revisited as-is). Deferred
work stays in its originating system doc with a status flag instead.

See parent: [[Dashboard]].

## Descent cinematic: side-on flight + top-down fake composite

**What:** Two approaches to the orbit-to-surface descent before the one that
shipped. (1) A SIDE-ON descent: the morph profile flying down a synthetic sky with
parallax cloud layers and a side ground/ridge horizon (`drawWorld`, `drawCloudLayer`,
`drawGroundSide`, `drawRidge`, `drawMorph`, `drawMorphTrail` in the `descent-flight`
prototype). (2) A TOP-DOWN FAKE COMPOSITE: the real surface rendered once to an
offscreen buffer with hand-drawn clouds and a faked descending morph composited over
it (`drawTopMorph`, `drawCloudDeck`, a `surfBuf` static render).

**Why killed (2026-06-18):** Both faked a view the surface scene already produces.
Mac kept course-correcting toward "the atmosphere is a higher layer of the surface
scene": the surface is an oblique 2.5D projection that ALREADY flies the morpher in
ship form at altitude with the camera following it (height lifts toward the horizon),
so the descent is just that flight entered from a high drop, not a separate render.
The fakes could never match the real projection/camera, and `buggy` is module-internal
to `surfaceWorld` so the standalone prototype could not drive the real flight. The
shipped arrival lives IN `surfaceWorld` (see [[Surface Loop]], _Arrival_) and the
descent transition in [[Warp & Travel]]; the prototype was rewired to drive the real
arrival. The side-on and top-down draw functions above are now dead code in
`prototypes/descent-flight.js` (slated for removal).

## Star: solar flares (prominence loops) + binary system

**What:** Two cosmetic star detail features. (1) Animated prominence loops erupting
off the limb and arcing back to a footpoint, rolled per seed on erupt/peak/fade
lifecycles. (2) A cosmetic interacting binary (`renderBinary`): donor + dense
accretor with a mass-transfer stream and accretion disk. Both went through several
fidelity passes, the last rebuilding them from the body's own granulation + ramp +
density pipeline.

**Why killed (2026-05-30):** Even rebuilt from the surface plasma system, neither
held the pixel-art fidelity bar of the star body itself. Mac's call: remove both,
lock the star on its surface detail (granulation, sunspots, corona, crust, pulse).
Code removed from `star.js`, `binaryStar.js` + `binary-capture.mjs` deleted, editor
BINARY body removed. The surface flare-speck brightening (`FLARE_*` tuning) is part
of the locked surface and stays.

## Top-down 8-direction character sprite (detailed + featureless-blob)

**What:** An exploration toward an omnidirectional top-down character (Phantasy Star
Online / Draft of Darkness feel) to replace the side-on rig on the surface. Explored a
shallow vs steeper camera tilt; a slim, dark-outlined, moody "Draft of Darkness" detailed
sprite; and a featureless "slim pixel-blob" direction (a 12-option selection grid; Mac
picked the lanky silhouette + noisy treatment), mocked up across all 8 facings.

**Why killed (2026-06-07):** The rig (`crew-rig.mjs`) is strictly a side PROFILE
(single-eye face, planar arm IK, `scale(facing,1)` flip) - it cannot rotate, so true
8-direction means authoring ~4 bespoke new views (front / back / diagonals), each with its
own idle / walk / weapon poses. Mac pivoted to the **billboard** instead: movement goes
omnidirectional while the sprite stays side-on and flips L/R toward heading - zero new art,
reusing the whole existing rig. Shipped as the `movement-prototype` billboard + the
integrated movement tester in the starfarer editor. The 8-dir sprite is not being built.

## Temperate water: global swell, depth-faded rivers, surface-riding rover

**What:** Three approaches tried while building the TEMPERATE water system (see
[[Planet Surface Detailing Arc]]) and replaced, not to be revisited as-is.
(1) An animated GLOBAL sea level (`surfAt` = `WATER_LVL + SURF_AMP*sin(...)`) to make
water "move and recede" -- the whole plane breathed up/down. (2) Rivers kept watered by
FADING the carve DEPTH toward high ground, and (earlier) by gating the river on the
CONTINENTAL macro height. (3) The rover de-clipped over water by RIDING ON the surface
(its base referenced `WATER_LVL`, sat on top).

**Why killed (2026-06-09):** (1) Oscillating the global level flipped every shallow flat
map-wide between wet and dry each cycle -- "splotches of water randomly moving" (Mac).
Replaced by a SHORELINE-only foam wash: the water extent is static, only the foam band +
beach wash animate (`surfPhase`), so nothing far from shore moves. (2) The continental
gate killed nearly all rivers (continental is only low at the coast); the depth-fade left
a visible DRY BROWN TRENCH wherever the channel climbed above `WATER_LVL+RV_DEPTH`.
Replaced by a WIDTH-fade: full-depth cut, width pinched to zero exactly where the bed
would breach the surface, so the channel is always watered and just narrows to nothing.
(3) Riding on top read as "driving ON the water," which Mac rejected -- he wanted the
rover to interact with / be in the water. Replaced by buoyancy: it floats SUBMERGED to a
draft, hard-clipped at the waterline, with drag + spray + wake rings. All three live in
`surface-view.html`; commits `44b8494` (the global swell + surface-ride, both superseded)
and `85c0caf` (the replacements).

## Enemy workbench prototype (deleted 2026-06-12, Mac's call; name "Blight" retired with it)

`prototypes/blight.js` + `prototypes/blight-editor.html`: the parametric enemy workbench
(ten part families, nine telegraphed attacks, tiers, species slots, the combat arena).
Deleted completely at Mac's direction, and the faction name retired the same day.
LASTING YIELD: the shared combat law -- the extraction of surface-view's combat
constants/formulas into `src/space/combatCore.js` (holdsString, turnToward, stepInAdvance,
applyHit, spawnBolt, updateBolts, the hitstop table) with 19 contract tests -- survives as
live surface-view infrastructure.

## Procedural face-portrait engine (the from-scratch "limitless faces" grind)

**What:** A procedural engine that generates unique crew faces from math, chasing the
"limitless believable generations" goal. Two lineages. v4 (`prototypes/portrait.js`): a
relief face model with 8-axis per-side asymmetry, independent face-shape profiles,
age-scaled wrinkles, strand-ish hair, six beard styles, glasses, plus its own amber dot
screen. And a from-scratch rebuild this session: a sculpted anatomical depth field, a
macro-form blur for cavity AO, a key light with skin specular and layered skin, with
strand hair, a follicle beard and real eyes planned as later subsystems. Mac chose this
"option 4", the photoreal grind, over a deliberately stylized direction.

**Why killed (2026-06-16):** Every analytic-geometry pass, v4 and the new sculpt
iterations alike, read as a smooth CG mannequin far below the generated reference pool.
The references read as real because of photographic high-frequency detail (hair strands,
skin, beard texture) that pure procedural math does not reproduce; a smooth lit relief
plateaus at "clay dummy" no matter how it is lit or detailed. Decisive point: Mac noticed
the generated pool renders much better in-game (at slot size, under the halftone) than the
raw PNG smoothness suggested, and called it, "the portrait pool is the best method." The
generated-to-amber pool ([[Crew Portraits]]) is the shipped path. `prototypes/portrait.js`

- `prototypes/portrait-tuner.html` remain in-tree but shelved (deletable on request); all
  the rebuild work was scratch and never committed.

## Procedural runtime sound synthesis (the grim sound lab)

**What:** A from-scratch procedural audio direction — runtime-synthesised voices
in the `synth.js` idiom (oscillator / noise / biquad / envelope, no files): an
ambient bed (sub drone + dissonant pad + filtered-noise wind + sparse metallic
groans, with a live DANGER knob), a heavy weapon, a hull impact, a cold UI set,
and an alert, with a live spectrum scope. Built as a solo-tune lab
(`prototypes/sound-lab.html` + `sound-lab.js`).

**Why killed (2026-06-16):** Mac — "wrong vibe entirely." The procedural result
read as horror / dread, not the powerful cinematic weight the game wants.
Pivoted to AI-generated audio (ElevenLabs SFX) — see [[Sound]]. The lab files
stay in-tree (shelved). The bus sketch (master → sfx + ambient) and the iOS-safe
context pattern carry forward into the real engine.

**PARTIALLY REVERSED (2026-06-21):** procedural synthesis was killed _for the beds_,
but it later became the chosen tool _for combat SFX_. AI sound-generation was tried for
weapons and rejected ("pots and pans," weak at energy / sci-fi foley), so the combat
voices (greatsword plasma, heavybolt, enemy slam / death) were built as a fresh
runtime-procedural system (`combatAudio.js`) — a different idiom from the dread-y
`sound-lab.js`, tuned per-sound in standalone labs and locked with Mac. So: AI-generated
beds, procedural combat.

## Option B — every tier crossing as a discrete warp

**What:** Restructure the continuous-zoom GalaxyMap so galaxy<->universe becomes
a discrete warp (a separate universe view) like solar<->galaxy, so every tier
boundary plays the locked warp transition.

**Why killed (2026-06-17):** Mac — keep the current seamless zoom-out. The
galaxy->universe continuous zoom (the home galaxy shrinking to its universe
sprite) is worth keeping; the warp transition stays for the **discrete jumps**
only (solar<->galaxy + lateral core-cost jumps). See [[Warp & Travel]].

## Canyon dungeon carved into the surface height field

**What:** The first approach to deep-combat dungeons — a descending corridor/arena
gauntlet carved DOWN into the surface `elevAt` (a slot override: keypointed floor
depth + half-width + steep walls), prototyped in `surface-view.html`, so the
existing voxel renderer drew it with no new tech. The sun-shadow march
(`roverGroundH`) was made canyon-aware so the rover + cast shadows read the carved
floor instead of phantom flat ground.

**Why killed (2026-06-17):** It read as a **dark pit**, not a walled dungeon. A deep
carve sits in the surface renderer's sun-shadow AND its atmospheric depth-fade AND
elevation occlusion, so the interior goes dark _wherever_ it sits — fixing the
false-shadow, forcing noon, and reframing the morph inside an arena all left it
dark. The darkness was the signal that **combat doesn't belong on the surface**.
Replaced by separate **interior scenes** (own lighting, own camera, own dressing,
plus a perf win) → [[Interior Scenes Arc]]. The gauntlet _shape_ (corridor → arena
→ boss) and the combat-seal design carry over to the cavern interior; only the
carve-into-terrain delivery is abandoned. The carve code still sits in
`surface-view.html` (committed `da9bc4c`) pending Mac's call to revert it.

## Bending / re-lighting the surface renderer for the cavern interior

`prototypes/cavern-view.html` (committed `a20c671`). The first stab at the interior
_look_ tried to reuse the surface's voxel renderer directly — bend it into a cavern
and swap its lighting. It read **dark** anyway: the surface renderer's structure
(sun, sky tint, distance haze) fought the re-light the same way the carve did, one
layer up. Replaced by a **separate compact voxel renderer written from scratch**
(`prototypes/cavern-scene.html`, Mac-approved) that reuses only the depth-march
technique and carries its own cavern lighting (no sun/sky/haze). The bent-surface
file stays in-tree, unused → see the [[Interior Scenes Arc]] as-built notes.

## On-foot toggle button: figure / rover icons, door-arrow glyphs

**What:** An idle icon for the out-of-combat morph-toggle action button (the button
that swaps the morph for the on-foot figure and back). Tried, in order: amber
SILHOUETTES of the real sprites (the figure for step-out, the rover for climb-in,
`source-in` recolored, rendered at 2x to smooth the edges); a hand-drawn figure /
vehicle glyph pair; door + arrow LOG-IN / LOG-OUT glyphs (thin line, then a bold
filled version, on the standard account-icon convention); and a crafted
figure-through-a-hatch exit/enter sign in the weapon-icon silhouette style.

**Why killed (2026-06-17):** None held Mac's bar - the rover silhouette mushed at
button size and the glyphs read as generic stock logout icons. Mac's call: leave the
button BLANK out of combat (disc + rim only). Combat keeps the smash charge ring +
weapon icon; the toggle is discoverable by tap, not by an icon. All icon code
(`getToggleIcon`, the glyph helpers) removed from `surfaceWorld` / `surfaceHud`.

## Front-facing cave/canyon "mouth" rendered into the surface heightfield

**What:** A surface entrance to interiors as a front-facing dark opening cut into a
raised HILL or carved CANYON wall, rendered directly in the voxel surface heightfield.
Locked the treatment in a focused look-lab (`prototypes/cave-mouth.html`, Mac's tuning:
tod 0.85, MOUTH_W 40, MOUTH_H 27, HILL_H 35, WALL 10) -- a steep front rock face with a
defined arch receding to black, in both a freestanding-hill and a continuous-canyon-wall
host. Then ported into the surface renderer (`prototypes/surface-view.html`, debug-gated):
host shape added to elevAt + the inline column height, the opening as a darkness override
on the shaded rock, a per-mouth facing angle, and a readability fill.

**Why killed (2026-06-17):** Too much machinery for an entrance, and it fought the real
renderer. A single-height field can't carve a true overhang/tunnel (the opening is only a
shaded recession); the renderer crushes steep faces angled away from the sun to black (so
the mouth only reads facing the afternoon sun, needing a fill); and the host's rock never
matched the surrounding ground texture. Mac's call: drop it. The entrance becomes a
**recolored variant of the existing surface combat ring** (`encounterZones.js` zones,
already placed/drawn/triggered in `surfaceWorld.js`) -- drive into the differently-coloured
ring to drop into the interior. Lab deleted; the surface-view port reverted. The interior
itself (the dungeon you enter) is the live focus -- see [[Interior Scenes Arc]].

## Lensed starfield arcing around the galaxy-map black hole

**What:** Galaxy Redesign Arc Piece 2 -- a faint background starfield gravitationally lensed around
the galaxy-map core void, so stars near the black hole bend outward onto an Einstein-ring arc just
outside the photon ring (the in-system look, via the committed `lensBackgroundPoint`). Built in
`galaxyMap` (`_drawCoreLensedStars`: a seeded star field around the core, each point run through
`lensBackgroundPoint`, drawn under the diskless field).

**Why killed (2026-06-18):** Tried twice and neither read. Normal blend: the lensed stars are
darker than the bright bulge they sit over, so they render as dark specks (noise), not stars.
Additive blend (`globalCompositeOperation = 'lighter'`): fixes the dark specks (stars only add
light) but the arc is too subtle to read -- it looks like a faint star sprinkle over the inner
galaxy, not stars bending around the void. The root problem is structural: the carved dark region
around the void is small and the bright bulge sits exactly where the Einstein ring would form, so
there is no dark field for the arc to read against -- the same wall an earlier in-map lensing
exploration hit. Reverted (`git checkout galaxyMap.js`); the diskless core is cleaner without it.
Mac's call after seeing the core: the carve + diskless core nails black-hole-first, so the
redesign's active work moved to the universe-sprite clarity pass. See [[Galaxy Redesign Arc]].

## Nebula scatter field

The first [[Nebula Field Arc]] approach built the map-background nebula as a worldspace SCATTER of
localized clouds (cell grid + jitter, each cloud its own seed / palette / size; an archetype-pool
shader with row-chunked baking in `prototypes/nebula-field.html`, shipped into `galaxyRender.js` via
`nebulaField.js` `sampleNebula`). The universe-scale scatter look was even tuned + locked. Killed by
Mac on sight in the galaxy view: it reads as **disconnected clumps**, because every cloud fades to
nothing at its own edge, so they never cohere into a single nebula no matter how dense the scatter or
how big the clouds. Structural, not a tuning miss. Replaced by ONE continuous flow-warped field
(`prototypes/nebula-flow.html`) where cohesion comes from a curl-noise flow + a low-freq envelope; the
scatter game path is removed at integration. See [[Nebula Field Arc]].
