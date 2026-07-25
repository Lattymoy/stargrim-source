# Codebase Audit 2026-07-24h — The Seam-Key Class

**Status:** RECORD (2026-07-24) — findings; one live bug found and fixed in the audit.

**Scope:** the merged head, audited specifically against the failure class that
produced THREE bugs in one day. Related: [[Codebase Audit 2026-07-24g]] ·
[[Gate Laws]].

---

## 1. The class worth auditing for

Three separate bugs today were the same shape: **a writer and a reader
disagreeing on a key across a seam.** JavaScript answers `undefined` rather
than erroring, so nothing fails, nothing logs, and the feature simply does
nothing:

- `img` written / `portrait` read — every crew slot silently drew a silhouette
- `txt` written / `text` read — every wreck floater drew the string "undefined"
- a stale comment ("portraits aren't authored yet") read instead of a directory

So this audit built a scanner rather than re-certifying green: for every
`pool.push({...})` in src, collect the literal keys written, compare against
the keys siblings write and that anything reads.

## 2. THE FIND: a second `txt` floater, still live

`src/space/surfaceDrive.js:1052` pushed `txt: '14'` — the extractor's damage
number. **It has been drawing "undefined" over the machine**, while the
player's own slam number twenty lines below writes `text` and reads fine. The
fix Mac's report drove yesterday only reached `wreckFloater`; a
surfaceWorld-only assert could never have seen this one.

**The root, named:** `combatFloaters.js` exports a **`makeFloater` factory**
that already produces the correct shape — and the CAVERN uses it
(`cavernSim.js`, three sites). The surface hand-rolls object literals at nine
sites instead. That is precisely why both `txt` bugs were on the surface side
and the cavern had none.

**What was done:** the live bug fixed, and the gate rebuilt to derive its
required shape **from `makeFloater`'s own return** and scan every floater
literal in BOTH surface files — proven red by restoring the drive
misspelling, which the previous assert passed straight over.

**RECOMMENDED, NOT DONE (Mac's call):** route all nine surface sites through
`makeFloater` with an options bag for their varied `vy`/`life`/`z`. That is
the true root — a factory nobody bypasses cannot be misspelled — but it is a
nine-site refactor with real parity risk (each site has its own motion
values), and an audit is the wrong place to smuggle that in.

## 3. Other scanner output, adjudicated

The remaining divergent pools are legitimate polymorphism, not defects: map
`nodes` (galaxy vs universe generators build different node kinds), orbital
`objects` (planets vs stations vs moons), `dust` (`glint` is an optional
sparkle flag), cavern `BIOMES` (`glow` optional per treatment). `big` on
floaters is optional and defaulted in the factory, so it is excluded from the
required set by name.

## 4. Certifications

**108/108 suites bare-exit. Surface parity 25/25** (the golden has grown with
the parallel session's work). **Rig parity 6/6.** Typecheck, lint, format
clean. COMBAT parity re-run over the drive fix: 3/3.

## 5. The board

surfaceWorld 4,232 / 59.5 — climbing again with live feature work. rover.js
4,622 / 9.5. Nothing else past 10.1; dark set holds at 5/962.

## 6. Standing gaps

- **The cavern still has no perf group** (open since
  [[Codebase Audit 2026-07-24f]]).
- **The goldens remain outside `test:fast`** — documented in OWNERS.md at g.
- **QUALITY/smooth** remains the known red from [[Codebase Audit 2026-07-23b]].
- The `makeFloater` routing above.
- No other code-class open bugs.
