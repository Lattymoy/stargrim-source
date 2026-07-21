# Sound (Stargrim)

**Status:** DESIGN — **direction LOCKED** (AI-generated, grim + cinematic). The
first event-mapped **palette is generated + deployed for audition**; Mac's
per-sound keep/kill/re-prompt pass is **IN PROGRESS, PAUSED 2026-06-16** (to
return to the warp/transition work). The **playback / mixer engine is OPEN** -- but its
**first slice is built**: the SPACE ambient bed now plays live in-game
(`src/audio/ambience.js`, wired 2026-06-17). Started 2026-06-16.

How the game sounds, and how sounds get made. The game shipped with **no audio
files** — only `src/starfarer/synth.js`, a small procedural combat-SFX set then wired
into `weapons.js`. **That wiring is gone:** `weapons.js` was removed (deprecated,
zero refs -- `fa027ea` / `36029c0`) and the old `synth.js` is shelved in-tree, imported by
nothing. Combat audio was later **rebuilt from scratch** as a fresh runtime-procedural
system (`src/audio/combatAudio.js`, wired into `surfaceWorld.js`); it now fires real weapon

- enemy sounds (see the Combat sound design section). This doc is the plan that replaced
  that ad-hoc state with a real, deliberate sound bed.

> Labels: **AS-BUILT** = shipped in code. **LOCKED** = settled with Mac.
> **PROPOSED** = drafted, change freely. **OPEN** = unresolved, do not invent past it.

---

## Direction (LOCKED)

**Grim + cinematic + weighty.** Not peppy, not horror-dread. The METHOD splits by
layer. The **beds + ambience** are **AI-generated** from text prompts (ElevenLabs SFX),
not synthesised at runtime -- an early all-procedural pass at the beds read as
horror/dread and was **abandoned** (the dread-y `synth.js`, see [[abandoned-explorations]]).
The **combat SFX**, by contrast, are runtime **PROCEDURAL synthesis** (`combatAudio.js`,
tuned per-sound in standalone labs): AI sound-generation was tried for weapons and
**rejected** -- it came out as "pots and pans," weak at the energy / sci-fi foley the
weapons want -- whereas a fresh procedural synth nails plasma blades, energy bolts, and
mechanical enemies and runs cheap polyphonically. So: **AI-generated beds, procedural
combat voices.** (This is an evolution of the original "AI-generated, not synthesised at
runtime" call; the abandoned procedural pass was the dread-y bed attempt, distinct from the
combat synths that later landed and were locked with Mac.)

A third layer joined later: **procedural MUSIC** (`ambience.js`, `startMusic` / `stopMusic`)
-- a generative breathing layer on **planet surfaces only**. Unlike the continuous AI beds it
fades in, holds a phrase, fades out, then goes silent for a gap before the next, so a world is
never wall-to-wall music. Synthesised (each visit rolls a key + mode + chord progression, voiced as a chord pad + sub + a modal melody), not a file. Space keeps its continuous beds untouched; on planets this is additive,
riding over the per-biome bed. So the full split: **AI beds + procedural combat + a procedural
music layer.**

The prompt language that landed: cinematic, deep, sub-bass, heavy, metallic,
ominous, sci-fi — leaning into **weight and awe**, since "powerful" was the gap
the first (dread-y) attempt missed.

---

## Generation pipeline (AS-BUILT, this is how sounds are made)

ElevenLabs **Sound Effects** API (text-to-effect):

- `POST https://api.elevenlabs.io/v1/sound-generation`, header `xi-api-key`
  (key **on file**, not stored here), `Content-Type: application/json`.
- Body: `{ text, duration_seconds (0.5–30), prompt_influence (0–1, default 0.5),
loop (default false) }`. Returns `audio/mpeg` (mp3 44.1kHz 128k by default).
- Charged **per second of audio** — keep one-shots short, beds ~20s, watch spend.
- `prompt_influence` low (~0.35) for atmospheric beds (more creative freedom),
  higher (~0.5–0.55) for literal one-shot cues.
- **Always verify generated files are non-silent** (`ffmpeg volumedetect`;
  silence reads ~−91 dB) + correct duration before shipping.

Assets live in **`public/audio/signature/`**. The audition prototype **was**
`prototypes/ai-sound-lab.html` (vite entry `aiSoundLab`): it played the palette
grouped by event category, beds loop-toggle, one-shots tap-to-play, each row
labelled with its in-game moment — an **audition surface only**, no fades, ducking
or variation, so sounds were heard rawer there than in-game. It was deleted with
the other four audition pages in `6ec50bf` (see the retirement note below) and is
no longer registered in vite; the description is kept for the method, not as a
surface you can open.

---

## The sound-event taxonomy (the spec for what the game needs)

Grounded in the canonical loop ([[Surface Loop]]: land → mine + loot → survive →
extract) and the object verbs ([[Universe Objects]]: land, scavenge, mine, dock,
fight, recruit, refuel, investigate). Every sound has a real moment:

- **Atmosphere (beds, loop):** SPACE (between stars) · SURFACE (per landed biome:
  lunar / barren / ice / scorched / verdant) · INTERIOR (caverns & derelict hulls)
  · GAS (gas-giant flight-dive, see [[Gas Giant Arc]]).
- **Surface loop:** LAND (touchdown) · **MORPH SHIFT** (rover/chassis/starship
  transform — the _signature_ sound) · MINE (working a node) · **OPEN CONTAINER**
  (downed morphs / chests / caches — loot is container-based; the item pickup
  itself reuses UI sounds, no dedicated acquire sound) · TAKEOFF (extract with
  the haul).
- **Combat:** WEAPON (you fire) · HIT (your shot connects) · TAKE DAMAGE (your
  hull / you, hit) · ENEMY DOWN (a foe destroyed).
- **Space / vessel:** WARP (FTL jump — **LOCKED 2026-06-17**: three AI sounds
  wired in-game (the `warpTransition` module, used by the warp + descent + ascent
  transitions), buildup `warp-charge` + jump `warp` + arrival
  `warp-arrival`; see [[Warp & Travel]]) · DOCK (orbit / station latch).
- **Threat:** DANGER SWELL (rising under `galaxyDanger`, see [[Morph Design]]) ·
  ALERT (hazard / combat alarm) · CRITICAL (low health, dire).
- **UI / cockpit:** TICK (navigate) · CONFIRM (accept) · DENY (blocked) · PANEL
  (cockpit menu opens) · NOTIFY (discovery / log).
- **Run:** DEATH (run ends — death or ship lost) · RECRUIT (a starfarer joins).

**Held back on purpose:** the continuous **engine / traverse loops** (buggy
drive, mech step, ship hover) — they want the morph movement feel locked first,
then layered.

---

## Playback / mixer engine (bed + movement layers AS-BUILT + wired; the combat mixer is AS-BUILT too -- `combatAudio.js`; the core UI audio is AS-BUILT too -- `uiAudio.js`; only the broader event/moment one-shot palette stays PROPOSED. The dated entries below are the historical audit changelog -- read the Combat sound design section for current combat-audio status.)

**Built so far (2026-06-17, `9971dbc`):** the ambient-bed layer. `src/audio/ambience.js`
owns a looping-bed player (its own `AudioContext` + master gain, the warpTransition idiom).
`Runtime.goto` calls `onScene(key)` on every scene swap, which plays / crossfades the bed
mapped to that scene (`SCENE_BED`: flight + map -> `bed-cinematic`, the SPACE bed; other
scenes fade it out). flight <-> map share the bed so it never restarts crossing them. The
bed fades in (1.5s) / out (1.0s), is `BASE_URL`-resolved, and the canvas pointerdown calls
`resumeAmbience()` so iOS unlocks the context. Tunable consts: `BED_GAIN`, `FADE_IN`,
`FADE_OUT`. Still open below: the rest of the engine (sfx voices, danger swell, the bus
structure, anti-repetition) layers onto this; the surface / interior beds wire in the same
way once their scenes want them.

**Audit (2026-06-17, of `9971dbc`).** Integration verified sound: `onScene` fires on every
scene swap (the single `goto` path; the frame loop dispatches each queued `pendingTransition`
through `goto`), so warp / descent / land / takeoff all update the bed at the swap moment and
flight <-> map keep it running (no restart). The `startBed` race guards hold (a stale async
load bails on `_wanted`; a double-start bails on "already sounding"). Missing or unreadable
files fail silent (no crash). All three beds are valid 20s loops (`bed-cinematic` -11 dB,
`bed-surface` -17 dB, `bed-derelict` -26 dB). Open findings (candidates, not yet actioned):

- **Gain cleanup (minor leak).** ~~`fadeOutCurrent` left the faded bed's gain connected to
  `_master` after the source stopped, so a dead gain lingered per transition.~~ **Fixed
  (`b585c4a`):** `src.onended` disconnects the gain on source end (handler attached before the
  stop). Verified in node (each fade-out stops the source and disconnects its gain).
- **Uneven bed levels.** The three beds differ by ~15 dB mean, so a single `BED_GAIN` plays
  them at different loudness. Per-bed gain trim (or file normalize) needed when surface /
  interior wire in. No effect now (only SPACE is wired).
- **Two AudioContexts.** Warp and ambience each own a context. Fine at this scale, but the
  mixer should unify them (one context + master / sfx / ambient buses) so the bed can duck
  under the warp -- it currently plays through at constant level (the warp's own sounds
  dominate, acceptable for the slice).
- **Context unlock.** Only the canvas pointerdown resumes the context. Not triggerable in
  practice (the player taps the canvas -- the HUD is canvas-drawn -- before reaching the
  map's DOM-only buttons), but a document-level resume would be belt-and-suspenders.
- **Tuning + tests.** `BED_GAIN` 0.5 and the fades are blind defaults pending Mac's ear on
  the deploy; the scene -> bed decision tree has no harness test yet (a node sim exists).

**Tuning pass (2026-06-17, `2828697`).** Mac on the deploy: bed too loud + a slight crackle.

- **Level:** `BED_GAIN` 0.5 -> 0.3.
- **Crackle:** `bed-cinematic` looped with a ~2% FS discontinuity at the seam (770/32767 on the
  right channel) -> a tick every 20s. Fixed with a 200ms equal-power wrap-around crossfade (the
  end flows into the start; seam jump now 0.27% FS, inaudible), re-exported at 320k (transparent).
  19.8s loop, level unchanged. Old 128k take is in git history.
- If a _continuous_ crackle remains after this, the cause is the source 128k mp3 compression on
  the ambience texture (not the seam); the fix there is regenerating the bed at higher fidelity
  (a fresh take). Pending Mac's ear.

**Full audio audit (2026-06-18).** As-built map of every audio path: in-game audio is exactly
TWO live paths -- (1) the ambience bed (`ambience.js`: `bed-cinematic` on flight + map, iOS-safe,
its own context) and (2) the warp module (`warpTransition.js`: `warp` + `warp-charge` +
`warp-arrival`, wired live via the warp / descent / ascent transitions, its own context). Findings:

- **Combat is silent.** `synth.js` (the procedural combat voices) is imported by nothing -- the
  `weapons.js` that drove it was removed (`fa027ea` / `36029c0`) and `combatCore.js` is pure logic
  with no audio. The generated combat samples (`weapon` / `hit` / `impact` / `enemy-down`) are not
  wired either, so weapons currently fire no sound. (Reconciled the intro + Open list, which still
  framed `synth.js` as live legacy audio.)
- **24 of 28 palette files are unwired** (only `bed-cinematic` + the 3 warp sounds play). The other
  two beds (`bed-surface` / `bed-derelict`), every UI / combat / threat one-shot, MORPH, and the
  open-a/b/c takes all await the mixer engine -- the paused-arc state, not a regression.
- **Two AudioContexts** (ambience + warp), no shared bus -- as already flagged above; the mixer
  should unify them so the bed can duck.
- **Assets are clean:** all 28 files map onto the taxonomy (no orphans, no missing-file references).
- **Both audition pages deploy** (`sound-lab` = the shelved _procedural_ lab, all oscillators;
  `ai-sound-lab` = the file palette). `synth.js` stays shelved in-tree per [[abandoned-explorations]].

**SPACE bed -> evolving set (2026-06-18, deployed).** Mac liked all five space-bed candidates, so the
SPACE bed is no longer one loop: `ambience.js` now plays the set `bed-space-{void,hull,awe,ominous,gravity}`
(mastered to ~-18 LUFS via loudnorm, per-bed trim to a match; seams verified, gravity + hull got a 250ms wrap-around crossfade and the other three loop clean), holding one ~56s then equal-power crossfading ~18s to a
random different one (jittered cadence, no immediate repeat). Deep space evolves and no loop is ever clocked.
`bed-cinematic` is no longer the SPACE bed, and is **gone from the tree entirely** — the asset went in `8250e322` (dormant audio, ~30MB) and the `space-bed-lab.html` that auditioned it in `6ec50bff` (five dead audio prototypes). This line used to say it *"stays in-tree (still used by `descent-sequence.js` + the audition page)"*; none of those three things was true — there is no `descent-sequence.js`, no `space-bed-lab.html`, and no cinematic asset under `public/audio/`. Corrected 2026-07-21. Mac approved the sound; seams + levels polished, integrated. The rotation engine (crossfades, no immediate repeat, scene transitions, and no node leak over a long session) is covered by `test-harness/tests/ambience.test.mjs`, which drives the real module against a mocked Web Audio API + a virtual clock.

**SURFACE beds -> per biome (2026-06-18, deployed, `711867c`).** The surface is not one world. The scene resolves the landed body's biome (LUNAR / BARREN / ICE / SCORCHED / VERDANT) via `CELESTIAL_TO_BIOME`, so each world gets its own bed instead of a single "dead world" loop. `ambience.js` holds `SURFACE_BEDS` (biome -> a one-bed set that reuses the rotation machinery but never rotates, since `scheduleRotate` bails for length < 2); the runtime passes `next.ambienceBiome()` (the surface scene's resolved biome) into `onScene`. Five purpose-built beds -- lunar (airless near-silence), barren (desert wind), ice (glacier), scorched (lava), verdant (a living atmosphere) -- mastered to -18 LUFS and trimmed per world (lunar quiet, scorched full; all tunable). The four drones loop clean; verdant is a busy living atmosphere whose single-sample seam metric false-triggers, so its loop is judged by ear. Audition: `prototypes/surface-bed-lab.html`. `ambience.test.mjs` extends to the biome-keyed single bed (no rotation), biome switching, surface <-> space handoff, and an unknown biome fading out.

**Surface audit + the GAS forward-dependency (2026-06-19).** Audited the biome surface beds end to end. The `SURFACE_BEDS` keys match `CELESTIAL_TO_BIOME` and `BIOME_VARIANTS` exactly (LUNAR / BARREN / ICE / SCORCHED / VERDANT); `_landableBodyId()` offers LAND only on bodies that resolve to one of those biomes ("never the star / station / asteroid"), so no live landing is ever silent. All five beds measure -18.26 to -18.29 LUFS (tight), file peaks and bus levels (`BED_GAIN` x trim) sit at -12 dBFS or lower (ample headroom, no clip), and the previewer trims match `SURFACE_BEDS`. `ambienceBiome()` is unique to the surface scene, so the runtime's null-guard holds for every other scene. **GAS dive bed (resolved same day, deployed `dcc7182`).** The audit flagged this as a forward-dependency: `createSurface` keys gas giants off a `'GAS'` biome (-> `gasGiantMode`, the ship flight-dive from the [[Gas Giant Arc]]). That arc then wired `gas_giant -> 'GAS'` into `CELESTIAL_TO_BIOME`, making gas giants landable, so the dive resolved `'GAS'` with no `SURFACE_BEDS` entry and played silent. Fixed: `SURFACE_BEDS.GAS -> bed-surface-gas`, a vast banded-storm atmosphere (howling high winds over a deep pressure rumble -- ship in banded cloud, not a ground loop), mastered to -18 LUFS, gain 0.95. Three takes were generated (all-rounder / deeper / windier); the all-rounder is live, the others held as swap options. Its loop seam reads 1.33%FS -- a busy turbulent atmosphere, the verdant false-trigger category, so ear-judged.

**Vessel + starship movement audio -- candidates up (2026-06-19).** Two ship sounds, distinct from the beds and played OVER them. (1) The **VESSEL** -- the mothership that orbits + traverses the system/galaxy/universe (`travel-vessel`, a 1:1 merge of a sublight-cruise + an interstellar-drive take); ONE audio across all scales, NOT per-scale (Mac's call). (2) The **STARSHIP** -- the Morpher's flight form / pod (`travel-starship`, a 1:1 blend of a soaring take + a cosmic-engine take). Both -18 LUFS, seams clean. Each is a single continuous loop with a gain envelope: a low idle when parked/orbiting that rises to full with motion ('lower volume when not moving'). Movement model (grepped): the vessel/mothership flies via the `transit.js` core in `VesselScene` ('flight') + `MapScene` ('map'), hook `mode === 'transit'` (orbit = idle, transit = moving); the universe tier is pan-only (no ship). Audition both at `prototypes/flight-audio-lab.html` (+space-bed toggle); sources kept for re-merge (`travel-system/galaxy`, `travel-universe-b/c`). WIRED (`3434995`): a movement layer in `ambience.js` (`setMovement`) plays one drive over the bed, gain-enveloped on motion. `Runtime._tick` feeds it the active scene's `shipMotion()` each frame -- the VESSEL in flight + galaxy map (moving = `transit.js` `mode === 'transit'`), the STARSHIP on the surface (gated on ship form `morphS > 0.5`, moving = ground speed > 15). It crossfades the voice on ship change and never accumulates. Gains (idle 0.12, full 0.4) are tunable; covered by ambience.test.mjs (79 assertions). Legacy `bed-surface.mp3` (the pre-biome single bed) is kept only for `descent-sequence.js` + `ai-sound-lab.html`.

**Full audio audit (2026-06-19) -- the as-built map after the movement wiring.** Live audio is two AudioContexts. (1) `ambience.js` now runs TWO layers on one context: the evolving SPACE bed set + per-biome SURFACE beds (`onScene`), and the per-ship MOVEMENT drive (`setMovement`, fed each frame by `Runtime._tick`); both iOS-safe. (2) The warp module (`warpTransition.js`): `warp` + `warp-charge` + `warp-arrival`. WIRED signature files (15): 5 space beds (`bed-space-{void,hull,awe,ominous,gravity}`), 6 surface beds (`bed-surface-{lunar,barren,ice,scorched,verdant,gas}`), 1 movement drive (`travel-vessel`, shared by both ships), 3 warp. Kept but not directly wired: `bed-surface` + `bed-cinematic` (the descent-sequence + audition pages). STILL UNWIRED -- the paused-arc backlog: the SFX palette (every UI / combat / threat one-shot, MORPH, the open-a/b/c takes -- ~22 files), the interior bed (`bed-derelict`), and `synth.js` (the shelved procedural combat voices, imported by nothing). Beds + movement are covered by `ambience.test.mjs` (79 assertions); the sfx/combat mixer + variation pools (below) are the next build. Supersedes the 2026-06-18 'two paths / 24-of-28' counts now that movement is a live layer.

**Vessel + starship -> one shared drive (2026-06-19, `f16df87`).** Mac: 'utilize the vessel sound for both.' The round-2 vessel DRIVING take landed, but no starship candidate did (space engines + atmospheric flyers both rejected), so both ships now play the vessel's layered drive. `MOVE_TRACKS` maps both `vessel` and `starship` to `travel-vessel`, and the movement voice keys off the resolved FILE (not the ship label), so switching between ships that share a track never re-voices -- the drive stays continuous across the transition. Removed the 8 dropped/dead travel files (`travel-starship`, the 3 atmospheric candidates, `travel-system/galaxy`, `travel-universe-b/c`); `travel-vessel` is the lone movement file. `ambience.test.mjs` rewritten for the shared drive (79 assertions).

**Comprehensive audio audit + loop-popping fix (2026-06-19, `ce34328`).** Mac reported a lot of popping. Root cause: the looping signature files were mp3 with no LAME/Xing gapless header, so the browser couldn't trim the encoder-delay padding -- every loop hit a silence gap at the seam and clicked (the bulk of it; worst on iOS, which never trims). A few beds also had real first-vs-last seam mismatches (verdant 3.26%, gas 1.33%, gravity 1.11%). The ambience code was already click-free (every gain ramps from/to 0), so this was a file-format problem, not a playback one. Fix: converted the 12 ambience-looped files (5 space + 6 surface beds + `travel-vessel`) to 16-bit 44.1k WAV -- exact PCM, no encoder delay, gapless on every browser including iOS -- and `loadBed` now fetches `.wav` (it loads only these 12). Seams cleaned along the way: gas + gravity wrap-crossfaded to <0.2%; verdant is too busy for a wrap (every candidate loop point landed on a transient, 7%+), so its endpoints were micro-faded to 0 (seam 0.0%; a ~12ms dip per loop, masked on a busy bed). Cost: ~44MB (from ~12MB), but lazy-loaded per scene + faded in, so no startup hit. The separate-loader / non-looping files (`bed-cinematic`, `bed-surface`, `bed-derelict`, warp) stay mp3.

**Starship -> its own booster-roar drive (2026-06-20, `940cdea`).** Reversing the shared-drive call above: the starship plays a distinct drive again. After a long audition (the fighter-jet 'surge throb' was wired then rejected as too monotone / too-deep; deep variants were indistinguishable on a phone; AI gens kept landing on pure-sub or pure-treble), Mac picked an actual rocket BOOSTER roar. Source: Freesound AERORckt 'Rocket roar 5.Distant.Steady.Crackle' #627116 (HQ preview baked -- the original is OAuth-gated). Baked: trimmed the 1.45s fade-in to the steady core, 1.5s equal-power wrap-crossfade (gapless), leveled to rms -19.9 dBFS = travel-vessel (the shared MOVE_GAIN drive level), peak -7.5; 15.5s WAV at `public/audio/signature/travel-starship.wav`. `MOVE_TRACKS.starship` -> `travel-starship` (re-separated from the vessel). Deep (69-84% sub) but carries 15-29% midrange from the crackle, so it survives a phone speaker (helped by the mobile EQ below). **LICENSE: CC-BY-NC 4.0 -- needs an in-game credit to the author (AERORckt, Freesound #627116) and blocks any paid release. Swap for a CC0/CC-BY booster if Stargrim is ever monetized.**

**Starship drive = Hover, and tuned to speed (2026-06-20, `88e5396`; lab `6de24eb`).** Superseding the booster above on both counts -- the sound and the behaviour. (1) SOUND: the CC-BY-NC booster is replaced by **Hover** (Freesound #333104 by wmquincy101, **CC0** -- no credit, no monetization block), a warm hover-engine Mac picked after a warm/mellow pass (booster -> too-shrill jet -> an AI "warm" -> this). Baked to `travel-starship.wav`: steady core trimmed, 1.2s equal-power wrap-crossfade (gapless), rms -19.9 dBFS = travel-vessel, peak -8.1, 15.2s. (2) BEHAVIOUR: the drive now TUNES TO SPEED, not just volume. `setMovement(ship, intensity)` takes a continuous 0..1 (was a boolean `moving`), and `applyMove` eases BOTH the gain (idle 0.18 -> full 0.6) AND the `playbackRate` toward the live intensity via `setTargetAtTime` (TC 0.16, a smooth first-order follow) -- so the engine revs up with speed and settles to a low idle, instead of a flat two-state swell. Per-ship rev range `MOVE_REV`: the **starship** sweeps [0.88, 1.12] (pitch +/- ~12%), the **vessel** stays flat [1.0, 1.0] so the mothership is untouched. Speed flow: `surfaceScene.shipMotion` returns `intensity = speed/200` (flight cap 235 u/s, so full rev lands just under max); `vesselScene` returns 1/0 on transit; `Runtime` feeds it each frame; descent/ascent force 0. An epsilon guard keeps steady speed from re-scheduling per frame. Tune the rev on `prototypes/starship-drive-lab.html` -- it plays the live wired file, the throttle drives gain + pitch, and IDLE/FULL PITCH sliders + COPY TUNING emit the `MOVE_REV` line to bake. `ambience.test.mjs` 50 pass (added pitch-rev + vessel-no-rev asserts).

**Mobile-only master EQ (2026-06-20, `43a6a4e`).** A phone speaker can't reproduce deep sub-bass (it wastes excursion + distorts, thinning everything above), so deep candidates collapsed to identical on Mac's phone. `ensureCtx` now inserts a mobile-only EQ between the bus and the limiter: high-pass 130Hz, +4.5dB low-mid (240), +3dB presence (3.2k). Desktop / headphones untouched. `isMobileAudio()` = UA or coarse pointer. Carries the beds + both movement drives + the descent sfx (the ambience context); the warp context is separate. All params tunable, to be tuned on-device. The starship lab carries the same curve with an A/B toggle (`27a4a86`).

**Starship drive synthesized procedurally -- no sample (2026-06-21, `1e9414b`).** Mac asked to replicate the after-drop hover sound with PROCEDURAL audio instead of the recording, superseding the Hover sample drive above (both the sound and the rev mechanism). Analysis of the after-drop body: 97.6% of energy <120Hz, centroid 32Hz, spectral flatness 0.028 (very tonal, almost no noise), fundamental ~50Hz with harmonics thinning to ~200Hz, a slow ~2.5Hz throb + ~10Hz flutter. Built `procedural-hover.html` -- a Web Audio synth (detuned saw pair + sub through a low lowpass + dual-LFO throb + a touch of filtered noise) with a THROTTLE that revs it and an A/B against the sample. Mac tuned `{fund:39,det:2.8,cut:90,sub:0.02,body:0.55,tr:0.5,td:0,n:0.14}`: a dark (90Hz lowpass), low (39Hz), slightly-beating (2.8Hz detune) drone with air, no throb. Baked into `ambience.js`: the STARSHIP drive is now a synthesized voice (`startProcVoice` builds the graph; `applyProc` revs the oscillator pitch + lowpass + gain with intensity, pitch-shifting nothing). Movement voices are polymorphic -- `{kind:'sample'|'proc'}`, keyed off the ship -- and the VESSEL keeps its sample drive (now gain-only, character unchanged). `travel-starship.wav` is unused (kept for revert). `ambience.test.mjs` 51 pass (12b rewritten: oscillators built + saw freq revs with intensity + one voice on the bus). Still CC0-clean -- synthesized, no asset, no license.

**Surface drives split: rover gets the synth, starship gets an energy texture (2026-06-21, `ba7c18d` + `98cb3b7`).** The procedural drone (entry above) read better as a GROUND engine than a flight engine, so Mac moved it to the ROVER. `shipFlightMotion` now exposes the rover ground form (`!onFoot && morphS <= 0.5 && morph <= 0.5` -- the rover, not the walker), and `surfaceScene.shipMotion` returns `{ship:'rover', intensity: speed/130}` on the ground (ground cap 150) and `{ship:'starship', intensity: speed/200}` in flight (cap 235); ambience keys the procedural voice (`ROVER_DRIVE`) to 'rover'. For the STARSHIP (flight form) a 3-up CC0 listener (energy texture / thrusters / engine-bass, leveled to match, Web Audio so the artifact sandbox actually plays them -- an `<audio>` tag is blocked there) -- Mac picked the energy texture (Freesound #480871, CC0, no credit / no monetization block). Baked to `travel-starship.wav`: a steady 6s section, 0.8s equal-power wrap-crossfade (gapless), rms -19.9 dBFS = the other drives, peak -8.0. The starship rejoins the SAMPLE drives and the per-ship `playbackRate` rev is back (`MOVE_REV`: vessel flat [1,1], starship [0.92, 1.12]) so a sample drive revs with speed, not just volume. State now: VESSEL = sample (flat), ROVER = synth (revs), STARSHIP = sample (revs). `ambience.test.mjs` 55 pass (added vessel-pitch-flat + starship sample-rev). Monetization clean (CC0 + synth). MIX: Mac asked to drop the starship slightly -- added a per-ship gain trim `MOVE_LEVEL = { starship: 0.8 }` (~-2dB) applied over the shared idle/full envelope (`98cb3b7` sound, trim follows); vessel + rover stay at 1.0.

**Comprehensive audit (2026-06-21) -- the as-built map after the rover + morph arc.** Full read of
`ambience.js` (1058 lines, one context) + every call site; reconciles the drift into the levels
catalog below. ENGINE -- 9 exports: `onScene` (bed sets via `bedSetFor`), `setMovement` (the per-ship
drive: vessel/starship/terrain SAMPLE voices + the rover SYNTH engine + the terrain-contact layer +
the tyre-plant), `setBoost` (the shared booster), `playMechLand` / `playMechStep` / `playMorph`
(walker landing / walker stride / morph one-shots), `fadeOutBed`, `preloadSfx`, `resumeAmbience`. Bus:
master -> [mobile EQ on phones] -> limiter -> out; the warp module owns a 2nd context. WIRING
verified: `Runtime._tick` feeds `setMovement` + `setBoost` each frame off the active scene's
`shipMotion()`; `surfaceWorld` fires `playMorph` (per morph axis, in `updateMorph`), `playMechLand`
(walker touchdown), `playMechStep` (gait foot-plant), `playSfx('descent')`; `Runtime` fires
`playSfx('pod-fire')` + `fadeOutBed` (warp land) + `resumeAmbience` (tap); `onScene` (aliased
`setAmbienceScene`) on every `goto`. ASSETS -- WIRED looping (11): 6 surface beds + 2 music beds
(map-wonder flight, map-lonely map) + 3 sample drives (travel-vessel, travel-starship,
drive-rover-terrain); WIRED one-shots: pod-fire, descent, mech-step, morph-transform + the procedural
mech-land / booster / tyre-plant. REMOVED (this pass, `8250e32`): the 5 `bed-space-*` drones (the
dormant `_SPACE_SET`, superseded by the music beds), `bed-cinematic` / `bed-surface` / `bed-derelict`
(descent + audition pages only), and `map-galaxy` / `map-solar` -- ~30MB the live game never loaded;
the 5 prototype audition pages that referenced them (space-bed-lab, flight-audio-lab, ai-sound-lab,
map-music-lab, descent-sequence) were deleted too (`6ec50bf`) -- their picks are shipped/wired or
superseded by the per-sound listener workflow. UNWIRED: the UI/combat
SFX palette (~22 one-shots, incl. `morph.mp3` -- a UI sound, distinct from the vehicle
`morph-transform.wav`) + `synth.js` (combat voices, imported by nothing). Voice lifecycles re-verified
sound (every voice disconnects on stop, no leaks, no dead code beyond the dormant assets, all symbols
referenced); `ambience.test.mjs` 74 pass. DRIFT FIXED in the catalog below: the starship trim (table
had `MOVE_LEVEL` 0.6 / x0.36; code is 0.4 / x0.24 / -31 eff), the `map-lonely` music trim (4.6 ->
3.4), and the missing vehicle one-shot levels (now listed). The 'bed-cinematic SPACE bed', 'space beds
wired', and 'MOVE_LEVEL 0.8' lines in the entries above are superseded by this audit.

The audition page is files-only; the real system is an engine that wraps every
trigger. This is where the raw edges and flow come from — **not** baked into the
files:

- **Per-trigger attack/release fades** so nothing hard-cuts in or out. Caveat:
  impacts (WEAPON, HIT, TAKE DAMAGE) _should_ hit sharp — keep their transient.
- **Bus structure:** master → **sfx** + **ambient** (sketched in the procedural
  lab, carries forward). Ducking: the bed drops under combat.
- **Bed crossfades:** scene bed handoffs are **live** -- SPACE (the evolving set)
  equal-power crossfades to the landed biome bed and back through `onScene`, no hard
  swap. Loops are generated in loop mode; a click on any single bed gets a per-file
  wrap fix.
- **Danger swell** fades in under everything as `galaxyDanger` climbs.
- **A sound-event API:** gameplay fires named events (`weapon`, `land`,
  `take_damage`…); the engine owns voice selection, mixing, and the rules below.
- iOS-safe context throughout (resume on gesture + on background→foreground —
  see the in-repo iOS audio gotcha).

**Temperate (VERDANT) base bed replaced -- clean + layerable (2026-06-22, `46fbdcf`).** The busy verdant bed (the one the loop-popping note above flagged as too transient-heavy to wrap-loop, so its endpoints were micro-faded) is replaced with a calm base ambience: a gentle steady wind over a faint warm undertone, no life baked in, so life sounds can layer on top later (Mac's call -- a clean base now, life on it later). Generated via ElevenLabs (3 takes -- airy / balanced / deeper; the balanced one chosen). Baked: +3.7 dB to -18.3 LUFS (= the other beds), a 0.30s wrap-crossfade dropping the seam 0.84% -> 0.18% (now wrappable since it is calm, where the old busy one was not), 21.7s 16-bit WAV. The old bed is kept as `bed-surface-verdant-busy.wav` for a swap-back. No code change: same filename, the `SURFACE_BEDS.VERDANT` 0.95 trim holds.

**Atmospheric exit on departure -- the descent glide, reversed (2026-06-22, `7ba604e`).** The ascent had no atmospheric sound (only the visual pod-return-to-dock). Mac's call: the same entrance reversed, minus the pod pow. So the descent glide (`descent.mp3`, the ~6s sustained roar easing at touchdown) is reversed into `ascent.mp3` -- it builds from quiet up to the roar as the ship powers up from hover and climbs out, the inverse of the easing arrival. `SFX_GAIN.ascent 0.13` = descent; played in `startSurfaceExit` (the exact mirror of `playSfx('descent')` at the arrival setup, surfaceWorld ~4848). The 'without the pod pow' was already the case -- the ascent block never played `pod-fire` -- so the pod returns to dock silent but for the atmosphere. The sound (~6.3s) outlasts the 2.6s surface takeoff and trails through the space-side ascent, a continuous departure roar (a one-shot on the ambience master, so it rides the scene swap).

**Comprehensive audio audit + bible reconciliation (2026-06-22).** Full read of the audio system after this session's procedural-music, verdant-base-bed, and atmospheric-exit ships. Code is consistent and every symbol is referenced: the new `startMusic` / `stopMusic` are wired in `Runtime`'s `swapBed` (surface -> start, else stop), `__musicState` is test-only, the `MUSIC` const matches the Procedural-music section exactly, and `combatAudio.js`'s caps + exports are unchanged. DRIFT FIXED in the levels catalog above: verdant bed peak -7.6 -> -3.8 dBTP (the new calm base -- same -18.3 LUFS, peaks hotter); added the `ascent` row (-14.1 LUFS / -2.0 dBTP / x0.13 -- the descent reversed) and `ascent 0.13` on the signal-flow SFX line; and added the procedural-music layer to the signal-flow (`MUSIC_GAIN 0.5`, a synthesized planet-only layer, generative so no single LUFS -- it was missing from the levels section). `ambience.test.mjs` 94 pass. Minor, optional: the music layer's `_musicOscs` / `_musicGains` accumulate across phrases until `stopMusic` (cleared on every scene exit, so bounded per surface visit + negligible); a one-line prune in `musicLoop` now caps it to one phrase (`0d19557`).

**Comprehensive audio audit + bible reconciliation (2026-06-22, UI-audio pass).** Full read after the UI-audio family shipped (`8b36620`). Every audio export is wired or used intra-module: `ensureAudioBus` is shared by the combat + UI submixes, `preloadSfx` is warmed internally on the first gesture, and `playUiToggle` is exported but has no live trigger (the UI has no on/off control yet, by design -- built + ready). The `SFX_GAIN` keys (pod-fire / descent / ascent) all map to live `playSfx` calls; the music `_musicOscs` / `_musicGains` prune (`0d19557`) is in place. DRIFT FIXED in the bible: the mixer-engine header no longer calls the UI mixer PROPOSED (`uiAudio.js` is AS-BUILT); a UI-audio entry was added to the signal-flow (`UI_GAIN 0.6`, synthesized, one foreground layer off the master, NOT ducked + does not duck the bed/music); the file-wide test count went 94 -> 101 (the UI family, section 21); and the unwired-palette backlog now records that the procedural family superseded the core interactive one-shots (TICK -> tap, CONFIRM -> confirm, DENY -> error, PANEL -> open/close), leaving the event/moment one-shots as the remainder. FLAGGED (code, NOT changed pending Mac's OK): `combatAudio.js`'s top comment still lists the heavybolt, the bolt/lob/chain impacts, and enemy attack/death/leap as "placeholder blips" -- stale, since those are real voices now and the leap was removed; only the chain crunch (`impact`) + the player hit/coup remain placeholders (the levels catalog + Combat section already state this correctly). `ambience.test.mjs` 101 pass.

**Comprehensive audio audit + bible reconciliation (2026-06-22, combat-music pass).** Full read after the generative combat music shipped (`c706152`). Code is clean: every audio export is wired, used intra-module, or test-only introspection -- `combatMusic.js`'s `startCombatMusic` / `stopCombatMusic` ride the combat lifecycle in `surfaceWorld` (seal -> start + a `stopMusic` yield; wave-clear + knockout-defeat -> stop + a `startMusic` resume, both staying on the surface; landing-reset -> a defensive stop), and `__combatMusicState` is test-only like `__musicState`. The engine has no placeholders and every const is referenced; the lookahead scheduler + the fade-in/out are intact. The prior audit's `combatAudio.js` header fix is in place (the heavybolt + enemy voices read as real; only the chain crunch + player hit/coup remain placeholders). NO bible drift found -- the Combat-music AS-BUILT section, the signal-flow entry (`CM_GAIN 0.5`, a synthesized fight loop that takes over while a fight is sealed), and the file-wide test count (109, the combat loop section 22) all shipped accurate with the feature; no system or roadmap doc references the combat audio (it lives wholly in this file). `ambience.test.mjs` 109 pass.

**Comprehensive audio audit + bible reconciliation (2026-06-23, procedural-variety pass).** Full read after the loot pickups (`fb18b73`) and the per-planet (`f75132a`) + per-fight combat (`57c6156`) music variety shipped. Every audio export is wired, intra-module, or test-only: `setCombatIntensity` is the new in-game arc lever (`surfaceWorld` drives it each frame off the cleared fraction of the wave), `playLootGlint` / `playLootCore` fire from `bankDrop`, the shared `ensureAudioBus` backs the combat / UI / music / loot submixes, `preloadSfx` warms `SFX_GAIN` internally, and `__musicState` / `__combatMusicState` / `__lootState` / `__debug` are test-only. `playUiToggle` is still the one intentional unwired export (no on/off control yet). The `SFX_GAIN` keys (pod-fire / descent / ascent) all map to live `playSfx` calls; the music `_musicOscs` / `_musicGains` prune (`0d19557`) is in place (reset per phrase + on stop). Every layer gain matches the signal-flow: `BED_GAIN 0.3`, `MUSIC_GAIN 0.5`, `CM_GAIN 0.5`, `UI_GAIN 0.6`, `LOOT_GAIN 0.5`, `ENEMY_BUS_GAIN 0.9`. The prior audit's `combatAudio.js` header flag is resolved -- it now reads only the chain crunch + player hit/coup as placeholders (no leap). DRIFT FIXED in the bible: the audio-overview blurb still described the surface music as an `open-fifth pad + minor-pentatonic melody` -- reconciled to the per-planet roll (a key + mode + chord progression, voiced as a chord pad + sub + a modal melody). No other drift -- the Procedural-music + Combat-music AS-BUILT sections, their signal-flow entries (now noting the per-planet + per-fight rolls), and the file-wide test count (109 -> 124, the variety assertions in sections 20 + 22) shipped accurate with the features. `ambience.test.mjs` 124 pass.

## Audio levels (MEASURED + normalized, 2026-06-21)

A full loudness audit of the LIVE audio (LUFS-I + true-peak, via ffmpeg loudnorm). Wired
set only -- the 22 `candidates/` and the unwired SFX palette (hit/impact/land/weapon/morph
/... + map-galaxy/solar + the legacy beds) are out of the live mix and were not measured.

**Signal-flow gains (the mix structure):**

- Beds + music: playback gain = `BED_GAIN (0.3)` x per-bed `trim`. Bed trims compensate
  source variance + set the per-world mix; music trims run high (3.7 / 2.5) because the pad
  sources are quiet.
- Drives: `MOVE_GAIN` (idle 0.18 -> full 0.6) x per-ship `MOVE_LEVEL` (starship 0.28, rover
  0.46, rover-terrain 0.6). The rover runs TWO layers at once: a synth engine (MOVE_LEVEL.rover
  normalizes the hot synth down; free-revs while airborne -- no wheel load -- via +0.35 intensity
  and a 1.18 pitch lift on top of the narrow speed-rev range) + a terrain-contact sample
  (drive-rover-terrain, gated to silence at rest via the fromZero gain curve and to ground contact
  -- silent while airborne -- swelling with speed). A procedural tyre-plant one-shot (thump +
  gravel crunch, PLANT_GAIN 0.22 -- lowered from 0.35) fires on touchdown.
- SFX: per-sfx `SFX_GAIN` (pod-fire 0.45, descent 0.13, ascent 0.13). Warp: master `TUNE.volume` 0.4,
  per-sound gain 1.0. All funnels master -> [mobile EQ] -> limiter -> out.
- Vehicle one-shots (transient -- effective level is the synth/file PEAK x gain, not a sustained
  LUFS, so they read louder than their LUFS-I implies): tyre-plant `PLANT_GAIN` 0.22 (proc), mech
  landing `MECH_LAND.gain` 0.4 (proc), mech footstep `MECH_STEP_GAIN` 0.06 (mech-step.wav, peak
  -2.9 dBTP), morph transform `MORPH_GAIN` 0.4 (morph-transform.wav, -24.3 LUFS / -2.8 dBTP),
  booster `BOOSTER.gain` 0.06 (proc).
- Combat (enemy bus, `combatAudio.js`): every ENEMY sound routes through a submix -- `ENEMY_BUS_GAIN 0.9` -> a 4:1 compressor -> master; a player action ducks the bus to ~55% (about -5 dB, 4ms / 160ms). Per-type caps (plasma/bolt/impact/death/fire 4, blast/attack/charge 3) + pitch/start jitter + same-frame coalescing + screen-X pan/cull; a stolen voice fades ~12 ms first. REAL VOICES: the greatsword (plasma blade, swing + hit), the heavybolt (slug + lob fire, bolt impact, lob blast), and the enemy voice (slam wind-up, death, the Lancer's blaster charge + fire); the placeholder blips left are the chain crunch (the `impact` type) and the player-side hit + coup. All constants are starting points.
- Procedural music (`ambience.js`, the synthesized planet-surface layer, distinct from the map music above): a per-phrase fade gain feeds one `_musicMaster` (`MUSIC_GAIN 0.5`) -> master. Generative + intermittent (silence between phrases) and per-planet (each visit rolls a key + mode + chord progression), no fixed file + no single LUFS; the pad sits well under the bed when a phrase plays. Surface-only, started / stopped by the runtime.
- UI audio (`uiAudio.js`, the synthesized interface family): the seven one-shots feed one foreground layer gain (`UI_GAIN 0.6`) -> master. Synthesized, no files + no single LUFS. Unlike the enemy bus it is NOT ducked and does not duck the bed/music -- short + foreground (the player tapped). No voice manager; the bus limiter absorbs the rare overlap.
- Combat music (`combatMusic.js`, the synthesized driving fight loop, distinct from the calm surface music + the map music): the loop's voices feed one layer gain (`CM_GAIN 0.5`) -> master. Generative + per-fight (each fight rolls a key + tense mode + progression + groove on an intensity arc), no files + no single LUFS; it takes over while a fight is sealed (the calm surface music yields via `stopMusic`) and fades back out on clear. Surface-combat-only, started / stopped by the combat lifecycle.
- Loot audio (`lootAudio.js`, the synthesized pickups): the glint + core voices feed one layer gain (`LOOT_GAIN 0.5`) -> master. Foreground like the UI family (not ducked, not ducking); the glint's combo climbs across the wave-clear vacuum cascade. Surface-combat-only, fired from `bankDrop` as drops bank.

**Source levels (LUFS-I / true-peak dBTP / in-game trim / effective LUFS):**

| file                 | LUFS  | dBTP | trim         | eff   |
| -------------------- | ----- | ---- | ------------ | ----- |
| bed-surface-lunar    | -18.3 | -3.6 | x0.18        | -33.2 |
| bed-surface-barren   | -18.3 | -6.6 | x0.27        | -29.7 |
| bed-surface-ice      | -18.3 | -5.3 | x0.27        | -29.7 |
| bed-surface-scorched | -18.3 | -3.5 | x0.30        | -28.8 |
| bed-surface-verdant  | -18.3 | -3.8 | x0.285       | -29.2 |
| bed-surface-gas      | -18.2 | -4.2 | x0.285       | -29.1 |
| map-wonder           | -22.7 | -7.5 | x1.11        | -21.8 |
| map-lonely           | -19.3 | -8.0 | x0.75        | -21.8 |
| travel-vessel        | -18.6 | -7.2 | x0.60 (full) | -23.0 |
| travel-starship      | -18.6 | -5.8 | x0.17 (full) | -34.1 |
| rover (synth)        | -16.3 | -8.0 | x0.46 lvl    | -23.0 |
| drive-rover-terrain  | -19.4 | -1.5 | x0.60 (full) | -23.8 |
| pod-fire             | -13.1 | -1.2 | x0.45        | -20.0 |
| descent              | -14.0 | -1.8 | x0.13        | -31.7 |
| ascent               | -14.1 | -2.0 | x0.13        | -31.8 |
| warp                 | -10.1 | -1.0 | x0.62        | -14.3 |
| warp-charge          | -7.2  | -0.4 | x0.40        | -15.2 |
| warp-arrival         | -19.3 | -3.7 | x1.08        | -18.6 |

**Removed (`8250e32`).** The retired SPACE drone set (5 `bed-space-*`, the dormant `_SPACE_SET`),
`bed-cinematic` / `bed-surface` / `bed-derelict` (descent + audition pages only), and the unused
`map-galaxy` / `map-solar` were deleted (~30MB) -- the live game never loaded them, so they are gone
from the table above. The 5 prototype audition pages that referenced these files (space-bed-lab,
flight-audio-lab, ai-sound-lab, map-music-lab, descent-sequence) were deleted as well (`6ec50bf`).

**Effective mix (full activity), loud -> quiet:** warp/charge (-14 to -15, brief) > music
(~-22) > pod-fire (-20) > drives (vessel/rover -23, starship -34) > beds (-29 to -33)
/ descent (-32) / warp-arrival (-27). Brief loud events on top, drives mid, beds under. Coherent.

**Fixed this pass (`c88fbbd`):** the DRIVES were ~11dB apart at full speed (rover -16.3 hot,
vessel -23.0, starship -27.1 low). Re-leveled `travel-starship` +2.1dB to -18.6 LUFS (= the
vessel; its source was 2dB low, so the 0.8 mix trim had been landing at ~-4dB not the
intended -2). Added `MOVE_LEVEL.rover = 0.46` (the synth ran ~7dB hot at the same MOVE_GAIN).
Now vessel/rover ~-23, starship ~-25 LUFS.

**Healthy (no change):** beds cluster tight at -18.3 LUFS; the two outliers (hull -19.7,
gravity -16.6) are exactly compensated by their trims (1.18 / 0.81), all true peaks safe
after BED_GAIN; lunar is intentionally the quietest world. SFX effective levels reasonable.

**Resolved 2026-06-21 (`aa9d74f`) -- the 3 flagged items, fixed:**

- map-lonely trim 4.6 -> 3.4, leveling it to match map-wonder (-19.1 eff, was -16.5 / 2.7dB over).
- warp-arrival gain 1.0 -> 2.7 (-18.6 eff, was -27.3 / ~13dB under the jump). Now a present
  resolution ~4dB under the jump. (Warp sounds carry per-sound gains in their `playWarp*` fns.)
- warp.mp3 re-leveled -3.8dB for true-peak headroom (was +2.8 dBTP, with a 4-sample baked
  flat-top that survives -- inaudible at the master); `playWarpAi` gain 1.0 -> 1.55 keeps the
  in-game jump unchanged (-14.3 eff), file now clean at -1.0 dBTP.

## Anti-repetition (PROPOSED)

- **Variation pools** for high-frequency sounds (WEAPON, HIT, TAKE DAMAGE, MINE,
  ENEMY DOWN): 4–5 generated takes each (ElevenLabs varies every generation),
  **round-robin, never the same take twice running**.
- **Per-trigger pitch + volume jitter** so even within a pool no two fire
  identically.
- **Bed scatter layer:** the 20s loop + sparse random groans/gusts over it, so
  the loop point is never clocked.
- **UI stays identical by design** — a tick that varies feels broken.
- **Rare sounds** (DEATH, WARP, DOCK, LAND, TAKEOFF, RECRUIT) need no pool — not
  heard often enough to fatigue.

---

## Unwired SFX palette — backlog (reframed by the 2026-06-21 audit)

The bed, movement, booster, vehicle one-shot, and combat layers are LIVE (see the audit above + the
rover + combat sections). What remains is the event/moment one-shot palette (the leveled but unrouted one-shots in
`public/audio/signature/`) plus the interior bed -- the CORE interactive UI feedback is now procedural (point 6). Resume points:

1. **OPEN CONTAINER take not chosen.** Three takes exist — **A** chest/cache unlatch, **B**
   downed-morph wreck crack, **C** powered hatch (A/B came out quiet). Mac picks one, the others go.
   (Distinct from the wired vehicle one-shots.)
2. **The palette is unjudged.** A keep/kill/re-prompt pass over every UI/combat one-shot — **MORPH
   SHIFT** (`morph.mp3`, the UI sound, NOT the wired vehicle `morph-transform.wav`) and **TAKE
   DAMAGE** matter most (fire constantly). Some came out subtle (DENY, RECRUIT, DOCK ~-27 to -30 dB
   eff) — boost or re-prompt.
3. **Interior bed** (`bed-derelict`) is unwired (no interior scene wants it yet).
4. ~~**Combat audio** — `synth.js` / the generated combat samples are unwired.~~ DONE -- combat
   audio was rebuilt as a fresh runtime-procedural system (`combatAudio.js`): both player weapons
   (greatsword plasma, heavybolt) + the enemy voice (slam wind-up, death) are real. The old `synth.js`
   - the generated combat samples are **superseded** (stay shelved). Player hit/coup + the chain
     crunch are the last placeholder blips.
5. ~~The mixer engine + held-back traverse loops.~~ DONE — beds + movement + boost are a live engine
   (`onScene` / `setMovement` / `setBoost`).
6. ~~Core UI feedback one-shots (TICK / CONFIRM / DENY / PANEL).~~ DONE -- the core interface family
   (tap / confirm / cancel / toggle / error / open / close) is a synthesized procedural system
   (`uiAudio.js`, `8b36620`), wired across the panels + HUDs + confirms. It supersedes the planned
   interactive one-shots (TICK -> tap, CONFIRM -> confirm, DENY -> error, PANEL -> open/close); the
   event/moment one-shots above (MORPH SHIFT, TAKE DAMAGE, NOTIFY, RECRUIT, DEATH, OPEN CONTAINER)
   are the remaining palette. `toggle` is built + exported but has no live site yet (no on/off control
   exists in the UI).

## Rover sound design (IN PROGRESS, 2026-06-21)

A 5-element pass on the rover, built one at a time (design -> Mac tunes by ear -> lock -> next).
Hook points mapped from surfaceWorld.js so each cue fires on a real event:

1. **Terrain driving** -- DONE (`310fa9f`, gate `95a8602`). Continuous tire/tread contact under
   the engine. CC0 sample (Freesound #637162, deep gravel) baked to `drive-rover-terrain.wav`
   (7s loop, -19.4 LUFS), wired as a 2nd rover voice via TERRAIN_KEY: gated to silence at rest
   (fromZero gain), swells + revs gently with speed. Driven by `speed = hypot(buggy.vx, vy)`.
   Also gated to GROUND CONTACT: `grounded = !buggy.air` threaded shipFlightMotion -> shipMotion
   -> Runtime -> `setMovement(ship, intensity, grounded)`; terrain intensity = `grounded ? t : 0`
   so the gravel cuts while airborne (jump / crest launch / auto-hop), engine runs either way. A
   faster TERRAIN_TC (0.08) cuts on takeoff + returns on touchdown. MOVE_LEVEL rover-terrain 0.6
   (under the engine -- lowered from 1.0 on 2026-06-21, the gravel was riding too loud).
2. **Booster jump** -- stage 1 (player) DONE (`d34eda2`). One procedural jet/rocket THRUST driven
   by the live boost `boostHeat` (0..1): a bright-lowpassed noise roar (cutoff spools up on
   ignition) over a low rumble body, sustained while firing, fading on cutoff. Dark + rumble-heavy,
   lab-tuned in `booster-lab.html`: BOOSTER = {bright 950, rumble 1.4, rumbleF 280, sweep 0.64,
   attack 0.05, decay 0.43, gain 0.06 (lowered from 0.18 over two passes -- the lab level ran hot live)}. The rover's blue flame + the walker's joint boosters SHARE
   boostHeat, so one voice covers both forms; it fires on the jump ascent (`doJump`, vz=JUMP_V=30),
   the auto-hop, and the landing-assist retro-burn. Exposed via `shipMotion().boost` in every form;
   `Runtime` feeds `setBoost(boost)` each frame, silenced during descent/ascent. PROCEDURAL was
   chosen over a sample because a recorded thrust would machine-gun on repeated boosts, whereas the
   synth varies per fire + runs cheap polyphonically. (The enemy bots no longer use boosters -- the
   melee walks in and the Lancer is a stationary turret -- so there is no enemy-leap reuse.)

   **Consistency fix (`bd6bf72`):** the rover's blue flame fires on the LAUNCH ascent (`vz>8`, the
   render's `ascendFlame`) and the landing-assist, but `boostHeat` was only set on the descent --
   so the rover was silent going up and only fired coming down, reading as inconsistent against the
   visible flame. The ascent now feeds `boostHeat` too (gated to the ground rover, `!walker &&
!shipLock`); the walker's `boostFire` already covered its full arc. Also lowered the gain (above).

3. **Drift / debris** -- pending. NO built-in drift mechanic; derive from slip = angle(heading,
   velocity) x speed (a hard turn at speed). Continuous.
4. **Liftoff** -- engine free-rev DONE (`8e30677`, tuned `205c4f3`); a dedicated liftoff WHOOSH
   cue still pending. While airborne (the `grounded` thread, off buggy.air, which also gates out
   morph) the engine free-revs -- no wheel load: `engineDrive()` pushes intensity +0.35
   (gain/energy) and `applyProc` lifts the oscillator pitch x1.18 on top of the narrow speed-rev,
   so the note clearly climbs; it settles as `_grounded` returns. Edge for the whoosh cue:
   buggy.air false->true (doJump or a crest launch).
5. **Landing** -- tyre-plant DONE (`8e30677`): a procedural one-shot (95Hz thump chirp-down +
   noise-bandpass gravel crunch ~1.3kHz) fires on the touchdown edge (grounded false->true in
   setMovement). Paired with the engine settling out of its airborne free-rev. FIXED level for
   now -- impact-scaling by -vz (0 feather .. 30+ slam, surfaceWorld ~3470; needs a landing EVENT,
   not the polled grounded flag) still pending.

Approach: continuous (driving, drift) driven by the live param; one-shots (jump, liftoff, landing)
procedural or CC0 sample, decided per sound. Release-notes held until the arc completes (one entry).

**Audit + polish (2026-06-21, `b1fbce2`):** rover-drive state machine verified -- `_grounded`
resets on every ship change, the gate + free-rev re-apply on a grounded-only change (a
steady-speed jump), and the morph-down -> rover-landing fires the plant correctly. Fixed: the
tyre-plant's `out.disconnect()` hung on the crunch source (stops 0.13s) while the thump plays to
0.18s, severing the thump tail early -- the cleanup node now outlasts both (kept a BufferSource so
the lifecycle is right). Closed a test gap (terrain silent-at-rest, the fromZero curve). NOTE: the
plant's 95Hz thump sits below the mobile HP (130Hz), so the plant is crunch-dominant on a phone
(full thump on desktop/headphones); likewise the free-rev reads via the saw harmonics on mobile,
not the sub fundamental. No dead code; all symbols referenced; ambience.test.mjs 65 pass.

**Comprehensive audit + level cuts (2026-06-21, `1a29761`):** full read of the movement + booster
region (sample + proc drive voices, terrain layer, free-rev, plant, the booster). State machine,
voice lifecycles, and cleanup all verified sound -- every voice disconnects on stop (the plant fix
holds: crunch 0.2s outlasts thump 0.18s; the booster + drive both hang the disconnect on a
BufferSource), no leaks, no dead code, all symbols referenced (68 pass). Three levels lowered by
ear: terrain (tires-on-dust) MOVE_LEVEL 1.0 -> 0.6, starship flight 0.6 -> 0.4, BOOSTER.gain 0.10
-> 0.06. One cosmetic note (not fixed, inaudible): on the rover DESCENT boostHeat sawtooths
1<->0.97 (line 3466 sets 1, line 3628 decays it the same frame); the setBoost easing (TC 0.05)
smooths it to a steady ~0.985, so there is no audible artifact.

**Mech (walker) landing (2026-06-21, `6047c66`):** the walker had no touchdown sound -- the booster
covers its jump thrust, but the landing itself was silent (the rover has the tyre-plant; the walker
had nothing). Added `playMechLand(impact)` -- a procedural one-shot, heavier + more metallic than
the tyre-plant: a deep body thump (thumpF 58 = the mass) + an inharmonic metallic clank (clankF 230
x [1, 1.57, 2.31] = the mech feet, not a pitched tone) + a ground-debris crunch (700Hz bandpass).
Fired from the touchdown edge in surfaceWorld (buggy.air -> ground, `walker` form, impact > 2) with
the live impact (-vz), so it scales -- a feather landing is soft, a hard slam is louder + brighter
(level + clank pitch ride the impact). Self-disconnects (the crunch BufferSource outlasts the thump

- clank, then disconnects out). MECH_LAND.gain 0.4, tune by ear. The rover keeps its own tyre-plant.

**Mech (walker) walking (2026-06-21, `28e1402` synth -> `3b004a1` sample):** the walker had no
locomotion sound. `playMechStep(speed)` fires per gait foot-plant -- hooked into surfaceWorld's
EXISTING detection (the `walkPh` half-cycle crossing at ~4541 -- `walker` form, !air, speed > 2) so
the steps sync to the actual stride with no new state, scaled by stride speed (walk soft .. sprint
louder; the walker caps at ~54 u/s). First shipped as a procedural footfall, then Mac picked a CC0
sample off a Freesound listener: **Mech step 001** (Freesound #211957). Baked -- the 1.6s preview
trimmed to the 0.36s impact (strike + cosine fade, reverb tail dropped so strides don't smear),
normalized -3 dBFS -> `mech-step.wav`. Now played once per stride: lazy-loaded + cached, capped at
0.5s, a touch of per-step playbackRate variance (no machine-gun), self-disconnects. MECH_STEP_GAIN
0.09, kept quiet (it fires every stride). The same `28e1402` pass dropped the rover's tyre-plant:
PLANT_GAIN 0.35 -> 0.22.

**Morph transform: a metallic CC0 clip, fired per axis to cover the full transformation
(2026-06-21, `15e4dad`).** The vehicle reconfiguring between forms (rover <-> walker <-> ship). The
search wandered: an exploratory procedural servo-cascade (rejected), then a trimmed AudioPapkin
morph sample (#440397, the whirling tail cut -- but too busy/long), then a pass of "simpler"
candidates (all rejected), landing on **"Robot machine transform"** (Freesound #512478, CC0,
michael_grinnell) once Mac asked for "more metal" -- a busy metallic mechanical gesture (clanks +
servo, centroid 1.5-5kHz). To encompass the whole transformation it was phase-vocoder-stretched
0.86s -> 0.98s (pitch preserved; no librosa, a numpy STFT vocoder) so it spans an axis's ~0.95s ease
(`dt / 0.95`) and the lock-tail lands on completion -> `morph-transform.wav`. The trigger moved from
`morphInput` to `updateMorph`'s per-axis rising edge (`_morphSnd` for the bot axis, `_morphSndS` for
the ship axis): a single morph fires once; a walker<->ship sequence routes through the buggy as TWO
axis eases, so it fires once per axis and the whole ~1.9s phase is covered, not just the first half.
`playMorph` (a single voice + re-trigger fade) and the `resumeAmbience` preload are unchanged, so the
second axis's fire cleanly hands off from the first. MORPH_GAIN 0.4, tuned by ear. `ambience.test.mjs`
74 pass.

## Combat sound design (AS-BUILT, 2026-06-21)

The anti-clash foundation under all enemy + weapon audio. `src/audio/combatAudio.js`, wired into the per-frame combat in `surfaceWorld.js`. `combatCore.js` stays audio-free (logic only); every audio hook sits at the call site in `surfaceWorld`.

**Why a bus + a voice manager.** N enemies hitting the same sound on the same frame stack into a comb-filtered flam (about +6 dB per double, phase mush) and mask the sounds that matter. So every enemy sound routes through one module that bounds the chaos.

**Architecture.** One AudioContext (ambience's, via the new `ensureAudioBus` export, so the submix shares the one master EQ + limiter). The ENEMY submix is `gain -> compressor (4:1) -> master`: a swarm's sum can't clip, and the whole wave ducks as a unit. PLAYER sounds (weapon, damage-taken, coup) bypass the bus straight to the master, so they never duck and always cut through. A player action ducks the enemy bus to about 55% (about -5 dB; 4 ms attack, 160 ms release).

**The voice manager.** Per-type pools (plasma / bolt / blast / impact / attack / death / charge / fire) cap at 3-4 concurrent; a fire past the cap steals the oldest (with a ~12 ms gain fade so a steal does not click). Every instance jitters pitch (+/-6%) and start (+/-5 ms) so stacked copies never phase-align. Same-frame identical events coalesce to ONE voice (8 deaths in a frame = one death a touch louder, sub-linear, not eight) via a microtask flush at end of frame. Pan + cull come off `projX(e.x)`: pan over the canvas width, an edge attenuation, and a hard cull past the screen edge.

**The API** (thin calls at the real sites): `enemyHit(pan, power, type)`, `enemyAttack(pan)`, `enemyDeath(pan)`, `enemyCharge(pan)`, `enemyFire(pan)` (enemy bus, coalesced); `weaponSwing(kind, heavy)`, `playerHit()`, `playerCoup()` (master, each fires the duck); `setCombatActive(bool)` (wired: pre-warm on the arena seal, teardown of ringing voices on defeat / wave-clear / landing-reset). The caller computes pan via `panFromScreenX(projX(e.x), BW)`. The 13 wired sites: melee contact, the slug-bolt impact, the lob blast, the smash-chain crunch (hits); the slam wind-up (attack); the shared `killEnemy` funnel (death); the Lancer bore wind-up (charge) + each fired round (fire); the melee swing + the gun muzzle (weapon); the slam-connect + the round-bit (player-hit); the coup-de-grace.

**State.** The GREATSWORD is the first REAL voice: a synthesized PLASMA blade, baked from Mac's locked lab tuning. The SWING (`weaponSwing('melee')`, to the master) is a detuned saw pair with a pitch arc (rise + fall), an AM buzz for the energy grit, a bandpass sweep, and a filtered-noise air layer. The HIT (the melee contact, `enemyHit(..., 'plasma')`, through the panned bus) is a noise-burst zap + a fast-gated highpass sizzle + a sine flare pitching down (the discharge body); the heavy finisher pitches both down + longer. Tuning: swing `{ pitch:260, sweep:6, bright:600, buzz:0.60, dur:0.46 }`, hit `{ bright:800, sizzle:0.25, flare:85, dur:0.23 }` (levels are starting points). The HEAVYBOLT (the gun) is the second REAL voice, baked from Mac's locked tuning: a SLUG bolt and a LOB mortar, each with a fire and a landing. The slug FIRE (`weaponSwing('gun', false)`, to the master) is a fast down-swept saw "pew" + a noise crack + a low body thump; the lob FIRE (`weaponSwing('gun', true)`) is a deep launch thump + a rising filtered-noise charge. The slug IMPACT (`enemyHit(..., 'bolt')`, through the bus) is a noise zap + a sine flare; the lob BLAST (`enemyHit(..., 'blast')`) is a low boom + a lowpassed noise body + a fast-gated highpass crackle (the debris). Tuning: slugFire `{ pitch:100, snap:2000, body:40 }`, lobFire `{ depth:50, charge:1.00 }`, impact `{ bright:1700, flare:40 }`, blast `{ boom:35, crackle:0.75 }`. The ENEMY VOICE is now real too, baked from Mac's locked tuning, on robotic war-machines (the melee walks in -- no hop -- and the Lancer is a stationary turret): the ATTACK (`enemyAttack`, the slam wind-up) is a rising saw whine through an opening lowpass + a swelling low rumble (the tension into the slam); the DEATH (`enemyDeath`, routed once through `killEnemy`) is a falling power-down + a noise crunch burst + a low collapse boom. Tuning: attack `{ pitch:80, build:1.00 }`, death `{ tone:100, burst:800, boom:35 }`. (An enemy LEAP sound was baked then removed the same day when the melee changed from booster-hopping to walking in -- the Lancer never moved, so nothing else fired it.) The LANCER's BLASTER is wired too, baked from Mac's locked tuning: the CHARGE (`enemyCharge`, fired at the bore wind-up start) is a rising saw whine through an opening lowpass + a rising bandpass-noise swell -- an audible telegraph before the volley; the FIRE (`enemyFire`, one per round) is a harsh square down-sweep (clean -- grit locked at 0) + a bright noise crack + a low thunk, deliberately harsher than the player's heavybolt so incoming fire reads instantly. Tuning: charge `{ pitch:300, swell:1.00 }`, fire `{ pitch:115, snap:7000, grit:0.00 }`. The dispatch generalized from a hit map into `ENEMY_SYNTH` (every enemy-bus type -> a builder). The placeholders left are the chain crunch (the smash-chain body-on-body, the `impact` type) and the player-side hit + coup, each dropping in behind the same API, one at a time.

Each sound is built by a SYNTH BUILDER that connects its graph into one `out` gain; the voice manager owns the routing (`out -> [pan] -> bus/master`), the level, the steal-fade, and the cleanup, so swapping a placeholder for a real synth is local to its builder.

Tests: `ambience.test.mjs` section 19: the bus builds, pan tracks screen-X, a same-frame burst coalesces to one voice, the caps hold under stealing, an off-screen fire is culled, a player action ducks the bus, a player sound routes to the master, setCombatActive(false) clears the pools, and the greatsword / heavybolt / enemy-voice / Lancer-blaster synths each build on their own pools (124 assertions total across the file: the calm music section 20, the UI family section 21, the combat music section 22, the loot pickups section 23).

## Procedural music (AS-BUILT, 2026-06-22)

A generative breathing layer for **planet surfaces**, the counterpoint to the continuous beds: it FADES IN, holds a phrase, FADES OUT, then goes SILENT for a gap before the next, so a world is never wall-to-wall music. Each surface visit rolls a fresh PLANET -- a key, a mode, and a chord progression -- so worlds differ in tonal centre + colour rather than repeating one fixed chord. Lives in `ambience.js` (with the scene-audio it belongs to, not a separate module); `startMusic` / `stopMusic` are exported and the runtime (`Runtime.js`, in `swapBed`) gates them onto surface scene swaps, so it follows the bed's swap timing including the deferred-warp case. Space scenes never start it; their continuous `map-wonder` / `map-lonely` beds are untouched. On a planet it is additive, riding over the per-biome surface bed.

**Synth + variety.** All oscillators, no files. On each surface visit `rollMusicPlanet` picks a root (within a tritone of A2), a MODE (Aeolian / Dorian / Phrygian / Lydian / Mixolydian), and a gentle 2-4 chord modal PROGRESSION for the mode's harmonic family. A phrase voices the progression's CURRENT CHORD as a PAD (each diatonic triad tone + the root octave, two detuned saws each) through a lowpass, a SUB sine on the chord root an octave below, and a MODAL MELODY (triangle + detuned sine, soft attack + long decay, panned for width) drawn from the mode and snapped toward the current chord's tones, sprinkled across the phrase with a per-phrase density drift. The progression advances one chord per phrase, so the harmony walks its loop. Everything routes through a per-phrase gain whose fade-in / hold / fade-out envelope is the breath; that gain feeds one `_musicMaster` (the layer's level knob) into the shared master EQ + limiter.

**The cycle.** `startMusic` (fresh = true) rolls a new planet, arms the cycle, and opens with a beat of silence (so arrival is quiet); `musicLoop` plays a phrase, advances the progression, and schedules the next after the phrase length + a randomized gap, repeating until `stopMusic` halts the timer and fades the active phrase out (never a hard cut). Idempotent: a second `startMusic` while running is a no-op. A combat-end resume passes `startMusic(false)` to keep the SAME planet -- a fight does not change the world's musical identity -- while a new landing rolls fresh.

**Tuning (locked default, re-tunable on device):** breathing + level `{ keyBase:110, fadeIn:4, fadeOut:6, phrase:20, gap:25, density:3.0, brightness:1200 }`, layer gain `MUSIC_GAIN 0.5`. The mode palette (`MUSIC_MODES`) + the progression sets (`MUSIC_PROGS`) are the variety design. The lab is `planet-music-variety-lab.html` (New Planet rolls key / mode / progression; a chord strip shows the loop advancing). The breathing timings were kept at the slow in-game pace -- the lab's faster phrase / gap were audition-only.

Tests: `ambience.test.mjs` section 20 (isolated): startMusic arms the cycle, it stays silent on arrival, the first phrase eventually plays (pad + sub + melody), a second startMusic is a no-op, and stopMusic halts + clears the layer with no further phrase; plus the variety -- a visit rolls a planet with a known mode + a progression, a resume (`startMusic(false)`) keeps the same planet, and the planet is stable across a run.

## UI audio (AS-BUILT, 2026-06-22)

The interface's own voice: seven synthesized one-shots in one deep, weighty family (tuning locked by Mac in the UI labs), in `src/audio/uiAudio.js`. All oscillators, no samples, no licensing. Every sound routes through a single foreground layer gain (`UI_GAIN 0.6`) that hangs off the SHARED master from `ambience.js` (one context, one limiter, one mobile EQ), so the UI sits in the same mix as the beds + combat. Unlike the enemy bus, UI sounds are NOT ducked and do not duck the bed or music: they are short + foreground (the player tapped), so they just cut through. No voice manager -- they are brief + infrequent, so the bus limiter alone absorbs the rare overlap.

**The family** (shape: a deep sine body thump carries the family weight under a short tonal gesture). TAP -- a bandpassed-noise click + a triangle pip ticking down (navigation). CONFIRM / CANCEL -- two triangle pips with a bright sine harmonic through a lowpass, rising (confirm) or falling (cancel). TOGGLE -- a switch click whose pip hard-steps up (snap into place). ERROR -- two low sawtooth tones a dissonant minor-2nd apart sliding down, a clear "denied". OPEN / CLOSE -- a triangle pitch sweep tracked by a lowpass sweep, rising + brightening (open) or falling + darkening (close), swelling in then out.

**Tuning (locked default, re-tunable on device):** tap `{ pitch:255, click:0.12, body:0.46, decay:0.085 }`, confirm `{ pitch:330, rise:7, bright:1600, len:0.18, body:0.42 }`, cancel `{ pitch:330, drop:5, bright:1400, len:0.16, body:0.42 }`, toggle `{ pitch:300, step:5, body:0.35, decay:0.10 }`, error `{ pitch:160, clash:1, len:0.28, body:0.40 }`, open `{ pitch:220, rise:9, bright:1800, len:0.24, body:0.32 }`, close `{ pitch:320, drop:9, bright:1500, len:0.20, body:0.32 }`. The labs are `ui-sound-lab-v2.html` (the trio) + `ui-sound-lab-2.html` (toggle / error / open / close).

**The API + the wiring** (thin `playUi*()` calls at the real sites): `playUiTap` / `playUiConfirm` / `playUiCancel` / `playUiToggle` / `playUiError` / `playUiOpen` / `playUiClose`, wired in one pass across the interface. OPEN / CLOSE: the cargo + ship panels (gated in the controllers' `open()` / `close()` so a transition fires once), and the descend panel (driven by the scene's `desc.open`, so its sound rides the state flip in `CockpitHud.render`); plus the surface settings menu opening + the TAKE OFF confirm modal arming. TAP: the cockpit bar-bay navigation (MENU / MAP / LOG -- SHIP / CARGO / VISOR carry their own open/close instead), the ship BUILD subtab switch + crew drops, and the surface settings-menu rows. CONFIRM: the weapon equip (cargo), a valid ship module place/move, and the TAKE OFF confirm (before the ascent roar). ERROR: a blocked module removal (would split the ship) + a placement dropped on an invalid cell. CANCEL / CLOSE: dismissing the TAKE OFF modal (cancel), and dismissing the inventory dropdown or closing the settings menu without a selection (close). TOGGLE is built + exported but has no live site yet -- the current UI has no on/off switch; it is ready for the first one.

Tests: `ambience.test.mjs` section 21 -- each of the seven `playUi*` builds its expected voice (oscillator counts: tap / toggle / open / close 2, error 3, confirm / cancel 5), 124 assertions total across the file.

## Combat music (AS-BUILT, 2026-06-22)

The fight's own music: a generative DRIVING synth loop (feel locked by Mac in the combat-music-variety lab), in `src/audio/combatMusic.js`. The counterpoint to ambience's calm surface "breathing" music -- where that fades sparse phrases over silent gaps, this is a relentless bar loop that TAKES OVER while a fight is sealed and yields back when it clears. Each fight ROLLS its own identity -- a key, a tense mode, a progression, and a groove -- so no two play alike. All synthesized, no files; one layer gain (`CM_GAIN 0.5`) hangs off the shared master from `ambience.js` (one context, one limiter, one mobile EQ).

**The fight roll.** On `startCombatMusic` each fight rolls: a ROOT around A1 (a few semitones either way), a tense MODE (`CM_MODES`: Aeolian / Phrygian / Dorian / harmonic-minor / Phrygian-dom), a driving root-motion PROGRESSION (`CM_PROGS`, degrees into the mode, one chord per `SECTION_BARS` = 2 bars), and one KICK / HAT / BASS pattern from the library (`CM_KICKS` / `CM_HATS` / `CM_BASS`). So the key, the colour, and the groove all change fight to fight.

**The loop.** A 16-step bar runs at `bpm` (the lookahead scheduler -- a `setTimeout` poll scheduling every step due in the next 100 ms onto the audio clock -- keeps tempo tight). The voices: a sub KICK on the pattern's hits (an extra off-beat when the arc is high); a BASS on its pattern, riding the CURRENT CHORD'S root; a sustained root+fifth power-chord DRONE that GLIDES between chord roots at each section boundary (`reglide`, a smooth harmonic walk through the progression); off-beat noise HATs (16th fills layering in with the arc); and a STAB line an octave or two up, drawn from the mode and snapped toward the current chord's tones (probabilistic, density scaled by the arc). It fades in at the seal and fades out on clear (never a hard cut).

**The intensity arc.** A single `_intensity` (0..1) is the fight's build: it scales the hat 16th-fills, the stab probability, an extra off-beat kick, and the filter brightness, so a fight climbs from a sparse drive to a full assault. `setCombatIntensity(v)` (clamped) is the in-game lever.

**Tuning (locked feel, re-tunable on device):** `{ bpm:128, bright:1200, pulse:0.6, bass:0.5, drone:0.3, hat:0.3, stab:0.4 }`, layer gain `CM_GAIN 0.5`; `key:55` is the roll base. The variety design -- the mode palette (`CM_MODES`), the progressions (`CM_PROGS`), the pattern library (`CM_KICKS` / `CM_HATS` / `CM_BASS`), and `SECTION_BARS` -- sits alongside. The lab is `combat-music-variety-lab.html` (New Fight rolls key / mode / progression / patterns; the Intensity slider is the arc; the chord strip shows the drone walking sections).

**Wiring + the handoff** (`surfaceWorld.js`, the combat lifecycle): `startCombatMusic()` fires at the arena seal (where `setCombatActive(true)` pre-warms the enemy bus), and `stopMusic()` yields the calm surface music to it. The arena now carries the wave total, and each frame `setCombatIntensity(0.5 + 0.45 * cleared)` drives the arc off the fraction of the wave defeated, so the loop builds as the wave thins. `stopCombatMusic()` fires on a wave CLEAR and on a knockout DEFEAT (both stay on the surface -- a knockout is not a run-end), each paired with `startMusic(false)` to resume the SAME planet's calm layer; a third defensive `stopCombatMusic()` on the landing reset keeps a prior visit's loop from carrying over. So during a sealed fight the mix is the combat loop + the combat SFX over the world bed, and the calm music returns the moment the fight ends.

Tests: `ambience.test.mjs` section 22 -- the loop arms (the drone's 2 voices start), the scheduler builds its voices over a second, a second start is a no-op, and `stopCombatMusic` halts + releases the drone after the fade with no further voices; plus the variety -- a fight rolls a tense mode + a progression, the intensity arc clamps to 0..1, and the drone walks to the next chord section.

## Loot audio (AS-BUILT, 2026-06-22)

The pickup sounds: a common GLINT + a rare warp CORE, synthesized (no files), in `src/audio/lootAudio.js`. One layer gain (`LOOT_GAIN 0.5`) hangs off the shared master from `ambience.js`; like the UI family these are brief + foreground -- not ducked, not ducking the bed/music. Tuning locked by Mac in the loot lab.

**GLINT** (an enemy kill always drops one) is a short warm triangle pip + a high sine + a noise sparkle, and it CLIMBS: each pickup within `COMBO_GAP` (0.3 s) of the last steps up a major-pentatonic scale (capped at `COMBO_CAP` 10, two octaves), resetting after a pause. So the wave-clear vacuum -- which banks the whole pile in ~0.6 s -- reads as a satisfying rising run instead of a flat repeated blip; a stray glint mid-explore just plays the root. **CORE** (a rare 8% roll) is a richer three-note ascending sine-bell flourish (root + `spread` + 2x`spread`) with an inharmonic partial + a shimmer tail: a notable reward, clearly distinct from the glint.

**Tuning (locked default, re-tunable on device):** glint `{ pitch:440, len:0.24, sparkle:0.22, bright:1500 }` (Mac pulled it warm + round, off the chiptune), core `{ pitch:348, len:0.3, spread:4, shimmer:0.5 }`, layer gain `LOOT_GAIN 0.5`. The combo behaviour (`COMBO_GAP`, `COMBO_CAP`, the major-pentatonic `PENTA`) are consts too. The lab is `loot-pickup-lab.html`.

**Wiring** (`surfaceWorld.js`): both fire from `bankDrop(d)` -- the single point where a vacuumed drop reaches the player and banks. `d.kind === 'core'` -> `playLootCore()`, else -> `playLootGlint()` (whose internal combo tracker climbs across the cascade). Drops only exist post-combat and bank on the wave-clear vacuum, so the glint run + the occasional core flourish land together as the sweep completes.

Tests: `ambience.test.mjs` section 23 -- a glint builds its pip + sparkle, the combo climbs 0 -> 1 -> 2 on rapid pickups and resets after a pause, and the core builds its 3-note flourish + shimmer.

## Open

- Which generated takes become **final** (Mac auditions the current batch first).
- ~~Some UI/event one-shots came out **subtle** (DENY, RECRUIT, DOCK ~−27 to
  −30 dB) — boost or re-prompt.~~ SUPERSEDED -- the UI audio is now a synthesized
  procedural family (`uiAudio.js`, `8b36620`), level-matched off the shared master,
  not the ElevenLabs one-shots.
- ~~The **engine / traverse loops** (deferred until morph movement locks).~~ DONE -- the vessel + starship movement drives are wired (`3434995`).
- ~~**Combat audio is unwired.**~~ DONE -- rebuilt as a runtime-procedural system (`combatAudio.js`); both player weapons + the enemy voice are real. Remaining: the player hit/coup + the chain-crunch placeholder blips.
- Economy of credit spend vs how many variation takes per pool.

---

## The black-hole jump — DESIGNED, NOT PROMPTED (AS-BUILT 2026-07-19)

Mac: *"nothing is broken, you're just not putting the love into this."* He was
right, and the fault was one of method. Every sound in the sequence had been a
text prompt bent into shape with gain curves, and the work being reported was
*measurement* — decibel deltas and spectral figures — rather than design. A
−7 dB hole is a spec, not a feeling.

### The idea it needed

A black hole is infinite falling, and there is a real auditory illusion for
infinite falling: the **Shepard-Risset glissando**. Octave-spaced voices all
sweeping downward under a fixed spectral window, fading in at the top and out
at the bottom, so the tone descends forever without ever getting lower. You
cannot prompt for that — it needs exact control of pitch and phase — so the
spine of this sequence is **synthesised** (`tools/blackhole-synth.py`) and
generated texture is layered *underneath* for air and grit.

| stem | how it is built |
| --- | --- |
| `bh-approach` | Shepard-Risset descending glissando, 8 voices, accelerating |
| `bh-pulse` | sub-bass thuds whose gaps contract geometrically — something approaching |
| `bh-strain` | two low voices detuning apart, so the beat rate rises: tension by interference, not by volume |
| `bh-horizon` | the suck, its own 0.28 s duck to silence, then a 90 → 24 Hz drop |
| `bh-vertical` | what a tube really does: the scan collapsing as a downward glide, plus the degauss thump |
| `bh-void` | a detuned 37 Hz hum with a subharmonic, decaying |
| `bh-powerup` | the thunk, then the scan winding back up |
| `bh-release` | the Shepard REVERSED — the fall running backwards as space floods in |

### Verified as designs, not just as levels

- **The illusion holds:** across the whole glissando the spectral centroid stays
  at 1052 Hz ± 136 (a 13 % spread) while a tracked low partial descends 144 →
  120 Hz. A plain sweep would have dragged the centroid down with it.
- **The thuds accelerate:** gaps of 0.354 → 0.300 → 0.233 → 0.182 s,
  monotonically contracting.
- **The tension tightens:** the beat rate doubles across the stem, 2.7 → 5.3 Hz.
- **The impact ATTACK lands 3 ms from the collapse edge**, then blooms through
  the singularity hold — the aftermath hanging while you stare at the point.
- **The ending is 29 Hz**, 98.4 % of its power below 80 Hz.

### A measurement mistake worth recording

An earlier pass reported `bh-static` at a "10,153 Hz centroid" using a
**magnitude**-weighted sum, which over-weights thousands of near-silent
high-frequency bins. Power-weighted — the actual definition — that stem reads
6 Hz. The click Mac heard was real and was measured correctly (a 3 ms
transient); the spectral *explanation* offered for it was an artifact of the
wrong metric. **Spectral centroid is power-weighted. A number that confirms what
you already believe deserves more suspicion, not less.**

### Levels, from the render

`bh-flyback` was retired: it had stopped earning its place once the void hum
owned the ending. The synthesised stems carry no dead air and so sum harder than
the generated ones did — at the old 0.60 master the mix clipped both ways
(1.069 in, 1.034 out), and the power-down was levelled loudly enough that the
rendered mix's loudest moment moved OFF the collapse to 2.404 s. Master 0.45,
power-down −20 dBFS, and the collapse owns the sequence again.

Pinned by `test-harness/tests/collapse-audio.test.mjs` (33 asserts).

### The audio desk (2026-07-19) — Mac picks, per layer

Mac: *"go on freesound and look for some sounds, and we also blend in synth.
Then use a tuner to let me pick and adjust."*

Every layer can now be voiced from the **synth spine**, from one of several
**real CC0 recordings**, or from **both at once**. Recordings carry grain that
synthesis does not; synthesis carries control that recordings do not; BLEND
runs the spine underneath a recording at a set fraction.

The desk lives in `prototypes/black-hole-jump.html` beside the visual tuner:
per layer a take selector (SYNTH / FS1..FS3), a gain, a blend, and a **timing
nudge** in milliseconds — because a recording's transient never sits exactly
where a synthesised one does, and the schedule aligns to a measured speak-time
that a swapped take invalidates. COPY MIX emits a `LAYER_MIX` block.

**Sourcing.** Freesound API, filtered to `license:"Creative Commons 0"` and
sorted by downloads, then **chosen by measurement** — each candidate's
power-weighted centroid and sub-share read against what its layer needs, so a
bright "riser" never lands on a layer that wants 40 Hz. 22 takes across 8
layers; credits in `public/audio/signature/FREESOUND-CREDITS.md`.

Adding a take is a drop-in: prep it to the layer's length and role level, name
it `bh-<layer>-fsN.mp3`, list it in `LAYER_TAKES`, and the desk shows it.

#### The alignment bug the desk exposed (2026-07-19)

Mac's first mix through the desk was auditioned against **misaligned playback**,
and the desk is what made it findable. `SPEAKS_AT` held **one figure per LAYER**
— measured off the synth spine — while the schedule places `edge − speak-time`.
A recording's transient sits nowhere near where a synthesised one does, so the
Freesound take he chose for the collapse (`bh-horizon-fs3`, transient at
0.044 s against an assumed 1.341 s) fired its **impact 1.3 seconds early**. The
desk's ±200 ms nudge cannot reach an error of that size, and nothing about it
was visible — it simply sounded wrong in a way that reads as "the sounds don't
line up."

Fixed properly: **speak-time is per TAKE**, measured off every shipped file,
with a per-layer ALIGNMENT INTENT deciding how it is measured —

| intent | meaning | layers |
| --- | --- | --- |
| `end` | the file's END goes on the edge (it drops out into the hole) | approach, pulse, strain |
| `transient` | its attack goes on the edge | horizon, vertical, powerup |
| `crest` | its loudest moment goes on the edge | release |
| `start` | it simply begins there | void |

`cueSheet` now resolves the take that will actually play before computing the
offset, so **whatever Mac picks lands where it should**. The suite asserts the
landing against the ACTIVE take rather than the spine, checks that every take of
an end-aligned layer is the same length (or swapping one silently moves the
hole), and no longer asserts that the collapse stem has a long pre-roll suck —
the synth spine has one, a chosen recording may be a bare implosion, and the
dread hole is made by the buildup dropping out rather than by the hit's own
pre-roll.

**A BLEND IS NOT FREE.** It adds a second voice at full base gain on top of the
first, and Mac's picks lean on it: at the previous 0.45 master his mix peaked
1.080 on arrival. Master is 0.37, set from an offline render of the ACTUAL mix.
Re-render and re-set it whenever the mix changes.

#### The click, found by spectrum (2026-07-19)

Mac, on the wired jump: *"I don't like the clicking noise."* Measuring the
ACTIVE mix rather than guessing put it in one place immediately —
`bh-vertical-fs2`, the CRT on/off recording, carrying **37.7 % of its power
above 4 kHz** where every other stem in the mix sat at 0.0–0.3 %.

It is a take Mac picked himself, and it was still the right call to change the
sound rather than the pick: *no clicking* is a standing direction he has given
twice, and it outranks a take index. Low-passed at 1.1 kHz it keeps its thunk
and a 29 ms attack; the rendered mix now measures **0.0 % above 4 kHz in both
directions**, centroid 140 Hz inbound.

**Filtering is not free either.** Removing that content dropped the mix peak
from 0.89 to 0.47 — the whole jump would have shipped ~5 dB quieter than
intended for no reason. Master 0.37 → 0.70, re-rendered and re-checked. Any
change to the mix, the blends, OR the filtering re-opens the master.

#### Reusing the game's own warp audio (2026-07-19)

Mac: *"I kinda wanna reuse the warp sound buildup."* The right instinct, and it
costs nothing — `warp-charge.mp3` is already LOCKED audio and already the
game's voice for going somewhere. Measured it before assuming: **83 Hz centroid,
0.0 % above 2 kHz** — squarely in the dread register the jump had been rebuilt
into, and its own tail already falls away, which IS the drop-out this sequence
needs before the impact.

- `bh-approach-fs4` — the final 1.94 s of the warp charge, the stretch that
  leads INTO a jump, trimmed to the layer's exact length (approach aligns by its
  END, and the suite asserts every end-aligned take matches) with the fade
  steepened into a clean hole. **This is now the shipped buildup.**
- `bh-release-fs4` — `warp-arrival.mp3`, its sibling, offered on the arrival
  layer for the same reason.

Rendered with it in place: peak 0.881, **0.0 % above 4 kHz**, and the dread hole
measures **−8.9 dB** (a touch deeper than the synth buildup managed). The two
transitions now share a voice, which is worth more than either sounding
individually clever.

#### The screen is CUT, not switched (2026-07-19)

Mac: *"the click on and click off, I wanna use a different instead of TV
clicking."* Both were literally TV: the off was an on/off button recording, the
on was a CRT switch. Filtering the click out of one had treated the symptom.

Replaced with **power cuts**. `bh-vertical-fs3` is a CC0 "Power Down" — 129 Hz
centroid, **0.0 % above 2 kHz**, a 112 ms fall rather than a transient. And the
cut-ON is **that same sound reversed** (`bh-powerup-fs3`), so the screen dying
and the screen returning are ONE voice instead of two unrelated clicks — which
is what the sequence already is, since the arrival is the collapse run
backwards. Measured against the old take, in-page: brightness **0.0003 vs
0.0099**, thirty-three times less.

The old CRT button survives as `fs2` for A/B, and a punchier power-down as
`fs4`. Rendered: peak 0.927 / 0.641, **0.0 % above 4 kHz** either way, and the
cut-off still lands as a 1.57× accent on the dying vertical.

**A search note worth keeping:** Freesound ANDs query terms, so
`power shutdown deep machine` returns ZERO while `power down` returns 206. Long
descriptive queries look thorough and find nothing. Keep them to two words.
