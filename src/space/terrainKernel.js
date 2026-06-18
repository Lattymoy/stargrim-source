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
