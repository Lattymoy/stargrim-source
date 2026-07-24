# Codebase Audit 2026-07-24f — Post-Cavern-Prop

**Status:** RECORD (2026-07-24) — findings, one of them fixed in the landing.

**Scope:** the merged head after the [[Cavern Prop Arc]] closed (S1–S2d).
Related: [[Codebase Audit 2026-07-23e]] · [[Cavern Prop Arc]] ·
[[Performance Budgets]].

---

## 1. THE FIND: 30,240 allocations a second, from yesterday's own landing

S2b's `jobs()` rebuilt an object **and a closure** for all ~252 formations
**every frame** — 30,240 allocations a second at 60fps, plus a full sort of
the same static list each time. Pure GC pressure, invisible to every gate the
repo has: the tests assert behaviour and the perf budgets never covered the
cavern.

**Root fix, not a tune.** A formation is static — kind, seed, yaw and the
ground under it never change — so its atlas rect and world anchor are known
once. `prepare()` now builds the job list on first resolve, **pre-sorts it by
world y** (static rock has a fixed depth order), and `jobs()` reuses that same
array, writing two screen coordinates per entry. Per-frame allocation: zero.
Per-frame sort of the rock: gone. Gated by two new asserts, and the
uniform-scale assert followed the rewrite as a law rather than a spelling.

**The lesson, for the doctrine:** a gate that proves a feature *works* says
nothing about what it *costs*. The cavern has no perf group at all — see 4.

## 2. Certifications on the merged head

**96/96 suites bare-exit. Surface parity 21/21. Rig parity 6/6.** Typecheck,
lint, format clean. The cavern formations gate stands at 33 asserts.

## 3. The board

surfaceWorld 4,193 / 57.4 — flat again since e. rover.js 4,602 / 9.2. The new
cavern modules are small and healthy: `cavernFormations` and
`cavernFormationRender` both well under any survey threshold. Dark set holds
at 5/962. Nothing but the hub scores past 10.1, unchanged since the campaign
ended.

## 4. Standing, and one new gap

- **The cavern has NO perf group.** `perf-budgets` covers DRIVE, COMBAT,
  ATMO, BIOMES, MOUTH, QUALITY — all surface. Everything the Cavern Prop Arc
  added (the light bake, the merged painter pass, ~252 sprite blits a frame)
  is unmeasured. Finding 1 was caught by reading, which is not a system.
  **Recommended next instrument:** a CAVERN group.
- **The cavern has no pixel golden** either (frame-diff is a slice tool), so
  `CAVE_DARK` and the formations are eye-judged, as recorded in the arc.
- **QUALITY/smooth** remains the known standing red (recorded at
  [[Codebase Audit 2026-07-23b]]; bisect on file; device re-derive
  supersedes).
- No code-class open bugs.

## 5. Bible truth

No live doc contradicts the arc: [[Surface Loop]]'s sinkhole section was
trued at e and correctly describes the baked mouth with the procedural draw
as cold-load fallback. The arc doc carries both of this session's corrections
(the yardstick error, the false "existing sorted draw" claim) rather than
quietly dropping them.
