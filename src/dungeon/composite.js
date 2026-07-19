// Dungeon composite bake -- the single source of truth for turning a placed layout
// (room instances + port connectors) into the baked cavern the walk view and, later,
// the runtime interior scene consume. Extracted VERBATIM from
// prototypes/layout-builder.html's bake() + portWorld() (Dungeon Combat Arc, Phase A)
// so the prototype, the headless tests, and the nav pipeline all share one
// implementation instead of drifting copies. Extraction is checksum-verified against
// the original math in test-harness/tests/dungeon-nav.test.mjs (the oracle fixture).
//
// The composite format (what everything downstream eats):
//   cells  : Float32Array GW*GH -- the paint mask (FLOOR where floor was painted /
//            carved, ROCK elsewhere), pre-blur raw.
//   combat : Uint8Array GW*GH -- 1 on arena/boss floor (the seal-zone mask);
//            corridors are gates, never seal-zones.
//   hf     : Float32Array GW*GH -- cells after the locked 2-pass 3x3 box blur +
//            the per-type wall steepen, clamped [FLOOR, ROCK]. THE ground truth:
//            walkability everywhere in Stargrim dungeons is `hfAt < WALK_T`.
//   doors  : each connected port as {x, y, dx, dy, w} (world coords).
//   openings: the UNCONNECTED ports carved out to the world bound -- the dungeon's
//            entrance (nearest the spawn room) and exit (farthest), as
//            {x, y, dx, dy, w, kind}. Carved before the blur, so they are real
//            geometry: nav, walkability and the seal logic all see them.
//   bounds : WXMIN/WXMAX/WYMIN/WYMAX (world), GW/GH (grid), all on CELL spacing.

// Locked constants (pinned to the locked cavern renderer + the seam numbers in the
// Dungeon Assembler Arc). CELL is the world units per composite grid cell; ROCK and
// the shared FLOOR (-13, prototypes/dungeonModules.js) bracket the heightfield.
export const CELL = 6;
export const ROCK = 7;
export const MARGIN = 120; // world-unit apron around the layout's AABB
export const STUB = 48; // connector stub length out of each port along its normal

// a port's world position + outward normal + width, from its owning instance.
// Verbatim from the layout builder.
export function portWorld(inst, p) {
  const gw = inst.block.gw,
    gh = inst.block.gh,
    wl = inst.x - (gw * CELL) / 2,
    wt = inst.y - (gh * CELL) / 2;
  if (p.edge === 'T') return { x: wl + p.pos * CELL, y: wt, dir: [0, -1], w: p.width };
  if (p.edge === 'B') return { x: wl + p.pos * CELL, y: wt + gh * CELL, dir: [0, 1], w: p.width };
  if (p.edge === 'L') return { x: wl, y: wt + p.pos * CELL, dir: [-1, 0], w: p.width };
  return { x: wl + gw * CELL, y: wt + p.pos * CELL, dir: [1, 0], w: p.width };
}

// bake a layout into the composite. instances: [{x, y, block}] (block = the library
// format {type, gw, gh, cells (0/1 mask), ports[]}); connectors: [{ai, ap, bi, bp}]
// (instance index + port index pairs); floor: the painted floor depth (the shared
// FLOOR const from dungeonModules -- passed in so this module stays dependency-free);
// building: STATION biome (rectangular compartments + sheer walls) vs cave.
export function bakeComposite(instances, connectors, floor, building) {
  let minx = 1e9,
    maxx = -1e9,
    miny = 1e9,
    maxy = -1e9;
  for (const inst of instances) {
    const gw = inst.block.gw,
      gh = inst.block.gh;
    minx = Math.min(minx, inst.x - (gw * CELL) / 2);
    maxx = Math.max(maxx, inst.x + (gw * CELL) / 2);
    miny = Math.min(miny, inst.y - (gh * CELL) / 2);
    maxy = Math.max(maxy, inst.y + (gh * CELL) / 2);
  }
  const WXMIN = minx - MARGIN,
    WYMIN = miny - MARGIN,
    WXMAX = maxx + MARGIN,
    WYMAX = maxy + MARGIN;
  const GW = Math.round((WXMAX - WXMIN) / CELL),
    GH = Math.round((WYMAX - WYMIN) / CELL);
  const cells = new Float32Array(GW * GH).fill(ROCK);
  const combat = new Uint8Array(GW * GH);
  for (const inst of instances) {
    const b = inst.block,
      gw = b.gw,
      gh = b.gh;
    const bgx = Math.round((inst.x - (gw * CELL) / 2 - WXMIN) / CELL),
      bgy = Math.round((inst.y - (gh * CELL) / 2 - WYMIN) / CELL);
    const cb = b.type !== 'junction' ? 1 : 0;
    for (let r = 0; r < gh; r++)
      for (let c = 0; c < gw; c++)
        // buildings: rectangular compartments (fill the whole footprint -> straight,
        // axis-aligned walls, no outward angles). caves: the organic mask.
        if (building || b.cells[r * gw + c]) {
          const gx = bgx + c,
            gy = bgy + r;
          if (gx >= 0 && gx < GW && gy >= 0 && gy < GH) {
            cells[gy * GW + gx] = floor;
            combat[gy * GW + gx] = cb;
          }
        }
  }
  function seg(x1, y1, x2, y2, w) {
    const hw = w / 2;
    const gxa = Math.floor((Math.min(x1, x2) - hw - WXMIN) / CELL),
      gxb = Math.ceil((Math.max(x1, x2) + hw - WXMIN) / CELL),
      gya = Math.floor((Math.min(y1, y2) - hw - WYMIN) / CELL),
      gyb = Math.ceil((Math.max(y1, y2) + hw - WYMIN) / CELL);
    for (let gy = gya; gy <= gyb; gy++)
      for (let gx = gxa; gx <= gxb; gx++)
        if (gx >= 0 && gx < GW && gy >= 0 && gy < GH) {
          cells[gy * GW + gx] = floor;
          combat[gy * GW + gx] = 0; // corridors are gates, never seal-zones
        }
  }
  for (const con of connectors) {
    const A = portWorld(instances[con.ai], instances[con.ai].block.ports[con.ap]);
    const B = portWorld(instances[con.bi], instances[con.bi].block.ports[con.bp]);
    const ao = { x: A.x + A.dir[0] * STUB, y: A.y + A.dir[1] * STUB };
    const bo = { x: B.x + B.dir[0] * STUB, y: B.y + B.dir[1] * STUB };
    const w = Math.min(A.w, B.w) * CELL;
    seg(A.x, A.y, ao.x, ao.y, w);
    seg(ao.x, ao.y, bo.x, ao.y, w);
    seg(bo.x, ao.y, bo.x, bo.y, w);
    seg(bo.x, bo.y, B.x, B.y, w);
  }
  // ── ENTRANCE AND EXIT: the layout's openings to the outside ──────────────────────
  // A port with no connector is not a doorway. Nothing carves it, so it stays solid rock
  // and the dungeon has no relationship at all with the world outside it -- there is no
  // datum anywhere in the bake meaning "here is where this place meets the sky". Mac wants
  // entrances and exits to be visible openings with light coming in, so they have to exist
  // as GEOMETRY first: carving them here, before the blur, puts them in the heightfield and
  // therefore in nav, in walkability, in the component flood and in the seal logic for
  // free, instead of being painted over a wall that is still solid underneath.
  //
  // WHICH PORTS. Every unconnected port is a candidate. The one nearest the SPAWN room --
  // instances[0], where the walk view puts the player -- is the ENTRANCE; the one farthest
  // from it is the EXIT. Deterministic: candidates are visited in instance order then port
  // order, and ties keep the first seen, so the same layout always yields the same pair.
  // Only those two are carved: every unconnected port would swiss-cheese the walls.
  const usedPorts = new Set();
  for (const con of connectors) {
    usedPorts.add(con.ai + ':' + con.ap);
    usedPorts.add(con.bi + ':' + con.bp);
  }
  const freePorts = [];
  for (let i = 0; i < instances.length; i++) {
    const ps = instances[i].block.ports || [];
    for (let pi = 0; pi < ps.length; pi++) {
      if (usedPorts.has(i + ':' + pi)) continue;
      freePorts.push(portWorld(instances[i], ps[pi]));
    }
  }
  const openings = [];
  if (freePorts.length && instances.length) {
    const s = instances[0];
    const d2 = (P) => (P.x - s.x) * (P.x - s.x) + (P.y - s.y) * (P.y - s.y);
    let near = freePorts[0],
      far = freePorts[0];
    for (const P of freePorts) {
      if (d2(P) < d2(near)) near = P;
      if (d2(P) > d2(far)) far = P;
    }
    const mouth = (P, kind) => ({
      x: P.x,
      y: P.y,
      dx: P.dir[0],
      dy: P.dir[1],
      w: P.w * CELL,
      kind,
    });
    openings.push(mouth(near, 'entrance'));
    if (far !== near) openings.push(mouth(far, 'exit'));
    // the carve: straight out along the port's own normal, to the world bound and one cell
    // past it, so the mouth genuinely leaves the map rather than dead-ending in the apron.
    // seg clamps to the grid, and it zeroes `combat` as it goes -- a mouth is a corridor,
    // never a seal-zone, so an encounter can never roll inside one.
    for (const P of openings.map((o) => o)) {
      const ex = P.dx < 0 ? WXMIN - CELL : P.dx > 0 ? WXMAX + CELL : P.x;
      const ey = P.dy < 0 ? WYMIN - CELL : P.dy > 0 ? WYMAX + CELL : P.y;
      seg(P.x, P.y, ex, ey, P.w);
    }
  }
  // door list: each connected port is an opening (entrance / doorway)
  const doors = [];
  for (const con of connectors) {
    const A = portWorld(instances[con.ai], instances[con.ai].block.ports[con.ap]);
    const B = portWorld(instances[con.bi], instances[con.bi].block.ports[con.bp]);
    doors.push({ x: A.x, y: A.y, dx: A.dir[0], dy: A.dir[1], w: A.w * CELL });
    doors.push({ x: B.x, y: B.y, dx: B.dir[0], dy: B.dir[1], w: B.w * CELL });
  }
  // blur -> heightfield, then steepen the wall profile by dungeon type:
  // caves keep rounded walls (a little steeper); buildings get sheer vertical walls.
  let hf = cells.slice();
  let tmp = new Float32Array(GW * GH);
  for (let pass = 0; pass < 2; pass++) {
    for (let gy = 0; gy < GH; gy++)
      for (let gx = 0; gx < GW; gx++) {
        let s = 0,
          n = 0;
        for (let dy = -1; dy <= 1; dy++) {
          const y = gy + dy;
          if (y < 0 || y >= GH) continue;
          for (let dx = -1; dx <= 1; dx++) {
            const x = gx + dx;
            if (x < 0 || x >= GW) continue;
            s += hf[y * GW + x];
            n++;
          }
        }
        tmp[gy * GW + gx] = s / n;
      }
    const t = hf;
    hf = tmp;
    tmp = t;
  }
  // steepen around the floor/rock midpoint: k>1 sharpens the wall face.
  const k = building ? 6.5 : 1.3;
  const C = (floor + ROCK) / 2;
  for (let i = 0; i < GW * GH; i++) {
    let v = C + (hf[i] - C) * k;
    if (v < floor) v = floor;
    else if (v > ROCK) v = ROCK;
    hf[i] = v;
  }
  return { cells, combat, hf, doors, openings, WXMIN, WXMAX, WYMIN, WYMAX, GW, GH };
}

// bilinear heightfield sampler over a composite -- the walk view's hfAt, verbatim.
// Out of bounds reads ROCK. This (noise-free) sample is the MOVEMENT truth; the
// render-only elev() noise never affects walkability.
export function makeHfSampler(comp) {
  const { hf, WXMIN, WYMIN, GW, GH } = comp;
  return function hfAt(wx, wy) {
    const fx = (wx - WXMIN) / CELL,
      fy = (wy - WYMIN) / CELL;
    if (fx < 0 || fx >= GW - 1 || fy < 0 || fy >= GH - 1) return ROCK;
    const gx = fx | 0,
      gy = fy | 0,
      tx = fx - gx,
      ty = fy - gy;
    const a = hf[gy * GW + gx],
      b = hf[gy * GW + gx + 1],
      c = hf[(gy + 1) * GW + gx],
      d = hf[(gy + 1) * GW + gx + 1];
    return (a * (1 - tx) + b * tx) * (1 - ty) + (c * (1 - tx) + d * tx) * ty;
  };
}
