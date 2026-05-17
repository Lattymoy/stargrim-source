#!/usr/bin/env python3
"""
Step 2 — clean palette extraction.

Earlier quantization wasted slots on background gradient noise. Solution:
mask BG first, quantize ONLY sprite pixels.

Pipeline:
  1. Load both sheets at their native F (sheet F=10, walk F=13).
  2. Build BG masks via brightness+saturation thresholds.
  3. Extract non-BG pixels from both sheets, concat.
  4. K-means cluster into K=12 colors (skin/hair/shirt/pants/boot/gun
     base+shadow tones plus eye-white + eye-dark + muzzle flash).
  5. Categorize each cluster by RGB heuristics.
  6. Output palette as a Python/JS data structure.
"""

import json
from collections import Counter
from pathlib import Path

import numpy as np
from PIL import Image
from sklearn.cluster import KMeans

OUT = Path("/home/claude/project-pace/scripts/out")
OUT.mkdir(exist_ok=True)


def load_rgb(p: Path) -> np.ndarray:
    return np.array(Image.open(p).convert("RGB"), dtype=np.uint8)


def downscale_blockmean(arr: np.ndarray, F: int) -> np.ndarray:
    h, w, _ = arr.shape
    H, W = (h // F) * F, (w // F) * F
    return arr[:H, :W].reshape(H // F, F, W // F, F, 3).astype(np.float32).mean(axis=(1, 3)).round().astype(np.uint8)


def is_bg(arr: np.ndarray) -> np.ndarray:
    r = arr[..., 0].astype(np.int16)
    g = arr[..., 1].astype(np.int16)
    b = arr[..., 2].astype(np.int16)
    brt = (r + g + b) / 3
    sat = np.maximum(np.maximum(r, g), b) - np.minimum(np.minimum(r, g), b)
    return (brt < 65) & (sat < 16)


def categorize(rgb: tuple) -> str:
    """Heuristic category for a palette color."""
    r, g, b = rgb
    brightness = (r + g + b) / 3
    mx = max(r, g, b)
    mn = min(r, g, b)
    sat = mx - mn
    # Dominant channel
    if r >= g and r >= b:
        dom = "R"
    elif b >= r and b >= g:
        dom = "B"
    else:
        dom = "G"

    if brightness > 220 and sat < 30:
        return "eye-white"
    if brightness < 30:
        return "eye-dark / outline"
    if dom == "B" and b > r + 20 and b > 60:
        return "shirt" if brightness > 60 else "shirt-shadow"
    if dom == "R" and r > 180 and g > 130 and b > 90 and b < r:
        return "skin-hi" if brightness > 200 else "skin"
    if dom == "R" and r > 130 and g < r - 20 and b < g and brightness < 120 and brightness > 60:
        return "hair" if brightness > 80 else "hair-shadow"
    if dom == "R" and 60 < brightness < 100 and r > g > b:
        return "pants" if brightness > 75 else "pants-shadow"
    if brightness < 60 and r > g and r > b and r < 100:
        return "boots / dark"
    if abs(r - g) < 15 and abs(g - b) < 15 and 80 < brightness < 180:
        return "gun"
    if r > 200 and g > 130 and b < 100:
        return "muzzle-flash"
    return f"unknown ({dom}, brt={brightness:.0f}, sat={sat})"


# Load both sheets, downscale.
sheet = downscale_blockmean(load_rgb(Path("/mnt/user-data/uploads/14751.png")), 10)
walk = downscale_blockmean(load_rgb(Path("/mnt/user-data/uploads/14763.png")), 13)

print(f"sheet native: {sheet.shape}")
print(f"walk native: {walk.shape}")

# Mask BG, get sprite pixels.
sprite_pixels = []
for arr, name in [(sheet, "sheet"), (walk, "walk")]:
    mask = ~is_bg(arr)
    px = arr[mask].reshape(-1, 3)
    print(f"{name}: {px.shape[0]} sprite pixels")
    sprite_pixels.append(px)

all_px = np.vstack(sprite_pixels)
print(f"total sprite pixels: {all_px.shape[0]}")

# Cluster.
print()
print("k-means clustering at K=12...")
km = KMeans(n_clusters=12, random_state=42, n_init=10)
km.fit(all_px)
centers = np.array(km.cluster_centers_, dtype=np.uint8)

# Sort by category then brightness for readability.
results = []
for c in centers:
    hex_c = "#" + "".join(f"{v:02x}" for v in c)
    cat = categorize(tuple(int(x) for x in c))
    brt = (int(c[0]) + int(c[1]) + int(c[2])) / 3
    results.append({"rgb": [int(x) for x in c], "hex": hex_c, "brightness": brt, "category": cat})

results.sort(key=lambda r: (r["category"], r["brightness"]))
print()
print("Extracted palette (sorted by category):")
print(f"  {'hex':>8}  {'rgb':>16}  {'brt':>4}  category")
for r in results:
    print(f"  {r['hex']}  rgb({r['rgb'][0]:>3},{r['rgb'][1]:>3},{r['rgb'][2]:>3})  {r['brightness']:>4.0f}  {r['category']}")

# Save findings.
with open(OUT / "step2-palette.json", "w") as f:
    json.dump(results, f, indent=2)

# Also try K=16 to see if we get cleaner categorization.
print()
print("Re-running at K=16 to capture any missed tones...")
km16 = KMeans(n_clusters=16, random_state=42, n_init=10)
km16.fit(all_px)
centers16 = np.array(km16.cluster_centers_, dtype=np.uint8)
results16 = []
for c in centers16:
    hex_c = "#" + "".join(f"{v:02x}" for v in c)
    cat = categorize(tuple(int(x) for x in c))
    brt = (int(c[0]) + int(c[1]) + int(c[2])) / 3
    results16.append({"rgb": [int(x) for x in c], "hex": hex_c, "brightness": brt, "category": cat})
results16.sort(key=lambda r: (r["category"], r["brightness"]))
print(f"  {'hex':>8}  {'rgb':>16}  {'brt':>4}  category")
for r in results16:
    print(f"  {r['hex']}  rgb({r['rgb'][0]:>3},{r['rgb'][1]:>3},{r['rgb'][2]:>3})  {r['brightness']:>4.0f}  {r['category']}")

with open(OUT / "step2-palette-K16.json", "w") as f:
    json.dump(results16, f, indent=2)
