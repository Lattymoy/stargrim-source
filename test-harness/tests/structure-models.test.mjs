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
import {
  buildCityBase,
  cityPlots,
  cityStreets,
  cityGates,
  cityApproaches,
  cityFaces,
  placeBuildings,
  BUILDING_TIERS,
} from '../../src/space/cityModels.js';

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

// ── the placement policy, extracted from the tuner ──────────────────────────
buildCityBase({ blocksX: 5, blocksY: 5, seed: 9 });
const placed = placeBuildings(9);
t.ok('placement is deterministic in the seed', () => {
  return JSON.stringify(placed) === JSON.stringify(placeBuildings(9));
});
t.ok('plazas exist and stay a minority -- open lots between 4% and 32% of a 5x5 grid', () => {
  const frac = 1 - placed.length / cityPlots.length;
  return placed.length > 0 && frac > 0.04 && frac < 0.32;
});
t.ok('every building sits INSIDE its lot with its measured footprint', () => {
  return allOf(placed, (e) => {
    const plot = cityPlots[e.i];
    return (
      Math.abs(e.x - plot.cx) + e.sx / 2 <= plot.w / 2 + 0.5 &&
      Math.abs(e.y - plot.cy) + e.sy / 2 <= plot.d / 2 + 0.5
    );
  });
});
t.ok(
  'the downtown gradient is real -- inner-ring lots stand taller than the edge on average',
  () => {
    let maxR = 1;
    for (const p of cityPlots) maxR = Math.max(maxR, Math.hypot(p.cx, p.cy));
    const rOf = (e) => Math.hypot(cityPlots[e.i].cx, cityPlots[e.i].cy) / maxR;
    const inner = placed.filter((e) => rOf(e) < 0.45);
    const outer = placed.filter((e) => rOf(e) > 0.75);
    const mean = (xs) => xs.reduce((m, e) => m + e.sz, 0) / (xs.length || 1);
    return inner.length > 0 && outer.length > 0 && mean(inner) > mean(outer);
  },
);
t.ok('a city opens a gate on EVERY side, each fed by a matching corridor', () => {
  buildCityBase({ seed: 1 });
  if (cityGates.length !== 4) return false;
  const sides = new Set(cityGates.map((g) => g.nx + ',' + g.ny));
  if (sides.size !== 4 || !sides.has('0,-1') || !sides.has('0,1') || !sides.has('-1,0') || !sides.has('1,0'))
    return false;
  const v = cityStreets.filter((q) => q.x0 === q.x1).map((q) => q.x0);
  const h = cityStreets.filter((q) => q.y0 === q.y1).map((q) => q.y0);
  return allOf(cityGates, (g) =>
    g.ny !== 0 ? v.some((x) => Math.abs(x - g.x) < 0.5) : h.some((y) => Math.abs(y - g.y) < 0.5),
  );
});
t.ok('the wall genuinely breaks at every gate -- no wall face spans an opening', () => {
  // wall faces live in a thin band inside each gate's wall plane; none may
  // cross the open interval (the old +/-x walls were solid slabs)
  return allOf(cityGates, (g) => {
    const horiz = g.ny !== 0;
    const plane = horiz ? g.y : g.x;
    const across = (pt) => (horiz ? pt[1] : pt[0]);
    const along = (pt) => (horiz ? pt[0] : pt[1]);
    const zLo = 20; // above the plinth street level, below tower tops
    const inBand = (f) =>
      f.p.every((pt) => Math.abs(across(pt) - plane) <= 15 && pt[2] >= zLo) &&
      f.p.some((pt) => pt[2] > zLo + 4);
    const open0 = (horiz ? g.x : g.y) - g.w / 2 + 2;
    const open1 = (horiz ? g.x : g.y) + g.w / 2 - 2;
    return !cityFaces.some((f) => {
      if (!inBand(f)) return false;
      const a = f.p.map(along);
      const lo = Math.min(...a),
        hi = Math.max(...a);
      // a face crossing INTO the opening interior blocks the gate; the
      // gateway towers stand proud of the band and the lintel sits above it
      return hi > open0 && lo < open1 && Math.min(...f.p.map((pt) => pt[2])) < 50;
    });
  });
});
t.ok('every gate sends an approach out along its own normal', () => {
  if (cityApproaches.length !== cityGates.length) return false;
  return allOf(cityGates, (g) =>
    cityApproaches.some((ap) => {
      const mid = ap[1],
        out = ap[ap.length - 1];
      return (
        Math.hypot(mid[0] - g.x, mid[1] - g.y) < 0.5 &&
        (out[0] - g.x) * g.nx + (out[1] - g.y) * g.ny > 100
      );
    }),
  );
});
t.ok('tier tables are single-homed in the module and cover distinct types', () => {
  const all = [...BUILDING_TIERS.TALL, ...BUILDING_TIERS.MID, ...BUILDING_TIERS.LOW];
  return new Set(all).size === all.length && allOf(all, (ty) => BUILDING_TYPES.includes(ty));
});

t.done();
