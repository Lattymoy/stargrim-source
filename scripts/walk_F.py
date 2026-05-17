#!/usr/bin/env python3
"""
Step 1h — find correct F for the walk-only sheet (14763.png).

Try F ∈ {8, 10, 11, 12}, extract connected components, count + display.
The correct F should yield exactly 8 character sprites in a single row,
plus the "WALK" label and "1".."8" digit labels.
"""

import json
from pathlib import Path

import numpy as np
from PIL import Image
from scipy import ndimage

OUT = Path("/home/claude/project-pace/scripts/out")
OUT.mkdir(exist_ok=True)

WALK = Path("/mnt/user-data/uploads/14763.png")


def load_rgb(p): return np.array(Image.open(p).convert("RGB"), dtype=np.uint8)


def downscale_blockmean(arr, F):
    h, w, _ = arr.shape
    H, W = (h // F) * F, (w // F) * F
    return arr[:H, :W].reshape(H // F, F, W // F, F, 3).astype(np.float32).mean(axis=(1, 3)).round().astype(np.uint8)


def is_bg(arr):
    r, g, b = arr[..., 0].astype(np.int16), arr[..., 1].astype(np.int16), arr[..., 2].astype(np.int16)
    brt = (r + g + b) / 3
    sat = np.maximum(np.maximum(r, g), b) - np.minimum(np.minimum(r, g), b)
    return (brt < 65) & (sat < 16)


walk = load_rgb(WALK)
print(f"walk image: {walk.shape[1]}×{walk.shape[0]}\n")

for F in [8, 10, 11, 12]:
    print(f"=== F={F} ===")
    native = downscale_blockmean(walk, F)
    nat_h, nat_w, _ = native.shape
    sprite = ~is_bg(native)
    labeled, n = ndimage.label(sprite)
    print(f"  native size: {nat_w}×{nat_h}, {n} components")

    big_comps = []
    for cid in range(1, n + 1):
        ys, xs = np.where(labeled == cid)
        if len(ys) < 30:  # skip small labels/digits
            continue
        big_comps.append((int(ys.min()), int(ys.max()), int(xs.min()), int(xs.max()), len(ys)))

    print(f"  big components (≥30 px): {len(big_comps)}")
    if 6 <= len(big_comps) <= 10:
        big_comps.sort(key=lambda c: c[2])  # by X
        for i, (y0, y1, x0, x1, n_px) in enumerate(big_comps):
            print(f"    [{i:>2}] y=[{y0:>3}..{y1:>3}] x=[{x0:>3}..{x1:>3}] ({x1-x0+1}×{y1-y0+1}) {n_px} px")
    Image.fromarray(native).save(OUT / f"walk-F{F}-native.png")
    print()
