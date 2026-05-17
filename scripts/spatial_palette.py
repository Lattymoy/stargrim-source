#!/usr/bin/env python3
"""
Step 2b — spatial palette disambiguation.

K-means gave us 12 colors but categorizing by RGB alone is ambiguous
(skin-shadow and hair-light overlap). Solve by looking at WHERE each
color appears within the sprite.

For each color in the palette, find its centroid Y position within
the character sprite. Top-of-sprite Y = hair zone, bottom-of-sprite
Y = boots, middle = body/face.

Use the IDLE row of the sheet (cleanest, no walk-leg ambiguity).
"""

import json
from collections import defaultdict
from pathlib import Path

import numpy as np
from PIL import Image
from scipy import ndimage
from sklearn.cluster import KMeans

OUT = Path("/home/claude/project-pace/scripts/out")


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


sheet = downscale_blockmean(load_rgb(Path("/mnt/user-data/uploads/14751.png")), 10)

# Crop to just the idle row (y=5..27 from earlier component analysis).
idle_band = sheet[5:28, :, :]
print(f"idle band: {idle_band.shape}")

# Mask BG, get sprite pixels with their Y coords.
mask = ~is_bg(idle_band)
ys, xs = np.where(mask)
pix = idle_band[mask]
print(f"sprite pixels in idle band: {pix.shape[0]}")

# Find sprite y-extents. Top y vs bottom y.
y_min = ys.min()
y_max = ys.max()
print(f"sprite y range: {y_min}..{y_max} (height = {y_max - y_min + 1})")

# Cluster pixels.
K = 16
km = KMeans(n_clusters=K, random_state=42, n_init=10)
labels = km.fit_predict(pix)
centers = np.array(km.cluster_centers_, dtype=np.uint8)

# For each cluster: count pixels, centroid Y (normalized 0..1: 0=top of head, 1=bottom of foot).
clusters = []
for cid in range(K):
    in_cluster = labels == cid
    n = in_cluster.sum()
    if n < 3:
        continue
    avg_y = ys[in_cluster].mean()
    norm_y = (avg_y - y_min) / (y_max - y_min)  # 0=top, 1=bottom
    c = centers[cid]
    clusters.append({
        "id": int(cid),
        "rgb": [int(x) for x in c],
        "hex": "#" + "".join(f"{v:02x}" for v in c),
        "pixel_count": int(n),
        "norm_y": float(norm_y),
        "brightness": float((int(c[0]) + int(c[1]) + int(c[2])) / 3),
    })

# Sort by norm_y (top to bottom).
clusters.sort(key=lambda c: c["norm_y"])
print()
print("Palette colors by sprite Y position (top → bottom):")
print(f"  {'hex':>8}  {'rgb':>16}  {'n':>4}  {'y':>5}  zone")
for c in clusters:
    y = c["norm_y"]
    if y < 0.15:
        zone = "HAIR (top)"
    elif y < 0.30:
        zone = "HAIR/HEAD"
    elif y < 0.45:
        zone = "FACE/HEAD"
    elif y < 0.65:
        zone = "SHIRT/TORSO"
    elif y < 0.85:
        zone = "PANTS"
    else:
        zone = "BOOTS (bot)"
    print(f"  {c['hex']}  rgb({c['rgb'][0]:>3},{c['rgb'][1]:>3},{c['rgb'][2]:>3})  {c['pixel_count']:>4}  {y:>5.2f}  {zone}")

with open(OUT / "step2b-spatial-palette.json", "w") as f:
    json.dump(clusters, f, indent=2)
