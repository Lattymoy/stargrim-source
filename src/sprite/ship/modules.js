// ─────────────────────────────────────────────────────────────────
// Ship Modules - the swappable pieces a ship is assembled from.
//
// Each module exposes a `top(grid, layout, P, spec)` and a
// `side(grid, layout, P, spec)` pass. A pass does the module's full
// job: silhouette + shade + features, all self-contained. compose.js
// runs the modules in z-order; a later module's pixels overwrite an
// earlier one's where they overlap. That overwrite IS the layering
// (wing roots vanish under the hull, the canopy sits on top, etc.).
//
// "Modular" = swap a module's params (or omit it) and the rest is
// untouched. No module reads another module's geometry; they all read
// the shared layout from anatomy.computeLayout().
//
// Shading follows the body pipeline's grammar: BASE fill, symmetric
// edge falloff (outer columns -> SHADOW/MID_SHADOW), and plane accents
// (LIGHT where a plane faces the light, RIM for the brightest catch).
// ─────────────────────────────────────────────────────────────────

import { T } from './palette.js';
import { clamp, clamp01, mix, hash } from './anatomy.js';

// ─── Raster helpers ──────────────────────────────────────────────

function setSpan(grid, y, x0, x1, color) {
  const a = Math.min(x0, x1);
  const b = Math.max(x0, x1);
  for (let x = a; x <= b; x++) grid.set(x, y, color);
}

/** Filled disc (used for top-view nozzle housings + nav lights). */
function disc(grid, cx, cy, r, color) {
  const rr = r * r + r * 0.5;
  for (let dy = -r; dy <= r; dy++) {
    for (let dx = -r; dx <= r; dx++) {
      if (dx * dx + dy * dy <= rr) grid.set(cx + dx, cy + dy, color);
    }
  }
}

/** Filled axis-aligned ellipse (canopy). halfW/halfH are radii. */
function ellipse(grid, cx, cy, halfW, halfH, color) {
  const hw = Math.max(0.5, halfW);
  const hh = Math.max(0.5, halfH);
  for (let dy = -Math.ceil(hh); dy <= Math.ceil(hh); dy++) {
    for (let dx = -Math.ceil(hw); dx <= Math.ceil(hw); dx++) {
      const nx = dx / hw;
      const ny = dy / hh;
      if (nx * nx + ny * ny <= 1.0) grid.set(cx + dx, cy + dy, color);
    }
  }
}

/** Scanline-fill a triangle given three [x,y] verts (sprite coords). */
function triFill(grid, p0, p1, p2, color) {
  const ys = [p0[1], p1[1], p2[1]];
  const yMin = Math.floor(Math.min(...ys));
  const yMax = Math.ceil(Math.max(...ys));
  const edges = [
    [p0, p1],
    [p1, p2],
    [p2, p0],
  ];
  for (let y = yMin; y <= yMax; y++) {
    const xs = [];
    for (const [a, b] of edges) {
      const ay = a[1];
      const by = b[1];
      if (ay === by) continue;
      const lo = Math.min(ay, by);
      const hi = Math.max(ay, by);
      if (y + 0.0 < lo || y + 0.0 > hi) continue;
      const t = (y - ay) / (by - ay);
      xs.push(a[0] + (b[0] - a[0]) * t);
    }
    if (xs.length < 2) continue;
    xs.sort((m, n) => m - n);
    setSpan(grid, y, Math.round(xs[0]), Math.round(xs[xs.length - 1]), color);
  }
}

// ═════════════════════════════════════════════════════════════════
// HULL
// ═════════════════════════════════════════════════════════════════

const PANEL_FRACS = [0.42, 0.7];

function hullTop(grid, layout, P) {
  const t = layout.top;
  const L = t.hullY1 - t.hullY0;
  const h = P.hull;

  for (let y = t.hullY0; y <= t.hullY1; y++) {
    const halfF = t.halfAt(y);
    if (halfF < 0) continue;
    const half = Math.max(0, Math.round(halfF));
    const frac = (y - t.hullY0) / L; // 0 tail -> 1 nose

    // Base fill, with the stern reading a touch darker (back-lit).
    const fill = frac < 0.16 ? h[T.MID_SHADOW] : h[T.BASE];
    setSpan(grid, y, -half, half, fill);

    // Symmetric edge falloff.
    if (half >= 2) {
      grid.set(-half, y, h[T.SHADOW]);
      grid.set(half, y, h[T.SHADOW]);
      grid.set(-(half - 1), y, h[T.MID_SHADOW]);
      grid.set(half - 1, y, h[T.MID_SHADOW]);
    }

    // Keel spine catches light along the forward two-thirds.
    if (frac > 0.18) grid.set(0, y, h[T.LIGHT]);
    if (frac > 0.55 && half >= 1) {
      grid.set(-1, y, h[T.LIGHT]);
      grid.set(1, y, h[T.LIGHT]);
    }
  }

  // Panel seams: short dark plating divisions, inset from the edges and
  // broken at the spine (a full-width line reads as a stacked box).
  for (const pf of PANEL_FRACS) {
    const y = Math.round(t.hullY0 + pf * L);
    const half = Math.max(0, Math.round(t.halfAt(y)));
    if (half >= 4) {
      setSpan(grid, y, -(half - 2), -2, h[T.DEEP]);
      setSpan(grid, y, 2, half - 2, h[T.DEEP]);
    }
  }

  // Nose tip: brightest catch.
  const tip = t.hullY1;
  grid.set(0, tip, h[T.RIM]);
  if (t.halfAt(tip - 1) >= 0) grid.set(0, tip - 1, h[T.RIM]);
}

function hullSide(grid, layout, P) {
  const s = layout.side;
  const h = P.hull;
  const len = s.hullX1 - s.hullX0;

  for (let x = s.hullX0; x <= s.hullX1; x++) {
    const env = s.envAt(x);
    if (!env) continue;
    const bot = Math.round(env.bottom);
    const top = Math.round(env.top);
    const frac = (x - s.hullX0) / len;

    setSpan(grid, x, bot, top, h[T.BASE]);

    // Dorsal ridge LIGHT, keel SHADOW.
    grid.set(x, top, h[T.LIGHT]);
    grid.set(x, bot, h[T.SHADOW]);
    if (top - bot >= 3) grid.set(x, top - 1, h[T.MID_SHADOW]);

    // Stern face is shadowed; nose face is lit.
    if (frac < 0.12) setSpan(grid, x, bot, top, h[T.SHADOW]);
  }

  // Hull trim stripe (a painted accent line in the forward half).
  const a = P.accent;
  for (let x = s.hullX0; x <= s.hullX1; x++) {
    const env = s.envAt(x);
    if (!env) continue;
    const frac = (x - s.hullX0) / len;
    if (frac < 0.3 || frac > 0.92) continue;
    const y = Math.round(mix(env.bottom, env.top, 0.62));
    grid.set(x, y, a[T.BASE]);
  }

  // Vertical panel seams: short mid-height ticks (a full-height bar
  // makes the hull read as a stack of boxes).
  for (const pf of PANEL_FRACS) {
    const x = Math.round(s.hullX0 + pf * len);
    const env = s.envAt(x);
    if (!env) continue;
    const lo = Math.round(mix(env.bottom, env.top, 0.3));
    const hi = Math.round(mix(env.bottom, env.top, 0.75));
    for (let y = lo; y <= hi; y++) grid.set(x, y, h[T.DEEP]);
  }

  // Nose tip RIM.
  const noseEnv = s.envAt(s.hullX1);
  if (noseEnv) grid.set(s.hullX1, Math.round(mix(noseEnv.bottom, noseEnv.top, 0.5)), h[T.RIM]);
}

// ═════════════════════════════════════════════════════════════════
// ENGINES
// ═════════════════════════════════════════════════════════════════

function plumeColorTop(P, k, intensity) {
  // k: 0 at plume tail (halo) -> 1 at throat (hottest).
  const g = P.glow;
  const hot = clamp01(intensity);
  if (k > 0.82) return g[T.RIM];
  if (k > 0.6) return g[mix(T.LIGHT, T.RIM, hot) | 0];
  if (k > 0.38) return g[T.LIGHT];
  if (k > 0.18) return g[T.BASE];
  return g[T.SHADOW];
}

function enginesTop(grid, layout, P, spec) {
  const t = layout.top;
  if (t.plume <= 0) return;
  const h = P.hull;
  const intensity = clamp01(spec.engines.intensity);

  for (const e of t.engines) {
    // Nozzle housing (dark metal disc on the tail face).
    disc(grid, e.cx, e.cy, e.r, h[T.SHADOW]);
    grid.set(e.cx, e.cy, h[T.DEEP]); // throat
    if (e.r >= 2) {
      grid.set(e.cx - e.r, e.cy, h[T.MID_SHADOW]);
      grid.set(e.cx + e.r, e.cy, h[T.MID_SHADOW]);
    }

    // Plume: rows below the throat (toward the bottom of the grid),
    // width tapering, color hot near the throat.
    for (let y = e.cy - 1; y >= 0; y--) {
      const k = y / (e.cy - 1 || 1); // 1 near throat -> 0 at tail
      const w = Math.max(0, Math.round(e.r * k));
      if (w === 0 && k < 0.25) continue;
      setSpan(grid, y, e.cx - w, e.cx + w, plumeColorTop(P, k, intensity));
      // hot core
      if (k > 0.45) grid.set(e.cx, y, P.glow[T.RIM]);
    }
  }
}

function enginesSide(grid, layout, P, spec) {
  const s = layout.side;
  if (s.plume <= 0) return;
  const h = P.hull;
  const g = P.glow;

  const env = s.envAt(s.hullX0);
  if (!env) return;
  const bot = Math.round(env.bottom);
  const top = Math.round(env.top);
  const midY = Math.round((bot + top) / 2);
  const bandHalf = Math.max(1, Math.round((top - bot) / 2)) - 0;

  // Engine block: dark metal face across the tail, with throat marks.
  setSpan(grid, s.hullX0, bot, top, h[T.DEEP]);
  const n = Math.max(1, Math.min(3, spec.engines.count | 0));
  for (let i = 0; i < n; i++) {
    const ty = n === 1 ? midY : Math.round(mix(bot + 1, top - 1, i / (n - 1)));
    grid.set(s.hullX0, ty, g[T.LIGHT]); // glowing throat in the block
  }

  // One coherent flame, flush to the block, tapering in length + height.
  for (let x = s.hullX0; x >= s.hullX0 - s.plume; x--) {
    const k = (x - (s.hullX0 - s.plume)) / (s.plume || 1); // 0 tail tip -> 1 throat
    const hh = Math.max(0, Math.round(mix(0, bandHalf, k)));
    const col = k > 0.78 ? g[T.RIM] : k > 0.5 ? g[T.LIGHT] : k > 0.25 ? g[T.BASE] : g[T.SHADOW];
    setSpan(grid, x, midY - hh, midY + hh, col);
    if (k > 0.55 && k < 0.95) grid.set(x, midY, g[T.RIM]); // hot core line
  }
}

// ═════════════════════════════════════════════════════════════════
// COCKPIT
// ═════════════════════════════════════════════════════════════════

function cockpitTop(grid, layout, P, spec) {
  const t = layout.top;
  const gl = P.glass;
  const c = t.cockpit;
  const halfW = clamp(c.half, 1, Math.max(1, Math.round(t.halfAt(c.cy)) - 1));
  const halfL = Math.max(1, Math.round(c.len / 2));

  // Frame ring (deep), then glass body, then a forward glint.
  ellipse(grid, 0, c.cy, halfW + 0.6, halfL + 0.6, gl[T.DEEP]);
  ellipse(grid, 0, c.cy, halfW, halfL, gl[T.MID_SHADOW]);
  if (halfW >= 2 || halfL >= 2)
    ellipse(grid, 0, c.cy + 1, Math.max(0.6, halfW - 1), Math.max(0.6, halfL - 1), gl[T.SHADOW]);
  // Glint: forward-top of the canopy.
  grid.set(0, c.cy + halfL - 1, gl[T.RIM]);
  if (halfW >= 2) grid.set(-1, c.cy + halfL - 1, gl[T.LIGHT]);
  void spec;
}

function cockpitSide(grid, layout, P) {
  const s = layout.side;
  const gl = P.glass;
  const c = s.cockpit;
  const half = Math.max(1, c.half);

  // A windscreen wedge sitting flush on the dorsal: tallest at the
  // rear of the canopy, sloping down to meet the hull toward the nose.
  for (let i = -half; i <= half; i++) {
    const x = c.cx + i;
    const env = s.envAt(x);
    if (!env) continue;
    const top = Math.round(env.top);
    // rise: peaks just aft of center, slopes to 0 at the forward lip.
    const u = (i + half) / (2 * half || 1); // 0 rear -> 1 fore
    const rise = Math.max(0, Math.round((1 - u) * (half + 1)));
    for (let yy = 1; yy <= rise; yy++) {
      const col = yy === rise ? gl[T.RIM] : i < 0 ? gl[T.SHADOW] : gl[T.MID_SHADOW];
      grid.set(x, top + yy, col);
    }
    grid.set(x, top, gl[T.DEEP]); // canopy seam against the hull
  }
}

// ═════════════════════════════════════════════════════════════════
// WINGS
// ═════════════════════════════════════════════════════════════════

function wingsTop(grid, layout, P) {
  const t = layout.top;
  const w = t.wings;
  if (!w || w.style === 'none') return;
  const h = P.hull;
  const a = P.accent;
  const chordHalf = Math.max(1, Math.round(w.chord / 2));

  for (const sign of [-1, 1]) {
    const rootX = sign * Math.max(1, Math.round(w.rootHalf) - 1);
    const tipX = sign * (Math.round(w.rootHalf) + w.span);
    const rootFwd = [rootX, w.rootY + chordHalf];
    const rootAft = [rootX, w.rootY - chordHalf];

    if (w.style === 'forked') {
      const midY = w.tipY;
      triFill(grid, rootAft, [tipX, midY + 1], [tipX, midY + Math.max(1, chordHalf)], h[T.BASE]);
      triFill(grid, rootFwd, [tipX, midY - 1], [tipX, midY - Math.max(1, chordHalf)], h[T.BASE]);
    } else {
      const tipFwd =
        w.style === 'straight' ? [tipX, w.tipY + Math.max(1, chordHalf - 1)] : [tipX, w.tipY];
      const tipAft = [tipX, w.tipY - Math.max(1, chordHalf - 1)];
      triFill(grid, rootAft, rootFwd, tipFwd, h[T.BASE]);
      triFill(grid, rootAft, tipFwd, tipAft, h[T.BASE]);
    }

    // Leading edge (nose-ward) catches light; trailing edge shadowed.
    for (let yy = w.tipY - chordHalf; yy <= w.rootY + chordHalf; yy++) {
      // find outermost filled x on this row for this side
      let edge = null;
      for (let k = Math.abs(tipX); k >= Math.abs(rootX); k--) {
        const xx = sign * k;
        if (grid.has(xx, yy)) {
          edge = xx;
          break;
        }
      }
      if (edge !== null) grid.set(edge, yy, h[T.SHADOW]);
    }
    // Tip accent (nav stripe + light).
    grid.set(tipX, w.tipY, a[T.RIM]);
    if (grid.has(tipX, w.tipY + 1)) grid.set(tipX, w.tipY + 1, a[T.BASE]);
    // Leading-edge highlight near the front of the chord.
    grid.set(rootX, w.rootY + chordHalf, h[T.LIGHT]);
  }
}

function wingsSide(grid, layout, P) {
  const s = layout.side;
  const w = s.wings;
  if (!w || w.style === 'none') return;
  const h = P.hull;

  // Edge-on wings barely show in profile, so the side view instead
  // carries a small swept dorsal tail fin near the stern (a vertical
  // stabilizer). It rises from the dorsal line and rakes back.
  const finX = Math.round(s.hullX0 + 0.16 * (s.hullX1 - s.hullX0));
  const env = s.envAt(finX);
  if (!env) return;
  const top = Math.round(env.top);
  const finH = Math.max(2, Math.round(s.thickMax * 0.55));
  triFill(grid, [finX, top], [finX + finH, top], [finX - 1, top + finH], h[T.MID_SHADOW]);
  // leading edge highlight
  for (let yy = 1; yy <= finH; yy++)
    grid.set(finX - 1 + Math.round((yy / finH) * 1), top + yy, h[T.LIGHT]);
  grid.set(finX - 1, top + finH, h[T.RIM]); // fin tip
}

// ═════════════════════════════════════════════════════════════════
// GREEBLES (surface detail + nav lights, deterministic from seed)
// ═════════════════════════════════════════════════════════════════

function greeblesTop(grid, layout, P, spec) {
  const t = layout.top;
  const density = clamp01(spec.greebles.density);
  const seed = spec.greebles.seed | 0;
  if (density <= 0) return;
  const a = P.accent;
  const h = P.hull;
  const L = t.hullY1 - t.hullY0;
  const count = Math.round(density * L * 0.22);

  // Symmetric 1x2 vents: paired across the spine so detail reads as
  // intentional plating rather than scattered noise.
  for (let i = 0; i < count; i++) {
    const y = t.hullY0 + 2 + Math.floor(hash(i * 2 + 1, seed) * (L - 4));
    const half = Math.max(0, Math.round(t.halfAt(y)));
    if (half < 3) continue;
    const x = 1 + Math.floor(hash(i * 3 + 3, seed) * (half - 2));
    const isLight = hash(i * 5 + 11, seed) < 0.22;
    const col = isLight ? a[T.RIM] : h[T.DEEP];
    grid.set(-x, y, col);
    grid.set(x, y, col);
    if (!isLight && half >= 5) {
      grid.set(-x, y + 1, h[T.SHADOW]);
      grid.set(x, y + 1, h[T.SHADOW]);
    }
  }
  // Nose nav light.
  grid.set(0, t.hullY1, a[T.RIM]);
}

function greeblesSide(grid, layout, P, spec) {
  const s = layout.side;
  const density = clamp01(spec.greebles.density);
  const seed = (spec.greebles.seed | 0) ^ 0x5a5a;
  if (density <= 0) return;
  const h = P.hull;
  const a = P.accent;
  const len = s.hullX1 - s.hullX0;
  const count = Math.round(density * len * 0.4);

  for (let i = 0; i < count; i++) {
    const x = s.hullX0 + Math.floor(hash(i * 2 + 1, seed) * len);
    const env = s.envAt(x);
    if (!env) continue;
    const y = Math.round(mix(env.bottom + 1, env.top - 1, hash(i * 3 + 5, seed)));
    const isLight = hash(i * 5 + 9, seed) < 0.22;
    grid.set(x, y, isLight ? a[T.RIM] : h[T.DEEP]);
  }
}

// ─── Module registry ─────────────────────────────────────────────
// Order here is the TOP-view z-order. Side z-order is the same.

export const MODULES = {
  wings: { top: wingsTop, side: wingsSide },
  hull: { top: hullTop, side: hullSide },
  engines: { top: enginesTop, side: enginesSide },
  cockpit: { top: cockpitTop, side: cockpitSide },
  greebles: { top: greeblesTop, side: greeblesSide },
};

// Draw order (z-order). Wings under hull, hull body, then engines,
// canopy, and finally surface greebles on top.
export const Z_ORDER = ['wings', 'hull', 'engines', 'cockpit', 'greebles'];
