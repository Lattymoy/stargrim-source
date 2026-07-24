// INTEGER PRESENTATION ([[Cavern Scroll Distortion]], Mac 2026-07-23).
//
// The canvas buffer used to be pinned to VIRTUAL_H and stretched to the viewport by CSS, so
// a common phone put 1400 device pixels on a 568 buffer = 2.4648 per buffer pixel. A 3-pixel
// terrain block then landed as 7 device pixels or as 8 depending on phase, and the phase
// moved when the world scrolled -- the terrain's grid breathed, worst beside the player.
// Measured before: 7px x1427 and 8px x865 in one frame. After: 6px x2363, one width.
import { readFileSync } from 'node:fs';
import { harness, allOf, stripCode } from '../lib/harness.mjs';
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

// ── HYSTERESIS. k is a rounded ratio, so a device height exists where ONE pixel flips it:
// at 710 css px on a dpr-2 phone the buffer jumps 709 -> 473. The iPhone 14 sits 8 css px
// from such a threshold and a URL bar moves the viewport far more, so without hysteresis the
// world visibly leaps while the player does nothing. Found by audit, on my own change.
t.ok('a URL-bar sweep never flips k, so framing cannot leap mid-play', () => {
  let k = 0;
  const ks = new Set();
  for (const vh of [844, 800, 780, 760, 812, 844]) {
    const g = integerPresentation(390, vh, 3, k);
    k = g.k;
    ks.add(g.k);
  }
  return ks.size === 1;
});

t.ok('the worst 1px threshold is held by hysteresis', () => {
  const a = integerPresentation(390, 709, 2, 0); // just below the flip
  const b = integerPresentation(390, 711, 2, a.k); // just above, carrying k
  return a.k === b.k && Math.abs(b.H - a.H) < 8;
});

t.ok('a genuine rotate still adapts, so hysteresis is not a lock', () => {
  const port = integerPresentation(390, 844, 3, 0);
  const land = integerPresentation(844, 390, 3, port.k);
  return land.k !== port.k && land.H >= 400 && land.H <= 780;
});

t.ok('a held k never yields an insane buffer', () => {
  // carry a stale k across every device: the band must reject it where it does not fit
  return allOf(DEVICES, ([, w, h, d]) => {
    const g = integerPresentation(w, h, d, 9);
    return g.H >= RUNTIME_TUNING.VIRTUAL_H * 0.7 && g.H <= RUNTIME_TUNING.VIRTUAL_H * 1.45;
  });
});

// The function-level asserts all PASS k explicitly, so they cannot see whether the runtime
// actually carries it between resizes -- a break that removed the threading went green until
// this was added. The hysteresis is worthless if resize() starts from zero every time.
t.ok('resize() threads the live k back into the next call', () => {
  const src = stripCode(readFileSync('src/game/Runtime.js', 'utf8'));
  // anchor on the CALL, not the definition -- `integerPresentation(vw, vh` matches the
  // function signature first, and the first cut of this assertion read the definition and
  // failed against correct code
  const i = src.indexOf('integerPresentation(vw, vh, window.devicePixelRatio');
  if (i < 0) return false;
  // read the ARGUMENT LIST itself, not a window around it: a 120-char window still saw the
  // `this._presK = g.k` on the NEXT line and passed while the argument had been removed
  const args = src.slice(i, src.indexOf(')', src.indexOf('||', i + 40)) + 1);
  return args.includes('this._presK') && src.slice(i, i + 220).includes('this._presK = g.k');
});

t.done();
