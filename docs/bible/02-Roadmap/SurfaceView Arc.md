# SurfaceView Arc

**Status:** COMPLETE (V4 shipped 2026-07-23 — all four staged stages plus
V3.5, locked to landed in one day). (locked by Mac 2026-07-23 — "do what's next" — and V1
shipped the same day; proposed 2026-07-22 by the extraction arc's slice-5
survey). The [[SurfaceWorld Extraction Arc]] closed its sliceable work
with the drive un-sliced — deliberately, on evidence — and this arc is the
shape the evidence demands.

Related: [[SurfaceWorld Extraction Arc]] · [[Monolith Survey 2026-07-22]] · [[Gate Laws]]

---

## V1 — the object exists, the seams retire: SHIPPED 2026-07-23

`src/space/surfaceView.js` exports the ONE object, `V` — 31 view and
presentation names with their ownership rules in the header. All four slices'
mirror-let blocks and sync functions are DELETED (107 seam lines gone) and
every mirrored read renamed onto the object: 48 names across the four slices,
including two `${}` template-interpolation reads the first rename pass's
string masking protected and lint surfaced (the interpolation class got its
own sweep across all four). surfaceWorld's four head sync calls collapsed to
one `Object.assign(V, {...})` at the same proven early site, plus one
leftover boot-time wreck sync deleted. The two extraction-arc boundary rules
carry over unchanged and are stated in V's header: mid-frame refs (roverBuf)
and renderMorph's frame-locals stay on the pose bag, never on V. One gate pin
followed the spelling (wreck-render's `N * ZV` → `N * V.ZV`; the law
unchanged). **Proof: parity 20/20 — re-verified after prettier — coverage all
five flags, 88/88 suites with the exit read bare.** V1's payoff is
structural: the slices no longer hold private copies of the view, so V2's
writer migration touches one object, not four mirrors.

## V2 — the camera cluster's writers migrate: SHIPPED 2026-07-23

The thirteen camera/view names (camZ, camVert, camBob, camBobV, camShX,
camShakeAmp, camKickX, camKickY, camTilt, ZV, T_CT, T_HS, HORIZON) now LIVE
on V — the world-side lets are deleted, every writer in the four-region mesh
(combat shake, drive ease, flight-API resets, on-foot gait) and every reader
renamed in one pass. Boot semantics preserved by two boot-assign lines
(V.camTilt = TILT_EXPLORE; V.T_CT = cos of it) with T_HS's flat 1.25 trued
in V's own defaults; the head Object.assign dropped the migrated rows. The
one structural subtlety: rasterTerrain's options payloads pass these names
as OBJECT KEYS — the lone-shorthand rows became explicit `name: V.name`
before the general rename ran, so the pure raster's contract (which
near-clip.test builds by hand) never moved. The V1 machinery carried it:
string masking, comment skip, key guard, the interpolation sweep — and the
13-name rename across a 5,700-line file landed with ZERO lint errors on the
first pass. Proof: parity 20/20 twice (post-rename and post-prettier),
coverage all five, 88/88 bare-exit. Remaining stages: V3 (motion / figure /
park cluster), V4 (the drive step moves as a function of V).

## V3 — the motion / figure / park cluster: SHIPPED 2026-07-23

Thirteen more names onto V: onFoot, parkX/Y/parkHeading, figMov/figPhase/
figRun, arrivalT, exitT, arrivalColX/Y, dtReal, dtScene. Eight world decls
deleted (all trivial inits — no boot-assigns needed this time), the head
assign dropped its three migrated rows, and the census's `heading` proved a
ghost: no module decl exists (its fourteen writes were locals and enemy
fields), so it left the list. Two defaults TRUED on V itself: arrivalT and
exitT initialise to null, not 0 — the V1 zero never bit only because the
head push preceded every read, and V3 removes that safety net by making V
the storage, so the nulls had to be right. Zero first-pass lint errors
again; parity 20/20 twice; coverage all five; 87/87 bare-exit. **The census
is now fully dissolved**: every name in the four-region writer mesh lives on
one object, and residency has stopped mattering. What remains for V4 is the
payoff move — updateMorph and the flight API relocate as functions of V,
which is now a MOVE again (the class of change the extraction arc's
byte doctrine already knows how to prove).

## V3.5 — the head push dies; V is sole storage: SHIPPED 2026-07-23

The V4 survey (recomputed on current text, per Mac's no-guesswork order)
found the last barrier: updateMorph and the flight cluster still wrote 23
bare world lets (the combat sim + weapon state) and read four reassigned
ones — and 22 names lived double, on V by push and in the world as lets.
V3.5 ends the double life: **41 names migrate in one pass** (the 22
push-era, the 23 writes, PLAYER_COMBO / fieldGrid / playerWeapon / surf),
35 declaration statements deleted assert-covered, one mixed multi-let
surgically split (the enemy quad left roverBuf's statement, which stays),
one boot-assign (PLAYER_COMBO = GREATSWORD_COMBO), and the head
`Object.assign(V, ...)` — the V1 push itself — DELETED. V is now the sole
storage for 72 names; nothing mirrors anything.

Machinery lesson paid for: the lone-shorthand pre-pass assumed object
context and broke a multi-line CALL-ARGUMENT list (`turnToward(...,
combatFace, ...)`) — one site, caught by the parser, the audit then
confirmed the four other conversions were genuine payload keys. Seven gate
pins across three suites followed the spelling (extraction-loop,
node-markers, surface-quality-contract), laws unchanged. Proof: parity
20/20 twice, 85/85 bare-exit.

**The V4 census, banked for the move:** the drive cluster =
updateMorph (1,588 lines) + eleven flight/drive functions
(resetMorphState, startArrival, isArriving, flightDebug, isExiting,
canTakeOff, startSurfaceExit, doJump, walkerLaunchBlast, morphInput,
shipFlightMotion). Its seam, fully classified on evidence: ~30 const
binds (tuning constants + the mutable arrays by stable ref), ZERO bare
scalar dependencies remaining, and a bind-once FUNCTION seam of the
world-sim calls that stay behind (killEnemy, vacuumDrops, releaseArena,
spawnArenaEnemy, spawnEventMarker, stepExtractor, extractionTargetX/Y,
projX, projY, driveFigure, inCaveHole, inDeepWater, wheelOffsets,
bakeWorkerTick — the 4b bankDrop precedent, at scale).

## V4 — the drive moves as a function of V: SHIPPED 2026-07-23 (ARC COMPLETE)

The move the arc was priced against. `src/space/surfaceDrive.js` (2,113
lines): updateMorph whole (1,590 lines — drive, the combat step, arrival,
the camera compose, exactly as fused, because V made the fusion portable)
plus the eleven flight/drive functions, 1,899 moved lines byte-identical
(sanctioned deltas: ten export keywords). The world's tail export list now
RE-EXPORTS the nine public names, so surfaceScene, the parity page, and
every other consumer never changed a character. The seam, at the scale the
census promised: 64 bind-once names (nine physics constants the first lint
pass surfaced as multi-decl riders, the tuning constants, the arrays and
objects by stable ref) plus the fifteen world-sim FUNCTIONS that stay
behind — the 4b bankDrop precedent applied fifteen times — and 55 module
imports discovered by lint, never guessed. Two placement traps sprung and
were caught: the init landed inside vacuumDrops' body (functions hoist and
never belonged in the max-decl computation; parser-legal, semantically
fatal, caught on inspection) and cave-entry's gate already bound `drive` to
morph/drive.js in a later section (the seam read took its own name). Three
gates now read both sides. **Proof: byte identity twice, parity 20/20
twice, coverage smoke through the moved drive, 85/85 bare-exit.**

**The arc's ledger:** surfaceWorld 7,378 at extraction-arc open →
**3,824** at SurfaceView close. Six sovereign modules (wreckRender,
surfaceAtmo, extractorRig, surfaceCombat, surfaceView, surfaceDrive). One
object owns 72 names that four subsystems co-write without owning each
other. Every move byte-proven, every rename parity-proven, the golden
never re-cut once across the entire campaign.

## Why the drive would not slice

`updateMorph` (1,590 lines) fuses four subsystems: the drive proper, the
combat sim step (the ENCOUNTERS seal, the player attack machine, hitstop,
defeat), arrival/exit, and the camera compose. Its module-write set is 40
names wide; 31 are read by the render pass. The decisive artifact is the
per-name writer census (slice-5 survey, in the arc doc's history): **every
camera/motion let has three to five writer regions BY DESIGN** —

| let | writer regions |
|---|---|
| camShakeAmp | combat-in-update, drive-cam, render(on-foot), flight API — 19 sites |
| camKickX/Y | combat, drive-cam, render, flight API |
| camZ / camVert / camBob(V) | drive, render(on-foot), flight API |
| ZV / T_CT / T_HS / camTilt | drive-cam, flight API |
| arrivalT / exitT | drive, render, flight API |
| onFoot / park* / fig* | render(on-foot), flight API |

Shake comes from combat, ease from drive, resets from the flight API, gait
from the on-foot path. The motion mesh has no single owner, so per-let
migration under the byte doctrine requires mirror machinery wider than the
code it frees. The byte guarantee is what made slices 1–4 safe; spending it
to force a fifth would have been the wrong trade.

## The shape

One shared view-state module — `src/space/surfaceView.js` exporting a single
state object — that every reader and writer addresses (`V.camZ`,
`V.camShakeAmp`, …) across an estimated ~500 sites in surfaceWorld and the
four extracted slices. A RENAME refactor, not a move: no bodies relocate,
every site changes one token, and the proof is parity (20/20, all groups)
plus the coverage law plus the perf floors — the exact net the housekeeping
arc built. Once the mesh lives in one object, the drive step, the on-foot
step, and the camera compose each become movable as functions that mutate
`V` in place — the slices the extraction arc could not cut become ordinary.

## Staging (proposal, for the lock)

V1: the object exists, the four slices' head-push/sync seams retire onto it
(the mirrors were always a stand-in for this). V2: surfaceWorld's camera
cluster renames. V3: motion/figure/park cluster. V4: the drive step moves as
a function of `V`. Each stage: parity 20/20, coverage green, perf inside
budget, one commit.
