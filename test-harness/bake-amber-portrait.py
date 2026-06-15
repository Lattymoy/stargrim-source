#!/usr/bin/env python3
"""Bake a generated portrait into a console-ready amber CRT portrait.

Input: a generated head-and-shoulders portrait (the halftone "black on white"
style, or any portrait) — flat white background OR transparent.
Output: an RGBA PNG, amber phosphor (amberB = 255,213,132) on transparent, with
the dark tones falling to alpha so it blends into the ship panel's amber console.
The matte is pulled from the *underlying tone* (blurred), so the silhouette is a
clean curve instead of a stippled, dot-following edge.

Usage:
  python3 test-harness/bake-amber-portrait.py <in.png> [<in2.png> ...] -o prototypes/portrait-amber
Requires: pillow, scipy, numpy.
"""
import sys, os
from PIL import Image, ImageFilter
import numpy as np
from scipy import ndimage

AMBERB = np.array([255, 213, 132], np.uint8)  # ship-panel.js amberB phosphor


def bake(path):
    im = Image.open(path)
    has_alpha = im.mode in ('RGBA', 'LA') or (im.mode == 'P' and 'transparency' in im.info)
    rgba = im.convert('RGBA')
    W, H = rgba.size
    s = min(W, H)
    rgba = rgba.crop(((W - s) // 2, (H - s) // 2, (W + s) // 2, (H + s) // 2))  # center square
    g = np.asarray(rgba.convert('L'), np.float32) / 255.0

    if has_alpha:
        matte = np.asarray(rgba.split()[3], np.float32) / 255.0
    else:
        # tone-based matte: blur to kill the halftone dots, flood the border white
        tone = np.asarray(rgba.convert('L').filter(ImageFilter.GaussianBlur(5)), np.float32) / 255.0
        white = tone > 0.88
        lbl, _ = ndimage.label(white)
        border = set(lbl[0, :]) | set(lbl[-1, :]) | set(lbl[:, 0]) | set(lbl[:, -1])
        border.discard(0)
        subj = ndimage.binary_fill_holes(~np.isin(lbl, list(border)))
        l2, n2 = ndimage.label(subj)
        if n2 > 0:
            sizes = ndimage.sum(np.ones_like(l2), l2, range(1, n2 + 1))
            subj = l2 == (np.argmax(sizes) + 1)
        matte = ndimage.gaussian_filter(subj.astype(np.float32), 0.8)

    alpha = np.clip(g * np.clip(matte, 0, 1), 0, 1)  # amber where lit, transparent where dark/outside
    out = np.zeros((g.shape[0], g.shape[1], 4), np.uint8)
    out[..., 0], out[..., 1], out[..., 2] = AMBERB
    out[..., 3] = (alpha * 255).astype(np.uint8)
    return Image.fromarray(out, 'RGBA')


def main(argv):
    outdir = 'prototypes/portrait-amber'
    ins = []
    i = 0
    while i < len(argv):
        if argv[i] in ('-o', '--out'):
            outdir = argv[i + 1]; i += 2
        else:
            ins.append(argv[i]); i += 1
    os.makedirs(outdir, exist_ok=True)
    for p in ins:
        name = os.path.splitext(os.path.basename(p))[0] + '.png'
        bake(p).save(os.path.join(outdir, name))
        print('baked', os.path.join(outdir, name))


if __name__ == '__main__':
    main(sys.argv[1:])
