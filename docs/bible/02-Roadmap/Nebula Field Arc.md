# Nebula Field Arc

Adds nebulae to the map background, **consistent across the universe, galaxy, and system-schematic
views**, appearing at different scales as you zoom.

## Design (locked with Mac)

- **One continuous worldspace field — NOT a scatter of separate clouds.** A scatter was tried first and
  abandoned: isolated blobs each fade to nothing at their own edge, so they read as disconnected clumps
  no matter how tightly packed. Density tuning can't fix it; the problem is structural. See
  [[abandoned-explorations#Nebula scatter field]].
- **Cohesion comes from structure + flow, not noise alone.** A curl-noise FLOW warp streams the sample
  coords along flow lines (the gas swirls and connects — the real difference between a nebula and "just
  noise"), a low-freq density ENVELOPE defines the big forms and the voids, and optional ridged
  filaments + dust lanes ride the flowed coords. Same `fbm` (`celestial/noise.js`) + `NEBULA_PALETTES`
  DNA as `celestial/backdrop.js` — one nebula system, shared by all three views.
- **A continuous field makes the cross-scale "reflect" natural:** universe and galaxy sample the SAME
  continuous field at different scales / regions, so the same structure magnifies as you fly in (the
  scatter needed per-cloud bookkeeping to fake this).
- **Order:** lock the look (done), integrate into the galaxy view, then universe + system.

## Harness

`prototypes/nebula-flow.html` (registered `nebulaFlow`) — the continuous flow-field design tool.
Worldspace continuous field (curl-flow warp + envelope + filaments/dust), drag-pan + wheel-zoom, a
**row-chunked double-buffered** render (the "rendering %" readout; pan/zoom/slider restarts it, the
last complete frame stays up so there's no flicker), the full slider set, COPY / REROLL / RESET, and a
**scale-reference overlay** (a galaxy disk at world origin + a world-unit grid + a scale bar, overlay
only). Calibrated to `fbm`'s ACTUAL output range ~[0.04, 0.46] (the scatter shader assumed [0,1], which
zeroed the envelope — that was the black-screen bug during the rebuild).

The old scatter harness `prototypes/nebula-field.html` (`nebulaField`) is kept for reference but
superseded; it + the scatter game path (`galaxyRender.js` nebula + `nebulaField.js` `sampleNebula`) are
removed when the continuous field is integrated.

## LOCKED — continuous-field tuning (Mac, 2026-06-19)

The canonical nebula look: soft flowing nebulosity, `abyss` palette, ridged filaments + dust OFF (the
flow + envelope + hot cores carry it). NOTE: several values sit at slider extremes (`flowAmt`,
`flowIter`, `dens`, `hot` maxed; `zoom`, `envLo` minned) — the ranges can be widened if the look needs
to push further before integration bakes these in.

```json
{
  "flowFreq": 0.02,
  "flowAmt": 40,
  "flowIter": 4,
  "envFreq": 0.02,
  "envLo": 0,
  "envHi": 0.35,
  "filFreq": 2.85,
  "ridge": 0,
  "dust": 0,
  "thr": 0.03,
  "soft": 0.8,
  "dens": 2.6,
  "hot": 1.5,
  "bri": 0.68,
  "palette": "abyss",
  "palRand": false,
  "zoom": 4,
  "seed": 1337
}
```

The flow shader has an internal ×6 on the curl displacement (so `flowAmt` reads on a sane slider);
`fbm` octaves are fixed inside the field function. The continuous-field `field()` becomes the
game-side sampler (replacing `sampleNebula`).

## Next

1. **Galaxy view** — replace the scatter sampler in `galaxyRender.js` / `nebulaField.js` with the
   continuous field at the locked tuning. **Resolve the 96px galaxy-texture sharpness** (the haze
   renders at `HAZE_N=96`, too coarse for the nebula detail): render the nebula at higher res than the
   haze, or composite it as its own layer behind the galaxy.
2. **Universe + system views** — the same continuous field as the shared backdrop, replacing the
   scatter game path entirely.
3. **Cross-scale anchor** — the galaxy samples the field around its universe position so the universe
   and galaxy views share the same structure (the reflect).

## Related

[[Space Map Arc]], [[Galaxy Redesign Arc]], [[System Schematic Arc]].
