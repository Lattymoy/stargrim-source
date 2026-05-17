#!/usr/bin/env python3
"""
Step 1b — robust upscale-factor detection.

The reference upload has subtle color noise / anti-aliasing (we found
34k+ unique colors). Run-length detection fails on this.

Fitting approach instead: pixel art upscaled by factor F renders each
native pixel as an F×F block of identical color. If we downscale by F
(taking each F×F block's mean) and then re-upscale by F (nearest), the
result should be byte-close to the original IF F is correct, and
visibly wrong if F is off.

Tries F ∈ {2..16}, picks the F that minimizes mean reconstruction error.
"""

import sys
from pathlib import Path

import numpy as np
from PIL import Image

REF = Path("/mnt/user-data/uploads/14763.png")  # walk-only — fewer frames, easier


def load_rgb(path: Path) -> np.ndarray:
    return np.array(Image.open(path).convert("RGB"), dtype=np.uint8)


def fit_factor(arr: np.ndarray, F: int) -> tuple[float, np.ndarray]:
    """
    Downscale by F via block-mean, re-upscale by F via nearest, return
    (mean per-channel L1 error, reconstructed image).
    """
    h, w, _ = arr.shape
    # Crop to multiple of F.
    H = (h // F) * F
    W = (w // F) * F
    cropped = arr[:H, :W, :]
    # Reshape into (H/F, F, W/F, F, 3), take mean over the F×F blocks.
    blocks = cropped.reshape(H // F, F, W // F, F, 3).astype(np.float32)
    native = blocks.mean(axis=(1, 3))
    # Re-upscale via repeat.
    upscaled = np.kron(native.astype(np.uint8), np.ones((F, F, 1), dtype=np.uint8))
    upscaled = upscaled[:H, :W, :]
    err = np.abs(cropped.astype(np.int16) - upscaled.astype(np.int16))
    return float(err.mean()), upscaled


def main():
    arr = load_rgb(REF)
    print(f"image: {arr.shape[1]}×{arr.shape[0]}")
    print()
    print(f"{'F':>3} | {'native size':>14} | {'mean L1 err':>12}")
    print("-" * 40)
    results = []
    for F in range(2, 17):
        h, w, _ = arr.shape
        nat_w, nat_h = w // F, h // F
        err, _ = fit_factor(arr, F)
        print(f"{F:>3} | {nat_w:>5}×{nat_h:<6} | {err:>12.3f}")
        results.append((F, err))

    # Best (lowest err) factor. Ties broken by largest F (more pessimistic).
    results.sort(key=lambda x: (x[1], -x[0]))
    best_F, best_err = results[0]
    print()
    print(f"→ best fit: F={best_F}, mean L1 err = {best_err:.3f}")

    # Also report the "knee" — the largest F where err is still close to best.
    threshold = best_err + 1.5
    candidates = [f for f, e in results if e <= threshold]
    print(f"→ within {threshold:.2f} of best: {sorted(candidates)}")


if __name__ == "__main__":
    main()
