# The cavern "shaving": aliased wall joints (2026-07-24)

`0-macs-capture.jpg` is Mac's own screenshot, and it is what cracked this after
seven wrong hypotheses. His words: *"look at the wall on the left and how it's
lined up with the character."*

## What his capture showed, measured

Strong vertical edges on a **12-device-pixel lattice — exactly ONE lo column —
present in up to 76% of rows.** The wall was rendered as full-height vertical
slats. Moving, they sweep past: the effect he called shaving.

## The cause: aliasing, not shading

The cavern terrain marches one column per **3 buffer pixels**, and each column
samples a SINGLE world x. Adjacent columns are `1/ZVL` = **2.07 world units**
apart. The brick joint band is **0.7 units wide** — narrower than the gap
between samples. So:

- **66% of joints fell between columns and vanished entirely**
- the survivors were painted a **full column wide** (3x their true width) at the
  **full 0.25 darkening**

A scatter of hard, full-height dark bars instead of even brickwork.

## The fix: area sampling

`jointDarken(wx, course)` asks how much of *this column's* world span the joint
actually covers, and darkens by that fraction.

| | before | after |
|---|---|---|
| joints invisible | **66%** | **0%** |
| strongest darkening | 0.250 (hard bar) | **0.085** (true weight) |
| distinct darkening levels | 1 (binary) | graded |

`1-before.png` / `2-after.png` are the same cavern at Mac's device profile. The
on-screen change is real but modest there because that cave shows less wall
face than his; the decisive numbers are the ones above.

**Worth Mac's eye:** brickwork on a natural cave wall is a deliberate style
choice that predates this, and it is now rendered evenly rather than as random
bars. If the brick read is unwanted underground, that is a separate call and a
one-line gate on `wall`.
