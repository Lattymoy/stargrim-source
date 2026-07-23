# Codebase Audit 2026-07-23 — Post-SurfaceView

**Status:** RECORD (2026-07-23) — findings and measurements; supersedes nothing.

**Scope:** the whole surface campaign's aftermath — the [[SurfaceWorld Extraction Arc]]
(five cuts) and the [[SurfaceView Arc]] (V1–V4, complete), audited by instrument.
Mac's brief: comprehensive, take care of open bugs, update the bible. Related:
[[Monolith Survey 2026-07-22]] · [[Cave System Audit 2026-07-22]] ·
[[Performance Budgets]] · [[Gate Laws]].

---

## 1. The seam ledgers — airtight

Scripted, not eyeballed. **V owns 67 keys; every one is written somewhere and
read somewhere** (zero orphan slots — the commit prose that said 72 overcounted;
67 is the measured truth). **All five init seams bind exactly what their slices
use**: wreckRender 10/10, surfaceAtmo 8/8, extractorRig 4/4, surfaceCombat
22/22, surfaceDrive 66/66 — 110 bindings, zero unused. No sync-fn remnants, no
`Object.assign(V` remnants anywhere in src or the harness.

## 2. Staleness fixed

Four doc-comment sites still described the dead sync seams or the old drive
residence: the wreckRender / surfaceAtmo / extractorRig headers (their
`syncXView` prose survived V1's comment-skip) and morph/drive.js's
"surfaceWorld's updateMorph". All four trued to the V reality.

## 3. The standing open bug — verified already closed

The [[Cave System Audit 2026-07-22]] top finding (buildPolyMesh's still-cubic
convex merge, fix specified as incremental pair tracking) was **implemented the
same day by a later landing**: the merge is edge-indexed (navmesh.js ~991–1065)
— edge → live-poly sets, candidates only where a shared edge exists, deindex /
reindex on every merge. Read and verified sound in this audit; the cavern gates
and the entry-freeze budget cover it. The Dashboard row predates the fix; this
entry closes the loop.

## 4. Coverage — every flag proven from the new layout

The registry-derived prover (the hand list lagged twice in one day and is now
`Object.keys(RENDER_FEATURES)`) confirmed all five flags move the golden
post-V4: wrecks + extractor via COMBAT/sealed, caveMouths via COMBAT/sealed,
atmo via VERDANT+arrival, eventRings via LUNAR. A full six-flag sweep exceeded
one tool window during the settlement sync-bake era; per-flag probes are the
method, and the derived list means the law can never silently exclude a flag
again.

## 5. Performance — the V question answered, one honest exception

`perf-budgets` gained `--group <G>` (surface-parity's precedent; a full sweep
outgrew the window) plus a **0.25ms noise floor** at compare: sub-quarter-ms
buckets sat at the EMA's jitter and a 2× headroom on ~0.01ms derived budgets
noise alone could cross (DRIVE.atmo 0.02 > 0.02). Anything that grows to real
work still trips.

Measured against the pre-V baselines:

| group | verdict |
|---|---|
| DRIVE | inside budget (after the noise floor) |
| COMBAT | inside — morph worst 30.34ms vs 35.99 budget |
| ATMO | inside |
| BIOMES | inside |
| QUALITY | **OVER — recorded, not papered** |

**The V migration costs nothing measurable** on every group that exercises it
hardest — thousands of per-frame `V.property` reads land well inside the 2×
envelope.

**The QUALITY exception, precisely:** QUALITY/smooth trips blit (~1.37–1.45ms
vs 1.25 budget) and morph (~8.86–8.99ms vs 7.53), consistent across three
runs — real, not jitter. The census kills the obvious suspect: V reads in the
morph path are per-draw-call constants (microseconds), and cannot produce a
1.4ms multiplicative gap that appears only at the smooth preset's resolution.
The unproven candidates are the same-day morph-path landings (the foes palette
rebuild, the armed-sprint figure work) and my campaign, in unknown proportion.
Per [[Performance Budgets]]'s own doctrine the container numbers are
machine-relative and Mac re-derives on device; the honest state is RECORDED
RED here with the bisect recipe (stash-to-clean comparison, the
class-visibility precedent) if container truth is wanted before the device
derive supersedes it.

## 6. The survey re-rank

| module | lines | score | note |
|---|---|---|---|
| surfaceWorld | 3,825 | **51.1** | was 92.2 at arc open; still #1 as the world's assembly hub (out-degree 30), no longer an order of magnitude past the field |
| crew-rig.mjs | 7,261 | 23.4 | fan-in 1, out 0 — the largest file in src, self-contained, the survey's predicted next target |
| ship/modules.js | 2,475 | 10.1 | |
| vesselScene.js | 1,480 | 8.9 | |
| rover.js | 4,543 | 8.9 | big but low churn-relative |

Dark set: 6 modules / 1,025 lines (down with the shelving + ledger work).

## 7. Standing items left deliberately on the table

Design opens are Mac's domain and listed only: the Core Descent Arc's OPEN set
(cost/gate, reward curve, one-way vs return, depth curve, wipe carry), the
ship-combat lock rules, and the class-width note (Magnum width bands — the
honest fix named 2026-07-20 is widening the bands, a look call). No code-class
open bugs remain.
