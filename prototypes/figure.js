// ── THE FIGURE: tiny black/white pilot silhouette ─────────────────────────
// The on-foot character read at surface scale: a pure-silhouette human
// (reference: classic black poser silhouettes). At 12-13px tall, parametric
// generation muddies the read -- these are HAND-AUTHORED pixel bitmaps
// (string art: '#' = pixel), the standard craft at micro-sprite size, so
// every pixel is eye-tunable. M/F differ by proportion: male = wide
// shoulders + straight drop; female = bob hair + waist pinch + hip flare.
//
// Scale anchor: the buggy reads 32w x 16h px side-on at surface scale
// (ROVER_SCALE 1.15) -- the figure stands slightly under that roofline
// (M 13px, F 12px).
//
// Piece 1 (this file): STANDING IDLE, facings front / side / back, M + F.
// In a mono silhouette the back read equals the front for both cuts (a bob
// is symmetric), so 'back' maps to the front bitmap. Later pieces (walk
// frames, crouch) are additional bitmaps in the same tables.

export const FIGURE = {
  H_M: 13, // male standing height in px at scale 1 (buggy roof is 16)
  H_F: 12, // female reads a hair shorter
};

// ── bitmaps ──
// Rows top->down, '#' = pixel. Front/back: figure centered in the row.
// Side: +x is FORWARD (drawFigure flips for the other heading).
const ART = {
  // male front (locked candidate): 3-wide head merged into 5-wide shoulders
  // (no neck row -- a 1px neck floats the head at this size), V-taper to a
  // 3-wide waist+hip band, inseam gap legs, flared boots.
  M_front_A: `
..###..
..###..
.#####.
.#####.
.#####.
..###..
..###..
..#.#..
..#.#..
..#.#..
..#.#..
..#.#..
.##.##.`,
  // male front, even grid: 2-wide head on a straight 4-wide slab drop
  // (no taper -- the male read from head step + leg gap alone).
  M_front_B: `
...##...
...##...
..####..
..####..
..####..
..####..
..####..
..#..#..
..#..#..
..#..#..
..#..#..
..#..#..
.##..##.`,
  // male side: head proud of the spine, 2-deep torso, aligned legs,
  // foot pointing forward.
  M_side_A: `
.###.
.###.
..#..
.##..
.##..
.##..
.##..
.##..
..#..
..#..
..#..
..#..
..###`,
  // female front: hair merged onto the shoulders, 2-row hourglass bands
  // (4 / 2 / 4) -- single-row pinches read as ribs at this size.
  F_front_A: `
...##...
..####..
..####..
..####..
...##...
...##...
..####..
..####..
..#..#..
..#..#..
..#..#..
.##..##.`,
  // female front: hair bells wider than the shoulders, visible neck step.
  F_front_B: `
...##...
..####..
.######.
...##...
..####..
...##...
...##...
..####..
..#..#..
..#..#..
..#..#..
.##..##.`,
  // female side: hair massed behind the skull to the jaw, clean 2-deep
  // torso (a 1px bust hint read as a keyhole notch -- removed; the female
  // profile sells via the hair mass, shorter height, and smaller foot).
  F_side_A: `
.###.
####.
####.
.##..
.##..
.##..
.##..
.##..
..#..
..#..
..#..
..##.`,
};

// ── the LOCKED pick per sex/facing (tuner can preview the alternates) ──
export const FIGURE_PICK = {
  M: { front: 'M_front_A', side: 'M_side_A', back: 'M_front_A' },
  F: { front: 'F_front_A', side: 'F_side_A', back: 'F_front_A' },
};

// parse string art into {h, spans:[{y,x0,x1}]} -- x relative to the row
// center (front/back) so the figure anchors on its centerline; side art
// keeps x from the art's left edge with the anchor under the leg column.
const CACHE = {};
function parse(name) {
  if (CACHE[name]) return CACHE[name];
  const rows = ART[name].trim().split('\n');
  const w = rows[0].length;
  const spans = [];
  for (let y = 0; y < rows.length; y++) {
    let x = 0;
    while (x < w) {
      if (rows[y][x] === '#') {
        const x0 = x;
        while (x < w && rows[y][x] === '#') x++;
        spans.push({ y, x0: x0 - w / 2, x1: x - 1 - w / 2 });
      } else x++;
    }
  }
  return (CACHE[name] = { h: rows.length, spans });
}

export const FIGURE_VARIANTS = Object.keys(ART); // for the tuner's preview

// parsed spans accessor: the tuner, harness, and any later compositor
// bounds-check against this instead of re-parsing the art.
export function figureSpans(name) {
  return parse(name);
}

// ── rasterizer ──
// o = { sex:'M'|'F', facing:'front'|'side'|'back', scale:1, tone:'#0b0d12',
//       flip:false, art:null }   (x,y) = ground anchor at the feet center.
// `art` overrides the locked pick with any FIGURE_VARIANTS name (tuner use).
export function drawFigure(ctx, x, y, o) {
  if (!ctx) return;
  const sex = o.sex || 'M';
  const facing = o.facing || 'front';
  const name = o.art || FIGURE_PICK[sex][facing] || FIGURE_PICK[sex].front;
  const sc = Math.max(1, Math.round(o.scale || 1));
  const flip = o.flip ? -1 : 1;
  const A = parse(name);
  ctx.fillStyle = o.tone || '#0b0d12';
  const ax = Math.round(x);
  const ay = Math.round(y) - A.h * sc; // crown y
  for (let i = 0; i < A.spans.length; i++) {
    const s = A.spans[i];
    const x0 = flip > 0 ? s.x0 : -s.x1 - 1;
    ctx.fillRect(Math.round(ax + x0 * sc), ay + s.y * sc, (s.x1 - s.x0 + 1) * sc, sc);
  }
}
