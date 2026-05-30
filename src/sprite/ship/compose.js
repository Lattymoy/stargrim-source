// ─────────────────────────────────────────────────────────────────
// Compose - assemble a ship view by running every module in the
// view's z-order into a freshly-sized Grid.
//
// Sibling of src/sprite/compose.js (the body), but where the body has
// one hard-coded silhouette this builds from the resolved layout, so
// grid size + module placement come entirely from the spec. An
// optional opts.phase (0..1, looping) animates the engine boosters and
// opts.rcs ('none'|'left'|'right'|'up'|'down') fires the thrusters.
// ─────────────────────────────────────────────────────────────────

import { Grid } from '../grid.js';
import { computeLayout, hash } from './anatomy.js';
import { MODULES, ZORDER, FRAMES } from './modules.js';

const DEATH = {
  fire: '#ff6a1f',
  fireHot: '#ffd24a',
  char: '#0c0e12',
  smoke: '#363b44',
  spark: '#dff2ff',
};

function flicker(frame, salt, seed) {
  return hash(frame * 17 + salt, seed);
}

function composeBase(view, spec, palette, layout, opts) {
  const v = layout[view];
  const grid = new Grid(v.w, v.h, v.anchorX);
  for (const id of ZORDER[view]) MODULES[id][view](grid, layout, palette, spec, opts);
  return grid;
}

// Death state: tear the finished (heavily damaged) ship along a jagged
// seam, shear the two halves apart so they angle away from each other,
// and surround them with a debris field, molten torn edges, fire + smoke.
function deathTransform(view, spec, palette, layout, opts) {
  const base = composeBase(view, spec, palette, layout, {
    ...opts,
    dead: false,
    damage: Math.max(0.9, (opts && opts.damage) || 1),
  });
  const seed = (spec.greebles.seed | 0) ^ 0xdead;
  const phase = ((((opts && opts.phase) || 0) % 1) + 1) % 1;
  const frame = Math.floor(phase * FRAMES);
  const W0 = base.width;
  const H0 = base.height;
  const cy = H0 / 2;
  const sep = 4 + Math.round(W0 * 0.06); // pull-apart distance
  const shearK = 0.55; // lean per row (halves lean opposite ways)
  const maxShift = sep + Math.ceil(shearK * (H0 / 2)) + 2;
  const padX = maxShift + 7;
  const padY = 9;
  const g = new Grid(W0 + padX * 2, H0 + padY * 2, base.anchorX + padX);
  const hull = palette.hull;

  // Jagged near-vertical seam (signed-x per row).
  const seam = (y) => Math.round(Math.sin(y * 0.8 + seed) * 1.6 + (hash(y, seed) - 0.5) * 3);

  // Place each half: translate apart, lean opposite ways (shear), nudge
  // vertically opposite (tumble). Mark torn-edge cells for molten glow.
  const torn = [];
  for (let row = 0; row < H0; row++) {
    for (let col = 0; col < W0; col++) {
      const x = col - base.anchorX;
      const y = H0 - 1 - row;
      if (!base.has(x, y)) continue;
      const sx = seam(y);
      const sgn = x < sx ? -1 : 1;
      const nx = x + sgn * sep + Math.round(sgn * shearK * (y - cy));
      const ny = y + sgn; // slight opposite tumble
      g.set(nx, ny, base.get(x, y));
      if (Math.abs(x - sx) <= 1) torn.push([nx, ny]);
    }
  }

  // Molten torn edges.
  for (const [x, y] of torn) {
    if (hash(x * 3 + y, seed) < 0.55)
      g.set(x, y, hash(x + y, seed) < 0.4 ? DEATH.fireHot : DEATH.fire);
  }

  // Debris field: chunks scattered around the wreck, drifting on phase.
  const debrisN = 18 + Math.round(W0 * 0.35);
  for (let i = 0; i < debrisN; i++) {
    const ang = hash(i * 2 + 1, seed) * Math.PI * 2;
    const dist = 3 + hash(i * 3 + 7, seed) * (padX - 1);
    const drift = (phase * (0.4 + hash(i, seed))) % 1;
    const dx = Math.round(Math.cos(ang) * dist);
    const dy = Math.round(Math.sin(ang) * dist * 0.62 + (drift - 0.5) * 5);
    const r = hash(i * 5 + 3, seed);
    const col = r < 0.18 ? DEATH.fire : r < 0.32 ? DEATH.spark : r < 0.68 ? hull[3] : DEATH.char;
    g.set(dx, dy, col);
    if (hash(i * 7, seed) < 0.3) g.set(dx + 1, dy, hull[2]); // 2px chunk
  }

  // Lingering fire + smoke in the rift between the halves.
  for (let i = 0; i < 7; i++) {
    const fx = Math.round((hash(i * 11 + 1, seed) - 0.5) * sep * 2);
    const fy = Math.round((hash(i * 13 + 5, seed) - 0.5) * 5);
    if (flicker(frame, i + fx, seed) < 0.6)
      g.set(fx, fy, hash(i, seed) < 0.5 ? DEATH.fireHot : DEATH.fire);
    for (let k = 1; k <= 4; k++) {
      if (flicker(frame, k * 3 + i, seed) < 0.4) continue;
      const yy = fy + k + 1;
      g.set(fx + Math.round(Math.sin(phase * Math.PI * 2 + k) * k * 0.4), yy, DEATH.smoke);
    }
  }

  return g;
}

function composeView(view, spec, palette, layout, opts) {
  if (opts && opts.dead) return { grid: deathTransform(view, spec, palette, layout, opts), layout };
  return { grid: composeBase(view, spec, palette, layout, opts), layout };
}

/** SIDE (flippable profile) view. Always right-facing; mirror for left. */
export function composeShipSide(spec, palette, layout = computeLayout(spec), opts = {}) {
  return composeView('side', spec, palette, layout, opts);
}

/** REAR (3/4 chase) view. Engines face the camera. */
export function composeShipRear(spec, palette, layout = computeLayout(spec), opts = {}) {
  return composeView('rear', spec, palette, layout, opts);
}

/** FRONT (3/4 approaching) view. Canopy faces the camera. */
export function composeShipFront(spec, palette, layout = computeLayout(spec), opts = {}) {
  return composeView('front', spec, palette, layout, opts);
}

/** TOP-DOWN (plan) view. Nose up, tail down, beam across. */
export function composeShipTop(spec, palette, layout = computeLayout(spec), opts = {}) {
  return composeView('top', spec, palette, layout, opts);
}
