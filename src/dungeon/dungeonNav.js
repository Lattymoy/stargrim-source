// Dungeon nav adapter (Dungeon Combat Arc, Phase A) -- the ONE place Stargrim's dungeon
// world meets the ported navmesh pipeline. Everything above this file speaks dungeon
// coordinates ({x, y} on the ground plane, the composite's world units); everything below
// it (navmesh.js) speaks the donor's (x, z) frame. The mapping is world y <-> nav z, made
// here and nowhere else.
//
// THE WALKABILITY LAW (mirrored, never reinvented): the walk view's player collides at
//   walkable(x, y) = inside the world border (8u margin) && hfAt(x, y) < -2
// (bilinear, noise-free -- prototypes/layout-builder.html walkable()). Enemies must obey
// the exact same law, so the nav ground adapter below IS that predicate: a nav cell gets
// a (flat, y=0) floor where the law says floor, and no floor at all where it says wall.
// The blur's gentle wall ramps therefore can never be climbed by an agent the player
// couldn't follow -- the threshold is the ground truth, not a step limit.
//
// Heights are FLAT (0) throughout: dungeon movement is 2D, so vertical detail would be
// dead weight in the bake. The border margin is enforced twice over, belt and braces:
// the ground adapter returns null outside it, AND four thin border-wall colliders ring
// the same inset rect (they also give buildNav its grid bounds, which otherwise come
// from colliders alone).

import {
  buildNav,
  buildCompact,
  buildRegions,
  buildContours,
  buildPolyMesh,
  findPath,
  bakeNavData,
  hydrateBakedNav,
} from './navmesh.js';
import { CELL, makeHfSampler } from './composite.js';

export const WALK_T = -2; // the walk view's floor threshold: hfAt < WALK_T = walkable
export const BORDER = 8; // the walk view's world-border margin (world units)

// The nav agent, in Stargrim world units. cs = one nav cell per composite cell (CELL = 6u):
// the locked corridors run ~16 cells (~96u) wide, so this is generous resolution while
// keeping a full GEN LAYOUT bake in the low seconds. radius = 6u (parity with the surface
// ENEMY_R): one erosion ring at this cs, so enemies keep half a cell off the walls. ch /
// height / maxStep only discretize the (flat) vertical axis and never bind here.
export const NAV_AGENT = { cs: CELL, ch: 0.5, radius: CELL, height: 1, maxStep: 0.4 };

// the four border-wall colliders ringing the walkable inset rect (nav frame: z = world y).
// top 3 over flat-0 ground is far past maxStep, so the ring is solid and its own top is an
// unreachable island the anchored region election culls.
function borderColliders(comp, cs) {
  const x0 = comp.WXMIN + BORDER,
    x1 = comp.WXMAX - BORDER,
    z0 = comp.WYMIN + BORDER,
    z1 = comp.WYMAX - BORDER;
  const t = cs; // one nav cell thick
  return [
    { x0, z0, x1, z1: z0 + t, top: 3 },
    { x0, z0: z1 - t, x1, z1, top: 3 },
    { x0, z0, x1: x0 + t, z1, top: 3 },
    { x0: x1 - t, z0, x1, z1, top: 3 },
  ];
}

// connected components of the combat mask (4-neighbour) with everything Phase B needs:
// per-component member cells + bbox + the anchor cell (nearest bbox centre), plus a
// component-id grid (0 = none, else id) and each component's DOORS -- the connected
// ports whose room-side cell lands in that component (the corridor carve zeroes combat,
// so a door's one-cell inward step falls on room floor). Deterministic: raster scan order.
export function combatComponents(comp) {
  const { combat, GW, GH, WXMIN, WYMIN, doors } = comp;
  const grid = new Int16Array(GW * GH);
  const comps = [];
  const qx = new Int32Array(GW * GH),
    qy = new Int32Array(GW * GH);
  for (let sy = 0; sy < GH; sy++)
    for (let sx = 0; sx < GW; sx++) {
      const si = sy * GW + sx;
      if (!combat[si] || grid[si]) continue;
      const id = comps.length + 1;
      let head = 0,
        tail = 0;
      qx[tail] = sx;
      qy[tail] = sy;
      tail++;
      grid[si] = id;
      let bx0 = sx,
        bx1 = sx,
        by0 = sy,
        by1 = sy;
      const mem = [];
      while (head < tail) {
        const cx = qx[head],
          cy = qy[head];
        head++;
        mem.push(cx, cy);
        if (cx < bx0) bx0 = cx;
        if (cx > bx1) bx1 = cx;
        if (cy < by0) by0 = cy;
        if (cy > by1) by1 = cy;
        const N = [
          [1, 0],
          [-1, 0],
          [0, 1],
          [0, -1],
        ];
        for (const [dx, dy] of N) {
          const nx = cx + dx,
            ny = cy + dy;
          if (nx < 0 || ny < 0 || nx >= GW || ny >= GH) continue;
          const ni = ny * GW + nx;
          if (!combat[ni] || grid[ni]) continue;
          grid[ni] = id;
          qx[tail] = nx;
          qy[tail] = ny;
          tail++;
        }
      }
      // the member nearest the bbox centre (a concave room's centroid can sit on rock;
      // a member cell is floor by construction -- combat is only ever painted with floor)
      const mx = (bx0 + bx1) / 2,
        my = (by0 + by1) / 2;
      let best = 0,
        bestD = Infinity;
      for (let i = 0; i < mem.length; i += 2) {
        const d = (mem[i] - mx) * (mem[i] - mx) + (mem[i + 1] - my) * (mem[i + 1] - my);
        if (d < bestD) {
          bestD = d;
          best = i;
        }
      }
      comps.push({
        id,
        members: mem, // flat [gx, gy, ...] pairs
        bbox: { x0: bx0, y0: by0, x1: bx1, y1: by1 },
        anchor: {
          x: WXMIN + (mem[best] + 0.5) * CELL,
          y: WYMIN + (mem[best + 1] + 0.5) * CELL,
        },
        doors: [],
      });
    }
  // door -> component: the connector carve is a BOX with half-width w/2 on both axes, so
  // it reaches w/2 world units BACKWARD into the room, zeroing combat behind the door
  // (traced 2026-07-12: a 96u-wide door strips 8 rows of combat inside the room). Probe
  // inward along the door's inward normal starting past that carve depth; the first
  // component cell wins. No hit within the ray = no mapping (honestly doorless).
  // A FAN, NOT A RAY. This probed inward on the door's centre line alone and gave up after
  // eight cells; where the carve ran deeper, or where the room's organic edge put rock on
  // that one line, the door mapped to NOTHING and the component was recorded doorless. A
  // zone then sealed with one gate or none while its floor ran out into the next room --
  // measured by flooding: 32 of 52 zones escapable. The probe now sweeps the door's whole
  // width at several lateral offsets and reaches twice as far, and takes the component seen
  // by the most probes so a graze past a corner cannot outvote the room the door serves.
  for (const d of doors || []) {
    const carve = d.w / 2;
    const lx = -d.dy,
      ly = d.dx;
    const votes = new Map();
    for (const frac of [0, -0.3, 0.3, -0.45, 0.45]) {
      const ox = d.x + lx * d.w * frac,
        oy = d.y + ly * d.w * frac;
      for (let step = carve + CELL / 2; step <= carve + 16 * CELL; step += CELL) {
        const ix = Math.floor((ox - d.dx * step - WXMIN) / CELL),
          iy = Math.floor((oy - d.dy * step - WYMIN) / CELL);
        if (ix < 0 || iy < 0 || ix >= GW || iy >= GH) break;
        const hit = grid[iy * GW + ix];
        if (hit) {
          votes.set(hit, (votes.get(hit) || 0) + 1);
          break;
        }
      }
    }
    let best = 0,
      bestN = 0;
    for (const [id, n2] of votes) if (n2 > bestN) ((bestN = n2), (best = id));
    if (best) comps[best - 1].doors.push(d);
  }
  return { grid, comps };
}

// the Phase A surface, unchanged in behaviour (outputs pinned by the suite): one anchor
// per combat component. Delegates to combatComponents.
export function combatAnchors(comp) {
  return combatComponents(comp).comps.map((c) => c.anchor);
}

// the full fresh pipeline: composite -> chf (queryable navmesh). entrance = the player
// start in world {x, y}; anchors = entrance + every combat component. Runs at BAKE (or in
// tests) -- the walk view hydrates instead (hydrateDungeonNav).
export function buildDungeonNav(comp, entrance, opts = {}) {
  const agent = { ...NAV_AGENT, ...(opts.agent || {}) };
  const hfAt = makeHfSampler(comp);
  const x0 = comp.WXMIN + BORDER,
    x1 = comp.WXMAX - BORDER,
    z0 = comp.WYMIN + BORDER,
    z1 = comp.WYMAX - BORDER;
  const ground = {
    min: 0,
    // nav z is world y. Outside the border inset, or at/above the threshold: no floor.
    at: (wx, wz) => (wx < x0 || wx > x1 || wz < z0 || wz > z1 || hfAt(wx, wz) >= WALK_T ? null : 0),
  };
  const cols = borderColliders(comp, agent.cs);
  const nav = buildNav(cols, agent, [], ground);
  const chf = buildCompact(nav);
  const anchors = [{ x: entrance.x, z: entrance.y }].concat(
    combatAnchors(comp).map((a) => ({ x: a.x, z: a.y })),
  );
  buildRegions(chf, { anchors });
  buildContours(chf);
  buildPolyMesh(chf, opts.maxLattice ? { maxLattice: opts.maxLattice } : {});
  // no detail-height stage: heights are flat by design, and the bake never serialises them
  // (buildPolyMeshDetail / polyHeight existed for it and were removed 2026-07-19, unused)
  return chf;
}

// BAKE-time: the serialisable nav block the composite ships (the precompute pattern --
// the walk view / runtime hydrate in milliseconds instead of re-running the pipeline).
export function bakeDungeonNav(comp, entrance, opts = {}) {
  return bakeNavData(buildDungeonNav(comp, entrance, opts));
}

// load-time: nav block -> queryable chf. No colliders needed (heights are flat; the
// debug-height lazy snap has nothing to do in 2D).
export function hydrateDungeonNav(navBlock) {
  return hydrateBakedNav(navBlock, []);
}

// path query in dungeon coordinates: {x, y} -> [{x, y}, ...] | null.
export function findDungeonPath(chf, a, b) {
  const p = findPath(chf, [a.x, 0.5, a.y], [b.x, 0.5, b.y]);
  return p ? p.map((q) => ({ x: q[0], y: q[2] })) : null;
}

// the enemy-shared walkable: walkmask on a hydrated chf, spans on a fresh one. This is
// what Phase B's spawn placement and enemy movement will query -- one law, one place.
export function dungeonNavWalkable(chf, x, y) {
  const ix = Math.floor((x - chf.xmin) / chf.cs),
    iz = Math.floor((y - chf.zmin) / chf.cs);
  if (ix < 0 || iz < 0 || ix >= chf.nx || iz >= chf.nz) return false;
  const i = ix + iz * chf.nx;
  if (chf.walkmask) return (chf.walkmask[i >> 3] & (1 << (i & 7))) !== 0;
  for (const s of chf.spans[i]) if (s.walkable && s.reg) return true;
  return false;
}

// the navmesh polys as world-space rings [{x, y}...][] -- the prototype's NAV overlay and
// the tests' geometry checks both read this instead of poking chf internals.
export function navPolysWorld(chf) {
  const { cs, xmin, zmin } = chf,
    out = [];
  for (const p of chf.mesh.polys)
    out.push(
      p.verts.map((gi) => {
        const v = chf.mesh.verts[gi];
        return { x: xmin + v.x * cs, y: zmin + v.z * cs };
      }),
    );
  return out;
}
