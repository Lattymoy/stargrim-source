// ─────────────────────────────────────────────────────────────
// Map backdrops (Space Map Arc)
//
// Parallax backdrops for the top-down map views. Each backdrop is a set
// of depth layers that respond to the camera (pan + zoom) at reduced
// strength, so distant things drift slower and barely grow: that gap in
// motion reads as depth. For the GALAXY view the far layer is a scatter
// of distant galaxy-cluster smudges (the neighbours you could fly to),
// over an almost-fixed intergalactic starfield. Seeded + deterministic.
// Drawn directly to the caller's context (opaque base), so the view's
// own content composites on top. See [[Space Map Arc]].
// ─────────────────────────────────────────────────────────────

import { makeRng, childSeed, mixSeed } from './cosmosSeeds.js';

// Distant-cluster tints (loosely by morphology feel: cool spirals, warm
// ellipticals). Picked per cluster from its own sub-seed.
const CLUSTER_TINTS = [
  [150, 180, 255], // cool spiral
  [170, 200, 255],
  [255, 210, 150], // warm elliptical
  [255, 224, 180],
  [150, 220, 255], // icy irregular
  [150, 225, 205], // teal ring
  [210, 190, 255], // violet
];

/**
 * Draw the galaxy view's parallax backdrop onto ctx (fills the whole NxN
 * canvas opaque). Call BEFORE compositing the galaxy itself.
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {number} N  native canvas size
 * @param {object} opts { seed, panX, panY, zoom, rot, tuning, clusters? }
 *   clusters (optional): real neighbours to show instead of synthetic
 *   ones, each { ux, uy, tint:[r,g,b], size, mag } in sky-units [-1.3,1.3].
 */
export function drawGalaxyBackdrop(ctx, N, opts) {
  const T = opts.tuning || {};
  const bright = T.BG_BRIGHT != null ? T.BG_BRIGHT : 1;
  const dustGain = T.BG_DUST != null ? T.BG_DUST : 1;
  const clusterCount = Math.max(0, Math.round(T.BG_CLUSTERS != null ? T.BG_CLUSTERS : 8));
  const parallax = T.BG_PARALLAX != null ? T.BG_PARALLAX : 1;
  const seed = opts.seed >>> 0 || 1;
  const panX = opts.panX || 0;
  const panY = opts.panY || 0;
  const zoom = opts.zoom != null ? opts.zoom : 1;
  // Canvas may be non-square (full-screen PC). Width/height default to N (square).
  // The unit scale stays tied to the HEIGHT (half) so the field/galaxy alignment is
  // unchanged; the centre is the canvas centre, and stars/clusters spread across the
  // full width so there are no empty bars beside the galaxy on wide screens.
  const w = opts.w || N;
  const h = opts.h || N;
  const half = h / 2;
  const cxp = w / 2;
  const cyp = h / 2;

  // Resting position of a sky-unit point (ux,uy) under a parallax layer.
  // panFactor < 1 -> drifts slower than the foreground; zoomFactor < 1 ->
  // barely grows when you zoom in. Both sell "this is far behind".
  // PARALLAX FIGHTS PIXEL LOCK, and this is where it shows. Each layer moves at
  // a FRACTION of the pan, so even a camera snapped to whole pixels hands this
  // function a fractional layer offset — and the stars then flip pixels at their
  // own thresholds rather than the frame's. Measured: 348 pixels still moving
  // under a tenth-pixel pan after the camera itself was snapped.
  // Rounding the layer offset (not just the final position) is what fixes it:
  // the parallax is preserved, it simply steps like everything else.
  const place = (ux, uy, panFactor, zoomFactor) => {
    const z = 1 + (zoom - 1) * zoomFactor;
    const k = half * zoom * panFactor * parallax;
    const offX = Math.round(panX * k);
    const offY = Math.round(panY * k);
    return [cxp + ux * half - offX, cyp + uy * half - offY, z];
  };

  // ── Base deep-space fill + faint intergalactic glow (BG_HALO, skippable) ──
  if (opts.fillBase !== false) {
    ctx.fillStyle = '#03040b';
    ctx.fillRect(0, 0, w, h);
  }
  const haloGain = T.BG_HALO != null ? T.BG_HALO : 1;
  if (haloGain > 0) {
    const glow = ctx.createRadialGradient(cxp, cyp, h * 0.06, cxp, cyp, h * 0.72);
    glow.addColorStop(0, `rgba(26,30,54,${(0.45 * bright * haloGain).toFixed(3)})`);
    glow.addColorStop(1, 'rgba(2,3,9,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, w, h);
  }

  // ── Far intergalactic starfield (almost fixed: tiny parallax) ──
  // Skippable: when the backdrop base is rendered low-res (unified field), the
  // caller draws the starfield + clusters crisp at full res over the upscaled
  // field instead of baking them in (where upscaling turns 1px stars into blocks).
  const drawPoints = opts.baseOnly !== true;
  // sky-unit half-extent on each axis (≥1.3); wider on the long axis so the field
  // fills the whole canvas with no empty bars on wide (PC full-screen) viewports.
  const exU = Math.max(1.3, (w / h) * 1.3);
  const exV = Math.max(1.3, (h / w) * 1.3);
  if (drawPoints) {
    const sr = makeRng(childSeed(seed, 0xb9f1));
    const stars = Math.floor(w * h * 0.004 * dustGain);
    for (let i = 0; i < stars; i++) {
      const ux = (sr() * 2 - 1) * exU;
      const uy = (sr() * 2 - 1) * exV;
      const [sx, sy] = place(ux, uy, 0.08, 0.05);
      if (sx < 0 || sx >= w || sy < 0 || sy >= h) continue;
      const t = sr();
      // mostly cool-white, a few amber
      const c = t > 0.85 ? [255, 224, 180] : t > 0.6 ? [200, 215, 255] : [225, 230, 245];
      const a = (0.12 + 0.32 * sr()) * bright;
      ctx.fillStyle = `rgba(${c[0]},${c[1]},${c[2]},${a.toFixed(3)})`;
      ctx.fillRect(sx | 0, sy | 0, 1, 1);
    }
  }

  // ── Distant galaxy-cluster smudges (moderate parallax = mid-depth) ──
  if (drawPoints) {
    const clusters =
      opts.clusters && opts.clusters.length
        ? opts.clusters.slice(0, clusterCount)
        : synthClusters(seed, clusterCount);
    ctx.imageSmoothingEnabled = false;
    const aspx = Math.max(1, w / h); // spread clusters across the wider axis
    for (const cl of clusters) {
      const [sx, sy, z] = place(cl.ux * aspx, cl.uy, 0.24, 0.3);
      const R = Math.max(3, cl.size * h * 0.5 * z);
      if (sx < -R || sx > w + R || sy < -R || sy > h + R) continue;
      const tint = cl.tint || [180, 195, 255];
      const a = Math.min(0.9, (0.22 + 0.5 * cl.mag) * bright);

      ctx.save();
      ctx.translate(sx, sy);
      ctx.rotate(cl.ang);
      ctx.scale(1, cl.squash);
      const grd = ctx.createRadialGradient(0, 0, 0, 0, 0, R);
      grd.addColorStop(0, `rgba(${tint[0]},${tint[1]},${tint[2]},${a.toFixed(3)})`);
      grd.addColorStop(0.45, `rgba(${tint[0]},${tint[1]},${tint[2]},${(a * 0.35).toFixed(3)})`);
      grd.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = grd;
      ctx.fillRect(-R, -R, R * 2, R * 2);
      ctx.restore();

      // brighter nucleus (drawn unsquashed so it stays a point)
      const nb = Math.min(1, a + 0.2);
      ctx.fillStyle = `rgba(255,250,235,${(nb * 0.8).toFixed(3)})`;
      ctx.fillRect((sx | 0) - 1, (sy | 0) - 1, 2, 2);
    }
  }
}

/**
 * Draw the universe view's parallax deep-field backdrop onto ctx (fills
 * the whole NxN canvas opaque, including the vignette). Call BEFORE the
 * navigable galaxies. Two endless cell-hashed layers (a slow far
 * starfield and dimmer distant galaxy smudges) drift at a fraction of
 * the camera pan, so the navigable galaxies read as the near layer.
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {number} N
 * @param {object} opts { seed, panX, panY, zoom, span, tuning }
 */
export function drawUniverseBackdrop(ctx, N, opts) {
  const T = opts.tuning || {};
  const bright = T.BG_BRIGHT != null ? T.BG_BRIGHT : 1;
  const dustGain = T.BG_DUST != null ? T.BG_DUST : 1;
  const farGain = T.BG_FAR != null ? T.BG_FAR : 1;
  const parallax = T.BG_PARALLAX != null ? T.BG_PARALLAX : 1;
  const seed = opts.seed >>> 0 || 1;
  const panX = opts.panX || 0;
  const panY = opts.panY || 0;
  const zoom = opts.zoom != null ? opts.zoom : 1;
  const span = opts.span || 6;
  const w = opts.w || N;
  const h = opts.h || N;
  const cxp = w / 2;
  const cyp = h / 2;
  const ppu = (h * zoom) / span;

  // ── Base deep-space fill + vignette ──
  ctx.fillStyle = '#03040a';
  ctx.fillRect(0, 0, w, h);
  const vg = ctx.createRadialGradient(cxp, cyp, h * 0.1, cxp, cyp, h * 0.72);
  vg.addColorStop(0, `rgba(18,20,38,${(0.5 * bright).toFixed(3)})`);
  vg.addColorStop(1, 'rgba(2,3,8,0)');
  ctx.fillStyle = vg;
  ctx.fillRect(0, 0, w, h);

  // ── Cosmic web: the universe's large-scale structure. Each web cell has one
  // anchor node (deterministic); faint filaments connect each node to its right
  // and down neighbours, with a soft glow at the nodes — so galaxies sit within
  // bright filaments threading dark voids. Deep parallax (slow drift = far). ──
  const webGain = T.BG_WEB != null ? T.BG_WEB : 1;
  if (webGain > 0) {
    const panFactor = 0.4;
    const cellW = 1.6;
    const offX = panX * panFactor * parallax;
    const offY = panY * panFactor * parallax;
    const hw = span / (2 * zoom);
    const c0x = Math.floor((offX - hw - cellW) / cellW);
    const c1x = Math.floor((offX + hw + cellW) / cellW);
    const c0y = Math.floor((offY - hw - cellW) / cellW);
    const c1y = Math.floor((offY + hw + cellW) / cellW);
    if ((c1x - c0x + 1) * (c1y - c0y + 1) <= 4000) {
      // anchor (world px) for a web cell — jittered toward the cell centre so
      // filaments aren't a regular grid.
      const anchor = (cx, cy) => {
        const rng = makeRng(mixSeed(seed, cx >>> 0, cy >>> 0, 0xc0b3eb));
        const wx = (cx + 0.2 + rng() * 0.6) * cellW;
        const wy = (cy + 0.2 + rng() * 0.6) * cellW;
        return [cxp + (wx - offX) * ppu, cyp + (wy - offY) * ppu, 0.5 + rng() * 0.5];
      };
      ctx.lineCap = 'round';
      for (let cy = c0y; cy <= c1y; cy++) {
        for (let cx = c0x; cx <= c1x; cx++) {
          const [ax, ay, am] = anchor(cx, cy);
          // strands to right + down neighbours (each edge drawn once)
          for (const [nx, ny] of [
            [cx + 1, cy],
            [cx, cy + 1],
            [cx + 1, cy + 1],
          ]) {
            const [bx, by, bm] = anchor(nx, ny);
            const fa = 0.05 * webGain * bright * Math.min(am, bm);
            const grd = ctx.createLinearGradient(ax, ay, bx, by);
            grd.addColorStop(0, `rgba(120,140,210,${fa.toFixed(3)})`);
            grd.addColorStop(0.5, `rgba(90,110,180,${(fa * 0.7).toFixed(3)})`);
            grd.addColorStop(1, `rgba(120,140,210,${fa.toFixed(3)})`);
            ctx.strokeStyle = grd;
            ctx.lineWidth = (0.6 + 1.4 * Math.min(am, bm)) * Math.max(1, ppu * 0.02);
            ctx.beginPath();
            ctx.moveTo(ax, ay);
            ctx.lineTo(bx, by);
            ctx.stroke();
          }
          // node glow at the filament intersection
          const R = (3 + 7 * am) * Math.max(0.5, Math.min(2.2, ppu * 0.04));
          const ng = ctx.createRadialGradient(ax, ay, 0, ax, ay, R);
          ng.addColorStop(0, `rgba(150,170,235,${(0.18 * webGain * bright * am).toFixed(3)})`);
          ng.addColorStop(1, 'rgba(40,50,90,0)');
          ctx.fillStyle = ng;
          ctx.fillRect(ax - R, ay - R, R * 2, R * 2);
        }
      }
    }
  }

  // Endless cell-hashed layer: items live in world space, but the camera
  // offset is scaled by panFactor so the layer drifts slower (= deeper).
  const layer = (salt, panFactor, cellW, density, render) => {
    const offX = panX * panFactor * parallax;
    const offY = panY * panFactor * parallax;
    // visible world half-extents: ppu ties to height, so X is wider by w/h.
    const hwx = ((span / (2 * zoom)) * w) / h;
    const hwy = span / (2 * zoom);
    const c0x = Math.floor((offX - hwx - cellW) / cellW);
    const c1x = Math.floor((offX + hwx + cellW) / cellW);
    const c0y = Math.floor((offY - hwy - cellW) / cellW);
    const c1y = Math.floor((offY + hwy + cellW) / cellW);
    if ((c1x - c0x + 1) * (c1y - c0y + 1) > 6000) return; // degrade gracefully if zoomed way out
    for (let cy = c0y; cy <= c1y; cy++) {
      for (let cx = c0x; cx <= c1x; cx++) {
        const rng = makeRng(mixSeed(seed, cx >>> 0, cy >>> 0, salt));
        let cnt = Math.floor(density);
        if (rng() < density - cnt) cnt++;
        for (let i = 0; i < cnt; i++) {
          const wx = (cx + rng()) * cellW;
          const wy = (cy + rng()) * cellW;
          const sx = cxp + (wx - offX) * ppu;
          const sy = cyp + (wy - offY) * ppu;
          if (sx < -8 || sx > w + 8 || sy < -8 || sy > h + 8) continue;
          render(sx, sy, rng);
        }
      }
    }
  };

  // Far starfield: slow parallax, single faint pixels.
  layer(0x5747, 0.15, 0.4, 3 * dustGain, (sx, sy, rng) => {
    const t = rng();
    const c = t > 0.88 ? [255, 224, 180] : t > 0.62 ? [200, 215, 255] : [225, 230, 245];
    const a = (0.1 + 0.3 * rng()) * bright;
    ctx.fillStyle = `rgba(${c[0]},${c[1]},${c[2]},${a.toFixed(3)})`;
    ctx.fillRect(sx | 0, sy | 0, 1, 1);
  });

  // Distant galaxy smudges: mid parallax, small + dim (unreachable depth).
  layer(0x9c3d, 0.32, 1.4, 0.7 * farGain, (sx, sy, rng) => {
    const tint = CLUSTER_TINTS[(rng() * CLUSTER_TINTS.length) | 0];
    const R = 2 + rng() * 4;
    const a = (0.12 + 0.3 * rng()) * bright;
    const grd = ctx.createRadialGradient(sx, sy, 0, sx, sy, R);
    grd.addColorStop(0, `rgba(${tint[0]},${tint[1]},${tint[2]},${a.toFixed(3)})`);
    grd.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = grd;
    ctx.fillRect(sx - R, sy - R, R * 2, R * 2);
  });
}

// Synthetic distant clusters seeded from the galaxy seed (used when the
// caller doesn't supply real universe neighbours). Spread around the sky,
// small and dim so they read as far away.
function synthClusters(seed, count) {
  const rng = makeRng(childSeed(seed, 0xc1a7));
  const out = [];
  for (let i = 0; i < count; i++) {
    const ang0 = rng() * Math.PI * 2;
    const rad = 0.35 + rng() * 0.95; // sky radius from center
    out.push({
      ux: Math.cos(ang0) * rad,
      uy: Math.sin(ang0) * rad,
      tint: CLUSTER_TINTS[(rng() * CLUSTER_TINTS.length) | 0],
      size: 0.05 + rng() * 0.09, // small
      mag: 0.3 + rng() * 0.6,
      ang: rng() * Math.PI,
      squash: 0.4 + rng() * 0.5,
    });
  }
  return out;
}
