# Codebase Audit 2026-07-23d — Post-Mouth, the Shared-Tree Audit

**Status:** RECORD (2026-07-23) — findings and measurements; supersedes nothing.

**Scope:** the merged head after [[Cavern Prop Arc]] S1's joint landing and
the parallel session's Persistence/zones/cockpit work. Related:
[[Codebase Audit 2026-07-23c]] · [[Cavern Prop Arc]] · [[Performance Budgets]].

---

## 1. THE FIND: the perf-budget file was sheared — by ordering, shipped by me

`--derive --group MOUTH` zero-filled **every unmeasured group** on its way
out: the whole-file writer ran and `process.exit(0)`'d BEFORE the add-only
guard the parallel session had written — the guard was dead code, the shear
it existed to stop shipped through it, and **my own S1 `git add -A` swept
the sheared baseline into `1dbed6fb`**. Audit-c's "all groups inside" ran
pre-shear and stands; every comparison between the shear and this audit was
against zeros.

**Root fix (the DERIVE ORDER LAW):** the guard now runs before any writer;
the group path MERGE-writes existing∪{new group}; the whole path REFUSES to
write any group it did not measure — a written zero is a shear, never a
truth. **File restored** from S9's budgets merged with the legitimate MOUTH
block; verified COMBAT and MOUTH inside against real numbers.

## 2. Certifications on the merged head

92/92 suites bare-exit. Surface parity **21/21**; rig parity **6/6**.
MOUTH perf inside budget. QUALITY returns to its KNOWN standing red
(recorded at audit-b; bisect on file; device re-derive supersedes) — now
visible again precisely because the budgets are real again.

## 3. The board

surfaceWorld 4,190 / score 57.2 — **+366 across today's feature landings**
(Morph Swap, zones, persistence, the mouth). The hub's re-accretion is the
watched trend from audit-c, now with a slope; nothing else moved
(ship/modules 10.1, the field ≤8.9, dark set 6→5).

## 4. Bible truth

[[Surface Loop]] trued: the sinkhole section now records the baked mouth as
the present treatment (Mac's S1 verdict quoted), the 2026-07-21 local-rock
law carried forward as the fallback's law and as the palette-indexing
rationale. [[Equipment Layering]] was trued at audit-c; no other live-doc
staleness found.

## 5. Shared-tree lessons (both sessions, one checkout)

Two collisions in one landing: my duplicate loader draft aliased their
imports (lint caught it); their derive ordering sheared the baseline (this
audit caught it). Both cures are structural — lint's glob now covers
everything that executes, and derive cannot write what it did not measure.
The tree is one place; `git add -A` sweeps the other session's in-flight
state, and the commit author owns what they sweep.
