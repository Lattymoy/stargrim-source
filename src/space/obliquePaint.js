// ── OBLIQUE PAINT (Settlement Arc S4) -- the game's oblique projection and
// face painter, single-homed. The constants are the sprite pipeline's own
// (tools/cavern-spritebake.mjs; the building tuner shows the same math so the
// tuner shows the baked look) -- they live HERE now and consumers import them
// rather than carrying copies that drift.
//
// Everything is pure and ctx-agnostic: paintFaces takes any 2D-context-like
// (an OffscreenCanvas ctx in the settlement worker, a DOM ctx in a tuner, a
// recording stub in the gates).

export const DEPTH_K = 0.6;
export const HEIGHT_K = 0.86;
export const LIGHT = (() => {
  const v = [-0.42, -0.58, 0.7];
  const m = Math.hypot(...v);
  return v.map((c) => c / m);
})();

/** Project a world point at a yaw into sprite space (sx right, sy down). */
export function project(p, yaw = 0) {
  const c = Math.cos(yaw),
    s = Math.sin(yaw);
  const x = p[0] * c - p[1] * s;
  const depth = p[0] * s + p[1] * c;
  return { sx: x, sy: depth * DEPTH_K - p[2] * HEIGHT_K, depth };
}

/** The palette shade step for a face under the fixed light. */
export function shadeStep(face) {
  if (face.emit > 0.5) return 5; // emissive pins bright, ignores the sun
  const d = face.n[0] * LIGHT[0] + face.n[1] * LIGHT[1] + face.n[2] * LIGHT[2];
  const lam = (d * 0.5 + 0.5) * 5;
  const bias = (face.step - 2.5) * 0.55;
  return Math.max(0, Math.min(5, Math.round(lam + bias)));
}

/** Projected bounds of a face set at a yaw: { minX, minY, maxX, maxY } in
 *  sprite units, plus the anchor -- where world (0, 0, 0) projects -- so a
 *  runtime blit can place the sprite by its base point. */
export function spriteBounds(faces, yaw = 0) {
  let minX = Infinity,
    minY = Infinity,
    maxX = -Infinity,
    maxY = -Infinity;
  for (const f of faces)
    for (const v of f.p) {
      const q = project(v, yaw);
      if (q.sx < minX) minX = q.sx;
      if (q.sx > maxX) maxX = q.sx;
      if (q.sy < minY) minY = q.sy;
      if (q.sy > maxY) maxY = q.sy;
    }
  const o = project([0, 0, 0], yaw);
  return { minX, minY, maxX, maxY, anchorX: o.sx - minX, anchorY: o.sy - minY };
}

/**
 * Paint faces back-to-front into a 2D context. `palette` is a
 * structurePalette table (palette[slot][step] -> [r,g,b]); `pix` scales
 * sprite units to pixels; (ox, oy) is the pixel position of sprite-space
 * (minX, minY) -- pass the negated bounds to draw at the canvas origin.
 */
export function paintFaces(ctx, faces, palette, { yaw = 0, pix = 1, ox = 0, oy = 0 } = {}) {
  const list = faces
    .map((f) => {
      const pts = f.p.map((v) => project(v, yaw));
      let d = 0;
      for (const p of pts) d += p.depth;
      return { f, pts, d: d / pts.length };
    })
    .sort((a, b) => a.d - b.d);
  ctx.imageSmoothingEnabled = false;
  for (const { f, pts } of list) {
    const c = palette[f.slot][shadeStep(f)];
    ctx.fillStyle = `rgb(${c[0]},${c[1]},${c[2]})`;
    ctx.strokeStyle = ctx.fillStyle;
    ctx.lineWidth = 1;
    ctx.beginPath();
    pts.forEach((p, i) => {
      const X = ox + p.sx * pix,
        Y = oy + p.sy * pix;
      if (i === 0) ctx.moveTo(X, Y);
      else ctx.lineTo(X, Y);
    });
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }
  return list.length;
}

/** Shelf-pack rects (w, h) into an atlas. Returns { w, h, at: [{x, y}] } in
 *  input order. Pure, deterministic: sorted by height internally but placed
 *  results map back to the caller's order. */
export function shelfPack(sizes, maxW = 2048, pad = 1) {
  const order = sizes.map((s, i) => ({ ...s, i })).sort((a, b) => b.h - a.h);
  const at = new Array(sizes.length);
  let x = 0,
    y = 0,
    rowH = 0,
    w = 0;
  for (const s of order) {
    if (x + s.w + pad > maxW && x > 0) {
      x = 0;
      y += rowH + pad;
      rowH = 0;
    }
    at[s.i] = { x, y };
    x += s.w + pad;
    if (s.h > rowH) rowH = s.h;
    if (x > w) w = x;
  }
  return { w: Math.max(1, w), h: Math.max(1, y + rowH), at };
}
