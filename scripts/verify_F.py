#!/usr/bin/env python3
"""
Step 1f — verify F=10 for sheet, F=8 for walk.

Downscale → quantize → check palette tightness.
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


def quantize_array(arr: np.ndarray, n: int) -> tuple[np.ndarray, list]:
    img = Image.fromarray(arr)
    q = img.quantize(colors=n, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE)
    pal_flat = q.getpalette()[: n * 3]
    palette = [tuple(pal_flat[i:i+3]) for i in range(0, n * 3, 3)]
    return np.array(q.convert("RGB"), dtype=np.uint8), palette


for name, path, F in [
    ("sheet", "/mnt/user-data/uploads/14751.png", 10),
    ("walk", "/mnt/user-data/uploads/14763.png", 8),
    ("walk", "/mnt/user-data/uploads/14763.png", 11),
    ("walk", "/mnt/user-data/uploads/14763.png", 12),
]:
    arr = load_rgb(Path(path))
    ds = downscale_blockmean(arr, F)
    nat_h, nat_w, _ = ds.shape
    quant, palette = quantize_array(ds, 16)
    unique = len(np.unique(quant.reshape(-1, 3), axis=0))
    print(f"{name} F={F}: native {nat_w}×{nat_h}, unique after Q16 = {unique}")
    print(f"  palette: {['#'+''.join(f'{v:02x}' for v in c) for c in palette]}")
    Image.fromarray(quant).save(OUT / f"{name}-F{F}-Q16.png")
    # Also save the raw downscaled (unquantized).
    Image.fromarray(ds).save(OUT / f"{name}-F{F}-raw.png")
