#!/usr/bin/env python3
"""
render-base.py — turn baked JSON from bake-base.mjs into PNGs.

Renders the trunk + bArm + fArm grids at multiple zoom levels and
produces:
  - <out>/trunk-1x.png        — native 9x22
  - <out>/trunk-16x.png       — 16× nearest-neighbor (inspection)
  - <out>/composite-16x.png   — bArm + trunk + fArm composited at
                                their rig REST positions, 16× zoom
  - <out>/parts-grid-16x.png  — each part on its own with a label
  - <out>/palette.png         — palette swatches

Usage:
  node scripts/sprite/bake-base.mjs > /tmp/base.json
  python3 scripts/sprite/render-base.py /tmp/base.json /tmp/out/
"""

import json
import os
import sys
from PIL import Image, ImageDraw, ImageFont

# Rig REST anchors (must match anatomy.js LM constants).
REST = {
    'hipMidX': 0, 'hipMidY': 5,
    'shoulderMidX': 0, 'shoulderMidY': 13,
    'headPivotX': 0, 'headPivotY': 14,
    'bShoulderX': -1.5, 'bShoulderY': 13,
    'fShoulderX':  1.5, 'fShoulderY': 13,
}

# Composite canvas size (world units). Generous padding around 22-tall sprite.
COMPOSITE_W = 16   # x from -8 to +8
COMPOSITE_H = 26   # y from -2 to +24
COMPOSITE_ANCHOR_X = 8   # x=0 maps to column 8
COMPOSITE_ANCHOR_Y_FROMBOTTOM = 2  # y=0 (ground) is at row (h - 2)


def hex_to_rgb(h):
    if not h or h == '':
        return None
    h = h.lstrip('#')
    return (int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16))


def render_grid_1x(grid_json, transparent_bg=True):
    """Render a single grid at 1× (native size) as PIL Image."""
    w, h = grid_json['width'], grid_json['height']
    bg = (24, 24, 32, 255) if not transparent_bg else (0, 0, 0, 0)
    img = Image.new('RGBA', (w, h), bg)
    for px in grid_json['pixels']:
        rgb = hex_to_rgb(px['c'])
        if rgb is None:
            continue
        img.putpixel((px['col'], px['row']), rgb + (255,))
    return img


def upscale(img, factor):
    return img.resize((img.width * factor, img.height * factor), Image.NEAREST)


def render_composite(parts, zoom=16, draw_skeleton=False, draw_grid=False):
    """Render the rig-baked PARTS at their REST joint positions.
    Matches exactly what drawRiggedPart in the rig will produce."""
    Wpx = COMPOSITE_W * zoom
    Hpx = COMPOSITE_H * zoom
    img = Image.new('RGBA', (Wpx, Hpx), (24, 24, 32, 255))

    if draw_grid:
        d = ImageDraw.Draw(img)
        for x in range(0, Wpx + 1, zoom):
            d.line([(x, 0), (x, Hpx)], fill=(40, 40, 48, 255))
        for y in range(0, Hpx + 1, zoom):
            d.line([(0, y), (Wpx, y)], fill=(40, 40, 48, 255))

    def world_to_block(wx, wy):
        col_left = int((COMPOSITE_ANCHOR_X + wx) * zoom)
        row_top = int((COMPOSITE_H - COMPOSITE_ANCHOR_Y_FROMBOTTOM - wy - 1) * zoom)
        return col_left, row_top

    JX = {'hipMid': 0, 'shoulderMid': 0, 'headPivot': 0,
          'bShoulder': -1.5, 'fShoulder': 1.5}
    JY = {'hipMid': REST['hipMidY'], 'shoulderMid': REST['shoulderMidY'],
          'headPivot': REST['headPivotY'],
          'bShoulder': REST['bShoulderY'], 'fShoulder': REST['fShoulderY']}

    def paint_part(part_name):
        p = parts[part_name]
        jx = JX[p['attachJoint']]
        jy = JY[p['attachJoint']]
        for r in p['runs']:
            rgb = hex_to_rgb(r['c'])
            if rgb is None:
                continue
            world_x = jx + r['x']
            world_y = jy + r['y']
            col_left, row_top = world_to_block(world_x, world_y)
            for dy in range(zoom):
                for dx in range(zoom):
                    px_col = col_left + dx
                    px_row = row_top + dy
                    if 0 <= px_col < Wpx and 0 <= px_row < Hpx:
                        img.putpixel((px_col, px_row), rgb + (255,))

    # Z-order back-to-front: legs, torso, bArm, head, fArm
    # (matches crew-rig-prototype.html drawRiggedIdle order).
    for name in ('legs', 'torso', 'bArm', 'head', 'fArm'):
        if name in parts:
            paint_part(name)

    if draw_skeleton:
        d = ImageDraw.Draw(img)
        gy = (COMPOSITE_H - COMPOSITE_ANCHOR_Y_FROMBOTTOM) * zoom
        d.line([(0, gy), (Wpx, gy)], fill=(80, 80, 90, 255), width=1)

    return img


def render_palette_swatches(palette, label_height=14):
    """Make a swatch image of the palette."""
    swatch = 24
    rows = [
        ('skin',  palette['skin'],  ['deep', 'shadow', 'midShadow', 'base', 'light', 'rim']),
        ('eye',   list(palette['eye'].values()),
                  list(palette['eye'].keys())),
        ('mouth', list(palette['mouth'].values()),
                  list(palette['mouth'].keys())),
        ('brief', palette['brief'], ['deep', 'shadow', 'midShadow', 'base', 'light', 'rim']),
        ('brow',  [palette['brow']], ['brow']),
    ]
    max_cols = max(len(r[1]) for r in rows)
    W = max_cols * swatch + 80
    H = len(rows) * (swatch + label_height) + 10
    img = Image.new('RGBA', (W, H), (24, 24, 32, 255))
    d = ImageDraw.Draw(img)
    try:
        font = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf', 9)
    except Exception:
        font = ImageFont.load_default()

    y = 5
    for (name, colors, labels) in rows:
        d.text((5, y + 6), name, fill=(180, 180, 200, 255), font=font)
        x = 75
        for i, c in enumerate(colors):
            rgb = hex_to_rgb(c)
            if rgb is None:
                continue
            d.rectangle([x, y, x + swatch - 2, y + swatch - 2], fill=rgb + (255,))
            if i < len(labels):
                d.text((x + 1, y + swatch), labels[i][:6], fill=(140, 140, 160, 255), font=font)
            x += swatch
        y += swatch + label_height
    return img


def main():
    if len(sys.argv) < 3:
        print('usage: render-base.py <baked.json> <out_dir>', file=sys.stderr)
        sys.exit(1)
    in_path = sys.argv[1]
    out_dir = sys.argv[2]
    os.makedirs(out_dir, exist_ok=True)

    with open(in_path) as f:
        baked = json.load(f)

    grids = baked['grids']
    parts = baked['parts']
    palette = baked['palette']

    # Per-grid 1× and 16×
    for name in ('trunk', 'bArm', 'fArm'):
        g = render_grid_1x(grids[name])
        g.save(os.path.join(out_dir, f'{name}-1x.png'))
        upscale(g, 16).save(os.path.join(out_dir, f'{name}-16x.png'))

    # Composite (no grid lines)
    comp = render_composite(parts, zoom=16, draw_skeleton=True)
    comp.save(os.path.join(out_dir, 'composite-16x.png'))

    # Composite with grid lines for inspection
    comp_g = render_composite(parts, zoom=16, draw_skeleton=True, draw_grid=True)
    comp_g.save(os.path.join(out_dir, 'composite-grid-16x.png'))

    # 32× for super-close inspection
    comp_big = render_composite(parts, zoom=32, draw_skeleton=True)
    comp_big.save(os.path.join(out_dir, 'composite-32x.png'))

    # Palette swatches
    sw = render_palette_swatches(palette)
    sw.save(os.path.join(out_dir, 'palette.png'))

    print(f'rendered to {out_dir}', file=sys.stderr)


if __name__ == '__main__':
    main()
