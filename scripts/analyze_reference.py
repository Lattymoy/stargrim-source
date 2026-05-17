#!/usr/bin/env python3
"""
Project Pace — reference sprite sheet analysis.

Loads the locked-in reference PNGs (uploads 14751.png + 14763.png),
derives:
  - Native pixel-art resolution (the upscale factor used in the upload)
  - Background color
  - Exact palette (every unique sprite color)
  - Per-row, per-frame character bounding boxes
  - Per-frame downscaled pixel grids

Outputs structured JSON to ref-analysis.json and also dumps a re-rendered
PNG (ref-reconstruct.png) so we can byte-verify the extraction.

Methodology rationale:
  Pixel art uploads are usually 1× sprites rendered at NxN per pixel.
  N can be detected by finding the smallest horizontal/vertical run of
  identical non-background color: any 1-pixel-wide native feature (eye,
  brow, weapon detail) becomes an NxN block, so the min-run is N.

  Once N is known, every (N*N) block in the upload corresponds to one
  native pixel. We sample the block center to recover the native grid.
"""

import json
import sys
from collections import Counter
from pathlib import Path

import numpy as np
from PIL import Image

REF_SHEET = Path("/mnt/user-data/uploads/14751.png")
REF_WALK = Path("/mnt/user-data/uploads/14763.png")
OUT_DIR = Path("/home/claude/project-pace/scripts/out")
OUT_DIR.mkdir(exist_ok=True)


def load_rgb(path: Path) -> np.ndarray:
    """Load a PNG and return an H×W×3 uint8 array. Drops alpha if present."""
    img = Image.open(path).convert("RGB")
    return np.array(img, dtype=np.uint8)


def detect_background_color(arr: np.ndarray) -> tuple:
    """Most common color across the whole image — almost certainly the BG."""
    flat = arr.reshape(-1, 3)
    counts = Counter(map(tuple, flat))
    bg, n = counts.most_common(1)[0]
    pct = 100.0 * n / flat.shape[0]
    print(f"  background candidate: rgb{bg} ({pct:.1f}% of image)")
    return bg


def find_run_lengths(row_or_col: np.ndarray, bg: tuple) -> list[int]:
    """Return run lengths of non-bg color along a 1D sequence of RGB tuples."""
    bg_arr = np.array(bg, dtype=np.uint8)
    is_bg = np.all(row_or_col == bg_arr, axis=-1)
    runs = []
    cur = 0
    cur_color = None
    for i, isbg in enumerate(is_bg):
        if isbg:
            if cur > 0 and cur_color is not None:
                runs.append(cur)
            cur = 0
            cur_color = None
        else:
            pix = tuple(row_or_col[i])
            if pix == cur_color:
                cur += 1
            else:
                if cur > 0 and cur_color is not None:
                    runs.append(cur)
                cur = 1
                cur_color = pix
    if cur > 0 and cur_color is not None:
        runs.append(cur)
    return runs


def detect_upscale_factor(arr: np.ndarray, bg: tuple) -> int:
    """
    Find the upscale factor by sampling many rows and columns and taking
    the GCD of all non-trivial run lengths. The min-run is more brittle
    (could be 1 if the image has anti-aliasing artifacts), so GCD is safer.
    """
    h, w, _ = arr.shape
    all_runs = []
    # Sample every 4th row and column to avoid checking everything.
    for y in range(0, h, 4):
        all_runs.extend(find_run_lengths(arr[y, :, :], bg))
    for x in range(0, w, 4):
        all_runs.extend(find_run_lengths(arr[:, x, :], bg))

    # Filter to small-ish runs (large runs = backgrounds within character).
    # Most useful are runs in [1, 64]. Filter by histogram.
    if not all_runs:
        return 1

    counts = Counter(all_runs)
    print(f"  total non-bg runs sampled: {len(all_runs)}")
    print(f"  top 10 run lengths by frequency:")
    for length, freq in sorted(counts.items())[:20]:
        print(f"    len={length}: {freq} occurrences")

    # The upscale factor must divide every observed run length.
    # GCD across the most common runs (top 20) is robust to outliers.
    from math import gcd
    from functools import reduce
    top_runs = [length for length, _ in counts.most_common(20)]
    factor = reduce(gcd, top_runs)
    return factor


def downscale(arr: np.ndarray, factor: int) -> np.ndarray:
    """Sample the top-left of each factor×factor block. Pixel art is
    constant within each block, so any sample works; top-left is cheapest."""
    return arr[::factor, ::factor, :].copy()


def extract_palette(arr: np.ndarray, bg: tuple) -> list[tuple]:
    """List of unique non-bg colors in encounter order (deterministic)."""
    seen = []
    seen_set = set()
    h, w, _ = arr.shape
    for y in range(h):
        for x in range(w):
            pix = tuple(arr[y, x])
            if pix == bg:
                continue
            if pix in seen_set:
                continue
            seen.append(pix)
            seen_set.add(pix)
    return seen


def main():
    print("=" * 70)
    print("STEP 1.A — full sheet: /mnt/user-data/uploads/14751.png")
    print("=" * 70)
    sheet = load_rgb(REF_SHEET)
    print(f"  image size: {sheet.shape[1]} × {sheet.shape[0]} px")
    bg_sheet = detect_background_color(sheet)
    factor_sheet = detect_upscale_factor(sheet, bg_sheet)
    print(f"  → detected upscale factor: {factor_sheet}")

    print()
    print("=" * 70)
    print("STEP 1.B — walk-only sheet: /mnt/user-data/uploads/14763.png")
    print("=" * 70)
    walk = load_rgb(REF_WALK)
    print(f"  image size: {walk.shape[1]} × {walk.shape[0]} px")
    bg_walk = detect_background_color(walk)
    factor_walk = detect_upscale_factor(walk, bg_walk)
    print(f"  → detected upscale factor: {factor_walk}")

    # Cross-verify: both sheets should report the same factor and bg.
    print()
    print("=" * 70)
    print("CROSS-VERIFY")
    print("=" * 70)
    print(f"  sheet factor: {factor_sheet}, walk factor: {factor_walk} "
          f"→ {'MATCH' if factor_sheet == factor_walk else 'MISMATCH'}")
    print(f"  sheet bg: {bg_sheet}, walk bg: {bg_walk} "
          f"→ {'MATCH' if bg_sheet == bg_walk else 'MISMATCH'}")

    # Downscale both for inspection.
    factor = factor_sheet
    print()
    print(f"  downscaling at factor {factor}…")
    sheet_native = downscale(sheet, factor)
    walk_native = downscale(walk, factor)
    print(f"  native sheet size: {sheet_native.shape[1]} × {sheet_native.shape[0]} px")
    print(f"  native walk size:  {walk_native.shape[1]} × {walk_native.shape[0]} px")

    # Extract palette from native-res versions.
    print()
    print("  extracting palette from native sheet…")
    palette = extract_palette(sheet_native, bg_sheet)
    print(f"  → {len(palette)} unique sprite colors")
    for i, c in enumerate(palette):
        hex_c = "#" + "".join(f"{v:02x}" for v in c)
        print(f"    [{i:2d}] rgb{c}  {hex_c}")

    # Save downscaled images for verification.
    Image.fromarray(sheet_native).save(OUT_DIR / "sheet-native.png")
    Image.fromarray(walk_native).save(OUT_DIR / "walk-native.png")
    print()
    print(f"  saved native-res sheets to {OUT_DIR}/")

    # Dump findings.
    findings = {
        "sheet_image": str(REF_SHEET),
        "walk_image": str(REF_WALK),
        "sheet_upload_size": [int(sheet.shape[1]), int(sheet.shape[0])],
        "walk_upload_size": [int(walk.shape[1]), int(walk.shape[0])],
        "upscale_factor": int(factor),
        "background_rgb": list(bg_sheet),
        "sheet_native_size": [int(sheet_native.shape[1]), int(sheet_native.shape[0])],
        "walk_native_size": [int(walk_native.shape[1]), int(walk_native.shape[0])],
        "palette_rgb": [list(c) for c in palette],
        "palette_hex": ["#" + "".join(f"{v:02x}" for v in c) for c in palette],
    }
    with open(OUT_DIR / "step1-analysis.json", "w") as f:
        json.dump(findings, f, indent=2)
    print(f"  wrote {OUT_DIR}/step1-analysis.json")


if __name__ == "__main__":
    main()
