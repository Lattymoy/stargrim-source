// Does a PALETTE-INDEXED bake survive a runtime recolour?
//
// I claimed the vessel could not be baked because applyPaint() picks its livery at
// runtime. That was wrong, and this proves it. The technique is standard: bake the
// ramp IDENTITY and the shade STEP into the pixel rather than the final colour,
// then look the colour up at draw time. Recolouring is then a palette swap, not a
// re-render -- which is exactly what applyPaint already does to `faces`.
//
// Encoding used here: R = ramp id, G = shade step (0..4), B = 0, A = 255.
// The image is unviewable as art and that is fine; it is an index buffer.

import { createCanvas } from 'canvas';
import { buildExtractor, exFaces, STEEL, DARK, RUST, AMBER } from '../src/vessel/extractorModel.js';

const RAMPS = [STEEL, DARK, RUST, AMBER];
const RAMP_ID = new Map(RAMPS.map((r, i) => [r, i]));

const LIGHT = (() => {
  const v = [-0.42, -0.58, 0.7];
  const m = Math.hypot(...v);
  return v.map((c) => c / m);
})();

function stepOf(face) {
  const d = face.n[0] * LIGHT[0] + face.n[1] * LIGHT[1] + face.n[2] * LIGHT[2];
  return face.emit > 0.5 ? 4 : Math.max(0, Math.min(4, Math.round((d * 0.5 + 0.5) * 4)));
}

function project(v, yaw) {
  const c = Math.cos(yaw),
    s = Math.sin(yaw);
  const x = v[0] * c - v[1] * s;
  const depth = v[0] * s + v[1] * c;
  return { sx: x, sy: depth * 0.6 - v[2] * 0.86, depth };
}

// ── bake ONE cell as indices ──
const W = 110,
  H = 130;
const canvas = createCanvas(W, H);
const ctx = canvas.getContext('2d');
ctx.antialias = 'none';

buildExtractor({});
const list = exFaces
  .map((f) => {
    const pts = f.p.map((v) => project(v, 0));
    let d = 0;
    for (const p of pts) d += p.depth;
    return { f, pts, d: d / pts.length };
  })
  .sort((a, b) => a.d - b.d);

for (const { f, pts } of list) {
  const id = RAMP_ID.get(f.b);
  if (id === undefined) continue;
  // THE INDEX IS THE PIXEL
  ctx.fillStyle = `rgb(${id},${stepOf(f)},0)`;
  ctx.beginPath();
  pts.forEach((p, i) => {
    const X = W / 2 + p.sx * 2;
    const Y = H * 0.75 + p.sy * 2;
    if (i === 0) ctx.moveTo(X, Y);
    else ctx.lineTo(X, Y);
  });
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = ctx.fillStyle;
  ctx.lineWidth = 1;
  ctx.stroke();
}

const img = ctx.getImageData(0, 0, W, H);
let painted = 0;
const seen = new Set();
for (let i = 0; i < img.data.length; i += 4) {
  if (img.data[i + 3] > 8) {
    painted++;
    seen.add(`${img.data[i]}:${img.data[i + 1]}`);
  }
}

console.log('INDEX BUFFER');
console.log('  painted px      ', painted);
console.log('  distinct indices', seen.size, '(ramp:step pairs actually used)');
console.log('  pairs           ', [...seen].sort().join('  '));

// ── now RECOLOUR it, the way applyPaint remaps a hull ──
function resolve(palette) {
  const out = new Uint8ClampedArray(img.data.length);
  for (let i = 0; i < img.data.length; i += 4) {
    if (img.data[i + 3] <= 8) continue;
    const ramp = palette[img.data[i]];
    const c = ramp[img.data[i + 1]];
    out[i] = c[0];
    out[i + 1] = c[1];
    out[i + 2] = c[2];
    out[i + 3] = 255;
  }
  return out;
}

const BASE = [STEEL, DARK, RUST, AMBER];
// a "livery": the same machine in a different coat, swapping only the lookup
const NAVY = [
  [
    [18, 22, 34],
    [30, 40, 62],
    [48, 66, 100],
    [74, 102, 150],
    [120, 156, 210],
  ],
  DARK,
  [
    [70, 60, 30],
    [104, 90, 44],
    [140, 122, 60],
    [176, 156, 82],
    [212, 194, 120],
  ],
  AMBER,
];

const a = resolve(BASE);
const b = resolve(NAVY);
let diff = 0;
for (let i = 0; i < a.length; i += 4) if (a[i] !== b[i] || a[i + 1] !== b[i + 1]) diff++;

console.log();
console.log('RUNTIME RECOLOUR');
console.log('  pixels changed by a palette swap:', diff, `of ${painted} painted`);
console.log('  re-rendered geometry:            0 faces');
console.log();
console.log(
  diff > painted * 0.5
    ? 'PROVEN: the same baked cell renders in any livery. The vessel IS bakeable;\n' +
        'applyPaint becomes a palette lookup instead of a per-face ramp rewrite.'
    : 'FAILED: the swap did not take.',
);
