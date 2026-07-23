# Codebase Audit 2026-07-23c — Post-Crew-Rig

**Status:** RECORD (2026-07-23) — findings and measurements; supersedes nothing.

**Scope:** the [[Crew Rig Arc]]'s aftermath plus the whole-repo state at day's
end, audited by instrument. Related: [[Codebase Audit 2026-07-23b]] ·
[[Crew Rig Arc]] · [[Monolith Survey 2026-07-22]].

---

## 1. The rig package — airtight

Scripted, not eyeballed. **Every consumer's import list resolves against the
new barrel**: crew-rig-prototype 33/33, weapon-stance 15/15, movement 5/5,
stargazeScene 5/5 (init, setState, createDefaultPose, drawRiggedIdle,
setPalette — the game surface exactly as surveyed). **Zero orphan exports**
across the four rig modules: every export of state/frames/customize/draw is
consumed by the barrel, a sibling, a prototype, or the game.

## 2. Certifications on the merged head

87/87 suites bare-exit. Surface parity **20/20** — certified through the
parallel session's Morph Swap landings (S4b/S5: the forfeited machine flying
off, then staying as wreckage). Rig parity 6/6 at S5's close, the baseline
never re-cut across the whole arc.

## 3. The board, post-campaign

| module | lines | score | note |
|---|---|---|---|
| surfaceWorld | 3,973 | 53.4 | the hub; **+149 since V4** — the Morph Swap arc accreting, the expected pattern, parity held through it |
| ship/modules.js | 2,475 | 10.1 | |
| vesselScene.js | 1,480 | 8.9 | |
| rover.js | 4,543 | 8.9 | big, low churn-relative |
| rig/frames.js | 4,821 | 5.8 | pure data — the survey scores it low correctly |

crew-rig.mjs (86 lines) no longer ranks. **Nothing but the hub scores past
10.1** — the monolith campaign's end-state, confirmed by measurement. The
trend worth watching is the hub's re-accretion rate: live feature work lands
there by design, and the next carve target will be whatever new mass
coheres.

## 4. Bible truth

One stale recipe found and fixed: [[Equipment Layering]]'s PACK_TUNE tuning
instructions pointed at the barrel; the constant lives in `src/rig/draw.js`
(re-exported). Every other live-doc reference to `crew-rig.mjs` holds at the
API level — the barrel IS the rig's public front door, which is the point.

## 5. Standing items

Unchanged from [[Codebase Audit 2026-07-23b]]: the QUALITY/smooth perf
exception (recorded red, bisect recipe on file, device re-derive
supersedes), and the design opens in Mac's domain. No code-class open bugs.
