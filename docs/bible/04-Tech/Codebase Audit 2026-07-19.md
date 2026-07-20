# Codebase Audit — 2026-07-19

**Status:** REFERENCE. A whole-repo audit at Mac's request, run with instruments rather
than by reading. Every figure below is measured. Findings that were fixed in the same
pass are marked FIXED; the rest are recorded as they stand.

Scope at the time of the audit:

```
src modules      133          src lines    58,475
bible docs        60          gates            39
prototypes        74
```

---

## 1. Wiring: what is exported and never used

803 exported symbols, **64 never referenced outside their own module** (8%).

Nearly all of it is documented staging rather than rot. `addNavObstacle` /
`syncNavObstacles` are the Slice 9 nav work, `buildDreadnought` / `buildFreighter` are
in the Vessel Integration Arc, `mkShipFrame` and `spawnCrew` both appear in the
Dashboard. The pattern this repo keeps hitting — ported, gated, waiting on a consumer —
is healthy as long as it is written down, and it is.

The exception is `src/starfarer/synth.js`: five exported voices (`voiceBeam`,
`voiceBolt`, `voiceMelee`, `Sfx`, `voiceReload`) that appear in **no bible document at
all** and have no consumer. It is a complete synth layer nobody has claimed. See finding
4 — it also turned out to be carrying a latent defect.

---

## 2. Bible cross-references

**1,021 wikilinks, 2 broken** — both introduced the same day, in Surface Loop: one
pointed at a code module rather than a document, and one had been split across a line
break. **FIXED.**

At 0.2% this is in good shape for a 60-document bible.

---

## 3. Constant drift

74 exported numeric constants; 55 are quoted with a number nearby somewhere in the
bible. Most apparent mismatches are the instrument's fault (`PIX` matching "PIXELIZE").
Three were real:

- **`SHADE_BANDS`** — Dungeon Combat Arc said the ramp quantises to 5 levels; the code
  says 9. The line immediately below it in `cavernSurface.js` still reads *"TEX deltas
  were tuned against a 5-band ramp"*, which dates the change. **FIXED** in the doc, with
  the history kept.
- **`FIGURE_H`** — NPC Figures said 16, code says 16.05. **FIXED.**
- **Name collisions.** `CELL_H` is exported by three modules at three values (8, 9, 10),
  `CAP_H` by two (9, 10), and `CELL_JITTER` by two (0.3 in `encounterZones`, 0.55 in
  `wreckSites`). This makes any bible sentence of the form "CELL_JITTER is 0.3"
  unverifiable — there is no single right answer. The `wreckSites` one was added the
  same day and is renamed **`WRECK_JITTER`**. **FIXED.** The font ones are left alone;
  they are long-standing and each is correct in its own document's context, but the
  hazard is now on the record.

---

## 4. Gates: the assertions that do not assert

496 `ok()` assertions across 39 gates. Two real defects, both in gates that had been
green since they were written.

### The Phaser gate did not detect Phaser

`shell.test.mjs` carries the architectural invariant that Phaser stays removed. Its
pattern matched only `from 'phaser'` and `require('phaser')`. Planted in a real source
file, these were the results:

```
import 'phaser';                    PASSED   <- the simplest form, missed
import Phaser from 'phaser';        caught
const P = require('phaser');        caught
import * as P from 'phaser';        caught
export * from 'phaser';             caught
await import('phaser');             PASSED   <- also missed
```

A bare side-effect import and a dynamic import both walked through the one gate whose
job is keeping Phaser out. **FIXED**; all six forms now caught.

The same gate was also **hollow on an empty file list** — setting `srcFiles = []` still
returned 5/5 green, because every check is an `.every()` over that list. **FIXED** with
an explicit assertion that the walk finds modules.

### The audio gate was scoped to a folder, not to its invariant

`audio-rng.test.mjs` enforces that the audio layer never draws from `Math.random`,
because audio fires on the audio clock and so consumes gameplay-stream values at
wall-time-dependent points — the fault that made a seeded combat capture refuse to
reproduce. The gate walked `src/audio/` only.

Two modules do audio outside that folder, and **both violated the invariant**:

- `src/starfarer/synth.js` — builds a noise buffer from `Math.random` while scheduling
  on `c.currentTime`. Dormant (nothing imports it), so nothing was broken, but wiring it
  up would have silently broken seeded replay with the gate green.
- `src/space/warp/warpTransition.js` — **live**. Creates its own `AudioContext`,
  schedules on `_actx.currentTime`, and built its noise buffer the same way.

Both **FIXED** to use `arand`. The gate now follows the invariant rather than the
folder: every module touching an `AudioContext` is in scope.

That widening needed one refinement. `warpTransition` also jitters the camera on the
*frame*, which carries none of the wall-time hazard, so the gate honours an explicit
`audio-rng-exempt` marker written next to the draw. An exemption is now a visible,
justified decision rather than a silent gap.

### Vacuous-pass exposure — measured, then closed

`[].every(pred)` is `true`. That is correct JavaScript and a trap in a gate: an
assertion of the form `itemsByKind('weapon').every(isWellFormed)` says nothing at all if
the catalog returns no weapons, and it says it in green.

Proven rather than inferred. Stubbing `itemsByKind` to return `[]`:

```
before   inventory-items: 17 passed, 1 failed
after    inventory-items: 12 passed, 6 failed
```

Five separate assertions — about weapons, consumables, materials, warp cores and
glint — had all been checking nothing. Only a dedicated partition check noticed anything
was wrong at all.

**FIXED** with `allOf(list, pred)`, added to `test-harness/lib/harness.mjs`: `.every()`
that returns false on an empty list. It is applied where the collection is **computed**,
across `inventory-items`, `combat-core`, `station-panel-controller`, `starfarer-roster`,
`collapse-audio`, `dungeon-foes`, `figure` and `wreck-sites`. Module-level literals like
`STAT_KEYS` or `PLANS` cannot be empty and are left alone.

Two notes on the detection itself, because it kept moving. A first pass reported 36
unguarded calls by looking for guards on the same line; a second reported 10 by looking
file-wide; a third reported 62 after widening the comparison forms it recognised. All
three were wrong in different directions, because a guard can be `=== 2` on the line
above, `>= 10` forty lines earlier, or structural (a fixed 8,100-point sample grid that
cannot be empty). **The count was never the useful artefact — the empty-stub experiment
was.** `warp-cores` and `crew-wages` both looked unguarded to two of the three detectors
and are in fact fine, each paired with a length assertion on the adjacent line.

`test-harness/lib/harness.mjs` also had **zero consumers** before this; `allOf` gives it
its first.

---

## 5. What this says about the gate estate

The two real defects share a shape, and it is the one this project keeps rediscovering:
**an assertion that never ran against the thing it forbids**. Neither gate was wrong
about its invariant. Both were wrong about their reach — one by a regex that did not
cover the simplest syntax, one by a directory that did not contain all the code.

Writing an assertion is not the same as proving it fires. The habit that catches this is
cheap: plant the violation, watch it go red, remove it. Both defects here were found in
under a minute that way, after months green.
