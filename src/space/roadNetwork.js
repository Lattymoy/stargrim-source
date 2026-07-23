// -------------------------------------------------------------
// ROAD NETWORK -- terrain-aware routing that carves its own pathway.
//
// This is the layer ABOVE the road ribbon (roadModels.js). A ribbon is a shape;
// this decides WHERE a road goes and WHAT it has to do to the ground to get
// there. Nothing here plops geometry onto rigid terrain: a route is planned
// against the real height field, it refuses to cross open water, it bridges the
// rivers it must cross, it holds a drivable grade over hills, and it carries the
// CUT and FILL profile the terrain will be reshaped to at integration.
//
// THE MODEL, in the order it runs:
//
//  1. PROBE. probeTerrain(x,y) reads the live terrain (elevAt) and classifies the
//     point: land, water, or lava, with its slope. Water is split into what a
//     road can BRIDGE (a river channel -- land found within a bridgeable span to
//     either side) and what it cannot (open ocean or a wide lake). That split is
//     measured, not guessed: we march outward until we find the far bank.
//
//  2. COST. Every lattice cell gets a traversal cost from that classification.
//     Flat ground is cheap; grade is punished quadratically (roads hate hills);
//     rivers cost a bridge; oceans, lava and cliffs are refused outright. Each
//     ROAD CLASS carries its own tolerances, so a highway insists on gentle
//     grades and long bridges while a dirt track happily scrambles over a ridge
//     rather than pay for a viaduct -- which is why the classes LOOK different on
//     the map without anyone hand-drawing them.
//
//  3. ROUTE. A* over that cost lattice between two nodes. The result is a coarse
//     lattice path, simplified to control points and handed to the road ribbon,
//     whose Catmull-Rom spline turns it into a naturally curving road.
//
//  4. PROFILE. The road then gets its OWN elevation, which is the heart of
//     "carves its own pathway": terrain height along the route is smoothed into a
//     drivable grade line, lifted clear of any water it crosses, and slope-limited
//     to the class's maximum grade. Where that line sits BELOW the ground the road
//     is in CUT (the hillside is excavated); where it sits ABOVE, it is on FILL
//     (an embankment is built up); over water it is a BRIDGE on piers. Same for
//     cities: a city platform is a graded cut-and-fill terrace, not a slab.
//
//  5. CARVE SPEC. Each sample carries the corridor half-width to flatten and the
//     skirt distance to blend back into untouched ground, so integration is a
//     mechanical pass over the height field: inside the corridor take the road's
//     z, in the skirt ease from road z back to natural z.
//
//  6. NETWORK. Cities are trunk hubs joined by highways (a minimum spanning tree,
//     plus a few redundant links so the map isn't a bare skeleton). Settlements
//     attach to the nearest trunk with a road -- and because they attach to it,
//     the trunk RUNS THROUGH them, which is what makes a drive pass through
//     little places. Lone buildings hang off spurs as dirt tracks.
//
// Everything is deterministic from a seed.
// -------------------------------------------------------------

import { elevAt, WATER_LVL, ihash, riverDist, lavaHeat, lavaAmt, RV_OUT } from './terrainKernel.js';

/** Road classes. The tolerances are the personality: what a road will pay to
 *  avoid a hill, and how far it will bridge, decide the shape it takes. */
export const ROAD_CLASSES = {
  highway: {
    name: 'highway',
    width: 96, // paved width (roadModels units)
    maxGrade: 0.06, // 6% -- trunk routes stay gentle
    slopeRefuse: 0.55, // terrain steeper than this is a wall: route around
    bridgeSpan: 900, // will bridge a channel up to this wide
    bridgeCost: 6, // cost multiplier per unit of bridge
    gradeCost: 26, // how hard grade is punished
    smooth: 5, // profile smoothing passes (a highway is a long easy curve)
    maxCut: 46, // deeper than this is a tunnel candidate
    maxFill: 40, // higher than this is a viaduct candidate
    corridor: 1.5, // corridor half-width as a multiple of road half-width
    skirt: 70, // blend distance back to natural ground
  },
  road: {
    name: 'road',
    width: 52,
    maxGrade: 0.1,
    slopeRefuse: 0.7,
    bridgeSpan: 420,
    bridgeCost: 9,
    gradeCost: 14,
    smooth: 3,
    maxCut: 30,
    maxFill: 26,
    corridor: 1.4,
    skirt: 46,
  },
  track: {
    name: 'track',
    width: 26,
    maxGrade: 0.17, // a track just climbs it
    slopeRefuse: 0.95,
    bridgeSpan: 130, // little more than a ford
    bridgeCost: 16, // so it would rather go around
    gradeCost: 5,
    smooth: 1,
    maxCut: 14,
    maxFill: 12,
    corridor: 1.3,
    skirt: 26,
  },
};

/** Point classification. */
export const GROUND = {
  LAND: 'land',
  RIVER: 'river', // water a road can bridge
  OCEAN: 'ocean', // water too wide to bridge -- refuse
  LAVA: 'lava',
};

const CLEARANCE = 12; // deck height above a water surface

/** Terrain slope magnitude at a point (rise over run). */
export function slopeAt(wx, wy, e = 12) {
  const zx = (elevAt(wx + e, wy) - elevAt(wx - e, wy)) / (2 * e);
  const zy = (elevAt(wx, wy + e) - elevAt(wx, wy - e)) / (2 * e);
  return Math.hypot(zx, zy);
}

/**
 * Classify a world point for routing. Water is only called OCEAN once we have
 * looked for the far bank and failed -- a river is water with land across it.
 */
export function probeTerrain(wx, wy, cls = ROAD_CLASSES.road) {
  const z = elevAt(wx, wy);
  const slope = slopeAt(wx, wy);
  // LAVA first, and only on a lava world (lavaAmt gates it: riverDist is raw
  // noise everywhere, so consulting it on other biomes would refuse phantom
  // corridors of perfectly good ground). The verdict matches the cave-mouth
  // ruling: the whole levee out to RV_OUT is lava ground -- a road graded
  // through the wall holding a river back is the same mistake as a mouth in
  // it -- and a crater lake's glowing floor (lavaHeat > 0) is no roadbed.
  // The lava surface sits ABOVE WATER_LVL, which is exactly why the water
  // test below never saw it.
  if (lavaAmt > 0 && (riverDist(wx, wy) < RV_OUT || lavaHeat(wx, wy) > 0)) {
    return { z, slope, kind: GROUND.LAVA, depth: 0 };
  }
  if (z >= WATER_LVL) return { z, slope, kind: GROUND.LAND, depth: 0 };
  // under water: is there a far bank within a bridgeable span?
  const step = Math.max(24, cls.bridgeSpan / 12);
  let bridgeable = false;
  // eight axes at 22.5 degrees: with four, a channel running diagonally
  // between them read up to 1/cos(22.5) = 1.08x wider at best and refused
  // bridgeable crossings at worst; eight halves the angular miss
  for (const [dx, dy] of [
    [1, 0],
    [0, 1],
    [0.7071, 0.7071],
    [0.7071, -0.7071],
    [0.9239, 0.3827],
    [0.3827, 0.9239],
    [-0.3827, 0.9239],
    [-0.9239, 0.3827],
  ]) {
    let a = 0,
      b = 0;
    for (let d = step; d <= cls.bridgeSpan / 2; d += step) {
      if (!a && elevAt(wx + dx * d, wy + dy * d) >= WATER_LVL) a = d;
      if (!b && elevAt(wx - dx * d, wy - dy * d) >= WATER_LVL) b = d;
      if (a && b) break;
    }
    if (a && b && a + b <= cls.bridgeSpan) {
      bridgeable = true;
      break;
    }
  }
  return {
    z,
    slope,
    kind: bridgeable ? GROUND.RIVER : GROUND.OCEAN,
    depth: WATER_LVL - z,
  };
}

/** Traversal cost for a step between two probed points (per unit distance).
 *  Returns Infinity where the class refuses to go. */
function stepCost(pa, pb, dist, cls) {
  if (pa.kind === GROUND.OCEAN || pb.kind === GROUND.OCEAN) return Infinity;
  if (pa.kind === GROUND.LAVA || pb.kind === GROUND.LAVA) return Infinity;
  if (pa.slope > cls.slopeRefuse || pb.slope > cls.slopeRefuse) return Infinity;
  let c = 1;
  // grade: what the ROAD would have to climb, punished hard and quadratically
  const grade = Math.abs(pb.z - pa.z) / Math.max(1, dist);
  c += cls.gradeCost * (grade / cls.maxGrade) ** 2;
  // side slope: cutting a bench into a steep hillside is expensive even on the level
  c += ((pa.slope + pb.slope) / 2 / cls.slopeRefuse) ** 2 * 3;
  // water: a bridge, priced by span
  if (pa.kind === GROUND.RIVER || pb.kind === GROUND.RIVER) c += cls.bridgeCost;
  return c * dist;
}

// ── binary heap for A* ──
class Heap {
  constructor() {
    this.a = [];
  }
  push(node, pri) {
    this.a.push({ node, pri });
    let i = this.a.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (this.a[p].pri <= this.a[i].pri) break;
      [this.a[p], this.a[i]] = [this.a[i], this.a[p]];
      i = p;
    }
  }
  pop() {
    const top = this.a[0];
    const last = this.a.pop();
    if (this.a.length) {
      this.a[0] = last;
      let i = 0;
      for (;;) {
        const l = i * 2 + 1,
          r = l + 1;
        let m = i;
        if (l < this.a.length && this.a[l].pri < this.a[m].pri) m = l;
        if (r < this.a.length && this.a[r].pri < this.a[m].pri) m = r;
        if (m === i) break;
        [this.a[m], this.a[i]] = [this.a[i], this.a[m]];
        i = m;
      }
    }
    return top ? top.node : null;
  }
  get size() {
    return this.a.length;
  }
}

/**
 * Plan a route between two world points against the real terrain.
 * Returns { points, ok, cells } -- points are simplified control points for the
 * road ribbon's spline. `ok:false` means no route exists for this class (an
 * ocean in the way, or the land is too steep everywhere).
 */
export function planRoute(ax, ay, bx, by, cls = ROAD_CLASSES.road, opts = {}) {
  const dist = Math.hypot(bx - ax, by - ay);
  // lattice resolution scales with the journey: fine enough to dodge a river,
  // coarse enough that a cross-continent route stays cheap.
  const CS = opts.cell ?? Math.min(220, Math.max(45, dist / 90));
  const pad = opts.pad ?? Math.max(900, dist * 0.55); // room to detour around water
  const minX = Math.min(ax, bx) - pad,
    maxX = Math.max(ax, bx) + pad;
  const minY = Math.min(ay, by) - pad,
    maxY = Math.max(ay, by) + pad;
  const nx = Math.max(2, Math.ceil((maxX - minX) / CS));
  const ny = Math.max(2, Math.ceil((maxY - minY) / CS));
  const idx = (i, j) => j * nx + i;
  const wx = (i) => minX + i * CS,
    wy = (j) => minY + j * CS;

  const probes = new Array(nx * ny);
  const probe = (i, j) => {
    const k = idx(i, j);
    let p = probes[k];
    if (!p) {
      p = probes[k] = probeTerrain(wx(i), wy(j), cls);
    }
    return p;
  };

  const si = Math.round((ax - minX) / CS),
    sj = Math.round((ay - minY) / CS);
  const ti = Math.round((bx - minX) / CS),
    tj = Math.round((by - minY) / CS);

  const g = new Float64Array(nx * ny).fill(Infinity);
  const from = new Int32Array(nx * ny).fill(-1);
  const done = new Uint8Array(nx * ny);
  const h = (i, j) => Math.hypot(wx(i) - bx, wy(j) - by); // admissible (min cost 1/unit)
  const open = new Heap();
  g[idx(si, sj)] = 0;
  open.push(idx(si, sj), h(si, sj));

  const NB = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
    [1, 1],
    [1, -1],
    [-1, 1],
    [-1, -1],
  ];
  let found = false;
  let guard = opts.maxExpand ?? 240000;
  while (open.size && guard-- > 0) {
    const cur = open.pop();
    if (done[cur]) continue;
    done[cur] = 1;
    const ci = cur % nx,
      cj = (cur / nx) | 0;
    if (ci === ti && cj === tj) {
      found = true;
      break;
    }
    const pa = probe(ci, cj);
    for (const [di, dj] of NB) {
      const i2 = ci + di,
        j2 = cj + dj;
      if (i2 < 0 || j2 < 0 || i2 >= nx || j2 >= ny) continue;
      const k2 = idx(i2, j2);
      if (done[k2]) continue;
      const pb = probe(i2, j2);
      const d = Math.hypot(di, dj) * CS;
      const c = stepCost(pa, pb, d, cls);
      if (!isFinite(c)) continue;
      const ng = g[cur] + c;
      if (ng < g[k2]) {
        g[k2] = ng;
        from[k2] = cur;
        open.push(k2, ng + h(i2, j2));
      }
    }
  }
  if (!found) return { ok: false, points: [], cells: 0 };

  // walk back, then simplify the lattice staircase into control points
  const raw = [];
  for (let k = idx(ti, tj); k !== -1; k = from[k]) raw.push([wx(k % nx), wy((k / nx) | 0)]);
  raw.reverse();
  raw[0] = [ax, ay];
  raw[raw.length - 1] = [bx, by];
  return { ok: true, points: simplify(raw, CS * 0.55), cells: raw.length, cost: g[idx(ti, tj)] };
}

/** Douglas-Peucker: drop points that add no shape, so the spline gets clean
 *  control points instead of a lattice staircase. */
function simplify(pts, tol) {
  if (pts.length < 3) return pts.slice();
  const keep = new Uint8Array(pts.length);
  keep[0] = keep[pts.length - 1] = 1;
  const stack = [[0, pts.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop();
    const [ax, ay] = pts[a],
      [bx, by] = pts[b];
    const dx = bx - ax,
      dy = by - ay;
    const len = Math.hypot(dx, dy) || 1;
    let worst = -1,
      wd = tol;
    for (let i = a + 1; i < b; i++) {
      const d = Math.abs((pts[i][0] - ax) * dy - (pts[i][1] - ay) * dx) / len;
      if (d > wd) {
        wd = d;
        worst = i;
      }
    }
    if (worst > 0) {
      keep[worst] = 1;
      stack.push([a, worst], [worst, b]);
    }
  }
  return pts.filter((_, i) => keep[i]);
}

/**
 * Give a route its OWN elevation and work out what that does to the ground.
 *
 * This is the cut-and-fill pass: terrain height along the route is smoothed into
 * a grade line, lifted clear of water, and slope-limited to the class maximum.
 * Each sample then reports how the ground must change to accept the road.
 *
 * Returns { samples, spans, stats } where a sample is
 *   { x, y, s, groundZ, roadZ, cut, fill, kind, corridor, skirt }
 * and a span is a contiguous run of one kind (bridge / cut / embankment / grade).
 */
export function profileRoute(points, cls = ROAD_CLASSES.road, opts = {}) {
  const step = opts.step ?? 26;
  // resample the polyline evenly
  const pts = [];
  let acc = 0;
  for (let i = 0; i < points.length - 1; i++) {
    const [x0, y0] = points[i],
      [x1, y1] = points[i + 1];
    const seg = Math.hypot(x1 - x0, y1 - y0);
    for (let d = 0; d < seg; d += step) {
      const t = d / seg;
      pts.push({
        x: x0 + (x1 - x0) * t,
        y: y0 + (y1 - y0) * t,
        s: acc + d,
        groundZ: 0,
        kindGround: GROUND.LAND,
      });
    }
    acc += seg;
  }
  const last = points[points.length - 1];
  pts.push({ x: last[0], y: last[1], s: acc, groundZ: 0, kindGround: GROUND.LAND });
  const n = pts.length;
  if (!n) return { samples: [], spans: [], stats: {} };

  // ground + water + lava beneath. The plan's lattice can be coarser than a
  // lava corridor (2*RV_OUT = 104u against cells up to 220u), so a legally
  // planned route can still cut a corner across the channel between probed
  // cells -- this 26u pass is where that is caught, not forgiven.
  const water = new Uint8Array(n);
  const lava = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    const p = probeTerrain(pts[i].x, pts[i].y, cls);
    pts[i].groundZ = p.z;
    pts[i].kindGround = p.kind;
    if (p.kind === GROUND.RIVER || p.kind === GROUND.OCEAN) water[i] = 1;
    if (p.kind === GROUND.LAVA) lava[i] = 1;
  }

  // 1) start from ground, but never below a water surface + clearance.
  //    ANCHORS: opts.anchorA / opts.anchorB pin the endpoint elevations (a
  //    gate meets its city platform at plinth height exactly, not at a step).
  //    An anchor is exact wherever legal; the water envelope below still wins
  //    where a deck must clear -- the approach then ramps from the anchor.
  const anchorA = opts.anchorA ?? null;
  const anchorB = opts.anchorB ?? null;
  const z = new Float64Array(n);
  for (let i = 0; i < n; i++) z[i] = water[i] ? WATER_LVL + CLEARANCE : pts[i].groundZ;
  if (anchorA != null) z[0] = anchorA;
  if (anchorB != null) z[n - 1] = anchorB;

  // 2) smooth into a grade line (a road is a curve, not a copy of the dirt)
  for (let pass = 0; pass < cls.smooth; pass++) {
    const t = z.slice();
    for (let i = 1; i < n - 1; i++) z[i] = (t[i - 1] + 2 * t[i] + t[i + 1]) / 4;
  }

  // 3) hard constraints (bridge decks must clear the water) expressed as a
  //    GRADE-LIMITED ENVELOPE: a deck at height h forces its approaches to rise
  //    toward it at no more than the class grade, so a bridge gets real ramps
  //    instead of a vertical step. Two max-passes build the envelope in O(n).
  const maxStep = cls.maxGrade * step;
  const env = new Float64Array(n).fill(-Infinity);
  for (let i = 0; i < n; i++) if (water[i]) env[i] = WATER_LVL + CLEARANCE;
  // a HIGH anchored end seeds the envelope too, so the profile RISES toward
  // the gate at a legal grade instead of stepping up at the wall
  if (anchorA != null) env[0] = Math.max(env[0], anchorA);
  if (anchorB != null) env[n - 1] = Math.max(env[n - 1], anchorB);
  for (let i = 1; i < n; i++) env[i] = Math.max(env[i], env[i - 1] - maxStep);
  for (let i = n - 2; i >= 0; i--) env[i] = Math.max(env[i], env[i + 1] - maxStep);
  // a LOW anchored end is the mirror problem and gets the mirror solution: a
  // grade-legal CEILING from the anchors, built by the same two passes in
  // O(n). Half-step redistribution against a pinned boundary is a standing
  // wave that needs O(n^2) passes to cut 20+ units of approach -- measured
  // stalled at pass 60 with the grade still broken. Where floor and ceiling
  // conflict (an anchor lower than a bridge ramp can legally reach) the FLOOR
  // wins: the deck must clear; the anchor is exact wherever legal.
  const ceil = new Float64Array(n).fill(Infinity);
  if (anchorA != null) ceil[0] = anchorA;
  if (anchorB != null) ceil[n - 1] = anchorB;
  if (anchorA != null || anchorB != null) {
    for (let i = 1; i < n; i++) ceil[i] = Math.min(ceil[i], ceil[i - 1] + maxStep);
    for (let i = n - 2; i >= 0; i--) ceil[i] = Math.min(ceil[i], ceil[i + 1] + maxStep);
  }
  const clampBand = (i) => {
    if (z[i] < env[i]) z[i] = env[i];
    const c = Math.max(ceil[i], env[i]);
    if (z[i] > c) z[i] = c;
  };
  for (let i = 0; i < n; i++) clampBand(i);

  // 4) slope-limit to the class maximum, redistributing between neighbours and
  //    never dropping below the envelope. The envelope is itself grade-legal, so
  //    this converges to a profile that satisfies both.
  for (let pass = 0; pass < 60; pass++) {
    let moved = 0;
    for (let i = 1; i < n; i++) {
      const d = z[i] - z[i - 1];
      if (Math.abs(d) > maxStep) {
        const fix = (Math.abs(d) - maxStep) * 0.5 * Math.sign(d);
        z[i] -= fix;
        z[i - 1] += fix;
        moved++;
      }
    }
    for (let i = n - 1; i > 0; i--) {
      const d = z[i] - z[i - 1];
      if (Math.abs(d) > maxStep) {
        const fix = (Math.abs(d) - maxStep) * 0.5 * Math.sign(d);
        z[i] -= fix;
        z[i - 1] += fix;
        moved++;
      }
    }
    for (let i = 0; i < n; i++) clampBand(i);
    if (!moved) break;
  }

  // 5) classify every sample: what the ground has to do
  const halfW = (cls.width / 2) * cls.corridor;
  const samples = pts.map((p, i) => {
    const cut = Math.max(0, p.groundZ - z[i]);
    const fill = Math.max(0, z[i] - p.groundZ);
    let kind = 'grade';
    if (lava[i])
      kind = 'lava'; // never a roadbed -- the caller must reject
    else if (water[i]) kind = 'bridge';
    else if (cut > 2.5) kind = cut > cls.maxCut ? 'tunnel' : 'cut';
    else if (fill > 2.5) kind = fill > cls.maxFill ? 'viaduct' : 'embankment';
    return {
      x: p.x,
      y: p.y,
      s: p.s,
      groundZ: p.groundZ,
      roadZ: z[i],
      cut,
      fill,
      kind,
      corridor: halfW,
      skirt: cls.skirt,
    };
  });

  // contiguous spans, for building the right structure over each run
  const spans = [];
  for (const s of samples) {
    const t = spans[spans.length - 1];
    if (t && t.kind === s.kind) t.end = s.s;
    else spans.push({ kind: s.kind, start: s.s, end: s.s });
  }
  const stats = {
    length: acc,
    maxCut: Math.max(0, ...samples.map((s) => s.cut)),
    maxFill: Math.max(0, ...samples.map((s) => s.fill)),
    maxGrade: samples.reduce(
      (m, s, i) => (i ? Math.max(m, Math.abs(s.roadZ - samples[i - 1].roadZ) / step) : m),
      0,
    ),
    bridges: spans.filter((s) => s.kind === 'bridge').length,
    tunnels: spans.filter((s) => s.kind === 'tunnel').length,
    lavaHits: samples.reduce((m, s) => m + (s.kind === 'lava' ? 1 : 0), 0),
  };
  return { samples, spans, stats };
}

/**
 * TERRAIN CARVE for integration: how the height field should read at a point
 * near the route. Inside the corridor the ground BECOMES the road; across the
 * skirt it eases back to natural terrain. This is what stops a road sitting on
 * the landscape like a decal.
 *
 * carveHeight(sample, distFromCentre, naturalZ) -> z the terrain should take
 */
export { carveHeight } from './terrainKernel.js';

/**
 * Assemble a whole network.
 *
 * nodes: [{ x, y, kind }] where kind is 'city' | 'settlement' | 'building'.
 * Cities are joined trunk-to-trunk by highways on a minimum spanning tree (plus
 * a few extra links so the map has loops, not just a skeleton); settlements join
 * the nearest city with a road; lone buildings hang off the nearest node as a
 * track. Any link the terrain refuses is dropped and reported.
 *
 * Returns { links, dropped } with each link
 *   { a, b, cls, points, profile }
 */
export function buildNetwork(nodes, opts = {}) {
  const links = [];
  const dropped = [];
  const cities = nodes.filter((n) => n.kind === 'city');
  // GATE PORTS. A city node may carry ports: [{x,y,nx,ny}] (world space, its
  // wall gates). A link then terminates AT the facing gate rather than the
  // city's centre point, and the last control point before the gate is set OUT
  // along the gate normal so the spline enters PERPENDICULAR through the
  // opening -- a road that crosses its own wall at a slant reads as a mistake.
  const PORT_APPROACH = 150;
  const portFor = (node, tx, ty) => {
    if (!node.ports || !node.ports.length) return null;
    let best = null,
      bd = Infinity;
    for (const p of node.ports) {
      const d = Math.hypot(p.x - tx, p.y - ty);
      if (d < bd) {
        bd = d;
        best = p;
      }
    }
    return {
      end: [best.x, best.y],
      pre: [best.x + best.nx * PORT_APPROACH, best.y + best.ny * PORT_APPROACH],
    };
  };
  const endpointsFor = (a, b) => {
    const pa = portFor(a, b.x, b.y);
    const pb = portFor(b, a.x, a.y);
    return {
      ax: pa ? pa.pre[0] : a.x,
      ay: pa ? pa.pre[1] : a.y,
      bx: pb ? pb.pre[0] : b.x,
      by: pb ? pb.pre[1] : b.y,
      head: pa ? [pa.end] : [],
      tail: pb ? [pb.end] : [],
    };
  };

  // route one leg between two nodes (honouring ports), returning control
  // points or null -- shared by every link builder below
  const legPoints = (a, b, cls, fineCell) => {
    const e = endpointsFor(a, b);
    const o = fineCell ? { ...opts, cell: 45 } : opts;
    const r = planRoute(e.ax, e.ay, e.bx, e.by, cls, o);
    if (!r.ok) return null;
    return [...e.head, ...r.points, ...e.tail];
  };

  // add a link whose route passes THROUGH `via` nodes in order (trunks pick up
  // the settlements they pass; each leg is planned against the terrain, so the
  // detour is honest, not a straight-line kink)
  const addVia = (a, b, via, cls) => {
    const chain = [a, ...via, b];
    const build = (fine) => {
      const pts = [];
      for (let i = 0; i < chain.length - 1; i++) {
        const leg = legPoints(chain[i], chain[i + 1], cls, fine);
        if (!leg) return null;
        for (const p of leg) {
          const t = pts[pts.length - 1];
          if (!t || Math.hypot(t[0] - p[0], t[1] - p[1]) > 1) pts.push(p);
        }
      }
      return pts;
    };
    // ANCHORS: an endpoint node carrying platformZ (a city) pins the profile's
    // end elevation to its platform -- the road meets the gate at plinth
    // height exactly, the S1 carve then grades the approach
    const pOpts = {
      ...opts,
      anchorA: a.platformZ ?? opts.anchorA ?? null,
      anchorB: b.platformZ ?? opts.anchorB ?? null,
    };
    let pts = build(false);
    let profile = pts ? profileRoute(pts, cls, pOpts) : null;
    if (profile && profile.stats.lavaHits > 0) {
      pts = build(true); // one finest-cell retry, as in add()
      profile = pts ? profileRoute(pts, cls, pOpts) : null;
    }
    if (!pts || !profile || profile.stats.lavaHits > 0) {
      dropped.push({ a, b, cls: cls.name, why: !pts ? 'no-route' : 'lava' });
      return null;
    }
    const link = { a, b, cls, points: pts, profile, via };
    links.push(link);
    return link;
  };
  const add = (a, b, cls) => addVia(a, b, [], cls);

  // TRUNKS: minimum spanning tree over the cities (Prim, straight-line cost),
  // each edge routed THROUGH the settlements it passes -- that is what makes a
  // drive pass through small places on the way to a city.
  const CAPTURE = opts.captureDist ?? 900;
  const settlements = nodes.filter((n) => n.kind === 'settlement');
  const served = new Set();
  const mstPairs = [];
  if (cities.length > 1) {
    // ROUTED cost, not straight-line: the crow's nearest pair can be the most
    // expensive to build (a mountain or an ocean between), while a longer
    // pair routes flat. Every pair is estimated ONCE at the coarse lattice
    // ceiling -- cheap, deterministic, and the tree then reflects the ground
    // it will actually be built on. An unreachable pair prices Infinity, so
    // the tree routes around an ocean instead of picking the doomed edge and
    // leaning on the reconnect fallback.
    const est = new Map();
    const pairKey = (a, b) => {
      const i = cities.indexOf(a),
        j = cities.indexOf(b);
      return i < j ? i + ':' + j : j + ':' + i;
    };
    const routedCost = (a, b) => {
      const k = pairKey(a, b);
      if (!est.has(k)) {
        const r = planRoute(a.x, a.y, b.x, b.y, ROAD_CLASSES.highway, {
          ...opts,
          cell: 220,
        });
        est.set(k, r.ok ? r.cost : Infinity);
      }
      return est.get(k);
    };
    const inTree = [cities[0]];
    const rest = cities.slice(1);
    while (rest.length) {
      let bi = 0,
        bj = 0,
        bd = Infinity;
      for (let i = 0; i < inTree.length; i++)
        for (let j = 0; j < rest.length; j++) {
          const d = routedCost(inTree[i], rest[j]);
          if (d < bd) {
            bd = d;
            bi = i;
            bj = j;
          }
        }
      if (!isFinite(bd)) {
        // no remaining city is reachable from the tree at any price: fall back
        // to nearest-by-distance so the drop is honest and reported per edge
        for (let i = 0; i < inTree.length; i++)
          for (let j = 0; j < rest.length; j++) {
            const d = routedCost(inTree[i], rest[j]);
            if (d < bd || !isFinite(bd)) {
              bd = d;
              bi = i;
              bj = j;
            }
          }
      }
      mstPairs.push([inTree[bi], rest[bj]]);
      inTree.push(rest[bj]);
      rest.splice(bj, 1);
    }
    // distance + normalized chainage of a point against a polyline
    const alongPoly = (pts, x, y) => {
      let m = { d: Infinity, u: 0 };
      let acc = 0,
        total = 0;
      for (let i = 0; i < pts.length - 1; i++)
        total += Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]);
      for (let i = 0; i < pts.length - 1; i++) {
        const [x0, y0] = pts[i],
          [x1, y1] = pts[i + 1];
        const dx = x1 - x0,
          dy = y1 - y0;
        const L = Math.hypot(dx, dy) || 1;
        const u = Math.max(0, Math.min(1, ((x - x0) * dx + (y - y0) * dy) / (L * L)));
        const d = Math.hypot(x - (x0 + dx * u), y - (y0 + dy * u));
        if (d < m.d) m = { d, u: (acc + u * L) / (total || 1) };
        acc += L;
      }
      return m;
    };
    for (const [a, b] of mstPairs) {
      // capture against the ROUTED path: plan the edge once, then pick up the
      // settlements the road actually passes -- a chord misses everything the
      // terrain detours toward
      const probePts = legPoints(a, b, ROAD_CLASSES.highway, false);
      const via = probePts
        ? settlements
            .map((s) => ({ s, ...alongPoly(probePts, s.x, s.y) }))
            .filter((q) => q.d < CAPTURE && q.u > 0.02 && q.u < 0.98 && !served.has(q.s))
            .sort((p, q) => p.u - q.u)
            .map((q) => q.s)
        : [];
      let l = addVia(a, b, via, ROAD_CLASSES.highway);
      if (!l && via.length) l = addVia(a, b, [], ROAD_CLASSES.highway); // via leg failed: still join the cities
      if (!l) {
        // RECONNECT: the direct edge is refused (an ocean between) -- try the
        // next-nearest already-linked cities before leaving b stranded
        const linked = new Set(links.flatMap((k) => [k.a, k.b]));
        const alts = cities
          .filter((c) => c !== b && linked.has(c))
          .sort((c, d) => Math.hypot(c.x - b.x, c.y - b.y) - Math.hypot(d.x - b.x, d.y - b.y));
        for (const alt of alts.slice(0, 2))
          if ((l = addVia(alt, b, [], ROAD_CLASSES.highway))) break;
      }
      if (l) for (const s of l.via) served.add(s);
    }
    // redundant links so the map loops: the closest city pairs NOT already
    // trunked, by geometry rather than index arithmetic
    const extra = opts.extraLinks ?? 1;
    const has = (a, b) => links.some((k) => (k.a === a && k.b === b) || (k.a === b && k.b === a));
    const cand = [];
    for (let i = 0; i < cities.length; i++)
      for (let j = i + 1; j < cities.length; j++)
        if (!has(cities[i], cities[j])) {
          const c = routedCost(cities[i], cities[j]);
          if (isFinite(c)) cand.push([cities[i], cities[j], c]);
        }
    cand.sort((p, q) => p[2] - q[2]);
    for (let e = 0; e < Math.min(extra, cand.length); e++)
      addVia(cand[e][0], cand[e][1], [], ROAD_CLASSES.highway);
  }

  // JUNCTIONS: every settlement a trunk did not pick up spurs to the NEAREST
  // POINT ON A TRUNK, not to a distant city centre -- the trunk is right there.
  const junctions = [];
  const trunks = links.filter((l) => l.cls === ROAD_CLASSES.highway);
  const nearestOnTrunks = (x, y) => {
    let best = null;
    for (const l of trunks)
      for (const s of l.profile.samples) {
        const d = Math.hypot(s.x - x, s.y - y);
        if (!best || d < best.d) best = { d, x: s.x, y: s.y, s: s.s, link: l };
      }
    return best;
  };
  const nearest = (n, pool) =>
    pool.reduce(
      (best, c) => {
        const d = Math.hypot(c.x - n.x, c.y - n.y);
        return d < best.d ? { c, d } : best;
      },
      { c: null, d: Infinity },
    ).c;
  for (const s of settlements) {
    if (served.has(s)) continue;
    const j = trunks.length ? nearestOnTrunks(s.x, s.y) : null;
    if (j) {
      const l = add(s, { x: j.x, y: j.y, kind: 'junction' }, ROAD_CLASSES.road);
      if (l) junctions.push({ x: j.x, y: j.y, s: j.s, link: j.link, spur: l });
    } else {
      const c = nearest(s, cities.length ? cities : nodes.filter((n) => n !== s));
      if (c) add(s, c, ROAD_CLASSES.road);
    }
  }
  // lone buildings hang off the nearest settlement or city as a dirt track
  for (const b of nodes.filter((n) => n.kind === 'building')) {
    const pool = nodes.filter((n) => n !== b && n.kind !== 'building');
    const c = nearest(b, pool);
    if (c) add(b, c, ROAD_CLASSES.track);
  }
  return { links, dropped, junctions };
}

/**
 * Scatter plausible nodes across a region: cities on wide, gentle, dry ground;
 * settlements likewise but more numerous; lone buildings anywhere passable.
 * Deterministic from the seed. Sites that fail the terrain test are skipped, so
 * a map with a big ocean simply holds fewer cities.
 */
/**
 * @typedef {Object} SettlementNode
 * @property {number} x
 * @property {number} y
 * @property {string} kind  'city' | 'settlement' | 'building'
 * @property {Array<{x:number,y:number,nx:number,ny:number}>} [ports]
 *   world-space gate ports (cities; the settlement bake dresses these)
 * @property {number} [platformZ]  absolute platform anchor (cities)
 */

/** @returns {SettlementNode[]} */
export function scatterNodes(opts = {}) {
  const seed = (opts.seed ?? 1) >>> 0;
  const R = opts.radius ?? 6000;
  const want = {
    city: opts.cities ?? 3,
    settlement: opts.settlements ?? 5,
    building: opts.buildings ?? 7,
  };
  const minSep = { city: opts.citySep ?? 2600, settlement: 900, building: 400 };
  const out = [];
  const ok = (x, y, kind) => {
    const p = probeTerrain(x, y, ROAD_CLASSES.road);
    if (p.kind !== GROUND.LAND) return false;
    if (kind === 'city' && (p.slope > 0.1 || p.z < WATER_LVL + 8)) return false; // cities want a broad flat
    if (kind === 'settlement' && p.slope > 0.22) return false;
    if (p.slope > 0.45) return false;
    return out.every(
      (o) => Math.hypot(o.x - x, o.y - y) > Math.max(minSep[kind], minSep[o.kind] * 0.6),
    );
  };
  for (const kind of ['city', 'settlement', 'building']) {
    let placed = 0;
    for (let t = 0; t < 900 && placed < want[kind]; t++) {
      const h1 = ihash(t, placed, seed + (kind === 'city' ? 0 : kind === 'settlement' ? 77 : 141));
      const h2 = ihash(placed, t, seed + 909);
      const x = (h1 * 2 - 1) * R,
        y = (h2 * 2 - 1) * R;
      if (!ok(x, y, kind)) continue;
      out.push({ x, y, kind });
      placed++;
    }
  }
  return out;
}
