# Codebase Audit — 2026-07-21c

**Status:** REFERENCE. Fifth whole-repo audit, and the first to go looking at the GATES
themselves rather than at the code they guard. Two new instruments were built for it,
because both headline findings were invisible to every gate in the suite — necessarily so,
since one of them is about the gates.

```
src modules   156        src lines   65,046
bible docs     67        gates           67        instruments  14
```

Scoped to avoid re-reporting: [[Codebase Audit 2026-07-21]] covered the extraction
counters and the surfaceWorld monolith, and [[Codebase Audit 2026-07-21b]] covered the
per-frame constant and the moved-file gates. Nothing here repeats those.

---

## 1. Twelve of seventeen source-scanning gates can be satisfied by their own prose

A gate that scans source for a pattern has a specific failure mode: **its own explanatory
comment necessarily names the thing it is checking.** Without stripping comments first,
the comment satisfies the assertion and the gate passes against broken code.

Not hypothetical. It has happened twice here, both times caught by the break-proof rather
than by review:

- `wreck-render.test.mjs` was written **with** a strip, and its comment says a gate
  matching its own documentation is worthless.
- `loot-payout.test.mjs` was written a day later **without** one, and two deliberate
  breaks passed green because the word `material` appeared in the prose describing the
  bug.

`test-harness/gate-hollowness.mjs` finds every gate exposed to it: **12 of the 17 that
read source do not strip comments.**

**None is actually hollow today.** Stripping every comment from all 156 source files —
code untouched — and re-running produced no failures. So each is currently fine, but fine
**by luck**: the next comment edit removes the luck without failing anything. That is the
property worth recording, not the current count.

---

## 2. The universe view was removed; a live doc still called the gate WIRED

[[Warp & Travel]]'s status table read:

> Galaxy → universe gate (galactic core) — **WIRED** (instant `enterUniverse` switch)

There is no `enterUniverse` in `src/`. The view was **deleted**, and the code says so —
`galaxyMap.js`: *"always 'galaxy' now (universe view removed)"*, with `mapScene.js`
describing the black-hole-core descent as its replacement.

A live design doc asserted a feature was wired when it had been removed. **Corrected**,
along with `CORES_PER_DESCENT` in the same doc, which never existed as a named constant.

Worth saying plainly: this is not carelessness. **Nothing in the suite compares a claim to
the code**, so a status table is only as true as the day it was written. It is the same
shape as the "19 families reach the map" error from an earlier audit.

---

## 3. Code kept alive only by a tool

`orphans.test.mjs` treats editors and prototypes as entry points — correctly, since a
prototype-only module is genuinely live. The consequence is that **code dead to the GAME
stays green as long as a tool touches it**:

| module | lines | reached only by |
| --- | --- | --- |
| `src/space/map/universeRender.js` | 272 | `editors/class-editor.html` |
| `src/space/map/starMap.js` | 221 | a tool |
| `src/space/gameClock.js` | 65 | a prototype (already documented) |

`universeRender.js` is the sharp one: **272 lines rendering a view the game no longer
has**, surviving because one editor imports it. Not a defect on its own — an editor is a
real consumer — but *reachable* and *used by the game* are different questions, and only
the first is being asked.

---

## 4. Functions nothing calls

`test-harness/dead-functions.mjs` sits one level below module reachability: a function
inside a perfectly live module that no call site refers to. That is how something comes to
be *"wired at both ends and joined by nothing"* — the cavern arc's own phrase for this
exact shape.

**14 across 10 files.** Most are `_`-prefixed spares or thin API surface. The one worth
acting on:

- **`renderBackdrop`** in `src/space/celestial/backdrop.js` — **97 lines, a quarter of the
  module, zero call sites.** The module stays reachable because `renderPanorama` and
  `drawPanoramaSlice` serve prototypes and `backdropConfig`/`tileFbmX` serve a gate.
  Superseded by the panorama path.

Also listed and both mine: `_confirmWreckClaim` (the wreck-claim confirmation has no UI
yet — a known gap) and `isWreckLooted` (exported, no consumer).

**Resolved since it was flagged:** `_enterCaveMouth` was uncalled during the S3 work and
is now wired, with `cave-entry.test.mjs` covering it.

---

## 5. Live design docs naming code that does not exist

Restricted to `03-Systems`, which describes current design. The Dashboard is a changelog
and arc docs are records, so staleness there is expected and not counted.

**37 symbols across 10 docs.** Warp & Travel (8) is handled above.

| doc | count |
| --- | --- |
| Inventory | 8 |
| Sound | 6 |
| Ships | 4 |
| Surface Loop | 4 |
| Universe Objects, Extraction & Materials | 2 each |
| Procedural Morphs, Starfarers, Vessel Management | 1 each |

Spot-checked and genuine: Surface Loop still describes *"a pickup system — `pickups[]` with
`dropPickup`, collect-on-walkover at `PICKUP_RADIUS`"*, and none of those three exist.

---

## What the audits say together, now five deep

Each found the same fault one level further out.

1. Gates whose assertions never ran against what they forbade.
2. A layer with **no** assertions at all — and three user-visible bugs living in it.
3. A loop shipped with both its counters undefined.
4. A constant recomputed every frame, and gates pointing at a moved file.
5. **Assertions that cannot be wrong, because nothing compares them to the code** — a
   status table, a doc's named constant, a module's reachability, a gate's own comment.

The through-line: **"green" answers a narrower question each time you look closely.** The
fix has been the same shape every time — measure the layer the value actually reaches, not
the one it is described in.
