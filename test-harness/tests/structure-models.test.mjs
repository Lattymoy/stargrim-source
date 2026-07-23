// STRUCTURES + PLACEMENT (Settlement Arc). The wreck-gate lesson applies:
// assert what BUILDS, not what the spec says -- so seed variation is proven by
// hashing emitted geometry (positions AND slot/step; the dome varies in slot),
// determinism by rebuilding, and the SEALED law by scanning real faces.
import { readFileSync } from 'node:fs';
import { harness, stripCode, allOf } from '../lib/harness.mjs';
import {
  buildBuilding,
  structureBBox,
  BUILDING_TYPES,
  STRUCT_SCALE,
} from '../../src/space/structureModels.js';
import { SLOT } from '../../src/space/voxField.js';

const t = harness('structure-models');

const build = (type, seed) => {
  const faces = buildBuilding(type, seed);
  let h = 2166136261 >>> 0;
  for (const f of faces) {
    for (const p of f.p)
      for (const v of p) {
        h ^= Math.round(v * 8) & 0xff;
        h = (h * 16777619) >>> 0;
      }
    h ^= (f.slot * 31 + f.step) & 0xff;
    h = (h * 16777619) >>> 0;
  }
  return { hash: h, bb: structureBBox(), n: faces.length, faces };
};

t.ok('every type builds a grounded body at four seeds -- the pruneFloating plinth law', () => {
  return allOf(BUILDING_TYPES, (ty) =>
    [0, 1, 2, 3].every((s) => {
      const b = build(ty, s);
      return b.bb !== null && b.n > 0 && b.bb.mnz <= 0.001;
    }),
  );
});
t.ok('every type VARIES with the seed -- no more one silo for the whole planet', () => {
  return allOf(BUILDING_TYPES, (ty) => build(ty, 1).hash !== build(ty, 2).hash);
});
t.ok('every type is deterministic -- the same seed rebuilds byte-identical', () => {
  return allOf(BUILDING_TYPES, (ty) => build(ty, 7).hash === build(ty, 7).hash);
});
t.ok('variation is BOUNDED -- a jittered body stays within 25% of the locked silhouette', () => {
  return allOf(BUILDING_TYPES, (ty) => {
    const a = build(ty, 1).bb;
    return [2, 3, 4].every((s) => {
      const b = build(ty, s).bb;
      const r = (u, v) => Math.abs(u - v) / Math.max(1, v);
      return r(b.sx, a.sx) < 0.25 && r(b.sy, a.sy) < 0.25 && r(b.sz, a.sz) < 0.25;
    });
  });
});
t.ok('SEALED holds under variation -- SLOT.EMIT appears on no face of any type at any seed', () => {
  return allOf(BUILDING_TYPES, (ty) =>
    [1, 2, 3].every((s) => build(ty, s).faces.every((f) => f.slot !== SLOT.EMIT)),
  );
});
t.ok('the jitter helper is real and consumed across the family, not decoration', () => {
  const code = stripCode(
    readFileSync(new URL('../../src/space/structureModels.js', import.meta.url), 'utf8'),
  );
  const uses = (code.match(/vary\(rnd,/g) || []).length;
  return /function vary\(rnd, base, frac/.test(code) && uses >= 18;
});
t.ok('the scale law still stands', () => STRUCT_SCALE === 3.0);

t.done();
