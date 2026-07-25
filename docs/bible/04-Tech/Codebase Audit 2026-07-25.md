# Codebase Audit 2026-07-25 — The Phase Class, and a Coverage Hole I Made

**Status:** RECORD (2026-07-25) — findings; two fixed in the audit, two open.

**Scope:** the merged head after the cavern horizon fix, the ground-lattice
work, the build repair, and the parallel session's Module Unlock / Figure-Record
Unification arcs. Related: [[Codebase Audit 2026-07-24h]] · [[Gate Laws]].

---

## 1. Certifications

**112/112 suites bare-exit. Surface parity 25/25. Rig parity 6/6.
`npm run build` GREEN (16.7s)** — the first audit that can say that, since the
build was broken for six days until yesterday. Typecheck, lint, format clean.

## 2. THE FIND I MADE MYSELF: the rig went dark

The survey's dark set jumped **5 modules / 962 lines → 10 / 8,100**. Cause:
`rig/frames`, `rig/draw` and `rig/customize` — **7,012 lines** — lost all
`test:fast` reach. They had exactly one thread into the suite, through
`crewPortrait`, and when portraits moved to the baked amber PNGs that thread
was cut. Their real gate, `rig-parity`, lives OUTSIDE `test:fast` (the goldens
gap from [[Codebase Audit 2026-07-24g]]), so a barrel break would only have
surfaced when somebody ran the golden by hand.

Note DARK here means *no suite reaches it*, not *unused* — a coverage metric,
which is why it was invisible to every other check.

**Fixed:** `rig-barrel.test.mjs` IMPORTS the barrel — restoring reach and
guarding the Crew Rig Arc's whole thesis, that `crew-rig.mjs` is a front door
nobody has to look behind. Seven asserts: the five-name game surface, the wide
prototype surface, the catalogues being populated, the limb constants,
`createDefaultPose` returning a fresh clone, `resolveJoints` answering a
headPivot, and no undefined export. Dark set is back to 5 / 962.

## 3. A FLAKE, recorded not dismissed

`crew-unification.test.mjs` → "a placed hand labels its POST" failed **once**
in a suite run, then passed standalone twice and in-suite on re-run. Faithfully
replicated in isolation, all three of its conditions hold. The runner is
sequential `spawnSync` in separate processes, so this is **not** cross-suite
pollution — it is a nondeterministic input inside that file. It belongs to the
parallel session's arc; recorded here with the reproduction notes rather than
papered over, because an intermittent gate erodes trust in every green run.

## 4. The board

surfaceWorld **4,386 / 62.5** — climbing steadily with live feature work
(Module Unlock, the info card, grade plumbing). It is the one number worth
watching; nothing else is past 10.1. rover.js 4,622 / 9.5.

## 5. Standing gaps

- **The cavern has no perf group** (open since
  [[Codebase Audit 2026-07-24f]]) — everything the Cavern Prop Arc added
  remains unmeasured, and the ground-lattice work added a call per sprite.
- **The goldens sit outside `test:fast`** — documented in OWNERS.md at g, and
  the direct cause of §2 going unnoticed.
- **The near-band 9.07% cavern residual** — a separate defect from the horizon
  seam, untouched by every experiment in [[Codebase Audit 2026-07-24h]].
- **QUALITY/smooth** — the known red from [[Codebase Audit 2026-07-23b]].
- **An orphaned `autostash`** sits in the shared checkout holding
  `settlementWorld.js` and two harness files — the parallel session's shelved
  work. Left alone deliberately: it is not mine to drop.
- Six prototypes are unregistered from the build and need porting if Mac wants
  them back (two on the retired stat model, one on removed renderer exports,
  three on `initCrew`).

## 6. Bible truth

No live doc contradicts the merged head. The cavern probe carries the horizon
fix and its method; the seven dead ends stay recorded with their numbers.
