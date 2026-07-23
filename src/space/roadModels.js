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
import { cellEdge, fbm, vnoise, ss } from './terrainKernel.js';

/** Emitted faces of the last-built road. buildRoad() clears + refills. */
export const roadFaces = [];

/** A default S-curve path (world units) with a raised middle span [x, y, height]. */
export const DEFAULT_ROAD = [
  [-150, -46, 0],
  [-64, 26, 46],
  [40, -34, 46],
  [150, 44, 0],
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
      const hz = (p) => (p.length > 2 ? p[2] : 0);
      const x = cx(p0[0], p1[0], p2[0], p3[0]);
      const y = cx(p0[1], p1[1], p2[1], p3[1]);
      const h = cx(hz(p0), hz(p1), hz(p2), hz(p3));
      const tx = dx(p0[0], p1[0], p2[0], p3[0]);
      const ty = dx(p0[1], p1[1], p2[1], p3[1]);
      const tl = Math.hypot(tx, ty) || 1;
      out.push({ x, y, h: Math.max(0, h), px: -ty / tl, py: tx / tl });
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

/** Push a quad/tri face with an EXPLICIT normal -- for undersides, deck edges,
 *  barriers and pillars, whose faces are not up-facing. */
function quadNrm(pts, n, slot, step) {
  roadFaces.push({ p: pts, n, slot, step });
}

// ── surface DETAIL, world-aligned, reusing the terrain's own texture primitives
// so a road reads as the same material family as the ground it is paved into.
// cellEdge is the crack/plate network the terrain uses; fbm/vnoise are its
// mottle. Sampled at each tile's WORLD centre, so the detail never swims. ──
const clampStep = (s) => Math.max(1, Math.min(5, s));

/** Paving: cracked slabs (dark seams on the plate network) + aggregate mottle
 *  and broad wear on the paved tone. */
function pavedMat(wx, wy) {
  const crack = 1 - ss(0, 3.4, cellEdge(wx, wy, 30, 7)); // 1 on a slab seam, 0 inside
  if (crack > 0.55) return [ROAD_SLOT.EDGE, 1];
  const agg = fbm(wx * 0.5, wy * 0.5, 11); // fine aggregate
  const wear = vnoise(wx * 0.02, wy * 0.02, 13); // broad wear patches
  return [ROAD_SLOT.PAVED, clampStep(3 + Math.round((agg - 0.5) * 2.2 + (wear - 0.5) * 1.6))];
}
/** Gravel verge: coarse pebbly step variation. */
function shoulderMat(wx, wy) {
  const g = fbm(wx * 0.6, wy * 0.6, 23);
  return [ROAD_SLOT.SHOULDER, Math.max(1, Math.min(4, 2 + Math.round((g - 0.5) * 3)))];
}
/** Dirt track (at a fade end): earthy mottle. */
function dirtMat(wx, wy) {
  const d = fbm(wx * 0.4, wy * 0.4, 31);
  return [ROAD_SLOT.DIRT, clampStep(2 + Math.round((d - 0.5) * 3))];
}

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
  const width = opts.width ?? 96;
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
  // raised-highway structure
  const DECK_THICK = 5; // raised deck slab thickness
  const BARRIER_H = 7; // edge parapet height on raised sections
  const SLAB_MIN = 5; // deck height above which we build a slab (vs ground shoulders)
  const PILLAR_MIN = 16; // deck height above which support pillars appear

  // per-sample profile: half-width, height (deck z = spline height), material
  const hw = new Array(n).fill(half);
  const z = cl.map((s) => s.h);
  const slot = new Array(n).fill(ROAD_SLOT.PAVED);

  const applyEnd = (style, atStart) => {
    for (let j = 0; j < K; j++) {
      const i = atStart ? j : n - 1 - j;
      const u = j / K; // 0 at the very end -> 1 at K samples in
      const su = u * u * (3 - 2 * u);
      if (style === 'burrow') {
        z[i] = cl[i].h - DEPTH * (1 - su);
        hw[i] = Math.min(hw[i], half * (0.4 + 0.6 * su));
      } else if (style === 'dirt') {
        if (u < 0.55) slot[i] = ROAD_SLOT.DIRT;
        hw[i] = Math.min(hw[i], half * (0.45 + 0.55 * su));
      }
    }
  };
  if (endA !== 'cap') applyEnd(endA, true);
  if (endB !== 'cap') applyEnd(endB, false);

  // sweep the ribbon as world-textured tiles, so the surface carries terrain-
  // consistent detail (cracked slabs, mottle, gravel) rather than flat colour.
  const TILE = 4; // world units per across-tile
  for (let i = 0; i < n - 1; i++) {
    const A = cl[i],
      B = cl[i + 1];
    const hwA = hw[i],
      hwB = hw[i + 1];
    const zA = z[i],
      zB = z[i + 1];
    const dirtEnd = slot[i] === ROAD_SLOT.DIRT;
    // paved band, subdivided across
    const nc = Math.max(4, Math.round((hwA + hwB) / TILE));
    for (let j = 0; j < nc; j++) {
      const f0 = 1 - (2 * j) / nc, // +1 (left) .. -1 (right)
        f1 = 1 - (2 * (j + 1)) / nc;
      const AL = [A.x + A.px * hwA * f0, A.y + A.py * hwA * f0, zA];
      const AR = [A.x + A.px * hwA * f1, A.y + A.py * hwA * f1, zA];
      const BL = [B.x + B.px * hwB * f0, B.y + B.py * hwB * f0, zB];
      const BR = [B.x + B.px * hwB * f1, B.y + B.py * hwB * f1, zB];
      const fm = (f0 + f1) / 2;
      const cwx = (A.x + B.x) / 2 + ((A.px + B.px) / 2) * ((hwA + hwB) / 2) * fm;
      const cwy = (A.y + B.y) / 2 + ((A.py + B.py) / 2) * ((hwA + hwB) / 2) * fm;
      const m = dirtEnd ? dirtMat(cwx, cwy) : pavedMat(cwx, cwy);
      quad(AL, BL, BR, AR, m[0], m[1]);
    }

    if ((zA + zB) / 2 <= SLAB_MIN) {
      // GROUND: gravel shoulders sloping down to blend into the ground
      const shTiles = 2;
      for (const side of [1, -1]) {
        for (let k = 0; k < shTiles; k++) {
          const t0 = k / shTiles,
            t1 = (k + 1) / shTiles;
          const wA0 = hwA + (shoulderW - hwA) * t0,
            wA1 = hwA + (shoulderW - hwA) * t1;
          const wB0 = hwB + (shoulderW - hwB) * t0,
            wB1 = hwB + (shoulderW - hwB) * t1;
          const IN = [A.x + A.px * side * wA0, A.y + A.py * side * wA0, zA - SHOULDER_DROP * t0];
          const OUT = [A.x + A.px * side * wA1, A.y + A.py * side * wA1, zA - SHOULDER_DROP * t1];
          const IN2 = [B.x + B.px * side * wB0, B.y + B.py * side * wB0, zB - SHOULDER_DROP * t0];
          const OUT2 = [B.x + B.px * side * wB1, B.y + B.py * side * wB1, zB - SHOULDER_DROP * t1];
          const cwx = (A.x + B.x) / 2 + ((A.px + B.px) / 2) * side * ((wA0 + wB1) / 2);
          const cwy = (A.y + B.y) / 2 + ((A.py + B.py) / 2) * side * ((wA0 + wB1) / 2);
          const m = shoulderMat(cwx, cwy);
          quad(IN, IN2, OUT2, OUT, m[0], m[1]);
        }
      }
    } else {
      // RAISED: a deck slab (underside + side edges) with edge barriers
      const AL = [A.x + A.px * hwA, A.y + A.py * hwA, zA],
        AR = [A.x - A.px * hwA, A.y - A.py * hwA, zA];
      const BL = [B.x + B.px * hwB, B.y + B.py * hwB, zB],
        BR = [B.x - B.px * hwB, B.y - B.py * hwB, zB];
      const dAL = [AL[0], AL[1], zA - DECK_THICK],
        dAR = [AR[0], AR[1], zA - DECK_THICK];
      const dBL = [BL[0], BL[1], zB - DECK_THICK],
        dBR = [BR[0], BR[1], zB - DECK_THICK];
      quadNrm([dAL, dAR, dBR, dBL], [0, 0, -1], ROAD_SLOT.EDGE, 0); // underside
      quadNrm([AL, BL, dBL, dAL], [A.px, A.py, 0], ROAD_SLOT.EDGE, 1); // left edge
      quadNrm([AR, dAR, dBR, BR], [-A.px, -A.py, 0], ROAD_SLOT.EDGE, 1); // right edge
      // edge barriers (parapet walls rising above the deck)
      const bAL = [AL[0], AL[1], zA + BARRIER_H],
        bBL = [BL[0], BL[1], zB + BARRIER_H];
      const bAR = [AR[0], AR[1], zA + BARRIER_H],
        bBR = [BR[0], BR[1], zB + BARRIER_H];
      quadNrm([AL, bAL, bBL, BL], [A.px, A.py, 0], ROAD_SLOT.PAVED, 2); // left barrier
      quadNrm([AR, BR, bBR, bAR], [-A.px, -A.py, 0], ROAD_SLOT.PAVED, 2); // right barrier
    }
  }

  // SUPPORT PILLARS under the raised deck, at intervals along the centre line
  const PILLAR_SPACING = 46,
    PILLAR_HW = 5;
  let acc = PILLAR_SPACING;
  for (let i = 1; i < n; i++) {
    acc += Math.hypot(cl[i].x - cl[i - 1].x, cl[i].y - cl[i - 1].y);
    if (acc < PILLAR_SPACING || z[i] <= PILLAR_MIN) continue;
    acc = 0;
    const c = cl[i],
      top = z[i] - DECK_THICK;
    const ux = c.py,
      uy = -c.px, // tangent
      px = c.px,
      py = c.py; // perp
    const cor = (a, b, zz) => [
      c.x + ux * PILLAR_HW * a + px * PILLAR_HW * b,
      c.y + uy * PILLAR_HW * a + py * PILLAR_HW * b,
      zz,
    ];
    const sides = [
      [-1, -1, 1, -1, [px, py, 0]],
      [1, -1, 1, 1, [ux, uy, 0]],
      [1, 1, -1, 1, [-px, -py, 0]],
      [-1, 1, -1, -1, [-ux, -uy, 0]],
    ];
    for (const [a0, b0, a1, b1, nrm] of sides) {
      quadNrm(
        [cor(a0, b0, 0), cor(a1, b1, 0), cor(a1, b1, top), cor(a0, b0, top)],
        nrm,
        ROAD_SLOT.EDGE,
        1,
      );
    }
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
      const r0 = rim(a0),
        r1 = rim(a1);
      const mwx = (c.x + r0[0] + r1[0]) / 3,
        mwy = (c.y + r0[1] + r1[1]) / 3;
      const m = sl === ROAD_SLOT.DIRT ? dirtMat(mwx, mwy) : pavedMat(mwx, mwy);
      roadFaces.push({ p: [[c.x, c.y, cz], r0, r1], n: [0, 0, 1], slot: m[0], step: m[1] });
    }
  };
  capEnd(true);
  capEnd(false);

  return roadFaces;
}

/**
 * Build the ribbon FROM a route profile (roadNetwork.profileRoute output) --
 * the join between layer 4 (where a road goes, what it does to the ground) and
 * layer 2 (the shape of a road). Deck height is the profile's fill above
 * ground, so bridges and viaducts become real decks on pillars exactly where
 * the profile says they are; cuts ride at grade (the terrain carve digs them
 * at integration -- a ribbon cannot excavate). Ends come from the route: a cut
 * end burrows, a track fades to dirt, everything else caps.
 *
 * Control points are the profile's samples decimated to ~every `every`th, with
 * every span BOUNDARY kept so a bridge's start and end are pinned rather than
 * smoothed away by the spline.
 */
export function buildRoadFromProfile(profile, cls, opts = {}) {
  const S = profile && profile.samples ? profile.samples : [];
  if (S.length < 2) {
    roadFaces.length = 0;
    return roadFaces;
  }
  const every = opts.every ?? 5;
  const keep = new Set([0, S.length - 1]);
  for (let i = every; i < S.length - 1; i += every) keep.add(i);
  for (let i = 1; i < S.length; i++) if (S[i].kind !== S[i - 1].kind) keep.add(i);
  const relH = (s) => Math.max(0, s.roadZ - s.groundZ);
  const points = [...keep].sort((a, b) => a - b).map((i) => [S[i].x, S[i].y, relH(S[i])]);
  const endOf = (s) =>
    s.kind === 'cut' || s.kind === 'tunnel' ? 'burrow' : cls.name === 'track' ? 'dirt' : 'cap';
  return buildRoad({
    points,
    width: cls.width,
    perSeg: opts.perSeg ?? 6,
    endA: opts.endA ?? endOf(S[0]),
    endB: opts.endB ?? endOf(S[S.length - 1]),
  });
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
