// -------------------------------------------------------------
// ROADS -- a ground ribbon that follows a natural curve.
//
// A road is PART OF THE SURFACE, not an object on top of it. It is the ground
// PAVED along a path: a flat driving band at ground level (z = 0), a gravel
// SHOULDER either side that slopes the paving back down into the surrounding
// terrain, and END TREATMENTS that terminate the road gracefully rather than
// with a hard square edge -- a rounded cap, a ramp that DIGS INTO the surface, or
// a fade to a DIRT track. It is wider than the buggy so the rover drives it with
// room (ROVER track is ~12-14 world units; the default road is ~40).
//
// SHAPE. The centre line is a Catmull-Rom spline through a handful of control
// points, so the curve is smooth and natural. A cross-section (half-width, height,
// material) is swept along it and emitted as quads -- the same face shape the
// voxel bakes use ({ p:[4], n, slot, step }) so a road resolves through the same
// oblique sprite pipeline, coloured by roadPalette (see ROAD_SLOT).
//
// SURFACE-INTEGRATION NOTE (for when we wire it in): the ribbon is authored at
// z = 0; on real terrain the centre line samples elevAt and the corridor is
// flattened+paved into the heightfield, so the road stays part of the surface.
// Buildings will attach along the centre line -- that hook comes next; this piece
// is the road itself.
// -------------------------------------------------------------

import { ROAD_SLOT } from './roadPalette.js';

/** Emitted faces of the last-built road. buildRoad() clears + refills. */
export const roadFaces = [];

/** A default S-curve path (world units) for the tuner. */
export const DEFAULT_ROAD = [
  [-150, -46],
  [-64, 26],
  [40, -34],
  [150, 44],
];

/** Sample a Catmull-Rom spline through pts. Returns centre-line points with a
 *  unit PERPENDICULAR (px,py) in the ground plane at each sample. */
function sampleSpline(pts, perSeg) {
  const out = [];
  const P = (i) => pts[Math.max(0, Math.min(pts.length - 1, i))];
  for (let s = 0; s < pts.length - 1; s++) {
    const p0 = P(s - 1),
      p1 = P(s),
      p2 = P(s + 1),
      p3 = P(s + 2);
    const last = s === pts.length - 2;
    const steps = perSeg + (last ? 1 : 0);
    for (let k = 0; k < steps; k++) {
      const t = k / perSeg;
      const t2 = t * t,
        t3 = t2 * t;
      const cx = (a, b, c, d) =>
        0.5 *
        (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
      const dx = (a, b, c, d) =>
        0.5 * (-a + c + 2 * (2 * a - 5 * b + 4 * c - d) * t + 3 * (-a + 3 * b - 3 * c + d) * t2);
      const x = cx(p0[0], p1[0], p2[0], p3[0]);
      const y = cx(p0[1], p1[1], p2[1], p3[1]);
      const tx = dx(p0[0], p1[0], p2[0], p3[0]);
      const ty = dx(p0[1], p1[1], p2[1], p3[1]);
      const tl = Math.hypot(tx, ty) || 1;
      out.push({ x, y, px: -ty / tl, py: tx / tl });
    }
  }
  return out;
}

/** Push a quad face (world points a,b,c,d) with an up-facing computed normal. */
function quad(a, b, c, d, slot, step) {
  const ux = b[0] - a[0],
    uy = b[1] - a[1],
    uz = b[2] - a[2];
  const vx = d[0] - a[0],
    vy = d[1] - a[1],
    vz = d[2] - a[2];
  let nx = uy * vz - uz * vy,
    ny = uz * vx - ux * vz,
    nz = ux * vy - uy * vx;
  const nl = Math.hypot(nx, ny, nz) || 1;
  nx /= nl;
  ny /= nl;
  nz /= nl;
  if (nz < 0) {
    nx = -nx;
    ny = -ny;
    nz = -nz;
  }
  roadFaces.push({ p: [a, b, c, d], n: [nx, ny, nz], slot, step });
}

const stepFor = (slot) => (slot === ROAD_SLOT.DIRT || slot === ROAD_SLOT.SHOULDER ? 2 : 3);

/**
 * Build a road ribbon into roadFaces.
 * @param {object} opts
 *   points  control points [[x,y],...] (world units)
 *   width   paved width (default 40; must exceed the buggy)
 *   endA/endB  'cap' | 'burrow' | 'dirt' -- how each end terminates
 */
export function buildRoad(opts = {}) {
  roadFaces.length = 0;
  const pts = opts.points || DEFAULT_ROAD;
  const width = opts.width ?? 40;
  const perSeg = opts.perSeg ?? 26;
  const endA = opts.endA || 'cap';
  const endB = opts.endB || 'cap';

  const cl = sampleSpline(pts, perSeg);
  const n = cl.length;
  if (n < 2) return roadFaces;

  const half = width / 2;
  const shoulderW = half + 8;
  const SHOULDER_DROP = 2; // shoulder outer edge sits this far below the paving
  const K = Math.min(22, Math.floor(n * 0.3)); // end-transition length, in samples
  const DEPTH = 30; // how deep a 'burrow' end digs in

  // per-sample profile: half-width, height, surface material
  const hw = new Array(n).fill(half);
  const z = new Array(n).fill(0);
  const slot = new Array(n).fill(ROAD_SLOT.PAVED);

  const applyEnd = (style, atStart) => {
    for (let j = 0; j < K; j++) {
      const i = atStart ? j : n - 1 - j;
      const u = j / K; // 0 at the very end -> 1 at K samples in
      const su = u * u * (3 - 2 * u);
      if (style === 'burrow') {
        z[i] = -DEPTH * (1 - su);
        hw[i] = Math.min(hw[i], half * (0.4 + 0.6 * su));
      } else if (style === 'dirt') {
        if (u < 0.55) slot[i] = ROAD_SLOT.DIRT;
        hw[i] = Math.min(hw[i], half * (0.45 + 0.55 * su));
      }
    }
  };
  if (endA !== 'cap') applyEnd(endA, true);
  if (endB !== 'cap') applyEnd(endB, false);

  // sweep the ribbon
  for (let i = 0; i < n - 1; i++) {
    const A = cl[i],
      B = cl[i + 1];
    const AL = [A.x + A.px * hw[i], A.y + A.py * hw[i], z[i]];
    const AR = [A.x - A.px * hw[i], A.y - A.py * hw[i], z[i]];
    const BL = [B.x + B.px * hw[i + 1], B.y + B.py * hw[i + 1], z[i + 1]];
    const BR = [B.x - B.px * hw[i + 1], B.y - B.py * hw[i + 1], z[i + 1]];
    // paved driving surface
    quad(AL, BL, BR, AR, slot[i], stepFor(slot[i]));
    // gravel shoulders, sloping down to blend into the ground
    const ALs = [A.x + A.px * shoulderW, A.y + A.py * shoulderW, z[i] - SHOULDER_DROP];
    const BLs = [B.x + B.px * shoulderW, B.y + B.py * shoulderW, z[i + 1] - SHOULDER_DROP];
    quad(AL, BL, BLs, ALs, ROAD_SLOT.SHOULDER, 2);
    const ARs = [A.x - A.px * shoulderW, A.y - A.py * shoulderW, z[i] - SHOULDER_DROP];
    const BRs = [B.x - B.px * shoulderW, B.y - B.py * shoulderW, z[i + 1] - SHOULDER_DROP];
    quad(AR, ARs, BRs, BR, ROAD_SLOT.SHOULDER, 2);
  }

  // rounded end fan -- caps the end, using the end sample's (narrowed/lowered)
  // width + height, so a burrow end rounds off deep and a dirt end rounds off in
  // dirt. A flat cap normal is straight up.
  const capEnd = (atStart) => {
    const i = atStart ? 0 : n - 1;
    const c = cl[i];
    const r = hw[i],
      cz = z[i],
      sl = slot[i];
    const dir = atStart ? -1 : 1; // outward tangent
    const fx = c.py * dir,
      fy = -c.px * dir;
    const segs = 12;
    for (let k = 0; k < segs; k++) {
      const a0 = (Math.PI * k) / segs,
        a1 = (Math.PI * (k + 1)) / segs;
      const rim = (a) => [
        c.x + (c.px * Math.cos(a) + fx * Math.sin(a)) * r,
        c.y + (c.py * Math.cos(a) + fy * Math.sin(a)) * r,
        cz,
      ];
      roadFaces.push({
        p: [[c.x, c.y, cz], rim(a0), rim(a1)],
        n: [0, 0, 1],
        slot: sl,
        step: stepFor(sl),
      });
    }
  };
  capEnd(true);
  capEnd(false);

  return roadFaces;
}

/** World-space bounding box of the current roadFaces. */
export function roadBBox() {
  if (!roadFaces.length) return null;
  let mnx = 1e9,
    mny = 1e9,
    mnz = 1e9,
    mxx = -1e9,
    mxy = -1e9,
    mxz = -1e9;
  for (const face of roadFaces) {
    for (const p of face.p) {
      if (p[0] < mnx) mnx = p[0];
      if (p[0] > mxx) mxx = p[0];
      if (p[1] < mny) mny = p[1];
      if (p[1] > mxy) mxy = p[1];
      if (p[2] < mnz) mnz = p[2];
      if (p[2] > mxz) mxz = p[2];
    }
  }
  return { mnx, mny, mnz, mxx, mxy, mxz, sx: mxx - mnx, sy: mxy - mny, sz: mxz - mnz };
}
