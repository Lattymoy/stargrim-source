# Procedural Morphs

**Pillar:** this system serves Pillar 3 of [[Game Vision]] — morphs are the main gameplay mechanic; procedural planets and procedural morphs are the same idea on two axes. The genome is how every machine in the world gets a body.

**Status:** LIVE in the morpher editor (2026-06-11). **Files:** `prototypes/morphgen.js` (the genome engine: palette / fx / details / shape / anchor windows), `prototypes/morphbody.js` (the body layer: buggy chassis + bot anatomy genomes), `prototypes/morpher-editor.html` (PROC GENOME panel), `prototypes/rover.js` (plasma hook + the `mkAnatomy` mapper and its threading), `test-harness/tests/morphgen.test.mjs` (21, in `test:fast`). **Gallery:** `public/visual-changes/proc-morphs/`.

One seed = one machine identity expressed across all three Morpher forms (Ground Vehicle / Bot / Spaceship). The genome carries a shared palette, an effects block, an archetype family, a rarity tier, a silhouette, a per-form detail loadout, and a callsign. `generateMorphSpec(seed, {tier?, archetype?})` is a pure function: the same seed is the same machine forever, shareable as a number.

## Design contract

- **Purely additive.** The locked hand-built Morpher is the baseline and is never altered. The genome supplies a palette the existing builders consume, appends EXTRA faces on top of their output, and scales the finished face set. BASE mode = `makePalette('ALLIANCE')`, no details, no shape. The harness proves the restore path byte-identical.
- **NORMAL tier keeps the locked identities:** plasma blade cyan `[125,232,243]` and warm lamp `[255,236,170]` are untouched below ALIEN.
- **Anchor-by-scan.** Details locate themselves by scanning the live face set per build, so Mac can keep retuning the locked geometry and the details ride along with no constant going stale.

## Genome anatomy

`{ seed, name, archetype, tier, theme, palette, fx, shape, details }`

- **Palette:** HSL harmony engine (mono / analogous / complement / split / triadic / clash) places hull, accent, and trim hues; metals warm or cool; glass tints against the scheme; derived through the same mapping as `makePalette`. EXOTIC may roll an iridescent two-tone hull.
- **fx:** 4-stop flame ramp (classic / hot / smoky / cold / radiant / exotic dual-hue) consumed by the editor's plume + aft-burn sites via the `FLAME` ramp; `plasma`/`plasmaHot` ride `C` into the blade; `lamp` + `glow` for lights and emissive details.
- **Archetypes (10):** VANGUARD, DUNERUNNER, RAZORWING, IRONCLAD, SPECTRE, CORSAIR, AURELIAN, TIDEBREAKER, EMBERWORN, NULLDRIFT. Each biases hue bands, harmony weights, flame character, silhouette ranges, per-form detail pools, and the callsign voice (prefix + numeric + core, e.g. `MAUL-29 OXHEART`).
- **Tiers:** NORMAL / ALIEN / EXOTIC roll 68 / 26 / 6 on random. Higher tiers widen saturation, unlock wild flame hues and plasma recolors, raise the detail budget (2-4 / 3-5 / 4-7 per form), and permit asymmetric pieces.
- **Details (17 kinds):** antennaMast, bannerMast, bullBar, canards, crestFin, dorsalFin, emblemGlow, exhaustStack, hornPair, hullBlisters, lightBar, noseProbe, padRidge, shoulderSpikes, sideFins, spoiler, wingBlades. Every archetype pool entry has a matching emitter (harness-checked by emission).
- **Shape:** `{scale, height, width}` multiplies the finished face set about the ground plane plus the live form's pose anchors (feet, fists, blade, muzzle, nozzles, wingtips, gear) in lockstep, so plumes and smears stay welded to the scaled body. `atkLunge` rides the scale.

## Placement architecture (the part that took blood)

Attachments **seat flush on faces**, never on vertices, never at interpolated window coordinates. `scanWin` collects per-window extents plus the fully-inside faces grouped by axis normal (up / down / ±x / ±y), each as a seat record `{centroid, half-extents, area}`. Emitters pick the seat nearest a target (small area bonus so studs prefer real plates), clamp their footprint to the seat plate, and dedupe seats per row so pipes never stack. Studs/masts/stacks stand on UP faces; spikes/fins sprout from OUTWARD faces along their normal; plates mount on FORWARD faces.

Five bugs this architecture had to defeat, all now harness-locked:

1. **Window boxes lie under animation.** A posed bot's window union is wider than its solid body; anything placed inside the union floats. (Vertex snapping was tried and rejected: a box centered on a corner vertex touches at a point and still hangs in air.)
2. **Whole-model extremes are limb-dominated.** A toe out-reaches the chest; bot chest/back windows now frame off the torso mass.
3. **The guard fists live inside the naive shoulder window** (|y|>3.4, z~12) and breathe; the window is x-clamped to the pauldron band.
4. **Normal sign is not side.** A left pauldron's INNER wall has a +y normal; a spike seated there stabs inward across the body. `sideSeats` filters by centroid side everywhere ±y seats are consumed.
5. **Builders share corner arrays between adjacent faces.** Scaling per face-reference compounds shared corners (`scale^refcount`) and warps the body; `applyShape` dedupes points with a Set. The buggy/wheel discs are n-gons, so seat centroids divide by true point count.

## Body layer (morphbody.js)

The genome builds the machine itself, not a dressed copy of the locked one. Eight buggy chassis families (SCARAB survey, WEDGE racer, BRICK hauler, SKIFF runner, CRAWLER rock-rig, LONGHAUL land-train up to 10 wheels, BULLNOSE ram, MANTIS pinch-waist) as parametric loft stations with per-family cross-section character. **Lift** scales with tire size (`liftZ = lift * (1.0 + R * 0.8)`): the raised hull opens a gap that gets real running gear (axles spanning each pair, struts climbing into the belly) and the fender treatment switches from a hugging arch to a body lip once the wheel drops away. Bumper styles (PLATE / TUBE / BLADE / NONE), archetype kits, and a 1-3 piece accessory roll (mud flaps, rock sliders, roof basket, snorkel, winch, fuel cans, side pipes, ladder, beacon) with archetype + lift affinities. Paint LAYOUTS (SOLID / STRIPE / TWOTONE / PANELS / NOSE) are chosen per face during the loft, so schemes follow the hull geometry. Suspension tags stay contiguous 0..n-1 at any wheel count; the editor sizes its susp array from the live body.

## Bot anatomy (rover.js mapper + morphbody genome)

The genome reshapes the walker's SKELETON through `mkAnatomy(dims)` in rover.js: spine zones stretch independently (legs / pelvis / chest / head), widths scale per band (hips / chest / shoulders), and nine dims (`legL legT hipW torsoH chestW shoW armL armT headS`) thread the hip joint, IK segment lengths, member tapers, the shoulder anchor, and the weld's rest frame. Five families (WARDEN at zero jitter IS the locked bot; JUGGERNAUT, STALKER, SCOUT, BULWARK) set dim centers the seed jitters around, tier-widened.

**Locked contracts, held by construction:** dims absent = mapper absent = the locked bot byte-for-byte (harness-baked reference). The gait cadence (`Shalf`/`SFRAC`, the surface-view lock) is never touched -- the IK absorbs anatomy. The WELD's rest frame mirrors the live carry base anatomy-true (shoulder, hand, and segment lengths all mapped identically), so the carry read reproduces Mac's locked dial EXACTLY on every body: tip-vs-palm fwd/rise constant to 0.02 across the dim extremes, blade-vs-forearm angle constant to 0.002 rad. The detail layer's bot anchor windows remap through the same spine math, so studs and spikes seat correctly on stretched frames. Fist size stays locked (grip and weld precision).

## Ship frames (rover.js mapper + morphbody genome)

The genome reshapes the ship's AIRFRAME through `mkShipFrame(dims)` in rover.js, the anatomy mapper's sibling: the long axis stretches in zones (nose cone forward of 12.5, fixed mid, boat-tail aft of -14), widths band at the wing seam (fuselage width inside 3.4, wing span outside), height scales whole, and **sweep** is a fold-weighted shear applied as a final pass -- the wings visibly rake back as they deploy, and forward sweep is a legal roll. Six dims (`noseL tailL fusW fusH span sweep`); five families (KESTREL at zero jitter IS the locked ship; DART interceptor, MANTA flying wing, BARGE hauler, LANCE needle).

**Locked contracts:** dims absent = mapper absent = the locked ship byte-for-byte (harness-baked 3-pose reference, including mid-fold). The fold choreography is untouched -- every dst target maps through the same frame, so the unfold stays coherent at any anatomy. The nozzle trio, wingtips, and gear pose refs ride the frame (and the sweep shear), so the editor's plumes, trails, and touchdown stay welded. Raw bell geometry (throat, lip, burn face, thrust rims) threads the mapper explicitly. Shared corners shear exactly once (the applyShape lesson, applied at birth this time).

## No-two-alike arc (2026-06-11, Mac's brief: "no 2 Morphs should look alike")

The sameness diagnosis: every prior layer varied scalars on a fixed topology -- the eye reads silhouette first, and the silhouette never changed grammar. This arc multiplies three orthogonal TOPOLOGY axes over the family system. **Stage 1:** the grammar (`body.buggy.grammar`): CONSTRUCTION (ENCLOSED / OPENFRAME / FLATBED, family-weighted), CAB (FRONT / MID / REAR), SUPERSTRUCTURE (none / crane / tower / tanks / hump, kit-affined) with legal per-side asymmetry (`superSide`). All fields roll at once from the **append-only fork** so every seed's machine is pinned for the whole arc; the buggy anchor windows went extents-relative so extremes scale instead of slipping. **Stage 2:** OPEN-FRAME construction: a tall chassis-rail web on the axle line with crossmembers, the family loft **cropped to a cab pod and perched on the rails** (the family's cross-section survives -- a SCARAB open rig still reads SCARAB), an exposed powerplant at the opposite end (hull-channel block, livery-accent head cover, a burning top glow spine, twin upswept stacks with hot tips, radiator face), curated extras, cab-end headlights. The first iteration buried the skeleton dark-on-dark behind the wheels -- the fin lesson reapplied: presence first, then detail. Stages 3-6 (cab-position variety beyond OPENFRAME, FLATBED, superstructures, extreme regimes + the population contact sheet) consume the already-pinned grammar.

**Stage 3 (cab positions):** `addCanopy` gains `(dx, topAt)`: the canopy cluster shifts to the cab zone and **seats on the local hull line** via `stationTopAt` -- a rear cab on a tapered tail sits low, where a fixed-height anchor floats the moment the cab moves. dx 0 with no sampler is the authored path byte-for-byte (ENCLOSED FRONT machines, including baked-ref #10, are untouched). REAR cabs **mirror the kit to the bow deck** through a temp emitter (x negated, winding reversed, normal x flipped, so lighting holds) -- the dump-truck inversion: same family, opposite grammar. The shift also fixed a latent open-rig bug the floater gate could not see (it only audits the detail layer): open-frame canopies anchored at fixed L-fractions and floated over the open frame whenever the cab left FRONT; they now seat on the pod. Harness: glass-centroid ordering FRONT > MID > REAR on enclosed bodies + pod containment on open rigs.

**Stage 4 (FLATBED):** the working truck. The family loft crops to a cab (FRONT, or MID with twin decks and a deliberately tight span -- half-body cabs read enclosed), the chassis runs a **planked** steel deck with stake posts and a headboard, and the kit rides the deck as **visible cargo**: emitted at its authored crown anchors through a temp emitter, then roof-anchored mass drops to the plate while body-anchored pieces (the bow winch, low skirt roots) stay put (translate iff a face's max z reaches the crown band). Two fixes earned along the way: the deck ships as PLANKS, not one slab, because window scans only mint seats from faces fully inside them -- one long plate spans past the rear band and the tail loses every real seat, sending spoiler struts up the stake posts (root-caused by numerical trace: strut corners overhanging a 0.26 post top read as the floater gate's 0.38). And `pickSeat` gained a **sliver guard**: sub-0.35-area seats lose to real surfaces wherever real surfaces exist. Plank tops alternate the accent hue with a guaranteed steel lift; the deck is the construction's identity and must read on every palette, including deliberately dark liveries.

**Stage 5 (superstructures + asymmetry):** silhouette-breaking mass, not greebles. Four kinds -- CRANE (pedestal, king post, counterweight, a stepped boom with a real reach, hot tip, cable and hook), TOWER (two-stage column, accent platform, head house, lit beacon), TANKS (banded drums with accent end caps; asymmetric rolls put one BIG drum on a side with a small auxiliary opposite), HUMP (machinery whale-back with vent stack and spine slit) -- mounted per construction: the enclosed hull roof via `stationTopAt`, the open frame's rails in the pod-engine gap, the flatbed deck behind the headboard. All dims scale body-proportionally (`k = W/6` floored): a crane on a land-train is a land-train crane. `superSide` is consumed: the population's first legal asymmetry. The first sizing read as greebles against the brief's silhouette bar; v2 is the scale pass. The harness measures **differentially** -- the same seed rebuilt with the superstructure suppressed is the baseline, so canopies and masts cannot fake the reading (a lesson from this stage: a naive above-the-crown smoke was vacuous for exactly that reason).

## Stage D: liveries + plume profiles + the buggy paint polish (2026-06-11)

**Buggy paint polish.** The loft painter gained a texture layer every layout wears: a rocker **grime band** (palette-independent darkening, the machine sits IN the world) and deterministic per-station **panel jitter** (adjacent panels never render as one unbroken sheet -- at sprite scale this is the texture). The layouts were reworked: STRIPE is a true lengthwise spine stripe (the crown quad, framed by clean shoulders); TWOTONE is a hard waistline BY RING SEGMENT (crown + shoulders clean, mid-sides accent, lower sides trim into the rocker -- geometric, so the seam renders on every family where a height-band test misses on coarse quads); PANELS alternates bays with a stronger value step; NOSE wears a trim ring at the break.

**Cross-form liveries.** `emitLivery(faces, form, spec, C)` in morphgen: a window repaint over the live faces, run by the editor before the detail pass. Faces whose base color reference-equals a hull channel swap to the accent inside the layout's zone; geometry is never touched, shaded (mixc) faces are never touched, MONO and the locked machines pass through verbatim. Bot layouts GUARD (pauldrons + greaves + boots, the anatomy windows), CORE (chest), DUO (waist-down); ship layouts NOSECONE / TIPS / SPINE / TAILBAND (frame-mapped windows, scaled by the fold's end grow K = 1.18).

**Plume profiles.** Every archetype burns differently: `fx.plume = { len, wid, flick }` voiced per archetype (EMBERWORN long-wide-ragged, RAZORWING long-thin, NULLDRIFT a short tight whisper -- near-dark by voice, its flame ramp runs violet), tier-jittered, threaded through the editor's nozzle-trio streaks and the bot's sole/gauntlet boosters. Flame COLOR was already genome-driven (fx.flameStr); the profile completes the signature.

**Seed stability.** Stage-D rolls (both paints + the plume) draw from a **forked stream** (`mulberry(seed ^ 0x9e3779b9)`) and consume zero main-stream draws: the main stream's draw order is a compatibility surface, and every previously shipped showcase seed still rolls the same machines (proven in-session for #1/#2/#4/#5/#9).

## Audit + playtest (2026-06-11, Mac's fin catch)

Mac reported a tall tail fin missing on the ship. Numerical census proved both fins exist in every build (BASE and all frame families); git -L traced the read failure to the de-box pass (176375f), which tapered the fins into thin blades whose side faces blend to `hullD` at full deploy -- dark-on-dark, the far fin vanishes at rear-quarter angles. Fix (Mac's eye judges, before/after in the gallery): fin sides hold the **accent** channel instead, and both fins gain **nav-light tips** -- aviation-true, and they mark both fins at any angle on any genome palette. The rest of the audit ran clean: 420-build numerical sweep (60 seeds x all forms x mid-folds x weapon poses, no NaN, no explosions), live playtest of fold transitions on proc dims (coherent; the fold-weighted sweep visibly deploys), combat with the greatsword welded throughout, ship thrust and gear. No other defects.

## Design pass (2026-06-11)

A loaded-seed contact sheet per family (extras + lift + EXOTIC detail budgets, 8 buggies + 5 bots) drove a defect catalog and root-cause fixes:

- **Standing details never plant on canopy glass.** Seats now carry their face color; masts, stacks, banners, light bars, and emblems filter through `solidSeats` (palette glass is reference-shared, so identity is the honest test). A mast through a bubble pod reads broken; now it cannot happen by construction.
- **The light bar is a cab accessory, never a wing.** Hull-top plates on proc bodies are huge, so the seat-lip clamp alone let the bar grow into a full-width plank. Absolute cap 2.4 half-width alongside the seat and window clamps.
- **Spoiler wing absolute cap** (3.4 half-width) as prophylaxis against huge rear windows rolling huge wings.
- **Deck emblems read as livery**: the bar runs along the seat plate's long axis at 2.2:1 where the plate allows; on squarish plates it settles as a power-core panel, which reads intentional at sprite scale.
- **Verdicts, not just fixes:** the lift read on big rubber (wheel tops above the belly swallowing the gap) is physics-honest monster-truck stance — kept. The bots survived the pass clean; the anatomy-aware anchor windows from stage 4 did their job under every family's dims.

## Editor (PROC GENOME panel)

`BASE` (restore the locked baseline) · `RANDOM` · `◀ SEED` / `SEED ▶` · `TIER:` cycle (ANY/NORMAL/ALIEN/EXOTIC, forces the roll) · `ARCH:` cycle (ANY/each family) · `COPY SPEC` (paste-ready JS literal) · tap the GENOME readout to LOAD a seed. The buggy is baked once at apply (static); bot and ship are dressed + scaled per frame on the freshly built form, so details ride the gait and the morph fold.

## Harness invariants (`morphgen.test.mjs`, 14)

Determinism; 500-seed structural sweep; forced tier×archetype grid; 68/26/6 distribution; well-formed faces for every archetype × form; ground-contact preservation; shared corners scale exactly once; NORMAL keeps locked plasma + lamp; paste-ready summary; **no floaters** (every detail kind, solo, per archetype × form: root distance to base-face AABBs < 0.35); `sideSeats` inner-wall exclusion; BASE restore byte-identity.

## Not idempotent by design

`emitDetails` appends and `applyShape` transforms; both are once-per-build operations. The editor rebuilds bot/ship every frame and rebuilds the buggy at every apply, so nothing accumulates. Do not call either twice on the same face list.
