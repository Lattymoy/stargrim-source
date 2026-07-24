// ── FORMATION PALETTE: indexed-atlas resolve for the cavern formations ───────
// [[Cavern Prop Arc]] S0 (2026-07-23). public/foes/cavern.png is not a
// picture: R = ramp slot, G = shade step. This module repaints it against a
// surface variant's own ramp — CARRIED VERBATIM from the retired
// propPalette.js (recovered from a0581528^), because the conventions were
// designed to be shared and the cavern bake kept them. The mouth resolves
// against the SURFACE variant it sits on, so a hole in ice rock is ice rock.

/** Ramp slot ids, mirroring SLOT in voxField.js. Do not renumber independently. */
export const SLOT_COUNT = 5;
/** Shade steps a slot can carry. */
export const STEP_COUNT = 6;

const LIT_CEIL = 0.86;

const hex = (h) => [
  parseInt(h.slice(1, 3), 16),
  parseInt(h.slice(3, 5), 16),
  parseInt(h.slice(5, 7), 16),
];
const cap = (c) => [
  Math.min(c[0], Math.round(255 * LIT_CEIL)),
  Math.min(c[1], Math.round(255 * LIT_CEIL)),
  Math.min(c[2], Math.round(255 * LIT_CEIL)),
];
const scale = (c, k) => [
  Math.max(0, Math.min(255, Math.round(c[0] * k))),
  Math.max(0, Math.min(255, Math.round(c[1] * k))),
  Math.max(0, Math.min(255, Math.round(c[2] * k))),
];

/**
 * Build the 5-slot x 6-step palette for a surface colour variant.
 * The ground ramp is only 6 stops, so the slots deliberately OVERLAP it rather
 * than inventing colours the world does not have.
 * @returns {number[][][]} [slot][step] -> [r,g,b]
 */
export function paletteForVariant(variant) {
  return paletteForRGB(variant.ramp.map(hex), hex(variant.accent));
}

/**
 * The same law, entered with COLOURS instead of hex. Cavern biomes
 * (cavernBiomes.js) parse their ramps at construction and carry [r,g,b]
 * arrays, so the surface's hex entry cannot serve them -- and a second copy
 * of this table is exactly how the two ends of a cave mouth would drift
 * apart. One law, two doors: paletteForVariant parses and delegates here.
 * @param {number[][]} ramp six [r,g,b] stops, dark -> light
 * @param {number[]} accent the variant's own colour
 */
export function paletteForRGB(ramp, accent) {
  const r = ramp;
  const a = accent;
  return [
    // DARK — the ground's shadow end
    [r[0], r[0], r[1], r[1], r[2], r[2]],
    // MID — the body tone, spanning most of the ramp
    [r[0], r[1], r[2], r[3], r[4], r[4]],
    // LIGHT — the lit end. CAPPED below the emissive band: on a bright world
    // (ice, lunar) an unclamped lit face reaches pure white and ends up brighter
    // than the glow, which defeats the one job emissive has. The top of the value
    // range is RESERVED for things that make their own light.
    [r[1], r[2], r[3], r[4], cap(r[5]), cap(scale(r[5], 1.12))],
    // ACCENT — the variant's own colour, shaded across its range. Capped for the
    // same reason: a sunlit leaf must not out-glow lava.
    [
      scale(a, 0.45),
      scale(a, 0.62),
      scale(a, 0.8),
      cap(a),
      cap(scale(a, 1.18)),
      cap(scale(a, 1.35)),
    ],
    // EMIT — self-lit, always brighter than the accent and topping out near white
    // hot. Nothing else on the surface is allowed to reach this.
    [scale(a, 1.2), scale(a, 1.3), scale(a, 1.4), scale(a, 1.5), scale(a, 1.6), [255, 240, 196]],
  ];
}

/**
 * Repaint an indexed atlas into a coloured one.
 * @param {CanvasImageSource & {width:number,height:number}} atlas the indexed png
 * @param {number[][][]} palette from paletteForVariant
 * @param {(w:number,h:number)=>HTMLCanvasElement} makeCanvas
 * @returns {HTMLCanvasElement|null}
 */
export function resolveAtlas(atlas, palette, makeCanvas) {
  const w = atlas.width,
    h = atlas.height;
  if (!w || !h) return null;
  const src = makeCanvas(w, h);
  const sctx = src.getContext('2d');
  sctx.imageSmoothingEnabled = false;
  sctx.drawImage(atlas, 0, 0);
  const img = sctx.getImageData(0, 0, w, h);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3] <= 8) continue;
    const slot = d[i];
    const step = d[i + 1];
    // An out-of-range index means the atlas and this module have drifted apart.
    // Clamping rather than throwing keeps a bad bake visible as wrong colour
    // instead of a blank screen, which is far easier to diagnose than nothing.
    const row = palette[slot < SLOT_COUNT ? slot : 0];
    const c = row[step < STEP_COUNT ? step : STEP_COUNT - 1];
    d[i] = c[0];
    d[i + 1] = c[1];
    d[i + 2] = c[2];
    d[i + 3] = 255;
  }
  sctx.putImageData(img, 0, 0);
  return src;
}
