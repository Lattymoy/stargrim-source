// Terrain kernel: the canvas-free terrain compute that the main thread and (soon) the
// off-thread terrain worker will share. Pure math + per-surface lighting only -- no DOM, no
// module-wide game state -- so the exact same code can run on either thread and produce
// byte-identical output. Groundwork for the Renderer Performance Arc, where the terrain raster
// is ~93% of frame time and is being moved off the main thread.
//
// First brick: SUN (the lighting source of truth) + computeSun. The big terrain raster
// (renderTerrain + its ~25 pure field/noise helpers) lands here next, threaded off the
// per-surface state it currently reads from surfaceWorld.

// ── SUN: one source of truth. time-of-day drives azimuth/elevation/colour ──
export const SUN = {
  dir: [0, 0, 1],
  az: 0,
  el: 1,
  day: 1,
  intensity: 1,
  ambient: 0.3,
  lightCol: [255, 255, 255],
  skyCol: [18, 20, 30],
};

// Recompute SUN from a fixed time-of-day (tod: 0 = dawn, 0.5 = noon, 1 = dusk). Mutates SUN in
// place so every existing reference to it stays valid across both threads.
export function computeSun(tod) {
  const t = tod < 0 ? 0 : tod > 1 ? 1 : tod;
  const day = Math.sin(t * Math.PI);
  SUN.day = day;
  const el = 0.12 + day * 1.26;
  const az = (t - 0.5) * 2.1;
  const ce = Math.cos(el),
    se = Math.sin(el);
  SUN.dir = [Math.cos(az) * ce, Math.sin(az) * ce, se];
  SUN.az = az;
  SUN.el = el;
  SUN.intensity = 0.5 + 0.6 * day;
  SUN.ambient = 0.2 + 0.16 * day;
  SUN.lightCol = [255, (160 + 95 * day) | 0, (110 + 140 * day) | 0];
  const w = 1 - day;
  SUN.skyCol = [(16 + 46 * w) | 0, (20 + 22 * w + 10 * day) | 0, (32 + 10 * w + 24 * day) | 0];
}

// ── shared pure noise + helpers (moved verbatim from surfaceWorld; byte-identical) ──
export function hash(x, y, s) {
  let h = (x | 0) * 374761393 + (y | 0) * 668265263 + (s | 0) * 144124211;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
export function vnoise(x, y, s) {
  const x0 = Math.floor(x),
    y0 = Math.floor(y),
    fx = x - x0,
    fy = y - y0;
  const a = hash(x0, y0, s),
    b = hash(x0 + 1, y0, s),
    c = hash(x0, y0 + 1, s),
    d = hash(x0 + 1, y0 + 1, s);
  const sx = fx * fx * (3 - 2 * fx),
    sy = fy * fy * (3 - 2 * fy);
  return (a * (1 - sx) + b * sx) * (1 - sy) + (c * (1 - sx) + d * sx) * sy;
}
export function fbm(x, y, s) {
  return (
    vnoise(x, y, s) * 0.6 +
    vnoise(x * 2.1, y * 2.1, s + 9) * 0.3 +
    vnoise(x * 4.3, y * 4.3, s + 17) * 0.1
  );
}

// ridged noise: peaks (=1) along the v=0.5 contours -> connected ridgelines, valleys between
export function ridged(x, y, s) {
  return 1 - Math.abs(vnoise(x, y, s) - 0.5) * 2;
}
export function ihash(i, j, s) {
  let n = (i * 374761393 + j * 668265263 + s * 1442695041) | 0;
  n = (n ^ (n >>> 13)) | 0;
  n = (n * 1274126177) | 0;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}
export function ss(a, b, x) {
  let t = (x - a) / (b - a);
  if (t < 0) t = 0;
  else if (t > 1) t = 1;
  return t * t * (3 - 2 * t);
}
export function cellEdge(wx, wy, cs, s) {
  const u = wx / cs,
    v = wy / cs;
  const gx = Math.floor(u),
    gy = Math.floor(v);
  let f1 = 1e9,
    f2 = 1e9;
  for (let oy = -1; oy <= 1; oy++) {
    for (let ox = -1; ox <= 1; ox++) {
      const cx = gx + ox,
        cy = gy + oy;
      const hsh = ihash(cx, cy, s);
      const px = cx + hsh;
      const py = cy + ((hsh * 1.7 + 0.37) % 1); // second coord from the same hash (cheap)
      const dx = u - px,
        dy = v - py;
      const d = dx * dx + dy * dy;
      if (d < f1) {
        f2 = f1;
        f1 = d;
      } else if (d < f2) {
        f2 = d;
      }
    }
  }
  return (Math.sqrt(f2) - Math.sqrt(f1)) * cs;
}

export function mixc(a, b, t) {
  return [
    Math.round(a[0] + (b[0] - a[0]) * t),
    Math.round(a[1] + (b[1] - a[1]) * t),
    Math.round(a[2] + (b[2] - a[2]) * t),
  ];
}
