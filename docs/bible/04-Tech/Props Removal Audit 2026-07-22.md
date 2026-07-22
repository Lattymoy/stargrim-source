# Props Removal Audit 2026-07-22

**Status:** COMPLETE. Scoped cleanliness audit of the surface-props removal
(`a0581528`, plus the mid-removal collision with `1c0a1281`), run with instruments
rather than by reading. **VERDICT: the removal is clean.** Zero surviving prop symbols,
zero orphaned functions in any touched file, every rehomed export carries a live
consumer, the parity golden held without a re-baseline, and one stale cross-reference
in a live doc was found and corrected.

Related: [[Surface Props]] · [[Codebase Audit 2026-07-22d]] · [[Instruments]]

---

## Scope

The removal deleted `propModels` / `propScatter` / `propPalette`,
`tools/prop-spritebake.mjs`, `public/foes/props.png` + its 497-line manifest block,
the `prop-grain` gallery, four prop gates (including `prop-surface.test.mjs`, which a
parallel session landed mid-removal), the prop density budget in `placement-cost`, and
surfaceWorld's load/resolve/render blocks plus the write-only `curVariant`. It rehomed
`SLOT` from `propModels` to `voxField.js` and repointed two importers. This audit asks
one question: did anything survive that should not have, or die that should not have?

Tree at audit: **162 modules / 74,487 lines / 70 gates** (73 minus the three deleted;
the fourth prop gate arrived and left inside the same window).

---

## What the instruments say

**1. Symbol sweep — CLEAN.** A single grep over `src/`, `test-harness/`, `tools/`,
`prototypes/`, `editors/`, `public/`, `index.html`, every config and the CI workflow,
for every prop-system identifier that ever existed (`propsNear`, `propModels`,
`propScatter`, `propPalette`, `PropPaletteCache`, `propScratch`, `propAtlas`,
`propMan`, `propBiome`, `propsDrawn`, `PROP_KINDS`, `PROP_BIOMES`, `buildProp`,
`TREE_SPECIES`, the bake tool, the gallery). One hit: `cavernModels.js` line 9, the
deliberate provenance comment "SAME RULES AS the **retired** propModels.js" — accurate
history, not a live reference. `propScratch`, the helper `1c0a1281` added mid-removal,
died inside the resolved conflict hunk and appears nowhere.

**2. The rehomed export — ALL CONSUMERS LIVE.** `voxField.js` now exports four things
and every one has a live importer: `VoxField` (structureModels, cavernModels),
`makeNoise` + `fbm` (cavernModels), `SLOT` (structureModels — 111 uses,
cavernModels — 7). No export the removal stranded, and `SLOT` is **single-homed** —
no name collision with any other module, which the 07-19 audit's `CELL_H` finding
makes worth stating rather than assuming.

**3. dead-functions — ZERO NEW DEAD IN TOUCHED FILES.** The instrument reports 15
uncalled functions across 10 files; **none lives in a file this removal touched**
(surfaceWorld, voxField, structureModels, cavernModels, placement-cost,
cavern-spritebake, building-builder). The 15 are the standing set: openCave's
documented parked pair, renderBackdrop, `_confirmWreckClaim`, and the rest already on
the record. The removal orphaned nothing — the write-only `curVariant` it would have
created was excised in the same commit.

**4. gate-hollowness — STANDING EXPOSURE, UNCHANGED.** The comment-stripping gap
recorded in [[Codebase Audit 2026-07-21c]] stands (source-scanning gates that do not
strip comments, none hollow today, by luck). The `placement-cost` edit neither added a
prose-matchable token nor entered the exposed set — it measures runtime, not source.

**5. The manifest handoff — CONSISTENT BY CONSTRUCTION, AND IT HAD TO BE.**
`cavernBodies.js` **iterates** `Object.keys(manifest.factions)` and fetches every
faction's atlas. Deleting `props.png` without its manifest block would have 404'd that
loop on every cavern entry; deleting the block without the png would have left a dead
asset. Both went in one commit, and the cavern gates in the post-removal 70/70 prove
the loop tolerates the shrunk set. Recorded because the coupling is invisible in the
diff: the json and the png are one fact.

**6. Parity — 20/20 HELD, and the hold is itself a finding.** No golden moved, with no
re-baseline, because the golden's fresh-capture frame never awaited the async atlas
fetch — **props never drew a golden pixel in their whole life**. Same shape as the
golden's known wreck and cave-mouth gaps: a feature can ship, render live, and be
invisible to the golden. The removal benefits this time (it proves the surface render
is byte-identical without props); the gap itself is the standing lesson.

**7. Bible sweep — ONE STALE LINE, FIXED.** Grep over every doc for live prop claims,
excluding the records (audits, Dashboard rows, [[Surface Props]] itself): two hits in
[[Morph Design]] are generic English ("physical props in the field" — morphs, predates
the system); one real staleness in [[Extraction Visual Design]] — "See
[[Surface Props]] for the bake pipeline this **shares**", present tense on a removed system —
repointed to the record. Wikilinks all resolve (bible gate green), [[Surface Props]]
stays headed REMOVED, no empty directories left under `public/`.

---

## Verdict

Clean. 70/70 suites, parity 20/20, `verify` green, working tree clean at `a0581528`.
The one correction this audit itself produced is the [[Extraction Visual Design]]
cross-reference. Nothing is left to carry forward from the removal; the standing items
(gate comment-stripping, the golden's feature blind spots, the dead-function set) all
predate it and are already on the record.
