// ─────────────────────────────────────────────────────────────────────────
// MODEL BEHAVIOURAL FLOOR (Gate Housekeeping Arc S2(d)).
//
// The standing convention is "a model is gated by its bake" -- but a model
// can bake a degenerate mesh and pass, which [[Codebase Audit 2026-07-22c]]
// left as an open question. This is the floor under every voxel-model
// builder: for a spread of seeds and every kind/type, the build must emit a
// NONEMPTY face list, every vertex FINITE, and the whole form inside a sane
// BOUND. Not a look gate -- the bakes and Mac's eye own the look -- just the
// line under which a mesh is not a mesh.
// ─────────────────────────────────────────────────────────────────────────
import { allOf } from '../lib/harness.mjs';
import { buildExtractor, exFaces } from '../../src/vessel/extractorModel.js';
import { FORMATION, buildFormation } from '../../src/dungeon/cavernModels.js';
import { BUILDING_TYPES, buildBuilding, structureFaces } from '../../src/space/structureModels.js';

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

const BOUND = 4000; // world units; every sculpt in the game is far inside this
const soundFaces = (faces, label) => {
  if (!Array.isArray(faces) || faces.length === 0) {
    console.log(`       ${label}: empty face list`);
    return false;
  }
  for (const f of faces) {
    const pts = f.p || f.pts || f;
    for (const v of pts) {
      const xyz = Array.isArray(v) ? v : [v.x, v.y, v.z];
      for (const c of xyz) {
        if (!Number.isFinite(c) || Math.abs(c) > BOUND) {
          console.log(`       ${label}: bad coord ${c}`);
          return false;
        }
      }
    }
  }
  return true;
};

ok('the extractor builds a sound mesh in every pose state', () => {
  return allOf(['idle', 'rising', 'falling', 'latched'], (st) => {
    buildExtractor({ state: st, t: 0.5 });
    return soundFaces(exFaces, `extractor/${st}`);
  });
});

ok('every cavern formation kind is sound across seeds', () => {
  // buildFormation returns the VOXFIELD (the real contract -- the first cut of
  // this probe asserted a face list and went red on correct code, the 07-22b
  // mirror in miniature); the mesh floor runs on its emitted faces.
  return allOf(FORMATION, (kind) =>
    allOf([1, 7, 4242, 909090], (seed) => {
      const f = buildFormation(kind, seed);
      let filled = 0;
      for (let x = 0; x < f.w; x++)
        for (let y = 0; y < f.d; y++)
          for (let z = 0; z < f.h; z++) if (f.get(x, y, z)) filled++;
      if (!filled) {
        console.log(`       ${kind}#${seed}: empty voxel field`);
        return false;
      }
      const faces = [];
      f.emit(faces, 0, 0, 1); // the bake's own flatten path
      return soundFaces(faces, `${kind}#${seed}`);
    }),
  );
});

ok('every building type is sound across seeds', () => {
  return allOf(BUILDING_TYPES, (type) =>
    allOf([1, 7, 4242, 909090], (seed) => {
      buildBuilding(type, seed);
      return soundFaces(structureFaces, `${type}#${seed}`);
    }),
  );
});

console.log(`model-floor: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
