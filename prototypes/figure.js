// ── THE FIGURE: tiny black/white pilot silhouette ─────────────────────────
// The on-foot character read at surface scale: a near-mono silhouette human
// (reference: classic black poser silhouettes, which carry sparse gray
// interior accents). At this size parametric generation muddies the read --
// these are HAND-AUTHORED pixel bitmaps (string art: '#' = body, '+' =
// accent tone), the standard craft at micro-sprite size, so every pixel is
// eye-tunable.
//
// What v2 learned (v1 read robotic -- Mac's call):
//   - rigid symmetry is the tell: the human read comes from MINIMAL
//     asymmetry on a clean anatomical base -- head tilt, sloped shoulders,
//     one free arm with a 1px gap, weight on one leg (contrapposto)
//   - a 1px neck floats the head; necks are 2px or chin-merged
//   - side profiles tolerate at most ~2 contour breaks; more reads lumpy
//   - the accent tone is the strongest read at this size: a 1px visor
//     gives the male a gaze direction, a bang-swept 3px face under the
//     hair makes the female head unmistakable
//
// Scale anchor: the buggy reads 32w x 16h px side-on at surface scale
// (ROVER_SCALE 1.15) -- the figure stands just under that roofline
// (M 14px, F 13px).
//
// Piece 1: STANDING IDLE, facings front / side / back, M + F. The fronts
// are asymmetric, so the BACK is the front flipped horizontally with the
// accents rendered as body (hair/helmet covers the face from behind) --
// no separate back art. Later pieces (walk frames, crouch) are additional
// bitmaps in this table.

export const FIGURE = {
  H_M: 14, // male standing height in px at scale 1 (buggy roof is 16)
  H_F: 13, // female reads a hair shorter
};

// ── bitmaps ──
// Rows top->down. '#' = body tone, '+' = accent tone, '.' = empty.
// Front: figure roughly centered, weight axis leaning viewer-right.
// Side: +x is FORWARD (drawFigure flips for the other heading).
const ART = {
  // male front: tilted 3-wide head with a 1px visor, sloped shoulders,
  // free left arm (1px gap) with the hand at the hip, right arm merged
  // (hand-in-pocket), waist break on the right contour, weight stance.
  M_front: `
....##..
...#+#..
...##...
..#####.
.######.
.#.####.
.#.####.
.#.###..
.#..###.
....#.#.
....#.#.
....#.#.
....#.#.
...##.##`,
  // male side: head proud of the spine with the visor px, 2-deep torso,
  // single butt-nub contour break, forward foot.
  M_side: `
.###.
.#+#.
..#..
.##..
.##..
.##..
.##..
.##..
###..
..#..
..#..
..#..
..#..
..###`,
  // female front: bob hair framing a bang-swept face (the 3 accent px),
  // hair massed onto the shoulders, free left arm, waist taper into a
  // cocked-hip flare, weight stance.
  F_front: `
...##...
..#++#..
..##+#..
..####..
.#####..
.#.###..
.#..##..
..#####.
....#.#.
....#.#.
....#.#.
....#.#.
...##.#.`,
  // female side: hair massed behind the skull to the jaw, face accent px,
  // butt-nub break, smaller forward foot.
  F_side: `
.###.
##+#.
####.
.##..
.##..
.##..
.##..
###..
..#..
..#..
..#..
..#..
..##.`,
};

// art slot per sex/facing ('back' resolves to front + flip + accent fill)
export const FIGURE_PICK = {
  M: { front: 'M_front', side: 'M_side', back: 'M_front' },
  F: { front: 'F_front', side: 'F_side', back: 'F_front' },
};

// parse string art into {h, spans:[{y,x0,x1,t}]} -- t: 0 body, 1 accent.
// x is relative to the art's horizontal center (px centers at x+0.5).
const CACHE = {};
function parse(name) {
  if (CACHE[name]) return CACHE[name];
  const rows = ART[name].trim().split('\n');
  const w = rows[0].length;
  const spans = [];
  for (let y = 0; y < rows.length; y++) {
    let x = 0;
    while (x < w) {
      const c = rows[y][x];
      if (c === '#' || c === '+') {
        const t = c === '+' ? 1 : 0;
        const x0 = x;
        while (x < w && rows[y][x] === c) x++;
        spans.push({ y, x0: x0 - w / 2, x1: x - 1 - w / 2, t });
      } else x++;
    }
  }
  return (CACHE[name] = { h: rows.length, spans });
}

export const FIGURE_VARIANTS = Object.keys(ART); // for the tuner/harness

// parsed spans accessor: the tuner, harness, and any later compositor
// bounds-check against this instead of re-parsing the art.
export function figureSpans(name) {
  return parse(name);
}

// ── rasterizer ──
// o = { sex:'M'|'F', facing:'front'|'side'|'back', scale:1,
//       tone:'#0b0d12', accent:'#5f6876', flip:false, art:null }
// (x,y) = ground anchor at the feet center. `art` overrides the slot pick
// with any FIGURE_VARIANTS name (tuner use). 'back' uses the front art
// flipped, with accent spans rendered in the body tone.
export function drawFigure(ctx, x, y, o) {
  if (!ctx) return;
  const sex = o.sex || 'M';
  const facing = o.facing || 'front';
  const isBack = facing === 'back';
  const name = o.art || FIGURE_PICK[sex][facing] || FIGURE_PICK[sex].front;
  const sc = Math.max(1, Math.round(o.scale || 1));
  const flip = (o.flip ? -1 : 1) * (isBack ? -1 : 1);
  const A = parse(name);
  const body = o.tone || '#0b0d12';
  const accent = isBack ? body : o.accent || '#5f6876';
  const ax = Math.round(x);
  const ay = Math.round(y) - A.h * sc; // crown y
  for (let i = 0; i < A.spans.length; i++) {
    const s = A.spans[i];
    const x0 = flip > 0 ? s.x0 : -s.x1 - 1;
    ctx.fillStyle = s.t ? accent : body;
    ctx.fillRect(Math.round(ax + x0 * sc), ay + s.y * sc, (s.x1 - s.x0 + 1) * sc, sc);
  }
}
