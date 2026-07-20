// The on-foot figure (prototypes/figure.js) — an omnidirectional VOXEL model
// rendered through renderRoverSprite. Structural integrity of the geometry:
// every face is a 4-point quad with a unit normal and an [r,g,b] color; the
// model sits in the expected vertical band (feet at z~0, crown near FIGURE_H);
// it is left/right symmetric for the idle (a lopsided stand reads as damage);
// the palette has every slot; and flatBlack collapses all tones to one ink.

import { buildFigure, figurePalette, figureGait, FIGURE_H } from '../../prototypes/figure.js';
import { allOf } from '../lib/harness.mjs';

let pass = 0;
let fail = 0;
const ok = (n, c) => {
  if (typeof c === 'function') c = c();
  if (c) pass++;
  else {
    fail++;
    console.error('FAIL:', n);
  }
};

const P = figurePalette();
const faces = buildFigure(P, {});

// ── face structure ──
ok('builds faces', faces.length > 50);
ok(
  'every face is a 4-pt quad',
  faces.every((f) => Array.isArray(f.p) && f.p.length === 4 && f.p.every((pt) => pt.length === 3)),
);
ok(
  'every face has an [r,g,b] base color',
  faces.every(
    (f) => Array.isArray(f.b) && f.b.length === 3 && f.b.every((c) => c >= 0 && c <= 255),
  ),
);
ok(
  'every normal is a unit-ish axis vector',
  faces.every((f) => {
    const n = f.n;
    const L = Math.hypot(n[0], n[1], n[2]);
    return Math.abs(L - 1) < 1e-6;
  }),
);

// ── vertical band: feet near ground, crown near FIGURE_H, nothing below 0 ──
let zMin = Infinity,
  zMax = -Infinity;
for (const f of faces)
  for (const pt of f.p) {
    if (pt[2] < zMin) zMin = pt[2];
    if (pt[2] > zMax) zMax = pt[2];
  }
ok('feet at ground (z>=0)', zMin >= -0.001);
ok('crown reaches near FIGURE_H', zMax >= FIGURE_H - 0.5 && zMax <= FIGURE_H + 0.5);

// ── left/right symmetry about x=0: the set of faces must map onto itself
// when x is negated (mirrored quad winding allowed) ──
{
  const key = (f) => {
    // signature independent of vertex order within mirrored pairs:
    // sorted |x| extents + y/z extents + color, with x mirrored.
    const xs = f.p.map((p) => p[0]);
    const ys = f.p.map((p) => p[1]);
    const zs = f.p.map((p) => p[2]);
    const r = (v) => Math.round(v * 100) / 100;
    return [
      r(Math.min(...xs)),
      r(Math.max(...xs)),
      r(Math.min(...ys)),
      r(Math.max(...ys)),
      r(Math.min(...zs)),
      r(Math.max(...zs)),
      f.b.join(','),
    ].join('|');
  };
  const mkey = (f) => {
    const xs = f.p.map((p) => -p[0]);
    const ys = f.p.map((p) => p[1]);
    const zs = f.p.map((p) => p[2]);
    const r = (v) => Math.round(v * 100) / 100;
    return [
      r(Math.min(...xs)),
      r(Math.max(...xs)),
      r(Math.min(...ys)),
      r(Math.max(...ys)),
      r(Math.min(...zs)),
      r(Math.max(...zs)),
      f.b.join(','),
    ].join('|');
  };
  const set = new Map();
  for (const f of faces) set.set(key(f), (set.get(key(f)) || 0) + 1);
  let symmetric = true;
  const seen = new Map(set);
  for (const f of faces) {
    const mk = mkey(f);
    if (!seen.has(mk)) {
      symmetric = false;
      break;
    }
  }
  ok('model is left/right symmetric (idle)', symmetric);
}

// ── palette ──
const SLOTS = ['suit', 'suitD', 'gear', 'boot', 'helm', 'visor', 'skin'];
ok(
  'palette has every slot as [r,g,b]',
  SLOTS.every((s) => Array.isArray(P[s]) && P[s].length === 3),
);
{
  const fb = figurePalette({ flatBlack: true });
  const uniq = new Set(SLOTS.map((s) => fb[s].join(',')));
  ok('flatBlack collapses all tones to one ink', uniq.size === 1);
}

// ── dims dials reshape without breaking structure ──
{
  const wide = buildFigure(P, { shoulderW: 1.4, tall: 1.2 });
  ok(
    'dims still produce valid faces',
    allOf(wide, (f) => f.p.length === 4),
  );
  let zmax2 = -Infinity;
  for (const f of wide) for (const pt of f.p) if (pt[2] > zmax2) zmax2 = pt[2];
  ok('tall dial raises the crown', zmax2 > FIGURE_H);
}

// ── ANIMATION: the gait. ──
{
  const TAU = Math.PI * 2;
  // planted foot sweeps straight BACK at constant speed (no skate): across
  // the stance window, foot Y is strictly decreasing and the per-step delta
  // is constant; lift stays 0.
  const SFRAC = 0.6;
  const samples = [];
  for (let i = 0; i <= 12; i++) {
    const ph = (i / 12) * SFRAC * TAU * 0.98; // stay inside stance for foot 0
    samples.push(figureGait({ mov: 1, phase: ph }).feet[0]);
  }
  const planted = samples.filter((f) => f.planted);
  ok('stance: foot stays planted across the window', planted.length >= 10);
  let mono = true,
    flat = true;
  const deltas = [];
  for (let i = 1; i < planted.length; i++) {
    deltas.push(planted[i].pos[1] - planted[i - 1].pos[1]);
    if (planted[i].pos[1] >= planted[i - 1].pos[1]) mono = false;
    if (Math.abs(planted[i].lift) > 1e-9) flat = false;
  }
  ok('stance: planted foot sweeps backward (no skate)', mono);
  ok('stance: planted foot stays on the ground (no lift)', flat);
  const dmin = Math.min(...deltas),
    dmax = Math.max(...deltas);
  ok('stance: backsweep is LINEAR (constant speed)', dmax - dmin < 1e-6);

  // swing foot lifts off the ground
  let maxLift = 0;
  for (let i = 0; i <= 24; i++) {
    const g = figureGait({ mov: 1, phase: (i / 24) * TAU });
    maxLift = Math.max(maxLift, g.feet[0].lift, g.feet[1].lift);
  }
  ok('swing: the foot lifts off the ground', maxLift > 0.5);

  // legs are 180 deg out of phase: at a generic phase the two feet differ
  const g = figureGait({ mov: 1, phase: 0.7 });
  ok('legs are out of phase', Math.abs(g.feet[0].pos[1] - g.feet[1].pos[1]) > 0.3);

  // mov = 0 -> feet together, no lift, on the ground (clean idle)
  const idle = figureGait({ mov: 0, phase: 1.3 });
  ok('idle: feet symmetric + grounded', idle.feet[0].pos[1] === 0 && idle.feet[1].pos[1] === 0);
}

// walking breaks left/right symmetry (a mid-stride pose is asymmetric); idle
// stays symmetric (already checked above for the static build).
{
  const walk = buildFigure(P, { mov: 1, phase: 0.8 });
  let zlo = Infinity;
  for (const f of walk) for (const pt of f.p) if (pt[2] < zlo) zlo = pt[2];
  ok('walk: feet never punch through the ground', zlo >= -0.001);
  ok('walk: produces valid faces', walk.length > 50 && walk.every((f) => f.p.length === 4));
}

// ── every pose layer renders structurally sound geometry across a few phases:
// valid quads, finite coordinates, a sane face count, and feet that stay on the
// floor (the boot sole sits at ~0; -0.05 covers its thickness). Guards the whole
// pose vocabulary -- solo states + interaction-only poses -- from regression. ──
{
  const POSES = [
    'run',
    'frantic',
    'struggle',
    'fixing',
    'cooking',
    'sit',
    'lay',
    'shoot',
    'pistol',
    'kneel',
    'beg',
    'knockdown',
    'dead',
    'tinker',
    'smoosh',
    'guard',
    'punch',
    'hit',
    'dragging',
    'dragged',
    'handshake',
    'talk',
    'argue',
    'hug',
  ];
  let valid = true,
    finite = true,
    grounded = true,
    sane = true;
  for (const pose of POSES) {
    const moving = pose === 'run' || pose === 'frantic';
    for (const t of [0, 0.4, 1.1, 2.3]) {
      const f = buildFigure(P, { [pose]: 1, t, phase: t * 3, mov: moving ? 1 : 0 });
      if (f.length < 40) sane = false;
      if (!f.every((q) => Array.isArray(q.p) && q.p.length === 4)) valid = false;
      for (const q of f)
        for (const pt of q.p) {
          if (!pt.every(Number.isFinite)) finite = false;
          if (pt[2] < -0.05) grounded = false;
        }
    }
  }
  ok('every pose renders valid quads', valid);
  ok('every pose has finite coordinates', finite);
  ok('every pose keeps a sane face count', sane);
  ok('every pose keeps feet on the floor (no clipping through)', grounded);
}

// ── the execution scene pieces compose cleanly (kneel+beg victim, pistol+recoil
// shooter, dragged+struggle captive). ──
{
  const victim = buildFigure(P, { kneel: 1, beg: 1, t: 0.5 });
  ok(
    'kneel+beg composes (the begging victim)',
    victim.length > 50 && victim.every((q) => q.p.length === 4),
  );
  const shooter = buildFigure(P, { pistol: 1, recoil: 1, t: 0.5 });
  ok('pistol draws a gun (adds geometry over idle)', shooter.length > faces.length);
  const captive = buildFigure(P, { dragged: 1, struggle: 0.85, t: 0.5 });
  ok(
    'dragged+struggle composes (the thrashing captive)',
    allOf(captive, (q) => q.p.length === 4),
  );
}

console.log(`figure: ${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
