# Reference Sprite Analysis — Step 1 Findings

**Status:** SUPERSEDED (2026-05-16 working note, kept as a record). It measures two
reference PNGs that were session uploads and no longer exist, nothing in the bible links
to it, and nothing in `src/` names it. Superseded by [[Locked Specs]]. Marked 2026-07-21.

**Date:** 2026-05-16
**Source files:**
- `/mnt/user-data/uploads/14751.png` — full sprite sheet (idle/aim/walk/shoot)
- `/mnt/user-data/uploads/14763.png` — walk-only sheet (8 frames, no gun)

## Confirmed facts

### Upscale factors

| Image | Display size | Upscale factor (F) | Native size |
|-------|-------------|--------------------|-------------|
| Sheet (14751.png) | 1536 × 1024 | **F = 10** | 153 × 102 |
| Walk-only (14763.png) | 1536 × 1024 | **F = 13** | 118 × 78 |

Detected via run-length histogram on color-quantized images. The
sheet's histogram shows clean peaks at runs of length 10, 20, 30 —
exactly the multi-pixel-run signature of F=10. The walk-only sheet
shows the same signature at F=13.

Both images had subtle per-pixel anti-aliasing/noise (34k+ unique
colors raw), which defeated naïve run-length detection. Solution was
median-cut quantization to ~32 colors first, then run-length on
the quantized image.

### Character native dimensions

| Source | Anim row | Per-sprite bounding box (native px) |
|--------|----------|-------------------------------------|
| Sheet @ F=10 | idle | 9-10 wide × 17 tall |
| Sheet @ F=10 | aim | 15-16 wide × 17 tall (gun extends front) |
| Sheet @ F=10 | walk | 13 wide × 16 tall (split into top+bot components due to leg gap) |
| Sheet @ F=10 | shoot | 15-19 wide × 16-17 tall |
| Walk-only @ F=13 | walk | 7-9 wide × 16 tall |

Character is approximately **9 wide × 17 tall** at native, with the
gun extending 5-9 native pixels forward when held.

### Frame counts

Component extraction confirmed:
- 4 IDLE frames (sheet)
- 4 AIM frames (sheet)
- 6 WALK frames (sheet) ← TRUNCATED — sheet width only fits 6 of 8
- 4 SHOOT frames (sheet)
- 8 WALK frames (walk-only) ← COMPLETE

The walk-only sheet was provided because the sheet itself truncates
walk at 6 frames due to width constraints.

## Implication for rig integration

**Two different anim sources, slightly different scales:**
- Sheet (F=10): 17-tall sprites — idle, aim, shoot (with gun)
- Walk-only (F=13): 16-tall sprites — walk (no gun)

The walk-only sheet shows the walking CHARACTER without the gun —
it's the base body anim for walking. The gun is held as a separate
item that gets composited on top in the idle/aim/shoot states.

For 1-to-1 reproduction:
- Body native height ≈ **17 px** (16 in walk frames due to crouched stride)
- Body native width ≈ **9-10 px** (varies by pose)
- Gun is a separate 1-2 px tall × 5-7 px wide held item

## Open questions before frame extraction

1. **Are the sheet and walk-only the same underlying art?**
   They have slightly different sprite heights (17 vs 16). Need to
   extract walk frame 1 from both and pixel-compare to confirm
   identical art at different upscales, or accept them as separately
   drawn versions.

2. **Walk in sheet vs walk in walk-only — same poses?**
   The sheet's walk frames have the gun visible; walk-only doesn't.
   Are the body poses identical between the two (just gun
   added/removed) or were they animated independently?

3. **What's the canonical native sprite resolution?**
   Need to pick one of 16 or 17 tall as the rig's character height.

## Next steps

1. Pixel-compare walk frame 1 from both sources (answers questions 1+2).
2. Mask background properly and extract exact palette (~10-12 colors expected).
3. Dump per-frame pixel grids to JSON, organized by anim state and frame index.
4. Re-render extracted grids to PNG for byte-perfect verification against source.
5. Map palette onto rig color constants.
6. Begin pose extraction (joint positions per frame).
