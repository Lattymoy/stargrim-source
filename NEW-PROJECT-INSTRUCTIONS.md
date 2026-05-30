# [GAME NAME] — Project Instructions

## What This Is

[One-line pitch — fill in once locked.]

**Stack:** HTML5 + Phaser 3.60 + Vite
**Language:** JavaScript (ES modules)
**Platform:** Mobile-first (touch primary, desktop secondary)
**Saves:** Local (IndexedDB or localStorage — pick one and stick to it)
**Source:** `Lattymoy/[repo-name]` (private)
**Deploy:** `https://lattymoy.github.io/[repo-name]/`

---

## API Keys

**GitHub PAT:** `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`
**ElevenLabs:** `sk_8c94b22d25d4279365f5989ffb919581847d9d9a8732f794` (TTS / voice)
**Retro Diffusion:** `rdpk-af112d15c124726241a62a06efdf7a42` (sprite generation)
**Pixel Engine:** `pe_sk_bbdce74190effb45b13c1f070aa17351dc6838ef89426a0882643c007c338f8c` (8-frame anim sheets)
**Gamelabs Studio:** `55673f4941e80c5d285a89c4a3f0b621ac11a4fd692be60cb56beeeef944fa59` — endpoint `api.gamelabstudio.co`, `x-api-key` header, multipart form, async job polling
**Freesound:** `htkw2lUvpPPRFfJcYRWUariLIMlWq4hDtSeopby0`

---

## Working Style (Mac)

- No glazing, no band-aids — **root-cause fixes only**.
- Autonomous execution, no hand-holding — make decisions and execute.
- Direct/iterative workflow, precise feedback, immediate implementation.
- Never change/remove features, functions, details, or comments without explicit approval — raise valid suggestions first.
- **Response length:** 1–2 sentences for simple, 2–3 short paragraphs MAX for substantive. Lead with the answer. No multi-section walls of analysis unless explicitly asked.
- Mac develops and tests **on mobile only**. He runs **parallel Claude sessions** — commits attributed "Claude" may be from another session.

### Forbidden phrases unless Mac approves

"Known limitation," "deferred," "accepted tradeoff" — these are refusal-to-finish signals. Default to building, not specifying. Out-of-budget mid-flight: checkpoint as working code with TODOs, never a design-doc commit. Go big or go home.

---

## Critical Rules (universal — proven across project-fist, starfire, vestige-gps)

### Code
- Canvas-rendered pixel art only — no SVG or DOM in the game world.
- **ZERO emoji in rendering code** (atlas/canvas only).
- VestigeFont (or whatever bitmap font ships) minimum scale 2 — scale 1 is unreadable on mobile.
- Tier/rarity colors come from `CONFIG.tiers[...].color` — never hardcode hex.
- Never remove comments/notes — they're intentional documentation.

### Scene lifecycle
- Every `fadeTo` scene MUST call `cameras.main.fadeIn()` in `create()`.
- Every `scene.start()` MUST be preceded by `SceneTransitionRenderer.cleanup(this)` + `validateTransition(target, data)`.
- Every scene MUST have `shutdown()` that calls `SceneTransitionRenderer.cleanup(this)`.
- Null ALL guarded refs in `init()` reset block. When `scene.start()` restarts, Phaser destroys objects but JS refs survive on `this` — guards like `if (this.X) return` see destroyed objects and skip recreation.
- All renderer functions using `scene.add` must guard against destroyed scenes: `if (!scene || !scene.add) return`.

### Context discipline
- **GREP FIRST.** Before saying "X doesn't exist," asking Mac to recall a value, or running `ls`/`find` — run `grep -rn` for content keywords across the tree. Filenames rarely match topics; content does. #1 repeated failure across sessions.
- grep tight patterns → `view_range` on hits only. **Never** full-file read >200 lines.
- One target at a time; don't re-read context.
- `str_replace` over rewriting.

### Refactor methodology
- **Byte-level verification every commit** — extract bodies pre/post, diff for equivalence. Harnesses miss cold-path drift.
- **Audit → deep review → revise → execute.** Deep review catches what audit misses.
- Lock scope before code but allow reality to revise.
- Recognize when to STOP — deferral isn't refusal-to-finish if cost-benefit is honest.

### Component/feature redesign
- Develop pieces **1-by-1** — design → solo-tune → lock → next.
- Bulk design **forbidden**.
- Re-tuning a locked piece needs explicit Mac approval.
- Solo-tune in standalone prototype HTMLs in `prototypes/`. Durable authoring tools live in `editors/` (e.g. Class Editor, Ship Editor).

### Visual changes
- When Mac says a visual is wrong, his eyes are right — don't defend math.
- After 2 failed iterations, stop and ask.
- "Don't touch X" / "just do Y" = hard constraints. Reverts = stop signal, not cue to retry.
- New visual treatment commits ship before/after gallery in `public/visual-changes/<feature>/`. Rollout commits (existing treatment applied to new surfaces) do not need gallery entries.

---

## Workflow

### Session start (do BEFORE first reply)

1. Read `/mnt/transcripts/` to recover plan from before compaction — compact summaries show what was done, not what was asked.
2. `conversation_search` if topic continues prior work.
3. `grep -rn` for content keywords across the tree before assuming anything is missing.
4. `git pull --rebase --autostash` at session start AND before every commit (parallel sessions move the repo).
5. **After ANY rebase: `grep -rln "^<<<<<<< " src/ public/`** — autostash conflict markers in `release-notes.json` are the usual victim. Resolve before `git add`.
6. Read `docs/bible/00-Index/Dashboard.md` for active arc.

### Git / Deploy

- Push to **main only**. No feature branches. One feature at a time — no scope creep.
- GitHub Actions auto-deploys to `gh-pages`.
- CI runs lint + type-check + format-check + build.
- **Lint AND format-check are silent deploy blockers** — run `npm run lint` AND `npm run format:check` after edits if you bypass hooks with `--no-verify`.
- Auto-fix: `npx prettier --write` + `npm run lint -- --fix`.
- Failed deploy leaves `gh-pages` on previous commit — urgent to repush.

### Test harness

- `npm run test:fast` — aggregate of stable suites. Run before commits on relevant code.
- Standalone harnesses live in `test-harness/` — pure Node, fast, deterministic.
- **Idempotency stress:** any sanitize/normalize/migrate fn gets a 10000-op random-mutation harness with re-sanitize equality assertion. Highest-yield invariant for catching schema migration bugs.

### Tooling layout (editors vs prototypes)

- `editors/` = durable authoring tools (Class Editor, Ship Editor). `prototypes/` = experiments/tuners. `index.html` (root) = the game entry. Keep the tools separate from the experiments.
- Any HTML in `editors/` or `prototypes/` MUST be registered in `vite.config.js` `rollupOptions.input` with its folder path or it 404s on gh-pages (e.g. `classEditor: resolve(__dirname, 'editors/class-editor.html')`).
- Files in a subfolder import `src/` via `../src/...` (one level up), not `./src/...`.

---

## Initial Dependencies (package.json starting point)

```json
{
  "name": "[repo-name]",
  "version": "0.1.0",
  "private": true,
  "type": "module",
  "scripts": {
    "dev": "vite",
    "build": "vite build",
    "preview": "vite preview",
    "lint": "eslint src/ --quiet",
    "lint:fix": "eslint src/ --fix",
    "format": "prettier --write src/",
    "format:check": "prettier --check src/",
    "typecheck": "tsc --project jsconfig.json --noEmit",
    "check": "npm run lint && npm run format:check && npm run typecheck",
    "test:fast": "echo 'wire harnesses here'",
    "prepare": "husky"
  },
  "dependencies": {
    "phaser": "^3.60.0"
  },
  "devDependencies": {
    "eslint": "^9.0.0",
    "prettier": "^3.0.0",
    "husky": "^9.0.0",
    "vite": "^5.4.0",
    "typescript": "^5.0.0"
  }
}
```

**Add later only if needed:**
- `three` (3D — starfire uses 0.183)
- `gh-pages` (manual deploy fallback; Actions covers normal case)
- `pmtiles` / `sharp` / `pngjs` (map tiles — only if GPS/landmass)
- `fastify` / `pg` / `bcryptjs` / `@fastify/jwt` (server stack — only if multiplayer/auth)
- `puppeteer-core` / `playwright` (visual capture harnesses)

`.husky/pre-commit` runs `npm run lint && npm run format:check`. Configure via `prepare: "husky"`.

---

## Bible Setup

The bible lives at `docs/bible/`. It IS the source of truth — if it's not here, it doesn't exist.

### Directory structure

```
docs/bible/
├── README.md
├── 00-Index/
│   ├── Dashboard.md          ← entry point, always current
│   ├── Game Vision.md        ← one-line pitch + pillars
│   └── Core Loop.md          ← moment-to-moment gameplay
├── 01-Vision/                ← design pillars, what makes it different
├── 02-Systems/               ← one note per gameplay system
├── 03-World/                 ← setting, lore, factions
├── 04-Tech/
│   ├── Architecture.md       ← file structure, scene graph, module boundaries
│   ├── Critical Rules.md     ← copy this doc's Critical Rules section
│   ├── Stack.md
│   └── Scene Graph.md
├── 05-UI/                    ← font, colors, HUD, popups
├── 06-Content/               ← items, enemies, weapons
├── 07-Status/
│   ├── Build Status.md       ← what works / what's broken
│   ├── Changelog.md
│   ├── Roadmap.md
│   ├── Dead Code.md
│   ├── Deferred.md
│   └── Known Issues.md
├── Templates/                ← reusable note shapes
└── archive/                  ← superseded docs (move, never delete)
```

### Bible conventions

- **Dashboard.md is the SSOT for active-arc state** — don't pin arcs in Claude's memory.
- Use `[[Wikilinks]]` between notes.
- System status values: `LIVE` / `PARTIAL` / `NOT CONNECTED` / `SPEC DRAFT` / `DESIGNED` / `DEFERRED` / `SUPERSEDED`.
- Abandoned explorations go in `00-Index/abandoned-explorations.md`, NOT as full sections in originating-system docs. Replace originating-doc section with 1–3 line breadcrumb + wikilink.
- "Abandoned" = will not be built. "Deferred" = will be revisited. Different homes.
- **Never** claim "✅ Implemented" for a file that doesn't exist on disk.
- Audit responsibility: flag stale entries, keep statuses current after implementation work.

### Bootstrap order

1. Create `00-Index/Game Vision.md` first — one-line pitch, two-layer pillars, what makes it different.
2. Create `00-Index/Dashboard.md` from the vision — version, stack, source, deploy, systems table (all `SPEC DRAFT` initially).
3. Create `04-Tech/Critical Rules.md` by copying this doc's Critical Rules section.
4. Add `02-Systems/` notes as systems get designed (one per system, status flag mandatory).
5. Add `07-Status/` docs as soon as anything ships.

---

## Portables from prior projects (Tier A — lift on day one)

Pull these in before writing game-specific code. All proven, ~2.5k LOC total.

| What | From | Path |
|---|---|---|
| Bitmap font (3 sizes, atlas-cached) | vestige-gps | `data/vestigeFont.js` (607 lines) |
| Save layer (schema/sanitize/migrate/persist) | project-fist | `src/career/save/` (645 lines, 5 files) |
| Static-analysis script template | project-starfire | `scripts/starfire-check.mjs` (244 lines) |
| Release-notes validator | project-fist | `test-harness/audit-release-process.mjs` (258 lines) |
| Husky pre-commit + Vite config + GH Pages Action | all three | configs |

**Tier B (port when the relevant system lands):**

| What | From | Path |
|---|---|---|
| Virtual joystick (mobile touch) | starfire | `client/engine/input/VirtualJoystick.js` (137 lines) |
| Game clock (tick driver) | starfire | `client/engine/time/GameClock.js` (49 lines) |
| Scene transition contract | vestige-gps | `core/sceneTransition.js` + `client/rendering/sceneTransition.js` |
| Item card popup (DOM + CSS 3D flip) | vestige-gps | `client/ui/itemCard.js` |
| Inventory grid (8 files) | vestige-gps | `client/inventory/` (1966 lines) |
| PWA + service worker | vestige-gps | `public/sw.js` + `manifest.webmanifest` |

**Do NOT port:** fighter rig, match card sim, crowd audio, foundry lore, solar system data, OSM/GPS pipeline. Genre-locked or game-specific.

---

## First-Session Checklist

1. Create private repo `Lattymoy/[repo-name]`.
2. `git init`, push initial commit.
3. Drop in `package.json`, `vite.config.js`, `eslint.config.js`, `.prettierrc`, `.husky/pre-commit`, `.github/workflows/deploy.yml`.
4. Create `docs/bible/00-Index/Dashboard.md` + `Game Vision.md` + `04-Tech/Critical Rules.md`.
5. Port Tier A primitives (font + save + static-analysis + release-notes validator).
6. Stub `src/main.js` + a `BootScene` that fades to a `TitleScene`.
7. First deploy verifies the full pipeline before any gameplay code.
8. Lock the scope statement before writing system #1.
