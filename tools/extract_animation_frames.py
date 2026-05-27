#!/usr/bin/env python3
"""
Extract pixel-grid data from the weapon-grip-and-melee reference sheet.

The sheet is at reference-sheets/weapon-grip-and-melee.png — a 1535x1024
image containing two rows of animation frames:

  Row 1 (weapon-hold transition): 7 frames
    01 idle, 02 prepare, 03 reach, 04 grip-1H, 05 grip-2H,
    06 settle-1H, 07 settle-2H

  Row 2 (melee swing): 8 frames
    01 idle, 02 wind-up, 03 raise, 04 swing-down, 05 follow-through,
    06 recover, 07 return, 08 idle

Each frame contains a character at the same scale as IDLE_PARTS (7 source
pixels wide × 22 source pixels tall — matches idle's geometry exactly).

Extraction strategy: sample the center of each source pixel cell from
the rendered sheet (each cell is ~8 screen pixels wide × ~9 tall). Run
this script to produce extracted pixel grids for every frame, written
to reference-sheets/extracted/{anim}/{frame}.png for inspection plus
{anim}.json with the raw 7x22 RGB array for each frame.

The JSON can then be diffed against idle's pixel grid to isolate the
per-frame ARM pixels (the only thing changing in weapon-hold) — feeding
the procedural composition the same way WALK_FRAME_PARTS feeds the walk.
"""
import json
from pathlib import Path
from PIL import Image
import numpy as np

SHEET = Path('reference-sheets/weapon-grip-and-melee.png')
OUT_DIR = Path('reference-sheets/extracted')

# Source pixel grid dimensions — matches idle's resolution
SRC_W, SRC_H = 7, 22

# Frame x-bounds discovered from the sheet via brightness detection.
# Y-bounds: both rows have characters at the same Y range within their band.
WEAPON_HOLD_FRAMES = {
    '01_idle':       (105, 217, 163, 411),
    '02_prepare':    (318, 217, 377, 411),
    '03_reach':      (531, 217, 589, 411),
    '04_grip_1h':    (745, 217, 802, 411),
    '05_grip_2h':    (950, 217, 1009, 411),
    '06_settle_1h':  (1161, 217, 1220, 411),
    '07_settle_2h':  (1368, 217, 1427, 411),
}

# Melee row — y range different. Detect on demand below.
MELEE_BAND_Y = (685, 920)


def detect_frames(arr, band_y0, band_y1, n_expected, min_w=30):
    """Find frame x-bounds in a horizontal band by char-pixel brightness."""
    band = arr[band_y0:band_y1, :, :3]
    bright_col_mean = band.max(axis=2).mean(axis=0)
    char_thresh = 70
    in_region = False
    start = 0
    regions = []
    for x in range(len(bright_col_mean)):
        if bright_col_mean[x] > char_thresh and not in_region:
            start = x
            in_region = True
        elif bright_col_mean[x] <= char_thresh and in_region:
            if x - start > min_w:
                regions.append((start, x))
            in_region = False
    if in_region and len(bright_col_mean) - start > min_w:
        regions.append((start, len(bright_col_mean)))
    return regions[:n_expected]


def extract_grid(frame_img, src_w, src_h):
    """Sample center of each source cell to build src_w × src_h RGB grid."""
    arr = np.array(frame_img)
    H, W = arr.shape[:2]
    grid = []
    for sy in range(src_h):
        row = []
        for sx in range(src_w):
            px = int((sx + 0.5) * W / src_w)
            py = int((sy + 0.5) * H / src_h)
            r, g, b = arr[py, px, :3]
            row.append([int(r), int(g), int(b)])
        grid.append(row)
    return grid


def save_grid_preview(grid, path, zoom=12):
    src_h, src_w = len(grid), len(grid[0])
    im = Image.new('RGB', (src_w, src_h))
    for y in range(src_h):
        for x in range(src_w):
            im.putpixel((x, y), tuple(grid[y][x]))
    im.resize((src_w * zoom, src_h * zoom), Image.NEAREST).save(path)


def main():
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    im = Image.open(SHEET)
    arr = np.array(im)

    # Weapon hold — frame bounds known
    (OUT_DIR / 'weapon_hold').mkdir(exist_ok=True)
    weapon_data = {}
    for name, (x0, y0, x1, y1) in WEAPON_HOLD_FRAMES.items():
        frame = im.crop((x0, y0, x1, y1))
        grid = extract_grid(frame, SRC_W, SRC_H)
        weapon_data[name] = grid
        save_grid_preview(grid, OUT_DIR / 'weapon_hold' / f'{name}.png')
    (OUT_DIR / 'weapon_hold.json').write_text(json.dumps(weapon_data, indent=1))
    print(f"Wrote {len(weapon_data)} weapon-hold frames")

    # Melee — auto-detect frame x bounds
    (OUT_DIR / 'melee').mkdir(exist_ok=True)
    melee_regions = detect_frames(arr, *MELEE_BAND_Y, n_expected=8)
    print(f"Detected {len(melee_regions)} melee frames")
    melee_names = [
        '01_idle', '02_wind_up', '03_raise', '04_swing_down',
        '05_follow_through', '06_recover', '07_return', '08_idle',
    ]
    melee_data = {}
    for name, (x0, x1) in zip(melee_names, melee_regions):
        frame = im.crop((x0, MELEE_BAND_Y[0], x1, MELEE_BAND_Y[1]))
        grid = extract_grid(frame, SRC_W, SRC_H)
        melee_data[name] = grid
        save_grid_preview(grid, OUT_DIR / 'melee' / f'{name}.png')
    (OUT_DIR / 'melee.json').write_text(json.dumps(melee_data, indent=1))
    print(f"Wrote {len(melee_data)} melee frames")

    # Emit JS run-array source (paste-into-prototype format)
    (OUT_DIR / 'weapon_hold_frames.js').write_text(
        emit_js_runs('WEAPON_HOLD_FRAMES', weapon_data))
    (OUT_DIR / 'melee_frames.js').write_text(
        emit_js_runs('MELEE_SWING_FRAMES', melee_data))
    print("Wrote JS run-array sources")


def emit_js_runs(const_name, frames_dict):
    """Convert {frame_name: 7x22 RGB grid} → JS constant of frame objects
       compatible with drawWalkFramePart.

       Run format: {y, x, w:1, c} where y/x are local frame coords (bottom-up).
       Background pixels (sheet dark) are dropped.
       Frame size: [SRC_W, SRC_H] = [7, 22]. anchorX = SRC_W / 2 = 3.5.

       y conversion: json_y (top-down 0..21) → world y = (SRC_H - 1) - json_y.
       So json_y=0 (top of head) → world y=21
          json_y=21 (foot)         → world y=0
    """
    BG_THRESHOLD = 28  # any channel below this on all 3 = background
    lines = [f"const {const_name} = [", ]
    for fname, grid in frames_dict.items():
        runs = []
        for jy in range(SRC_H):
            for jx in range(SRC_W):
                r, g, b = grid[jy][jx]
                # Background skip
                if r < BG_THRESHOLD and g < BG_THRESHOLD and b < BG_THRESHOLD:
                    continue
                world_y = (SRC_H - 1) - jy
                world_x = jx
                hex_col = f"#{r:02x}{g:02x}{b:02x}"
                runs.append(f"{{y:{world_y},x:{world_x},w:1,c:\"{hex_col}\"}}")
        runs_str = ", ".join(runs)
        lines.append(f"  // === {fname} ===")
        lines.append(f"  {{ anchorX: 3.5, size: [{SRC_W}, {SRC_H}],")
        lines.append(f"    body: [{runs_str}] }},")
    lines.append("];")
    return "\n".join(lines) + "\n"


if __name__ == '__main__':
    main()
