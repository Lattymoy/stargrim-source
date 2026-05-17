#!/usr/bin/env python3
"""
Step 1c — verify F=8 hypothesis.

F=8 was a local minimum in reconstruction error (better than F=7 and F=9).
That's the signature of a true upscale-factor divisor.

Downscale both reference images by 8 (block-mean) and save for inspection.
"""

from pathlib import Path

import numpy as np
from PIL import Image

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


def color_diversity_report(arr: np.ndarray, label: str):
    """How many unique colors? Tight pixel art = few; noisy = many."""
    h, w, _ = arr.shape
    flat = arr.reshape(-1, 3)
    unique = np.unique(flat, axis=0)
    print(f"  {label}: {h}×{w}, {len(unique)} unique colors")


for F in [4, 6, 7, 8, 9, 10, 12]:
    print(f"=== F={F} ===")
    for name, path in [
        ("walk", "/mnt/user-data/uploads/14763.png"),
        ("sheet", "/mnt/user-data/uploads/14751.png"),
    ]:
        arr = load_rgb(Path(path))
        downscaled = downscale_blockmean(arr, F)
        color_diversity_report(downscaled, f"{name} @F={F}")
        Image.fromarray(downscaled).save(OUT / f"{name}-F{F}.png")
    print()
