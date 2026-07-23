# Stargrim — Project Instructions

## What This Is

A space RPG built on one verb: **the morph**. Scour procedurally generated solar
systems, keep your crew alive, fight 2D slight-iso ground combat. See
[[Game Vision]] for the pillars.

**Stack:** HTML5 + raw-canvas runtime + Vite (`rot-js` the only runtime dep)
**Language:** JavaScript (ES modules)
**Platform:** PC and mobile, **both first-class** (canon corrected 2026-06-12 — the
game targets both; development simply happens primarily from mobile)
**Saves:** `localStorage`. Only graphics settings persist today
(`stargrim.graphics.v1`); there is no game-state save layer yet.
**Source:** `Lattymoy/stargrim-source` (private)
**Deploy:** `https://lattymoy.github.io/stargrim-source/`

> **Phaser is gone.** The Phaser 3.60 title shell was deleted 2026-07-19
> ([[Shell Arc]]) — zero `phaser` references remain in `package.json` or `src/`.
> The runtime owns the canvas, the RAF loop, the input layer, and `game` state;
> the scene contract is `enter → update → render → exit` per `src/game/Scene.js`.
> Anything below that names a Phaser API is dead text — see
> [[Critical Rules]] § Scene lifecycle for the live contract.
>
> `package.json` still carries the old codename `project-pace`, as does
> `README.md`. Renaming is cosmetic and untouched; the game is Stargrim.

---

## API Keys

**Keys live in the Claude Project instructions, never in this file.**

This block used to hold six live secrets in plaintext. The GitHub PAT it carried
is **dead** — it returns `401 Bad credentials`. The PAT that is *not* in this
repo, held only in the Claude Project instructions, still authenticates fine.

That asymmetry is the whole lesson. GitHub scans pushed content for
provider-issued tokens — private repos included — and auto-revokes GitHub PATs it
finds. Pasting a working key in here does not restore access; it burns the
working key. **Never commit a credential to this repo.**

Services in use, keys supplied out-of-band:

| Service | Used for | Call shape |
|---|---|---|
| GitHub PAT | clone / push | `https://x-access-token:$T@github.com/...` |
| ElevenLabs | TTS + SFX generation | `/v1/sound-generation` |
| Retro Diffusion | sprite generation | — |
| Pixel Engine | 8-frame animation sheets | — |
| Gamelabs Studio | sprite jobs | `api.gamelabstudio.co`, `x-api-key` header, multipart form, async job polling |
| Freesound | sound library | — |
| Cloudflare | — | — |

No script, harness, workflow, or build step reads any of these — a sweep of
`scripts/`, `tools/`, `test-harness/`, and `.github/` returns zero hits. They are
a session crib sheet, not a build input, so removing them breaks nothing.

If a key ever *does* become a build input, it goes in `.env.local` (already
gitignored) and is read via `process.env`.

> **Outstanding — Mac's call, cannot be done from a session.** Deleting these
> lines clears the working tree, not the history: all six secrets remain readable
> in earlier commits. They are only genuinely safe once **rotated at the
> provider**. The GitHub PAT is already dead, so that one costs nothing to
> reissue; the other five are live and exposed.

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

## Critical Rules

**Canon lives in [[Critical Rules]] (`docs/bible/04-Tech/Critical Rules.md`). Read
it there.**

This section used to hold a second copy, and the copy went stale: its Scene
lifecycle block still named five Phaser APIs (`cameras.main.fadeIn`,
`SceneTransitionRenderer.cleanup`, `validateTransition`, `scene.start`,
`scene.add` guards) that were deleted with the Phaser branch on 2026-07-19, and
its Code block was missing the locked-bot rule and the single-source
`src/morph/` rule. The bible copy is a strict superset of everything here that is
still true — verified bullet by bullet before this section was collapsed; the
only lines that did not survive are those five dead Phaser rules.

Two copies of one law is the bug. There is now one copy.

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

## Dependencies — HISTORICAL (bootstrap starting point, superseded)

> **`package.json` is canon. The block below is the day-one wish list and is
> WRONG now** — it lists `phaser: ^3.60.0`, deleted 2026-07-19. What actually
> ships: one runtime dep (`rot-js`), and `eslint` / `husky` / `playwright` /
> `prettier` / `typescript` / `vite` in dev. Kept for the record; do not install
> from it.

### Original bootstrap list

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

## Bible Setup — HISTORICAL (bootstrap plan; the real tree diverged)

> The directory structure below is the **planned** shape. The bible as built is
> `00-Index/`, `02-Roadmap/`, `03-Systems/`, `04-Tech/`, `05-Art/`, `06-Combat/`
> — arcs got their own top-level section (`02-Roadmap/`, 27 docs) and the planned
> `01-Vision` / `03-World` / `05-UI` / `06-Content` / `07-Status` / `Templates` /
> `archive` were never created; status docs live inside `04-Tech/` as dated
> audits. **The conventions below still hold** — Dashboard is SSOT for active-arc
> state, wikilinks, the status vocabulary, abandoned-vs-deferred, never claim
> implemented for a file that is not on disk.

### Original bootstrap plan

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

## Portables from prior projects — HISTORICAL (day one is long past)

> Tier A was lifted at bootstrap. Kept as the record of where the primitives came
> from; Tier B is still a useful shopping list if one of those systems lands.

### Original list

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

## First-Session Checklist — HISTORICAL (COMPLETE)

> All eight steps shipped at bootstrap. **This is no longer a first session.**
> For what to do at the start of a session, see § Workflow → Session start above.

### Original checklist

1. Create private repo `Lattymoy/[repo-name]`.
2. `git init`, push initial commit.
3. Drop in `package.json`, `vite.config.js`, `eslint.config.js`, `.prettierrc`, `.husky/pre-commit`, `.github/workflows/deploy.yml`.
4. Create `docs/bible/00-Index/Dashboard.md` + `Game Vision.md` + `04-Tech/Critical Rules.md`.
5. Port Tier A primitives (font + save + static-analysis + release-notes validator).
6. Stub `src/main.js` + a `BootScene` that fades to a `TitleScene`.
7. First deploy verifies the full pipeline before any gameplay code.
8. Lock the scope statement before writing system #1.
