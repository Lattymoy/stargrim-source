# Dashboard

**Active arc:** Bootstrap — repo + bible + Tier A ports + first deploy.

---

## Project

| | |
|---|---|
| **Codename** | Project Pace (final name TBD) |
| **Version** | 0.1.0 |
| **Stack** | HTML5 + Phaser 3.60 + Vite |
| **Language** | JavaScript (ES modules) |
| **Platform** | Mobile-first, PC secondary |
| **Saves** | TBD (IndexedDB or localStorage — decide before save layer lands) |
| **Source** | `Lattymoy/project-pace` (private) |
| **Deploy** | `https://lattymoy.github.io/project-pace/` |

---

## Pitch

Mobile-first space RPG: scour solar systems, keep your crew alive, fight 2D slight-iso ground combat.

See [[Game Vision]] for pillars.

---

## Systems

| System | Status | Notes |
|---|---|---|
| Boot → Title scene flow | LIVE | Placeholder Phaser text on Title (Fight Life font pending) |
| Scene transition contract | LIVE | Ported from vestige-gps. Empty cleanup body, fills as systems land |
| Procedural sprite system | PARTIAL | Pieces 1-5 (rig + IK + walk + idle + pixel-art head) in `crew-rig-prototype.html`. Piece 6 (procedural base body — skin/eyes/mouth/briefs) in `src/sprite/` + `procedural-base-prototype.html`; mounts to the existing rig via `generateBase()`. Pieces 7+ (hair, clothing layers, walk-frame leg art) pending. |
| Equipment / pack / holsters | PARTIAL | Backpack rig element (`drawPack` + `pack` palette) wired into idle/walk; holster system (hip + pack-side, facing reveal) + tuning views in `weapon-stance-prototype.html`. Back-weapon mounts not yet eye-tuned. See [[Equipment Layering]]. |
| Save layer | SPEC DRAFT | Port from project-fist `src/career/save/` |
| Bitmap font | SPEC DRAFT | Port from **project-fist** (Fight Life). Path TBD — deferred. |
| Crew | SPEC DRAFT | Pillar 1 — design not started |
| Solar system exploration | SPEC DRAFT | Pillar 2 — design not started |
| Ground combat (2D slight-iso) | SPEC DRAFT | Design deferred |
| Static-analysis script | SPEC DRAFT | Port from starfire `scripts/starfire-check.mjs` |
| Release-notes validator | SPEC DRAFT | Port from project-fist `test-harness/audit-release-process.mjs` |

Status values: `LIVE` / `PARTIAL` / `NOT CONNECTED` / `SPEC DRAFT` / `DESIGNED` / `DEFERRED` / `SUPERSEDED`.

---

## Open decisions

- **Pillar 3** — deferred to later session. Blocks differentiator paragraph in [[Game Vision]].
- **Final game name** — placeholder "Project Pace" until locked.
- **Save backend** — IndexedDB vs localStorage. Pick before porting save layer.
- **Font source path** — Fight Life font from project-fist, exact path deferred. Resolve before Tier A port.

---

## Recent activity

| Date | What |
|---|---|
| 2026-05-28 | Equipment system - backpack rig element (`drawPack`: tall rucksack body + dual shoulder straps + `pack` palette axis, `PACK_TUNE` baked dx0.5/dy0.75/scale1.2), wired into `drawRiggedIdle`/`drawRiggedWalk`. Holster system in `weapon-stance-prototype.html`: hip pistol (over shirt, behind arms) + rifle/machete on pack side slots with facing reveal. Canonical `DEPTH` layer order documented; layer-spanning elements split (reload arm upper-behind / forearm-front). Flip + Lock controls. See [[Equipment Layering]]. |
| 2026-05-20 | Procedural base — DETAIL SCALE-UP (iter13-15). Native rescaled 11×25 → 21×49 (2×, ~3.7× pixel budget). Real headroom for sclera+pupil eyes, nose, mouth, articulated chest/legs/hands. Rig REST scaled accordingly (hipMidY 10→21, shoulderMidY 18→36, headPivotY 19→38; bone lengths L1/L2 LEG 5→10, ARM 3→7; shoulder X ±3→±6). Default prototype zoom 6→4 (sprite ~84×196 px on screen). |
| 2026-05-20 | Procedural base — FRONT-VIEW pivot (iter08→iter12). Native rescaled 9×22 → 11×25 (matches Mac's chunky-pixel-art reference). Rig REST anchors scaled accordingly in `procedural-base-prototype.html` (hipMidY 5→10, shoulderMidY 13→18, headPivotY 14→19; bone lengths L1/L2 LEG 3→5, ARM 2→3; shoulder X ±1.5→±3). Two eyes, two arms, two legs visible, symmetric around x=0. `crew-rig-prototype.html` keeps its side-view REST values for now — divergence intentional and documented. |
| 2026-05-20 | Procedural sprite system piece 6 — base body. `src/sprite/{palette,grid,anatomy,compose,bake,index}.js`. Standalone tuning HTML `procedural-base-prototype.html` mounts the procedural parts on the live rig (idle breath, walk hip-bob, palette swaps in real time). Body native 9×22, mounts via the existing `drawRiggedPart` contract. Visual gallery at `public/visual-changes/procedural-base/`. |
| 2026-05-16 | Bible bootstrapped. Vision pitch + pillars 1–2 locked. |
| 2026-05-16 | Repo created, configs in place, Pages enabled. |
| 2026-05-16 | Boot → Title flow live. Scene transition contract ported from vestige-gps. |
| 2026-05-16 | Procedural sprite system piece 1 — rig core + 2-bone IK, posable. Iso dropped; pure 2D side-view + facing flip per Mac's direction. |
| 2026-05-16 | Procedural sprite system piece 2 — walk cycle, ported from project-fist `walkGeo.js`. Legs only (arms slider-static); RAF loop at walkSpeed. |
| 2026-05-16 | Procedural sprite system piece 3 — arm swing during walk. Anti-phase to legs (contralateral coupling), modulates around slider hand baseline. |
| 2026-05-16 | Procedural sprite system piece 4 — idle breath. Slow body bob + shoulder lift on inhale. Tick refactored to accumulate pure time; speed applied per-mode. |
| 2026-05-16 | Procedural sprite system piece 5 — pixel-art head replacing yellow circle. Side-view tapered silhouette, hair cap, single eye pixel, front-lit shading. Default palette only (variation in piece 9). |
| 2026-05-16 | Rig scale-up 1.5×. REST proportions, limb lengths, walk/idle amplitudes, head pixel-art budget (5×8 → 7×12) all scaled. Default zoom 5→4 to fit canvas. Nose-notch silhouette step (forehead 7-wide → mid-face 5-wide) made explicit. |
| 2026-05-16 | Rig further scaled to 2× total (1.33× from prior). Head budget 9×14, multi-layer skin shading (skinDeep accent), hair detail (hairHi/hairSh), forward fringe wisp. Default zoom 4→3. Mac asked for more detail. |
