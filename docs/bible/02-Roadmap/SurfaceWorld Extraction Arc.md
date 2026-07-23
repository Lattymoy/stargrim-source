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
