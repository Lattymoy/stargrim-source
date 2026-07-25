// DOES THE BUFFER CONTAIN THE SPRITE -- for EVERY morph, not just the one in the golden?
// ([[Morph Resolution Coherence Arc]] S2b, 2026-07-24)
//
// Every measurement in S0/S1/S1a was the AUTHORED STARTER, in BUGGY form, on VERDANT,
// at RS 1. Mac asked whether any of it held for procedural morphs, and the answer was
// that nobody had looked. This looks, headlessly, over rolled specs in all three forms
// -- and it checks the property that actually matters: the buffer the sizing rule
// returns CONTAINS the sprite the rasteriser would draw into it.
//
// It projects with the rasteriser's own arithmetic (sx = rx*SC, sy = (ry*ct - rz*st)*SC,
// fixed tilt, heading rotating x/y) rather than a copy of the sizing rule, so a bug in
// the rule cannot hide behind a matching bug in the check.
import { harness } from '../lib/harness.mjs';
import { morphBound, morphBufferSize } from '../../src/space/surfaceWorld.js';
import { generateMorphSpec } from '../../src/morph/morphgen.js';
import { buildProcBuggy } from '../../src/morph/morphbody.js';
import { buildRover, buildWalker, buildShip, makePalette, walkerPose, liveryFor } from '../../src/morph/rover.js';

const t = harness('morph-buffer-fit');

const TILT = 0.92,
  ct = Math.cos(TILT),
  st = Math.sin(TILT);
const ROVER_SCALE = 1.15;
// The worst the live scale can reach at RS 1: the walker lens, the combat push-in, and
// the landing squash at its widest. S2c rasterises here.
const ZVR_MAX = 1.45 * 1.12;
const SQUASH_X = 1.25;

function projectedExtent(faces, scx, scy) {
  let x0 = 1e9,
    x1 = -1e9,
    y0 = 1e9,
    y1 = -1e9;
  for (let h = 0; h < Math.PI * 2; h += Math.PI / 24) {
    const ch = Math.cos(h),
      sh = Math.sin(h);
    for (const f of faces)
      for (const p of f.p) {
        const rx = p[0] * ch - p[1] * sh,
          ry = p[0] * sh + p[1] * ch;
        const sx = rx * scx,
          sy = (ry * ct - p[2] * st) * scy;
        if (sx < x0) x0 = sx;
        if (sx > x1) x1 = sx;
        if (sy < y0) y0 = sy;
        if (sy > y1) y1 = sy;
      }
  }
  return { halfW: Math.max(-x0, x1), above: -y0, below: y1 };
}

function facesFor(spec, form, pal) {
  if (form === 'buggy') return spec ? buildProcBuggy(pal, spec) : buildRover(pal);
  const r = form === 'walker'
    ? buildWalker(pal, walkerPose, spec ? spec.dims : undefined, spec ? spec.topo : undefined)
    : buildShip(pal, walkerPose, spec ? spec.dims : undefined, spec ? spec.topo : undefined);
  return Array.isArray(r) ? r : r.faces;
}

const CASES = [];
const starter = makePalette('ALLIANCE');
for (const form of ['buggy', 'walker', 'ship']) CASES.push(['starter/' + form, null, form, starter]);
for (let i = 0; i < 120; i++) {
  const spec = generateMorphSpec(1000 + i * 7717);
  const pal = liveryFor(spec);
  for (const form of ['buggy', 'walker', 'ship']) CASES.push([`seed${i}/${form}`, spec, form, pal]);
}

// 1. NOTHING THROWS. The dims-less starter must route to buildRover; every rolled spec
//    must survive all three forms.
t.ok('every morph builds in every form', () => {
  for (const [, spec, form, pal] of CASES) {
    const f = facesFor(spec, form, pal);
    if (!f || !f.length) return false;
  }
  return true;
});

// 2. THE BOUND IS A BOUND. It is deliberately conservative (a cylinder), so it must
//    never come in UNDER the real projected extent at any heading.
t.ok('morphBound never underestimates the real projected extent', () => {
  for (const [, spec, form, pal] of CASES) {
    const faces = facesFor(spec, form, pal);
    const b = morphBound(faces);
    const e = projectedExtent(faces, 1, 1);
    if (b.halfW < e.halfW - 1e-6) return false;
    if (b.above < e.above - 1e-6) return false;
    if (b.below < e.below - 1e-6) return false;
  }
  return true;
});

// 3. THE LOAD-BEARING ONE. At the worst live scale S2c will use, the buffer the rule
//    returns must contain the sprite -- horizontally about bw/2, and vertically about
//    the returned anchor. Without this the widest procedural ship loses its wingtips.
t.ok('the sized buffer contains the sprite at the worst live scale', () => {
  const scx = ROVER_SCALE * ZVR_MAX * SQUASH_X,
    scy = ROVER_SCALE * ZVR_MAX;
  for (const [, spec, form, pal] of CASES) {
    const faces = facesFor(spec, form, pal);
    const size = morphBufferSize(morphBound(faces), Math.max(scx, scy));
    const e = projectedExtent(faces, scx, scy);
    if (e.halfW > size.w / 2) return false;
    if (e.above > size.anchor) return false;
    if (e.below > size.h - size.anchor) return false;
  }
  return true;
});

// 4. GROW-ONLY. Shrinking below the authored floor would change baseW/2 inside the
//    blit's Math.round and shift every existing frame a sub-pixel for no reason.
t.ok('the buffer never shrinks below the authored 96 x 84 / anchor 54', () => {
  for (const [, spec, form, pal] of CASES) {
    const size = morphBufferSize(morphBound(facesFor(spec, form, pal)), ROVER_SCALE);
    if (size.w < 96 || size.h < 84 || size.anchor < 54) return false;
  }
  return true;
});

// 5. AND AT TODAY'S SCALE IT IS EXACTLY THE FLOOR -- which is why parity does not move.
t.ok('at ROVER_SCALE every morph still fits the authored floor exactly', () => {
  for (const [, spec, form, pal] of CASES) {
    const size = morphBufferSize(morphBound(facesFor(spec, form, pal)), ROVER_SCALE);
    if (size.w !== 96 || size.h !== 84 || size.anchor !== 54) return false;
  }
  return true;
});

// 6. THE ALLOCATION, NOT JUST THE RULE. Everything above tests morphBufferSize in
//    isolation and CANNOT see how ensureMorphBuffer uses it. That gap cost a full
//    golden run: quantising the COMPARISON rather than only the allocation grew an
//    84-tall buffer to ceil(84/8)*8 = 88 on the first frame and every frame after,
//    and since the blit scales by the buffer's height, every RS 2 scenario and all
//    three COMBAT frames moved. Only surface-parity caught it.
import { readFileSync as _read } from 'node:fs';
import { stripCode as _strip } from '../lib/harness.mjs';
const _world = _strip(_read('src/space/surfaceWorld.js', 'utf8'));
t.ok('the growth check compares the UNQUANTISED want against the live buffer', () => {
  const m = _world.match(/function ensureMorphBuffer\([\s\S]*?\n}/);
  if (!m) return false;
  const cond = m[0].match(/if \((.*?)\) \{/);
  if (!cond) return false;
  // the condition may reference want.w / want.h and the buffer, but must not round
  return (
    /want\.w > roverBuf\.width/.test(cond[1]) &&
    /want\.h > roverBuf\.height/.test(cond[1]) &&
    !/Math\.ceil/.test(cond[1])
  );
});

t.done();
