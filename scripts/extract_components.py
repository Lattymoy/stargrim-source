#!/usr/bin/env python3
"""
Step 1g — sprite extraction from the full sheet at F=10.

Pipeline:
  1. Load 14751.png and downscale by F=10 → native 153×102 px.
  2. Mask background: pixels with brightness < 65 AND low saturation are BG.
  3. Find connected components of non-BG pixels → individual sprites.
  4. Group sprites by Y-position into anim rows.
  5. Within each row, sort by X → frame index.
  6. Output: per-frame bounding box + cropped pixel data.

Verify: print row labels (idle/aim/walk/shoot) and frame counts.
We KNOW from the reference: 4 idle, 4 aim, 8 walk, 4 shoot = 20 frames total.
"""

import json
from pathlib import Path

import numpy as np
from PIL import Image
from scipy import ndimage

OUT = Path("/home/claude/project-pace/scripts/out")
OUT.mkdir(exist_ok=True)


def load_rgb(path: Path) -> np.ndarray:
    return np.array(Image.open(path).convert("RGB"), dtype=np.uint8)


def downscale_blockmean(arr: np.ndarray, F: int) -> np.ndarray:
    h, w, _ = arr.shape
    H = (h // F) * F
    W = (w // F) * F
    cropped = arr[:H, :W, :]
    blocks = cropped.reshape(H // F, F, W // F, F, 3).astype(np.float32)
    return blocks.mean(axis=(1, 3)).round().astype(np.uint8)


def is_background(arr: np.ndarray) -> np.ndarray:
    """Boolean H×W mask where True = background pixel."""
    r = arr[:, :, 0].astype(np.int16)
    g = arr[:, :, 1].astype(np.int16)
    b = arr[:, :, 2].astype(np.int16)
    brightness = (r + g + b) / 3
    sat = np.maximum(np.maximum(r, g), b) - np.minimum(np.minimum(r, g), b)
    return (brightness < 65) & (sat < 16)


sheet = load_rgb(Path("/mnt/user-data/uploads/14751.png"))
print(f"loaded sheet: {sheet.shape[1]}×{sheet.shape[0]}")

F = 10
native = downscale_blockmean(sheet, F)
print(f"native at F={F}: {native.shape[1]}×{native.shape[0]}")
Image.fromarray(native).save(OUT / "sheet-native-F10.png")

bg_mask = is_background(native)
sprite_mask = ~bg_mask
print(f"sprite pixels: {sprite_mask.sum()} / {sprite_mask.size}")

# Label connected components.
labeled, n_components = ndimage.label(sprite_mask)
print(f"connected components: {n_components}")

# Get bounding box of each component.
boxes = []
for cid in range(1, n_components + 1):
    ys, xs = np.where(labeled == cid)
    if len(ys) < 5:  # skip tiny noise components
        continue
    boxes.append({
        "id": cid,
        "min_y": int(ys.min()),
        "max_y": int(ys.max()),
        "min_x": int(xs.min()),
        "max_x": int(xs.max()),
        "pixel_count": int(len(ys)),
    })

print(f"non-trivial components: {len(boxes)}")
for b in boxes[:30]:
    h = b["max_y"] - b["min_y"] + 1
    w = b["max_x"] - b["min_x"] + 1
    print(f"  id={b['id']:>3}: y=[{b['min_y']:>3}..{b['max_y']:>3}] x=[{b['min_x']:>3}..{b['max_x']:>3}] ({w}×{h}) {b['pixel_count']:>4} px")

with open(OUT / "step1g-components.json", "w") as f:
    json.dump(boxes, f, indent=2)
print(f"wrote {len(boxes)} components to step1g-components.json")
