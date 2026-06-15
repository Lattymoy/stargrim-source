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

import { MODULES, occupancy, hasCell, workCell, findPath } from './vessel.js';
import { buildFigure, FIGURE_H } from './figure.js';
import { renderRoverSprite } from '../src/morph/rover.js';

// crew wear a warm jumpsuit so they read against the dark room interiors
export const CREW_PAL = {
  suit: [170, 140, 94],
  suitD: [122, 99, 64],
  gear: [82, 94, 114],
  boot: [54, 50, 44],
  helm: [192, 160, 112],
  visor: [110, 205, 220],
  skin: [206, 168, 140],
};

const SPEED = 4.5; // cells / sec
const TILT_ST = Math.sin(0.92); // matches renderRoverSprite's camera tilt (for the carry pivot)

// spawn a crew member standing at a module's work cell, working
export function spawnCrew(ship, modIdx) {
  const m = ship[modIdx];
  const wc = workCell(m);
  const pose = MODULES[m.type].pose; // null for structural
  return {
    cc: wc.col + 0.5, // fractional cell position (centre)
    cr: wc.row,
    heading: -Math.PI / 2, // face right
    phase: Math.random() * 6,
    pose, // work pose to play at the station (decoupled from module index)
    path: null,
    pi: 0, // index into path
    state: pose ? 'work' : 'idle',
  };
}

// one crew at each non-structural module
export function initCrew(ship) {
  const crew = [];
  ship.forEach((m, i) => {
    if (MODULES[m.type].lane !== 'structural') crew.push(spawnCrew(ship, i));
  });
  return crew;
}

// step crew along their paths; carryIdx is skipped (positioned by the drag)
export function stepCrew(crew, dt, carryIdx = -1) {
  crew.forEach((k, i) => {
    if (i === carryIdx) return;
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
        }
      } else {
        k.cc += (dx / d) * step;
        k.cr += (dy / d) * step;
        if (Math.abs(dx) > 0.02) k.heading = dx > 0 ? -Math.PI / 2 : Math.PI / 2;
      }
      k.phase += dt * 8;
    } else {
      k.phase += dt * 1.5;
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
    if (Math.abs(col - k.cc) < 0.55 && row > k.cr - 0.15 && row < k.cr + 1.3) return i;
  }
  return -1;
}

// send a carried crew to a module: path from its cell to the work cell -> bool
export function assignCrew(k, ship, modIdx) {
  const from = { col: Math.floor(k.cc), row: Math.round(k.cr) };
  const path = findPath(ship, from, workCell(ship[modIdx]));
  if (path) {
    k.path = path;
    k.pi = 0;
    k.state = 'walk';
    k.pose = MODULES[ship[modIdx].type].pose;
    return true;
  }
  return false;
}

// the buildFigure pose params for a crew this frame
export function crewFaces(k, pal = CREW_PAL) {
  if (k.state === 'walk') return buildFigure(pal, { mov: 1, phase: k.phase });
  if (k.state === 'work' && k.pose) return buildFigure(pal, { [k.pose]: 1, t: k.phase });
  return buildFigure(pal, { t: k.phase });
}

// blit pre-built figure faces: a small sprite upscaled nearest (PIXELIZE), feet
// anchored at (fx, fy). z is the on-screen figure scale; pix the pixelize factor.
export function blitFigure(ctx, faces, heading, fx, fy, z, pix = 3, pal = CREW_PAL, sun = 55) {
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

// render a crew's actual figure at (fx, fy), feet on the floor
export function drawCrewFigure(ctx, k, fx, fy, z, pix = 3, pal = CREW_PAL, sun = 55) {
  blitFigure(ctx, crewFaces(k, pal), k.heading, fx, fy, z, pix, pal, sun);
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
  pix = 3,
  pal = CREW_PAL,
  sun = 55,
) {
  pix = Math.max(1, pix || 1);
  const rsc = z / pix;
  const N = Math.ceil(FIGURE_H * rsc) + 8;
  const b = document.createElement('canvas');
  b.width = N;
  b.height = N;
  renderRoverSprite(b, buildFigure(pal, { mov: 0, t, struggle }), pal, {
    heading: 0,
    scale: rsc,
    sun,
    anchorY: N - 3,
  });
  const crownFromTop = (N - 3 - FIGURE_H * TILT_ST * rsc) * pix;
  ctx.save();
  ctx.translate(hx, hy);
  ctx.rotate(sway);
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(
    b,
    0,
    0,
    N,
    N,
    Math.round(-(N * pix) / 2),
    Math.round(-crownFromTop),
    N * pix,
    N * pix,
  );
  ctx.restore();
}
