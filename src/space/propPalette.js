// ─────────────────────────────────────────────────────────────
// PROP PALETTE — resolve the indexed prop atlas against a planet's own colours.
//
// public/foes/props.png is not a picture. Its pixels are INDICES: R = ramp slot,
// G = shade step. Drawing it raw would put near-black nonsense on the screen.
// This module is what turns it into sprites, and it must run before a prop is
// ever drawn.
//
// WHY IT WORKS THIS WAY. biomePalettes carries 58 colour variants across the 5
// landable biomes. Baking a prop per variant would be 58 copies of identical
// geometry. Instead every prop bakes ONCE, and the variant that a planet actually
// rolled is applied here, at load, by repainting the atlas into a tinted copy.
//
// The consequence is the point: a prop is coloured from the SAME ramp as the
// ground it stands on, so it cannot drift from its world. A rock on a rust-red
// barren world is rust-red; the same rock on a blue-grey one is blue-grey. It is
// one atlas and it is never the wrong colour.
//
// Cost is one pass over ~360x2700 px per variant, cached by variant key, so a
// planet pays it once on arrival and never again.
// ─────────────────────────────────────────────────────────────

/** Ramp slot ids, mirroring SLOT in propModels.js. Do not renumber independently. */
export const SLOT_COUNT = 5;
/** Shade steps a slot can carry. */
export const STEP_COUNT = 6;

const hex = (h) => [
  parseInt(h.slice(1, 3), 16),
  parseInt(h.slice(3, 5), 16),
  parseInt(h.slice(5, 7), 16),
];

/** The ceiling reserved for emissive. Nothing lit-by-the-sun may cross it. */
const LIT_CEIL = 0.86;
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
 * Build the 5 x 6 colour table a variant resolves to.
 *
 * The ground ramp is only 6 stops, so the slots deliberately OVERLAP it rather
 * than each taking a private slice: DARK sits low, MID spans the middle, LIGHT
 * runs high. That keeps a prop inside the world's own tonal range instead of
 * inventing colours the terrain never uses, which is what would make it look
 * pasted on.
 *
 * ACCENT and EMIT are derived from the variant's accent rather than the ramp,
 * because those two are the colours that NAME the world — the lava in a crack,
 * the glow in ice, the green of a canopy.
 *
 * @param {{ ramp: string[], accent: string }} variant a BIOME_VARIANTS entry
 * @returns {number[][][]} [slot][step] -> [r,g,b]
 */
export function paletteForVariant(variant) {
  const r = variant.ramp.map(hex);
  const a = hex(variant.accent);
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
 *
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

/**
 * A cache of resolved atlases, keyed by variant. A planet resolves once on
 * arrival; revisiting it or landing on another body of the same variant is free.
 * Bounded, because a long run visits a lot of worlds and an unbounded cache of
 * full atlases is a leak with a friendly name.
 */
export class PropPaletteCache {
  constructor(limit = 6) {
    this.limit = limit;
    this.map = new Map();
  }
  /**
   * @param {string} key      biome + variant index
   * @param {() => HTMLCanvasElement|null} build runs only on a miss
   */
  get(key, build) {
    const hit = this.map.get(key);
    if (hit) {
      // refresh recency
      this.map.delete(key);
      this.map.set(key, hit);
      return hit;
    }
    const made = build();
    if (!made) return null;
    this.map.set(key, made);
    while (this.map.size > this.limit) {
      const oldest = this.map.keys().next().value;
      this.map.delete(oldest);
    }
    return made;
  }
  get size() {
    return this.map.size;
  }
}
