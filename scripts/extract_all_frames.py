#!/usr/bin/env python3
"""
Step 4 — extract every animation frame from both reference sheets.

Output: 4 idle + 4 aim + 8 walk + 4 shoot = 20 frames total.

  Sheet (14751.png, F=10):  idle (y 5-25), aim (y 28-50), shoot (y 76-98)
  Walk-only (14763.png, F=13):  8 walk frames (y 13-35)

For each frame:
  - Crop to tight bbox
  - BG mask via brightness+saturation
  - Group adjacent same-color pixels into horizontal runs
  - Anchor each frame at its bbox-bottom-x-center (ground contact)
  - Save runs as JSON
  - Save verification x10-upscaled PNG

Frame indexing convention:
  - y increases upward (rig convention, matches drawReferenceFrame)
  - x increases forward (facing direction)
  - anchor_x is in sprite-left coords; render code subtracts it so
    x=0 is the character's ground-contact point

Output goes to scripts/out/frames/<state>-<idx>.json + .png
"""

import json
from collections import Counter
from pathlib import Path

import numpy as np
from PIL import Image
from scipy import ndimage

OUT = Path("/home/claude/project-pace/scripts/out/frames")
OUT.mkdir(parents=True, exist_ok=True)


def load_rgb(p): return np.array(Image.open(p).convert("RGB"), dtype=np.uint8)


def downscale_mode(arr, F):
    """Mode-downsample by factor F: most common color in each F×F block."""
    h, w, _ = arr.shape
    H, W = (h // F) * F, (w // F) * F
    out = np.zeros((H // F, W // F, 3), dtype=np.uint8)
    for y in range(H // F):
        for x in range(W // F):
            block = arr[y*F:(y+1)*F, x*F:(x+1)*F].reshape(-1, 3)
            pixels = [tuple(p) for p in block]
            out[y, x] = Counter(pixels).most_common(1)[0][0]
    return out


def is_bg_mask(arr):
    """Boolean BG mask. Brightness < 65 AND saturation < 16 = BG."""
    r, g, b = arr[..., 0].astype(np.int16), arr[..., 1].astype(np.int16), arr[..., 2].astype(np.int16)
    brt = (r + g + b) / 3
    sat = np.maximum(np.maximum(r, g), b) - np.minimum(np.minimum(r, g), b)
    return (brt < 65) & (sat < 16)


def extract_frame(native, y0, y1, x0, x1):
    """
    Extract a single frame from a native-resolution sheet.

    Input: native (HxWx3 uint8), bbox y0..y1, x0..x1 (in sheet coords).
    Output dict:
      {
        "size": [w, h],
        "anchor_x": float — feet-mid X in sprite-left coords,
        "runs": [{"y": int, "x": int, "w": int, "c": "#hex"}, ...],
        "colors_used": [hex, ...],
      }
    Returns None if no sprite pixels in bbox.
    """
    crop = native[y0:y1, x0:x1, :]
    mask = ~is_bg_mask(crop)
    if mask.sum() < 5:
        return None

    ys, xs = np.where(mask)
    ty0, ty1 = int(ys.min()), int(ys.max()) + 1
    tx0, tx1 = int(xs.min()), int(xs.max()) + 1
    tight = crop[ty0:ty1, tx0:tx1, :]
    tight_mask = mask[ty0:ty1, tx0:tx1]
    ch, cw = tight.shape[0], tight.shape[1]

    # Anchor at the bbox-bottom-row X center (where the character meets the ground).
    bot_row_mask = tight_mask[-1]
    bot_xs = np.where(bot_row_mask)[0]
    if len(bot_xs) > 0:
        anchor_x = float(bot_xs.mean())
    else:
        anchor_x = cw / 2.0

    # Build runs. y=0 = BOTTOM row.
    runs = []
    for inv_y in range(ch):
        row_idx = ch - 1 - inv_y
        row = tight[row_idx]
        row_m = tight_mask[row_idx]
        x = 0
        while x < cw:
            if not row_m[x]:
                x += 1
                continue
            cur = tuple(int(v) for v in row[x])
            sx = x
            while x < cw and row_m[x] and tuple(int(v) for v in row[x]) == cur:
                x += 1
            runs.append({
                "y": inv_y,
                "x": sx,
                "w": x - sx,
                "c": "#" + "".join(f"{v:02x}" for v in cur),
            })

    return {
        "size": [cw, ch],
        "anchor_x": anchor_x,
        "runs": runs,
        "colors_used": sorted(set(r["c"] for r in runs)),
    }


def render_to_png(frame, scale=10):
    """Re-render runs to a PNG for visual verification."""
    cw, ch = frame["size"]
    img = np.zeros((ch, cw, 3), dtype=np.uint8)
    img[:] = (35, 35, 37)  # BG
    for r in frame["runs"]:
        # r.y is bot-up; convert to top-down for image array.
        img_y = ch - 1 - r["y"]
        c = r["c"]
        rgb_tuple = (int(c[1:3], 16), int(c[3:5], 16), int(c[5:7], 16))
        for dx in range(r["w"]):
            img[img_y, r["x"] + dx] = rgb_tuple
    return np.kron(img, np.ones((scale, scale, 1), dtype=np.uint8))


# ─────────────────────────────────────────────────────────
# Frame bounding boxes — determined from component analysis.
#
# Sheet (14751.png) at F=10:
#   - Each frame's X-bbox is ~21 px wide. Y depends on row.
#   - Idle row at y=5..27. Aim row at y=28..50. Walk row at y=53..76
#     (truncated, 6 frames). Shoot row at y=76..98.
#   - First-frame X for each row roughly 13..30, then +21 per frame.
#
# Walk-only (14763.png) at F=13:
#   - Single walk row at y=13..40. 8 frames at ~17 px spacing,
#     first starting at x=6.
# ─────────────────────────────────────────────────────────

FRAMES_SPEC = []

# Idle: 4 frames in the sheet
for i in range(4):
    FRAMES_SPEC.append({
        "state": "idle", "idx": i + 1,
        "source": "14751.png", "F": 10,
        "y0": 4, "y1": 27,
        "x0": 13 + i * 21, "x1": 13 + (i + 1) * 21,
    })

# Aim: 4 frames in the sheet
for i in range(4):
    FRAMES_SPEC.append({
        "state": "aim", "idx": i + 1,
        "source": "14751.png", "F": 10,
        "y0": 28, "y1": 51,
        "x0": 13 + i * 21, "x1": 13 + (i + 1) * 21,
    })

# Walk: 8 frames in the walk-only sheet at F=13
# Per-frame X ranges derived from component analysis (scripts/walk_F.py output):
# F1 x=7-13, F2 x=21-27, F3 x=35-42, F4 x=49-56,
# F5 x=64-70, F6 x=78-85, F7 x=92-100, F8 x=106-112
# Spacing ~14 px between frame starts. Use ±1 margin around each.
WALK_BBOXES = [
    (6, 15), (20, 29), (34, 43), (48, 57),
    (63, 72), (77, 86), (91, 101), (105, 114),
]
for i, (x0, x1) in enumerate(WALK_BBOXES):
    FRAMES_SPEC.append({
        "state": "walk", "idx": i + 1,
        "source": "14763.png", "F": 13,
        "y0": 17, "y1": 35,  # tight Y around the 16-row characters, avoids "WALK" label + digit labels
        "x0": x0, "x1": x1,
    })

# Shoot: 4 frames in the sheet
for i in range(4):
    FRAMES_SPEC.append({
        "state": "shoot", "idx": i + 1,
        "source": "14751.png", "F": 10,
        "y0": 76, "y1": 99,
        "x0": 13 + i * 21, "x1": 13 + (i + 1) * 21,
    })


# Load + downscale both sheets ONCE.
print("Loading + downscaling source sheets...")
sources = {}
for fname, F in [("14751.png", 10), ("14763.png", 13)]:
    arr = load_rgb(Path(f"/mnt/user-data/uploads/{fname}"))
    print(f"  {fname}: {arr.shape[1]}×{arr.shape[0]}, F={F}")
    native = downscale_mode(arr, F)
    sources[fname] = native
    print(f"    native: {native.shape[1]}×{native.shape[0]}")

# Extract every frame.
print()
print(f"Extracting {len(FRAMES_SPEC)} frames...")
all_frames = {}
for spec in FRAMES_SPEC:
    state = spec["state"]
    idx = spec["idx"]
    src = sources[spec["source"]]
    frame = extract_frame(src, spec["y0"], spec["y1"], spec["x0"], spec["x1"])
    if frame is None:
        print(f"  [{state}-{idx}] EMPTY — bbox {spec}")
        continue
    cw, ch = frame["size"]
    print(f"  [{state}-{idx}] {cw}×{ch}, {len(frame['runs'])} runs, anchor_x={frame['anchor_x']:.2f}")
    # Save JSON.
    with open(OUT / f"{state}-{idx}.json", "w") as f:
        json.dump({
            "state": state, "idx": idx,
            "source": spec["source"], "F": spec["F"],
            **frame,
        }, f, indent=2)
    # Save verification PNG.
    png_arr = render_to_png(frame, scale=10)
    Image.fromarray(png_arr).save(OUT / f"{state}-{idx}.png")
    all_frames[(state, idx)] = frame

# Summary stats.
print()
print("Summary:")
print(f"  total frames extracted: {len(all_frames)}")
all_colors = set()
for f in all_frames.values():
    for r in f["runs"]:
        all_colors.add(r["c"])
print(f"  unique colors across all frames: {len(all_colors)}")

# Group frames by state for the rig embedding.
by_state = {}
for (state, idx), frame in all_frames.items():
    by_state.setdefault(state, []).append((idx, frame))

# Output a combined JS-ready file.
print()
print("Writing combined ALL_FRAMES.js...")
with open(OUT / "all-frames.js", "w") as f:
    f.write("// Auto-generated from scripts/extract_all_frames.py\n")
    f.write("// All 20 anim frames extracted from references at native pixel resolution.\n\n")
    f.write("const ALL_FRAMES = {\n")
    for state in ["idle", "aim", "walk", "shoot"]:
        if state not in by_state:
            continue
        f.write(f"  {state}: [\n")
        for idx, frame in sorted(by_state[state]):
            cw, ch = frame["size"]
            f.write(f"    // {state} frame {idx}: {cw}×{ch}, {len(frame['runs'])} runs\n")
            f.write(f"    {{\n")
            f.write(f"      size: [{cw}, {ch}],\n")
            f.write(f"      anchorX: {frame['anchor_x']:.6f},\n")
            f.write(f"      runs: [\n")
            for r in frame["runs"]:
                f.write(f"        {{ y:{r['y']:>2}, x:{r['x']:>2}, w:{r['w']:>2}, c:\"{r['c']}\" }},\n")
            f.write(f"      ],\n")
            f.write(f"    }},\n")
        f.write(f"  ],\n")
    f.write("};\n")

print(f"Wrote {OUT}/all-frames.js")
