# Nebula Field Arc

Nebulae in the map backgrounds, **consistent across the universe, galaxy, and in-system
(vessel-scene) views** — one field, magnified as you warp inward.

**Status:** CODE COMPLETE (2026-06-19) — look LOCKED · all three views integrated · cross-scale reflect WIRED ·
> performance pass done. Remaining: per-view magnification tuning by Mac's eye + the follow-ups below.

## Design (locked with Mac)

- **One continuous worldspace field — NOT a scatter of separate clouds.** A scatter was tried first and
  abandoned: isolated blobs each fade to nothing at their own edge, so they read as disconnected clumps
  no matter how tightly packed. Density tuning can't fix it; the problem is structural. See
  [[abandoned-explorations#Nebula scatter field]].
- **Cohesion comes from structure + flow, not noise alone.** A curl-noise FLOW warp streams the sample
  coords along flow lines (the gas swirls and connects — the real difference between a nebula and "just
  noise"), a low-freq density ENVELOPE defines the big forms and the voids, and optional ridged
  filaments + dust lanes ride the flowed coords. `fbm` (`celestial/noise.js`) + `NEBULA_PALETTES` DNA.
- **The cross-scale "reflect" is now built:** all three views sample the SAME field at nested,
  position-correct anchors, so the same structure magnifies as you fly in (a scatter would have needed
  per-cloud bookkeeping to fake this).

## Harness

`prototypes/nebula-flow.html` (`nebulaFlow`) — the continuous flow-field design tool. Worldspace field
(curl-flow warp + envelope + filaments/dust), drag-pan + wheel-zoom, a **row-chunked double-buffered**
render (the "rendering %" readout; pan/zoom/slider restarts it, the last complete frame stays up so
there's no flicker), the full slider set, COPY / REROLL / RESET, and a **scale-reference overlay**.
Calibrated to `fbm`'s ACTUAL range ~[0.04, 0.46] (the scatter shader assumed [0,1], which zeroed the
envelope — the black-screen bug during the rebuild).

`prototypes/nebula-reflect.html` (`nebulaReflect`) — the reflect preview. Scrubs a continuous zoom from
the universe framing through the galaxy into a single system over the real `sampleNebula` field, with
dashed rings marking what becomes the next view in; the two magnification ratios (M1 uni→gal, M2
gal→sys) are the knobs. Use it to feel the per-view scales before tuning them in-game.

The old scatter harness `prototypes/nebula-field.html` (`nebulaField`) is superseded by
`nebula-flow.html` — a removal candidate (see Audit).

## LOCKED — continuous-field tuning (Mac, 2026-06-19)

Soft flowing nebulosity, `abyss` palette, ridged filaments + dust OFF (flow + envelope + hot cores
carry it). Several values sit at slider extremes (`flowAmt`, `flowIter`, `dens`, `hot` maxed; `envLo`
minned) — ranges can be widened if the look ever needs to push further.

```json
{
  "flowFreq": 0.02, "flowAmt": 40, "flowIter": 4,
  "envFreq": 0.02, "envLo": 0, "envHi": 0.35,
  "filFreq": 2.85, "ridge": 0, "dust": 0,
  "thr": 0.03, "soft": 0.8, "dens": 2.6, "hot": 1.5, "bri": 0.68,
  "palette": "abyss", "palRand": false, "zoom": 4, "seed": 1337
}
```

The flow shader has an internal ×6 on the curl displacement (so `flowAmt` reads on a sane slider);
`fbm` octaves are fixed inside the field function.

## Architecture (as built)

**`src/space/map/nebulaField.js`** — the game-side source of truth (pure, no DOM):

- `sampleNebula(wx, wy, seed, T)` → additive `[r,g,b]` emission; the locked flow-field shader verbatim
  (curl-flow warp ×`flowIter`, envelope, base noise, optional ridge/dust, emission shaping, palette
  ramp + hot cores). Zero outside any form.
- `NEB_FIELD_SEED` (`0x9e3b71`) — the ONE master field seed; every view shares it.
- `FIELD_PER_U` (14) — canonical universe-unit → field-unit scale.
- `FIELD_PER_GAL` (42) — canonical galaxy-local-unit → field-unit scale.
- `galaxyFieldAnchor(galaxySeed, galaxyX, galaxyY)` — a galaxy's field anchor (its universe position ×
  `FIELD_PER_U` when known; stable seed-patch fallback otherwise). The galaxy view AND the system
  skybox both derive the galaxy anchor from this ONE function, so they can't drift apart.
- `NEBULA_TUNING` — the locked tuning above.

**Three integrations** — each samples the field in its own space, caches a capped-res canvas,
composites `'lighter'` over a deep-space base, behind the foreground:

- **Universe** (`universeRender.js`, `ensureNebula`): sampled in real universe worldspace (×
  `FIELD_PER_U`), so galaxies sit IN the field. The universe re-renders every frame (no galaxy-tex
  cache); the nebula cache (keyed on camera + tuning) absorbs that. `NEB_GAIN` 1.0.
- **Galaxy** (`galaxyRender.js`): the deep-space base EVERYWHERE in the full galaxy view — shows
  through the outskirts + corners, overwhelmed where the galaxy is bright (no ring at the disc edge).
  Anchored via `galaxyFieldAnchor`; sampled per-pixel inside the galaxy texture (`HAZE_N` 96), cached
  per pan/zoom by `galaxyMap`. Gated OFF the universe-view galaxy sprites. `NEB_GAIN` 1.0.
- **In-system / vessel** (`vesselScene.js`, `_ensureNebula`): a per-system **skybox** — sized to the
  screen (NOT pitched with the orbital plane, so distant gas isn't squashed; does NOT pan = infinite
  distance), centred on the system's real field position, cached per system + size (static → renders
  once). Flows into the warp-bake backdrops too. `GAIN` 1.0 / `SPAN` 110.

**The reflect (nested anchors):**

- Universe samples galaxy G's region at `G_universe × FIELD_PER_U`.
- The galaxy view of G anchors there (`galaxyFieldAnchor`) and samples `anchor + localCoord ×
  FIELD_PER_GAL`.
- System S (galaxy-local position `Ps`, from `generateGalaxy(galaxySeed)` node lookup by `systemSeed`,
  memoised per system) sits at `anchor + Ps × FIELD_PER_GAL`; the skybox centres there.

So warp universe → galaxy → system magnifies the SAME gas; a galaxy in a bright filament reads bright
at every scale; neighbouring systems show neighbouring patches. The magnification RATIOS (per-view
`NEB_SCALE` / vessel `SPAN`) stay Mac's-eye knobs; preview in `nebula-reflect.html`.

**Position plumbing:** the galaxy's universe coordinate flows `withGalaxy(…, gal.x, gal.y)` (cosmos
spine) → `game.location.galaxyX/Y` → `mapScene.setHomeBySeed` → `home.wx/wy` → the galaxy render spec;
and is persisted on `mapScene.exit`, so the system scene's `location.galaxyX/Y` carries it.

## Per-galaxy colour (added 2026-06-19)

**Problem:** one master field + one locked palette → every galaxy read the same abyss purple (reflect
only showed a different region of the same gas). **Fix:** rotate the locked abyss ramp by a
seeded hue per galaxy, so each galaxy reads as a distinct colour while keeping the locked value/flow
STRUCTURE. A system then jitters a few degrees off its galaxy's hue, so systems read as individual
while staying in their galaxy's colour family.

This intentionally drops the pure _colour_ reflect (a system no longer inherits its galaxy's exact
hue). The FIELD reflect is untouched: same anchors, same gas, same magnification (above). Mac's call,
for per-system character.

**LOCKED tuning** (Mac, `nebula-colors.html` harness): `GAL_HUE = { SPREAD 0.99, BASE 0°, SAT ×0.68,
VAL ×0.54, JITTER ±12° }`. VAL ×0.54 is the dark/moody look; an earlier bright pass (×1.6, base 182°)
was retuned down. SPREAD ~1 = galaxies span the full wheel.

**Architecture:**

- `cloudPalette` gained a dormant override: `if (T.palStops) return T.palStops;` (an explicit 3-stop
  `[r,g,b]` palette). Byte-identical when absent, so the default-tuning callers (and the dead universe
  view) are unchanged; it is purely an opt-in hook.
- `nebulaField` exports `galaxyPalette(galaxySeed)` = `_paletteForShift(_galaxyShift(seed))`, and
  `systemPalette(galaxySeed, systemSeed)` = `_paletteForShift(_galaxyShift(galaxySeed) + seeded ±JITTER)`.
  `_galaxyShift(s) = (BASE + randSeed(s,7)·SPREAD·360) % 360`; `_paletteForShift` rotates each abyss stop
  in HSL by the shift, ×SAT, ×VAL. HSL helpers `_rgb2hsl`/`_hsl2rgb` are local. This is the exact math
  the harness previews, so in-game == harness.
- Wired ONCE per render (hoisted before the pixel loop, never per-pixel): galaxyRender
  `palStops = galaxyPalette(g.seed)` (galaxy view, no jitter); vesselScene `_ensureNebula`
  `palStops = systemPalette(gSeed, this._seed)` (in-system view, jittered). The vessel cache key keys on
  both the system seed and the galaxy seed.
- **Seed sameness (why a system matches its galaxy):** `galaxyMap.seed` feeds BOTH the galaxy render
  spec AND `locationOf → withGalaxy(…, this.seed, …)`, and `generateGalaxy(seed).seed === seed`, so the
  galaxy view's `g.seed` and the system's `loc.galaxySeed` are the same value. The system's base hue
  therefore equals its galaxy's by construction; only the ±12° jitter differs. (Descended galaxies bind
  `this.seed = gs` and stamp the same seed into the rim location, so they share too.)

## Performance (pass 2026-06-19)

**Cost model:** `vnoise` = 4 `hash2`; `fbm(N)` = N `vnoise`; a full `sampleNebula` = 41 `vnoise`
(~1.7µs), dominated by the curl-flow warp (`flowIter` 4 × `flowVec` 4 fbm = 32 `vnoise`, run before the
envelope early-out). At the locked tuning **~99% of pixels are lit** (the envelope/threshold early-outs
rarely fire), so every pixel pays ~full cost. **`sampleNebula` cannot be sped up byte-identically — the
flow warp IS the locked look.** The only lever is per-frame call volume.

Measured per render (best of 4, Node; mobile ~2-3× slower):

| view             | res                | px    | ms    |
| ---------------- | ------------------ | ----- | ----- |
| universe         | `NEB_RES` 128      | 12.3k | ~22   |
| universe         | `NEB_RES_MOVING` 72| 6.9k  | ~6.5  |
| galaxy texture   | `HAZE_N` 96        | 6.9k  | ~11.5 |
| vessel skybox    | `RES` 130          | 12.7k | ~21 (once/system) |

**Fix shipped (`d3b491b`):** the universe nebula is the interaction hot path (re-renders every drag
frame as the pan changes). `ensureNebula` now renders at `NEB_RES_MOVING` (72) while `_drag.active`,
full `NEB_RES` (128) once the camera settles → **21.9ms → 6.5ms during drag (3.4×)**. The settled frame
is byte-identical; the locked look is soft, so the motion-time softening is imperceptible. No release
inertia, so `_drag.active` is the complete motion signal. Both res values tunable.

**Follow-ups (perf):**

- **Galaxy-map drag** — the galaxy texture (`HAZE_N` 96, ~11ms of it nebula) re-renders per drag frame
  too, but the nebula is baked into the galaxy render's main loop. Either lower `HAZE_N` during drag
  (softens the sprite too — Mac's call) or split the nebula into its own cached layer.
- A worldspace **scroll-cache** (render padded, blit-translate during pan, re-render only on zoom /
  pad-exceed) would hold full res through a pan; deferred — higher complexity/risk than the
  adaptive-res win, and pan is now cheap.
- An **off-main-thread nebula worker** (cf. [[Renderer Performance Arc]] terrain worker) is the
  heavy-hammer option if the field ever needs full-res real-time.
  - **AUDIT 2026-07-19: read that precedent with its ending.** The terrain worker shipped, worked,
    and was RETIRED on 2026-07-19 once the field cache made the raster fast enough to run inline.
    A render worker does not make work cheaper, it moves it -- and it pays for smoothness with
    LAG, because the main thread blits the most-recent COMPLETED frame, so the layer always
    trails everything drawn beside it. On terrain that read as the ground sliding under the
    things standing on it, and Mac reported it repeatedly as "the land lags". Before reaching
    for a worker here, ask whether the field can be made cheap enough not to need one; a nebula
    is a BACKDROP, so it may tolerate trailing far better than terrain did, but that is a
    judgement to make deliberately rather than inherit.

## Audit (2026-06-19)

- **Reflect verified end-to-end** (headless): each view's anchor == the parent view's sample point of
  that child (exact); neighbouring systems differ; samples finite, no NaN.
- **Determinism:** `sampleNebula` pure (fbm/hash deterministic, same coords+seed → same value).
- **Clean** of scatter remnants in the game tree (`shadeCloud`/`cellSeed`/scatter params all gone).
- **Dead code (removal candidates, NOT yet removed — await Mac's OK):** `celestial/backdrop.js`
  `renderBackdrop` (no importers); the old scatter harness `prototypes/nebula-field.html`.

**Per-galaxy colour audit (2026-06-19):**

- **Hook is byte-safe:** `palStops` is a single early return in `cloudPalette`, taken only when present;
  absent → the original abyss path runs unchanged (verified by reading the fn).
- **Both palettes match the harness math EXACTLY** (headless, vs an independent re-implementation, to
  1e-9) under the locked tuning, and feed the same `sampleNebula` ramp the harness uses → in-game ==
  preview.
- **Deterministic:** same galaxy seed → same galaxy palette; same (galaxy, system) seeds → same system
  palette. Re-render / re-entry is stable.
- **Galaxy ↔ system seed sameness verified** (`generateGalaxy(seed).seed === seed`; `withGalaxy` stamps
  the seed), so a system's hue is its galaxy's ±jitter; measured jitter stays within ±12°.
- **Every in-game sampler is themed:** the two call sites (galaxyRender, vesselScene) both feed
  `palStops`; the only un-themed `sampleNebula` is `universeRender` (class-editor tuning panel only,
  removed from the game), intentionally left on abyss.
- **Hoisted, no per-pixel cost:** palette built once per render, not inside the loop.

## Open items

1. Per-view brightness/scale tuning by Mac's eye (universe / galaxy `NEB_GAIN`+`NEB_SCALE`, vessel
   `GAIN`+`SPAN`) and the reflect magnification ratios.
2. The two dead-code removals above.
3. The galaxy-map drag perf follow-up (above).

## Related

[[Space Map Arc]], [[Galaxy Redesign Arc]], [[Renderer Performance Arc]]. (The System Schematic was
briefly given the nebula then reverted — it's a holographic UI readout, not space; the real third view
is the in-system vessel scene.)
