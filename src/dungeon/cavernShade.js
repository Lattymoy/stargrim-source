// ── THE CAVERN'S SHADING PRIMITIVES ──────────────────────────────────────────────────────
// Cavern Integration Arc, Phase 0, slice 1. Extracted VERBATIM from the walk view in
// prototypes/layout-builder.html: the same bytes, moved, with the prototype importing them
// back so there is exactly one copy and the prototype keeps working as the tuning surface.
//
// This slice is the pipeline's pure half -- the maths, the noise and the colour work, none of
// which touches world state. The material layer, the day clock and shadeRGB itself follow in
// their own slices, because they read the composite, the biome and the openings and need a
// context to be handed rather than a module to be imported.
//
// Every slice is verified by test-harness/cavern-frame.mjs: one pinned frame captured as raw
// pixels before and after, diffed byte for byte. A move that changes the picture fails.

export function smooth(t) {
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  return t * t * (3 - 2 * t);
}

export function hash2(x, y) {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return s - Math.floor(s);
}

export function ihash(x, y) {
  let n = (x * 374761393 + y * 668265263) | 0;
  n = Math.imul(n ^ (n >>> 13), 1274126177) | 0;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

export function norm3(x, y, z) {
  const m = Math.hypot(x, y, z) || 1;
  return [x / m, y / m, z / m];
}

export function rampRGB(rgb, t) {
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  const f = t * (rgb.length - 1),
    i = Math.floor(f),
    fr = f - i;
  const a = rgb[i],
    b = rgb[Math.min(i + 1, rgb.length - 1)];
  return [a[0] + (b[0] - a[0]) * fr, a[1] + (b[1] - a[1]) * fr, a[2] + (b[2] - a[2]) * fr];
}

// cheap bilinear value noise (hash2 is [0,1))
export function vn(x, y) {
  const xi = Math.floor(x),
    yi = Math.floor(y),
    xf = x - xi,
    yf = y - yi;
  const u = xf * xf * (3 - 2 * xf),
    v = yf * yf * (3 - 2 * yf);
  const a = hash2(xi, yi),
    b = hash2(xi + 1, yi),
    c = hash2(xi, yi + 1),
    d = hash2(xi + 1, yi + 1);
  return a * (1 - u) * (1 - v) + b * u * (1 - v) + c * (1 - u) * v + d * u * v;
}

export function mix3(col, t, g) {
  col[0] = col[0] * (1 - g) + t[0] * g;
  col[1] = col[1] * (1 - g) + t[1] * g;
  col[2] = col[2] * (1 - g) + t[2] * g;
}

// distance to the nearest panel-grid line (1 = mid-panel, 0 = on the seam)
export function seamF(v, P, w) {
  const m = ((v % P) + P) % P,
    d = Math.min(m, P - m);
  return d < w ? d / w : 1;
}
