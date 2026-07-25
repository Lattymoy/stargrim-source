// ── vessel crew ───────────────────────────────────────────────────────────
// The crew that live in the modular ship: spawning, stepping along paths,
// reconciling after a build, hit-testing, carry-to-assign, and rendering the
// ACTUAL figure (voxel soldier). This is the single crew sim shared by the
// npc-editor (build / manage) and the in-game SHIP panel — there is one source.
//
// Coordinate-agnostic: the sim works in cell space (a crew's cc is a fractional
// column centre, cr its row); hit-testing takes a point in continuous cell
// coords; rendering takes a screen position + scale the host computes from its
// own cell↔pixel mapping. So both surfaces drive the same functions.

import { MODULES, hasSeat, occupancy, hasCell, workCell, findPath } from '../vessel/moduleModel.js';
import { buildFigure, FIGURE_H } from './figure.js';
import { renderRoverSprite } from '../morph/rover.js';

// crew render as near-black silhouettes (faint cool shading keeps some form)
export const CREW_PAL = {
  suit: [30, 28, 34],
  suitD: [19, 18, 23],
  gear: [24, 25, 31],
  boot: [14, 13, 17],
  helm: [36, 34, 41],
  visor: [48, 66, 76],
  skin: [44, 40, 45],
};

const SPEED = 2.8; // cells / sec (walking) — lower = slower stroll
const GAIT = SPEED * 1.78; // leg-swing rate, locked to SPEED so the feet don't slide
const TILT_ST = Math.sin(0.92); // matches renderRoverSprite's camera tilt (for the carry pivot)

// ── THE CREW ARE THE STARFARERS (Figure/Record Unification Arc S1, Mac) ────
// The panel used to spawn an ANONYMOUS figure per work seat, so the population
// that occupied seats had no Proficiency and the population that had
// Proficiency never occupied a seat -- which is why the stationed-hand
// multiplier could never be more than decoration. One population now: a figure
// exists for each living recruited starfarer, and a module is worked only if
// somebody is actually standing at it.
//
// THE SEAT IS THE MODULE TYPE, not its index. Graded modules build once, so
// the type is unique, and it survives the re-indexing that removing a module
// already does to every figure's `home`.

/** A stored figure for one starfarer. Geometry arrives when it is placed. */
export function makeCrewFigure(sf) {
  return {
    sfId: sf.id,
    callsign: sf.name || String(sf.id || '').slice(-2),
    cc: 0,
    cr: 0,
    heading: -Math.PI / 2,
    phase: Math.random() * 6,
    pose: null,
    home: -1,
    path: null,
    pi: 0,
    state: 'idle',
    stored: true,
    stations: null,
  };
}

/**
 * Reconcile the figures with the roster: one per LIVING starfarer, seats
 * restored from each record's own `seat`. Called on construction and on every
 * open, so hiring, death and injury all land without a bespoke event.
 * @returns {Array} the reconciled crew array (a new array, same figure objects)
 */
export function syncCrewToRoster(crew, ship, starfarers) {
  const live = (starfarers || []).filter((sf) => sf && sf.alive);
  const byId = new Map((crew || []).map((k) => [k.sfId, k]));
  const out = [];
  const claimed = new Set(); // ONE HAND PER POST, enforced here so it holds
  for (const sf of live) {
    const k = byId.get(sf.id) || makeCrewFigure(sf);
    k.callsign = sf.name || k.callsign;
    // The record owns the seat; the figure follows it -- but only if the post
    // is real (a seatless module has no station to stand at) and still free.
    // A save carrying two records on one post, or a hand on a module that has
    // since been removed or renamed, resolves HERE rather than silently
    // picking a winner deep inside an effect lookup.
    // A MISSING post is not an IMPOSSIBLE one (audit 2026-07-24j). If the
    // module simply is not there -- not built yet, or this panel was built
    // before the layout loaded -- the record KEEPS its intent and the figure
    // just does not stand anywhere; a stale seat leaks no bonus, because every
    // effect floors out when its module is absent. Only a claim that cannot
    // ever be honoured is cleared: a seatless type, or a post another hand
    // already holds. Reconciling is not a licence to destroy state.
    const impossible = !!sf.seat && !hasSeat(sf.seat);
    const idx = sf.seat && !impossible ? ship.findIndex((m) => m && m.type === sf.seat) : -1;
    const taken = !!sf.seat && claimed.has(sf.seat);
    if (idx >= 0 && !taken) {
      claimed.add(sf.seat);
      if (k.home !== idx || k.stored) placeCrew(k, ship, idx);
    } else {
      if (impossible || taken) sf.seat = null; // the claim can never be honoured
      if (!k.stored) storeCrew(k);
    }
    out.push(k);
  }
  return out;
}

// step crew along their paths; carryIdx is skipped (positioned by the drag)
export function stepCrew(crew, dt, carryIdx = -1) {
  crew.forEach((k, i) => {
    if (i === carryIdx || k.stored) return;
    if (k.state === 'walk' && k.path) {
      const t = k.path[k.pi];
      const tx = t.col + 0.5,
        ty = t.row;
      const dx = tx - k.cc,
        dy = ty - k.cr,
        d = Math.hypot(dx, dy);
      const step = SPEED * dt;
      if (d <= step) {
        k.cc = tx;
        k.cr = ty;
        k.pi++;
        if (k.pi >= k.path.length) {
          k.state = k.pose ? 'work' : 'idle';
          k.path = null;
          if (k.stations) k.heading = 0; // back-on to work the console
        }
      } else {
        k.cc += (dx / d) * step;
        k.cr += (dy / d) * step;
        if (Math.abs(dx) > 0.02) k.heading = dx > 0 ? -Math.PI / 2 : Math.PI / 2;
      }
      k.phase += dt * GAIT;
    } else {
      k.phase += dt * 1.5;
      // station patrol (HANGAR tech): dwell at the current console, then walk to
      // the next one
      if (k.stations && k.state === 'work') {
        k.dwell -= dt;
        if (k.dwell <= 0) {
          k.si = (k.si + 1) % k.stations.length;
          const s = k.stations[k.si];
          k.path = [{ col: s.col, row: s.row }];
          k.pi = 0;
          k.state = 'walk';
          k.dwell = 3 + Math.random() * 2;
        }
      }
    }
  });
}

export function nearestCell(ship, col, row) {
  let best = null,
    bestD = 1e9;
  for (const m of ship)
    for (let c = m.col; c < m.col + m.w; c++)
      for (let r = m.row; r < m.row + m.h; r++) {
        const d = Math.abs(c - col) + Math.abs(r - row);
        if (d < bestD) {
          bestD = d;
          best = { col: c, row: r };
        }
      }
  return best;
}

// after building, snap any crew whose floor cell vanished onto the nearest one
export function reconcileCrew(crew, ship) {
  const occ = occupancy(ship);
  for (const k of crew) {
    if (!hasCell(occ, Math.floor(k.cc), Math.round(k.cr))) {
      const near = nearestCell(ship, Math.floor(k.cc), Math.round(k.cr));
      if (near) {
        k.cc = near.col + 0.5;
        k.cr = near.row;
      }
      k.state = 'idle';
      k.pose = null;
      k.path = null;
    }
  }
}

// which crew is under a point given in CONTINUOUS CELL coords? -> index (-1 none)
// box mirrors the figure: ~0.55 cell wide, 1.15 cells up from the feet, 0.3 down
export function crewAt(crew, col, row) {
  for (let i = crew.length - 1; i >= 0; i--) {
    const k = crew[i];
    if (k.stored) continue;
    if (Math.abs(col - k.cc) < 0.55 && row > k.cr - 0.15 && row < k.cr + 1.3) return i;
  }
  return -1;
}

// route a crew to an arbitrary floor cell, playing `pose` on arrival (null → idle)
export function routeCrew(k, ship, cell, pose = null) {
  const from = { col: Math.floor(k.cc), row: Math.round(k.cr) };
  const path = findPath(ship, from, cell);
  if (!path) return false;
  k.path = path;
  k.pi = 0;
  k.state = 'walk';
  k.pose = pose;
  return true;
}

// send a carried crew to a module: path from its cell to the work cell -> bool
export function assignCrew(k, ship, modIdx) {
  const ok = routeCrew(k, ship, workCell(ship[modIdx]), MODULES[ship[modIdx].type].pose);
  if (ok) k.home = modIdx;
  return ok;
}

// instantly place a stored crew into a module: appears at the work cell, working
export function placeCrew(k, ship, modIdx) {
  const m = ship[modIdx];
  const wc = workCell(m);
  k.cc = wc.col + 0.5;
  k.cr = wc.row;
  k.heading = -Math.PI / 2;
  k.pose = MODULES[m.type].pose;
  k.state = k.pose ? 'work' : 'idle';
  k.home = modIdx;
  k.path = null;
  k.pi = 0;
  k.stored = false;
  // THE HANGAR DECK-WALK COMES WITH THE POST (Mac 2026-07-23: keep it, wire it). The
  // two-console patrol used to be set only at spawn, and no reachable path spawned a hangar
  // worker -- the starting strip has no hangar and BUILD spawns nobody -- so the routine was
  // decoration for a path that could not occur. A PLACED worker now gets the same patrol.
  // The ELSE clears it, because these fields ride the crew member, not the module: moving a
  // worker from the hangar to the engine without the clear left them patrolling two consoles
  // that belong to a room they no longer work.
  if (m.type === 'hangar') {
    const fr = m.row + m.h - 1;
    k.stations = [
      { col: m.col + 1.3, row: fr },
      { col: m.col + 3.7, row: fr },
    ];
    k.si = 0;
    k.dwell = 2 + Math.random() * 2;
    k.cc = k.stations[0].col + 0.5;
    k.cr = fr;
  } else {
    k.stations = null;
    k.si = 0;
    k.dwell = 0;
  }
}

// recall a crew to the menu: removed from the ship until it's placed again
export function storeCrew(k) {
  k.stored = true;
  k.state = 'idle';
  k.pose = null;
  k.path = null;
  k.pi = 0;
  k.home = -1;
  k.stations = null; // the patrol belongs to the post, and the strip is not a post
}

// blit pre-built figure faces: a small sprite upscaled nearest (PIXELIZE), feet
// anchored at (fx, fy). z is the on-screen figure scale; pix the pixelize factor.
export function blitFigure(ctx, faces, heading, fx, fy, z, pix = 2, pal = CREW_PAL, sun = 55) {
  pix = Math.max(1, pix || 1);
  const rsc = z / pix;
  const N = Math.ceil(FIGURE_H * rsc) + 8;
  const b = document.createElement('canvas');
  b.width = N;
  b.height = N;
  renderRoverSprite(b, faces, pal, { heading, scale: rsc, sun, anchorY: N - 2 });
  ctx.drawImage(
    b,
    0,
    0,
    N,
    N,
    Math.round(fx - (N * pix) / 2),
    Math.round(fy - (N - 2) * pix),
    N * pix,
    N * pix,
  );
}

// ── CRT / Pip-Boy look ──────────────────────────────────────────────────────
// The crew read like they're drawn on the same amber CRT as the rest of the UI:
// rendered directly in amber phosphor tones (the voxel shading gives the form),
// with an additive bloom halo and scanlines. To keep it cheap, finished sprites
// are cached by pose + heading + a quantised animation frame (idle/working crew
// barely change, so it's near-100% cache hits) — no per-frame pixel work.
// exported so the SHIP menu's portraits render the same person in the same
// phosphor as the crew walking the rooms -- one palette, no second copy to
// drift out of sync
export const CRT_AMBER = {
  suit: [182, 150, 92],
  suitD: [150, 123, 74],
  gear: [159, 130, 79],
  boot: [120, 98, 58],
  helm: [205, 170, 104],
  visor: [255, 225, 160],
  skin: [200, 165, 102],
};
const CRT_FRAMES = 16; // animation frames cached per cycle

// reused scratch buffer for the raw voxel render (never cached)
let _vbuf = null;
function voxelBuf(N) {
  if (!_vbuf) _vbuf = document.createElement('canvas');
  if (_vbuf.width !== N || _vbuf.height !== N) {
    _vbuf.width = N;
    _vbuf.height = N;
  } else {
    _vbuf.getContext('2d').clearRect(0, 0, N, N);
  }
  return _vbuf;
}

// scanline overlay as a repeating 1×2 pattern, built once
let _scanPat = null;
function scanPattern(ctx) {
  if (_scanPat) return _scanPat;
  const sc = document.createElement('canvas');
  sc.width = 1;
  sc.height = 2;
  const s = sc.getContext('2d');
  s.fillStyle = 'rgba(0,0,0,0.34)';
  s.fillRect(0, 1, 1, 1);
  _scanPat = ctx.createPattern(sc, 'repeat');
  return _scanPat;
}

// build a finished CRT phosphor sprite (amber + bloom + scanlines) onto a new
// offscreen canvas at screen size. Anchor (feet) is at h - 2*pix.
function buildCrtSprite(faces, heading, z, pix, sun) {
  pix = Math.max(1, pix || 1);
  const rsc = z / pix;
  const N = Math.ceil(FIGURE_H * rsc) + 8;
  const b = voxelBuf(N);
  renderRoverSprite(b, faces, CRT_AMBER, { heading, scale: rsc, sun, anchorY: N - 2 });
  const W = N * pix,
    H = N * pix;
  const o = document.createElement('canvas');
  o.width = W;
  o.height = H;
  const ox = o.getContext('2d');
  // additive bloom halo
  ox.imageSmoothingEnabled = true;
  ox.globalCompositeOperation = 'lighter';
  ox.globalAlpha = 0.5;
  ox.filter = `blur(${(pix * 1.3).toFixed(1)}px)`;
  ox.drawImage(b, 0, 0, N, N, 0, 0, W, H);
  ox.filter = 'none';
  ox.globalAlpha = 1;
  // sharp phosphor
  ox.globalCompositeOperation = 'source-over';
  ox.imageSmoothingEnabled = false;
  ox.drawImage(b, 0, 0, N, N, 0, 0, W, H);
  // scanlines, masked to the phosphor only
  ox.globalCompositeOperation = 'source-atop';
  ox.fillStyle = scanPattern(ox);
  ox.fillRect(0, 0, W, H);
  ox.globalCompositeOperation = 'source-over';
  return { canvas: o, w: W, h: H, N, rsc };
}

// cache of finished sprites keyed by pose/heading/frame/scale
const _crtCache = new Map();
function crtCached(state, pose, heading, qphase, z, pix, sun) {
  const key = `${state}|${pose || ''}|${heading < 0 ? 'L' : 'R'}|${Math.round(qphase * 100)}|${Math.round(z)}|${pix}|${sun}`;
  let s = _crtCache.get(key);
  if (!s) {
    let faces;
    if (state === 'walk') faces = buildFigure(CRT_AMBER, { mov: 1, phase: qphase });
    else if (state === 'interact') faces = buildFigure(CRT_AMBER, { talk: 1, t: qphase });
    else if (state === 'work' && pose) faces = buildFigure(CRT_AMBER, { [pose]: 1, t: qphase });
    else faces = buildFigure(CRT_AMBER, { t: qphase });
    s = buildCrtSprite(faces, heading, z, pix, sun);
    if (_crtCache.size > 400) _crtCache.clear();
    _crtCache.set(key, s);
  }
  return s;
}

// render a crew's actual figure at (fx, fy), feet on the floor (cached)
export function drawCrewFigure(ctx, k, fx, fy, z, pix = 2, _pal = CREW_PAL, sun = 55) {
  const TWO_PI = Math.PI * 2;
  const cyc = ((k.phase % TWO_PI) + TWO_PI) % TWO_PI;
  const qphase = (Math.round((cyc / TWO_PI) * CRT_FRAMES) % CRT_FRAMES) * (TWO_PI / CRT_FRAMES);
  const s = crtCached(k.state, k.pose, k.heading, qphase, z, pix, sun);
  ctx.save();
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(s.canvas, Math.round(fx - s.w / 2), Math.round(fy - (s.h - 2 * pix)));
  ctx.restore();
}

// advance a carry "lift" state toward a target (in the host's own coord space):
// the held figure lags the pointer, leans into the drag by the horizontal lag,
// and springs back upright + still when the pointer stops. Also eases a squirm.
// state: { x, y, sway, strug, t }. swayScale tunes lean per unit of lag.
export function stepCarry(state, targetX, targetY, dt, swayScale = 0.3) {
  state.x += (targetX - state.x) * 0.5;
  state.y += (targetY - state.y) * 0.5;
  const tSway = Math.max(-0.3, Math.min(0.3, (targetX - state.x) * swayScale));
  state.sway += (tSway - state.sway) * 0.3;
  state.strug += (1 - state.strug) * 0.12;
  state.t += dt;
}

// render a CARRIED figure: held by the crown at (hx,hy), body hanging below and
// tilted by `sway` (leans into the drag, springs back upright), squirming by
// `struggle`. Faces the camera while carried — not a ragdoll, not a marionette.
export function drawCarriedFigure(
  ctx,
  hx,
  hy,
  z,
  sway,
  struggle,
  t,
  pix = 2,
  _pal = CREW_PAL,
  sun = 55,
) {
  pix = Math.max(1, pix || 1);
  const s = buildCrtSprite(buildFigure(CRT_AMBER, { mov: 0, t, struggle }), 0, z, pix, sun);
  const crownFromTop = (s.N - 2 - FIGURE_H * TILT_ST * s.rsc) * pix;
  ctx.save();
  ctx.translate(hx, hy);
  ctx.rotate(sway);
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(s.canvas, Math.round(-s.w / 2), Math.round(-crownFromTop));
  ctx.restore();
}
