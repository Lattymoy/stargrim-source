// ─────────────────────────────────────────────────────────────
// Star map renderer (Space Map Arc Phase 4)
//
// Top-down view of ONE solar system from generateSystem(): the star at
// centre, faint orbit rings, the asteroid belt as a speckled annulus,
// planets (and their moons / station) at their live orbital positions
// from computeOrbits(t), and the stargate parked at the system edge
// (the fly-out point to the galaxy map). Same viewport primitive as the
// galaxy / universe maps (world-unit pan + zoom), so the three tiers feel
// continuous. The star and stargate use the real celestial sprites
// (cached); planets are shaded colour discs at nav-map scale (not real
// scale, which would be invisible). Emissive. See [[Space Map Arc]].
// ─────────────────────────────────────────────────────────────

import { generateSystem } from '../systemGenerator.js';
import { computeOrbits } from '../orbitalMechanics.js';
import { renderBody } from '../celestial/index.js';
import { makeRng, childSeed } from './cosmosSeeds.js';

/** Visual tuning. */
export const STAR_MAP_TUNING = {
  NATIVE: 200,
  ZOOM: 1, // viewport zoom (1 = whole system)
  SPAN: 1300, // world units across the view at zoom 1 (system radius ~570)
  ORBIT_RING: 0.5, // orbit-ring opacity gain
  BELT: 1.0, // asteroid-belt speckle density gain
  STAR_SIZE: 0.16, // star sprite size (fraction of native)
  GATE_SIZE: 0.12, // stargate sprite size (fraction of native)
  PLANET_SIZE: 1.0, // planet-disc size multiplier
  BG_DUST: 1.0, // backdrop starfield density
  TIME_SCALE: 30, // seconds of orbital time per ROT unit (tuner motion)
  ROT_SPEED: 1.0,
};

// ── Per-seed cache: the generated system + its real star / stargate
//    sprites (rendered once, scaled on draw). ──
const _cache = new Map();
function getSystemBundle(seed) {
  let b = _cache.get(seed);
  if (!b) {
    const sys = generateSystem(seed);
    const star = renderBody({
      type: 'star',
      classId: sys.center.starColor,
      seed,
      rotation: 0,
    }).canvas;
    const starC = copyCanvas(star);
    const gateSprite = renderBody({ type: 'stargate', seed, rotation: 0 }).canvas;
    const gateC = copyCanvas(gateSprite);
    b = { sys, starC, gateC };
    _cache.set(seed, b);
    if (_cache.size > 24) _cache.delete(_cache.keys().next().value);
  }
  return b;
}
function copyCanvas(src) {
  const c = document.createElement('canvas');
  c.width = src.width;
  c.height = src.height;
  c.getContext('2d').drawImage(src, 0, 0);
  return c;
}

let _canvas = null;
let _ctx = null;
function ensureCanvas() {
  if (!_canvas) {
    _canvas = document.createElement('canvas');
    _ctx = /** @type {CanvasRenderingContext2D} */ (_canvas.getContext('2d'));
  }
  return _ctx;
}

/**
 * Render the star map.
 * @param {object} spec { seed, zoom?, panX?, panY?, time?, tuning? }
 *   pan is in system world-units; time is elapsed seconds (orbital phase).
 * @returns {{ canvas: HTMLCanvasElement, N: number, surfaceR: number }}
 */
export function renderStarMap(spec) {
  const T = spec.tuning || STAR_MAP_TUNING;
  const seed = spec.seed >>> 0 || 1;
  const { sys, starC, gateC } = getSystemBundle(seed);
  const time = spec.time || 0;
  const zoom = spec.zoom != null ? spec.zoom : T.ZOOM != null ? T.ZOOM : 1;
  const panX = spec.panX || 0;
  const panY = spec.panY || 0;
  const span = T.SPAN || sys.bounds * 2.3;

  const N = Math.max(48, Math.round(T.NATIVE));
  const cctx = ensureCanvas();
  _canvas.width = N;
  _canvas.height = N;
  const half = N / 2;
  const ppu = (N * zoom) / span; // pixels per world unit
  const project = (wx, wy) => [half + (wx - panX) * ppu, half + (wy - panY) * ppu];

  // ── Backdrop: deep space + slow-parallax local starfield ──
  cctx.fillStyle = '#04050d';
  cctx.fillRect(0, 0, N, N);
  const vg = cctx.createRadialGradient(half, half, N * 0.06, half, half, N * 0.7);
  vg.addColorStop(0, 'rgba(22,24,44,0.4)');
  vg.addColorStop(1, 'rgba(2,3,9,0)');
  cctx.fillStyle = vg;
  cctx.fillRect(0, 0, N, N);
  const sr = makeRng(childSeed(seed, 0x57a1));
  const stars = Math.floor(N * N * 0.01 * T.BG_DUST);
  for (let i = 0; i < stars; i++) {
    // sky-units [-1.3,1.3], near-fixed parallax (0.06 of camera pan)
    const ux = sr() * 2.6 - 1.3;
    const uy = sr() * 2.6 - 1.3;
    const sx = half + ux * half - panX * ppu * 0.06;
    const sy = half + uy * half - panY * ppu * 0.06;
    if (sx < 0 || sx >= N || sy < 0 || sy >= N) continue;
    const a = (0.12 + 0.4 * sr()) * T.BG_DUST;
    const t = sr();
    const c = t > 0.85 ? [255, 226, 188] : t > 0.6 ? [200, 214, 255] : [228, 232, 245];
    cctx.fillStyle = `rgba(${c[0]},${c[1]},${c[2]},${a.toFixed(3)})`;
    cctx.fillRect(sx | 0, sy | 0, 1, 1);
  }

  const [scx, scy] = project(0, 0); // star centre on screen

  // ── Orbit rings (faint circles at each planet's orbit radius) ──
  if (T.ORBIT_RING > 0) {
    cctx.lineWidth = 1;
    for (const p of sys.planets) {
      const rr = p.orbitRadius * ppu;
      if (rr < 2 || rr > N * 1.6) continue;
      cctx.strokeStyle = `rgba(120,150,210,${(0.22 * T.ORBIT_RING).toFixed(3)})`;
      cctx.beginPath();
      cctx.arc(scx, scy, rr, 0, Math.PI * 2);
      cctx.stroke();
    }
  }

  // ── Asteroid belt: speckled annulus ──
  if (sys.asteroidBelt && T.BELT > 0) {
    const belt = sys.asteroidBelt;
    const br = makeRng(childSeed(seed, 0xbe17));
    const cnt = Math.floor((belt.density || 30) * 6 * T.BELT);
    cctx.fillStyle = 'rgba(150,140,125,0.5)';
    for (let i = 0; i < cnt; i++) {
      const ang = br() * Math.PI * 2;
      const rad = belt.orbitRadius + (br() * 2 - 1) * belt.width;
      const [sx, sy] = project(Math.cos(ang) * rad, Math.sin(ang) * rad);
      if (sx < 0 || sx >= N || sy < 0 || sy >= N) continue;
      cctx.fillRect(sx | 0, sy | 0, 1, 1);
    }
  }

  // ── Bodies at live orbital positions ──
  const objs = computeOrbits(sys, time);
  cctx.imageSmoothingEnabled = false;
  for (const o of objs) {
    const [sx, sy] = project(o.worldX, o.worldY);

    if (o.type === 'star') {
      const ss = Math.max(8, Math.round(N * T.STAR_SIZE));
      if (inView(sx, sy, ss, N)) cctx.drawImage(starC, sx - ss / 2, sy - ss / 2, ss, ss);
      continue;
    }

    if (o.type === 'planet') {
      const col = o.color || [180, 180, 190];
      const rank = Math.min(1, (o.size || 40) / 120);
      const rp = Math.max(2.5, (3 + rank * 4) * T.PLANET_SIZE);
      if (!inView(sx, sy, rp + 2, N)) continue;
      drawShadedDisc(cctx, sx, sy, rp, col, scx, scy);
      continue;
    }

    if (o.type === 'moon') {
      if (!inView(sx, sy, 3, N)) continue;
      const col = o.color || [170, 170, 180];
      cctx.fillStyle = `rgb(${col[0] | 0},${col[1] | 0},${col[2] | 0})`;
      cctx.fillRect(Math.round(sx) - 1, Math.round(sy) - 1, 2, 2);
      continue;
    }

    if (o.type === 'station') {
      if (!inView(sx, sy, 4, N)) continue;
      // small diamond marker
      cctx.fillStyle = 'rgba(180,210,255,0.95)';
      const x = Math.round(sx);
      const y = Math.round(sy);
      cctx.fillRect(x, y - 2, 1, 1);
      cctx.fillRect(x - 1, y - 1, 3, 1);
      cctx.fillRect(x - 2, y, 5, 1);
      cctx.fillRect(x - 1, y + 1, 3, 1);
      cctx.fillRect(x, y + 2, 1, 1);
      continue;
    }
  }

  // ── Stargate at the system edge (fly-out point) ──
  if (sys.stargate) {
    const [gx, gy] = project(sys.stargate.x, sys.stargate.y);
    const gs = Math.max(8, Math.round(N * T.GATE_SIZE));
    if (inView(gx, gy, gs, N)) cctx.drawImage(gateC, gx - gs / 2, gy - gs / 2, gs, gs);
  }

  return { canvas: _canvas, N, surfaceR: half };
}

function inView(sx, sy, m, N) {
  return sx > -m && sx < N + m && sy > -m && sy < N + m;
}

// Small shaded sphere: base colour, brighter on the star-facing side,
// darker terminator on the far side. Cheap radial gradient offset toward
// the star at (lx,ly).
function drawShadedDisc(ctx, sx, sy, r, col, lx, ly) {
  let dx = lx - sx;
  let dy = ly - sy;
  const d = Math.hypot(dx, dy) || 1;
  dx /= d;
  dy /= d;
  const hx = sx + dx * r * 0.45;
  const hy = sy + dy * r * 0.45;
  const lit = `rgb(${Math.min(255, col[0] * 1.25) | 0},${Math.min(255, col[1] * 1.25) | 0},${Math.min(255, col[2] * 1.25) | 0})`;
  const dark = `rgb(${(col[0] * 0.35) | 0},${(col[1] * 0.35) | 0},${(col[2] * 0.35) | 0})`;
  const grd = ctx.createRadialGradient(hx, hy, r * 0.1, sx, sy, r);
  grd.addColorStop(0, lit);
  grd.addColorStop(0.6, `rgb(${col[0] | 0},${col[1] | 0},${col[2] | 0})`);
  grd.addColorStop(1, dark);
  ctx.fillStyle = grd;
  ctx.beginPath();
  ctx.arc(sx, sy, r, 0, Math.PI * 2);
  ctx.fill();
}
