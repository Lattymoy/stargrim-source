# test-harness

Three families live here. They answer different questions and are run differently —
that distinction is the whole reason this file exists, because the directory used to
look like one pile of fifty scripts.

| Family | Where | Answers | Runs |
| --- | --- | --- | --- |
| **Gates** | `tests/` | Is the code self-consistent right now? | `npm run test:fast` — every push |
| **Goldens** | `surface-parity.mjs` | Did a change alter the rendered output? | `npm run test:parity` — around a refactor |
| **Captures** | `capture/` | What does it look like? | By hand, per feature |
| **Rulers** | `capture/pixel-lock-ruler.mjs` | Does a view have a MEASURABLE property? | By hand, per phase |

---

## Gates — `tests/`

Pure node, no browser, ~50s for the lot. `npm run test:fast` runs **every** `.mjs`
under `tests/`, discovered from disk by `run.mjs`, so a new suite is live the moment
you save it — there is no list to forget to update. It reports each suite and exits
non-zero if any failed, rather than short-circuiting at the first red.

```
npm run test:fast                    all suites
node test-harness/run.mjs dungeon    substring filter
VERBOSE=1 node test-harness/tests/surface-world.test.mjs   one suite, with stack traces
```

`VERBOSE=1` matters more than it looks. Most suites catch exceptions inside their
assertion wrapper and report a plain FAIL, so a `TypeError` from a drifted API reads
identically to a genuine logic failure. Two gates spent months looking like terrain
bugs when they were actually calling a method that no longer existed.

**Writing one.** Assert against the *real* return contract, and prove each assertion
red against a distinct break before trusting it green. A probe that measures nothing
passes forever: gates have been caught asserting over empty sets, and asserting a
schema the bible had already retired, and both were green the whole time.

`lib/harness.mjs` carries the shared pass/fail scaffold. The existing suites predate
it and roll their own — two idioms, `ok(name, fn)` and `assert(cond, msg)`. They were
deliberately left alone rather than churned; if you do migrate one, its printed
assertion count must not move.

## Goldens — `surface-parity.mjs`

The safety net for restructuring `surfaceWorld.js`. Captures one frame per biome /
variant / clock, hashes the pixels, and compares against
`baselines/surface-render.json`.

```
npm run test:parity              verify against the baseline
npm run test:parity -- --update   re-baseline (say so in the commit message)
```

It only works because the captured frame is **not running**: fresh `createSurface()`,
a single `renderSurface()`, and time injected via `opts.time`. That pins the three
things that make a live frame unrepeatable — camera drift, the `nowT` clock, and the
render-scale governor, which never coarsens because it needs slow frames it has not
had. Every run re-renders each scenario twice in one page and repeats the sweep in a
second browser session; if any scenario disagrees with itself the harness refuses to
write a baseline.

Sensitive enough to catch one RGB channel of one palette constant moving by 1.

**Ten scenarios are static and six are DRIVEN** — they tick the sim before the frame is
taken, which is the difference between a net and a decoration. Measured with V8
coverage: the static-only sweep executed **29% of `renderMorph` and 0% of
`updateMorph`**, leaving blade smear, muzzle work, plumes, beacons, sparks and the
whole update path unguarded. With the driven scenarios it is **65% and 63%**.

Driven scenarios need four things pinned that static ones do not. Each was found by
the harness refusing to baseline, not by assumption:

- **Seeded `Math.random`** — the sim calls it 126 times (flame flicker, dust, spark
  scatter, loot rolls). Reseeded per scenario so sweep order cannot couple them.
- **A fresh page per scenario.** `createSurface()` + `resetMorphState()` do NOT fully
  reset the sim; tracks, dust, sparks and the arena survive them, so a second capture
  in the same page inherits residue and hashes differently.
- **A priming frame before ticking.** The real loop renders then updates, and the sim
  reads render-space state (`projX` / `BW` in the slug hit test), so ticking a
  never-rendered world is a state the game never has.
- ~~**No AudioContext.**~~ **Fixed at the root — audio now runs in the capture.** This
  one is worth reading anyway, because it looked like a gameplay bug and was not. The
  combat scenarios were withdrawn as irreproducible —
  `COMBAT/sealed` diverged at ONE tick — and the obvious reading was that the combat
  sim was nondeterministic. It is not. `combatMusic`'s `scheduler()` loops until its
  lookahead passes `_ctx.currentTime`, so the number of passes depends on the **audio
  clock**, and each pass rolls `Math.random()` for stab density. That draw comes off
  the same global stream the sim uses, so a seeded run consumes a wall-clock-dependent
  number of values and every later draw shifts. Traced by wrapping `Math.random` to
  record call sites and diffing two runs: they differed by exactly one draw, at
  `scheduleStep`. Denying the page an `AudioContext` makes `ensure()` return false and
  `startCombatMusic()` a no-op; audio cannot affect pixels, so nothing observable is lost.

  **That coupling was a fact about the game, not the harness** — and it was a class,
  not one bug: 30 draws across five audio modules, and `ambience.js` was worse than
  `combatMusic` because its draws fire from `setTimeout` callbacks, at arbitrary points
  relative to the sim. `src/audio/rng.js` now gives the layer its own stream, seeded
  from the clock so it never touches `Math.random` even at module load, and
  `tests/audio-rng.test.mjs` fails if a draw reappears. The capture runs with audio
  live again, and the proof it worked is that the hashes did not move: the baseline was
  taken with audio muted, and it still holds with audio running.

## Perf — `surface-perf.mjs`

Drives the real runtime to a surface and reports the per-pass render split
(`window.__perf`) in combat, plus the in-frame terrain differential
(`window.__terrainParity`): terrain rendered twice on one frame's inputs, diffed
byte-for-byte.

```
npm run build && npm run test:perf
```

Note how this differs from the golden above. The differential proves the raster is
deterministic *per input*; it cannot tell you whether a code change preserved
behaviour, because it never compares across a change. The golden does that and
nothing else. Neither replaces the other.

## Captures — `capture/`

Playwright scripts that render a feature and write PNGs to
`public/visual-changes/<feature>/` for a look-at-it review. Not assertions — nothing
fails. Run the one you need:

```
node test-harness/capture/figure-capture.mjs
```

---

## Rulers — measurements, not pictures

`capture/pixel-lock-ruler.mjs` lives in `capture/` but is not a capture: it
writes no PNG and it reaches a VERDICT. It exists for the [[Pixel Lock Arc]] and
answers "does this view crawl under the camera, or step".

```
node test-harness/capture/pixel-lock-ruler.mjs
node test-harness/capture/pixel-lock-ruler.mjs --view=galaxy
```

Three things about it are worth copying into any future ruler, because each was
learned by getting a wrong answer first:

- **It calibrates against a known-good subject every run.** The dungeon walk view
  already has the property, so it is measured first: if the ruler cannot tell it
  from a crawling view, the ruler measures nothing.
- **It samples atomically.** Nudge, render and read happen in ONE page call.
  Splitting them lets the game's own `requestAnimationFrame` repaint in between,
  which read as ~450 phantom changed pixels.
- **It judges the SHAPE of a curve, not a threshold.** A locked view answers in
  plateaus; a crawling one gives a different number every nudge. The first
  version asked "is it zero below one pixel" and called a locked view broken,
  twice — a rounded camera steps at the HALF pixel, and any view can take one
  legitimate step early if it does not start on a quantum boundary.

It also measures its own **noise floor** (identical camera, back-to-back renders)
before trusting a reading.

---

## Layout

```
tests/        gate suites          (npm run test:fast)
lib/          shared scaffold
baselines/    golden hashes
capture/      gallery scripts
run.mjs       gate runner, discovers tests/ recursively
surface-parity.mjs   render golden   (npm run test:parity)
surface-perf.mjs     perf + differential (npm run test:perf)
```
