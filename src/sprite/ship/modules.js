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

// ═════════════════════════════════════════════════════════════════
// ENGINES (animated boosters)
// ═════════════════════════════════════════════════════════════════
// All engine glow reads an optional opts.phase (0..1, looping). A
// canonical loop is FRAMES samples; generateShipFrames steps phase by
// 1/FRAMES. Dynamics: a smooth sine pulse drives core brightness +
// plume length, and a per-frame hashed flicker roughens the tail so
// the flame never looks like a static cone.

export const FRAMES = 8;

function boost(opts, intensity) {
  const phase = ((((opts && opts.phase) || 0) % 1) + 1) % 1;
  const pulse = 0.5 + 0.5 * Math.sin(phase * Math.PI * 2);
  const frame = Math.floor(phase * FRAMES);
  const lenScale = 0.78 + 0.34 * pulse * clamp01(intensity + 0.3);
  return { phase, pulse, frame, lenScale };
}

function flick(frame, i, seed) {
  return hash(frame * 131 + i * 17 + 1, (seed | 0) ^ 0x9e37);
}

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

function enginesTop(grid, layout, P, spec, opts) {
  const t = layout.top;
  if (t.plume <= 0) return;
  const h = P.hull;
  const g = P.glow;
  const intensity = clamp01(spec.engines.intensity);
  const b = boost(opts, intensity);
  const seed = spec.greebles.seed;

  for (const e of t.engines) {
    // Nozzle housing (dark metal disc on the tail face).
    disc(grid, e.cx, e.cy, e.r, h[T.SHADOW]);
    grid.set(e.cx, e.cy, h[T.DEEP]); // throat
    if (e.r >= 2) {
      grid.set(e.cx - e.r, e.cy, h[T.MID_SHADOW]);
      grid.set(e.cx + e.r, e.cy, h[T.MID_SHADOW]);
    }

    // Plume: rows below the throat, length pulsing, tail flickering.
    const startY = e.cy - 1;
    const reach = Math.max(1, Math.round(startY * (0.55 + 0.45 * b.lenScale)));
    for (let y = startY; y >= Math.max(0, startY - reach); y--) {
      const k = (y - (startY - reach)) / (reach || 1); // 0 tail -> 1 throat
      let w = Math.max(0, Math.round(e.r * k));
      if (k < 0.45 && flick(b.frame, y, seed) < 0.4) w = Math.max(0, w - 1);
      if (w === 0 && k < 0.3) continue;
      setSpan(grid, y, e.cx - w, e.cx + w, plumeColorTop(P, k, intensity));
      if (k > 0.45) grid.set(e.cx, y, g[T.RIM]);
    }
    // Pulsing-hot throat core.
    if (b.pulse > 0.5) grid.set(e.cx, e.cy, g[T.RIM]);
  }
}

function enginesSide(grid, layout, P, spec, opts) {
  const s = layout.side;
  if (s.plume <= 0) return;
  const h = P.hull;
  const g = P.glow;
  const intensity = clamp01(spec.engines.intensity);
  const b = boost(opts, intensity);
  const seed = spec.greebles.seed;

  const env = s.envAt(s.hullX0);
  if (!env) return;
  const bot = Math.round(env.bottom);
  const top = Math.round(env.top);
  const midY = Math.round((bot + top) / 2);
  const bandHalf = Math.max(1, Math.round((top - bot) / 2));

  // Engine block: dark metal face across the tail, with glowing throats.
  setSpan(grid, s.hullX0, bot, top, h[T.DEEP]);
  const n = Math.max(1, Math.min(3, spec.engines.count | 0));
  for (let i = 0; i < n; i++) {
    const ty = n === 1 ? midY : Math.round(mix(bot + 1, top - 1, i / (n - 1)));
    grid.set(s.hullX0, ty, b.pulse > 0.5 ? g[T.RIM] : g[T.LIGHT]);
  }

  // One coherent flame, flush to the block, pulsing in length.
  const reach = Math.max(1, Math.round(s.plume * (0.55 + 0.45 * b.lenScale)));
  for (let x = s.hullX0; x >= s.hullX0 - reach; x--) {
    const k = (x - (s.hullX0 - reach)) / (reach || 1); // 0 tail tip -> 1 throat
    let hh = Math.max(0, Math.round(mix(0, bandHalf, k)));
    if (k < 0.45 && flick(b.frame, x, seed) < 0.4) hh = Math.max(0, hh - 1);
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
// REAR VIEW (3/4 receding, chase cam) - the hero view.
// ═════════════════════════════════════════════════════════════════

function hullRear(grid, layout, P) {
  const r = layout.rear;
  const h = P.hull;
  const a = P.accent;

  for (let y = 0; y < r.h; y++) {
    const half = Math.round(r.edgeAt(y));
    if (half < 0) continue;
    const inBlock = y < r.ebH;
    setSpan(grid, y, -half, half, inBlock ? h[T.SHADOW] : h[T.BASE]);
    if (half >= 2) {
      grid.set(-half, y, h[T.SHADOW]);
      grid.set(half, y, h[T.SHADOW]);
      grid.set(-(half - 1), y, h[T.MID_SHADOW]);
      grid.set(half - 1, y, h[T.MID_SHADOW]);
    }
    // Lit dorsal deck: spine catches light, fading as it recedes.
    if (!inBlock) {
      grid.set(0, y, h[T.LIGHT]);
      if (half >= 4) {
        grid.set(-1, y, h[T.LIGHT]);
        grid.set(1, y, h[T.LIGHT]);
      }
    }
  }

  // Block / deck join seam + structural ribs in the engine block.
  setSpan(grid, r.ebH, -(r.nearHalf - 1), r.nearHalf - 1, h[T.DEEP]);
  for (let y = 1; y < r.ebH - 1; y += 2) {
    grid.set(-(r.nearHalf - 1), y, h[T.DEEP]);
    grid.set(r.nearHalf - 1, y, h[T.DEEP]);
  }

  // Longitudinal panel lines that converge toward the distant nose.
  for (let y = r.ebH + 1; y < r.h - 1; y++) {
    const half = Math.round(r.edgeAt(y));
    if (half < 3) continue;
    const px = Math.round(half * 0.55);
    grid.set(-px, y, h[T.DEEP]);
    grid.set(px, y, h[T.DEEP]);
  }
  // Lateral rib seams, spaced tighter toward the top (perspective).
  for (const df of [0.28, 0.56, 0.8]) {
    const y = Math.round(r.ebH + df * (r.deckH - 1));
    const half = Math.round(r.edgeAt(y));
    if (half >= 3) setSpan(grid, y, -(half - 2), half - 2, h[T.MID_SHADOW]);
  }
  // Accent trim down the spine, fading into distance.
  for (let y = r.ebH + 2; y < r.h - 2; y += 3) grid.set(0, y, a[T.BASE]);

  // Far nose tip catches the light.
  const topHalf = Math.round(r.edgeAt(r.h - 1));
  setSpan(grid, r.h - 1, -topHalf, topHalf, h[T.RIM]);
}

function wingsRear(grid, layout, P) {
  const r = layout.rear;
  const w = r.wings;
  if (!w || w.style === 'none') return;
  const h = P.hull;
  const a = P.accent;
  const rootHalf = Math.round(r.edgeAt(w.rootY));
  const baseY = w.rootY;

  for (const sign of [-1, 1]) {
    const rootX = sign * rootHalf;
    const tipX = sign * (rootHalf + w.span);
    // Swept-back fin flanking the engine block, raked slightly down.
    triFill(grid, [rootX, baseY + 2], [rootX, baseY - 2], [tipX, baseY - 1], h[T.MID_SHADOW]);
    // Lit top/leading edge.
    for (let i = 0; i <= w.span; i++) {
      const x = rootX + sign * i;
      const yy = Math.round(baseY + 2 - (3 * i) / (w.span || 1));
      grid.set(x, yy, h[T.LIGHT]);
    }
    grid.set(tipX, baseY - 1, a[T.RIM]); // nav light
  }
}

function cockpitRear(grid, layout, P) {
  const r = layout.rear;
  const gl = P.glass;
  const c = r.cockpit;
  const edge = Math.round(r.edgeAt(c.cy));
  const half = Math.max(1, Math.min(c.half, edge - 1));
  ellipse(grid, 0, c.cy, half + 0.4, half, gl[T.DEEP]);
  ellipse(grid, 0, c.cy, Math.max(0.6, half - 0.4), Math.max(0.6, half - 0.6), gl[T.SHADOW]);
  grid.set(0, c.cy + 1, gl[T.RIM]); // distant glint
}

function greeblesRear(grid, layout, P, spec) {
  const r = layout.rear;
  const density = clamp01(spec.greebles.density);
  if (density <= 0) return;
  const a = P.accent;
  const h = P.hull;
  const seed = (spec.greebles.seed | 0) ^ 0x7e3;
  const count = Math.round(density * r.deckH * 0.4);
  for (let i = 0; i < count; i++) {
    const y = r.ebH + 1 + Math.floor(hash(i * 2 + 1, seed) * (r.deckH - 2));
    const half = Math.round(r.edgeAt(y));
    if (half < 3) continue;
    const x = 1 + Math.floor(hash(i * 3 + 3, seed) * (half - 2));
    const light = hash(i * 5 + 9, seed) < 0.2;
    const col = light ? a[T.RIM] : h[T.DEEP];
    grid.set(-x, y, col);
    grid.set(x, y, col);
  }
}

function enginesRear(grid, layout, P, spec, opts) {
  const r = layout.rear;
  if (!r.nozzles.length) return;
  const h = P.hull;
  const g = P.glow;
  const intensity = clamp01(spec.engines.intensity);
  const b = boost(opts, intensity);
  const seed = spec.greebles.seed | 0;

  // Glow bleed: the lower deck just above the engines catches the
  // exhaust light (the teal cast in the reference), flickering.
  for (let y = r.ebH; y < r.ebH + 3; y++) {
    const half = Math.round(r.edgeAt(y));
    for (let x = -half; x <= half; x++) {
      if (grid.has(x, y) && hash(x * 7 + y * 13, seed) < 0.22 * b.pulse)
        grid.set(x, y, g[T.SHADOW]);
    }
  }

  for (const e of r.nozzles) {
    // Housing ring (dark metal) then layered glow rings to a hot core.
    disc(grid, e.cx, e.cy, e.r + 1, h[T.DEEP]);
    disc(grid, e.cx, e.cy, e.r, g[T.SHADOW]);
    disc(grid, e.cx, e.cy, Math.max(1, e.r - 1), g[T.BASE]);
    const coreR = Math.max(1, Math.round((e.r - 1) * (0.5 + 0.4 * b.pulse)));
    disc(grid, e.cx, e.cy, coreR, g[T.LIGHT]);
    disc(grid, e.cx, e.cy, Math.max(0, coreR - 1), g[T.RIM]);
    grid.set(e.cx, e.cy, g[T.RIM]);

    // Pulsing 4-point star glint.
    if (b.pulse > 0.4) {
      grid.set(e.cx, e.cy - e.r, g[T.RIM]);
      grid.set(e.cx, e.cy + e.r, g[T.RIM]);
      grid.set(e.cx - e.r, e.cy, g[T.RIM]);
      grid.set(e.cx + e.r, e.cy, g[T.RIM]);
    }

    // Outer flicker halo (per-frame sparkle around the ring).
    const ringR = e.r + 1;
    for (let s = 0; s < 12; s++) {
      const ang = (s / 12) * Math.PI * 2;
      const hx = Math.round(e.cx + Math.cos(ang) * ringR);
      const hy = Math.round(e.cy + Math.sin(ang) * ringR);
      if (flick(b.frame, s + e.cx, seed) < 0.3) grid.set(hx, hy, g[T.BASE]);
    }

    // Exhaust haze toward the camera (below the nozzle), flickering.
    for (let y = e.cy - e.r - 1; y >= Math.max(0, e.cy - e.r - 2); y--) {
      const wHaze = Math.max(0, e.r - (e.cy - e.r - y));
      if (flick(b.frame, y * 3 + e.cx, seed) < 0.5)
        setSpan(grid, y, e.cx - wHaze, e.cx + wHaze, g[T.SHADOW]);
    }
  }
}

// ═════════════════════════════════════════════════════════════════
// FRONT VIEW (3/4 receding, approaching) - canopy is the hero.
// ═════════════════════════════════════════════════════════════════

function hullFront(grid, layout, P) {
  const f = layout.front;
  const h = P.hull;

  for (let y = 0; y < f.h; y++) {
    const half = Math.round(f.edgeAt(y));
    if (half < 0) continue;
    const u = y / (f.h - 1);
    const fill = u > 0.72 ? h[T.MID_SHADOW] : h[T.BASE];
    setSpan(grid, y, -half, half, fill);
    if (half >= 2) {
      grid.set(-half, y, h[T.SHADOW]);
      grid.set(half, y, h[T.SHADOW]);
      grid.set(-(half - 1), y, h[T.MID_SHADOW]);
      grid.set(half - 1, y, h[T.MID_SHADOW]);
    }
    grid.set(0, y, h[T.LIGHT]); // lit spine
  }

  // Near nose prow (bottom): brightest, with a chin.
  const noseHalf = Math.round(f.edgeAt(0));
  setSpan(grid, 0, -noseHalf, noseHalf, h[T.RIM]);
  if (f.h > 1) setSpan(grid, 1, -Math.max(0, noseHalf - 1), Math.max(0, noseHalf - 1), h[T.LIGHT]);

  // Converging panel lines up the body.
  for (let y = 2; y < f.h - 2; y++) {
    const half = Math.round(f.edgeAt(y));
    if (half < 3) continue;
    const px = Math.round(half * 0.6);
    grid.set(-px, y, h[T.DEEP]);
    grid.set(px, y, h[T.DEEP]);
  }
  // Far tail tip (top) in shadow.
  const topHalf = Math.round(f.edgeAt(f.h - 1));
  setSpan(grid, f.h - 1, -topHalf, topHalf, h[T.SHADOW]);
}

function wingsFront(grid, layout, P) {
  const f = layout.front;
  const w = f.wings;
  if (!w || w.style === 'none') return;
  const h = P.hull;
  const a = P.accent;
  const rootHalf = Math.round(f.edgeAt(w.rootY));
  const drop = Math.round(w.span * 0.25);

  for (const sign of [-1, 1]) {
    const rootX = sign * rootHalf;
    const tipX = sign * (rootHalf + w.span);
    // Wing sweeps out + slightly toward the camera (down).
    triFill(grid, [rootX, w.rootY + 2], [rootX, w.rootY - 2], [tipX, w.rootY - drop], h[T.BASE]);
    // Leading edge (lower, toward us) catches light.
    for (let i = 0; i <= w.span; i++) {
      const x = rootX + sign * i;
      const yy = Math.round(w.rootY - 2 + (2 * i) / (w.span || 1));
      grid.set(x, yy, h[T.LIGHT]);
    }
    grid.set(tipX, w.rootY - drop, a[T.RIM]); // wingtip nav light
  }
}

function cockpitFront(grid, layout, P) {
  const f = layout.front;
  const gl = P.glass;
  const c = f.cockpit;
  const half = c.half;

  // The hero canopy: a glass dome facing the camera.
  ellipse(grid, 0, c.cy, half + 0.8, half + 1.4, gl[T.DEEP]); // frame
  ellipse(grid, 0, c.cy, half, half + 0.8, gl[T.SHADOW]); // glass body
  ellipse(grid, 0, c.cy + 1, Math.max(0.6, half - 1), Math.max(0.6, half), gl[T.MID_SHADOW]);
  // Bright glint + reflection streak on the upper-left of the glass.
  grid.set(0, c.cy + half, gl[T.RIM]);
  grid.set(-1, c.cy + half - 1, gl[T.LIGHT]);
  grid.set(-1, c.cy + half - 2, gl[T.RIM]);
}

function greeblesFront(grid, layout, P, spec) {
  const f = layout.front;
  const density = clamp01(spec.greebles.density);
  if (density <= 0) return;
  const a = P.accent;
  const h = P.hull;
  const seed = (spec.greebles.seed | 0) ^ 0x3c1;
  const count = Math.round(density * f.h * 0.3);
  for (let i = 0; i < count; i++) {
    const y = 2 + Math.floor(hash(i * 2 + 1, seed) * (f.h - 4));
    const half = Math.round(f.edgeAt(y));
    if (half < 3) continue;
    const x = 1 + Math.floor(hash(i * 3 + 3, seed) * (half - 2));
    const light = hash(i * 5 + 9, seed) < 0.18;
    const col = light ? a[T.RIM] : h[T.DEEP];
    grid.set(-x, y, col);
    grid.set(x, y, col);
  }
}

function enginesFront(grid, layout, P, spec, opts) {
  const f = layout.front;
  if (!f.engineCount) return;
  const g = P.glow;
  const b = boost(opts, clamp01(spec.engines.intensity));
  const y = f.engineY;
  const half = Math.round(f.edgeAt(y));
  const n = f.engineCount;
  // A faint exhaust glow peeking over the distant tail, pulsing.
  for (let i = 0; i < n; i++) {
    const cx = n === 1 ? 0 : Math.round(mix(-half * 0.5, half * 0.5, i / (n - 1)));
    grid.set(cx, y, b.pulse > 0.5 ? g[T.LIGHT] : g[T.BASE]);
    if (b.pulse > 0.6 && y + 1 < f.h) grid.set(cx, y + 1, g[T.SHADOW]);
  }
}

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
  wings: { top: wingsTop, side: wingsSide, rear: wingsRear, front: wingsFront },
  hull: { top: hullTop, side: hullSide, rear: hullRear, front: hullFront },
  engines: { top: enginesTop, side: enginesSide, rear: enginesRear, front: enginesFront },
  cockpit: { top: cockpitTop, side: cockpitSide, rear: cockpitRear, front: cockpitFront },
  greebles: { top: greeblesTop, side: greeblesSide, rear: greeblesRear, front: greeblesFront },
};

// Per-view draw order. Top/side: wings under hull, engines, canopy,
// then surface detail. Rear: glowing nozzles draw LAST (nearest the
// camera). Front: the distant exhaust glow draws first (behind the
// hull), the canopy face sits on top.
export const ZORDER = {
  top: ['wings', 'hull', 'engines', 'cockpit', 'greebles'],
  side: ['wings', 'hull', 'engines', 'cockpit', 'greebles'],
  rear: ['wings', 'hull', 'cockpit', 'greebles', 'engines'],
  front: ['engines', 'wings', 'hull', 'cockpit', 'greebles'],
};
