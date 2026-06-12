# The Blight

**The Blight** is Stargrim's enemy faction (named by Mac, 2026-06-11): the hostile life the
morph fights on procedurally generated surfaces. Pillar-3 adjacent — enemies exist to
pressure form fluency.

## The body language (v5 redesign, vision-grounded)

The Blight is the morph's antithesis: the machine is clean Alliance white + cyan; the
Blight is void-dark corrupted organism. Violet-black chitin that stays menacing under any
sun, with THE CORRUPTION as its light: kind-colored veins threading the shell, pulsing,
heating with aggro and attacks. A vertebral dorsal ridge runs the spine. Every attachment
grows from a SOCKET (raised chitin boss, corruption-lit rim) -- parts belong to the body.
Detail per family: horn collar rings, fin rib spines, tendril glow beads, pods on vein
stalks, tail barbs, wing finger spars, crystal hot cores, maw teeth, plate rims. Dials:
corruption, ridge, pulse, per-slot curve. Effects: corruption aura + rising motes. Aggro is readable at a glance: the eye swells and runs hot, the spikes raise, the body
lifts. Locomotion is hover (glowing under-vent) or legged scuttle, with the hopper kinds
adding a ballistic crouch-spring-squash cycle.

## Kinds (initial three, from surface combat)

| Kind | Eye | Frame |
| --- | --- | --- |
| Orbiter | cyan | small hover, 4 spikes |
| Shooter | amber | broad hover, 6-spike crown |
| Hopper | violet | legged, 4 scuttle legs, hop cycle |

## Attachments + attacks (v2, 2026-06-11)

Two attachment slots (A back arc, B crown line), six families each: spikes, horns, fins,
tendrils (live sway), pods (kind-glow sacs), plates. Ten part families (v4 adds tail with stinger, beating wings, crystal shards, a gaping
maw), tiers (minion/elite/boss), a twitch personality dial, and three persistent species
slots. Nine attacks with honest windups
(telegraph = half the move): lunge, slam, volley, charge (eye gathers then DISCHARGES a
bolt), spin (two full turns, parts as blades), erupt (sinks below ground then bursts with
debris), roar (rears back then rings a nova shockwave), sting (the tail coils then whips over),
beam (a sustained ray, recoil walking the body back). ATTACK TEMPO dial scales the
telegraph (the difficulty knob). Sprite buffers doubled across Blight/Morpher/surface-view
(the 'invisible square'); surface-view anchor moved ratio-exact 27->54. Eyes 1..3. The editor plays attacks on tap and RANDOMIZE rolls coherent species.
Exports: atkPitch/atkLunge/eyeBoost/discharge + eyeList.

## The Blight Editor

`prototypes/blight-editor.html` — the enemy workbench, same shell language as the Morpher
Editor (stage + orbit/pinch, kind presets, anim toggles IDLE/MOVE/AGGRO/HOP, full design
dial set, COPY BLIGHT TUNING contract). The model lives in `prototypes/blight.js`
(`buildBlight(C, pose)` through the shared face painter; `blightPose` exports eye/top/lift
anchors for renderer effects). Units match the Morpher's world (the bot stands ~20; a
standard Blight body is ~7-9, hovering ~3 clear).

## The Arena (combat integration, 2026-06-12)

The editor fights with the game's own functions: the arena consumes src/space/combatCore.js
(the same module surface-view runs), so bench combat equals game combat by construction.
ENTER ARENA spawns the player bot (rover.js walker, sword or heavy bolt) versus the current
design as live foes. Kind AI drives the real attack envelope (orbit: lunge/spin at 26;
shooter: charge/volley/beam at 40; hopper: slam/sting/erupt at 18); telegraphs scale with
the tempo dial; melee lands by range, charge/volley travel as shots, beam is a sustained
corridor ray. Stick movement, knockback via bounceInArena, HP pips + player bar, kill
bursts + respawns. Encounter types v1 = foe count (1/3/5) x formation (ring/line/ambush);
ZoneRuntime wave encounters are the v2 candidate.

THE SHARED COMBAT LAW (2026-06-12, supersedes the 1:1 transcription): all
behavior-defining combat constants and formulas live in src/space/combatCore.js; BOTH
surface-view and the arena consume them. Identical by construction. 19 contract tests in
the harness lock the law -- tuning happens in ONE place and drift breaks tests, not play.

THE SHARED COMBAT LAW (2026-06-12, supersedes the 1:1 transcription): all
behavior-defining combat constants and formulas live in src/space/combatCore.js; BOTH
surface-view and the arena consume them. Identical by construction. 19 contract tests in
the harness lock the law -- tuning happens in ONE place and drift breaks tests, not play.

1:1 pass (2026-06-12): arena combat now matches surface-view exactly -- stopped-gated
combo with grace persistence, turn-rate facing (sword 12 / cannon 30), direct-add
knockback with exp(-4t) drag, world-freezing hitstop at the clock source, HB as slugs in
flight (speed 340, impact carries the punch), slash swipes, damage floaters, cam kick.
All constants cited to surface-view line numbers in the commit.

Audit pass (2026-06-12): step-in ported (windup advance, surface-view parity); arena foes
carry the full telegraph visuals (always-on eye glow, discharge flash, nova ring, erupt
debris); roar in the hopper kit with AOE; six newest dials sync on preset/randomize/load;
COPY emits tempo; particle pools capped. Known bench behavior: switching kind or design
mid-arena live-swaps the palette and keeps existing foe HP -- RESET respawns clean.

Design flow: Mac tunes in the editor → COPY emits `{ kind, d }` → values bake into
`BLIGHT_KINDS` as the locked species. Surface combat adoption of `buildBlight` (replacing
the bench dummies) is the follow-up arc.
