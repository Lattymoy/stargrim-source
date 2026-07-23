# Equipment & Depth Layering

**Status:** PARTIAL (2026-05-28). Pack + strap rig element LIVE in the rig; holster system + tuning live in the prototype. Back-weapon mount positions still PROVISIONAL (not eye-tuned).

**Tuning ground:** `prototypes/weapon-stance-prototype.html` (root, registered in `vite.config.js`). Live URL: `https://lattymoy.github.io/stargrim-source/prototypes/weapon-stance-prototype.html`. Views: Stance / Walk / Design / Holsters / Pack, plus Flip (toggle facing) and Lock (disable sliders so the panel scrolls without changing values).

See [[Critical Rules]] for the universal pixel/transform conventions and [[Locked Specs]] for the canonical palette.

---

## Backpack (rig element)

Lives in the rig (`src/crew-rig.mjs`) as a first-class element, so it shows everywhere `drawRiggedIdle` / `drawRiggedWalk` run, not just in the prototype.

- `drawPack(j, p, phase)` renders in phases: `'body'`, `'strapBack'` (left strap), `'strap'` (right strap).
- **Body** = the original tall rounded rucksack box, sitting behind the back (`-x`). Drawn BEFORE the legs and torso in every path, so the body occludes everything from the back edge inward and only the rear columns protrude. It never overlaps a character element.
- Color comes from a procedural `pack` palette axis (`DEFAULT_PALETTE.pack.base = '#4a4334'`); lit / mid / shadow / edge tones derive from the base via `packShade()`, so each character's pack adapts (mirrors how the prototype arms derive skin/sleeve from `userPalette`).
- **Anchors:**
  - Body rides the mid-spine anchor `packAnchor(j)` (midpoint of `shoulderMid` and `hipMid`), offset + scaled by `PACK_TUNE`.
  - Straps anchor to `shoulderMid` (the torso's own reference) so they track the shirt identically across idle / walk / stance with no bob drift, at a fixed size (never scaled by `PACK_TUNE`).

### PACK_TUNE (baked)

Mutable, exported from the rig; tuned live in the prototype's **Pack** view (pack X / Y / size), copied back and baked here.

```js
const PACK_TUNE = { dx: 0.5, dy: 0.75, scale: 1.2 };
```

Applies to the body only. To re-tune: Pack view, dial sliders, copy, paste over `PACK_TUNE` in `src/rig/draw.js` (re-exported through the `crew-rig.mjs` barrel since the [[Crew Rig Arc]]) AND `PACK_DEFAULTS` in the prototype.

---

## Holsters (prototype)

Non-active weapons ride the body. Config in `prototypes/weapon-stance-prototype.html`:

```js
const HOLSTERS = {
  pistol:  { slot: 'thigh', anchor: 'hip',  dx: 2,  dy: -1.5, angle: -70, scale: 0.8 },
  rifle:   { slot: 'back',  anchor: 'pack', dx: -2, dy: 1,    angle: 250, scale: 0.8, side: 1 },
  machete: { slot: 'back',  anchor: 'pack', dx: -2, dy: 1,    angle: 250, scale: 0.8, side: -1 },
};
```

- **Hip pistol** (`slot:'thigh'`, `anchor:'hip'`): drawn AFTER the torso (over the shirt) but BEFORE the arms (behind the arm).
- **Back weapons** (`slot:'back'`, `anchor:'pack'`): ride the tuned pack anchor. Each has a `side`; only the side facing the camera is **near** (`side * FACING > 0`, drawn in front of the pack body) - the other is **far** (behind the pack, hidden). So facing right shows the rifle, facing left shows the machete. `holsterPhase(h)` resolves `'thigh'` / `'backNear'` / `'backFar'`.
- Back-weapon `dx`/`dy`/`angle` are PROVISIONAL guesses. Tune in the **Holsters** view (pick a weapon, use **Flip** to reach the far side), copy the `HOLSTERS` block, bake it.
- `packMounts(j)` is exported from the rig as the intended mount hook; current code anchors via `packAnchor + PACK_TUNE` directly.

---

## Depth layers (canonical order)

Recurring occlusion bugs came from ad-hoc per-state ordering. The fix is one canonical back-to-front order that every state (stance, holster-tune, rig idle/walk) follows. Documented in the prototype as the `DEPTH` constant:

| z | layer | notes |
|---|---|---|
| 0 | back weapon (far pack side) | behind pack |
| 1 | pack body | behind legs + torso |
| 2 | back weapon (near pack side) | in front of pack, behind body |
| 3 | legs | |
| 4 | torso | shirt + waist fill |
| 5 | hip holster | over shirt, behind arms |
| 6 | left strap | + any arm-upper that belongs behind |
| 7 | back arm | |
| 8 | head | |
| 9 | right strap | |
| 10 | front arm | |
| 11 | weapon + hands | |
| 12 | FX | muzzle flash, casings, dropped mags |

**Rule:** elements that cross a layer boundary are SPLIT, not drawn whole. The reload support arm uses `drawArmUpper` (behind the torso) + `drawArmForearm` (in front at the magwell) so the rear arm never shows over the chest. Straps are split left/right so each draws just before its arm (left before back arm, right before front arm).

**Open:** the full system is still order-by-code-position following this spec, not a z-ordered draw queue. A queue (order as data) is the intended next refactor - do it as its own byte-verified pass.

---

## Outfits (recolor-on-rig standard)

**Status:** STANDARD (2026-06-01), **prototype-proven and unported.** Reference: `prototypes/suit-spacesuit-prototype.html` (Starfarer EVA suit). Every future outfit follows this pattern. A port into `src/` was attempted — `src/starfarer/outfits.js`, 2026-06-04 — but it was never connected to a consumer and was deleted 2026-07-19 at Mac's call. The standard below is proven in the three prototypes listed under Files; wiring it into the runtime is unbuilt work.

**Principle — dress the sprite, don't redraw it.** An outfit is the live rig with its *own* pixels recolored. The sprite already layers depth correctly (back arm behind torso, front arm + hand + strap on top); recoloring per-part inherits all of it for free. Author pixel art ONLY where recolor can't express the form (the helmet). Never stamp authored gloves/sleeves at joint coordinates — they fight the real hand pixels and overlap. Work *with* the sprite's layering. **Authored geometry lives on the head only (helmet/hood) and must never extend past the sprite silhouette on the torso, arms, or legs** — no pauldrons, collars, lapels, belts, or plates that poke past the body outline; they read as stuck-on. Give the body a new material (armor, leather, cloth) through recolor tones, not added geometry. Any small accent stays strictly inside the outline.

**Two concrete elements.** An outfit is two separable equip layers:

- **Outfit** (body): recolor of shirt / pants / skin(hands) / shoes / pack, plus small joint-anchored accents (chest readout, PLSS light).
- **Helmet**: a separate authored piece drawn over the head joint. Toggleable — remove it and the real head/face shows underneath.

### Recolor mechanisms (`recolor()` in `src/crew-rig.mjs`)

Set via the palette (`crew-rig-palette-v1` in localStorage, written before the module loads). Axes: skin, hair, eye, shirt, pants, shoes, pack.

- **`skin.ramp`** — e.g. `['#23272e','#2f343c','#3c424b','#4a515b']` (dark→light). Maps each skin pixel's luminance into a clean material ramp instead of hue-shifting organic skin (which goes muddy). Keeps the sprite's value structure, swaps in designed glove tones. **Gated to non-head runs (`!run._noMask`)**: hands/forearms become gloves, the FACE stays real skin so it reads when the helmet is off.
- **`eye.hidden`** — renders eye pixels (`'e'`/`'w'`) as the flat face tone. Useful for visored looks without a full helmet; unnecessary when an opaque helmet covers the head.
- **`hair.style:'bald'`** — bald-under-helmet so no hair pokes past the dome. Helmet-off can use a haired style; the equip controls head-render mode.

### The helmet element

Authored pixels over the head joint (`headPivot`), facing-aware. Rules learned the hard way:

- **Match the real head silhouette.** This 3/4 head spans head-local **lx −3..+2** (face front-right, skull back-left) — NOT symmetric. Map it (sample the rendered head per cell) before authoring; guessing leaves skin poking at the edges.
- **Cover fully** — any uncovered scalp/face cell shows skin through the helmet.
- **Visor on the front-right face**: deep under the dome → skylight gleam at the bottom; shell wraps the back-left skull. Holds the 3/4 perspective.
- **Reflections are diagonal streaks, never a centered blob** — a centered white+cyan dot reads as a single eye.

### Walk honors the palette

`drawWalkLegsHalf` / `drawWalkArm` route through `recolor()` (were painting raw `run.c`), and `fArmWalk.runs` carries classification from its source idle run. So any recolored outfit holds across the full walk cycle, not just idle.

---

## Key files

- `src/crew-rig.mjs` - `drawPack`, `packShade`, `packAnchor`, `packMounts`, `PACK_TUNE`, `pack` palette axis; pack wired into `drawRiggedIdle` / `drawRiggedWalk`.
- `prototypes/weapon-stance-prototype.html` - `HOLSTERS`, `holsterPhase`, `drawHolsters`, `drawArmUpper` / `drawArmForearm`, `DEPTH`, the tuning views.
- `prototypes/suit-spacesuit-prototype.html` - outfit + removable-helmet reference (recolor-on-rig standard); `outfit()` / `helmet()` elements, idle + walk, helmet on/off.
- `prototypes/rogue-hood-prototype.html` - outfit #2 (hooded rogue). Same pattern; the head element is a cloth **hood** with a solid shadow-void face (faceless) instead of a helmet+visor. Body recolored to black; belt anchored at the waist (`hipMid + ~2.6`, not at the hip joint).
- `prototypes/scrap-armor-prototype.html` - outfit #3 (scrap armor + makeshift helmet). Body recolored to salvaged steel (chest / gauntlets / boots, rusty pack); head element is a crude welded **helmet** — riveted plates, dark vision slit, rusted scrap patch. Body stays recolor-only; armor plates were tried and removed because they extended past the silhouette.
