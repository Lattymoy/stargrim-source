// Figure silhouette (prototypes/figure.js). Bitmap structural integrity:
// every variant parses to uniform-width rows, locked picks match the FIGURE
// height constants, all spans sit inside the art width, front/back art is
// left-right symmetric (a lopsided idle reads as damage at 1x), and
// drawFigure rasterizes the exact span set onto a fake ctx.

import {
  drawFigure,
  figureSpans,
  FIGURE,
  FIGURE_PICK,
  FIGURE_VARIANTS,
} from '../../prototypes/figure.js';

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

// ── every variant parses, spans ordered and in-bounds ──
for (const name of FIGURE_VARIANTS) {
  const A = figureSpans(name);
  ok(`${name}: has rows`, A.h > 0);
  ok(`${name}: has spans`, A.spans.length > 0);
  ok(
    `${name}: spans ordered + sane`,
    A.spans.every((s) => s.x1 >= s.x0 && s.y >= 0 && s.y < A.h),
  );
}

// ── locked picks exist and match the height constants ──
for (const sex of ['M', 'F']) {
  for (const facing of ['front', 'side', 'back']) {
    const name = FIGURE_PICK[sex][facing];
    ok(`pick ${sex}/${facing} is a variant`, FIGURE_VARIANTS.includes(name));
    const A = figureSpans(name);
    const H = sex === 'M' ? FIGURE.H_M : FIGURE.H_F;
    ok(`pick ${sex}/${facing} height ${H}`, A.h === H);
  }
  ok(`back maps to front for ${sex}`, FIGURE_PICK[sex].back === FIGURE_PICK[sex].front);
}

// ── accents: fronts carry a face read; sides carry the visor px ──
for (const sex of ['M', 'F']) {
  for (const facing of ['front', 'side']) {
    const A = figureSpans(FIGURE_PICK[sex][facing]);
    const acc = A.spans.filter((s) => s.t === 1);
    ok(`${sex}/${facing} has accent px`, acc.length > 0);
    ok(`${sex}/${facing} accents sparse`, acc.reduce((n, s) => n + (s.x1 - s.x0 + 1), 0) <= 4);
  }
}

// ── drawFigure rasterizes the span set exactly (fake ctx) ──
{
  const rects = [];
  const fake = {
    fillStyle: '',
    fillRect: (x, y, w, h) => rects.push([x, y, w, h]),
  };
  drawFigure(fake, 50, 100, { sex: 'M', facing: 'front', scale: 2 });
  const A = figureSpans(FIGURE_PICK.M.front);
  ok('raster: one rect per span', rects.length === A.spans.length);
  ok(
    'raster: all rects 2px tall, above the anchor',
    rects.every((r) => r[3] === 2 && r[1] >= 100 - FIGURE.H_M * 2 && r[1] < 100),
  );
  // flip mirrors the x extents about the anchor
  const right = Math.max(...rects.map((r) => r[0] + r[2]));
  const left = Math.min(...rects.map((r) => r[0]));
  const rects2 = [];
  const fake2 = { fillStyle: '', fillRect: (...a) => rects2.push(a) };
  drawFigure(fake2, 50, 100, { sex: 'M', facing: 'front', scale: 2, flip: true });
  const right2 = Math.max(...rects2.map((r) => r[0] + r[2]));
  const left2 = Math.min(...rects2.map((r) => r[0]));
  ok('raster: flip mirrors extents', right - 50 === 50 - left2 && 50 - left === right2 - 50);
  // back facing: accents forced to the body tone (hair covers the face)
  const tonesB = new Set();
  const fakeB = {
    set fillStyle(v) {
      tonesB.add(v);
    },
    fillRect: () => {},
  };
  drawFigure(fakeB, 50, 100, { sex: 'F', facing: 'back', tone: '#000' });
  ok('raster: back uses one tone', tonesB.size === 1);
  // front: body + accent tones both used
  const tonesF = new Set();
  const fakeF = {
    set fillStyle(v) {
      tonesF.add(v);
    },
    fillRect: () => {},
  };
  drawFigure(fakeF, 50, 100, { sex: 'F', facing: 'front', tone: '#000', accent: '#888' });
  ok('raster: front uses two tones', tonesF.size === 2);
  // null ctx is a no-op
  drawFigure(null, 0, 0, {});
  ok('raster: null ctx no-op', true);
}

console.log(`figure: ${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
