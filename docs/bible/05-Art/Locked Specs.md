# Reference Art Direction — Locked Specs

**Source:** GPT-generated sprite sheets (14751.png + 14763.png), confirmed
by Mac 2026-05-16.
**Status:** Treating as art direction, not byte-exact ground truth (GPT
output isn't pixel-perfect hand-pixeled).

## Palette (derived via K-means clustering on sprite-masked pixels)

```js
const PALETTE = {
  hair:        '#69391d',  // warm orange-brown, main hair color
  hairLight:   '#845c3e',  // lighter brown — top of hair / highlight zones
  skin:        '#e5ae80',  // light peach — face / hands
  skinShadow:  '#c39169',  // peach shadow — back of face / under-arm
  shirt:       '#202c47',  // dark navy — torso
  shirtShadow: '#1a2233',  // navy shadow (optional, mostly single-tone)
  pants:       '#462f20',  // muted dark brown
  boots:       '#2f2016',  // very dark brown (near-black)
  gun:         '#676465',  // medium gray (gun body)
  gunHi:       '#918f8d',  // gun highlight
  gunShadow:   '#504c4e',  // gun shadow
  eyeWhite:    '#e5d8b8',  // cream/off-white (eye sclera)
  eyeDark:     '#24180f',  // very dark brown — pupil + dark outline accents
  muzzleFlash: '#f3c850',  // yellow-orange flash on shoot frame 2
};
```

## Character proportions

Native sprite reference: ~9 wide × 17 tall, character occupies that
bounding box with the gun extending forward when held.

**Rig world-unit allocation (1 world unit ≈ 1 native pixel):**

| Region | Y range (world units) | Height |
|--------|----------------------|--------|
| Boots | 0–2 | 2 |
| Pants | 2–7 | 5 |
| Shirt (torso) | 7–11 | 4 |
| Neck (under chin) | 11–12 | 1 |
| Face (chin to brow) | 12–14 | 2 |
| Hair / forehead | 14–17 | 3 |

Total body height: **17 world units** (foot at y=0, top-of-head at y=17).

**Skeleton REST values:**
- `hipMidY = 7` (top of pants, where IK leg connects)
- `shoulderMidY = 11` (top of shirt, where IK arm connects)
- `neckY = 12` (top of neck stub)
- `headPivotY = 12` (chin — head extends upward from here)

**Limb lengths:**
- Arm L1 (upper) = 2, L2 (forearm) = 2 → total reach 4 from shoulder
- Leg L1 (thigh) = 3, L2 (shin) = 3 → total reach 6 from hip (to ankle at y=1, plus 1 for boot height)

## Anim states from reference

| State | Frame count | Source |
|-------|-------------|--------|
| Idle | 4 | sheet (14751.png) |
| Aim | 4 | sheet |
| Walk | 8 | walk-only sheet (14763.png) |
| Shoot | 4 | sheet (includes muzzle flash on frame 2) |

## Held items

- **Gun** — separate render layer, anchored to front hand. Reads as a small
  pistol: ~5 wide × 1-2 tall, with handle (1×2) and barrel (3-4×1).
  Color = `gun` base + `gunHi` on top edge + `gunShadow` on bottom edge.

## Eye specifics

The character HAS visible eyes — this REVERSES the earlier "no eyes" lock.
Each eye:
- 1×1 `eyeWhite` for sclera (small visible white area)
- 1×1 `eyeDark` for pupil
- Eye sits on the front of the face, roughly at face-mid height
- In side view: only 1 eye visible (the front one)
