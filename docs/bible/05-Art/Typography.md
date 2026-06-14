# Typography — the pixel-font family

**Status:** Body tier **LIVE** (the in-canvas UI font); Header + Title tiers authored in-repo, not yet wired to a runtime surface.

Stargrim draws all in-canvas text from hand-authored pixel fonts (no web fonts — the
world and UI render into the responsive buffer, crisp and integer-scaled). The
faces form one cohesive **squared, mechanical sci-fi family ("Techno")** across
three weights/sizes, each designed glyph-by-glyph at its final pixel size.

| Tier | Role | Cell | Spacing | Case |
| --- | --- | --- | --- | --- |
| **Body** | live UI text (labels, panels, HUD) | 5×7 (8-row) | monospaced | full upper + lower + digits + punctuation |
| **Header** | section titles / mid headings | 6×9 | proportional | caps-only (lowercase folds to caps) |
| **Title** | wordmark / title screen / big display | 8×10 | proportional | caps-only (lowercase folds to caps) |

---

## Body tier — live UI font

- **File:** `src/ui/pixelText.js` (the live font; the schematic, flight, and map
  UIs draw through it).
- **Design source / tuner:** `prototypes/body-font.html` (editable per-glyph grid,
  live specimen, side-by-side compare, paste-ready map export); data mirror at
  `prototypes/body-font-data.js`.
- **Cell model:** 5 ink columns × 7 cap rows, stored as 8 row-strings per glyph
  (`'#'` = ink, `'.'` = blank). Cap/ascender top = row 0, **baseline = row 6**,
  **row 7 is the descender row** (used only by `g j p q y ,` and friends).
  **Monospaced** (uniform advance; proportional spacing is a documented tuning
  option, not yet enabled).
- **API (unchanged across the swap):** `GLYPH_W=5`, `GLYPH_H=7`, `CELL_H=8`,
  `BASELINE=6`, `glyphRows(ch)`, `measureText(str, opts)`,
  `drawText(ctx, str, x, y, opts{scale,tracking,color,align,baseline})`,
  `hasGlyph(ch)`, `glyphSet()`. Unknown chars render as a hollow tofu box.
- **Coverage:** space, `0-9`, `A-Z`, `a-z`, and punctuation
  (`. , : ; ! ? - + = / \ ( ) [ ] < > * % # ' " ° _`) — 87 glyphs.
- **History:** the original face authored for the System Schematic Arc was the
  "System" face. On 2026-06-14 the glyph data was swapped to the **"Techno" Body
  face** (squared letterforms) — a drop-in: the cell model, metrics, API, and
  glyph coverage are identical, so only the letterform shapes changed and no UI
  layout was affected. Before/after: `public/visual-changes/fonts/body-swap`.

## Header tier — condensed display

- **Files:** `prototypes/header-font-data.js` + specimen `prototypes/header-font.html`.
- **Cell model:** 6×9 (9 rows tall, caps fill all 9 — no descenders),
  **proportional** (most glyphs 6 wide; `M`/`W` are 7 wide; advance = own row
  length). 2px strokes (condensed bold). **Caps-only — lowercase folds to caps.**
  Exports `CELL_H=9`, `CAP_H=9`, `HEADER`, `glyphRows`, `glyphWidth`, `hasGlyph`.
- **Coverage:** `A-Z`, `0-9`, basic punctuation (`. , : ; ! ? - ' " ( )`).

## Title tier — heavyweight display

- **Files:** `prototypes/title-font-data.js` + specimen `prototypes/title-font.html`.
- **Cell model:** 8×10 (10 rows), **proportional** (most glyphs 8 wide; `M`/`W`
  are 10 wide). 2px strokes (heavyweight). **Caps-only — lowercase folds to caps.**
  Exports `CELL_H=10`, `CAP_H=10`, `TITLE`, `glyphRows`, `glyphWidth`, `hasGlyph`.
- **Coverage:** `A-Z`, `0-9`, basic punctuation (`. , : ; ! ? - ' " ( )`).
- **Intended use:** the real title-screen wordmark (replacing the placeholder),
  menu headings.

---

## Authoring lessons (locked)

- **2px centered stems require an EVEN cell width.** `T`/`I`/`Y` center a 2px stem
  cleanly only when the cell is even; an odd width forces a 3px stem (a visible
  weight outlier). This is why Header is 6-wide and Title is 8-wide, not 7.
- **Diagonals must match straight-stroke weight.** 1px diagonals against 2px
  straights read as too thin (`N`/`M` shoulders, `R` leg) — thicken to 2px, and
  widen `M`/`W` so the center notch stays clean.
- **Display tiers are caps-only and fold lowercase to caps** — a separate
  lowercase set is unnecessary at headline/title sizes.
- **Body descenders are confined to row 7.** Only `g j p q y ,` (and friends) may
  carry ink in row 7; everything else stays within rows 0–6. (Enforced by
  `pixel-text.test.mjs`.)
- **When Mac's eye says a glyph is wrong, it's wrong** — each face was locked
  glyph-by-glyph against his review, not by a metric.

## Tests

`pixel-text.test.mjs` (15 assertions, in `test:fast`) guards the live Body face:
structural integrity (every glyph a clean 5×8 cell), descender-row discipline,
coverage, x-height, and `measureText`/`drawText` raster correctness. The Techno
swap passed it unchanged (the assertions are model-level, not per-glyph bitmaps).
