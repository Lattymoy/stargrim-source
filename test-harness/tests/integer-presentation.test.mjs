// INTEGER PRESENTATION ([[Cavern Scroll Distortion]], Mac 2026-07-23).
//
// The canvas buffer used to be pinned to VIRTUAL_H and stretched to the viewport by CSS, so
// a common phone put 1400 device pixels on a 568 buffer = 2.4648 per buffer pixel. A 3-pixel
// terrain block then landed as 7 device pixels or as 8 depending on phase, and the phase
// moved when the world scrolled -- the terrain's grid breathed, worst beside the player.
// Measured before: 7px x1427 and 8px x865 in one frame. After: 6px x2363, one width.
import { harness, allOf } from '../lib/harness.mjs';
import { integerPresentation, RUNTIME_TUNING } from '../../src/game/Runtime.js';

const t = harness('integer-presentation');

// real devices, not invented ones
const DEVICES = [
  ['phone dpr2', 390, 700, 2],
  ['iphone14', 390, 844, 3],
  ['pixel7', 412, 915, 2.625],
  ['iphoneSE', 375, 667, 2],
  ['ipad', 820, 1180, 2],
  ['laptop', 1440, 900, 2],
  ['1080p', 1920, 1080, 1],
  ['1440p', 2560, 1440, 1],
  ['ultrawide', 3440, 1440, 1],
  ['tiny', 320, 480, 1],
];

t.ok('every device presents a WHOLE number of device pixels per buffer pixel', () =>
  allOf(DEVICES, ([, w, h, d]) => {
    const g = integerPresentation(w, h, d);
    const ratio = (g.cssH * d) / g.H;
    return Math.abs(ratio - Math.round(ratio)) < 1e-9 && Math.round(ratio) === g.k;
  }),
);

t.ok('both axes share one scale, so pixels stay square', () =>
  allOf(DEVICES, ([, w, h, d]) => {
    const g = integerPresentation(w, h, d);
    return Math.abs((g.cssW * d) / g.W - (g.cssH * d) / g.H) < 1e-9;
  }),
);

t.ok('the canvas never exceeds the viewport it is presented in', () =>
  allOf(DEVICES, ([, w, h, d]) => {
    const g = integerPresentation(w, h, d);
    return g.cssH <= h + 1e-9 && g.cssW <= w + 1e-9;
  }),
);

// The remainder the integer scale cannot divide is what the page background absorbs. It has
// to stay SMALL, or the fix trades a shimmer for a visible black bar -- which is exactly the
// letterbox option Mac did not choose.
t.ok('the undrawn remainder stays under 4 css px on every device', () =>
  allOf(DEVICES, ([, w, h, d]) => {
    const g = integerPresentation(w, h, d);
    return h - g.cssH < 4 && w - g.cssW < 4;
  }),
);

t.ok('the buffer stays in a sane band around the design height', () =>
  allOf(DEVICES, ([, w, h, d]) => {
    const g = integerPresentation(w, h, d);
    return g.H >= RUNTIME_TUNING.VIRTUAL_H * 0.7 && g.H <= RUNTIME_TUNING.VIRTUAL_H * 1.35;
  }),
);

t.ok('a degenerate viewport cannot produce a zero or negative buffer', () => {
  for (const [w, h, d] of [
    [1, 1, 1],
    [0, 0, 1],
    [390, 700, 0],
    [100, 50, 4],
  ]) {
    const g = integerPresentation(w, h, d);
    if (!(g.H >= 1 && g.W >= 1 && g.k >= 1) || !Number.isFinite(g.cssH)) return false;
  }
  return true;
});

t.ok('the width floor still holds on an ultra-tall window', () => {
  const g = integerPresentation(200, 1400, 2);
  return g.W >= RUNTIME_TUNING.MIN_W;
});

t.done();
