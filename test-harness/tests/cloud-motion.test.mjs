// ─────────────────────────────────────────────────────────────────────────
// CLOUD MOTION GATE — the cruise deck's placement law.
//
// Mac: "clouds jitter and are not smooth during flight." Root cause: the
// 1:1-tiling rework cancelled the field's fractional screen offset, so all
// motion rode the pattern translate, which nearest-neighbour quantises to
// whole TEXELS -- the deck stalled, then lurched ~a texel (4-9 px) at a time
// (measured: test-harness/cloud-motion-probe.mjs, 27% zero-motion frames and
// 4-5 px jumps before; 0% and 1-px-quantum steps after).
//
// The fix splits the anchor from the origin in cloudFieldPlacement: an
// integer texel anchor for the pattern fill (stable sampling, no shimmer)
// and an integer screen origin carrying the sub-texel remainder (1 px motion
// quantum, no lurch). This gate asserts that LAW on the real exported
// function -- not a copy (the extraction-loop lesson: a gate that tests a
// reimplementation stays green when the real code breaks).
// ─────────────────────────────────────────────────────────────────────────
import { readFileSync } from 'fs';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';
import { cloudFieldPlacement } from '../../src/space/surfaceWorld.js';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..', '..');
let pass = 0,
  fail = 0;
const ok = (name, fn) => {
  let r = false;
  try {
    r = fn();
  } catch (e) {
    console.log('       ' + e.message);
  }
  console.log(`  ${r ? 'ok  ' : 'FAIL'} ${name}`);
  r ? pass++ : fail++;
};

// the live numbers: sa = ZV * span/res, sd = T_CT * ZV * span/res. Sweep a
// spread around them so the law holds for every form's ZV and any retune.
const CASES = [
  { sa: 9.0909, sd: 4.5455, w: 480, h: 320 },
  { sa: 7.2727, sd: 7.2727, w: 480, h: 320 }, // T_CT = 1 (no tilt)
  { sa: 10.4545, sd: 5.6, w: 420, h: 760 }, // walker ZV on the tall mobile frame
  { sa: 3.9, sd: 2.1, w: 480, h: 320 }, // finer texels than shipped, still lawful
];

// screen position of field texel 0 under a placement: the origin plus the
// anchor's own offset. Continuity of THIS is what the eye sees as smoothness.
const texel0X = (p, sa) => p.sx0 + (2 - p.ti) * sa;
const texel0Y = (p, sd) => p.sy0 + (2 - p.tj) * sd;

ok('the field advances in whole-pixel steps, never a texel lurch (X)', () => {
  for (const c of CASES) {
    let prev = null;
    for (let e = 250; e > -250; e -= 0.11) {
      const x = texel0X(cloudFieldPlacement(e, 40, c.sa, c.sd, c.w, c.h), c.sa);
      if (prev != null && Math.abs(x - prev) > 1.0001) return false;
      prev = x;
    }
  }
  return true;
});

ok('the field advances in whole-pixel steps, never a texel lurch (Y)', () => {
  for (const c of CASES) {
    let prev = null;
    for (let f = 250; f > -250; f -= 0.11) {
      const y = texel0Y(cloudFieldPlacement(40, f, c.sa, c.sd, c.w, c.h), c.sd);
      if (prev != null && Math.abs(y - prev) > 1.0001) return false;
      prev = y;
    }
  }
  return true;
});

ok('the drawn field never drifts more than half a pixel off the continuous position', () => {
  for (const c of CASES) {
    for (let e = 250; e > -250; e -= 0.11) {
      const p = cloudFieldPlacement(e, 40, c.sa, c.sd, c.w, c.h);
      if (Math.abs(texel0X(p, c.sa) - e) > 0.5001) return false;
      const q = cloudFieldPlacement(40, e, c.sa, c.sd, c.w, c.h);
      if (Math.abs(texel0Y(q, c.sd) - e) > 0.5001) return false;
    }
  }
  return true;
});

ok('the anchor is the whole-texel floor, so the pattern fill lands on buffer pixels', () => {
  for (const c of CASES) {
    for (let e = 33; e > -33; e -= 0.51) {
      const p = cloudFieldPlacement(e, e * 0.7, c.sa, c.sd, c.w, c.h);
      if (!Number.isInteger(p.ti) || !Number.isInteger(p.tj)) return false;
      if (p.ti !== Math.floor(-e / c.sa) || p.tj !== Math.floor((-e * 0.7) / c.sd)) return false;
      if (!Number.isInteger(p.sx0) || !Number.isInteger(p.sy0)) return false;
    }
  }
  return true;
});

ok('the tiled buffer always covers the whole view, both axes', () => {
  for (const c of CASES) {
    for (let e = 250; e > -250; e -= 3.7) {
      const p = cloudFieldPlacement(e, e * 0.61, c.sa, c.sd, c.w, c.h);
      if (p.sx0 > 0 || p.sx0 + p.bw * c.sa < c.w) return false;
      if (p.sy0 > 0 || p.sy0 + p.bh * c.sd < c.h) return false;
    }
  }
  return true;
});

// ── SOURCE TIE ──────────────────────────────────────────────────────────────
// The cruise branch must CALL the gated function. Without this, the five laws
// above hold on an export the render no longer uses. Comments are stripped
// first -- this file's own prose names the forbidden pattern.
{
  const raw = readFileSync(join(root, 'src', 'space', 'surfaceWorld.js'), 'utf8');
  const code = raw.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/(^|[^:])\/\/[^\n]*/g, '$1 ');
  const fi = code.indexOf('function renderArrivalAtmo');
  const body = code.slice(fi, code.indexOf('\nfunction ', fi + 10));
  ok('renderArrivalAtmo places the cruise field through cloudFieldPlacement', () => {
    return fi >= 0 && body.includes('cloudFieldPlacement(');
  });
  ok('the texel-cancelling blit is gone from the cruise branch', () => {
    // the old shape: origin rounded, then divided back out through the scale
    return !/Math\.round\(e\)/.test(body) && !/-\s*ex\s*\/\s*sa/.test(body);
  });
}

console.log(`cloud-motion: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
