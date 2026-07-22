// ── AN OPEN CAVE, NOT A SUITE OF ROOMS ───────────────────────────────────────
//
// Mac: "caverns should be like open caves. Not formations."
//
// WHAT THE ROOM GENERATOR ACTUALLY BUILDS. `blobRoom` carves a wobbled ellipse --
// `dx*dx + dy*dy <= 1` with two harmonics of angular wobble -- and the layout joins several
// of those with connectors. Three properties follow, and together they are why a cavern
// reads as a dungeon:
//
//   CONVEX. An ellipse has no bays, no peninsulas, no rock intruding into the space. You
//   see the whole room from its doorway.
//   SMOOTH. Two harmonics is a gentle undulation. Rock does not weather at two
//   frequencies; it weathers at all of them.
//   DISCRETE. Rooms are separate grids stitched by corridors, so the space is a graph of
//   places rather than one place.
//
// This carves the OPPOSITE on all three counts: a single continuous cavity whose boundary
// comes from fractal noise, so it pinches, opens out, wraps around pillars and leaves
// alcoves that cannot be seen into from across the room.
//
// The output is the same Uint8Array the module rooms produce (1 = floor, 0 = rock), so it
// drops into the existing composite without the shading or navmesh knowing anything
// changed.
import { mulberry32 } from './modules.js';

/** Value noise on a grid, smoothed -- the base layer the cave is cut from. */
function valueNoise(w, h, cells, rnd) {
  const gw = Math.max(2, Math.ceil(w / cells) + 2);
  const gh = Math.max(2, Math.ceil(h / cells) + 2);
  const g = new Float32Array(gw * gh);
  for (let i = 0; i < g.length; i++) g[i] = rnd();
  return (x, y) => {
    const fx = x / cells,
      fy = y / cells;
    const x0 = Math.floor(fx),
      y0 = Math.floor(fy);
    const tx = fx - x0,
      ty = fy - y0;
    // smoothstep, so the field has no directional creases along the lattice
    const sx = tx * tx * (3 - 2 * tx),
      sy = ty * ty * (3 - 2 * ty);
    const at = (ix, iy) =>
      g[Math.min(gh - 1, Math.max(0, iy)) * gw + Math.min(gw - 1, Math.max(0, ix))];
    const a = at(x0, y0),
      b = at(x0 + 1, y0),
      c = at(x0, y0 + 1),
      d = at(x0 + 1, y0 + 1);
    return (a * (1 - sx) + b * sx) * (1 - sy) + (c * (1 - sx) + d * sx) * sy;
  };
}

/** Keep only the largest connected floor region, so the cave is one walkable space. */
function largestComponent(g, w, h) {
  const seen = new Uint8Array(w * h);
  let best = null;
  let bestN = 0;
  for (let i = 0; i < g.length; i++) {
    if (!g[i] || seen[i]) continue;
    const stack = [i];
    const cells = [];
    seen[i] = 1;
    while (stack.length) {
      const p = stack.pop();
      cells.push(p);
      const x = p % w,
        y = (p / w) | 0;
      if (x > 0 && g[p - 1] && !seen[p - 1]) ((seen[p - 1] = 1), stack.push(p - 1));
      if (x < w - 1 && g[p + 1] && !seen[p + 1]) ((seen[p + 1] = 1), stack.push(p + 1));
      if (y > 0 && g[p - w] && !seen[p - w]) ((seen[p - w] = 1), stack.push(p - w));
      if (y < h - 1 && g[p + w] && !seen[p + w]) ((seen[p + w] = 1), stack.push(p + w));
    }
    if (cells.length > bestN) {
      bestN = cells.length;
      best = cells;
    }
  }
  const out = new Uint8Array(w * h);
  if (best) for (const p of best) out[p] = 1;
  return out;
}

/** One smoothing pass: a cell takes the majority of its neighbourhood. */
function smoothPass(g, w, h, birth, death) {
  const out = new Uint8Array(w * h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      let n = 0;
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          if (!dx && !dy) continue;
          const nx = x + dx,
            ny = y + dy;
          // out of bounds counts as rock, which keeps the cave off the border
          if (nx < 0 || ny < 0 || nx >= w || ny >= h || !g[ny * w + nx]) continue;
          n++;
        }
      const i = y * w + x;
      out[i] = g[i] ? (n >= death ? 1 : 0) : n >= birth ? 1 : 0;
    }
  return out;
}

/**
 * Carve one open cave into a `w x h` grid. Returns a Uint8Array, 1 = floor.
 *
 * `open` is roughly the fraction of the grid that ends up walkable. Below about 0.3 the
 * cave breaks into disconnected pockets and the largest-component filter throws most of
 * it away; above about 0.6 the rock stops intruding and it reads as a big room again.
 */
export function carveOpenCave(w, h, seed, open = 0.46) {
  const rnd = mulberry32(seed >>> 0 || 1);
  // Three octaves. ONE octave is a blob, which is what the room generator already had --
  // the point of the stack is that the boundary is rough at every scale, so a wall looks
  // eaten rather than drawn.
  const n1 = valueNoise(w, h, 9, rnd);
  const n2 = valueNoise(w, h, 4.5, rnd);
  const n3 = valueNoise(w, h, 2.2, rnd);

  const cx = w / 2,
    cy = h / 2;
  const field = new Float32Array(w * h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const v = n1(x, y) * 0.55 + n2(x, y) * 0.3 + n3(x, y) * 0.15;
      // A radial bias keeps the cave off the grid edge without making it a disc: the
      // falloff is gentle and the noise is free to push lobes far out into it.
      const dx = (x - cx) / (w * 0.5),
        dy = (y - cy) / (h * 0.5);
      const edge = Math.min(1, Math.hypot(dx, dy));
      field[y * w + x] = v - Math.pow(edge, 2.4) * 0.55;
    }

  // THRESHOLD BY QUANTILE, not by value. Three smoothed noises sum to a distribution
  // tightly clustered around 0.5, so a fixed cut swings the fill wildly -- asking for 46%
  // returned 4.6%. Taking the value at the `1 - open` quantile makes the requested
  // fraction exact whatever the seed does, which is the difference between a knob that
  // means something and one that has to be re-tuned per change.
  const sorted = Float32Array.from(field).sort();
  const cut = sorted[Math.min(sorted.length - 1, Math.floor((1 - open) * sorted.length))];
  let g = new Uint8Array(w * h);
  for (let i = 0; i < field.length; i++) g[i] = field[i] > cut ? 1 : 0;

  // Two majority passes. The first knocks the noise speckle off; the second settles the
  // boundary into something that reads as a rock face rather than as a dither.
  g = smoothPass(g, w, h, 5, 4);
  g = smoothPass(g, w, h, 5, 4);
  return largestComponent(g, w, h);
}

/** How much of the grid the carve left walkable, and how convex it is. */
export function caveStats(g, w, h) {
  let floor = 0;
  for (let i = 0; i < g.length; i++) if (g[i]) floor++;
  // Perimeter over area: a disc is the minimum for a given area, so the ratio says how
  // much boundary the shape carries -- which is bays, pillars and alcoves.
  let per = 0;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      if (!g[y * w + x]) continue;
      if (x === 0 || !g[y * w + x - 1]) per++;
      if (x === w - 1 || !g[y * w + x + 1]) per++;
      if (y === 0 || !g[(y - 1) * w + x]) per++;
      if (y === h - 1 || !g[(y + 1) * w + x]) per++;
    }
  const r = Math.sqrt(floor / Math.PI);
  return { floor, perimeter: per, rugosity: per / (2 * Math.PI * r || 1) };
}
