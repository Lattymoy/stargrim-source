#!/usr/bin/env python3
"""
Step 3d — export idle frame 1 as runs of EXACT reference RGB values.

For 1-to-1 reference match, we use the actual pixel colors from the
mode-downsampled native, NOT palette-snapped versions. Palette is for
modular variation later — exact pixels for the visual match now.

Output format (JSON):
  {
    "size": [w, h],
    "anchor": [x, y],   // local origin = feet-mid at (anchor_x, 0)
    "runs": [
      {"y": <bot-up>, "x": <left>, "w": <wid>, "hex": "#rrggbb"},
      ...
    ]
  }

The rig consumes this by drawing each run as a fillRect.
"""

import json
from collections import Counter
from pathlib import Path

import numpy as np
from PIL import Image


def load_rgb(p): return np.array(Image.open(p).convert("RGB"), dtype=np.uint8)


def downscale_mode(arr, F):
    h, w, _ = arr.shape
    H, W = (h // F) * F, (w // F) * F
    out = np.zeros((H // F, W // F, 3), dtype=np.uint8)
    for y in range(H // F):
        for x in range(W // F):
            block = arr[y*F:(y+1)*F, x*F:(x+1)*F].reshape(-1, 3)
            pixels = [tuple(p) for p in block]
            out[y, x] = Counter(pixels).most_common(1)[0][0]
    return out


def is_bg(rgb):
    r, g, b = int(rgb[0]), int(rgb[1]), int(rgb[2])
    brt = (r + g + b) / 3
    sat = max(r, g, b) - min(r, g, b)
    return brt < 65 and sat < 16


OUT = Path("/home/claude/project-pace/scripts/out")

# Load + downsample.
sheet = load_rgb(Path("/mnt/user-data/uploads/14751.png"))
native = downscale_mode(sheet, 10)
print(f"native sheet: {native.shape[1]}×{native.shape[0]}")

# Crop idle frame 1 with margin.
crop = native[5:26, 13:29, :]
print(f"crop: {crop.shape[1]}×{crop.shape[0]}")

# Find tight bbox (any non-bg pixel).
h, w, _ = crop.shape
mask = np.zeros((h, w), dtype=bool)
for y in range(h):
    for x in range(w):
        if not is_bg(crop[y, x]):
            mask[y, x] = True

ys, xs = np.where(mask)
y0, y1 = int(ys.min()), int(ys.max()) + 1
x0, x1 = int(xs.min()), int(xs.max()) + 1
tight = crop[y0:y1, x0:x1, :]
tight_mask = mask[y0:y1, x0:x1]
ch, cw = tight.shape[0], tight.shape[1]
print(f"tight: {cw}×{ch}")

# Find feet anchor (mid of the bottom-most non-bg pixels).
bot_row = tight_mask[-1]
bot_xs = np.where(bot_row)[0]
anchor_x = float(bot_xs.mean()) if len(bot_xs) > 0 else cw / 2.0
print(f"anchor (feet mid, x from left): {anchor_x:.1f} (in a {cw}-wide grid)")

# Build runs. Y increases UP (matches rig convention). Y=0 is the BOTTOM row.
# Same color adjacent in a row → single run.
runs = []
for inv_y in range(ch):
    y_from_top = ch - 1 - inv_y
    row = tight[y_from_top]
    row_mask = tight_mask[y_from_top]
    x = 0
    while x < cw:
        if not row_mask[x]:
            x += 1
            continue
        cur = tuple(int(v) for v in row[x])
        x0 = x
        while x < cw and row_mask[x] and tuple(int(v) for v in row[x]) == cur:
            x += 1
        runs.append({
            "y": inv_y,
            "x": x0,
            "w": x - x0,
            "hex": "#" + "".join(f"{v:02x}" for v in cur),
        })

# Collect unique colors used.
colors_used = sorted(set(r["hex"] for r in runs))

output = {
    "source": "14751.png idle frame 1 — mode-downsampled at F=10, exact reference RGB",
    "size": [cw, ch],
    "anchor_x_from_left": anchor_x,
    "anchor_y": 0,  # feet level (bottom row)
    "colors_used": colors_used,
    "runs": runs,
}
with open(OUT / "idle-1-runs.json", "w") as f:
    json.dump(output, f, indent=2)

print(f"\nwrote {OUT}/idle-1-runs.json")
print(f"size: {cw}×{ch}, {len(runs)} runs, {len(colors_used)} unique colors")
print(f"\ncolors used:")
for c in colors_used:
    print(f"  {c}")
