#!/usr/bin/env python3
"""
Split idle1-F8.json into rig-anchored body parts.

For the first cut, split into 2 layers:
  HEAD:  y >= 14 (hair + face + eye + chin)
  BODY:  y <  14 (everything else: shirt, arms, hand, gun, pants, boots)

Each part's runs are stored relative to a PIVOT (the joint anchor point
within the part). In sprite-coords:
  HEAD pivot = (anchor_x, 14)   → maps to headPivot joint
  BODY pivot = (anchor_x, 7)    → maps to hipMid joint

Render: at world coord of joint, draw pixel at (run.x - pivot.x, run.y - pivot.y).
For idle pose where joints are at REST, this produces the same visual as
flat-rendering at world (0, 0).
"""

import json
from pathlib import Path

OUT = Path("/home/claude/project-pace/scripts/out")
with open(OUT / "idle1-F8.json") as f:
    src = json.load(f)

cw, ch = src["size"]
anchor_x = src["anchorX"]
print(f"source: {cw}×{ch}, anchor_x={anchor_x:.3f}")

# Split runs by y zone.
SPLIT_Y = 14  # head pixels at y >= 14, body at y < 14
HEAD_PIVOT = (anchor_x, 14)  # chin (bottom of head). headPivot joint = (0, 14) world.
BODY_PIVOT = (anchor_x, 7)   # hipMid level. hipMid joint = (0, 7) world.

head_runs = []
body_runs = []
for r in src["runs"]:
    if r["y"] >= SPLIT_Y:
        # Relative to HEAD pivot. y_rel = y - 14, x_rel = x - anchor_x.
        head_runs.append({
            "y": r["y"] - HEAD_PIVOT[1],
            "x": r["x"] - HEAD_PIVOT[0],
            "w": r["w"],
            "c": r["c"],
        })
    else:
        body_runs.append({
            "y": r["y"] - BODY_PIVOT[1],
            "x": r["x"] - BODY_PIVOT[0],
            "w": r["w"],
            "c": r["c"],
        })

print(f"  HEAD: {len(head_runs)} runs (y_rel range: {min(r['y'] for r in head_runs)} to {max(r['y'] for r in head_runs)})")
print(f"  BODY: {len(body_runs)} runs (y_rel range: {min(r['y'] for r in body_runs)} to {max(r['y'] for r in body_runs)})")

# Output
output = {
    "source": "idle1-F8 split into HEAD (y>=14) + BODY (y<14)",
    "head_attached_to": "headPivot",
    "body_attached_to": "hipMid",
    "head": {"runs": head_runs, "pivot_in_sprite": list(HEAD_PIVOT)},
    "body": {"runs": body_runs, "pivot_in_sprite": list(BODY_PIVOT)},
}
with open(OUT / "idle1-parts.json", "w") as f:
    json.dump(output, f, indent=2)
print(f"wrote {OUT}/idle1-parts.json")

# Also generate JS literal for embedding.
print()
print("// === HEAD ===")
print("const IDLE_HEAD = {")
print("  runs: [")
for r in head_runs:
    print(f'    {{ y:{r["y"]:>3}, x:{r["x"]:>5}, w:{r["w"]:>2}, c:"{r["c"]}" }},')
print("  ],")
print("};")

print()
print("// === BODY ===")
print("const IDLE_BODY = {")
print("  runs: [")
for r in body_runs:
    # x can be negative or fractional
    if isinstance(r["x"], float):
        xstr = f"{r['x']:>6.2f}"
    else:
        xstr = f"{r['x']:>6}"
    print(f'    {{ y:{r["y"]:>3}, x:{xstr}, w:{r["w"]:>2}, c:"{r["c"]}" }},')
print("  ],")
print("};")
