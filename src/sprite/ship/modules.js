// ─────────────────────────────────────────────────────────────────
// Ship Modules - the swappable pieces a ship is assembled from.
//
// Each module exposes per-view passes: side(...), rear(...), front(...).
// A pass does the module's full job: silhouette + shade + features,
// self-contained. compose.js runs the modules in a per-view z-order;
// a later module's pixels overwrite an earlier one's where they
// overlap. That overwrite IS the layering.
//
// "Modular" = swap a module's params (or omit it) and the rest is
// untouched. No module reads another module's geometry; they all read
// the shared layout from anatomy.computeLayout().
//
// Shading follows the body pipeline's grammar: BASE fill, symmetric
// edge falloff (outer columns -> SHADOW/MID_SHADOW), and plane accents
// (LIGHT where a plane faces the light, RIM for the brightest catch).
// Engine boosters + RCS thrusters animate from an optional opts.phase
// (0..1 loop) and opts.rcs ('none'|'left'|'right'|'up'|'down').
// ─────────────────────────────────────────────────────────────────

import { T } from './palette.js';
import { clamp01, mix, hash, smoothstep, HP_REACH, HP_POD } from './anatomy.js';

// ─── Raster helpers ──────────────────────────────────────────────

function setSpan(grid, y, x0, x1, color) {
  const a = Math.min(x0, x1);
  const b = Math.max(x0, x1);
  for (let x = a; x <= b; x++) grid.set(x, y, color);
}
// Vertical span at a fixed column x, from y0..y1 (used by side-view
// passes where the iteration variable is the column, not the row).
function setCol(grid, x, y0, y1, color) {
  const a = Math.min(y0, y1);
  const b = Math.max(y0, y1);
  for (let y = a; y <= b; y++) grid.set(x, y, color);
}

/** Filled disc (nozzle housings, nav lights). */
function disc(grid, cx, cy, r, color) {
  const rr = r * r + r * 0.5;
  for (let dy = -r; dy <= r; dy++) {
    for (let dx = -r; dx <= r; dx++) {
      if (dx * dx + dy * dy <= rr) grid.set(cx + dx, cy + dy, color);
    }
  }
}

/** Filled axis-aligned ellipse (canopy). halfW/halfH are radii. */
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
      if (y < lo || y > hi) continue;
      const t = (y - ay) / (by - ay);
      xs.push(a[0] + (b[0] - a[0]) * t);
    }
    if (xs.length < 2) continue;
    xs.sort((m, n) => m - n);
    setSpan(grid, y, Math.round(xs[0]), Math.round(xs[xs.length - 1]), color);
  }
}

// ═════════════════════════════════════════════════════════════════
// ANIMATION (engine boosters + RCS thrusters)
// ═════════════════════════════════════════════════════════════════
// A canonical loop is FRAMES samples; generateShipFrames steps phase
// by 1/FRAMES. A smooth sine pulse drives core brightness + plume
// length; a per-frame hashed flicker roughens the tail so flames never
// look like a static cone.

export const FRAMES = 8;

function boost(opts, intensity, anim) {
  const phase = ((((opts && opts.phase) || 0) % 1) + 1) % 1;
  let pulse;
  switch (anim) {
    case 'steady': // near-constant burn with a faint shimmer
      pulse = 0.82 + 0.12 * Math.sin(phase * Math.PI * 2);
      break;
    case 'strobe': // sharp on / off blink
      pulse = phase < 0.4 ? 1 : 0.18;
      break;
    case 'surge': // sawtooth: ramp up, quick drop
      pulse = phase < 0.8 ? phase / 0.8 : 1 - (phase - 0.8) / 0.2;
      break;
    case 'ripple': // base sine; the travelling bands are spatial (below)
    case 'pulse':
    default:
      pulse = 0.5 + 0.5 * Math.sin(phase * Math.PI * 2);
  }
  const frame = Math.floor(phase * FRAMES);
  let lenScale = 0.78 + 0.34 * pulse * clamp01(intensity + 0.3);
  // Ignition scales with throttle: thrust 0 = engine cold/off, thrust 1 =
  // full burn. Undefined thrust defaults to 1, so callers that don't pass it
  // (bake, viewers) are byte-identical to before.
  const thrust = opts && opts.thrust != null ? clamp01(opts.thrust) : 1;
  pulse *= thrust;
  lenScale *= thrust;
  return { phase, pulse, frame, lenScale, anim: anim || 'pulse' };
}

function flick(frame, i, seed) {
  return hash(frame * 131 + i * 17 + 1, (seed | 0) ^ 0x9e37);
}

// Cool the engine glow toward the hull's dark tones as ignition drops, so a
// throttled-down engine reads as cold/off. Only used for thrust < 1 (callers
// at full or unspecified thrust keep the exact original ramp).
function mixHex(a, b, t) {
  const pa = [
    parseInt(a.slice(1, 3), 16),
    parseInt(a.slice(3, 5), 16),
    parseInt(a.slice(5, 7), 16),
  ];
  const pb = [
    parseInt(b.slice(1, 3), 16),
    parseInt(b.slice(3, 5), 16),
    parseInt(b.slice(5, 7), 16),
  ];
  return (
    '#' +
    pa
      .map((v, i) =>
        Math.round(v + (pb[i] - v) * t)
          .toString(16)
          .padStart(2, '0'),
      )
      .join('')
  );
}
function coolGlow(glow, hull, ig) {
  return glow.map((c, i) => mixHex(hull[i <= 1 ? T.DEEP : T.SHADOW], c, ig));
}

/** A short tapering RCS jet from a port outward along (dx,dy). */
function rcsPuff(grid, P, px, py, dx, dy, len, frame, seed) {
  const g = P.glow;
  for (let i = 1; i <= len; i++) {
    const x = px + dx * i;
    const y = py + dy * i;
    const k = 1 - (i - 1) / len; // 1 near port -> 0 tip
    if (k < 0.5 && flick(frame, i * 5 + px - py, seed) < 0.4) continue; // tail flicker
    grid.set(x, y, k > 0.7 ? g[T.RIM] : k > 0.4 ? g[T.LIGHT] : g[T.BASE]);
    if (i <= 2) {
      if (dx === 0) {
        grid.set(x - 1, y, g[T.LIGHT]);
        grid.set(x + 1, y, g[T.LIGHT]);
      } else {
        grid.set(x, y - 1, g[T.LIGHT]);
        grid.set(x, y + 1, g[T.LIGHT]);
      }
    }
  }
}

// ═════════════════════════════════════════════════════════════════
// HULL / WINGS / COCKPIT / ENGINES - SIDE VIEW
// ═════════════════════════════════════════════════════════════════

const PANEL_FRACS = [0.42, 0.7];

function hullSide(grid, layout, P, spec) {
  const s = layout.side;
  const h = P.hull;
  const a = P.accent;
  const len = s.hullX1 - s.hullX0;
  const seed = (spec && spec.greebles ? spec.greebles.seed : 0) | 0;
  const prowKind = Math.floor(hash(seed, 70) * 4) % 4; // 0 sensor 1 ram 2 needle 3 split

  // Faceted longitudinal structure mirroring the front/rear cross-section:
  // lit dorsal spine -> BASE deck plane -> hard chine -> MID flank ->
  // SHADOW belly -> crisp DEEP keel.
  for (let x = s.hullX0; x <= s.hullX1; x++) {
    const env = s.envAt(x);
    if (!env) continue;
    const bot = Math.round(env.bottom);
    const top = Math.round(env.top);
    const frac = (x - s.hullX0) / len;
    const span = Math.max(1, top - bot);
    const chineY = bot + Math.round(span * 0.5); // hard chine: deck above, flank below
    const bellyY = bot + Math.max(1, Math.round(span * 0.24));
    for (let y = bot; y <= top; y++) {
      let col;
      if (y === top)
        col = h[T.LIGHT]; // dorsal ridge / spine
      else if (y > chineY)
        col = h[T.BASE]; // lit upper deck plane
      else if (y > bellyY)
        col = h[T.MID_SHADOW]; // shaded lower flank
      else col = h[T.SHADOW]; // belly
      grid.set(x, y, col);
    }
    grid.set(x, bot, h[T.DEEP]); // crisp keel
    if (frac < 0.1) for (let y = bot; y <= top; y++) grid.set(x, y, h[T.SHADOW]); // shadowed stern
  }

  // Chine accent stripe (waterline) — a real deck-edge panel break: lit lip
  // above, accent line, and a recessed shadow on the flank below it.
  for (let x = s.hullX0; x <= s.hullX1; x++) {
    const env = s.envAt(x);
    if (!env) continue;
    const frac = (x - s.hullX0) / len;
    if (frac < 0.14 || frac > 0.9) continue;
    const bot = Math.round(env.bottom);
    const top = Math.round(env.top);
    const cy = bot + Math.round((top - bot) * 0.5);
    grid.set(x, cy, a[T.BASE]); // accent waterline
    grid.set(x, cy - 1, h[T.SHADOW]); // deck-lip shadow on the flank below
  }

  // Converging deck panel seams (bold plating like the front/rear deck).
  for (const pf of PANEL_FRACS) {
    const x = Math.round(s.hullX0 + pf * len);
    const env = s.envAt(x);
    if (!env) continue;
    const bot = Math.round(env.bottom);
    const top = Math.round(env.top);
    const lo = bot + Math.round((top - bot) * 0.55);
    for (let y = lo; y < top; y++) grid.set(x, y, h[T.DEEP]);
  }

  const noseEnv = s.envAt(s.hullX1);
  if (noseEnv) {
    const nx = s.hullX1;
    const ny = Math.round(mix(noseEnv.bottom, noseEnv.top, 0.5));
    const upper = Math.round(mix(noseEnv.bottom, noseEnv.top, 0.72));
    const lower = Math.round(mix(noseEnv.bottom, noseEnv.top, 0.28));
    if (prowKind === 1) {
      // Blunt ram: a heavy armored cap, no fine sensors.
      for (let y = lower; y <= upper; y++) grid.set(nx, y, h[T.MID_SHADOW]);
      grid.set(nx, ny, h[T.LIGHT]);
      grid.set(nx - 1, upper, h[T.LIGHT]); // top catch
      grid.set(nx - 1, lower, h[T.DEEP]); // shadowed underbite
    } else if (prowKind === 2) {
      // Needle / probe: a thin mast spearing forward past the tip.
      grid.set(nx, ny, h[T.LIGHT]);
      grid.set(nx + 1, ny, h[T.RIM]); // probe shaft
      grid.set(nx + 2, ny, a[T.RIM]); // probe tip light
      grid.set(nx - 1, ny, h[T.LIGHT]);
    } else if (prowKind === 3) {
      // Split prow: upper + lower mandibles with a dark notch between.
      grid.set(nx, upper, h[T.RIM]); // upper tine
      grid.set(nx, lower, h[T.RIM]); // lower tine
      grid.set(nx, ny, h[T.DEEP]); // notch gap
      grid.set(nx - 1, upper, h[T.LIGHT]);
      grid.set(nx - 1, lower, h[T.MID_SHADOW]);
    } else {
      // Sensor cluster (default): tip catch + forward sensor + chin radome.
      grid.set(nx, ny, h[T.RIM]); // nose cone tip catch
      grid.set(nx - 1, ny, h[T.LIGHT]); // lit nose
      grid.set(nx - 1, upper, a[T.RIM]); // forward sensor dot
      grid.set(nx - 1, lower, h[T.MID_SHADOW]); // chin radome
      grid.set(nx - 2, lower, a[T.SHADOW]); // radome shadow
    }
  }

  // ── Underside features: ventral pods + a forward intake scoop, count and
  // placement varied per ship by greeble seed. ──
  const podCount = 2 + Math.floor(hash(seed, 31) * 3); // 2..4 pods
  for (let i = 0; i < podCount; i++) {
    const base = podCount > 1 ? 0.3 + 0.42 * (i / (podCount - 1)) : 0.5;
    const vf = clamp01(base + (hash(seed, 50 + i) - 0.5) * 0.08);
    const x = Math.round(s.hullX0 + vf * len);
    const e = s.envAt(x);
    if (!e) continue;
    const bot = Math.round(e.bottom);
    grid.set(x, bot, h[T.LIGHT]); // lit pod mount on the keel
    grid.set(x, bot - 1, h[T.MID_SHADOW]); // pod body hanging below
    grid.set(x + 1, bot - 1, h[T.SHADOW]);
    if (hash(seed, 80 + i) > 0.55) grid.set(x, bot - 2, h[T.SHADOW]); // deeper pod
  }
  const ix = Math.round(s.hullX0 + clamp01(0.82 + (hash(seed, 60) - 0.5) * 0.06) * len);
  const ie = s.envAt(ix);
  if (ie) {
    const bot = Math.round(ie.bottom);
    grid.set(ix, bot - 1, a[T.SHADOW]);
    grid.set(ix - 1, bot - 1, a[T.BASE]); // scoop lip
  }

  // Upper-forward intake: a recessed well on the upper flank, lit lip
  // facing the nose + a faint inner-duct glow.
  const uix = Math.round(s.hullX0 + clamp01(0.66 + (hash(seed, 61) - 0.5) * 0.06) * len);
  const uie = s.envAt(uix);
  if (uie) {
    const bot = Math.round(uie.bottom);
    const top = Math.round(uie.top);
    const wy = bot + Math.round((top - bot) * 0.68);
    grid.set(uix, wy, h[T.DEEP]); // recessed intake
    grid.set(uix - 1, wy, h[T.DEEP]);
    grid.set(uix + 1, wy, h[T.LIGHT]); // lit forward lip
    grid.set(uix, wy + 1, a[T.SHADOW]); // inner duct
  }
}

// Edge-on wing detail for the side view: a swept blade riding the lower
// flank with a lit leading edge + root nav light. Forked adds a second
// thinner blade; delta tapers off aft; straight runs the full chord.
function wingsSide(grid, layout, P) {
  const s = layout.side;
  const w = s.wings;
  if (!w || w.style === 'none') return;
  const h = P.hull;
  const a = P.accent;
  const chord = w.chord;
  const blades = w.style === 'forked' ? [0.4, 0.24] : [0.34];
  for (const frac of blades) {
    for (let i = 0; i <= chord; i++) {
      const x = w.rootX - i; // sweep aft from the root
      const env = s.envAt(x);
      if (!env) continue;
      const bot = Math.round(env.bottom);
      const top = Math.round(env.top);
      const u = i / chord;
      if (w.style === 'delta' && u > 0.72) continue; // delta tapers to a point
      const y = bot + Math.round((top - bot) * frac);
      grid.set(x, y, h[T.MID_SHADOW]); // wing underside
      grid.set(x, y + 1, h[T.LIGHT]); // lit upper edge
    }
    const le = s.envAt(w.rootX);
    if (le) {
      const bot = Math.round(le.bottom);
      const top = Math.round(le.top);
      grid.set(w.rootX, bot + Math.round((top - bot) * frac) + 1, a[T.RIM]); // root nav light
    }
  }
}

function cockpitSide(grid, layout, P) {
  const s = layout.side;
  const gl = P.glass;
  const h = P.hull;
  const c = s.cockpit;
  const half = Math.max(1, c.half);
  const peak = Math.max(1, half); // dome height scales with size (1 vs 2 differ)
  // A faired canopy dome: height tapers to zero at both ends so it
  // sits flush on the dorsal line. Tinted glass body, dark frame, and a
  // raked reflection streak so it reads as a bubble, not a dark lump.
  for (let i = -half; i <= half; i++) {
    const x = c.cx + i;
    const env = s.envAt(x);
    if (!env) continue;
    const top = Math.round(env.top);
    const t = i / half; // -1 rear .. 1 fore
    const dome = Math.max(0, Math.round(peak * Math.sqrt(Math.max(0, 1 - t * t))));
    grid.set(x, top, h[T.MID_SHADOW]); // fairing seam onto the deck
    for (let yy = 1; yy <= dome; yy++) {
      const y = top + yy;
      let col;
      if (yy === dome)
        col = gl[T.DEEP]; // canopy frame / crown
      else if (i < -half * 0.35)
        col = gl[T.SHADOW]; // shaded rear glass
      else col = gl[T.BASE]; // lit glass body
      grid.set(x, y, col);
    }
  }
  // Raked reflection streak across the forward glass + framed edges.
  for (let k = 0; k <= 1; k++) {
    const x = c.cx + Math.round(half * 0.3) + k;
    const ge = s.envAt(x);
    if (ge) grid.set(x, Math.round(ge.top) + Math.max(1, Math.round(peak * 0.55) - k), gl[T.RIM]);
  }
  for (const ex of [c.cx - half, c.cx + half]) {
    const ee = s.envAt(ex);
    if (ee) grid.set(ex, Math.round(ee.top), gl[T.DEEP]);
  }
}

function enginesSide(grid, layout, P, spec, opts) {
  const s = layout.side;
  if (s.plume <= 0) return;
  const h = P.hull;
  const g = P.glow;
  const intensity = clamp01(spec.engines.intensity);
  const b = boost(opts, intensity, spec.engines.anim);
  const seed = spec.greebles.seed;
  const thrust = opts && opts.thrust != null ? clamp01(opts.thrust) : 1;
  const ripple = b.anim === 'ripple';

  const env = s.envAt(s.hullX0);
  if (!env) return;
  const bot = Math.round(env.bottom);
  const top = Math.round(env.top);
  const midY = Math.round((bot + top) / 2);
  const bandHalf = Math.max(1, Math.round((top - bot) / 2));

  setCol(grid, s.hullX0, bot, top, h[T.DEEP]); // engine block face
  // Firewall mount plate: bolt rivets down the bulkhead + lit/​shadow corners.
  for (let y = bot + 1; y < top; y += 2) grid.set(s.hullX0, y, h[T.RIM]);
  grid.set(s.hullX0, top, h[T.LIGHT]); // lit upper corner
  grid.set(s.hullX0, bot, h[T.DEEP]); // shadowed lower corner
  const n = Math.max(1, Math.min(3, spec.engines.count | 0));
  for (let i = 0; i < n; i++) {
    const ty = n === 1 ? midY : Math.round(mix(bot + 1, top - 1, i / (n - 1)));
    grid.set(s.hullX0, ty, b.pulse > 0.5 ? g[T.RIM] : g[T.LIGHT]);
  }

  // ── Engine-to-hull integration: a raised collar where the nozzle
  // meets the hull, plus dashed feed conduits running forward. ──
  const a = P.accent;
  for (let dx = 1; dx <= 2; dx++) {
    const e2 = s.envAt(s.hullX0 + dx);
    if (!e2) continue;
    const t2 = Math.round(e2.top);
    const b2 = Math.round(e2.bottom);
    grid.set(s.hullX0 + dx, t2, h[T.LIGHT]); // lit collar crown
    grid.set(s.hullX0 + dx, b2, h[T.SHADOW]); // collar underside
    if (dx === 1)
      for (let y = b2 + 1; y <= t2 - 1; y++) if (y % 2 === 0) grid.set(s.hullX0 + dx, y, a[T.BASE]); // intake ring
  }
  const condLen = Math.round((s.hullX1 - s.hullX0) * 0.42);
  for (let x = s.hullX0 + 2; x <= s.hullX0 + condLen; x++) {
    const ce = s.envAt(x);
    if (!ce) continue;
    grid.set(x, Math.round(mix(ce.bottom, ce.top, 0.32)), a[T.SHADOW]); // feed conduit along the lower flank
  }

  // Core flame, length pulsing with the animation.
  const reach = Math.max(1, Math.round(s.plume * (0.55 + 0.45 * b.lenScale)));
  for (let x = s.hullX0; x >= s.hullX0 - reach; x--) {
    const k = (x - (s.hullX0 - reach)) / (reach || 1);
    let hh = Math.max(0, Math.round(mix(0, bandHalf, k)));
    if (k < 0.45 && flick(b.frame, x, seed) < 0.4) hh = Math.max(0, hh - 1);
    let col = k > 0.78 ? g[T.RIM] : k > 0.5 ? g[T.LIGHT] : k > 0.25 ? g[T.BASE] : g[T.SHADOW];
    if (ripple) {
      const band = Math.sin(x * 0.9 - b.phase * Math.PI * 4);
      if (band > 0.4) col = g[T.RIM];
      else if (band < -0.4) col = g[T.BASE];
    }
    setCol(grid, x, midY - hh, midY + hh, col);
    if (k > 0.55 && k < 0.95) grid.set(x, midY, g[T.RIM]);
  }

  // Streaming trail (space-combat wake): drifting dashes that taper +
  // fade, length scaling with thrust. Clamped to the grid edge.
  if (thrust > 0.02) {
    const trailLen = reach + Math.round(thrust * s.plume * 3.2);
    for (let x = s.hullX0 - reach - 1; x >= s.hullX0 - trailLen; x--) {
      if (x + s.anchorX < 0) break; // stay on-grid
      const k = (x - (s.hullX0 - trailLen)) / (trailLen - reach || 1); // 0 tip -> 1 flame
      const hh = Math.max(0, Math.round(mix(0, bandHalf * 0.55, k)));
      const moving = Math.sin(x * 0.7 + b.phase * Math.PI * 4);
      const lit = moving > 0.7 - 1.4 * k;
      if (!lit && flick(b.frame, x * 2, seed) > 0.25 + 0.5 * k) continue;
      setCol(grid, x, midY - hh, midY + hh, k > 0.6 ? g[T.BASE] : g[T.SHADOW]);
      if (k > 0.45 && lit) grid.set(x, midY, g[T.LIGHT]);
    }
  }
}

function greeblesSide(grid, layout, P, spec, opts) {
  const s = layout.side;
  const density = clamp01(spec.greebles.density);
  if (density <= 0) return;
  const h = P.hull;
  const a = P.accent;
  const seed = (spec.greebles.seed | 0) ^ 0x5a5a;
  const len = s.hullX1 - s.hullX0;
  const count = Math.round(density * len * 0.28);
  for (let i = 0; i < count; i++) {
    const x = s.hullX0 + 1 + Math.floor(hash(i * 2 + 1, seed) * (len - 2));
    const env = s.envAt(x);
    if (!env) continue;
    // Keep detail on the lit upper flank, away from the edges.
    const y = Math.round(mix(env.bottom + 1, env.top - 1, 0.4 + 0.45 * hash(i * 3 + 5, seed)));
    const r = hash(i * 5 + 9, seed);
    grid.set(x, y, r < 0.16 ? a[T.RIM] : r < 0.42 ? h[T.LIGHT] : h[T.MID_SHADOW]);
  }

  // ── Deliberate hull furniture so the side reads as a real machine. ──
  const at = (frac) => {
    const x = Math.round(s.hullX0 + frac * len);
    const e = s.envAt(x);
    return e ? { x, bot: Math.round(e.bottom), top: Math.round(e.top) } : null;
  };
  // Louvered vents on the forward-lower flank.
  const v = at(0.3);
  if (v) {
    const vy = v.bot + Math.round((v.top - v.bot) * 0.42);
    for (let k = 0; k < 3; k++) grid.set(v.x - k, vy, h[T.DEEP]);
    grid.set(v.x + 1, vy, h[T.LIGHT]);
  }
  // Access hatch (paneled square) on the upper flank.
  const ha = at(0.4);
  if (ha) {
    const hy = ha.bot + Math.round((ha.top - ha.bot) * 0.62);
    grid.set(ha.x, hy, h[T.DEEP]);
    grid.set(ha.x - 1, hy, h[T.DEEP]);
    grid.set(ha.x, hy + 1, h[T.MID_SHADOW]);
    grid.set(ha.x - 1, hy + 1, h[T.MID_SHADOW]);
    grid.set(ha.x + 1, hy, h[T.LIGHT]); // lit edge
  }
  // Registry decal: a short accent mark on the deck.
  const d = at(0.48);
  if (d) {
    grid.set(d.x, d.top - 1, a[T.BASE]);
    grid.set(d.x - 1, d.top - 1, a[T.BASE]);
    grid.set(d.x - 2, d.top - 1, a[T.RIM]);
  }
  // Dorsal sensor mast + dish rising off the spine.
  const m = at(0.56);
  if (m) {
    grid.set(m.x, m.top + 1, h[T.SHADOW]); // mast
    grid.set(m.x, m.top + 2, h[T.MID_SHADOW]); // dish hub
    grid.set(m.x - 1, m.top + 2, a[T.RIM]); // dish
    grid.set(m.x + 1, m.top + 2, h[T.LIGHT]);
  }

  // ── Nav / beacon lights, blinking on the FRAMES cycle. ──
  const frame = Math.floor((((((opts && opts.phase) || 0) % 1) + 1) % 1) * FRAMES);
  const bd = at(0.5);
  if (bd && frame < 2) grid.set(bd.x, bd.top, a[T.RIM]); // dorsal beacon (slow blink)
  const nose = at(0.95);
  if (nose && frame % 4 < 2) grid.set(nose.x, Math.round(mix(nose.bot, nose.top, 0.5)), a[T.RIM]);
  const tail = at(0.08);
  if (tail && (frame + 2) % 4 < 2) grid.set(tail.x, tail.top, a[T.RIM]);
}

function thrustersSide(grid, layout, P, spec, opts) {
  const s = layout.side;
  const h = P.hull;
  const env = s.envAt(s.rcsX);
  if (!env) return;
  const top = Math.round(env.top);
  const bot = Math.round(env.bottom);
  // Dorsal + ventral RCS port nubs (always visible).
  grid.set(s.rcsX, top, h[T.DEEP]);
  grid.set(s.rcsX, bot, h[T.DEEP]);
  const b = boost(opts, clamp01(spec.engines.intensity));
  const rcs = (opts && opts.rcs) || 'none';
  if (rcs === 'up') rcsPuff(grid, P, s.rcsX, top + 1, 0, 1, 3, b.frame, spec.greebles.seed);
  if (rcs === 'down') rcsPuff(grid, P, s.rcsX, bot - 1, 0, -1, 3, b.frame, spec.greebles.seed);
}

// ═════════════════════════════════════════════════════════════════
// REAR VIEW (3/4 chase) - the hero view.
// ═════════════════════════════════════════════════════════════════

// Top-deck plane width as a fraction of the silhouette half. Inside =
// the lit upper deck; beyond the chine the flank planes fall to shadow.
// This is what gives all three views the same hard-surface read.
const CHINE = { spindle: 0.5, wedge: 0.46, slab: 0.72 };

function hullRear(grid, layout, P, spec) {
  const r = layout.rear;
  const h = P.hull;
  const a = P.accent;
  const chineFrac = CHINE[spec.hull.profile] ?? CHINE.spindle;

  for (let y = 0; y < r.h; y++) {
    const half = Math.round(r.edgeAt(y));
    if (half < 0) continue;
    const u = y / (r.h - 1);
    const chine = Math.max(1, Math.round(half * chineFrac));
    const spineW = half >= 6 ? 1 : 0;
    // Faceted cross-section (mirrors the side's tone stack rotated onto
    // the deck): lit crown -> BASE deck -> hard step to MID flank ->
    // SHADOW silhouette edge. The BASE->MID step IS the chine edge.
    for (let x = -half; x <= half; x++) {
      const ax = Math.abs(x);
      let col;
      if (ax <= spineW)
        col = h[T.LIGHT]; // dorsal crown
      else if (ax <= chine)
        col = h[T.BASE]; // top deck plane
      else if (ax < half)
        col = h[T.MID_SHADOW]; // flank plane
      else col = h[T.SHADOW]; // edge
      if (u < 0.15 && col === h[T.BASE]) col = h[T.MID_SHADOW]; // shadowed stern
      grid.set(x, y, col);
    }
    if (u > 0.86 && chine >= 1) setSpan(grid, y, -chine, chine, h[T.LIGHT]); // lit far deck
  }

  // Converging panel seams on the deck (angular plating, like the side).
  for (let y = r.ebH + 1; y < r.h - 2; y++) {
    const half = Math.round(r.edgeAt(y));
    const chine = Math.round(half * chineFrac);
    if (chine < 2) continue;
    const px = Math.round(chine * 0.62);
    grid.set(-px, y, h[T.DEEP]);
    grid.set(px, y, h[T.DEEP]);
  }
  // Accent trim flanking the spine (matches the side's painted stripe).
  for (let y = r.ebH + 2; y < r.h - 3; y += 3) {
    const chine = Math.round(Math.round(r.edgeAt(y)) * chineFrac);
    if (chine >= 2) grid.set(chine - 1, y, a[T.BASE]);
  }
  // Soft far-nose tip.
  const topHalf = Math.round(r.edgeAt(r.h - 1));
  setSpan(grid, r.h - 1, -Math.max(0, topHalf), Math.max(0, topHalf), h[T.RIM]);

  // ── Side skirts: flared strakes wrapping the lower flanks around the
  // engine block, widest at the engine plane. ──
  const skirtTop = Math.max(1, r.ebH);
  for (let y = 0; y < skirtTop; y++) {
    const half = Math.round(r.edgeAt(y));
    if (half < 1) continue;
    const flare = 1 + Math.round((1 - y / skirtTop) * 1.5);
    for (let k = 2; k <= flare; k++) {
      grid.set(-(half + k), y, h[T.SHADOW]);
      grid.set(half + k, y, h[T.SHADOW]);
    }
    grid.set(-(half + 1), y, h[T.LIGHT]); // lit skirt shoulder
    grid.set(half + 1, y, h[T.LIGHT]);
  }

  // ── Ventral underframe: edge the flat bottom + keel strake & vents so
  // the belly reads as a structured frame, not a flat bar. ──
  const bHalf = Math.round(r.edgeAt(0));
  if (bHalf >= 2) {
    setSpan(grid, 0, -bHalf, bHalf, h[T.DEEP]); // defined bottom edge
    for (const sgn of [-1, 1]) {
      grid.set(sgn * (bHalf + 1), 0, h[T.SHADOW]); // flared corner skid
      grid.set(sgn * bHalf, 1, h[T.LIGHT]); // lit inner shoulder
      const vx = sgn * Math.round(bHalf * 0.6);
      grid.set(vx, 1, h[T.MID_SHADOW]); // ventral vent housing
      grid.set(vx, 0, a[T.SHADOW]); // vent port
    }
    const kw = Math.max(1, Math.round(bHalf * 0.26)); // central keel strake
    setSpan(grid, 1, -kw, kw, h[T.MID_SHADOW]);
    grid.set(0, 1, h[T.LIGHT]);
  }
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
    triFill(grid, [rootX, baseY + 2], [rootX, baseY - 2], [tipX, baseY - 1], h[T.MID_SHADOW]);
    for (let i = 0; i <= w.span; i++) {
      const x = rootX + sign * i;
      grid.set(x, Math.round(baseY + 2 - (3 * i) / (w.span || 1)), h[T.LIGHT]);
    }
    grid.set(tipX, baseY - 1, a[T.RIM]); // nav light
  }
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
    const spineW = half >= 5 ? 1 : 0; // keep detail off the lit centreline
    const x = spineW + 1 + Math.floor(hash(i * 3 + 3, seed) * Math.max(1, half - 2 - spineW));
    const col = hash(i * 5 + 9, seed) < 0.2 ? a[T.RIM] : h[T.DEEP];
    grid.set(-x, y, col);
    grid.set(x, y, col);
  }
}

// Cold, textured nozzle that heats up with ignition. At full ignition the
// dispatcher hands off to drawNozzleFull (the byte-identical locked look); for
// partial/zero ignition the bell gets a real metallic interior plus a heat core
// that grows and warms through the glow ramp (not just a dimmed glow).
function drawBellCold(grid, P, e, pulse, ig) {
  const h = P.hull;
  const gp = P.glow;
  const r = e.r;
  const cx = e.cx;
  const cy = e.cy;
  // Beveled metal housing.
  disc(grid, cx, cy, r + 1, h[T.DEEP]);
  disc(grid, cx, cy, r, h[T.SHADOW]);
  // Dished interior: concentric metal rings reading as a cone into a throat.
  disc(grid, cx, cy, Math.max(1, r - 1), h[T.MID_SHADOW]);
  disc(grid, cx, cy, Math.max(1, r - 2), h[T.SHADOW]);
  disc(grid, cx, cy, Math.max(0, r - 4), h[T.DEEP]); // dark throat
  // Curvature catches: bright top rim + faint upper-flank speculars.
  grid.set(cx, cy - r, h[T.LIGHT]);
  if (r >= 3) {
    grid.set(cx - 1, cy - (r - 1), h[T.LIGHT]);
    grid.set(cx + 1, cy - (r - 1), h[T.MID_SHADOW]);
  }
  // Heat core: an ember that grows + warms with ignition, flickering on pulse.
  if (ig > 0.03) {
    const flickR = 1 + 0.25 * pulse;
    const eR = Math.min(r - 1, Math.max(0, Math.round((r - 1) * ig * flickR)));
    const outer = ig < 0.4 ? gp[T.SHADOW] : gp[T.BASE];
    const mid = ig < 0.3 ? gp[T.BASE] : gp[T.LIGHT];
    const hot = ig < 0.5 ? gp[T.LIGHT] : gp[T.RIM];
    if (eR >= 1) disc(grid, cx, cy, eR, outer);
    const midR = Math.max(0, Math.round(eR * (0.55 + 0.25 * pulse)));
    if (midR >= 1) {
      disc(grid, cx, cy, midR, mid);
      disc(grid, cx, cy, Math.max(0, midR - 1), hot);
    }
    grid.set(cx, cy, hot);
  }
}

// Dispatch: full ignition = locked look; otherwise cold/heat-ramp nozzle.
function drawNozzleRear(grid, P, e, shape, pulse, ignite, g) {
  if (ignite >= 1) return drawNozzleFull(grid, P, e, shape, pulse, P.glow);
  if (shape === 'block' || shape === 'slot' || shape === 'ring' || shape === 'cluster')
    return drawNozzleFull(grid, P, e, shape, pulse, g); // housing + cooled glow
  return drawBellCold(grid, P, e, pulse, ignite); // bell + bell-like shapes
}

// Full (ignited) nozzle in the chosen shape - the locked full-thrust look.
function drawNozzleFull(grid, P, e, shape, pulse, g) {
  const h = P.hull;
  const r = e.r;
  const coreR = Math.max(1, Math.round((r - 1) * (0.45 + 0.45 * pulse)));

  if (shape === 'block') {
    for (let dy = -r - 1; dy <= r + 1; dy++) {
      for (let dx = -r - 1; dx <= r + 1; dx++) {
        const m = Math.max(Math.abs(dx), Math.abs(dy));
        if (m <= r + 1) grid.set(e.cx + dx, e.cy + dy, m === r + 1 ? h[T.DEEP] : h[T.SHADOW]);
      }
    }
    for (let dy = -(r - 1); dy <= r - 1; dy++) {
      for (let dx = -(r - 1); dx <= r - 1; dx++) {
        const m = Math.max(Math.abs(dx), Math.abs(dy));
        grid.set(
          e.cx + dx,
          e.cy + dy,
          m <= coreR - 1
            ? g[T.RIM]
            : m <= coreR
              ? g[T.LIGHT]
              : m <= r - 1
                ? g[T.BASE]
                : g[T.SHADOW],
        );
      }
    }
    return;
  }
  if (shape === 'slot') {
    const sw = Math.max(1, Math.round(r * 0.5));
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -sw - 1; dx <= sw + 1; dx++) {
        grid.set(e.cx + dx, e.cy + dy, Math.abs(dx) >= sw + 1 ? h[T.DEEP] : h[T.SHADOW]);
      }
    }
    for (let dy = -(r - 1); dy <= r - 1; dy++) {
      setSpan(
        grid,
        e.cy + dy,
        e.cx - sw,
        e.cx + sw,
        Math.abs(dy) / (r || 1) < 0.4 ? g[T.LIGHT] : g[T.BASE],
      );
    }
    const ch = Math.max(0, Math.round((r - 1) * pulse));
    for (let dy = -ch; dy <= ch; dy++) grid.set(e.cx, e.cy + dy, g[T.RIM]);
    return;
  }
  if (shape === 'ring') {
    disc(grid, e.cx, e.cy, r + 1, h[T.DEEP]);
    disc(grid, e.cx, e.cy, r, h[T.SHADOW]);
    disc(grid, e.cx, e.cy, r - 1, g[T.LIGHT]);
    disc(grid, e.cx, e.cy, Math.max(1, r - 2), g[T.RIM]);
    disc(grid, e.cx, e.cy, Math.max(0, r - 3), h[T.DEEP]); // dark throat
    if (pulse > 0.5) disc(grid, e.cx, e.cy, Math.max(0, r - 3), g[T.RIM]); // flares hot
    return;
  }
  if (shape === 'cluster') {
    disc(grid, e.cx, e.cy, r + 1, h[T.DEEP]);
    disc(grid, e.cx, e.cy, r, h[T.SHADOW]);
    const o = Math.max(1, Math.round(r * 0.5));
    for (const [dx, dy] of [
      [-o, -o],
      [o, -o],
      [-o, o],
      [o, o],
    ]) {
      grid.set(e.cx + dx, e.cy + dy, pulse > 0.4 ? g[T.RIM] : g[T.LIGHT]);
    }
    grid.set(e.cx, e.cy, g[T.BASE]);
    return;
  }
  // bell (default): beveled housing + layered glow to a hot core.
  disc(grid, e.cx, e.cy, r + 1, h[T.DEEP]);
  disc(grid, e.cx, e.cy, r, h[T.SHADOW]);
  grid.set(e.cx, e.cy - r, h[T.LIGHT]); // top rim catch
  disc(grid, e.cx, e.cy, Math.max(1, r - 1), g[T.BASE]);
  disc(grid, e.cx, e.cy, coreR, g[T.LIGHT]);
  disc(grid, e.cx, e.cy, Math.max(0, coreR - 1), g[T.RIM]);
  grid.set(e.cx, e.cy, g[T.RIM]);
}

// Millennium-Falcon-style wide thrust band for the rear view.
function drawLongBandRear(grid, P, e, b, thrust, seed, g) {
  const h = P.hull;
  const hw = e.halfW || e.r * 3;
  const hh = e.r;
  // Housing bar with rounded ends.
  for (let dy = -hh - 1; dy <= hh + 1; dy++) {
    const edge = Math.abs(dy) >= hh + 1;
    const rowW = edge ? hw - 1 : hw + 1;
    setSpan(grid, e.cy + dy, e.cx - rowW, e.cx + rowW, edge ? h[T.DEEP] : h[T.SHADOW]);
  }
  // Glow band, vertical tonal ramp, slightly inset at the top/bottom rows.
  for (let dy = -hh; dy <= hh; dy++) {
    const ty = Math.abs(dy) / (hh || 1);
    const rowW = Math.abs(dy) === hh ? hw - 1 : hw;
    const col = ty < 0.34 ? g[T.LIGHT] : ty < 0.7 ? g[T.BASE] : g[T.SHADOW];
    setSpan(grid, e.cy + dy, e.cx - rowW, e.cx + rowW, col);
  }
  // Hot pulsing core line + glowing end caps.
  const ch = Math.round(hw * (0.45 + 0.5 * b.pulse));
  setSpan(grid, e.cy, e.cx - ch, e.cx + ch, g[T.RIM]);
  grid.set(e.cx - hw, e.cy, g[T.BASE]);
  grid.set(e.cx + hw, e.cy, g[T.BASE]);
  // Sparkle flicker along the upper edge.
  for (let i = -hw; i <= hw; i += 2) {
    if (flick(b.frame, i + e.cx, seed) < 0.3) grid.set(e.cx + i, e.cy - hh, g[T.BASE]);
  }
  // Exhaust haze toward the camera (downward), depth grows with thrust.
  const hazeRows = 1 + Math.round(thrust * 3);
  for (let yy = e.cy - hh - 1; yy >= Math.max(0, e.cy - hh - hazeRows); yy--) {
    const w = Math.max(0, hw - (e.cy - hh - yy) * 2);
    if (w > 0 && flick(b.frame, yy * 3 + e.cx, seed) < 0.5)
      setSpan(grid, yy, e.cx - w, e.cx + w, g[T.SHADOW]);
  }
}

// Small top + bottom vernier thrusters flanking a main nozzle (rear view).
function drawEngineMountsRear(grid, hh, nozzles, shape) {
  if (!nozzles.length) return;
  // Shared mounting deck plate spanning the cluster (the panel the boosters
  // seat on): lit top lip, plate face, recessed underside, riveted.
  const minX = Math.min(...nozzles.map((e) => e.cx - e.r - 1));
  const maxX = Math.max(...nozzles.map((e) => e.cx + e.r + 1));
  const railY = Math.max(...nozzles.map((e) => e.cy + e.r + 2));
  setSpan(grid, railY - 1, minX, maxX, hh[T.LIGHT]); // lit top lip
  setSpan(grid, railY, minX, maxX, hh[T.MID_SHADOW]); // plate face
  setSpan(grid, railY + 1, minX, maxX, hh[T.DEEP]); // recessed underside
  for (let x = minX + 1; x <= maxX - 1; x += 2) grid.set(x, railY, hh[T.RIM]); // rivets
  // Per-nozzle bezel framing the throat, shaped to match the nozzle: round
  // ring for bell/ring/cluster, a tall rectangle for slot, square for block.
  for (const e of nozzles) {
    if (shape === 'slot') {
      const mw = Math.max(1, Math.round(e.r * 0.5)) + 2;
      const mh = e.r + 1;
      for (let dx = -mw; dx <= mw; dx++) {
        grid.set(e.cx + dx, e.cy - mh, hh[T.LIGHT]);
        grid.set(e.cx + dx, e.cy + mh, hh[T.SHADOW]);
      }
      for (let dy = -mh + 1; dy <= mh - 1; dy++) {
        grid.set(e.cx - mw, e.cy + dy, hh[T.MID_SHADOW]);
        grid.set(e.cx + mw, e.cy + dy, hh[T.MID_SHADOW]);
      }
      for (const sx of [-mw, mw])
        for (const sy of [-mh, mh]) grid.set(e.cx + sx, e.cy + sy, hh[T.RIM]);
    } else if (shape === 'block') {
      const m = e.r + 2;
      for (let dx = -m; dx <= m; dx++) {
        grid.set(e.cx + dx, e.cy - m, hh[T.LIGHT]);
        grid.set(e.cx + dx, e.cy + m, hh[T.SHADOW]);
      }
      for (let dy = -m + 1; dy <= m - 1; dy++) {
        grid.set(e.cx - m, e.cy + dy, hh[T.MID_SHADOW]);
        grid.set(e.cx + m, e.cy + dy, hh[T.MID_SHADOW]);
      }
      for (const sx of [-m, m]) for (const sy of [-m, m]) grid.set(e.cx + sx, e.cy + sy, hh[T.RIM]);
    } else {
      // round shapes: an octagonal collar ring + diagonal bolts
      const m = e.r + 2;
      const steps = Math.max(16, m * 6);
      for (let st = 0; st < steps; st++) {
        const ang = (st / steps) * Math.PI * 2;
        const x = Math.round(e.cx + Math.cos(ang) * m);
        const y = Math.round(e.cy + Math.sin(ang) * m);
        const sn = Math.sin(ang);
        grid.set(x, y, sn > 0.35 ? hh[T.LIGHT] : sn < -0.35 ? hh[T.SHADOW] : hh[T.MID_SHADOW]);
      }
      const bd = Math.max(1, Math.round(m * 0.7));
      for (const [bx, by] of [
        [-bd, -bd],
        [bd, -bd],
        [-bd, bd],
        [bd, bd],
      ])
        grid.set(e.cx + bx, e.cy + by, hh[T.RIM]);
    }
  }
}

function enginesRear(grid, layout, P, spec, opts) {
  const r = layout.rear;
  if (!r.nozzles.length) return;
  // Ignition gate: undefined thrust = full (bake/viewers unchanged), else the
  // glow cools toward cold hull tones as thrust drops to 0 (engine off).
  const ignite = opts && opts.thrust != null ? clamp01(opts.thrust) : 1;
  const g = ignite >= 1 ? P.glow : coolGlow(P.glow, P.hull, ignite);
  const b = boost(opts, clamp01(spec.engines.intensity), spec.engines.anim);
  const seed = spec.greebles.seed | 0;
  const thrust = opts && opts.thrust != null ? clamp01(opts.thrust) : 1;
  const shape = spec.engines.shape || 'bell';
  const isLong = shape === 'long';
  const round = shape !== 'block' && shape !== 'slot' && !isLong;

  // Exhaust light bleeding onto the lower deck (the teal cast), pulsing.
  for (let y = r.ebH; y < r.ebH + 3; y++) {
    const half = Math.round(r.edgeAt(y));
    for (let x = -half; x <= half; x++) {
      if (grid.has(x, y) && hash(x * 7 + y * 13, seed) < 0.22 * b.pulse)
        grid.set(x, y, g[T.SHADOW]);
    }
  }

  // Long thrust band: one wide bar + flanking top/bottom verniers.
  if (isLong) {
    const e = r.nozzles[0];
    drawLongBandRear(grid, P, e, b, thrust, seed, g);
    return;
  }

  // Raised engine housing: a collar ring lifts each nozzle out of the
  // deck, with short cooling fins tying the hub up into the hull.
  const hh = P.hull;
  // ── Engine mount: a shared deck plate the booster cluster seats on, with
  // a lit top lip, recessed underside, and bolt rivets — plus a beveled
  // bezel + corner bolts framing each nozzle, so the engines read as
  // bolted-on modules rather than holes in the hull. ──
  drawEngineMountsRear(grid, hh, r.nozzles, shape);
  for (const e of r.nozzles) {
    const hubR = e.r + 1;
    for (let s = 0; s < 20; s++) {
      const ang = (s / 20) * Math.PI * 2;
      const x = Math.round(e.cx + Math.cos(ang) * hubR);
      const y = Math.round(e.cy + Math.sin(ang) * hubR);
      grid.set(
        x,
        y,
        Math.sin(ang) > 0.25
          ? hh[T.LIGHT]
          : Math.sin(ang) < -0.25
            ? hh[T.SHADOW]
            : hh[T.MID_SHADOW],
      );
    }
    for (let dy = 1; dy <= 2; dy++) grid.set(e.cx, e.cy + e.r + dy, hh[T.SHADOW]); // cooling fin
  }

  for (const e of r.nozzles) {
    drawNozzleRear(grid, P, e, shape, b.pulse, ignite, g);
    // Pulsing 4-point glint (round shapes only).
    if (round && b.pulse > 0.4) {
      grid.set(e.cx, e.cy - e.r, g[T.RIM]);
      grid.set(e.cx, e.cy + e.r, g[T.RIM]);
      grid.set(e.cx - e.r, e.cy, g[T.RIM]);
      grid.set(e.cx + e.r, e.cy, g[T.RIM]);
    }
    // Outer flicker sparkle around the ring.
    const ringR = e.r + 1;
    for (let s = 0; s < 12; s++) {
      const ang = (s / 12) * Math.PI * 2;
      if (flick(b.frame, s + e.cx, seed) < 0.28) {
        grid.set(
          Math.round(e.cx + Math.cos(ang) * ringR),
          Math.round(e.cy + Math.sin(ang) * ringR),
          g[T.BASE],
        );
      }
    }
    // Exhaust haze toward the camera; depth grows with thrust.
    const hazeRows = 2 + Math.round(thrust * 4);
    for (let y = e.cy - e.r - 1; y >= Math.max(0, e.cy - e.r - hazeRows); y--) {
      const wHaze = Math.max(0, e.r - (e.cy - e.r - y));
      if (wHaze <= 0) continue;
      if (flick(b.frame, y * 3 + e.cx, seed) < 0.5)
        setSpan(grid, y, e.cx - wHaze, e.cx + wHaze, g[T.SHADOW]);
    }
  }
}

// Up/down maneuvering RCS for the rear + front views: paired dorsal and
// ventral port clusters flanking centre (clear of the main engine) that
// puff up / down on the matching rcs input.
function dorsalVentralRCS(grid, v, P, spec, opts) {
  const h = P.hull;
  const b = boost(opts, clamp01(spec.engines.intensity));
  const rcs = (opts && opts.rcs) || 'none';
  const seed = spec.greebles.seed | 0;
  const upY = v.h - 3;
  const dnY = 2;
  const upHalf = Math.round(v.edgeAt(upY));
  const dnHalf = Math.round(v.edgeAt(dnY));
  for (const sgn of [-1, 1]) {
    if (upHalf >= 2) {
      const ux = sgn * Math.max(1, Math.round(upHalf * 0.5));
      grid.set(ux, upY, h[T.DEEP]); // dorsal port
      if (rcs === 'up') rcsPuff(grid, P, ux, upY + 1, 0, 1, 2, b.frame, seed + sgn);
    }
    if (dnHalf >= 2) {
      const vx = sgn * Math.max(1, Math.round(dnHalf * 0.45));
      grid.set(vx, dnY, h[T.DEEP]); // ventral port
      if (rcs === 'down') rcsPuff(grid, P, vx, dnY - 1, 0, -1, 2, b.frame, seed + sgn);
    }
  }
}

function thrustersRear(grid, layout, P, spec, opts) {
  const r = layout.rear;
  const h = P.hull;
  const half = Math.round(r.edgeAt(r.rcsY));
  if (half >= 2) {
    grid.set(-half, r.rcsY, h[T.DEEP]); // lateral port nubs
    grid.set(half, r.rcsY, h[T.DEEP]);
    const b = boost(opts, clamp01(spec.engines.intensity));
    const rcs = (opts && opts.rcs) || 'none';
    if (rcs === 'left') rcsPuff(grid, P, -half - 1, r.rcsY, -1, 0, 4, b.frame, spec.greebles.seed);
    if (rcs === 'right') rcsPuff(grid, P, half + 1, r.rcsY, 1, 0, 4, b.frame, spec.greebles.seed);
  }
  dorsalVentralRCS(grid, r, P, spec, opts);
}

// ═════════════════════════════════════════════════════════════════
// FRONT VIEW (3/4 approaching) - the canopy is the hero.
// ═════════════════════════════════════════════════════════════════

function hullFront(grid, layout, P, spec) {
  const f = layout.front;
  const h = P.hull;
  const chineFrac = CHINE[spec.hull.profile] ?? CHINE.spindle;

  for (let y = 0; y < f.h; y++) {
    const half = Math.round(f.edgeAt(y));
    if (half < 0) continue;
    const u = y / (f.h - 1);
    const chine = Math.max(1, Math.round(half * chineFrac));
    const spineW = half >= 6 ? 1 : 0;
    // Same faceted stack as the rear/side: lit central fuselage crown,
    // BASE body, hard step to MID cheeks, SHADOW edge.
    for (let x = -half; x <= half; x++) {
      const ax = Math.abs(x);
      let col;
      if (ax <= spineW) col = h[T.LIGHT];
      else if (ax <= chine) col = h[T.BASE];
      else if (ax < half) col = h[T.MID_SHADOW];
      else col = h[T.SHADOW];
      if (u > 0.76 && col !== h[T.SHADOW]) col = h[T.MID_SHADOW]; // far tail in shadow
      grid.set(x, y, col);
    }
  }

  // Near nose prow (bottom): brightest catch + a chin shadow above it.
  const noseHalf = Math.round(f.edgeAt(0));
  setSpan(grid, 0, -noseHalf, noseHalf, h[T.RIM]);
  if (f.h > 2) setSpan(grid, 2, -Math.max(0, noseHalf - 1), Math.max(0, noseHalf - 1), h[T.DEEP]);
  // Prow echo (matches the side-view prow variant by seed).
  const prowKind = Math.floor(hash(spec.greebles.seed | 0, 70) * 4) % 4;
  if (prowKind === 1) {
    if (f.h > 1) setSpan(grid, 1, -noseHalf, noseHalf, h[T.LIGHT]); // ram: heavy cap row
  } else if (prowKind === 2) {
    grid.set(0, 0, P.accent[T.RIM]); // needle: sharp centre point
  } else if (prowKind === 3) {
    grid.set(0, 0, h[T.DEEP]); // split: centre notch
    if (noseHalf >= 2) {
      const o = Math.round(noseHalf * 0.6);
      grid.set(-o, 0, P.accent[T.RIM]);
      grid.set(o, 0, P.accent[T.RIM]);
    }
  } else if (noseHalf >= 2) {
    grid.set(-1, 0, P.accent[T.RIM]); // sensor cluster: flanking dots
    grid.set(1, 0, P.accent[T.RIM]);
  }

  // Converging panel seams on the deck (angular plating).
  for (let y = 3; y < f.h - 2; y++) {
    const half = Math.round(f.edgeAt(y));
    const chine = Math.round(half * chineFrac);
    if (chine < 2) continue;
    const px = Math.round(chine * 0.6);
    grid.set(-px, y, h[T.DEEP]);
    grid.set(px, y, h[T.DEEP]);
  }
  // Accent trim along the chine (shared with the side + rear).
  const a = P.accent;
  for (let y = 4; y < f.h - 5; y += 3) {
    const chine = Math.round(Math.round(f.edgeAt(y)) * chineFrac);
    if (chine >= 2) grid.set(chine - 1, y, a[T.BASE]);
  }

  // ── Flared skirts on the lower-body shoulders (mirrors the rear's
  // side skirts) so the front carries the same silhouette. ──
  for (let y = 3; y <= 11; y++) {
    const half = Math.round(f.edgeAt(y));
    if (half < f.bodyHalf - 3) continue;
    const flare = y >= 6 && y <= 10 ? 2 : 1;
    for (let k = 2; k <= flare; k++) {
      grid.set(-(half + k), y, h[T.SHADOW]);
      grid.set(half + k, y, h[T.SHADOW]);
    }
    grid.set(-(half + 1), y, h[T.LIGHT]); // lit skirt shoulder
    grid.set(half + 1, y, h[T.LIGHT]);
  }
}

function wingsFront(grid, layout, P) {
  const f = layout.front;
  const w = f.wings;
  if (!w || w.style === 'none') return;
  const h = P.hull;
  const a = P.accent;
  const rootHalf = Math.round(f.edgeAt(w.rootY));
  const drop = Math.round(w.span * 0.28);
  for (const sign of [-1, 1]) {
    const rootX = sign * rootHalf;
    const tipX = sign * (rootHalf + w.span);
    triFill(grid, [rootX, w.rootY + 2], [rootX, w.rootY - 2], [tipX, w.rootY - drop], h[T.BASE]);
    // Leading edge (lower, toward camera) catches light.
    for (let i = 0; i <= w.span; i++) {
      const x = rootX + sign * i;
      grid.set(x, Math.round(w.rootY - 2 + (2 * i) / (w.span || 1)), h[T.LIGHT]);
    }
    grid.set(tipX, w.rootY - drop, a[T.RIM]); // wingtip nav light
  }
}

function cockpitFront(grid, layout, P) {
  const f = layout.front;
  const gl = P.glass;
  const c = f.cockpit;
  const half = c.half;

  // A windscreen: a rounded trapezoid of glass (wider/near at the
  // bottom), a dark frame, a mullion split, and a bright glint streak.
  // Depth rule: each row is clamped to the hull half at that row, so a
  // narrow-tuned body never lets the canopy spill past the hull edge.
  for (let dy = -half; dy <= half + 1; dy++) {
    const y = c.cy + dy;
    const u = (dy + half) / (2 * half + 1 || 1); // 0 top -> 1 bottom (near)
    let wRow = Math.max(0, Math.round(mix(half * 0.5, half + 0.5, 1 - Math.abs(2 * u - 1))));
    wRow = Math.min(wRow, Math.max(0, Math.round(f.edgeAt(y)))); // contain to hull edge
    for (let x = -wRow; x <= wRow; x++) {
      const edge = Math.abs(x) === wRow;
      const col = edge ? gl[T.DEEP] : x < 0 ? gl[T.SHADOW] : gl[T.MID_SHADOW];
      grid.set(x, y, col);
    }
  }
  // Mullion (horizontal frame split) + glint streak.
  setSpan(grid, c.cy, -Math.max(0, half - 1), Math.max(0, half - 1), gl[T.DEEP]);
  grid.set(-1, c.cy + half - 1, gl[T.RIM]);
  grid.set(0, c.cy + half - 2, gl[T.LIGHT]);
  grid.set(-1, c.cy + half - 2, gl[T.RIM]);
}

function greeblesFront(grid, layout, P, spec) {
  const f = layout.front;
  const density = clamp01(spec.greebles.density);
  if (density <= 0) return;
  const a = P.accent;
  const h = P.hull;
  const seed = (spec.greebles.seed | 0) ^ 0x3c1;
  const count = Math.round(density * f.h * 0.28);
  for (let i = 0; i < count; i++) {
    const y = 3 + Math.floor(hash(i * 2 + 1, seed) * (f.h - 5));
    const half = Math.round(f.edgeAt(y));
    if (half < 3) continue;
    const x = 1 + Math.floor(hash(i * 3 + 3, seed) * (half - 2));
    const col = hash(i * 5 + 9, seed) < 0.18 ? a[T.RIM] : h[T.DEEP];
    grid.set(-x, y, col);
    grid.set(x, y, col);
  }
}

function enginesFront(grid, layout, P, spec, opts) {
  const f = layout.front;
  if (!f.engineCount) return;
  const g = P.glow;
  const b = boost(opts, clamp01(spec.engines.intensity), spec.engines.anim);
  const thrust = opts && opts.thrust != null ? clamp01(opts.thrust) : 1;
  const y = f.glowY;
  const half = Math.round(f.edgeAt(y));
  const seed = spec.greebles.seed | 0;

  // Long thrust band: a wide glow bar peeking over the distant tail.
  if (spec.engines.shape === 'long') {
    const hw = Math.max(3, Math.round(half * 0.72));
    const rows = 3 + Math.round(thrust * 2);
    for (let yy = y; yy < Math.min(f.h, y + rows); yy++) {
      const k = (yy - y) / rows;
      const rowW = Math.round(hw * (1 - k * 0.3));
      for (let dx = -rowW; dx <= rowW; dx++) {
        const t = Math.abs(dx) / (rowW || 1);
        if (t > 0.85 && flick(b.frame, dx + yy, seed) < 0.4) continue;
        grid.set(dx, yy, t < 0.3 ? g[T.LIGHT] : t < 0.7 ? g[T.BASE] : g[T.SHADOW]);
      }
    }
    const ch = Math.round(hw * (0.4 + 0.5 * b.pulse));
    setSpan(grid, y, -ch, ch, g[T.RIM]);
    return;
  }

  const rows = 3 + Math.round(thrust * 2);
  // One bloom per engine peeking over the distant tail, growing DOWN into
  // the body (up is the top edge) so it never clips. Bright multi-tone
  // core + halo, with top/bottom verniers flanking each bloom.
  const n = f.engineCount;
  for (let i = 0; i < n; i++) {
    const cx = n === 1 ? 0 : Math.round(mix(-half * 0.55, half * 0.55, i / (n - 1)));
    const br = Math.max(3, Math.round(f.nozzleR * (1.9 + 0.5 * b.pulse) + thrust * 2));
    for (let dy = -2; dy <= rows; dy++) {
      const yy = y - dy;
      if (yy < 0 || yy >= f.h) continue;
      const rad = Math.max(1, br - Math.floor(Math.max(0, dy) * 0.5));
      for (let dx = -rad - 1; dx <= rad + 1; dx++) {
        const t = Math.abs(dx) / (rad || 1);
        if (t > 1) {
          if (flick(b.frame, dx + yy + cx, seed) < 0.3) grid.set(cx + dx, yy, g[T.SHADOW]); // halo
          continue;
        }
        const fade = Math.max(t, Math.max(0, dy) / (rows + 1));
        if (fade > 0.82 && flick(b.frame, dx + yy + cx, seed) < 0.4) continue;
        grid.set(cx + dx, yy, fade < 0.34 ? g[T.LIGHT] : fade < 0.7 ? g[T.BASE] : g[T.SHADOW]);
      }
    }
    grid.set(cx, y, g[T.RIM]); // hot core
    if (y + 1 < f.h) grid.set(cx, y + 1, g[T.RIM]);
  }
}

function thrustersFront(grid, layout, P, spec, opts) {
  const f = layout.front;
  const h = P.hull;
  const half = Math.round(f.edgeAt(f.rcsY));
  if (half >= 2) {
    grid.set(-half, f.rcsY, h[T.DEEP]);
    grid.set(half, f.rcsY, h[T.DEEP]);
    const b = boost(opts, clamp01(spec.engines.intensity));
    const rcs = (opts && opts.rcs) || 'none';
    if (rcs === 'left') rcsPuff(grid, P, -half - 1, f.rcsY, -1, 0, 4, b.frame, spec.greebles.seed);
    if (rcs === 'right') rcsPuff(grid, P, half + 1, f.rcsY, 1, 0, 4, b.frame, spec.greebles.seed);
  }
  dorsalVentralRCS(grid, f, P, spec, opts);
}

// ─── Module registry + per-view z-order ──────────────────────────

// ═════════════════════════════════════════════════════════════════
// WEAPONS - deployable pod-racer hardpoint
// ═════════════════════════════════════════════════════════════════
// One symmetric pair of hull bays (left + right), driven by deploy (0..1)
// and opts.overheat (0..1). Sequence: the bay opens, a slim mechanical
// spine telescopes out first, an engine-coloured holographic tether forms
// along it (distorted, pulsing, unstable - it spits flare streaks), and at
// full reach the spine's tip blooms into a unique mechanical hardpoint
// where the glow fuels the design rather than being it. As a weapon
// overheats the energy colour bleeds toward red over the engine hue. Only
// the front/rear views play it (the bays open laterally); the side shows a
// closed seam. count/mount no longer place it - it is always the pair.

const HP_BAY_Y = 0.52; // vertical bay position (fraction of view height)
const OVERHEAT_RED = '#ff3a24';

// Engine glow ramp bled toward red as the weapon overheats (engine hue is
// kept in the mix, not replaced).
function heatRamp(g, oh) {
  if (oh <= 0.001) return g;
  const k = oh * 0.72;
  return g.map((c) => mixHex(c, OVERHEAT_RED, k));
}

// deploy -> a single overlapping stage progress, eased.
function hpStage(a, b, d) {
  return smoothstep(clamp01((d - a) / (b - a)));
}

// Closed bay: a flush seam with a lit lip on the hull flank.
function drawBaySeam(grid, P, x, y) {
  grid.set(x, y, P.accent[T.SHADOW]);
  grid.set(x, y - 1, P.hull[T.LIGHT]);
  grid.set(x, y + 1, P.hull[T.SHADOW]);
}

// Bay panels hinge outward, revealing the dark bay throat.
function drawBayPanels(grid, P, x, y, sgn, p1) {
  const h = P.hull;
  const open = 1 + Math.round(p1 * 2); // 1..3 px
  for (let i = 0; i < open; i++) grid.set(x + sgn * i, y, h[T.DEEP]); // throat
  grid.set(x + sgn * open, y, h[T.MID_SHADOW]); // outboard lip
  grid.set(x + sgn * open, y - 1, h[T.LIGHT]); // upper panel edge
  grid.set(x + sgn * open, y + 1, h[T.SHADOW]); // lower panel edge
}

// Projector node at the hull: the mechanical emitter that fires the tether.
function drawEmitterNode(grid, P, gh, x0, y, sgn, t) {
  const h = P.hull;
  grid.set(x0 - sgn, y, h[T.SHADOW]); // inboard back
  grid.set(x0, y, h[T.MID_SHADOW]); // housing
  grid.set(x0, y - 1, h[T.LIGHT]);
  grid.set(x0, y + 1, h[T.SHADOW]);
  const pu = 0.5 + 0.5 * Math.sin(t * 5);
  grid.set(x0 + sgn, y, pu > 0.5 ? gh[T.RIM] : gh[T.LIGHT]); // hot aperture
  grid.set(x0 + sgn * 2, y, gh[T.BASE]);
}

// Slim mechanical spine that telescopes out ahead of the tether, capped by
// a leading tip (the seed of the hardpoint).
function drawSpine(grid, P, x0, end, y, sgn) {
  const h = P.hull;
  const len = Math.abs(end - x0);
  for (let i = 1; i < len; i++) {
    const xx = x0 + sgn * i;
    grid.set(xx, y, h[T.MID_SHADOW]); // spine
    if (i % 2 === 0) grid.set(xx, y - 1, h[T.SHADOW]); // machined top ridge
  }
  grid.set(end, y, h[T.LIGHT]); // tip head
  grid.set(end, y - 1, h[T.MID_SHADOW]);
  grid.set(end + sgn, y, h[T.SHADOW]);
}

// Distorted, pulsing, unstable holographic tether. Energy bands travel out
// to the pod, the centreline wobbles, nodes bulge, and it spits the odd
// flare streak. Holographic gaps keep it translucent. Fills to pBeam.
function drawHoloTether(grid, P, gh, x0, end, y, sgn, t, pBeam) {
  const len = Math.abs(end - x0);
  for (let i = 1; i <= len; i++) {
    const f = i / len; // 0 base .. 1 tip
    if (f > pBeam) break; // tether fills outward behind the spine
    const xx = x0 + sgn * i;
    const wob = Math.round(Math.sin(i * 0.8 + t * 2.4) * (0.3 + 0.6 * f)); // grows outward
    const cy = y + wob;
    if (Math.floor(i * 1.3 + t * 3) % 4 === 0 && f > 0.08) continue; // holographic gaps
    const band = 0.5 + 0.5 * Math.sin(i * 0.55 - t * 4.2); // travelling energy
    const core = band > 0.62 ? gh[T.RIM] : band > 0.34 ? gh[T.LIGHT] : gh[T.BASE];
    grid.set(xx, cy, core);
    if (Math.sin(i * 0.7 - t * 3.1) > 0.62) {
      grid.set(xx, cy + 1, gh[T.BASE]); // unstable node bulge
      grid.set(xx, cy - 1, gh[T.SHADOW]);
    }
    const flare = Math.floor(i * 2.7 + t * 5);
    if (flare % 14 === 0 && f > 0.15 && f < 0.96) {
      const dir = flare % 2 === 0 ? 1 : -1;
      grid.set(xx, cy + dir * 2, gh[T.LIGHT]); // flare streak spits off
      grid.set(xx - sgn, cy + dir * 3, gh[T.BASE]); // trailing wisp
    }
  }
}

// ── Arm system hardpoints: mechanical modules where the glow only fuels
// the design. Three silhouettes, chosen per ship by seed. Grow with pf. ──

// Bastion: a beveled octagon block with a focused lens / charged breech.
function armBastion(grid, P, gh, cx, cy, sgn, R, pu, isFront) {
  const h = P.hull;
  const a = P.accent;
  for (let dx = -R; dx <= R; dx++) {
    for (let dy = -R; dy <= R; dy++) {
      if (Math.abs(dx) + Math.abs(dy) > R + 1) continue;
      const col =
        dy <= -R + 1 ? h[T.LIGHT] : dy < 0 ? h[T.MID_SHADOW] : dy < R - 1 ? h[T.SHADOW] : h[T.DEEP];
      grid.set(cx + dx, cy + dy, col);
    }
  }
  if (R >= 3) {
    for (let dy = -R + 2; dy <= R - 2; dy++) grid.set(cx, cy + dy, h[T.DEEP]); // seam
    grid.set(cx - sgn, cy - R, h[T.LIGHT]);
    grid.set(cx, cy - R - 1, a[T.LIGHT]); // fins
    grid.set(cx, cy + R + 1, a[T.LIGHT]);
    grid.set(cx - sgn * (R + 1), cy, h[T.MID_SHADOW]); // mount
  }
  if (isFront) {
    const lx = cx + sgn * Math.max(1, R - 1);
    grid.set(lx, cy, pu > 0.4 ? gh[T.RIM] : gh[T.LIGHT]);
    grid.set(lx - sgn, cy, gh[T.BASE]);
    if (R >= 3) {
      grid.set(cx, cy, gh[T.BASE]);
      if (pu > 0.6) grid.set(cx, cy - 1, gh[T.LIGHT]);
    }
  } else {
    grid.set(cx, cy, pu > 0.4 ? gh[T.RIM] : gh[T.BASE]);
    if (R >= 3) {
      grid.set(cx + sgn, cy, gh[T.BASE]);
      grid.set(cx, cy - R + 1, pu > 0.5 ? gh[T.LIGHT] : h[T.MID_SHADOW]);
      grid.set(cx, cy + R - 1, pu > 0.5 ? h[T.MID_SHADOW] : gh[T.LIGHT]);
    }
  }
}

// Lance: a compact breech with a long barrel running outboard.
function armLance(grid, P, gh, cx, cy, sgn, R, pu, isFront) {
  const h = P.hull;
  const a = P.accent;
  for (let dx = -Math.max(1, R - 1); dx <= 1; dx++) {
    for (let dy = -R; dy <= R; dy++) {
      const col =
        dy <= -R + 1 ? h[T.LIGHT] : dy < 0 ? h[T.MID_SHADOW] : dy < R - 1 ? h[T.SHADOW] : h[T.DEEP];
      grid.set(cx + sgn * dx, cy + dy, col);
    }
  }
  const bl = R + 2; // barrel
  for (let k = 1; k <= bl; k++) {
    grid.set(cx + sgn * k, cy, k === bl ? h[T.DEEP] : h[T.MID_SHADOW]);
    grid.set(cx + sgn * k, cy - 1, h[T.SHADOW]);
  }
  if (R >= 3) {
    grid.set(cx + sgn, cy - 2, a[T.LIGHT]); // rails
    grid.set(cx + sgn, cy + 2, a[T.LIGHT]);
    grid.set(cx - sgn * R, cy, h[T.MID_SHADOW]); // mount
  }
  const mz = cx + sgn * bl;
  if (isFront) {
    grid.set(mz, cy, pu > 0.4 ? gh[T.RIM] : gh[T.LIGHT]);
    grid.set(mz - sgn, cy, gh[T.BASE]);
  } else {
    grid.set(cx, cy, pu > 0.4 ? gh[T.RIM] : gh[T.BASE]);
    if (pu > 0.5) grid.set(cx, cy - 1, gh[T.LIGHT]);
  }
}

// Halo: a hollow ring with mech spokes and a suspended glowing eye.
function armHalo(grid, P, gh, cx, cy, sgn, R, pu, isFront) {
  const h = P.hull;
  disc(grid, cx, cy, R, h[T.SHADOW]);
  disc(grid, cx, cy, Math.max(0, R - 1), h[T.DEEP]); // hollow
  grid.set(cx, cy - R, h[T.LIGHT]);
  grid.set(cx - sgn, cy - R + 1, h[T.MID_SHADOW]);
  if (R >= 3) {
    grid.set(cx - sgn * R, cy, h[T.MID_SHADOW]); // spokes
    grid.set(cx, cy - R + 1, h[T.MID_SHADOW]);
    grid.set(cx, cy + R - 1, h[T.MID_SHADOW]);
  }
  grid.set(cx, cy, pu > 0.4 ? gh[T.RIM] : gh[T.LIGHT]); // suspended eye
  if (R >= 3) grid.set(cx + (isFront ? sgn : -sgn), cy, gh[T.BASE]);
}

// Trident: a breech with three forward prongs and tip/centre glow.
function armTrident(grid, P, gh, cx, cy, sgn, R, pu, isFront) {
  const h = P.hull;
  for (let dx = -2; dx <= 0; dx++) {
    for (let dy = -R + 1; dy <= R - 1; dy++) {
      const col =
        dy <= -R + 2 ? h[T.LIGHT] : dy < 0 ? h[T.MID_SHADOW] : dy < R - 1 ? h[T.SHADOW] : h[T.DEEP];
      grid.set(cx + sgn * dx, cy + dy, col);
    }
  }
  grid.set(cx - sgn * 3, cy, h[T.MID_SHADOW]); // mount
  const tines = R >= 3 ? [-2, 0, 2] : [0];
  const pl = R + 1;
  for (const ty of tines) {
    for (let k = 1; k <= pl; k++)
      grid.set(cx + sgn * k, cy + ty, k === pl ? h[T.LIGHT] : h[T.MID_SHADOW]);
    if (isFront) grid.set(cx + sgn * pl, cy + ty, pu > 0.4 ? gh[T.RIM] : gh[T.LIGHT]);
  }
  if (!isFront) {
    grid.set(cx + sgn, cy, pu > 0.4 ? gh[T.RIM] : gh[T.BASE]);
    if (R >= 3) {
      grid.set(cx + sgn, cy - 2, gh[T.SHADOW]);
      grid.set(cx + sgn, cy + 2, gh[T.SHADOW]);
    }
  } else if (R >= 3) {
    grid.set(cx, cy, gh[T.BASE]);
  }
}

// Coil: a segmented rail with energy seams charging along the barrel.
function armCoil(grid, P, gh, cx, cy, sgn, R, pu, t, isFront) {
  const h = P.hull;
  for (let dx = -2; dx <= 0; dx++) {
    for (let dy = -2; dy <= 2; dy++) {
      const col =
        dy <= -2 ? h[T.LIGHT] : dy < 0 ? h[T.MID_SHADOW] : dy < 2 ? h[T.SHADOW] : h[T.DEEP];
      grid.set(cx + sgn * dx, cy + dy, col);
    }
  }
  grid.set(cx - sgn * 3, cy, h[T.MID_SHADOW]);
  const bl = R + 3;
  for (let k = 1; k <= bl; k++) {
    const xx = cx + sgn * k;
    if (k % 2 === 1) {
      grid.set(xx, cy, h[T.MID_SHADOW]);
      grid.set(xx, cy - 1, h[T.LIGHT]);
      grid.set(xx, cy + 1, h[T.SHADOW]);
    } else {
      grid.set(xx, cy, Math.sin(k * 0.9 - t * 4) > 0 ? gh[T.RIM] : gh[T.BASE]); // travelling charge
    }
  }
  const mz = cx + sgn * bl;
  if (isFront) {
    grid.set(mz, cy, pu > 0.4 ? gh[T.RIM] : gh[T.LIGHT]);
    grid.set(mz + sgn, cy, gh[T.BASE]);
  } else {
    grid.set(cx - sgn, cy, pu > 0.4 ? gh[T.LIGHT] : gh[T.BASE]);
  }
}

// Spire: a vertical blade emitter with a flickering glowing leading edge.
function armSpire(grid, P, gh, cx, cy, sgn, R, pu) {
  const h = P.hull;
  const H = R + 2;
  for (let dy = -H; dy <= H; dy++) {
    const taper = Math.round((1 - Math.abs(dy) / (H + 1)) * R);
    for (let dx = 0; dx <= taper; dx++)
      grid.set(cx - sgn * dx, cy + dy, dx === 0 ? h[T.MID_SHADOW] : h[T.SHADOW]);
    grid.set(cx, cy + dy, Math.abs(dy) <= 1 ? h[T.LIGHT] : h[T.MID_SHADOW]); // lit spine
  }
  for (let dy = -H + 1; dy <= H - 1; dy++) {
    if ((dy + Math.floor(pu * 4)) % 2 === 0) grid.set(cx + sgn, cy + dy, gh[T.LIGHT]); // energy edge
  }
  grid.set(cx + sgn, cy, gh[T.RIM]);
  grid.set(cx - sgn * (R + 1), cy, h[T.MID_SHADOW]); // mount
}

function drawHardpoint(grid, P, gh, cx, cy, sgn, pf, t, isFront, design) {
  const R = Math.max(1, Math.round(mix(1, 4, pf)));
  const pu = 0.5 + 0.5 * Math.sin(t * 4.5);
  switch (design) {
    case 1:
      return armLance(grid, P, gh, cx, cy, sgn, R, pu, isFront);
    case 2:
      return armHalo(grid, P, gh, cx, cy, sgn, R, pu, isFront);
    case 3:
      return armTrident(grid, P, gh, cx, cy, sgn, R, pu, isFront);
    case 4:
      return armCoil(grid, P, gh, cx, cy, sgn, R, pu, t, isFront);
    case 5:
      return armSpire(grid, P, gh, cx, cy, sgn, R, pu);
    default:
      return armBastion(grid, P, gh, cx, cy, sgn, R, pu, isFront);
  }
}

// ── Orbital system: a glowing energy core (or cores) with detailed
// mechanical shards tumbling around it, suspended by the field. Three
// configs (ring / cluster / binary) chosen per ship. The glow is the core;
// the metal is the suspended debris, tied back by faint energy filaments. ──

// A small mechanical fragment: plate, rod, bracket, or chip; tumbles by o.
function drawShard(grid, h, px, py, tp, o, big) {
  if (tp === 0) {
    // plate
    const s = big ? 1 : 0;
    for (let dx = -s; dx <= 1; dx++)
      for (let dy = -s; dy <= 1; dy++)
        grid.set(
          px + dx,
          py + dy,
          dx + dy <= -s ? h[T.LIGHT] : dx + dy < 1 ? h[T.MID_SHADOW] : h[T.SHADOW],
        );
  } else if (tp === 1) {
    // rod
    const d = [
      [1, 0],
      [0, 1],
      [1, 1],
      [1, -1],
    ][o];
    grid.set(px, py, h[T.LIGHT]);
    grid.set(px + d[0], py + d[1], h[T.MID_SHADOW]);
    grid.set(px - d[0], py - d[1], h[T.SHADOW]);
    if (big) grid.set(px + 2 * d[0], py + 2 * d[1], h[T.DEEP]);
  } else if (tp === 2) {
    // bracket / L
    const d = [
      [1, 0],
      [0, 1],
      [-1, 0],
      [0, -1],
    ][o];
    grid.set(px, py, h[T.LIGHT]);
    grid.set(px + d[0], py + d[1], h[T.MID_SHADOW]);
    grid.set(px + d[1], py - d[0], h[T.SHADOW]);
  } else {
    // chip
    grid.set(px, py, h[T.LIGHT]);
    grid.set(px + (o < 2 ? 1 : -1), py + (o % 2 ? 1 : 0), h[T.SHADOW]);
  }
}

function drawOrbitalHardpoint(grid, P, gh, cx, cy, sgn, pf, t, seed, config) {
  const h = P.hull;
  const pu = 0.5 + 0.5 * Math.sin(t * 4.5);
  const cores =
    config === 2
      ? [
          { x: cx - sgn * 2, y: cy, r: mix(0.4, 1.8, pf) },
          { x: cx + sgn * 2, y: cy, r: mix(0.3, 1.3, pf) },
        ]
      : [{ x: cx, y: cy, r: mix(0.4, 2.4, pf) }];
  for (const c of cores) {
    const r = Math.max(0, Math.round(c.r));
    if (r >= 1) {
      disc(grid, c.x, c.y, r, gh[T.BASE]);
      disc(grid, c.x, c.y, Math.max(0, r - 1), pu > 0.5 ? gh[T.LIGHT] : gh[T.BASE]);
    }
    grid.set(c.x, c.y, gh[T.RIM]);
  }
  const N = config === 1 ? 7 : 5;
  const spread = mix(0, HP_POD, pf);
  for (let k = 0; k < N; k++) {
    let ang, dist;
    if (config === 1) {
      // cluster: a bunched swarm trailing outboard
      const base = sgn > 0 ? 0 : Math.PI;
      ang = base - 0.7 + 1.4 * hash(k + 1, seed) + t * 0.4;
      dist = spread * (0.45 + 0.5 * hash(k + 7, seed));
    } else {
      ang = (k / N) * Math.PI * 2 + t * 0.55 + hash(k + 1, seed) * 0.8;
      dist = spread * (0.7 + 0.3 * hash(k + 7, seed));
    }
    const px = cx + Math.round(Math.cos(ang) * dist);
    const py = cy + Math.round(Math.sin(ang) * dist);
    const tp = Math.floor(hash(k + 3, seed) * 4) % 4;
    const o = ((Math.floor(ang / (Math.PI / 2) + t) % 4) + 4) % 4;
    drawShard(grid, h, px, py, tp, o, k === 0);
    if (dist > 2) {
      const mx = cx + Math.round(Math.cos(ang) * dist * 0.55);
      const my = cy + Math.round(Math.sin(ang) * dist * 0.55);
      grid.set(mx, my, (k + Math.floor(t * 2)) % 5 === 0 ? gh[T.LIGHT] : gh[T.SHADOW]); // filament / arc
    }
  }
}

// Orchestrate the symmetric pair for a head-on (front/rear) view.
function weaponDeploy(grid, lay, P, spec, opts, isFront) {
  const w = spec.weapons;
  if (!w || w.style === 'none' || w.count <= 0) return;
  const d = clamp01((opts && opts.deploy) || 0);
  const oh = clamp01((opts && opts.overheat) || 0);
  const ph = (opts && opts.phase) || 0;
  const t = (((ph % 1) + 1) % 1) * Math.PI * 2;
  const gh = heatRamp(P.glow, oh);
  const orbital = w.system === 'orbital';
  const seed = spec.greebles.seed | 0;
  const design = Math.floor(hash(seed, 91) * 6) % 6;
  const config = Math.floor(hash(seed, 53) * 3) % 3;
  const yBay = Math.round(lay.h * HP_BAY_Y);
  const edge = Math.round(lay.edgeAt(yBay));
  const pOpen = hpStage(0, 0.14, d);
  const pArm = hpStage(0.1, 0.55, d);
  const pBeam = hpStage(0.3, 0.72, d);
  const pForm = hpStage(0.66, 1, d);
  for (const sgn of [-1, 1]) {
    const x0 = sgn * edge;
    if (d < 0.04) {
      drawBaySeam(grid, P, x0, yBay);
      continue;
    }
    drawBayPanels(grid, P, x0, yBay, sgn, pOpen);
    if (pArm <= 0.02) continue;
    const room = (sgn < 0 ? lay.anchorX : lay.w - 1 - lay.anchorX) - edge - HP_POD - 1;
    const armLen = Math.max(1, Math.min(Math.round(HP_REACH * pArm), room));
    const end = x0 + sgn * armLen;
    if (!orbital) drawSpine(grid, P, x0, end, yBay, sgn); // slim piece leads (arm only)
    if (pBeam > 0.02) drawHoloTether(grid, P, gh, x0, end, yBay, sgn, t, pBeam); // tether follows
    drawEmitterNode(grid, P, gh, x0, yBay, sgn, t);
    if (pForm > 0.02) {
      if (orbital) drawOrbitalHardpoint(grid, P, gh, end, yBay, sgn, pForm, t, seed, config);
      else drawHardpoint(grid, P, gh, end, yBay, sgn, pForm, t, isFront, design);
    } else if (orbital) {
      grid.set(end, yBay, gh[T.RIM]); // leading energy seed
    }
  }
}

// End-on muzzle faces for each hardpoint design, as seen down the arm axis in
// the side view. Mirrors the six lateral designs in drawHardpoint so the side
// shows the ship's actual weapon, not a generic pod.
function drawHardpointEndOn(grid, P, gh, x, by, R, pu, design) {
  const h = P.hull;
  const a = P.accent;
  const hot = pu > 0.45 ? gh[T.RIM] : gh[T.LIGHT];
  if (design === 1) {
    // Lance: barrel bore + side rails.
    disc(grid, x, by, R, h[T.SHADOW]);
    disc(grid, x, by, Math.max(0, R - 1), h[T.DEEP]);
    if (R >= 2) disc(grid, x, by, R - 2, gh[T.BASE]);
    grid.set(x, by, hot);
    grid.set(x, by - R, a[T.LIGHT]);
    grid.set(x, by + R, a[T.LIGHT]);
  } else if (design === 2) {
    // Halo: hollow ring, suspended eye, spokes.
    disc(grid, x, by, R, h[T.SHADOW]);
    disc(grid, x, by, Math.max(0, R - 1), h[T.DEEP]);
    for (const [dx, dy] of [
      [0, -R],
      [0, R],
      [-R, 0],
      [R, 0],
    ])
      grid.set(x + dx, by + dy, h[T.MID_SHADOW]);
    grid.set(x, by, hot);
  } else if (design === 3) {
    // Trident: three vertically stacked muzzle points on a housing.
    disc(grid, x, by, R, h[T.SHADOW]);
    const s = Math.max(1, R - 1);
    for (const dy of [-s, 0, s]) {
      grid.set(x, by + dy, hot);
      grid.set(x - 1, by + dy, gh[T.BASE]);
    }
  } else if (design === 4) {
    // Coil: concentric coil rings around a charged core.
    for (let ri = R; ri >= 1; ri--)
      disc(grid, x, by, ri, ri % 2 === 0 ? gh[T.BASE] : h[T.MID_SHADOW]);
    grid.set(x, by, hot);
    if (pu > 0.5) {
      grid.set(x, by - R, gh[T.LIGHT]);
      grid.set(x, by + R, gh[T.LIGHT]);
    }
  } else if (design === 5) {
    // Spire: a tall thin blade seen edge-on, with a charged energy edge.
    const H = R + 1;
    for (let dy = -H; dy <= H; dy++)
      grid.set(x, by + dy, Math.abs(dy) <= 1 ? h[T.LIGHT] : h[T.MID_SHADOW]);
    for (let dy = -H + 1; dy <= H - 1; dy++)
      if ((dy + Math.floor(pu * 4)) % 2 === 0) grid.set(x + 1, by + dy, gh[T.LIGHT]);
    grid.set(x, by, gh[T.RIM]);
  } else {
    // Bastion: heavy diamond housing with top/bottom fins and a core.
    for (let dy = -R; dy <= R; dy++)
      for (let dx = -R; dx <= R; dx++) {
        if (Math.abs(dx) + Math.abs(dy) > R) continue;
        const col =
          dy <= -R + 1
            ? h[T.LIGHT]
            : dy < 0
              ? h[T.MID_SHADOW]
              : dy < R - 1
                ? h[T.SHADOW]
                : h[T.DEEP];
        grid.set(x + dx, by + dy, col);
      }
    grid.set(x, by, gh[T.BASE]);
    if (pu > 0.5) grid.set(x, by - 1, gh[T.LIGHT]);
    grid.set(x, by - R - 1, a[T.LIGHT]);
    grid.set(x, by + R + 1, a[T.LIGHT]);
  }
}

function drawOrbitalEndOn(grid, P, gh, x, by, R, pu, t, seed, config) {
  const h = P.hull;
  const hot = pu > 0.5 ? gh[T.LIGHT] : gh[T.BASE];
  if (config === 2) {
    // Dual: a forward orb with a second offset behind it.
    disc(grid, x, by, R, gh[T.BASE]);
    disc(grid, x, by, Math.max(0, R - 1), hot);
    grid.set(x, by, gh[T.RIM]);
    grid.set(x + 1, by - 1, gh[T.LIGHT]); // second core peeking
  } else {
    disc(grid, x, by, R, gh[T.BASE]);
    disc(grid, x, by, Math.max(0, R - 1), hot);
    grid.set(x, by, gh[T.RIM]);
  }
  const N = config === 1 ? 6 : 4; // cluster bunches more shards
  for (let k = 0; k < N; k++) {
    const ang =
      config === 1
        ? -0.7 + 1.4 * hash(k + 1, seed) + t * Math.PI * 2
        : (k / N) * Math.PI * 2 + t * Math.PI * 2;
    const dist = R + 1;
    grid.set(
      x + Math.round(Math.cos(ang) * dist),
      by + Math.round(Math.sin(ang) * dist),
      (k + Math.floor(t * 4)) % 2 ? gh[T.LIGHT] : h[T.SHADOW],
    );
  }
}

function weaponsSide(grid, layout, P, spec, opts) {
  const w = spec.weapons;
  if (!w || w.style === 'none' || w.count <= 0) return;
  const s = layout.side;
  const h = P.hull;
  const d = clamp01((opts && opts.deploy) || 0);
  const oh = clamp01((opts && opts.overheat) || 0);
  const gh = heatRamp(P.glow, oh);
  const orbital = w.system === 'orbital';
  const seed = spec.greebles.seed | 0;
  const design = Math.floor(hash(seed, 91) * 6) % 6; // same selection as the deploy
  const config = Math.floor(hash(seed, 53) * 3) % 3;
  const t = (opts && opts.phase) || 0;
  const pu = 0.5 + 0.5 * Math.sin(t * Math.PI * 4.5);
  const len = s.hullX1 - s.hullX0;
  // Single weapon station (one bay, port+starboard pair) seen end-on: the
  // near-side hardpoint, drawn as the ship's actual design's muzzle face.
  const x = Math.round(s.hullX0 + HP_BAY_Y * len);
  const e = s.envAt(x);
  if (!e) return;
  const bot = Math.round(e.bottom);
  const top = Math.round(e.top);
  const span = Math.max(1, top - bot);
  const by = bot + Math.round(span * HP_BAY_Y);
  if (d < 0.06) {
    grid.set(x, by, h[T.DEEP]); // closed bay hatch
    grid.set(x - 1, by, h[T.MID_SHADOW]);
    grid.set(x + 1, by, h[T.MID_SHADOW]);
    grid.set(x, by - 1, h[T.LIGHT]);
    grid.set(x, by + 1, h[T.SHADOW]);
    return;
  }
  const R = Math.max(1, Math.min(Math.round(mix(1, 3, d)), Math.floor(span / 2)));
  // Octagonal mounting collar (the bay rim the weapon emerges from).
  const steps = Math.max(12, (R + 1) * 6);
  for (let st = 0; st < steps; st++) {
    const ang = (st / steps) * Math.PI * 2;
    const cx = Math.round(x + Math.cos(ang) * (R + 1));
    const cy = Math.round(by + Math.sin(ang) * (R + 1));
    const sn = Math.sin(ang);
    grid.set(cx, cy, sn < -0.35 ? h[T.LIGHT] : sn > 0.35 ? h[T.SHADOW] : h[T.MID_SHADOW]);
  }
  if (orbital) drawOrbitalEndOn(grid, P, gh, x, by, R, pu, t, seed, config);
  else drawHardpointEndOn(grid, P, gh, x, by, R, pu, design);
  if (oh > 0.4) {
    grid.set(x - R - 1, by, gh[T.RIM]); // heat vents
    grid.set(x + R + 1, by, gh[T.RIM]);
  }
}

function weaponsRear(grid, layout, P, spec, opts) {
  weaponDeploy(grid, layout.rear, P, spec, opts, false);
}

function weaponsFront(grid, layout, P, spec, opts) {
  weaponDeploy(grid, layout.front, P, spec, opts, true);
}

// ── Damage overlay: progressive battle damage driven by opts.damage
// (0 pristine .. 1 critical). Scorch + charring accrue first, then
// electrical short-circuit arcs, hull breaches with fire, rising smoke,
// and the engine glow sputtering out. Fixed damage colours (fire is fire
// regardless of hull paint). Drawn last so it scars everything. ──
const DMG = {
  char: '#171b22',
  scorch: '#0c0e12',
  ember: '#ff6a1f',
  emberHot: '#ffd24a',
  spark: '#bfe8ff',
  sparkHot: '#ffffff',
  smoke: '#363b44',
};

function damageView(grid, layout, P, spec, opts) {
  const d = clamp01((opts && opts.damage) || 0);
  if (d <= 0) return;
  const seed = (spec.greebles.seed | 0) ^ 0x00da;
  const phase = ((((opts && opts.phase) || 0) % 1) + 1) % 1;
  const frame = Math.floor(phase * FRAMES);

  // Occupied hull cells (already-drawn pixels) to scar.
  const cells = [];
  for (let row = 0; row < grid.height; row++) {
    for (let col = 0; col < grid.width; col++) {
      const x = col - grid.anchorX;
      const y = grid.height - 1 - row;
      if (grid.has(x, y)) cells.push([x, y]);
    }
  }
  const n = cells.length;
  if (!n) return;

  // 1) Scorch / charring — accrues with damage.
  const scorchN = Math.round(d * n * 0.1);
  for (let i = 0; i < scorchN; i++) {
    const [x, y] = cells[Math.floor(hash(i * 3 + 1, seed) * n)];
    grid.set(x, y, hash(i * 7 + 2, seed) < 0.4 ? DMG.scorch : DMG.char);
  }

  // 2) Short-circuit arcs (mid damage) — flickering electrical sparks.
  if (d > 0.35) {
    const sparkN = 2 + Math.round(d * 4);
    for (let i = 0; i < sparkN; i++) {
      if (flick(frame, i * 11 + 3, seed) > 0.45) continue; // intermittent
      const [x, y] = cells[Math.floor(hash(i * 5 + 9, seed) * n)];
      grid.set(x, y, hash(i, seed) < 0.5 ? DMG.sparkHot : DMG.spark);
      const ax = x + (hash(i * 2, seed) < 0.5 ? 1 : -1);
      if (grid.has(ax, y)) grid.set(ax, y, DMG.spark); // jagged arc
    }
  }

  // 3) Hull breaches (high damage) — carved holes with fire embers.
  if (d > 0.5) {
    const breachN = 1 + Math.round((d - 0.5) * 4);
    for (let i = 0; i < breachN; i++) {
      const [bx, by] = cells[Math.floor(hash(i * 13 + 21, seed) * n)];
      for (let dx = -1; dx <= 1; dx++)
        for (let dy = -1; dy <= 1; dy++)
          if (Math.abs(dx) + Math.abs(dy) <= 1) grid.set(bx + dx, by + dy, DMG.scorch);
      grid.set(bx, by, flick(frame, i + bx, seed) < 0.6 ? DMG.emberHot : DMG.ember); // fire core
      grid.set(bx, by + 1, DMG.ember);
    }
  }

  // 4) Smoke (high damage) — gray wisps drifting up from breach points.
  if (d > 0.55) {
    const smokeN = 1 + Math.round((d - 0.55) * 4);
    for (let i = 0; i < smokeN; i++) {
      const [sx, sy] = cells[Math.floor(hash(i * 17 + 31, seed) * n)];
      const top = 2 + Math.round(d * 3);
      for (let k = 1; k <= top; k++) {
        const yy = sy + k;
        if (yy >= grid.height) break;
        if (flick(frame, k * 3 + i, seed) < 0.35) continue;
        const drift = Math.round(Math.sin(phase * Math.PI * 2 + k) * (k * 0.4));
        grid.set(sx + drift, yy, DMG.smoke);
      }
    }
  }

  // 5) Thrusters giving out — kill a rising fraction of engine-glow
  //    pixels, flickering (sputter), with the odd electrical spark.
  if (d > 0.4) {
    const g = P.glow;
    const glowset = [g[T.RIM], g[T.LIGHT], g[T.BASE]];
    let gi = 0;
    for (const [x, y] of cells) {
      if (!glowset.includes(grid.get(x, y))) continue;
      gi++;
      if (hash(gi * 3, seed) < (d - 0.4) * 1.6 && flick(frame, gi + x, seed) < 0.7) {
        grid.set(x, y, hash(gi, seed) < 0.3 ? DMG.spark : P.hull[T.SHADOW]); // dead / sputter
      }
    }
  }
}

// ─────────────────────────────────────────────────────────────────
// TOP-DOWN (plan) view renderers. Length runs vertically (tail at the
// bottom, nose at the top), beam horizontally. Lit from above: a bright
// dorsal centreline falling off to shadowed edges.
// ─────────────────────────────────────────────────────────────────
function hullTop(grid, layout, P, spec) {
  const t = layout.top;
  const h = P.hull;
  const a = P.accent;
  const seed = spec.greebles.seed | 0;
  const prowKind = Math.floor(hash(seed, 70) * 4) % 4; // matches side: 0 sensor 1 ram 2 needle 3 split
  const y0 = t.hullY0;
  const y1 = t.hullY1;
  const span = y1 - y0 || 1;

  // ── Faceted deck. Hard-edged bands give the plan view a chiselled read:
  // a sharp dorsal ridge, a lit deck plane, a chine bevel, a shaded flank,
  // and a crisp dark edge. The deck/chine fractions tighten toward the
  // nose so the facets taper into the prow (angular, not domed). ──
  for (let y = y0; y <= y1; y++) {
    const half = Math.round(t.edgeAt(y));
    if (half < 0) continue;
    const s = (y - y0) / span;
    const taper = mix(1, 0.7, clamp01((s - 0.55) / 0.45)); // facets pinch forward
    const ridge = half >= 5 ? 1 : 0;
    const deckEdge = Math.max(ridge + 1, Math.round(half * 0.44 * taper));
    const chine = Math.max(deckEdge + 1, Math.round(half * 0.74 * taper));
    for (let x = -half; x <= half; x++) {
      const ax = Math.abs(x);
      const lit = x < 0; // soft key light from port; starboard reads a step darker
      let col;
      if (ax === 0 && ridge)
        col = h[T.RIM]; // sharp ridge crest
      else if (ax <= ridge)
        col = h[T.LIGHT]; // ridge shoulder
      else if (ax <= deckEdge)
        col = lit ? h[T.LIGHT] : h[T.BASE]; // lit deck facet
      else if (ax <= chine)
        col = lit ? h[T.BASE] : h[T.MID_SHADOW]; // chine bevel facet
      else if (ax < half)
        col = lit ? h[T.MID_SHADOW] : h[T.SHADOW]; // flank facet
      else col = lit ? h[T.SHADOW] : h[T.DEEP]; // crisp edge
      grid.set(x, y, col);
    }
    // Hard chine accent line, angled with the taper.
    if (s > 0.1 && s < 0.9 && chine >= 2 && chine < half) {
      grid.set(-chine, y, a[T.BASE]);
      grid.set(chine, y, a[T.BASE]);
    }
  }

  // ── Stern engine deck: an angular recessed bay, stepped/beveled inward,
  // darker, framing where the nozzles mount. ──
  const sternHalf = Math.round(t.edgeAt(y0));
  for (let dy = 0; dy <= 2; dy++) {
    const w = Math.max(1, sternHalf - dy); // beveled corners
    setSpan(grid, y0 + dy, -w, w, h[T.DEEP]);
  }
  const lip = Math.round(sternHalf * 0.7);
  setSpan(grid, y0 + 3, -lip, lip, h[T.MID_SHADOW]); // lit bay lip

  // ── Intake notches on the shoulder flanks (angular scoops). ──
  const shoulderY = y0 + Math.round(0.26 * span);
  const sh = Math.round(t.edgeAt(shoulderY));
  if (sh >= 4) {
    for (const sx of [-1, 1]) {
      grid.set(sx * sh, shoulderY, h[T.DEEP]); // notch cut into the edge
      grid.set(sx * (sh - 1), shoulderY, a[T.BASE]); // lit scoop lip
      grid.set(sx * sh, shoulderY + 1, h[T.LIGHT]); // aft edge catch
    }
  }

  // ── Chevron panel facets across the deck (angular plating, points fore). ──
  for (const pf of [0.4, 0.6, 0.8]) {
    const cy = y0 + Math.round(pf * span);
    const half = Math.round(t.edgeAt(cy));
    for (let x = -half + 1; x <= half - 1; x++) {
      const yy = cy - Math.round(Math.abs(x) * 0.34);
      if (yy >= y0 && (x + seed) % 2 === 0) grid.set(x, yy, h[T.DEEP]);
    }
  }

  // ── Angular prow echoing the side-view nose variant. ──
  // Bevel the last rows into an arrowhead first.
  for (let dy = 0; dy <= Math.min(3, span); dy++) {
    const yy = y1 - dy;
    const hw = Math.round(t.edgeAt(yy));
    grid.set(-hw, yy, h[T.DEEP]);
    grid.set(hw, yy, h[T.DEEP]);
  }
  const noseHalf = Math.max(1, Math.round(t.edgeAt(y1 - 1)));
  if (prowKind === 1) {
    // Blunt ram: heavy flat cap, chamfered corners.
    setSpan(grid, y1, -noseHalf, noseHalf, h[T.MID_SHADOW]);
    setSpan(grid, y1, -1, 1, h[T.LIGHT]);
  } else if (prowKind === 2) {
    // Needle / probe: a bright spear at the very tip.
    grid.set(0, y1, a[T.RIM]);
    grid.set(0, y1 - 1, h[T.LIGHT]);
  } else if (prowKind === 3) {
    // Split prow: forked tip, two tines with a dark notch.
    grid.set(0, y1, h[T.DEEP]); // notch
    grid.set(-1, y1, h[T.RIM]);
    grid.set(1, y1, h[T.RIM]);
    grid.set(-1, y1 - 1, h[T.LIGHT]);
    grid.set(1, y1 - 1, h[T.LIGHT]);
  } else {
    // Sensor cluster: tip catch + forward sensor dot.
    grid.set(0, y1, h[T.RIM]);
    grid.set(0, y1 - 1, a[T.RIM]);
  }
}

function wingsTop(grid, layout, P) {
  const t = layout.top;
  const w = t.wings;
  if (!w || w.style === 'none') return;
  const h = P.hull;
  const a = P.accent;
  const rootY = w.rootY;
  const span = w.span;
  const rootHalf = Math.round(t.edgeAt(rootY));
  for (const sgn of [-1, 1]) {
    for (let k = 1; k <= span; k++) {
      const x = sgn * (rootHalf + k);
      const sweep = w.style === 'straight' ? 0 : Math.round(k * 0.6); // aft sweep outboard
      const chord =
        w.style === 'delta'
          ? Math.max(1, Math.round((span - k + 1) * 0.7)) // tapers to a point
          : w.style === 'forked'
            ? 2
            : 3;
      for (let c = 0; c <= chord; c++) {
        const y = rootY - sweep - c;
        grid.set(x, y, c === 0 ? h[T.LIGHT] : c === chord ? h[T.SHADOW] : h[T.MID_SHADOW]);
      }
      if (w.style === 'forked' && k > span * 0.5) grid.set(x, rootY - sweep + 1, h[T.MID_SHADOW]); // split tip
      if (k === span) grid.set(x, rootY - sweep, a[T.RIM]); // wingtip nav light
    }
  }
}

function enginesTop(grid, layout, P, spec, opts) {
  const t = layout.top;
  if (!t.engCount) return;
  const g = P.glow;
  const h = P.hull;
  const thrust = opts && opts.thrust != null ? clamp01(opts.thrust) : 1;
  const b = boost(opts, clamp01(spec.engines.intensity), spec.engines.anim);
  const sternHalf = Math.round(t.edgeAt(t.hullY0));
  const n = t.engCount;
  const r = Math.max(1, t.nozzleR - 1);
  const shape = spec.engines.shape || 'bell';
  for (let i = 0; i < n; i++) {
    const cx = n === 1 ? 0 : Math.round(mix(-sternHalf * 0.6, sternHalf * 0.6, i / (n - 1)));
    const cy = t.hullY0;
    // Mount the booster seats on, shaped to match the nozzle (round ring for
    // bell/ring/cluster, tall frame for slot, square for block). Fore side
    // (toward the hull) is lit; aft rim shadowed.
    if (shape === 'block') {
      const m = r + 1;
      for (let dx = -m; dx <= m; dx++) {
        grid.set(cx + dx, cy + m, h[T.LIGHT]);
        grid.set(cx + dx, cy - m, h[T.DEEP]);
      }
      for (let dy = -m + 1; dy <= m - 1; dy++) {
        grid.set(cx - m, cy + dy, h[T.MID_SHADOW]);
        grid.set(cx + m, cy + dy, h[T.MID_SHADOW]);
      }
      grid.set(cx - m, cy + m, h[T.RIM]);
      grid.set(cx + m, cy + m, h[T.RIM]);
    } else if (shape === 'slot') {
      const mw = Math.max(1, Math.round(r * 0.5)) + 1;
      const mh = r + 1;
      for (let dx = -mw; dx <= mw; dx++) {
        grid.set(cx + dx, cy + mh, h[T.LIGHT]);
        grid.set(cx + dx, cy - mh, h[T.DEEP]);
      }
      for (let dy = -mh + 1; dy <= mh - 1; dy++) {
        grid.set(cx - mw, cy + dy, h[T.MID_SHADOW]);
        grid.set(cx + mw, cy + dy, h[T.MID_SHADOW]);
      }
      grid.set(cx - mw, cy + mh, h[T.RIM]);
      grid.set(cx + mw, cy + mh, h[T.RIM]);
    } else {
      const m = r + 1;
      const steps = Math.max(12, m * 6);
      for (let st = 0; st < steps; st++) {
        const ang = (st / steps) * Math.PI * 2;
        const x = Math.round(cx + Math.cos(ang) * m);
        const y = Math.round(cy + Math.sin(ang) * m);
        const sn = Math.sin(ang); // +y = fore (toward hull) = lit
        grid.set(x, y, sn > 0.35 ? h[T.LIGHT] : sn < -0.35 ? h[T.DEEP] : h[T.MID_SHADOW]);
      }
      const bd = Math.max(1, Math.round(m * 0.7));
      grid.set(cx - bd, cy + bd, h[T.RIM]);
      grid.set(cx + bd, cy + bd, h[T.RIM]);
    }
    disc(grid, cx, cy, r, h[T.MID_SHADOW]); // nozzle housing
    disc(grid, cx, cy, Math.max(0, r - 1), g[T.BASE]); // throat glow
    grid.set(cx, cy, b.pulse > 0.5 ? g[T.RIM] : g[T.LIGHT]); // hot core
    const len = Math.round(thrust * t.plume * (0.6 + 0.4 * b.pulse)); // plume streams aft (down)
    for (let k = 1; k <= len; k++) {
      const yy = cy - k;
      const col = k < len * 0.4 ? g[T.LIGHT] : k < len * 0.75 ? g[T.BASE] : g[T.SHADOW];
      grid.set(cx, yy, col);
      if (r > 1 && k < len * 0.5) {
        grid.set(cx - 1, yy, g[T.SHADOW]);
        grid.set(cx + 1, yy, g[T.SHADOW]);
      }
    }
  }
}

function cockpitTop(grid, layout, P) {
  const t = layout.top;
  const c = t.cockpit;
  const gl = P.glass;
  const hw = c.half;
  for (let dy = -hw; dy <= hw; dy++) {
    let w = Math.round(hw * (1 - Math.abs(dy) / (hw + 1)));
    w = Math.min(w, Math.max(0, Math.round(t.edgeAt(c.cy + dy)))); // contain to hull edge
    for (let dx = -w; dx <= w; dx++) {
      const col = dy < 0 ? gl[T.LIGHT] : dx === 0 ? gl[T.RIM] : gl[T.BASE];
      grid.set(dx, c.cy + dy, col);
    }
  }
  grid.set(0, c.cy - hw, gl[T.RIM]); // forward canopy glint
}

function greeblesTop(grid, layout, P, spec) {
  const t = layout.top;
  const density = clamp01(spec.greebles.density);
  if (density <= 0) return;
  const a = P.accent;
  const h = P.hull;
  const seed = (spec.greebles.seed | 0) ^ 0x7e3;
  const len = t.hullY1 - t.hullY0;
  const count = Math.round(density * len * 0.5);
  for (let i = 0; i < count; i++) {
    const y = t.hullY0 + 1 + Math.floor(hash(i * 2 + 1, seed) * (len - 2));
    const half = Math.round(t.edgeAt(y));
    if (half < 3) continue;
    const spineW = half >= 5 ? 1 : 0; // keep detail off the lit centreline
    const x = spineW + 1 + Math.floor(hash(i * 3 + 3, seed) * Math.max(1, half - 2 - spineW));
    const col = hash(i * 5 + 9, seed) < 0.2 ? a[T.RIM] : h[T.DEEP];
    grid.set(-x, y, col); // symmetric panel bits
    grid.set(x, y, col);
  }
}

function weaponsTop(grid, layout, P, spec, opts) {
  // Hardpoints deploy laterally (port/starboard) here, same as front/rear, so
  // the deploy machinery is reused on the plan layout (bay sits along length).
  weaponDeploy(grid, layout.top, P, spec, opts, false);
}

function thrustersTop(grid, layout, P, spec, opts) {
  const t = layout.top;
  const h = P.hull;
  const rcsY = t.hullY0 + Math.round((t.hullY1 - t.hullY0) * 0.55);
  const half = Math.round(t.edgeAt(rcsY));
  if (half < 2) return;
  grid.set(-half, rcsY, h[T.DEEP]); // lateral port nubs
  grid.set(half, rcsY, h[T.DEEP]);
  const b = boost(opts, clamp01(spec.engines.intensity));
  const rcs = (opts && opts.rcs) || 'none';
  const seed = spec.greebles.seed;
  if (rcs === 'left') rcsPuff(grid, P, -half - 1, rcsY, -1, 0, 4, b.frame, seed);
  if (rcs === 'right') rcsPuff(grid, P, half + 1, rcsY, 1, 0, 4, b.frame, seed);
  if (rcs === 'up') rcsPuff(grid, P, 0, t.hullY1, 0, 1, 4, b.frame, seed); // nose-forward jets
  if (rcs === 'down') rcsPuff(grid, P, 0, t.hullY0, 0, -1, 4, b.frame, seed); // aft jets
}

// ─────────────────────────────────────────────────────────────────────
// Spoilers / tail aero. A typed component (spec.wings.spoiler) drawn in
// every view so the silhouette reads consistently from all angles.
// Optional engine slots (spec.wings.spoilerSlots) add small glowing
// nacelle pods at the tips of types that carry them.
//   none  - nothing
//   wing  - single airfoil bar on twin struts (classic GT wing)
//   dual  - stacked twin-deck airfoil
//   swept - blade with up-/aft-kicked tips
//   vfin  - twin angled fins forming a V (vertical stabilisers)
//   whale - wide bar with vertical tip endplates
// ─────────────────────────────────────────────────────────────────────
function spoilerHasTips(type) {
  return type === 'wing' || type === 'dual' || type === 'whale';
}
function spoilerSlotsOn(spec, type) {
  return !!(spec.wings && spec.wings.spoilerSlots) && spoilerHasTips(type);
}
function spoilerType(spec) {
  return (spec.wings && spec.wings.spoiler) || 'none';
}

// REAR (head-on): mounted just above the engine block.
function spoilerRear(grid, layout, P, spec) {
  const type = spoilerType(spec);
  if (type === 'none') return;
  const r = layout.rear;
  const h = P.hull;
  const a = P.accent;
  const gl = P.glow;
  const spread = r.nozzles.length
    ? Math.max(...r.nozzles.map((e) => Math.abs(e.cx) + e.r))
    : Math.round(r.edgeAt(r.ebH));
  const span = Math.max(2, spread + 1);
  const mountY = r.ebH + 1; // strut root on the engine block
  const deckY = r.ebH + 4; // raised so the airfoil clears the engine glow
  const ep = Math.max(1, Math.round(span * 0.6));
  const slots = spoilerSlotsOn(spec, type);
  const strut = (x, y0, y1) => {
    for (let y = y0; y <= y1; y++) grid.set(x, y, h[T.SHADOW]);
  };
  const pod = (x, y) => {
    grid.set(x, y, gl[T.LIGHT]);
    grid.set(x, y + 1, gl[T.RIM]);
  };
  if (type === 'wing' || type === 'swept') {
    const wingY = deckY + 2;
    const lift = type === 'swept' ? 1 : 0; // kicked-up tips
    setSpan(grid, wingY, -span, span, h[T.MID_SHADOW]);
    setSpan(grid, wingY + 1, -span, span, h[T.LIGHT]);
    strut(-ep, mountY, wingY);
    strut(ep, mountY, wingY);
    for (const sx of [-span, span]) {
      grid.set(sx, wingY + lift, a[T.RIM]);
      if (lift) grid.set(sx, wingY + 1, h[T.LIGHT]);
    }
    if (slots) {
      pod(-span, wingY + lift);
      pod(span, wingY + lift);
    }
  } else if (type === 'dual') {
    const loY = deckY + 1;
    const hiY = deckY + 3;
    setSpan(grid, loY, -span, span, h[T.MID_SHADOW]);
    setSpan(grid, hiY, -span, span, h[T.MID_SHADOW]);
    setSpan(grid, hiY + 1, -span, span, h[T.LIGHT]);
    strut(-ep, mountY, hiY);
    strut(ep, mountY, hiY);
    grid.set(-span, hiY, a[T.RIM]);
    grid.set(span, hiY, a[T.RIM]);
    if (slots) {
      pod(-span, hiY + 1);
      pod(span, hiY + 1);
    }
  } else if (type === 'vfin') {
    const baseY = mountY;
    const topY = mountY + 6;
    for (let i = 0; i <= span; i++) {
      const yy = baseY + Math.round((topY - baseY) * (i / (span || 1)));
      const tip = i === span;
      grid.set(-i, yy, tip ? a[T.RIM] : h[T.MID_SHADOW]);
      grid.set(i, yy, tip ? a[T.RIM] : h[T.MID_SHADOW]);
      if (i > 0) {
        grid.set(-i, yy - 1, h[T.LIGHT]);
        grid.set(i, yy - 1, h[T.LIGHT]);
      }
    }
  } else if (type === 'whale') {
    const wingY = deckY + 2;
    setSpan(grid, wingY, -span, span, h[T.MID_SHADOW]);
    setSpan(grid, wingY + 1, -span, span, h[T.LIGHT]);
    strut(-ep, mountY, wingY);
    strut(ep, mountY, wingY);
    for (const sx of [-span, span]) {
      grid.set(sx, wingY, h[T.MID_SHADOW]); // vertical endplate
      grid.set(sx, wingY + 2, a[T.RIM]);
    }
    if (slots) {
      pod(-span, wingY + 2);
      pod(span, wingY + 2);
    }
  }
}

// SIDE (profile): aft-dorsal, struts seated on the deck.
function spoilerSide(grid, layout, P, spec) {
  const type = spoilerType(spec);
  if (type === 'none') return;
  const s = layout.side;
  const h = P.hull;
  const a = P.accent;
  const gl = P.glow;
  const len = s.hullX1 - s.hullX0;
  const foreX = Math.round(s.hullX0 + 0.22 * len);
  const aftX = Math.round(s.hullX0 + 0.08 * len);
  const fe = s.envAt(foreX);
  const ae = s.envAt(aftX);
  if (!fe || !ae) return;
  const deckTop = Math.round(fe.top);
  const barY = deckTop + 3;
  const slots = spoilerSlotsOn(spec, type);
  const strutDown = (x, yTo) => {
    const e = s.envAt(x);
    if (!e) return;
    for (let yy = Math.round(e.top) + 1; yy < yTo; yy++) grid.set(x, yy, h[T.SHADOW]);
  };
  const pod = (x, y) => {
    grid.set(x, y, gl[T.LIGHT]);
    grid.set(x, y + 1, gl[T.RIM]);
  };
  if (type === 'wing' || type === 'whale') {
    for (let x = aftX; x <= foreX; x++) {
      grid.set(x, barY, h[T.LIGHT]);
      grid.set(x, barY - 1, h[T.MID_SHADOW]);
    }
    strutDown(foreX, barY - 1);
    strutDown(aftX, barY - 1);
    grid.set(aftX, barY, a[T.RIM]);
    if (type === 'whale') {
      grid.set(aftX, barY + 1, h[T.MID_SHADOW]); // endplate tick
      grid.set(foreX, barY + 1, h[T.MID_SHADOW]);
    }
    if (slots) {
      pod(aftX, barY + 1);
      pod(foreX, barY + 1);
    }
  } else if (type === 'swept') {
    for (let x = aftX; x <= foreX; x++) {
      const tt = (x - aftX) / (foreX - aftX || 1);
      const yy = barY + Math.round((1 - tt) * 1); // aft end rides higher
      grid.set(x, yy, h[T.LIGHT]);
      grid.set(x, yy - 1, h[T.MID_SHADOW]);
    }
    strutDown(foreX, barY - 1);
    strutDown(aftX, barY);
    grid.set(aftX, barY + 1, a[T.RIM]);
  } else if (type === 'dual') {
    for (let x = aftX; x <= foreX; x++) {
      grid.set(x, deckTop + 2, h[T.MID_SHADOW]);
      grid.set(x, barY + 1, h[T.LIGHT]);
    }
    strutDown(foreX, barY + 1);
    strutDown(aftX, barY + 1);
    grid.set(aftX, barY + 1, a[T.RIM]);
    if (slots) {
      pod(aftX, barY + 2);
      pod(foreX, barY + 2);
    }
  } else if (type === 'vfin') {
    const finX = Math.round((aftX + foreX) / 2);
    const baseY = deckTop + 1;
    const tipY = deckTop + 5;
    triFill(grid, [aftX, baseY], [foreX, baseY], [finX, tipY], h[T.MID_SHADOW]);
    for (let yy = baseY; yy <= tipY; yy++) grid.set(finX, yy, h[T.LIGHT]);
    grid.set(finX, tipY, a[T.RIM]);
  }
}

// FRONT (far-tail echo, dimmer and at the top edge).
function spoilerFront(grid, layout, P, spec) {
  const type = spoilerType(spec);
  if (type === 'none') return;
  const f = layout.front;
  const h = P.hull;
  const a = P.accent;
  const gl = P.glow;
  const topY = f.h - 1;
  const wingY = f.h - 2;
  const span = Math.round(f.edgeAt(wingY)) + 3;
  const slots = spoilerSlotsOn(spec, type);
  const pod = (x, y) => {
    grid.set(x, y, gl[T.LIGHT]);
    grid.set(x, y - 1, gl[T.RIM]);
  };
  if (type === 'wing' || type === 'swept') {
    setSpan(grid, wingY, -span, span, h[T.MID_SHADOW]);
    setSpan(grid, topY, -span, span, h[T.LIGHT]);
    grid.set(-span, topY, a[T.RIM]);
    grid.set(span, topY, a[T.RIM]);
    if (slots) {
      pod(-span, topY);
      pod(span, topY);
    }
  } else if (type === 'dual') {
    setSpan(grid, wingY - 1, -span, span, h[T.MID_SHADOW]);
    setSpan(grid, topY, -span, span, h[T.LIGHT]);
    grid.set(-span, topY, a[T.RIM]);
    grid.set(span, topY, a[T.RIM]);
    if (slots) {
      pod(-span, topY);
      pod(span, topY);
    }
  } else if (type === 'vfin') {
    for (let i = 0; i <= span; i++) {
      const yy = topY - Math.round(2 * (i / (span || 1)));
      const tip = i === span;
      grid.set(-i, yy, tip ? a[T.RIM] : h[T.MID_SHADOW]);
      grid.set(i, yy, tip ? a[T.RIM] : h[T.MID_SHADOW]);
    }
  } else if (type === 'whale') {
    setSpan(grid, wingY, -span, span, h[T.MID_SHADOW]);
    setSpan(grid, topY, -span, span, h[T.LIGHT]);
    grid.set(-span, wingY - 1, h[T.LIGHT]); // endplates up
    grid.set(span, wingY - 1, h[T.LIGHT]);
    grid.set(-span, topY, a[T.RIM]);
    grid.set(span, topY, a[T.RIM]);
    if (slots) {
      pod(-span, wingY - 1);
      pod(span, wingY - 1);
    }
  }
}

// TOP (plan): a lateral element across the tail near the stern.
function spoilerTop(grid, layout, P, spec) {
  const type = spoilerType(spec);
  if (type === 'none') return;
  const t = layout.top;
  const h = P.hull;
  const a = P.accent;
  const gl = P.glow;
  const baseY = t.hullY0 + 2; // near the stern
  const half = Math.round(t.edgeAt(baseY));
  const span = Math.max(2, half + 2);
  const slots = spoilerSlotsOn(spec, type);
  const pod = (x, y) => {
    grid.set(x, y, gl[T.LIGHT]);
    grid.set(x, y + 1, gl[T.RIM]);
  };
  if (type === 'wing') {
    setSpan(grid, baseY, -span, span, h[T.MID_SHADOW]);
    setSpan(grid, baseY + 1, -span, span, h[T.LIGHT]);
    grid.set(-span, baseY, a[T.RIM]);
    grid.set(span, baseY, a[T.RIM]);
    if (slots) {
      pod(-span, baseY);
      pod(span, baseY);
    }
  } else if (type === 'swept') {
    for (let i = 0; i <= span; i++) {
      const yy = baseY + 1 - Math.round(1 * (i / (span || 1))); // tips sweep aft
      grid.set(-i, yy, h[T.MID_SHADOW]);
      grid.set(i, yy, h[T.MID_SHADOW]);
      grid.set(-i, yy + 1, h[T.LIGHT]);
      grid.set(i, yy + 1, h[T.LIGHT]);
    }
    grid.set(-span, baseY, a[T.RIM]);
    grid.set(span, baseY, a[T.RIM]);
    if (slots) {
      pod(-span, baseY);
      pod(span, baseY);
    }
  } else if (type === 'dual') {
    setSpan(grid, baseY, -span, span, h[T.MID_SHADOW]);
    setSpan(grid, baseY + 2, -span, span, h[T.LIGHT]);
    grid.set(-span, baseY + 2, a[T.RIM]);
    grid.set(span, baseY + 2, a[T.RIM]);
    if (slots) {
      pod(-span, baseY + 2);
      pod(span, baseY + 2);
    }
  } else if (type === 'vfin') {
    for (let i = 0; i <= span; i++) {
      const yy = baseY + Math.round(1 * (i / (span || 1)));
      const tip = i === span;
      grid.set(-i, yy, tip ? a[T.RIM] : h[T.MID_SHADOW]);
      grid.set(i, yy, tip ? a[T.RIM] : h[T.MID_SHADOW]);
    }
  } else if (type === 'whale') {
    setSpan(grid, baseY, -span, span, h[T.MID_SHADOW]);
    setSpan(grid, baseY + 1, -span, span, h[T.LIGHT]);
    for (const sx of [-span, span]) {
      grid.set(sx, baseY - 1, h[T.MID_SHADOW]); // fore-aft endplate ticks
      grid.set(sx, baseY + 1, a[T.RIM]);
    }
    if (slots) {
      pod(-span, baseY);
      pod(span, baseY);
    }
  }
}

export const MODULES = {
  wings: { side: wingsSide, rear: wingsRear, front: wingsFront, top: wingsTop },
  spoiler: { side: spoilerSide, rear: spoilerRear, front: spoilerFront, top: spoilerTop },
  hull: { side: hullSide, rear: hullRear, front: hullFront, top: hullTop },
  engines: { side: enginesSide, rear: enginesRear, front: enginesFront, top: enginesTop },
  cockpit: { side: cockpitSide, front: cockpitFront, top: cockpitTop },
  greebles: { side: greeblesSide, rear: greeblesRear, front: greeblesFront, top: greeblesTop },
  weapons: { side: weaponsSide, rear: weaponsRear, front: weaponsFront, top: weaponsTop },
  thrusters: { side: thrustersSide, rear: thrustersRear, front: thrustersFront, top: thrustersTop },
  damage: { side: damageView, rear: damageView, front: damageView, top: damageView },
};

// Rear: glowing nacelles draw last (nearest). Front: the engine glow
// halo draws first (behind the hull), the canopy face sits on top.
// Weapons sit on top of the hull surface (after greebles).
export const ZORDER = {
  side: [
    'hull',
    'wings',
    'spoiler',
    'engines',
    'cockpit',
    'greebles',
    'weapons',
    'thrusters',
    'damage',
  ],
  rear: ['wings', 'hull', 'greebles', 'weapons', 'engines', 'spoiler', 'thrusters', 'damage'],
  front: [
    'engines',
    'wings',
    'hull',
    'spoiler',
    'cockpit',
    'greebles',
    'weapons',
    'thrusters',
    'damage',
  ],
  top: [
    'hull',
    'wings',
    'spoiler',
    'greebles',
    'engines',
    'weapons',
    'thrusters',
    'cockpit',
    'damage',
  ],
};
