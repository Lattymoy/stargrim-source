# Crew Portraits

**Status:** SHIPPED 2026-06-15 (the amber-halftone pool + the bake pipeline). NOTE
2026-07-21: the pool and its tooling live under `prototypes/`, and no module in `src/`
references halftone portraits — the strip that consumes them is not wired into the runtime.

Console-ready **amber halftone** portraits for the crew strip at the foot of the SHIP
panel (see [[Vessel Management]]). Generated portraits are baked once into a shared
amber treatment and pooled; crew draw from the pool. **SHIPPED 2026-06-15.**

---

## The locked look — full-field amber halftone

The chosen treatment keeps the **whole dotted field, not a cut-out head**:

- The face **glows** in amber phosphor.
- The **same halftone lattice extends into the background**, faded down.
- A **vignette** falls the field off toward the frame edges.
- Phosphor colour is **amberB = `[255, 213, 132]`** (matches `amberB` in
  `prototypes/console-panel.js` / `ship-panel.js`), regardless of the source's colour.

This reads like a CRT/LED readout tile and blends into the console's dark amber. Cut-out
silhouettes (matte the subject, transparent surround) were **rejected** — they didn't sit
right against the console. The reference for the locked look was a dark-background,
orange-on-black generated halftone ("gen3"); we keep its field/glow/vignette and recolour
to amberB.

---

## The bake — `test-harness/bake-amber-portrait.py`

Converts **any** generated portrait into a console-ready amber portrait (RGBA PNG, amberB
on transparent — alpha = dot coverage). Source colour and background are both handled; the
output is named by the input basename.

**Pipeline (per image):**

1. Center-crop to a square; grayscale.
2. `GaussianBlur(4)` — removes the **source's own** halftone dots, recovering continuous
   tone (we re-screen with our own lattice, so the source dots must go or they moiré).
3. **Levels stretch** to the 3rd/97th percentile, then mild contrast (`×1.1`). This is the
   key step for mid-luminance sources: an **orange** face has only ~0.5 luma and would
   otherwise screen dim — the stretch pushes the subject's brights to full glow.
4. **Auto-detect the background** (mean luminance of the border pixels):
   - **DARK background** → keep the source's own field as-is.
   - **LIGHT (white) background or TRANSPARENT** → isolate the subject (flood-fill the
     border white + fill holes + keep the largest blob; or use the alpha channel), then
     **synthesize** the same field behind it so it matches dark-bg sources:
     `glow = gaussian(subject, W*0.05)`, `bg = 0.05 + 0.16 * glow_normalized`
     (a dim dotted field, a touch brighter near the head).
   - A radial **vignette** is applied to every portrait.
5. **Re-screen through ONE shared lattice** (`_halftone`): a 45° amplitude-modulated
   halftone at **`CELLS = 96`** dots across the frame; dot radius ∝ `sqrt(local luminance)`
   (factor `0.6` — highlights merge to a glow), soft anti-aliased dots. Because every
   portrait uses this identical lattice, the **whole pool shares dot structure** even
   though ChatGPT screens each generation differently.
6. Emit amberB where lit, transparent where dark — `alpha = coverage`.

**CLI:**

```
python3 test-harness/bake-amber-portrait.py <in1> <in2> ... -o prototypes/portrait-amber [-c CELLS]
```

- `-o/--out` output dir. `-c/--cells N` overrides the lattice density (default 96 —
  lower = coarser/less legible, higher = finer/smoother). Density is **one knob for the
  whole roster**; rebake the set to change it.
- Input file extension is irrelevant (PIL detects by content — downloads are often JPEG
  saved as `.png`).

---

## The pool + how crew use it

- The pool lives in **`prototypes/portrait-amber/NN.png`** (`01.png`, `02.png`, …). It is
  a **pool, not a fixed roster** — any size.
- `ship-panel.html` loads the whole pool via `import.meta.glob('./portrait-amber/*.png',
  { eager:true, query:'?url', import:'default' })`, sorted by name, each `Image` loaded
  **async** (no top-level await — **`ship-panel` IS a Vite build entry**, es2020 target,
  so top-level await breaks the build).
- Each crew member draws a **stable** portrait from the whole pool via
  **`poolPick(callsign)`** (FNV-1a hash of the callsign → `% pool.length`), so the same
  starfarer always shows the same face and the pool can grow without code changes. (In the
  real game a crew member would carry a `portraitId` assigned at creation from the pool;
  the demo simulates that with the callsign hash. Small pools can hash-collide → two crew
  share a face; acceptable for the demo, avoided by assign-at-creation in-game.)

---

## Adding a portrait (repeatable loop)

1. Generate a halftone portrait (ChatGPT etc.). **Background doesn't matter** — light,
   dark, or transparent all bake to the same full-field look. Colour doesn't matter — it
   is recoloured to amberB.
2. Get the image bytes:
   - From a `chatgpt.com/s/<id>` **share link**: `web_fetch` the page → the
     `meta-og:image` is a `chatgpt.com/backend-api/estuary/public_content/enc/<base64>`
     URL → download it with a browser User-Agent (`curl -A "Mozilla/5.0"` or urllib).
   - **Note:** `backend-api/estuary/content?...` direct links are **auth-blocked**
     ("File stream access denied"); only the public `/s/` share page's og:image works.
3. Bake: `python3 test-harness/bake-amber-portrait.py /path/in.png -o /tmp/bk`
4. Drop into the pool: `cp /tmp/bk/in.png prototypes/portrait-amber/NN.png` (next free
   number).
5. Commit + push: `git pull --rebase --autostash`, then `npm run format` + `npm run check`
   (the pre-commit hook is `npm run check` = lint + format:check + typecheck), then commit
   normally (never `--no-verify`) and `git push` to `main`. If typecheck fails locally on
   Phaser, run `npm ci` (stale node_modules). See [[Critical Rules]] "Git & deploy gates".

**Verify the render** (optional but recommended): capture `prototypes/ship-panel.html`
with Playwright — spawn `npx vite`, goto `…/project-pace/prototypes/ship-panel.html`,
viewport `900×1000` `deviceScaleFactor:2`, the crew strip clips at roughly
`{x:40, y:835, width:830, height:140}`.

---

## Gotchas

- **Flat near-black tops dissolve into the field.** A subject whose clothing or top is flat
  near-black with no collar, jacket or hood texture gets crushed to zero amber by the
  percentile stretch and vanishes into the synthetic dark field; the chin then reads as a
  *missing neck* (hit on `32.png`). Fix **per-image, before baking**: lift the dark clothing
  to a visible dark tone. Mask the region below the neckline and take `max(tone, ~0.30 to
  0.42)` with a slight top-to-bottom gradient plus a little noise, so it screens as a
  shoulder mass. Tops with collar, jacket or hood texture screen fine and need no lift.
- **ChatGPT halftone exports are opaque RGBA** (alpha all-255) on a cream background, so the
  bake forces `has_alpha = False` to take the light-bg path (isolate then synthesize the
  field) instead of the alpha path. Already handled in the bake; just do not assume a
  transparent export.

---

## Key constants / files

- `AMBERB = [255, 213, 132]` — phosphor (matches `console-panel.js` / `ship-panel.js`).
- `CELLS = 96` — shared lattice density (`-c` to tune).
- Lattice: 45° amplitude-modulated, dot radius ∝ `sqrt(lum)`.
- `test-harness/bake-amber-portrait.py` — the bake.
- `prototypes/portrait-amber/*.png` — the pool (committed).
- `prototypes/ship-panel.js` `drawPortraitSlot` — renders `entry.portrait` cover-fit at
  the slot's muted key, silhouette fallback when absent.
- `prototypes/ship-panel.html` — loads the pool (`import.meta.glob`, async) + `poolPick`.

---

## Why (condensed history)

- **Per-image dots differ** across ChatGPT generations → we re-screen through one shared
  96-cell lattice for a consistent roster.
- **Matted cut-outs didn't match the console** → full-field treatment (keep/synthesize the
  dotted field + vignette), so any source background produces the same look.
- **Orange/mid-luminance sources screened dim** → percentile levels-stretch lifts the
  subject to full glow.
- Earlier explorations (procedural faces, real-photo hybrids) were tried and **abandoned**
  in favour of generated halftones baked to amber. That includes a from-scratch procedural
  face engine re-explored and killed 2026-06-16 (see [[abandoned-explorations]]): analytic
  geometry plateaus at a CG mannequin, while the pool reads real because the source detail
  is photographic.
