// The on-foot figure (prototypes/figure.js) — an omnidirectional VOXEL model
// rendered through renderRoverSprite. Structural integrity of the geometry:
// every face is a 4-point quad with a unit normal and an [r,g,b] color; the
// model sits in the expected vertical band (feet at z~0, crown near FIGURE_H);
// it is left/right symmetric for the idle (a lopsided stand reads as damage);
// the palette has every slot; and flatBlack collapses all tones to one ink.

import { buildFigure, figurePalette, FIGURE_H } from '../../prototypes/figure.js';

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
    wide.every((f) => f.p.length === 4),
  );
  let zmax2 = -Infinity;
  for (const f of wide) for (const pt of f.p) if (pt[2] > zmax2) zmax2 = pt[2];
  ok('tall dial raises the crown', zmax2 > FIGURE_H);
}

console.log(`figure: ${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
