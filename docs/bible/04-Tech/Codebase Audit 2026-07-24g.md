# Codebase Audit 2026-07-24g — The Golden Was Red

**Status:** RECORD (2026-07-24) — findings; one live incident cured in the audit.

**Scope:** the merged head after the crew-portrait fix, the Grade Arc's surface
landing, and the parallel session's cavern-distortion diagnosis. Related:
[[Codebase Audit 2026-07-24f]] · [[Gate Laws]] · [[Grade System]].

---

## 1. THE FIND: surface parity was RED on main, and had been for three landings

Four scenarios had moved and never been re-baselined: **ROVER/drive,
ROVER/liquid, SCORCHED/drive** (DRIVE) and **COMBAT/sealed** (COMBAT).

**Cause, verified not guessed:** `8b9c0579 Grade Arc S3` multiplies TOP SPEED
by grade (`morphSpeedMul` in surfaceDrive) and adds a per-machine barrier to
the combat intake. Both are deliberate, both are covered by that arc's own
`grade-surface.test.mjs` — the behaviour is right; only the golden was stale.
Re-baselined **DRIVE and COMBAT only**, exactly as the harness instructs:
four hash lines across two group files, every other group untouched, full
parity green at 21/21.

**Why it survived:** `surface-parity` and `rig-parity` are NOT part of
`test:fast`. A behaviour change lands fully green on the suite and leaves the
golden red, invisibly. It then survived **two subsequent audits** — neither
ran the full parity — before this one caught it. That is a process gap, not a
one-off mistake, so the cure is written into [[Gate Laws]]' own file:
`test-harness/OWNERS.md` now states the goldens are outside `test:fast` and
tells a session touching pixels to run `--group <G>` (about 40s) and
re-baseline in the same commit.

## 2. Certifications after the cure

**99/99 suites bare-exit. Surface parity 21/21. Rig parity 6/6.** Typecheck,
lint, format clean.

## 3. The board

surfaceWorld 4,217 / 58.0 — the hub still absorbing live feature work (Grade
S3, cavern names, the HUD). rover.js 4,602 / 9.2. Nothing else past 10.1;
dark set holds at 5/962. The new UI module (`crewPortrait`) is small and
single-purpose.

## 4. Standing gaps, unchanged and new

- **The cavern still has no perf group** (recorded at f). Everything the
  Cavern Prop Arc added remains unmeasured.
- **The goldens are outside the automated set** (this audit) — now documented
  rather than merely known.
- **QUALITY/smooth** remains the known red from [[Codebase Audit 2026-07-23b]].
- **One design assumption of mine wants Mac's eye:** ship crew are linked to
  roster starfarers BY INDEX (`starfarers[i]`). It is the simplest honest
  mapping and degrades to a silhouette when a seat has no person, but whether
  seat order should equal roster order is a design call, not an engineering
  one.
- No code-class open bugs.

## 5. Bible truth

No live doc contradicts the merged head. The arc docs for Cavern Prop and
Grade carry their own corrections. This audit adds the golden-gap law to
OWNERS.md, which is itself gated by `parity-baseline.test.mjs`.
