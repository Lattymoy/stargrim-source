#!/usr/bin/env python3
"""
Step 3 — extract idle frame 1 pixel grid.

This is the FIRST static reference pose we'll match 1-to-1. Output:
  - Cropped tight bounding box from sheet at F=10 native
  - BG masked
  - Each pixel snapped to nearest palette color
  - Output as JSON: 2D grid of palette index per pixel
  - Also output as JS that the rig can consume directly

Palette is the locked 12-color set from docs/bible/05-Art/Locked Specs.md.
"""

import json
from pathlib import Path

import numpy as np
from PIL import Image

OUT = Path("/home/claude/project-pace/scripts/out")
OUT.mkdir(exist_ok=True)


def load_rgb(p): return np.array(Image.open(p).convert("RGB"), dtype=np.uint8)


def downscale(arr, F):
    h, w, _ = arr.shape
    H, W = (h // F) * F, (w // F) * F
    return arr[:H, :W].reshape(H // F, F, W // F, F, 3).astype(np.float32).mean(axis=(1, 3)).round().astype(np.uint8)


def is_bg(arr):
    r, g, b = arr[..., 0].astype(np.int16), arr[..., 1].astype(np.int16), arr[..., 2].astype(np.int16)
    brt = (r + g + b) / 3
    sat = np.maximum(np.maximum(r, g), b) - np.minimum(np.minimum(r, g), b)
    return (brt < 65) & (sat < 16)


# Locked palette from docs/bible/05-Art/Locked Specs.md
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


def snap_to_palette(rgb: np.ndarray) -> int:
    """Return palette index of nearest-color match for an RGB pixel."""
    diff = PALETTE_RGB - rgb.astype(np.int32)
    dist = (diff * diff).sum(axis=1)
    return int(np.argmin(dist))


# Load sheet, downscale, get idle row.
sheet = downscale(load_rgb(Path("/mnt/user-data/uploads/14751.png")), 10)
print(f"sheet native: {sheet.shape[1]}×{sheet.shape[0]}")

# Idle frame 1 bbox from earlier component analysis: y=7..23, x=16..25
# Give a 1-px margin to make sure nothing is clipped.
FRAME_BBOX = {"y0": 5, "y1": 25, "x0": 14, "x1": 28}
frame = sheet[FRAME_BBOX["y0"]:FRAME_BBOX["y1"], FRAME_BBOX["x0"]:FRAME_BBOX["x1"], :]
print(f"frame crop (with margin): {frame.shape[1]}×{frame.shape[0]}")

# Mask BG.
bg_mask = is_bg(frame)
print(f"BG pixels: {bg_mask.sum()} / {bg_mask.size}")

# Build palette-indexed grid. -1 = BG (transparent).
h, w, _ = frame.shape
grid = np.full((h, w), -1, dtype=np.int8)
for y in range(h):
    for x in range(w):
        if bg_mask[y, x]:
            continue
        grid[y, x] = snap_to_palette(frame[y, x])

# Find tight bbox of non-BG.
ys, xs = np.where(grid >= 0)
y0, y1 = int(ys.min()), int(ys.max()) + 1
x0, x1 = int(xs.min()), int(xs.max()) + 1
tight = grid[y0:y1, x0:x1]
print(f"tight bbox: {x1-x0}×{y1-y0}")

# Display grid as ASCII for human verification.
print()
print("idle frame 1 pixel grid (palette index per pixel):")
print("  legend:")
for i, k in enumerate(PALETTE_KEYS):
    rgb_hex = "#" + "".join(f"{v:02x}" for v in PALETTE[k])
    print(f"    {i:>2} = {k} ({rgb_hex})")
print()
print(f"  {'.':>2} = background")
print()

# Render as ASCII rows (top-down: row 0 = topmost).
for row in tight:
    line = []
    for v in row:
        line.append(f"{v:>2}" if v >= 0 else " .")
    print("  " + "".join(line))

# Output as JS-consumable format.
js_grid = []
for row in tight:
    js_grid.append([int(v) for v in row])

# Convert to {y: row_idx_from_bottom, runs: [{x, w, color}]} for efficient rendering.
# Bottom-up so y increases upward (matches the rig's +y=up convention).
h_tight = tight.shape[0]
runs_per_row = []
for inv_y in range(h_tight):
    y_from_top = h_tight - 1 - inv_y  # convert: inv_y=0 is BOTTOM row
    row = tight[y_from_top]
    runs = []
    x = 0
    while x < len(row):
        c = row[x]
        if c < 0:
            x += 1
            continue
        x_start = x
        while x < len(row) and row[x] == c:
            x += 1
        runs.append({"x": x_start, "w": x - x_start, "color": PALETTE_KEYS[c]})
    if runs:
        runs_per_row.append({"y": inv_y, "runs": runs})

# Find character height + width
char_w = tight.shape[1]
char_h = tight.shape[0]

output = {
    "source": "14751.png idle frame 1",
    "F": 10,
    "tight_bbox_in_native_sheet": {
        "y_top": FRAME_BBOX["y0"] + y0,
        "y_bot": FRAME_BBOX["y0"] + y1 - 1,
        "x_left": FRAME_BBOX["x0"] + x0,
        "x_right": FRAME_BBOX["x0"] + x1 - 1,
    },
    "size": [char_w, char_h],
    "palette": [{"key": k, "hex": "#" + "".join(f"{v:02x}" for v in PALETTE[k])} for k in PALETTE_KEYS],
    "grid_top_down": js_grid,
    "runs_bottom_up": runs_per_row,
}

with open(OUT / "idle-frame-1.json", "w") as f:
    json.dump(output, f, indent=2)
print(f"\nwrote {OUT}/idle-frame-1.json")
print(f"character size: {char_w}×{char_h}, {sum(len(r['runs']) for r in runs_per_row)} runs total")

# Also save a verification PNG (re-render the grid back to image).
verify = np.zeros((char_h, char_w, 3), dtype=np.uint8)
verify[:] = (35, 35, 37)  # bg
for y in range(char_h):
    for x in range(char_w):
        v = tight[y, x]
        if v >= 0:
            verify[y, x] = PALETTE_RGB[v]
Image.fromarray(np.kron(verify, np.ones((20, 20, 1), dtype=np.uint8))).save(OUT / "idle-frame-1-snapped-x20.png")
print(f"wrote verification PNG: idle-frame-1-snapped-x20.png")
