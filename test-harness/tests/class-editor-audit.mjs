// ─────────────────────────────────────────────────────────────
// Class Editor integrity audit (catches a recurring bug class)
//
// The Class Editor uses a flat RANGES map keyed by slider name, and
// buildSliders() clamps each body's tuning value into its slider range at
// build time. That made three silent failures possible, all of which bit
// us: (1) DUPLICATE keys in RANGES (two bodies reuse a slider name with
// different ranges -> last wins -> the others are mis-ranged), (2) a
// body's default tuning value sitting OUTSIDE its slider range (silently
// clamped on body switch, e.g. galaxy NATIVE 180 pinned to 96), (3) a
// slider whose range can't resolve (buildSliders throws). eslint only
// lints src/, not the inline HTML script, so none of these are caught
// there. This harness runs the Class Editor's real init under a DOM mock and
// asserts the BODIES/RANGES tables are internally consistent.
// ─────────────────────────────────────────────────────────────

import { readFileSync, writeFileSync, unlinkSync } from 'fs';
import { stripCode } from '../lib/harness.mjs';
import { fileURLToPath, pathToFileURL } from 'url';
import { dirname, join } from 'path';

const here = dirname(fileURLToPath(import.meta.url));
const root = dirname(dirname(here)); // test-harness/tests/ -> repo root

// ── Minimal canvas/DOM mock so the Class Editor's inline module can run ──
function ctxStub() {
  return {
    createImageData: (w, h) => ({ data: new Uint8ClampedArray(Math.max(1, w * h) * 4) }),
    getImageData: (x, y, w, h) => ({ data: new Uint8ClampedArray(Math.max(1, w * h) * 4) }),
    putImageData() {},
    fillRect() {},
    drawImage() {},
    clearRect() {},
    createRadialGradient: () => ({ addColorStop() {} }),
    createLinearGradient: () => ({ addColorStop() {} }),
    set fillStyle(v) {},
    set strokeStyle(v) {},
    set lineWidth(v) {},
    set font(v) {},
    set textAlign(v) {},
    set globalAlpha(v) {},
    get globalAlpha() {
      return 1;
    },
    set imageSmoothingEnabled(v) {},
    get imageSmoothingEnabled() {
      return false;
    },
    beginPath() {},
    arc() {},
    fill() {},
    stroke() {},
    moveTo() {},
    lineTo() {},
    closePath() {},
    save() {},
    restore() {},
    translate() {},
    rotate() {},
    scale() {},
    fillText() {},
    measureText: () => ({ width: 10 }),
  };
}
function el() {
  return {
    style: {},
    textContent: '',
    value: '1',
    width: 300,
    height: 600,
    addEventListener() {},
    appendChild() {},
    setAttribute() {},
    getAttribute() {
      return null;
    },
    setPointerCapture() {},
    releasePointerCapture() {},
    focus() {},
    remove() {},
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 390, height: 780 }),
    getContext: () => ctxStub(),
    querySelector: () => el(),
    querySelectorAll: () => [],
    classList: { add() {}, remove() {}, toggle() {}, contains: () => false },
    innerHTML: '',
  };
}
globalThis.document = {
  getElementById: () => el(),
  createElement: () => el(),
  addEventListener() {},
  querySelector: () => el(),
  querySelectorAll: () => [],
  body: el(),
};
globalThis.window = globalThis;
globalThis.innerWidth = 390;
globalThis.innerHeight = 780;
globalThis.devicePixelRatio = 2;
globalThis.addEventListener = () => {};
globalThis.performance = { now: () => Date.now() };
globalThis.requestAnimationFrame = () => {};

// ── Extract the inline module, absolutize its imports, expose tables ──
const rawHtml = readFileSync(join(root, 'editors', 'class-editor.html'), 'utf8');
// the law splits here: the EXECUTED copy stays raw (stripping live code can
// corrupt regex literals and strings), the MATCHED copy is stripped
const html = stripCode(rawHtml);
const m = rawHtml.match(/<script type="module">([\s\S]*?)<\/script>/);
if (!m) {
  console.log('class-editor-audit: FAILED to find inline module script');
  process.exit(1);
}
let script = m[1];
const srcUrl = pathToFileURL(join(root, 'src')).href;
script = script.replace(/from '\.\.\/src\//g, `from '${srcUrl}/`);
script += '\n;globalThis.__BODIES = BODIES; globalThis.__RANGES = RANGES;\n';

const tmp = join(here, '.class-editor-audit-tmp.mjs');
writeFileSync(tmp, script);

let B, R;
try {
  await import(pathToFileURL(tmp).href);
  B = globalThis.__BODIES;
  R = globalThis.__RANGES;
} catch (e) {
  unlinkSync(tmp);
  console.log('class-editor-audit: Class Editor init THREW ->', e && e.message ? e.message : e);
  process.exit(1);
} finally {
  try {
    unlinkSync(tmp);
  } catch {
    void 0;
  }
}

let failed = 0;
const fail = (msg) => {
  console.log('  FAIL ' + msg);
  failed++;
};

// 1) duplicate keys in the RANGES literal (textual: object literal hides dupes)
const rblock = (html.match(/const RANGES = \{([\s\S]*?)\n {6}\};/) || [])[1] || '';
const seen = {};
for (const mm of rblock.matchAll(/^\s{8}([A-Z_0-9]+):/gm)) {
  seen[mm[1]] = (seen[mm[1]] || 0) + 1;
}
for (const k in seen) if (seen[k] > 1) fail(`RANGES has duplicate key ${k} (x${seen[k]})`);

// 2) every slider resolves a range; default is in range; slider maps to a tuning value
for (const key of Object.keys(B)) {
  const b = B[key];
  if (!b.sliders) continue;
  for (const sk of b.sliders) {
    const rng = (b.ranges && b.ranges[sk]) || R[sk];
    if (!rng) {
      fail(`${key}.${sk}: no range (buildSliders would throw)`);
      continue;
    }
    const [min, max] = rng;
    const v = b.tuning ? b.tuning[sk] : undefined;
    if (v == null) fail(`${key}.${sk}: slider has no tuning value (snaps to ${min})`);
    else if (v < min || v > max)
      fail(`${key}.${sk}: default ${v} outside [${min}, ${max}] (clamps)`);
  }
}

const total = Object.keys(B).length;
if (failed) {
  console.log(`\nclass-editor-audit: ${failed} failed across ${total} bodies`);
  process.exit(1);
}
console.log(`class-editor-audit: ${total} bodies passed (no dup ranges, no clamps, no dead sliders)`);
