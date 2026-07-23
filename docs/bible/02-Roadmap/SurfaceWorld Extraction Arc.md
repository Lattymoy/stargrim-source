# SurfaceWorld Extraction Arc

**Status:** EXECUTING (opened 2026-07-22, the Gate Housekeeping Arc's locked
decision 5, order set by [[Monolith Survey 2026-07-22]]). surfaceWorld scored
92.2 — an order of magnitude past the field, 230 commits, the user-visible
fault in every whole-repo audit — and fan-in 2, which is what makes it
extractable. Five slices off its own banners, one commit each, every one held
to the same three proofs:

1. **BYTE IDENTITY** — the moved bodies are contiguous byte-identical in the
   new module (the only sanctioned delta is the `export` keyword on lifted
   declarations), proven by diffing the lifted text against the slice.
2. **PARITY 20/20** — the partitioned golden, unmoved.
3. **COVERAGE THROUGH THE SEAM** — the slice's RENDER_FEATURES flag still
   moves its scenario from the new home (`golden-coverage.mjs`).

**The seam doctrine**, set by slice 1: a slice imports pure modules directly;
takes bind-once references to surfaceWorld's stable live world through one
`init` call (placed BELOW every bound declaration — the TDZ taught that on
day one); and receives the few names that REASSIGN over there through a
`sync` pushed at each mutation site. Bodies read plain identifiers and stay
verbatim. No slice imports surfaceWorld back — the registry hoisted to
`renderFeatures.js` precisely so flags never create a cycle.

**Slice order (locked):** wreckRender → surfaceAtmo → extractorRig →
surfaceCombat → surfaceDrive. Then rover (dead prep already done in S6), then
crew-rig. The survey instrument re-ranks after every landing.

---

## Slice 4b — the projectile/FX braid: SHIPPED 2026-07-22

The braid mapped to eight banner-bounded blocks living INSIDE renderMorph
(bolt slugs, impact pops, mortar shells + shock rings, the ship blue booster,
telegraph beacons, sparks + damage floaters, the arena wall, the coup flash +
smash meter) — 524 lines lifted verbatim into one wrapper,
`drawCombatOverlays(P)`. The braid's teeth were the render's own FRAME-LOCALS
(ship pose, posture, ground row, the screen anchor `sgx`): the wrapper takes
ONE pose bag and destructures it first, the sanctioned wrapper-line class,
and every body is byte-identical. Seam widened on the 4a module: the nine
projectile/FX arrays bind once as refs; the combat-presentation lets
(defeat, flashes, wall strike, arena HP, dtReal) join the head push; and
`bankDrop` crosses as a bound FUNCTION — the vacuum-landing block banking
loot is a legitimate sim call from the draw, not a state write. Two boundary
truths surfaced and were ruled: `bladeTrail`'s smear block never moved (it
lives in the PLAYER draw, 4b's neighbour) and stays world-side; and a
doctrine refinement paid for in-page — **refs created MID-FRAME cannot ride
the head push** (roverBuf builds lazily during the render; its mirror was
null on a capture's single frame) — such refs ride the BAG, fresh at the
call site. Parity 20/20 after the fix, zero rebaselining. surfaceWorld:
6,263 → 5,764; surfaceCombat: 937 lines whole.

## Slice 5 — surfaceDrive: RE-SCOPED BY EVIDENCE, 2026-07-22

The thorough survey Mac asked for was run before any cut, and it returns a
verdict rather than a slice. `updateMorph` (1,590 lines) is not a drive
step — it FUSES drive, the combat sim, arrival, and the camera; its
module-write set is 40 names wide and 31 of them are read by the render. The
per-name writer census is the decisive artifact: **every camera/motion let
has three to five writer regions BY DESIGN** — shake from combat, ease from
drive, resets from the flight API, gait from the on-foot path. The motion
mesh has no single owner, so a byte-doctrine slice of "the drive" does not
exist: extracting it per-let demands either mirror machinery wider than the
code it frees, or the real answer — a shared VIEW-STATE OBJECT that every
reader and writer addresses (`V.camZ` for ~500+ sites), which is a rename
refactor across the whole surface, provable only by parity, and an ARC of
its own. That arc is hereby proposed as the follow-on
([[SurfaceView Arc]] when opened), with today's census as its opening survey. Pretending
the drive slices on the current doctrine would have spent the byte guarantee
that made slices 1–4 safe, and the guarantee is the arc.

**Arc ledger at close of the sliceable work:** surfaceWorld 7,378 → 5,764
(−1,614 across five shipped cuts); four sovereign modules born (wreckRender
317, surfaceAtmo ~430, extractorRig 357, surfaceCombat 937); every moved
line byte-provable; the golden NEVER re-cut; parity 20/20 at every landing.

## Slice 4a — surfaceCombat (the clean half): SHIPPED 2026-07-22

The combat render is BRAIDED through the morph render — player and enemies
share one buildWalker pipeline, and the projectile/FX draws interleave with
the player's own — so slice 4 split on judgment: 4a lifts the clean pieces
and proves the seam before the braid is touched. `src/space/surfaceCombat.js`:
`drawEventRing` (its flag consult moving with it), `drawEnemyActor`,
`drawCombatEnemies` — 264 moved lines byte-identical. The SIM stays whole:
wave state machine, slam timings, projectiles, damage — the 1:1 law with the
dungeon untouched, and the slam/charge constants both halves read BIND across
the seam rather than fork (SLAM_ROCKET/STRIKE/REC, LANCER_CHARGE, ENEMY_HP).
The enemy render buffers and palette (created beside roverBuf, whose geometry
they share) stay at their creation site and ride the head push as refs.
First parity run: 20/20 — the ticked COMBAT sims, the golden's most
sensitive group, held through the seam with zero incidents. node-markers'
shared-primitive law now reads both sides. surfaceWorld: 6,489 → 6,263.
83/83 suites, all five flags proven. **Remaining for 4b:** the projectile/FX
draw braid (bolts, enemy bolts, shells, sparks, floaters, slam telegraph,
defeat wash) — interleaved with the player morph render at ~3557–3700 and
beyond; cut when the drive slice's survey clarifies which side of that seam
the morph render itself lands on.

## Slice 3 — extractorRig: SHIPPED 2026-07-22

`src/space/extractorRig.js` (357 lines): the baked machine and everything
that draws it — the EXA atlas, `loadExtractorAtlas` (exported back: the
placement logic calls it "first moment the machine can be needed"),
`extractorCell`, and the three inline draw blocks lifted verbatim into
wrappers: `drawExtractorCountdown`, `drawExtractorRing`,
`drawExtractorSprite` (the baked-or-primitive chain whole, guards included —
the flag consult moved with the pixels). 303 moved lines byte-identical
inside the three sanctioned wrapper declarations. The machine's LOGIC — the
state walk, wave commits, deposit maths, and the countdown TIMINGS the
update loop also ticks against — stays in surfaceWorld; CD_LABEL/CD_TICK/
cdDigit are the shared display math and bind once across the seam rather
than fork. Logic state the pixels read (extractor, cdRing, depositNode)
rides the ONE head push with the view — the slice-2 doctrine paying off
immediately: slice 3's seam went in clean, first parity run 20/20, no
ordering incident. surfaceWorld: ~6,760 → 6,489 lines. 83/83 suites, all
five coverage flags proven from the new layout.

## Slice 2 — surfaceAtmo: SHIPPED 2026-07-22

`src/space/surfaceAtmo.js` (~430 lines): the arrival-atmosphere deck whole —
the layered-cloud config and palettes, cloudLayers/cloudSeed state,
`cloudTileBuf`, `buildCloudTex`, `tintCloudTex`, both palette pickers,
`primeArrivalClouds`, `buildArrivalClouds`, the pure `cloudFieldPlacement`,
`renderArrivalAtmo`, and `configureAtmo` (the createSurface reset lines,
moved verbatim into an export the caller now invokes as one line). 370 moved
lines byte-identical. GAS_CRUISE moved WITH the deck (it is the cloud band's
cruise altitude); the flight code imports it back. `primeArrivalClouds` and
`cloudFieldPlacement` re-export through surfaceWorld so surfaceScene and the
cloud-motion gate kept their bindings; the gate's source-tie followed the
code to the slice.

**Two lessons became doctrine here.** First, the VIEW-PUSH upgrade: the
per-frame view names (nowT, ZV, HORIZON, T_CT, T_HS, camZ, camShX, BW) are
re-derived every frame, so per-site sync scatter is noise — both slices now
receive ONE combined push at the head of renderSurface, before either branch
draws. Second, the ordering proof that forced it: the first cut pushed at
the two gctx sites, the GAS branch drew the deck one line before its push,
and single-shot parity captures read the PREVIOUS scenario's view —
GAS/jovian moved and ONLY GAS/jovian, exactly the partition's promise (the
break named its group, `--update ATMO`, and the fix restored 20/20 with zero
rebaselining). Also on the record: slice 1's ZV bind-once was quietly wrong —
ZV eases per form — and slice 2's lint surfaced it; ZV now rides the view
push for both slices. GAS_RAMPS was misattributed to terrainKernel by the
origin scan (it lives in celestial/palette) and the module loader said so at
once. The TDZ taught its day-one lesson a second time (buggy declared after
the first init placement); both inits now live together below everything
they bind. surfaceWorld: 7,140 → ~6,760 lines. 82/82 suites, parity 20/20,
all five coverage flags proven from the new layout.

## Slice 1 — wreckRender: SHIPPED 2026-07-22

`src/space/wreckRender.js` (317 lines): the WRECK SITES render block (caches,
the four distance/anchor constants, WRECK_PAL), `wreckSpotOk`, `wreckFaces`,
`drawWreckPlume`, and `renderWreckSites` — 272 moved lines, all three spans
contiguous byte-identical. Placement stays in wreckSites.js; the interaction
half (reach, loot, claim, found-morph entry) stays in surfaceWorld, importing
`wreckSpotOk` back across the seam because both halves must agree on the same
ground question.

Seam as built: direct imports from six pure modules (wreckSites, morph/wreck,
morphgen, morphbody, rover, terrainKernel); bind-once `initWreckRender` with
eleven references (cam, buggy, SEED, ZV, ROVER_SCALE, isFlying,
depthClipDraw, projX, projY, inRiverCorridor, claimedSites), placed below
`claimedSites` after the TDZ fired on first placement; live `syncWreckView`
for gctx (two per-frame set sites), BW + BH (sizeBuffers), gasGiantMode (one
site). BH was the one free variable the dependency scan missed — lint caught
it, the seam grew by one name.

Gates crossed the seam with the code: `wreck-render.test.mjs` now reads both
sides and names which side each assert lives on (sprite internals in the
slice; the running-clock call site and the tod constant in surfaceWorld);
`cave-mouths.test.mjs`'s shared-lava-verdict law reads `wreckSpotOk` from its
new home — the law now literally spans the seam, which is what it is for.
`render-features.test.mjs` widened its consult field to the whole space dir.

surfaceWorld: 7,378 → 7,140 lines. 82/82 suites, parity 20/20, all five
coverage flags proven from the new layout.
