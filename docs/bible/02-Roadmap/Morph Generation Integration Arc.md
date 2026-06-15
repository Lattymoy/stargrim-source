# Morph Generation Integration Arc

**Status:** OPEN (2026-06-15). Mac's mandate: fit the fully-developed **procedural
morph generation** prototype into the runtime as a proper arc — so morphs are
*generated* (varied archetype/tier per seed), not the one fixed ALLIANCE body the
runtime renders today. Make it an arc to avoid bugs; this is a central system.

---

## Context — verified state at arc open

The morph system is split across **prototype** (the genome + genome-aware
builders, NOT yet in the runtime) and **`src/`** (the base renderer, in the
runtime and driving the surface):

**Prototype (the missing pieces — fully developed, reference-proven):**
- **`prototypes/morphgen.js`** (62KB) — the procedural **genome**:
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

**The `morphgen.test.mjs` suite (178 assertions, already in `test:fast`)** imports
the genome from `prototypes/morphgen.js` and the renderer from `src/morph/rover.js`
— it locks the genome's invariants today and must stay green through the move
(re-pointed to the `src/` genome once it lands).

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

1. **Move the genome into `src/morph/`** — `morphgen.js` → `src/morph/morphgen.js`,
   `morphbody.js` → `src/morph/morphbody.js`, verbatim (whitespace-collapse
   identical). Re-point `morphgen.test.mjs` imports to `src/`. No behavior change;
   the suite stays green (178 assertions). Prototype copies stay as dormant
   reference. **This is the pure hosting step — no runtime wiring yet.**
2. **Reconcile the `src` renderer with the genome-aware path** — confirm
   `buildProcBuggy` + `applyShape` + `emitLivery` + `emitDetails` compose with
   `src/morph/rover.js` exactly as in the editor (the renderer is the same
   `rover.js`, so this should already hold — verify, don't assume). Resolve any
   divergence between the base `buildRover(C)` and the proc path. Still no runtime
   change; this is a parity check + a node harness that builds a spec and asserts
   the faces match the editor's output.
3. **Wire the generator into the surface (genome-OFF by default first)** — the
   surface obtains a `spec` (initially `starterSpec()` — the deterministic
   baseline, which must render byte-identical to today's fixed ALLIANCE body),
   and routes through `buildProcBuggy`/`applyShape`/`emitLivery`/`emitDetails`
   following the editor. **Acceptance: the starter spec is visually identical to
   the current runtime morph** (proves the pipeline swap is lossless before any
   variation is introduced).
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
