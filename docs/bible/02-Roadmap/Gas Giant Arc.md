# Gas Giant Arc

**Status:** SHIPPED (Pieces 1-4, 2026-06-19) — enlarge, atmosphere flight, EMBARK entry,
and the full orbit -> dive -> take-off round trip, with the GAS ambience bed. Open questions
remain on vertical descent. Header added 2026-07-21 from the doc's own piece ledger.

Opened 2026-06-19 (Piece 1 landed slightly earlier). Mac's directive: **enlarge the
bodies of gas giants and wire in ONLY starship traversal in their atmosphere — no
surface.** A gas giant is a **flight dive**, not a rover/walker surface: you drop in,
fly the ship through the banded atmosphere, and take off again. This was the long-
deferred "flight dive" from the [[Surface Integration Arc]]. Canon that gas giants
have no surface is in [[Universe Objects]]; the as-built system is in [[Surface Loop]].

## Hard shape

- **No surface, no ground forms, no combat.** You are ship-locked the whole time.
- **Reuse, don't reinvent (Mac's call).** The atmosphere IS the existing arrival
  cloud deck (`renderArrivalAtmo`), repurposed — not a bespoke band render. The
  first cut (`36f5d6a`) built hand-made `GAS_BANDS`; Mac redirected to reuse the
  cloud system, so that was gutted to just a sky/glow backdrop and the real deck
  replaced it (`48c8529`).
- **Non-gas path stays byte-identical.** Every gas branch is gated on `gasGiantMode`.

## Pieces (1-by-1, solo-tuned, Mac locks each)

1. **Enlarge the orbital body** — gas giants draw **1.82× a normal planet** (40 vs 22
   in `DRAW_CLAMP.gasGiant`, `vesselScene._bodyWorldRadius`) so the dive target reads
   as a giant. **SHIPPED `f603080`.** (40 is tunable; planet 22, star 34.)
2. **Atmosphere flight mode (harness)** — `gasGiantMode` in `surfaceWorld`: skip
   terrain, `renderGasSky` backdrop (gas-gradient sky + core glow), reuse the cloud
   deck gas-tinted (`gasCloudPalette` from `gasRamp`) with all decks persistent +
   fade-off + `GAS_CLOUD_LAYERS`(5), ship-locked morph, level off inside the cloud
   band at `GAS_CRUISE`(~280) on arrival/cruise/take-off. **SHIPPED `48c8529`** (built
   on `36f5d6a`, reworked). Follow-ups same day: ship-turn **flicker fix** (`c0690af`,
   skip terrain crest occlusion in gas), **cast-shadow suppressed** in gas, and
   encounter-zone **landmarks gated** to grounded-only + skipped on gas (`fc57dbc`).
   Flyable in `prototypes/surface-flight.html` (the **Gas** button enters jovian;
   repeat taps cycle saturn/neptune/jade). Mac: "Oh I love this."
   - **v1 is a HORIZONTAL cruise.** The hover band is shallow (~30–75 above the
     floor), so free flight is horizontal at a fixed altitude — you weave through the
     decks, you do not descend through them. **Vertical descent through the layers is
     a flight-model change** (raise/unlock the hover) reserved for a later iteration —
     open for Mac's call.
3. **Vessel-scene EMBARK entry** — **SHIPPED `02a105e`.** `CELESTIAL_TO_BIOME` `gas_giant ->
   'GAS'` makes gas giants landable (the orbit button shows); `BIOME_VARIANTS.GAS` lists the 4
   ramps in `GAS_VARIANTS` order so `surfaceScene`'s `bodyVariant(seed)%4` picks the SAME ramp
   the orbital body renders (the dive matches the body you entered); the orbit button reads
   **EMBARK** (not LAND) for a gas giant; `BIOME_HAZARD.GAS` placeholder rating. `surfaceScene`
   is biome-generic, so `LAND -> descent -> createSurface('GAS', variant)` routes itself
   (`createSurface` accepts the `{ key }` variant object or a key string). The descent cinematic
   is the same as planets.
4. **Full round-trip** — **WORKING `02a105e`.** orbit → EMBARK → fly the atmosphere → TAKE OFF →
   orbit, reusing the planet entrance/exit wholesale (`canTakeOff` is true in the ship-locked gas
   flight, so take-off works unchanged). **Audit 2026-06-19 (verdict: clean):** entry/exit wiring
   is solid end to end -- the ramp match, the EMBARK label, the robust `createSurface`, and the
   take-off all verified. The **atmosphere ambience bed** is now shipped (`SURFACE_BEDS.GAS ->
   bed-surface-gas`, `dcc7182`), so the dive is no longer silent. Sole open item: `BIOME_HAZARD.GAS`
   is a placeholder rating (cosmetic -- you never disembark; revisit when ship combat lands). Any
   entry/exit cinematic
   flourish if wanted.

## Tunables (Mac's eye, on deploy)

`GAS_CRUISE` (cruise altitude inside the band), `GAS_CLOUD_LAYERS` (deck count),
`gasCloudPalette` (sky/cloud tint from the ramp), and `DRAW_CLAMP.gasGiant` (orbital
size). All in `src/space/surfaceWorld.js` except the last in `src/space/vesselScene.js`.

## Open questions

- Vertical descent through the cloud layers — wanted (flight-model change), or is the
  horizontal cruise the intended feel?
- ~~The beacon: keep it as a from-air spotter, or grounded-only?~~ **RESOLVED 2026-06-19
  (Mac):** the beacon is spottable from the air but only during **free flight**
  (`morphS > 0.5 && arrivalT == null && exitT == null`); the ground ring stays
  grounded-only; neither shows on gas giants. (`74f3555`)
