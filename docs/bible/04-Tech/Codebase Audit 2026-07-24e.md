# Codebase Audit 2026-07-24e — The Injury Law Under the Glass, S7 Verified

**Status:** RECORD (2026-07-24) — findings and fixes. **Scope:** everything
since [[Codebase Audit 2026-07-24d]]: Grade Arc S7 (the zero-Hitpoints law,
the verdict flow, the heal clock, the grade spill) plus the naming lock and
the seat parking. Related: [[Grade Arc]] · [[Grade System]] · [[Starfarers]].

---

## 1. Verified whole

- **Fresh baseline 105/105**; the injury gate proves both branches with an
  injectable rng and spies the no-roll law; the heal boundary and the seal
  gate are red-proven; the wreck suite rides the grade-spill law.
- **`deployed` is a real record field** — the audit hypothesis that the scene
  invented it was WRONG: `kill()` in the generator owns it. The finding
  became the opposite fix (below).

## 2. THE FINDS (all fixed, one gate-proven)

1. **The scene hand-rolled the kill.** The death branch set `alive` and
   `deployed` by hand, bypassing the record's own `kill()` primitive — so a
   cavern death stamped no `diedAt` and no cause. Fixed: the scene delegates
   to `kill(sf, { cause: 'cavern-hitpoints' })`.
2. **A dead pilot could be SEALED into a fresh encounter.** The carry-out
   walks through rooms, and `tryEnter` did not know the pilot was dead — a
   corpse could trigger a new wave, music and all, in the frames before the
   climb-out. Fixed at the sim (`!S.pilotDead` gates encounter entry),
   gate-proven with a seal-counting stub and red-proven by severing the
   gate.
3. **The carry-out picked `openings[0]`.** The death exit now prefers the
   opening matching `_entryKind` — the mouth the pilot came in through —
   falling back to the first only when the entry kind is missing.
4. **The injured pips read the WRONG record.** The pip row asked
   `getActive()` — but death promotes a survivor, so for the carry-out
   frames the pips would show the *promoted* pilot's health state. They now
   read the captured pilot the sim actually runs.

## 3. Bible corrections

[[Starfarers]] (injury LIVE, the legacy path consumer-less),
[[Grade System]] (the roll marked LIVE with its module), [[Morph Design]] (a
surviving "Storage stat" sentence contradicted its own retirement banner —
rewritten to the module-cap truth).

## 4. Standing after this audit

No open questions. The parked ledger stands. The road: **S8 — ENGINE +
danger weighting + the balance sweep**, the arc's finale.
