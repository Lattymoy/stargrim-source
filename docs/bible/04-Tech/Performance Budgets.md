# Performance Budgets

**Status:** LIVE (Gate Housekeeping Arc S9, 2026-07-22). The numbers are
DERIVED at 2x measured worst per arc decision 4 — **Mac adjusts them**, either
by editing `test-harness/baselines/perf-budgets.json` or by re-deriving on his
own device (`node test-harness/perf-budgets.mjs --derive`), which is the more
meaningful act: these were measured in a headless CI container and are
machine-relative regressions guards, not device targets.

Related: [[Gate Housekeeping Arc]] · [[Monolith Survey 2026-07-22]] · [[Gate Laws]]

---

## Method

Substrate: surfaceWorld's own gated profiler (`window.__perf` — EMA
milliseconds per render pass, five buckets, zero cost while off). The prover
(`test-harness/perf-budgets.mjs`) lifts the parity page — never a copy — boots
every parity scenario exactly as the golden does, then runs a LIVE loop
(`window.__tick`: updateMorph + renderSurface, time advancing) for 40 warmup +
90 sampled frames, and folds the worst EMA per PARITY GROUP, the same
partition the golden and the coverage law use. `--derive` writes budgets at
2x that worst; a plain run re-measures and fails any bucket over budget.

Frame timing is noisy, so the prover is STANDALONE like parity and coverage —
run before perf-relevant work, never in `test:fast`. The fast suite holds the
contract instead (`perf-budget.test.mjs`): every group × bucket budgeted at a
sane value, the profiler's buckets still exist in source, the page still
exposes the loop primitive, the prover still lifts rather than copies.

## The budgets (2x container-measured worst, ms per frame)

| group | terrain | blit | atmo | morph | total |
|---|---|---|---|---|---|
| BIOMES | 262.16 | 0.1 | 0.02 | 4.41 | 266.67 |
| ATMO | 125.5 | 0.07 | 0.61 | 2.66 | 128.85 |
| QUALITY | 262.53 | 1.25 | 0.04 | 7.53 | 271.33 |
| DRIVE | 248.54 | 0.06 | 0.02 | 7.17 | 255.78 |
| COMBAT | 269.68 | 0.07 | 0.02 | 35.99 | 305.75 |

## Reading them

The container's software raster dominates everything (terrain ~125–135ms
measured; a real device with GPU-composited canvas runs far under this) — the
useful signal is the SHAPE: combat's morph bucket is 4–8x every other group's
(sprite + FX glows under a live wave), atmo is near-free outside the ATMO
group, and blit only registers under the QUALITY presets. A regression that
doubles any bucket trips its budget regardless of the machine, which is the
job. The standing target-Android p50/p95 item remains Mac's device
measurement — this file is the regression floor underneath it, not that
number.
