# Crew Rig Arc

**Status:** COMPLETE (S5 shipped 2026-07-23 — opened, gated, sliced and
closed in one day). (locked by Mac 2026-07-23 — "Go" on the survey's #2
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
### S2 — state.js + customize.js: SHIPPED 2026-07-23

The dep-scan reshaped the stage: **piece 9 DRAWS** (the hair extras append
pixels at draw time) and reads ctx / origin / facing — so S5's state piece
pulled forward. `src/rig/state.js` (50 lines): the live driver lets exported
as LIVE ESM BINDINGS plus init/setState/accessors — every verbatim body in
every rig module keeps reading bare names through its import, and the one
true copy mutates here. `src/rig/customize.js` (705 lines): piece 9 whole —
the authored PALETTE, user palette + persistence, colour math, the zone-aware
classifier, texture engine, hair masks and extras, core recolor, HAIR_STYLES.

**A second sanctioned delta class was earned here:** the lint config scopes
`src/**/*.js`, so **crew-rig.mjs was never linted** — the arc brings the rig
under lint for the first time, and the moved code surfaced six latent debts
(two unused catch bindings, three prefer-const sites). Fixed as exact-listed
LINT-CONFORMANCE deltas, reversed in the byte proof, and adjudicated by the
pixel gate: parity 6/6 with them in. The dead-code hygiene law fired when the
parked accessors' subjects moved — the four leave the barrel (unused through
it by the ledger's own ruling) and their deferral follows them to state.js;
drawProceduralLeg stays parked under crew-rig for S5. Byte proofs 0-missing
both files; **crew-rig.mjs 2,466 → 1,763**; 86/86 bare-exit.

- **S2 — customize.js.** Piece 9 whole: color math, classifier seeds, init
  pass, texture engine, hair, recolor, palettes.
### S3 — draw.js (the staged S3+S4, collapsed on evidence): SHIPPED 2026-07-23

The remainder's map ruled the order: the head block is **125 lines sandwiched
mid-draw** and calls drawRiggedPart defined below it — splitting heads out
bought nothing but a barrel back-import. So the RIG BODY moved whole:
`src/rig/draw.js` (1,638 lines) — IK solvers, the joint resolver,
world→screen, the primitives, the head sprite system, the pack, the walk
row-renderers, the frame anims, and the canonical default `pose` the factory
clones (surfaced by the dep-scan: the remainder's one hidden read). 1,605
moved lines; 33 export-keyword deltas; **12 exact-listed lint-conformance
deltas** (class 2 again — --fix's prefer-consts plus underscore-parks on the
never-linted era's latent unused, including drawProceduralLeg's own
internals), every one enumerated by the byte proof itself (0 unexplained) and
adjudicated by the pixel gate. The hygiene law fired on drawProceduralLeg's
move and the verdict followed its subject to draw.js. **crew-rig.mjs: 1,763 →
187 — a pure barrel plus the pose factory.** Rig parity 6/6 twice; 86/86
bare-exit.

### S5 — the adjudication and the finalized barrel: SHIPPED 2026-07-23 (ARC COMPLETE)

**The parked five met their evidence and none survived.** Every prototype was
grepped: getOrigin, getCanvas, getCtx, getAf and drawProceduralLeg are used
NOWHERE — deleted (155 lines), and the ledger's five verdicts left with their
subjects. The prototype's `defaultPose` hit proved to be its own local clone
of createDefaultPose(), so the rig's parked `_defaultPose` died too. A third
prototype consumer surfaced (crew-rig-prototype.html imports the barrel — the
survey's "two HTMLs" was an undercount).

**The lint glob takes `.mjs`** — crew-rig.mjs was src's only one — and the
barrel's first lint found fourteen orphaned imports from the pre-S3 era,
which forced the right ending: **crew-rig.mjs regenerated as a pure 86-line
barrel** (glue, not moved bodies — parity and the consumers adjudicate), a
package-truth header, four re-export blocks, and the pose factory over
draw.js's canonical `pose`.

**The arc's ledger:** crew-rig.mjs 7,261 → 86. Four sovereign modules
(frames 4,820 / draw 1,485 / customize 705 / state 38 = 7,048 — the 213-line
difference is the deleted dead code plus the retired duplicate header). The
rig came under lint for the first time in its life, its latent debts fixed
as two exact-listed conformance classes, all of it adjudicated by the pixel
gate the arc built first: **rig parity 6/6 at every landing, the baseline
never re-cut.** Every consumer — the game's five names and three prototype
HTMLs — never changed a character.

- **S3 — heads.js.** (superseded — collapsed into S3's draw.js, above) The head sprite system + assembled draw.
- **S4 — draw.js.** Body draw, row-renderers, solvers, compositor.
- **S5 — state.js + the barrel finalized;** resolve the parked knownDead
  class with the survey's authority (prototype usage is the evidence: used →
  kept + reruled, unused everywhere → deleted + ledger updated).

Each stage: byte-proof, rig-parity 6/6, `test:fast` bare-exit, one commit.
