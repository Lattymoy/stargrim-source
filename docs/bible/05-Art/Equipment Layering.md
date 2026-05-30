# Equipment & Depth Layering

**Status:** PARTIAL (2026-05-28). Pack + strap rig element LIVE in the rig; holster system + tuning live in the prototype. Back-weapon mount positions still PROVISIONAL (not eye-tuned).

**Tuning ground:** `prototypes/weapon-stance-prototype.html` (root, registered in `vite.config.js`). Live URL: `https://lattymoy.github.io/project-pace/prototypes/weapon-stance-prototype.html`. Views: Stance / Walk / Design / Holsters / Pack, plus Flip (toggle facing) and Lock (disable sliders so the panel scrolls without changing values).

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

Applies to the body only. To re-tune: Pack view, dial sliders, copy, paste over `PACK_TUNE` in `src/crew-rig.mjs` AND `PACK_DEFAULTS` in the prototype.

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

## Key files

- `src/crew-rig.mjs` - `drawPack`, `packShade`, `packAnchor`, `packMounts`, `PACK_TUNE`, `pack` palette axis; pack wired into `drawRiggedIdle` / `drawRiggedWalk`.
- `prototypes/weapon-stance-prototype.html` - `HOLSTERS`, `holsterPhase`, `drawHolsters`, `drawArmUpper` / `drawArmForearm`, `DEPTH`, the tuning views.
