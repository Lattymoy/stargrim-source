# Idle 1 Locked — Canonical Palette

**Status:** LOCKED 2026-05-17. Idle 1 is the canonical character template — everything else derives from it.

**Source:** `14763.png` (walk-only sheet) walk frame 1. NOT the gun-holding pose in 14751.png.

**Extraction:**
- F=11 center-pixel downsampling
- BG-color-distance mask (sampled BG ~#262626)
- K-means clustering to 14 canonical colors (removes source compression noise, preserves all artist tones)

**Sprite native size:** 8 wide × 19 tall, 58 runs after canonical snapping.

## Canonical 14-color palette

Each pixel uses one of these exact colors. No compression noise, no near-duplicates.

```js
const PALETTE = {
  // Hair — 5 tones for tousled shading
  hair:         '#743919',  // main warm orange-brown
  hairShadow:   '#593218',  // dark hair (back/under)
  hairMid:      '#653b1e',  // mid-tone between base and shadow
  hairAlt:      '#6f4028',  // alternate hair tone (slightly cooler)
  hairLight:    '#b67149',  // lighter brown highlight (top sheen)

  // Skin — 2 tones
  skin:         '#f6b178',  // base peach
  skinLight:    '#f0c49f',  // lighter peach (highlight zones)

  // Shirt — 2 tones (navy with shadow)
  shirt:        '#1f2e51',  // navy
  shirtShadow:  '#1d2942',  // shadow side

  // Pants — single tone (deep brown)
  pantsShadow:  '#492a16',

  // Boots — 2 tones
  boots:        '#3f200c',  // upper boot
  bootsShadow:  '#221409',  // boot sole / contact

  // Eye — 2 tones
  eyeWhite:     '#f3f2ee',  // sclera
  eyeDark:      '#060405',  // pupil
};
```

## Layout / proportions

```
y 12-18  HEAD (face + eye + hair)  — 7 rows
y 11     shoulder / collar         — 1 row
y  5-10  TORSO (shirt + arms)      — 6 rows
y  2-4   PANTS / LEGS              — 3 rows
y  0-1   BOOTS                      — 2 rows
```

## REST joint anchors

```js
const REST = {
  hipMidY: 5,       // top of pants
  shoulderMidY: 11, // top of shirt
  neckY: 11.5,
  headPivotY: 12,   // chin (bottom of head)
};
```

Body part split for rig:
- **HEAD** = pixels at sprite y >= 12 (chin + face + hair). Attached to `headPivot`. 24 runs.
- **BODY** = pixels at sprite y <  12 (shirt + arms + pants + boots). Attached to `hipMid`. 34 runs.

## Modular variation (piece 9)

Color swaps via palette key:
- Different hair colors → swap `hair`/`hairShadow`/`hairMid`/`hairAlt`/`hairLight`
- Different skin tones → swap `skin`/`skinLight`
- Different shirt → swap `shirt`/`shirtShadow`
- Different pants → swap `pantsShadow`
- Different boots → swap `boots`/`bootsShadow`

Eye colors typically don't swap (character-defining feature).
