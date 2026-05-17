#!/usr/bin/env python3
"""
Step 3c — re-extract idle frame 1 with MODE downsampling.

Mode gives byte-clean pixel art. Snap each pixel to nearest palette
color and emit the grid.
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


def is_bg(arr):
    r, g, b = arr[..., 0].astype(np.int16), arr[..., 1].astype(np.int16), arr[..., 2].astype(np.int16)
    brt = (r + g + b) / 3
    sat = np.maximum(np.maximum(r, g), b) - np.minimum(np.minimum(r, g), b)
    return (brt < 65) & (sat < 16)


PALETTE = {
    "hair":         (0x69, 0x39, 0x1d),
    "hairLight":    (0x84, 0x5c, 0x3e),
    "skin":         (0xe5, 0xae, 0x80),
    "skinShadow":   (0xc3, 0x91, 0x69),
    "shirt":        (0x20, 0x2c, 0x47),
    "shirtShadow":  (0x1a, 0x22, 0x33),
    "pants":        (0x46, 0x2f, 0x20),
    "boots":        (0x2f, 0x20, 0x16),
    "gun":          (0x67, 0x64, 0x65),
    "gunHi":        (0x91, 0x8f, 0x8d),
    "gunShadow":    (0x50, 0x4c, 0x4e),
    "eyeWhite":     (0xe5, 0xd8, 0xb8),
    "eyeDark":      (0x24, 0x18, 0x0f),
}
PALETTE_KEYS = list(PALETTE.keys())
PALETTE_RGB = np.array(list(PALETTE.values()), dtype=np.int32)


def snap(rgb):
    diff = PALETTE_RGB - rgb.astype(np.int32)
    return int(np.argmin((diff * diff).sum(axis=1)))


OUT = Path("/home/claude/project-pace/scripts/out")

sheet = load_rgb(Path("/mnt/user-data/uploads/14751.png"))
native = downscale_mode(sheet, 10)
print(f"native sheet (mode): {native.shape[1]}×{native.shape[0]}")

# Idle frame 1 — find tight bbox in native sheet.
# From earlier: component box was y=7..23, x=16..25.
# Give 2px margin and re-find tight bbox after BG mask.
crop = native[5:26, 13:29, :]
bg_mask = is_bg(crop)
print(f"crop {crop.shape[1]}×{crop.shape[0]}, BG = {bg_mask.sum()}/{bg_mask.size}")

# Build palette-indexed grid.
h, w, _ = crop.shape
grid = np.full((h, w), -1, dtype=np.int8)
for y in range(h):
    for x in range(w):
        if not bg_mask[y, x]:
            grid[y, x] = snap(crop[y, x])

# Tight bbox.
ys, xs = np.where(grid >= 0)
y0, y1 = int(ys.min()), int(ys.max()) + 1
x0, x1 = int(xs.min()), int(xs.max()) + 1
tight = grid[y0:y1, x0:x1]
ch, cw = tight.shape[0], tight.shape[1]
print(f"tight: {cw}×{ch}")

print()
print("idle frame 1 (MODE-extracted, palette-snapped):")
print("  legend:")
for i, k in enumerate(PALETTE_KEYS):
    print(f"    {i:>2} = {k}")
print(f"   . = background")
print()
for row in tight:
    line = []
    for v in row:
        line.append(f"{v:>2}" if v >= 0 else " .")
    print("  " + "".join(line))

# Output: runs bottom-up (y=0 is FEET).
runs_per_row = []
for inv_y in range(ch):
    y_from_top = ch - 1 - inv_y
    row = tight[y_from_top]
    runs = []
    x = 0
    while x < len(row):
        c = int(row[x])
        if c < 0:
            x += 1
            continue
        x_start = x
        while x < len(row) and int(row[x]) == c:
            x += 1
        runs.append({"x": x_start, "w": x - x_start, "color": PALETTE_KEYS[c]})
    if runs:
        runs_per_row.append({"y": inv_y, "runs": runs})

output = {
    "source": "14751.png idle frame 1 (mode-downsampled)",
    "F": 10,
    "size": [cw, ch],
    "palette": [{"key": k, "hex": "#" + "".join(f"{v:02x}" for v in PALETTE[k])} for k in PALETTE_KEYS],
    "runs_bottom_up": runs_per_row,
}
with open(OUT / "idle-frame-1-mode.json", "w") as f:
    json.dump(output, f, indent=2)
print(f"\nwrote {OUT}/idle-frame-1-mode.json")
print(f"size: {cw}×{ch}, {sum(len(r['runs']) for r in runs_per_row)} runs")

# Verification render.
verify = np.zeros((ch, cw, 3), dtype=np.uint8)
verify[:] = (35, 35, 37)
for y in range(ch):
    for x in range(cw):
        if tight[y, x] >= 0:
            verify[y, x] = PALETTE_RGB[tight[y, x]]
Image.fromarray(np.kron(verify, np.ones((20, 20, 1), dtype=np.uint8))).save(OUT / "idle-frame-1-mode-snapped-x20.png")
print(f"wrote verification: idle-frame-1-mode-snapped-x20.png")
