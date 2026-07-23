# Morph Generation Integration Arc

**Status:** EXECUTING (opened 2026-06-15; resumed 2026-07-23 on Mac's brief).
Slices 1-2 done + audited (genome hosted in `src/morph`, composition with the
renderer verified). **Slice 3 CLOSED 2026-07-23** -- the generator is wired into
the surface, but not the way this arc first framed it: the missing piece was never
the generator, it was that `equippedSpec` had ZERO callers, so the roster could not
reach the renderer at all. `hydratePlayerMorph(game)` closes it, and the starter is
now a real `starterSpec()` entry in the roster rather than an absence, so it renders
byte-identical while being storable and swappable. The morph bake was deleted in the
same pass. **S3-S6 SHIPPED 2026-07-23 and the arc is COMPLETE:** the hangar
module buys capacity off run-state modules (S3); the full-roster claim
confirmation (S4a); the free-slot fly-off on the player's own exit curve (S4b);
the forfeited machine staying put as a FUNCTIONAL dynamic wreck (S5); and the
HANGAR VIEW -- six slots, five locked, crew-gated, `equip()`'s first caller
(S6). The loop closes: claim priced or free, confirm, capacity, self-extraction,
re-equip at the bay. **Horizon, Mac's calls:** economy behind `HANGAR_COST_STUB`;
crew for built hangars; the unreachable deck-walk routine; wreck persistence if
a save layer lands. The extraction device is RETIRED (Mac 2026-07-23).

---

## Context — verified state at arc open

The morph system is split across **prototype** (the genome + genome-aware
builders, NOT yet in the runtime) and **`src/`** (the base renderer, in the
runtime and driving the surface):

**Prototype (the missing pieces — fully developed, reference-proven).** *These are the DONOR paths as of arc open; both have since been ported into `src/morph/` and the prototype copies no longer exist.*
- **`prototypes/morphgen.js`** → now **`src/morph/morphgen.js`** (62KB at port) — the procedural **genome**:
  `generateMorphSpec(seed, opts)` → a full morph spec; `ARCHETYPES` (+
  `ARCHETYPE_IDS`), `TIERS` / `TIER_IDS` (`NORMAL` / `ALIEN` / `EXOTIC`),
  `starterSpec()`, and the per-form emitters `emitLivery(faces, form, spec, C)`,
  `emitDetails(faces, form, spec)`, `applyShape(faces, spec, poseRefs)`, plus
  `specSummary` / `randomSeed` / `sideSeats`.
- **`prototypes/morphbody.js`** (54KB) — the genome-aware **builders**:
  `rollBuggyBody` / `rollBotBody` / `rollShipBody` (roll a body from
  archetype+tier) and `buildProcBuggy(C, spec)` (build the procedural rover
  faces from a spec — the proc analogue of the base `buildRover(C)`).
- **`prototypes/morpher-editor.html`** (92KB) — the **reference integration**:
  the working gen → build → shape → livery → render pipeline (a full editor with
  archetype/tier/seed controls). This is the contract to port; it proves how the
  genome composes with the renderer.

**Runtime (`src/`):**
- **`src/morph/rover.js`** (157KB) — the **renderer**: `buildRover(C)`,
  `buildWalker(C, pose, dims, topo)`, `buildShip(C, pose, dims, topo)`,
  `makePalette`, `walkerPose`, etc. In the runtime, used by the surface.
- **`src/space/surfaceWorld.js`** — currently builds **one fixed morph**:
  `RC = makePalette('ALLIANCE'); roverFaces = buildRover(RC)`. No spec, no
  archetype/tier — the whole genome is bypassed. `buildWalker`/`buildShip` take
  `dims`/`topo` params but the surface passes the base path.

**The gap (precise):** the runtime renders the base ALLIANCE body via
`buildRover(C)` only. The genome (`generateMorphSpec` → archetype/tier spec) and
the genome-aware build/dress path (`buildProcBuggy`, `applyShape`, `emitLivery`,
`emitDetails`) are **prototype-only**. The renderer in `src` is the *base* fork —
it does not yet apply a spec. So integration is NOT a one-line "pass the spec in";
the spec-application pipeline must come into `src` and wire through the runtime.

**The `morphgen.test.mjs` suite (178 assertions at write-up, 179 today; in `test:fast`)** imports
the genome and the renderer from `src/morph/` — it locks the genome's invariants
and must stay green through the move. **The re-point has happened:** the suite now
imports `../../src/morph/morphgen.js` and `../../src/morph/rover.js`, not the
prototype copies.

---

## The 1-to-1 rule

Same discipline that carried the Surface + Vessel arcs: **host the real prototype
code, do not re-code it.** The genome + builders move into `src/morph/`
substantially verbatim (whitespace-collapse-identical to the prototype), and the
runtime adopts the `morpher-editor.html` pipeline. Every step byte-verified; the
`morphgen` harness (re-pointed to `src/`) stays green; push to main, working
commits; no guesswork — read the code.

The reference pipeline (from `morpher-editor.html`), to reproduce exactly:
- **build:** procedural rover faces via `buildProcBuggy(RC, spec)` (NOT base
  `buildRover`), then `emitDetails(roverFaces, 'buggy', spec)` + `applyShape(
  roverFaces, spec)`. The wheel-count etc. come from `spec.body.buggy`.
- **render-time (per live form):** `emitLivery(liveFaces, form, spec, RC)` +
  `emitDetails(liveFaces, form, spec)` + `applyShape(liveFaces, spec, poseRefs)`
  — where `poseRefs` is the LIVE form's anchors only (ship: nozzles/wingtips/gear;
  bot: feet/fists/bladeTip/bladeBase), since the other form's exports are stale
  that frame and would compound if rescaled.
- **baseline restore:** plain `buildRover(RC)` with the base palette (the
  genome-off path) — must stay byte-identical to today's runtime render.

---

## Plan — one step at a time, byte-verified, Mac's eye locks each

**Status (2026-06-15): slices 1-2 DONE + audited; slice 3 next.**

1. ✅ **DONE (`76bac6f`) — Move the genome into `src/morph/`.** `morphgen.js` +
   `morphbody.js` moved in verbatim. The only edits beyond the literal copy were
   forced + behavior-preserving (the prototypes were never linted/typechecked):
   morphgen's one import path (`../src/morph/rover.js` → `./rover.js`, now a
   sibling; the `./morphbody.js` sibling import unchanged) + an unused destructure
   `z → _z`; morphbody's vestigial unused helpers `mulberry`/`chance` →
   `_mulberry`/`_chance` (zero call sites, kept inert), unused arg `tier → _tier`,
   and a `[string, number][]` JSDoc on `EXTRA_POOL` so typecheck reads `e[1]` as a
   number. `morphgen.test.mjs` re-pointed to `src/`. Verified: harness green, full
   check clean, the runtime surface renders byte-unchanged (genome hosted, not
   wired). Prototype copies remain as dormant reference.
2. ✅ **DONE (`28631f9`) — Genome-aware path composes with the `src` renderer.**
   Nothing needed reconciling: `buildProcBuggy` is self-contained (geometry
   primitives mirror `rover.js`, same `{p,b,n,w}` faces); `applyShape` operates on
   faces with an early-return at scale ≈ 1 (the byte-identity guarantee);
   `emitLivery`/`emitDetails` key off faces + palette, using the `mkAnatomy`
   `rover.js` exports. The composition was already largely proven by the harness
   (§30 starterSpec byte-identical through the full pipeline, §31 BASE restore,
   §15 livery recolor-only); added **§32** locking that GENERATED specs compose
   through the full pipeline across all tiers + forms (verified 360/360, folded
   in). harness 178 → 179. No runtime change.
3. **Wire the generator into the surface (genome-OFF by default first)** — the
   surface obtains a `spec` (initially `starterSpec()` — the deterministic
   baseline, which must render byte-identical to today's fixed ALLIANCE body),
   and routes through `buildProcBuggy`/`applyShape`/`emitLivery`/`emitDetails`
   following the editor. **Acceptance: the starter spec is visually identical to
   the current runtime morph** (proves the pipeline swap is lossless before any
   variation is introduced). §30 already proves the spec math supports this.
4. **Turn on generation** — derive the player's morph `seed` from the game
   (TBD in the gameplay-placement step; for now a fixed/known seed), so
   `generateMorphSpec(seed)` produces a varied archetype/tier morph that drives
   all three forms (rover/walker/ship) through the same pipeline. Verify across a
   sweep of seeds + all 3 tiers (NORMAL/ALIEN/EXOTIC) — gallery of generated
   morphs for Mac's eye.
5. **Gameplay placement (separate, Mac-directed)** — *where* generated morphs
   come from in the game (player's own generated morph? NPC/enemy variety? both?)
   is a gameplay question deferred out of the integration. The arc's job is the
   faithful, bug-free pipeline; the design hook is a later call.

---

## Deferred / cut

- **Gameplay placement** (player vs NPC vs both) — explicitly out of this arc
  (step 5 is a hook, not a decision). The integration stands on its own.
- **The morpher editor as an in-game tool** — the editor is reference only; not
  porting the editor UI into the runtime here.

---

## Discipline

Byte-level verify every commit (extract built faces pre/post; the starter-spec
path must reduce to today's render exactly). Re-point + keep `morphgen` green
through the move. Push to main, working commits. No guesswork — every claim here
is grounded in the code at arc open (`morphgen.js` / `morphbody.js` /
`morpher-editor.html` / `src/morph/rover.js` / `surfaceWorld.js` read directly).
