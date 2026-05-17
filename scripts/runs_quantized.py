#!/usr/bin/env python3
"""
Step 1e — run-length detection on QUANTIZED image.

Now that we've collapsed noise via median-cut quantization, run-length
detection should give clean pixel-grid measurements.

Strategy: quantize to 32 colors, find horizontal runs of same color
(ignoring background), report histogram. Smallest non-1 run = upscale.
"""

from collections import Counter
from math import gcd
from functools import reduce
from pathlib import Path

import numpy as np
from PIL import Image


def quantize_to_indices(path: Path, n_colors: int = 32) -> tuple[np.ndarray, list]:
    """Returns (H×W index array, palette as list of RGB tuples)."""
    img = Image.open(path).convert("RGB")
    quant = img.quantize(colors=n_colors, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE)
    pal_flat = quant.getpalette()[: n_colors * 3]
    palette = [tuple(pal_flat[i:i+3]) for i in range(0, n_colors * 3, 3)]
    return np.array(quant, dtype=np.uint8), palette


def identify_background_indices(idx: np.ndarray, palette: list) -> set:
    """BG colors are dark gray (~rgb 30-50, low saturation). Identify by RGB."""
    bg = set()
    for i, (r, g, b) in enumerate(palette):
        # Low brightness + low saturation = background.
        max_c = max(r, g, b)
        min_c = min(r, g, b)
        sat = max_c - min_c
        brightness = (r + g + b) / 3
        if brightness < 60 and sat < 15:
            bg.add(i)
    return bg


def runs_in_line(line: np.ndarray, bg: set) -> list[int]:
    """Return run lengths of non-bg same-index pixels in a 1D index array."""
    runs = []
    if len(line) == 0:
        return runs
    cur_idx = line[0]
    cur_len = 1
    for i in range(1, len(line)):
        v = line[i]
        if v == cur_idx:
            cur_len += 1
        else:
            if cur_idx not in bg:
                runs.append(cur_len)
            cur_idx = v
            cur_len = 1
    if cur_idx not in bg:
        runs.append(cur_len)
    return runs


for name, path in [
    ("walk", "/mnt/user-data/uploads/14763.png"),
    ("sheet", "/mnt/user-data/uploads/14751.png"),
]:
    print(f"=== {name} ===")
    idx, palette = quantize_to_indices(Path(path), n_colors=32)
    bg = identify_background_indices(idx, palette)
    print(f"  background palette indices: {sorted(bg)}")
    print(f"  background RGB samples: {[palette[i] for i in sorted(bg)][:5]}")

    h, w = idx.shape
    all_runs = []
    for y in range(0, h, 1):  # every row
        all_runs.extend(runs_in_line(idx[y, :], bg))
    for x in range(0, w, 1):  # every column
        all_runs.extend(runs_in_line(idx[:, x], bg))

    counts = Counter(all_runs)
    print(f"  total non-bg runs: {len(all_runs)}")
    print(f"  run-length histogram (top 25 by freq):")
    sorted_by_freq = counts.most_common(25)
    for length, freq in sorted(sorted_by_freq, key=lambda x: x[0]):
        bar = "#" * min(60, freq // 50)
        print(f"    len={length:>3}: {freq:>6}  {bar}")
    print()

    # If pixel art is N×N upscaled, common run lengths will all be multiples of N.
    # Min non-1 run is the strongest signal, but be careful — len=1 can appear
    # from quantization edge effects. Look for the smallest len that has
    # high frequency.
    sig_runs = [length for length, freq in counts.items() if freq > 100 and length > 0]
    sig_runs.sort()
    print(f"  significant run lengths (freq > 100): {sig_runs[:30]}")
    if sig_runs:
        # GCD of top significant runs:
        top_for_gcd = sig_runs[:15]
        F = reduce(gcd, top_for_gcd)
        print(f"  GCD of top significant runs: {F}")
        # Also report the smallest "common" run length:
        print(f"  smallest significant run: {sig_runs[0]}")
    print()
