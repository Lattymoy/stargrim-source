# SurfaceView Arc

**Status:** PROPOSED (2026-07-22, by the extraction arc's slice-5 survey; Mac
locks the open). The [[SurfaceWorld Extraction Arc]] closed its sliceable work
with the drive un-sliced — deliberately, on evidence — and this arc is the
shape the evidence demands.

Related: [[SurfaceWorld Extraction Arc]] · [[Monolith Survey 2026-07-22]] · [[Gate Laws]]

---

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
