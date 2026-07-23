# Crew Rig Arc

**Status:** EXECUTING (locked by Mac 2026-07-23 — "Go" on the survey's #2
target; opened the same day). Related: [[Codebase Audit 2026-07-23b]] ·
[[Monolith Survey 2026-07-22]] · [[Dead Code Ledger 2026-07-22]] ·
[[SurfaceWorld Extraction Arc]] (the doctrine this arc inherits).

---

## The survey (2026-07-23, evidence not memory)

`src/crew-rig.mjs` — 7,261 lines, the largest file in src, survey score 23.4.
The character rig extracted from crew-rig-prototype.html: renderer, walk
cycle, pose solver, head sprite system, per-pixel HSL customization. **Out-
degree ZERO** (fully self-contained — no seams exist) and a documented public
API in its own header.

**Two consumer classes, very different widths.** The GAME imports five names
(stargazeScene: init, setState, createDefaultPose, drawRiggedIdle,
setPalette); appearance.js couples by palette SHAPE only, no import. The two
prototype HTMLs (weapon-stance, movement) consume the wide surface — the
draw/solver/data catalogue. The [[Dead Code Ledger 2026-07-22]] parked five
names (getOrigin/getCanvas/getCtx/getAf, drawProceduralLeg) "deferred to the
crew-rig survey stage" — this arc resolves that ruling.

**Anatomy along the file's own banners:** state+API head (~120), RIG BODY
(~3,000: the frame data catalogues + body draw + solvers), PROCEDURAL
CUSTOMIZATION piece 9 (~490: HSL recolor, classifier, hair, palette), the
row-renderers + head sprite system (~2,710), the three-pass compositor
(~260), pose factory + the tail export list.

**No gate renders the rig.** That is the first fix, not the last.

## The shape

`src/rig/` package, banner-aligned sovereign modules; `src/crew-rig.mjs`
becomes the BARREL re-exporting the documented API verbatim — zero consumer
churn in game or prototypes. Extraction doctrine inherited whole: byte-
identical spans, sanctioned deltas are export keywords and barrel lines, one
slice per commit, every landing proven.

## Staging

- **S0 — the pixel gate first.** `test-harness/rig-parity.mjs` on the
  surface-parity pattern: a page rendering a deterministic scenario set
  (idle, walk at fixed af, weapon-hold, melee, head assembled, recolored
  variant), pixel-hashed, baselined BEFORE any cut. The arc's law: every
  slice lands 6/6.
### S1 — frames.js: SHIPPED 2026-07-23

`src/rig/frames.js` (4,820 lines): the eight catalogues whole — WALK_KEYFRAMES,
REST, WEAPON_HOLD_FRAMES, MELEE_SWING_FRAMES, JOINTS, JOINT_BY_NAME,
ALL_FRAMES, IDLE_PARTS — plus the four limb-length constants that travel with
REST, their only reader. 4,812 moved lines byte-identical; the sanctioned
deltas are twelve export keywords. crew-rig imports the set and its tail
export list re-exports unchanged, so game and prototypes never moved a
character. The free-variable scan found the data almost pure (four constants,
nothing else). **crew-rig.mjs: 7,261 → 2,466.** Rig parity 6/6 on its first
real slice; 86/86 bare-exit.

- **S1 — frames.js.** The pure data catalogues (IDLE_PARTS, ALL_FRAMES,
  WALK_KEYFRAMES, WEAPON_HOLD_FRAMES, MELEE_SWING_FRAMES, REST, JOINTS,
  JOINT_BY_NAME). Data first: zero logic risk, proves the barrel.
- **S2 — customize.js.** Piece 9 whole: color math, classifier seeds, init
  pass, texture engine, hair, recolor, palettes.
- **S3 — heads.js.** The head sprite system + assembled draw.
- **S4 — draw.js.** Body draw, row-renderers, solvers, compositor.
- **S5 — state.js + the barrel finalized;** resolve the parked knownDead
  class with the survey's authority (prototype usage is the evidence: used →
  kept + reruled, unused everywhere → deleted + ledger updated).

Each stage: byte-proof, rig-parity 6/6, `test:fast` bare-exit, one commit.
