# Black-hole jump — the collapse transition

Mac, 2026-07-19: *"the screen warps around them into a single black point and
the screen shuts off like an old screen television."*

`sequence.png` is the whole arc left to right; the numbered frames are the same
moments full size. The frame being eaten is a real space view (starfield,
bodies, orbit rings, the live `blackHoleField` render), so what is tuned here is
what the jump will look like.

| frame | phase | measured |
| --- | --- | --- |
| `00-before` | the view you are leaving | lit span 99.5% x 99.7% |
| `01-drag-early` | space bending inward | span Y 84% — the edges are going first |
| `02-drag-late` | the spiral | 17.8% x 31.7% — pulled to the middle |
| `03-point` | the singularity | 4.9% x 8.7%, centred on the hole |
| `04-line` | the CRT loses its vertical | **1.7% tall x 41.3% wide** — a scanline |
| `05-dot-early` | the line collapses | the dot blooms |
| `06-dot-late` | dead screen | fully black |

Tuner: `prototypes/black-hole-jump.html` (PLAY / LOOP / SCRUB, live sliders,
COPY emits the tuning block). Module: `src/space/warp/collapseTransition.js`.

**NOT YET WIRED** — the look wants Mac's eye before it is ported into the
Runtime's transition dispatch, per the house workflow (design -> solo-tune ->
lock -> port; the warp transition took the same path).
