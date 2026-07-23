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

import { elevAt, WATER_LVL, ihash } from './terrainKernel.js';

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
  if (z >= WATER_LVL) return { z, slope, kind: GROUND.LAND, depth: 0 };
  // under water: is there a far bank within a bridgeable span?
  const step = Math.max(24, cls.bridgeSpan / 12);
  let bridgeable = false;
  for (const [dx, dy] of [
    [1, 0],
    [0, 1],
    [0.7071, 0.7071],
    [0.7071, -0.7071],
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
  return { ok: true, points: simplify(raw, CS * 0.55), cells: raw.length };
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

  // ground + water beneath
  const water = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    const p = probeTerrain(pts[i].x, pts[i].y, cls);
    pts[i].groundZ = p.z;
    pts[i].kindGround = p.kind;
    if (p.kind === GROUND.RIVER || p.kind === GROUND.OCEAN) water[i] = 1;
  }

  // 1) start from ground, but never below a water surface + clearance
  const z = new Float64Array(n);
  for (let i = 0; i < n; i++) z[i] = water[i] ? WATER_LVL + CLEARANCE : pts[i].groundZ;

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
  for (let i = 1; i < n; i++) env[i] = Math.max(env[i], env[i - 1] - maxStep);
  for (let i = n - 2; i >= 0; i--) env[i] = Math.max(env[i], env[i + 1] - maxStep);
  for (let i = 0; i < n; i++) z[i] = Math.max(z[i], env[i]);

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
    for (let i = 0; i < n; i++) if (z[i] < env[i]) z[i] = env[i];
    if (!moved) break;
  }

  // 5) classify every sample: what the ground has to do
  const halfW = (cls.width / 2) * cls.corridor;
  const samples = pts.map((p, i) => {
    const cut = Math.max(0, p.groundZ - z[i]);
    const fill = Math.max(0, z[i] - p.groundZ);
    let kind = 'grade';
    if (water[i]) kind = 'bridge';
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
export function carveHeight(sample, dist, naturalZ) {
  if (dist <= sample.corridor) return sample.roadZ;
  const t = Math.min(1, (dist - sample.corridor) / sample.skirt);
  const e = t * t * (3 - 2 * t); // smoothstep out to untouched ground
  return sample.roadZ + (naturalZ - sample.roadZ) * e;
}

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
  const add = (a, b, cls) => {
    const r = planRoute(a.x, a.y, b.x, b.y, cls, opts);
    if (!r.ok) {
      dropped.push({ a, b, cls: cls.name });
      return null;
    }
    const profile = profileRoute(r.points, cls, opts);
    const link = { a, b, cls, points: r.points, profile };
    links.push(link);
    return link;
  };

  // trunk: minimum spanning tree over the cities (Prim, on straight-line cost)
  if (cities.length > 1) {
    const inTree = [cities[0]];
    const rest = cities.slice(1);
    while (rest.length) {
      let bi = 0,
        bj = 0,
        bd = Infinity;
      for (let i = 0; i < inTree.length; i++)
        for (let j = 0; j < rest.length; j++) {
          const d = Math.hypot(inTree[i].x - rest[j].x, inTree[i].y - rest[j].y);
          if (d < bd) {
            bd = d;
            bi = i;
            bj = j;
          }
        }
      add(inTree[bi], rest[bj], ROAD_CLASSES.highway);
      inTree.push(rest[bj]);
      rest.splice(bj, 1);
    }
    // a couple of redundant links so the network loops
    const extra = opts.extraLinks ?? 1;
    for (let e = 0; e < extra && cities.length > 2; e++) {
      const a = cities[e % cities.length],
        b = cities[(e + 2) % cities.length];
      if (a !== b) add(a, b, ROAD_CLASSES.highway);
    }
  }

  // settlements join the nearest city; lone buildings hang off the nearest node
  const nearest = (n, pool) =>
    pool.reduce(
      (best, c) => {
        const d = Math.hypot(c.x - n.x, c.y - n.y);
        return d < best.d ? { c, d } : best;
      },
      { c: null, d: Infinity },
    ).c;
  for (const s of nodes.filter((n) => n.kind === 'settlement')) {
    const c = nearest(s, cities.length ? cities : nodes.filter((n) => n !== s));
    if (c) add(s, c, ROAD_CLASSES.road);
  }
  for (const b of nodes.filter((n) => n.kind === 'building')) {
    const pool = nodes.filter((n) => n !== b && n.kind !== 'building');
    const c = nearest(b, pool);
    if (c) add(b, c, ROAD_CLASSES.track);
  }
  return { links, dropped };
}

/**
 * Scatter plausible nodes across a region: cities on wide, gentle, dry ground;
 * settlements likewise but more numerous; lone buildings anywhere passable.
 * Deterministic from the seed. Sites that fail the terrain test are skipped, so
 * a map with a big ocean simply holds fewer cities.
 */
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
