#!/usr/bin/env python3
"""
Decompose idle from 14770.jpg (F=30) into 5 rig-anchored body parts.

Each part's runs are stored LOCAL to a pivot point (the joint anchor).
At idle pose joints are at REST → rig output = flat render.
When joints move (walk anim, arm swing), parts move with them.

Classification rules (sprite coords, bot-up):
  HEAD       : y >= 14
  BACK_ARM   : y in 6..13, x in 0..1
  TORSO      : y in 6..13, x in 2..5
  FRONT_ARM  : y in 6..13, x in 6..7
  LEGS       : y < 6 (pants + boots together)

Pivots (sprite coords, where the joint sits within the part):
  HEAD       at (anchor_x, 14)    — chin
  TORSO      at (anchor_x, 13)    — top of shirt = shoulderMid
  BACK_ARM   at (anchor_x - 1.5, 13)  — back shoulder
  FRONT_ARM  at (anchor_x + 1.5, 13)  — front shoulder
  LEGS       at (anchor_x, 5)     — hipMid (top of pants)

Joint world positions in REST:
  headPivot   = (0, 14)
  shoulderMid = (0, 13)
  bShoulder   = (-1.5, 13)
  fShoulder   = (+1.5, 13)
  hipMid      = (0, 5)

These match REST in the rig (with hipMidY corrected from 6 → 5).
"""

import json
from pathlib import Path

OUT = Path("/home/claude/project-pace/scripts/out")
with open(OUT / "IDLE-14770-F30.json") as f:
    src = json.load(f)

cw, ch = src["size"]
ax = src["anchorX"]
print(f"source: {cw}×{ch}, anchor_x={ax:.3f}")

# Classify each pixel by (sprite_x, sprite_y) into a part name
def classify(sx, sy):
    if sy >= 14: return "head"
    if sy >= 6:
        if sx <= 1: return "bArm"
        if sx >= 6: return "fArm"
        return "torso"
    # legs split at x=3 (the gap between legs in the sprite)
    if sx < 3: return "bLeg"
    return "fLeg"

# Pivots in sprite coords
# bHip sprite x = anchor_x + REST.backHipX = 3.5 + (-1) = 2.5
# fHip sprite x = anchor_x + REST.frontHipX = 3.5 + 1 = 4.5
PIVOTS = {
    "head":  (ax,         14),
    "torso": (ax,         13),
    "bArm":  (ax - 1.5,   13),
    "fArm":  (ax + 1.5,   13),
    "bLeg":  (ax - 1.0,    5),
    "fLeg":  (ax + 1.0,    5),
}

# Joint each part attaches to (rig joint name)
ATTACHES = {
    "head":  "headPivot",
    "torso": "shoulderMid",
    "bArm":  "bShoulder",
    "fArm":  "fShoulder",
    "bLeg":  "bHip",
    "fLeg":  "fHip",
}

parts = {k: {"runs": [], "pivotSprite": list(PIVOTS[k]), "attachJoint": ATTACHES[k]} for k in PIVOTS}

for r in src["runs"]:
    # Run spans (x, x+w-1) at sprite_y. Each pixel within the run.
    sy = r["y"]
    sx_start = r["x"]
    w = r["w"]
    # All pixels in a single run should be the same color → same classification UNLESS
    # the run crosses an x-zone boundary. Need to split runs that cross zones.

    # Build a list of (x, sx) per pixel
    px_classifications = [classify(sx_start + dx, sy) for dx in range(w)]

    # Group consecutive pixels with same classification
    i = 0
    while i < w:
        cur_class = px_classifications[i]
        j = i + 1
        while j < w and px_classifications[j] == cur_class:
            j += 1
        # Pixels [i..j-1] have classification cur_class
        sub_sx = sx_start + i
        sub_w = j - i
        piv_x, piv_y = PIVOTS[cur_class]
        parts[cur_class]["runs"].append({
            "y": sy - piv_y,
            "x": sub_sx - piv_x,
            "w": sub_w,
            "c": r["c"],
        })
        i = j

# Summary
total_runs = 0
for name, p in parts.items():
    print(f"  {name:>6}: {len(p['runs']):>3} runs  pivot=(sprite {p['pivotSprite'][0]:>4}, {p['pivotSprite'][1]:>2})  → {p['attachJoint']}")
    total_runs += len(p["runs"])
print(f"  total: {total_runs} (source: {len(src['runs'])})")

# Save
with open(OUT / "idle-5parts.json", "w") as f:
    json.dump({"parts": parts, "source": "IDLE-14770-F30"}, f, indent=2)
print(f"\nwrote {OUT}/idle-5parts.json")
