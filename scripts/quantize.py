#!/usr/bin/env python3
"""
Step 1d — quantize-first approach.

The image has subtle per-pixel AA noise that defeats block-mean detection.
Solution: quantize colors first to a tight palette (~16 colors), then
look at the resulting flat-block structure.

PIL's median-cut quantizer is well-suited — it picks the K colors that
best represent the image.
"""

from pathlib import Path

import numpy as np
from PIL import Image

OUT = Path("/home/claude/project-pace/scripts/out")
OUT.mkdir(exist_ok=True)


def quantize(path: Path, n_colors: int) -> tuple[np.ndarray, list]:
    img = Image.open(path).convert("RGB")
    quant = img.quantize(colors=n_colors, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE)
    # Get the palette as RGB tuples.
    pal_flat = quant.getpalette()[: n_colors * 3]
    palette = [tuple(pal_flat[i:i+3]) for i in range(0, n_colors * 3, 3)]
    rgb = np.array(quant.convert("RGB"), dtype=np.uint8)
    return rgb, palette


for n in [8, 12, 16, 24, 32]:
    print(f"=== {n} colors ===")
    for name, path in [
        ("walk", "/mnt/user-data/uploads/14763.png"),
        ("sheet", "/mnt/user-data/uploads/14751.png"),
    ]:
        rgb, pal = quantize(Path(path), n)
        # Save quantized output for inspection.
        Image.fromarray(rgb).save(OUT / f"{name}-Q{n}.png")
        # Report palette.
        hex_pal = ["#" + "".join(f"{v:02x}" for v in c) for c in pal]
        print(f"  {name}: palette = {hex_pal}")
    print()

print("\nQuantized images saved to out/ — view them to verify.")
