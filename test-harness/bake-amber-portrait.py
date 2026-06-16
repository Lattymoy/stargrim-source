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
CELLS = 96  # dots across the frame — the single shared lattice for ALL portraits


def _halftone(tone, matte, cells):
    """Amplitude-modulated amber halftone: one fixed 45° dot lattice, dot radius
    proportional to sqrt(local luminance). Identical for every portrait so the
    roster shares dot structure. Returns 0..1 coverage, gated by the matte."""
    H, W = tone.shape
    pitch = W / cells
    ang = np.deg2rad(45.0)
    ca, sa = np.cos(ang), np.sin(ang)
    ys, xs = np.mgrid[0:H, 0:W].astype(np.float32)
    u = xs * ca + ys * sa
    v = -xs * sa + ys * ca
    cu = np.round(u / pitch) * pitch
    cv = np.round(v / pitch) * pitch
    dist = np.hypot(u - cu, v - cv)
    cx = np.clip((cu * ca - cv * sa).astype(int), 0, W - 1)
    cy = np.clip((cu * sa + cv * ca).astype(int), 0, H - 1)
    lc = np.clip(tone[cy, cx], 0, 1)  # luminance sampled at each dot centre
    radius = pitch * 0.6 * np.sqrt(lc)  # ∝ sqrt(lum); >0.5*pitch merges in highlights
    cov = np.clip((radius - dist) / 1.0 + 0.5, 0, 1)  # soft (anti-aliased) dot edge
    return cov * np.clip(matte, 0, 1)


def bake(path, cells=CELLS):
    im = Image.open(path)
    has_alpha = im.mode in ('RGBA', 'LA') or (im.mode == 'P' and 'transparency' in im.info)
    rgba = im.convert('RGBA')
    if has_alpha and rgba.split()[3].getextrema()[0] == 255:
        has_alpha = False  # alpha present but fully opaque -> flat source, use the light-bg path
    W, H = rgba.size
    s = min(W, H)
    rgba = rgba.crop(((W - s) // 2, (H - s) // 2, (W + s) // 2, (H + s) // 2))  # center square
    # recover continuous tone (blur away the source's own halftone dots), then
    # stretch levels so the subject's brights reach full glow (the source may be a
    # mid-luminance colour like orange, which would otherwise screen dim)
    tone = np.asarray(rgba.convert('L').filter(ImageFilter.GaussianBlur(4)), np.float32) / 255.0
    bp, wp = np.percentile(tone, 3), np.percentile(tone, 97)
    tone = np.clip((tone - bp) / max(wp - bp, 0.2), 0, 1)
    tone = np.clip((tone - 0.5) * 1.1 + 0.5, 0, 1)

    # vignette + soft "screen edge" fade, shared by every portrait
    H, W = tone.shape
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    rad = np.hypot((xx / (W - 1) - 0.5) / 0.5, (yy / (H - 1) - 0.5) / 0.5)  # 0 centre, 1 mid-edge
    vign = 1.0 - np.clip((rad - 0.85) / (1.18 - 0.85), 0, 1)
    vign = vign * vign * (3 - 2 * vign)

    is_light = (not has_alpha) and (tone[[0, -1], :].mean() + tone[:, [0, -1]].mean() > 1.0)
    if has_alpha or is_light:
        # isolate the subject, then synthesize the SAME dim dotted field + glow halo
        # behind it, so light/transparent sources match the dark-bg full-field look
        if has_alpha:
            subj = np.asarray(rgba.split()[3], np.float32) / 255.0
        else:
            white = tone > 0.88
            lbl, _ = ndimage.label(white)
            border = set(lbl[0, :]) | set(lbl[-1, :]) | set(lbl[:, 0]) | set(lbl[:, -1])
            border.discard(0)
            blob = ndimage.binary_fill_holes(~np.isin(lbl, list(border)))
            l2, n2 = ndimage.label(blob)
            if n2 > 0:
                sizes = ndimage.sum(np.ones_like(l2), l2, range(1, n2 + 1))
                blob = l2 == (np.argmax(sizes) + 1)
            subj = ndimage.gaussian_filter(blob.astype(np.float32), 0.8)
        glow = ndimage.gaussian_filter(subj, W * 0.05)
        glow = glow / max(glow.max(), 1e-6)
        bg = 0.05 + 0.16 * glow  # dim field, a touch brighter near the head
        tone = tone * subj + bg * (1 - subj)  # subject tone + synthetic surround
    # dark-background sources keep their own field as-is
    matte = vign

    cov = _halftone(tone, matte, cells)  # re-screen through the shared lattice
    out = np.zeros((tone.shape[0], tone.shape[1], 4), np.uint8)
    out[..., 0], out[..., 1], out[..., 2] = AMBERB
    out[..., 3] = (np.clip(cov, 0, 1) * 255).astype(np.uint8)
    return Image.fromarray(out, 'RGBA')


def main(argv):
    outdir = 'prototypes/portrait-amber'
    cells = CELLS
    ins = []
    i = 0
    while i < len(argv):
        if argv[i] in ('-o', '--out'):
            outdir = argv[i + 1]
            i += 2
        elif argv[i] in ('-c', '--cells'):
            cells = int(argv[i + 1])
            i += 2
        else:
            ins.append(argv[i])
            i += 1
    os.makedirs(outdir, exist_ok=True)
    for p in ins:
        name = os.path.splitext(os.path.basename(p))[0] + '.png'
        bake(p, cells).save(os.path.join(outdir, name))
        print('baked', os.path.join(outdir, name), 'at', cells, 'cells')


if __name__ == '__main__':
    main(sys.argv[1:])
