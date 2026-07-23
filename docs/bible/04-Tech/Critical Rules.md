# Critical Rules

**Status:** STANDING — these do not expire and are not scoped to an arc.

Universal rules — proven across project-fist, starfire, vestige-gps. These are non-negotiable.

---

## Code

- Canvas-rendered pixel art only — no SVG or DOM in the game world.
- **ZERO emoji in rendering code** (atlas/canvas only).
- VestigeFont (or whatever bitmap font ships) minimum scale 2 — scale 1 is unreadable on mobile.
- Tier/rarity colors come from `CONFIG.tiers[...].color` — never hardcode hex.
- Never remove comments/notes — they're intentional documentation.
- **The game renders the LOCKED bot, not the anatomy mapper.** The player, enemies, and ship-room bot all call `buildWalker(pal, pose)` with NO dims, so they take the null-`A` path = the base lateral constants, not `mkAnatomy`. Tuning a dim in the morpher editor previews the mapper (`A`-present) path ONLY; the game does not move. To ship a dim value to players, BAKE it into the base constants (as `legSpread` 0.74 was, 2026-06-20). Same trap for `mkShipFrame`/the ship. If a geometry change "looks perfect in the editor" but the morph tests pass unchanged, suspect this.
- **All morph modules are single-source under `src/morph/`** (`rover.js`, `morphgen.js`, `morphbody.js`) -- the editor imports them directly, the same files the tests and game use. The `prototypes/` copies of morphgen/morphbody were deleted 2026-06-20; don't re-create them.

---

## Scene lifecycle

Raw-canvas, per `src/game/Scene.js`. The Phaser rules that stood here until
2026-07-19 (`cameras.main.fadeIn()`, `scene.start()`, `SceneTransitionRenderer.cleanup`,
`validateTransition`, `scene.add` guards) named APIs that no longer exist — the Phaser
branch is deleted, see [[Shell Arc]].

- The runtime owns the canvas, the RAF loop, the input layer, and the persistent
  `game` state. A scene owns **only its own transient state** and rebuilds anything
  seed-derived from `game.location` in `enter()`.
- The four hooks are `enter(game, ctx, W, H)` → `update(dt, game)` → `render(ctx, W, H, game)`
  → `exit(game)`. `update` does no drawing; `render` draws no simulation.
- `exit(game)` MUST persist anything that has to survive the swap back onto `game`.
  `Runtime.goto` calls `prev.exit()` before `next.enter()`, and nothing else is retained.
- A scene requests a swap by `requestTransition(req)`, never by mounting another scene
  itself; the runtime reads `pendingTransition` after `update()` and performs it.
- `render` is the only hard requirement of the contract (`isScene` duck-types on it plus
  `key`); every other hook has a safe no-op default, so implement only what you need.

---

## Context discipline

- **GREP FIRST.** Before saying "X doesn't exist," asking Mac to recall a value, or running `ls`/`find` — run `grep -rn` for content keywords across the tree. Filenames rarely match topics; content does. #1 repeated failure across sessions.
- grep tight patterns → `view_range` on hits only. **Never** full-file read >200 lines.
- One target at a time; don't re-read context.
- `str_replace` over rewriting.

---

## Refactor methodology

- **Byte-level verification every commit** — extract bodies pre/post, diff for equivalence. Harnesses miss cold-path drift.
- **Audit → deep review → revise → execute.** Deep review catches what audit misses.
- Lock scope before code but allow reality to revise.
- Recognize when to STOP — deferral isn't refusal-to-finish if cost-benefit is honest.

---

## Component/feature redesign

- Develop pieces **1-by-1** — design → solo-tune → lock → next.
- Bulk design **forbidden**.
- Re-tuning a locked piece needs explicit Mac approval.
- Solo-tune in standalone prototype HTMLs in `prototypes/`. Durable authoring tools live in `editors/` (Class Editor, Ship Editor).

---

## Visual changes

- When Mac says a visual is wrong, his eyes are right — don't defend math.
- After 2 failed iterations, stop and ask.
- "Don't touch X" / "just do Y" = hard constraints. Reverts = stop signal, not cue to retry.
- New visual treatment commits ship before/after gallery in `public/visual-changes/<feature>/`. Rollout commits (existing treatment applied to new surfaces) do not need gallery entries.

---

## Forbidden phrases unless Mac approves

"Known limitation," "deferred," "accepted tradeoff" — these are refusal-to-finish signals. Default to building, not specifying. Out-of-budget mid-flight: checkpoint as working code with TODOs, never a design-doc commit. Go big or go home.

## Tooling layout

- `editors/` = durable authoring tools (Class Editor, Ship Editor). `prototypes/` = experiments/tuners. `index.html` (root) = game entry. Tools stay separate from experiments.
- Any HTML in `editors/`/`prototypes/` MUST register in `vite.config.js` `rollupOptions.input` with its folder path or it 404s on gh-pages.
- Subfolder HTMLs import via `../src/...` (one level up), not `./src/...`.

## Git & deploy gates

- Push to `main`; GitHub Actions (`deploy.yml`) auto-deploys to gh-pages.
- Deploy GATES are ALL hard blockers (no continue-on-error): `npm run lint`, `npm run format:check`, `npm run typecheck`, `npm run build`. Any failure fails the build, gh-pages stays on the previous commit, and that breaks EVERY parallel session's deploy too.
- `.husky/pre-commit` runs `npm run check` (lint, format:check, typecheck). **Never use `git commit --no-verify`.** Bypassing it has shipped unformatted code that other sessions had to clean up and that broke the format gate.
- Before committing: `npm run format` then `npm run check`, then commit normally and let the hook verify. Always `git pull --rebase --autostash` first (parallel sessions move the repo).
- If `typecheck` fails LOCALLY on `node_modules/phaser` (or the 3 title-shell scenes), the cause is a stale `node_modules` missing `phaser.d.ts`: run `npm ci` (jsconfig has `skipLibCheck` and excludes `node_modules`, so a clean install passes). Do not work around it.

---

**This file is canon.** `NEW-PROJECT-INSTRUCTIONS.md` (project root) points here and
holds no second copy.

Until 2026-07-23 this line read the other way — the root file was the source and
this one had to re-sync to it. That was backwards and it bit: the root copy sat
untouched as a bootstrap template while this file was maintained, so "the source
wins" would have re-imported five deleted Phaser APIs and dropped the locked-bot
and single-source-`src/morph/` rules. The root file is now a pointer, per the
bible's own convention — if it is not in `docs/bible/`, it does not exist.

## Rig & pose invariants (added 2026-06-12)

- **Rigid masses take ONE transform.** Anything long and rigid (the heavy
  bolt) must never go through per-point height-blended body passes (twist,
  the z-gated lean) — tag its faces and apply the pass sampled once at its
  anchor, or it shears/scissors with the gait. Proof method: track two
  far-apart vertices' distance over a full stride sweep; a rigid body holds
  it constant (the cannon: 1.283 → 0.000000).
- **Never read `walkerPose` after another build.** It is a shared singleton;
  any consumer must snapshot the fields it needs IMMEDIATELY after its own
  buildWalker call (surface-view: `pSnap`). The depth split renders enemy
  builds between the player's build and the emitter block — unsnapshotted
  reads anchor the player's FX to an enemy's pose.
- **Anim↔strike lock.** A weapon string's damage instants must sit exactly on
  the animation impact frames (`strikeAt` ↔ the track's contact key /
  `GUN_SHOT_AT`) — asserted in combat-core; no timing offsets anywhere.

## The dims-less spec (added 2026-07-23)

- **A spec is not geometry.** `starterSpec()` deliberately carries NO body dims --
  that is precisely how it reproduces Mac's authored builds byte-for-byte through
  the proc pipeline (the null-A path above). Any code that takes a spec must ask
  *does this carry a body*, never *is there a spec*.
- **The buggy has no null path.** `buildWalker` and `buildShip` accept undefined
  `dims`/`topo` and fall through to the authored constants -- morphgen's §30 proves
  the starter that way. `buildProcBuggy` does NOT: it dereferences the section table
  and throws in `sectionRing`. §30 never covered the buggy, so nothing caught this
  until the starter became a real equipped spec; it would have killed the surface on
  the first landing. `roverFaces` routes on `playerSpec.body.buggy.family`.
- Same trap took `wheelOffsets`, which guarded for a null spec and then read
  `.wheels.count` on faith. It held only while `playerSpec` was exclusively a ROLLED
  wreck spec.
- **Third sighting (S5):** `wreckFaces` in wreckRender. A forfeited STARTER is a
  dynamic wreck carrying a dims-less spec, standing where the renderer must draw
  it every frame -- routed on `spec.body.buggy.family` to `buildRover(WRECK_PAL)`.
  The pattern is now load-bearing in three organs; treat any new spec consumer as
  a fourth until proven otherwise.
