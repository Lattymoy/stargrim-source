# Nebula Field Arc

Adds nebulae to the map background, **consistent across the universe, galaxy, and system-schematic
views**, appearing at different scales and magnifying as you zoom (a true cross-scale "reflect").

## Design (locked with Mac)

- **Worldspace field of many localized nebula clouds** — not one global nebula. Clouds are scattered
  across worldspace, each at its own position / seed / palette / size, flown through and magnifying
  individually as the camera zooms. Variety (different palettes, sizes, shapes per cloud) is part of
  the consistency story.
- **One shared DNA across all three views.** Clouds reuse the existing `celestial/backdrop.js` nebula
  lineage — domain-warped `fbm` (`src/space/celestial/noise.js`) + the four `NEBULA_PALETTES`
  (`src/space/celestial/palette.js`). The system-schematic view already draws `renderBackdrop`, so when
  the detailed version is propagated down it converges on the same look for free. This is **not** a
  second nebula system.
- **Top-down build order:** lock the universe-scale look first, then propagate to galaxy, then upgrade
  the system view to the same detailed DNA, then wire into the real view cameras.

## Harness

`prototypes/nebula-field.html` (registered in `vite.config.js` as `nebulaField`). Worldspace scatter
(cell grid + jitter), drag-pan + zoom (slider / wheel) with the clouds magnifying as you zoom, faint
worldspace starfield, COPY TUNING (dumps the `T` object), REROLL FIELD (new field seed).

**Cloud shader (the detail):** iterated domain warp (fibrous billows) + sharp ridged filaments
(`pow(1-|2n-1|,3)`) + smoothstep emission boundary (defined clouds, not mush) + palette colour ramp
(cool → warm by intensity) + hot white cores in the densest knots + subtractive dust lanes +
noise-ragged edge. Verified structured headlessly (stdev 2.8 → 14, peak 32 → 162, bright cores 0 → 95).

**Perf architecture (guaranteed smooth):** a small pool of detailed **archetype** clouds (`NSHAPES=12`,
`SRES=144`) is baked ONCE and instanced per cloud with rotation / scale / flip / palette for variety;
sprites are emissive RGBA (alpha = emission), blitted with `globalCompositeOperation='lighter'`. Baking
is **row-chunked across frames** (8 rows/chunk under a ~4ms budget) so it never drops a frame — clouds
pop in over ~1s, then pan/zoom is pure `drawImage` of cached sprites (60fps, zero per-frame bakes).
Sprites are double-buffered by `tuneVersion` (a stale sprite is drawn until its rebake completes);
renders are rAF-coalesced.

## LOCKED — universe-scale tuning (Mac, 2026-06-18)

These are the canonical universe-view nebula parameters; they are the harness defaults and the source of
truth for propagation down to galaxy / system.

```json
{
  "palette": "emberveil",
  "palRand": true,
  "count": 0.6,
  "cell": 900,
  "smin": 210,
  "smax": 595,
  "freq": 0.8,
  "warp": 0.75,
  "warp2": 0,
  "ridge": 1.1,
  "filf": 3.1,
  "dust": 1.2,
  "hot": 0.66,
  "wisp": 0.26,
  "dens": 1.3,
  "thr": 0.36,
  "soft": 0.4,
  "fall": 4,
  "bri": 1.38,
  "zoom": 0.12,
  "stars": 1.6
}
```

## Next

1. **Galaxy view** — bring the same field/shader into the galaxy scale (`src/space/map/galaxyRender.js`),
   sampled so clouds carry over and magnify between universe and galaxy.
2. **System view** — upgrade the schematic background (`src/space/map/schematicRender.js` →
   `renderBackdrop`) to the shared detailed DNA so all three views match.
3. **Integration** — wire the worldspace nebula into each real view camera
   (`universeRender.js` / `galaxyRender.js` panX/panY/zoom/span) so it is sampled at each scale; the
   harness uses a clean camera model that maps onto the real cameras (the cross-scale reflect).

## Related

[[Space Map Arc]], [[Galaxy Redesign Arc]], [[System Schematic Arc]].
