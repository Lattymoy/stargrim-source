// ─────────────────────────────────────────────────────────────
// Pixel text (Stargrim) — in-canvas bitmap font + draw/measure
//
// A compact 5x7 pixel font and the primitives to render it into the responsive
// buffer, crisp and integer-scaled. pace had NO in-canvas font (prototypes draw
// the world in canvas but chrome in DOM); this is the reusable foundation for
// the System Schematic UI and every later in-game UI (flight HUD, etc.).
// See docs/bible/02-Roadmap/System Schematic Arc.md (Piece 1) + Critical Rules
// (VestigeFont min scale 2 — these glyphs are designed at final size so scale 1
// is already legible; scale up for emphasis).
//
// Model:
//   - Each glyph is a 5-wide x 8-tall cell (uniform width, monospaced v1 —
//     proportional spacing is a documented tuning option, not yet enabled).
//   - Cap/ascender top = row 0, BASELINE = row 6, descenders use row 7.
//   - Glyph data is 8 strings of 5 chars: '#' = ink, anything else = blank.
//
// Pure rendering: no state, no RNG. Unknown chars render as a hollow tofu box.
// ─────────────────────────────────────────────────────────────

export const GLYPH_W = 5; // ink columns per cell
export const GLYPH_H = 7; // cap height (rows 0..6); row 7 is the descender row
export const CELL_H = 8; // full stored cell height incl. descender row
export const BASELINE = 6;

// 5x7 (8-row) uniform-width glyphs — the "Techno" Body face: squared,
// mechanical letterforms; the body tier of Stargrim's pixel font family
// (Header + Title are the display tiers). Designed + tuned in
// prototypes/body-font.html. Monospaced v1 (proportional spacing is a
// documented tuning option, not yet enabled). Order: space, digits,
// uppercase, lowercase, punctuation. Row 7 is the descender row, used only
// by g j p q y , and friends.
// prettier-ignore
const G = {
  ' ': ['.....', '.....', '.....', '.....', '.....', '.....', '.....', '.....'],

  '0': ['#####', '#..##', '#.#.#', '#.#.#', '##..#', '#...#', '#####', '.....'],
  '1': ['..#..', '.##..', '..#..', '..#..', '..#..', '..#..', '.###.', '.....'],
  '2': ['#####', '....#', '....#', '#####', '#....', '#....', '#####', '.....'],
  '3': ['#####', '....#', '....#', '.####', '....#', '....#', '#####', '.....'],
  '4': ['#...#', '#...#', '#...#', '#####', '....#', '....#', '....#', '.....'],
  '5': ['#####', '#....', '#####', '....#', '....#', '....#', '#####', '.....'],
  '6': ['#####', '#....', '#....', '#####', '#...#', '#...#', '#####', '.....'],
  '7': ['#####', '....#', '...#.', '..#..', '.#...', '.#...', '.#...', '.....'],
  '8': ['#####', '#...#', '#...#', '#####', '#...#', '#...#', '#####', '.....'],
  '9': ['#####', '#...#', '#...#', '#####', '....#', '....#', '#####', '.....'],

  A: ['#####', '#...#', '#...#', '#####', '#...#', '#...#', '#...#', '.....'],
  B: ['####.', '#...#', '#...#', '####.', '#...#', '#...#', '####.', '.....'],
  C: ['#####', '#....', '#....', '#....', '#....', '#....', '#####', '.....'],
  D: ['####.', '#...#', '#...#', '#...#', '#...#', '#...#', '####.', '.....'],
  E: ['#####', '#....', '#....', '####.', '#....', '#....', '#####', '.....'],
  F: ['#####', '#....', '#....', '####.', '#....', '#....', '#....', '.....'],
  G: ['#####', '#....', '#....', '#.###', '#...#', '#...#', '#####', '.....'],
  H: ['#...#', '#...#', '#...#', '#####', '#...#', '#...#', '#...#', '.....'],
  I: ['#####', '..#..', '..#..', '..#..', '..#..', '..#..', '#####', '.....'],
  J: ['..###', '...#.', '...#.', '...#.', '#..#.', '#..#.', '.##..', '.....'],
  K: ['#...#', '#..#.', '#.#..', '##...', '#.#..', '#..#.', '#...#', '.....'],
  L: ['#....', '#....', '#....', '#....', '#....', '#....', '#####', '.....'],
  M: ['#...#', '#####', '#.#.#', '#.#.#', '#...#', '#...#', '#...#', '.....'],
  N: ['#...#', '##..#', '#.#.#', '#.#.#', '#..##', '#...#', '#...#', '.....'],
  O: ['#####', '#...#', '#...#', '#...#', '#...#', '#...#', '#####', '.....'],
  P: ['####.', '#...#', '#...#', '####.', '#....', '#....', '#....', '.....'],
  Q: ['#####', '#...#', '#...#', '#...#', '#.#.#', '#..##', '#####', '.....'],
  R: ['####.', '#...#', '#...#', '####.', '##...', '#.#..', '#..#.', '.....'],
  S: ['#####', '#....', '#####', '....#', '....#', '....#', '#####', '.....'],
  T: ['#####', '..#..', '..#..', '..#..', '..#..', '..#..', '..#..', '.....'],
  U: ['#...#', '#...#', '#...#', '#...#', '#...#', '#...#', '#####', '.....'],
  V: ['#...#', '#...#', '#...#', '#...#', '.#.#.', '.#.#.', '..#..', '.....'],
  W: ['#...#', '#...#', '#...#', '#.#.#', '#.#.#', '#.#.#', '.#.#.', '.....'],
  X: ['#...#', '#...#', '.#.#.', '..#..', '.#.#.', '#...#', '#...#', '.....'],
  Y: ['#...#', '#...#', '.#.#.', '..#..', '..#..', '..#..', '..#..', '.....'],
  Z: ['#####', '....#', '...#.', '..#..', '.#...', '#....', '#####', '.....'],

  a: ['.....', '.....', '####.', '....#', '#####', '#...#', '#####', '.....'],
  b: ['#....', '#....', '####.', '#...#', '#...#', '#...#', '####.', '.....'],
  c: ['.....', '.....', '#####', '#....', '#....', '#....', '#####', '.....'],
  d: ['....#', '....#', '.####', '#...#', '#...#', '#...#', '.####', '.....'],
  e: ['.....', '.....', '#####', '#...#', '#####', '#....', '#####', '.....'],
  f: ['..###', '.#...', '####.', '.#...', '.#...', '.#...', '.#...', '.....'],
  g: ['.....', '.....', '#####', '#...#', '#####', '....#', '....#', '#####'],
  h: ['#....', '#....', '####.', '#...#', '#...#', '#...#', '#...#', '.....'],
  i: ['..#..', '.....', '..#..', '..#..', '..#..', '..#..', '..#..', '.....'],
  j: ['...#.', '.....', '...#.', '...#.', '...#.', '...#.', '#..#.', '.###.'],
  k: ['#....', '#....', '#..#.', '#.#..', '##...', '#.#..', '#..#.', '.....'],
  l: ['..#..', '..#..', '..#..', '..#..', '..#..', '..#.#', '..###', '.....'],
  m: ['.....', '.....', '#####', '#.#.#', '#.#.#', '#...#', '#...#', '.....'],
  n: ['.....', '.....', '####.', '#...#', '#...#', '#...#', '#...#', '.....'],
  o: ['.....', '.....', '#####', '#...#', '#...#', '#...#', '#####', '.....'],
  p: ['.....', '.....', '####.', '#...#', '#...#', '####.', '#....', '#....'],
  q: ['.....', '.....', '.####', '#...#', '#...#', '.####', '....#', '....#'],
  r: ['.....', '.....', '#.###', '##...', '#....', '#....', '#....', '.....'],
  s: ['.....', '.....', '#####', '#....', '#####', '....#', '#####', '.....'],
  t: ['.#...', '.#...', '####.', '.#...', '.#...', '.#...', '..##.', '.....'],
  u: ['.....', '.....', '#...#', '#...#', '#...#', '#...#', '#####', '.....'],
  v: ['.....', '.....', '#...#', '#...#', '#...#', '.#.#.', '..#..', '.....'],
  w: ['.....', '.....', '#...#', '#...#', '#.#.#', '#.#.#', '.#.#.', '.....'],
  x: ['.....', '.....', '#...#', '.#.#.', '..#..', '.#.#.', '#...#', '.....'],
  y: ['.....', '.....', '#...#', '#...#', '#...#', '.####', '....#', '####.'],
  z: ['.....', '.....', '#####', '...#.', '..#..', '.#...', '#####', '.....'],

  '.': ['.....', '.....', '.....', '.....', '.....', '.##..', '.##..', '.....'],
  ',': ['.....', '.....', '.....', '.....', '.....', '.##..', '.##..', '.#...'],
  ':': ['.....', '.##..', '.##..', '.....', '.##..', '.##..', '.....', '.....'],
  ';': ['.....', '.##..', '.##..', '.....', '.##..', '.##..', '.#...', '.....'],
  '!': ['..#..', '..#..', '..#..', '..#..', '..#..', '.....', '..#..', '.....'],
  '?': ['#####', '#...#', '...##', '..#..', '..#..', '.....', '..#..', '.....'],
  '-': ['.....', '.....', '.....', '#####', '.....', '.....', '.....', '.....'],
  '+': ['.....', '..#..', '..#..', '#####', '..#..', '..#..', '.....', '.....'],
  '=': ['.....', '.....', '#####', '.....', '#####', '.....', '.....', '.....'],
  '/': ['....#', '....#', '...#.', '..#..', '.#...', '#....', '#....', '.....'],
  '\\': ['#....', '#....', '.#...', '..#..', '...#.', '....#', '....#', '.....'],
  '(': ['..##.', '.#...', '#....', '#....', '#....', '.#...', '..##.', '.....'],
  ')': ['.##..', '...#.', '....#', '....#', '....#', '...#.', '.##..', '.....'],
  '[': ['.###.', '.#...', '.#...', '.#...', '.#...', '.#...', '.###.', '.....'],
  ']': ['.###.', '...#.', '...#.', '...#.', '...#.', '...#.', '.###.', '.....'],
  '<': ['...#.', '..#..', '.#...', '#....', '.#...', '..#..', '...#.', '.....'],
  '>': ['.#...', '..#..', '...#.', '....#', '...#.', '..#..', '.#...', '.....'],
  '*': ['.....', '#.#.#', '.###.', '#####', '.###.', '#.#.#', '.....', '.....'],
  '%': ['##..#', '##.#.', '..#..', '.#...', '#.##.', '#.##.', '....#', '.....'],
  '#': ['.#.#.', '.#.#.', '#####', '.#.#.', '#####', '.#.#.', '.#.#.', '.....'],
  "'": ['..#..', '..#..', '.#...', '.....', '.....', '.....', '.....', '.....'],
  '"': ['.#.#.', '.#.#.', '#.#..', '.....', '.....', '.....', '.....', '.....'],
  '°': ['.##..', '#..#.', '#..#.', '.##..', '.....', '.....', '.....', '.....'],
  '_': ['.....', '.....', '.....', '.....', '.....', '.....', '#####', '.....'],
};

// Tofu box for an unknown glyph (so gaps are visible, not silent).
// prettier-ignore
const TOFU = ['#####', '#...#', '#...#', '#...#', '#...#', '#...#', '#####', '.....'];

/** Get a glyph's row-strings (tofu for unknowns). */
export function glyphRows(ch) {
  return G[ch] || TOFU;
}

/**
 * Measure a rendered string.
 * @param {string} str
 * @param {object} [opts] - { scale=1, tracking=1 }
 * @returns {{ w: number, h: number, cap: number, advance: number }}
 *   w/h in device px; cap = cap-height in px; advance = per-glyph cell advance.
 */
export function measureText(str, opts = {}) {
  // round scale to match drawText (the font only renders at integer scale, so a
  // fractional measure would disagree with what's actually drawn)
  const scale = Math.max(1, Math.round(opts.scale || 1));
  const tracking = opts.tracking != null ? opts.tracking : 1;
  const n = str ? str.length : 0;
  const advance = (GLYPH_W + tracking) * scale;
  const w = n > 0 ? n * advance - tracking * scale : 0; // no trailing track
  return { w, h: CELL_H * scale, cap: GLYPH_H * scale, advance };
}

/**
 * Draw a single line of text into a canvas context, crisp and integer-snapped.
 * No newlines (callers lay out lines themselves so spacing stays explicit).
 * @param {CanvasRenderingContext2D} ctx
 * @param {string} str
 * @param {number} x
 * @param {number} y
 * @param {object} [opts]
 *   color    fill style for ink (default '#fff')
 *   scale    integer pixel scale (default 1)
 *   tracking inter-glyph gap in cells-px before scale (default 1)
 *   align    'left' | 'center' | 'right' (default 'left') — horizontal anchor at x
 *   baseline 'top' | 'cap' | 'baseline' | 'bottom' (default 'top') — vertical anchor at y
 * @returns {{ w: number, h: number }} the drawn metrics
 */
export function drawText(ctx, str, x, y, opts = {}) {
  const scale = Math.max(1, Math.round(opts.scale || 1));
  const tracking = opts.tracking != null ? opts.tracking : 1;
  const color = opts.color || '#ffffff';
  const align = opts.align || 'left';
  const baseline = opts.baseline || 'top';
  const m = measureText(str, { scale, tracking });

  // horizontal anchor
  let ox = Math.round(x);
  if (align === 'center') ox = Math.round(x - m.w / 2);
  else if (align === 'right') ox = Math.round(x - m.w);

  // vertical anchor — resolve to the cap-line top (row 0)
  let oy = Math.round(y);
  if (baseline === 'cap')
    oy = Math.round(y); // cap line is the top here
  else if (baseline === 'baseline') oy = Math.round(y - BASELINE * scale);
  else if (baseline === 'bottom') oy = Math.round(y - CELL_H * scale);
  // 'top' => oy = y (cap line top)

  ctx.fillStyle = color;
  const step = (GLYPH_W + tracking) * scale;
  for (let i = 0; i < (str ? str.length : 0); i++) {
    const rows = glyphRows(str[i]);
    const gx = ox + i * step;
    for (let r = 0; r < rows.length; r++) {
      const row = rows[r];
      for (let c = 0; c < row.length; c++) {
        if (row[c] === '#') {
          ctx.fillRect(gx + c * scale, oy + r * scale, scale, scale);
        }
      }
    }
  }
  return { w: m.w, h: m.h };
}

/** True if the font has a real glyph for this char (not tofu-fallback). */
export function hasGlyph(ch) {
  return Object.prototype.hasOwnProperty.call(G, ch);
}

/** The set of supported characters (for specimen / coverage checks). */
export function glyphSet() {
  return Object.keys(G);
}
