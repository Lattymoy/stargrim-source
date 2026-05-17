#!/usr/bin/env python3
"""
Step 3b — extract idle frame 1 with MEDIAN downsampling.

Mean averaging blurred out the 1-pixel eye features in the reference.
Median should preserve sharp edges since the dominant color in a
F×F block wins.

Compare mean vs median + per-channel mode for the idle frame 1 head zone.
"""

import json
from pathlib import Path

import numpy as np
from PIL import Image


def load_rgb(p): return np.array(Image.open(p).convert("RGB"), dtype=np.uint8)


def downscale_mean(arr, F):
    h, w, _ = arr.shape
    H, W = (h // F) * F, (w // F) * F
    return arr[:H, :W].reshape(H // F, F, W // F, F, 3).astype(np.float32).mean(axis=(1, 3)).round().astype(np.uint8)


def downscale_median(arr, F):
    h, w, _ = arr.shape
    H, W = (h // F) * F, (w // F) * F
    blocks = arr[:H, :W].reshape(H // F, F, W // F, F, 3)
    # Median across the F×F block (axes 1, 3).
    return np.median(blocks, axis=(1, 3)).round().astype(np.uint8)


def downscale_mode(arr, F):
    """Most common color per F×F block. Sharpest but slowest."""
    h, w, _ = arr.shape
    H, W = (h // F) * F, (w // F) * F
    out_h, out_w = H // F, W // F
    out = np.zeros((out_h, out_w, 3), dtype=np.uint8)
    for y in range(out_h):
        for x in range(out_w):
            block = arr[y*F:(y+1)*F, x*F:(x+1)*F].reshape(-1, 3)
            # Find most common pixel value (treat each F×F pixel as RGB tuple).
            pixels = [tuple(p) for p in block]
            from collections import Counter
            most = Counter(pixels).most_common(1)[0][0]
            out[y, x] = most
    return out


sheet = load_rgb(Path("/mnt/user-data/uploads/14751.png"))

# Try all three methods.
F = 10
mean_native = downscale_mean(sheet, F)
median_native = downscale_median(sheet, F)
mode_native = downscale_mode(sheet, F)

# Save all for comparison.
OUT = Path("/home/claude/project-pace/scripts/out")
for name, arr in [("mean", mean_native), ("median", median_native), ("mode", mode_native)]:
    # Crop to idle frame 1 area.
    frame = arr[5:25, 14:28, :]
    upscaled = np.kron(frame, np.ones((20, 20, 1), dtype=np.uint8))
    Image.fromarray(upscaled).save(OUT / f"idle1-{name}-x20.png")
    print(f"saved idle1-{name}-x20.png")

# Count distinct colors in the head zone for each method.
print()
print("Head zone color diversity (rows containing hair+face+eye):")
for name, arr in [("mean", mean_native), ("median", median_native), ("mode", mode_native)]:
    head_zone = arr[8:18, 14:28, :]  # rough head zone in sheet coords
    flat = head_zone.reshape(-1, 3)
    unique = np.unique(flat, axis=0)
    print(f"  {name}: {len(unique)} unique colors")
