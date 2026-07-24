# Integer presentation: the cavern distortion fixed (2026-07-23)

Mac reported terrain distorting beside the character while moving. It was not a
cavern bug: the canvas buffer was pinned to `VIRTUAL_H = 568` and **stretched by
CSS** to the viewport, so a common phone put 1400 device pixels on a 568 buffer
= **2.4648 per buffer pixel**. A 3-pixel terrain block then landed as 7 device
pixels or as 8 depending on phase, and the phase moved as the world scrolled --
the pixel grid breathed, worst beside the crisp player sprite.

The buffer now derives from the device: take the whole number of device pixels
per buffer pixel nearest the design height, and present at exactly that.

## Measured

| | before | after |
|---|---|---|
| block widths in one frame | **7px x1427 AND 8px x865** | **6px x2363** (one width; 12/18 are clean multiples) |
| rigid-scroll residual while moving | 4.96% | **2.60%** |

Same protocol both sides, with a search window wide enough that it never
saturates -- an earlier "43%" figure came from a saturated search and was not a
fair comparison. The remaining 2.60% is the player's walk animation, the HUD,
and genuine new content at the leading edge; some residual there is correct.

Every device profile tested presents an exactly whole ratio: phone dpr2 k=2,
iPhone 14 k=4, Pixel 7 (dpr 2.625) k=4, laptop k=3, 1080p k=2, 1440p k=3.

## The cost, visible in these shots

Vertical framing now varies with the screen: the buffer is 700 rows on the
phone and 600 on the laptop, against the 568 design point. No player ever sees
it change -- it is fixed per device -- but a phone shows more world than a
laptop. **That is the trade Mac approved, and these four shots are where to
judge it.** The undrawn remainder measured 0.0 px on both profiles.
