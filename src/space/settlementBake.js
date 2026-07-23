// ── SETTLEMENT BAKE (Settlement Arc integration, S2) ─────────────────────────
//
// The PURE half of the per-surface settlement pipeline: one function that
// scatters nodes, dresses each city site with its gates (ports), platform
// anchor and carve rect, builds the road network, and flattens the kernel's
// carve arrays. The worker (settlementBakeWorker.js) is a thin shim over this;
// the sync fallback and the gate suite call it directly -- one body, three
// callers, no drift.
//
// DETERMINISM: everything derives from (seed, amounts). The bake probes
// UNCARVED ground -- setSurfaceCarve(null) first -- so a re-bake on re-entry
// reads the same terrain the first bake did.

import { configure, setSurfaceCarve, elevAt } from './terrainKernel.js';
import { scatterNodes, buildNetwork } from './roadNetwork.js';
import { buildCityBase, cityGates, cityPlots, placeBuildings, CITY_SKIRT_W } from './cityModels.js';

/** Per-city plinth height above local ground (buildCityBase's default). */
export const CITY_PLINTH_H = 26;

/**
 * Bake a surface's settlement layout.
 * Returns {
 *   seed, nodes, cities: [{x,y,seed,hx,hy,platformZ}],
 *   links: [{cls, points, via, samples}], junctions, droppedCount,
 *   carve: { roads: Float32Array (stride 5), cities: Float32Array (stride 6) }
 * }
 * The links keep their profile SAMPLES (x, y, roadZ, kind) -- the render
 * module (S3) builds ribbons from them; the carve arrays are the kernel's.
 */
export function bakeSettlementLayout(seed, amounts, opts = {}) {
  configure(amounts);
  setSurfaceCarve(null);
  const nodes = scatterNodes({
    seed: seed >>> 0,
    radius: opts.radius ?? 9000,
    cities: opts.cities ?? 3,
    settlements: opts.settlements ?? 6,
    buildings: opts.buildings ?? 8,
  });

  // dress each city: run its base layout for the REAL gate positions and
  // platform extents (the grid is seed-varied, so nothing here is a guess),
  // translate the gates into world-space ports, and anchor the platform to
  // the local uncarved ground + plinth
  const cities = [];
  const buildings = [];
  for (const n of nodes) {
    if (n.kind !== 'city') continue;
    const citySeed = (seed ^ ((n.x | 0) * 73856093) ^ ((n.y | 0) * 19349663)) >>> 0;
    buildCityBase({ seed: citySeed });
    let hx = 0,
      hy = 0;
    for (const g of cityGates) {
      if (g.nx !== 0) hx = Math.max(hx, Math.abs(g.x));
      else hy = Math.max(hy, Math.abs(g.y));
    }
    const groundZ = elevAt(n.x, n.y);
    const platformZ = groundZ + CITY_PLINTH_H;
    n.ports = cityGates.map((g) => ({ x: n.x + g.x, y: n.y + g.y, nx: g.nx, ny: g.ny }));
    n.platformZ = platformZ;
    // PAD RELIEF: each block pad is a small raised rect above street level.
    // Pads carve rows go BEFORE their parent platform row -- carveAt's city
    // loop is first-hit-wins, so a pad wins inside its own rect and the
    // platform covers the streets between.
    const pads = cityPlots.map((pl) => ({
      x: n.x + pl.cx,
      y: n.y + pl.cy,
      hx: pl.w / 2,
      hy: pl.d / 2,
      z: groundZ + pl.z,
    }));
    // BUILDINGS (S4, per-instance sprite path): the placement policy runs on
    // the city's own seed-varied base; entries translate to world space, and
    // z anchors to the pad the lot stands on.
    for (const e of placeBuildings(citySeed)) {
      buildings.push({
        x: n.x + e.x,
        y: n.y + e.y,
        z: groundZ + e.z,
        type: e.type,
        seed: e.seed,
        scheme: e.scheme,
        sx: e.sx,
        sy: e.sy,
        sz: e.sz,
        city: cities.length,
      });
    }
    cities.push({ x: n.x, y: n.y, seed: citySeed, hx, hy, platformZ, pads });
  }

  const net = buildNetwork(nodes, opts.net ?? {});

  // flatten the kernel carve: every profile sample is a road carve row; every
  // city platform is a rect row
  let total = 0;
  for (const l of net.links) total += l.profile.samples.length;
  const roads = new Float32Array(total * 6);
  let w = 0;
  for (const l of net.links)
    for (const sm of l.profile.samples) {
      roads[w++] = sm.x;
      roads[w++] = sm.y;
      roads[w++] = sm.roadZ;
      roads[w++] = l.cls.width / 2; // the paved driving band
      roads[w++] = sm.corridor;
      roads[w++] = sm.skirt;
    }
  const PAD_SKIRT = 4; // a pad's short edge wall, blended tight
  let rowCount = 0;
  for (const c of cities) rowCount += c.pads.length + 1;
  const cityRows = new Float32Array(rowCount * 6);
  let cw = 0;
  for (const c of cities) {
    for (const pd of c.pads) {
      cityRows[cw++] = pd.x;
      cityRows[cw++] = pd.y;
      cityRows[cw++] = pd.hx;
      cityRows[cw++] = pd.hy;
      cityRows[cw++] = pd.z;
      cityRows[cw++] = PAD_SKIRT;
    }
    cityRows[cw++] = c.x;
    cityRows[cw++] = c.y;
    cityRows[cw++] = c.hx;
    cityRows[cw++] = c.hy;
    cityRows[cw++] = c.platformZ;
    cityRows[cw++] = CITY_SKIRT_W;
  }

  return {
    seed: seed >>> 0,
    nodes,
    cities,
    links: net.links.map((l) => ({
      cls: l.cls.name,
      width: l.cls.width,
      points: l.points,
      via: l.via.length,
      // the truth about the ends, so no consumer ever infers it by proximity:
      // a city endpoint carries its platform anchor, everything else null
      anchorA: l.a.platformZ ?? null,
      anchorB: l.b.platformZ ?? null,
      samples: l.profile.samples.map((sm) => ({
        x: sm.x,
        y: sm.y,
        roadZ: sm.roadZ,
        kind: sm.kind,
      })),
    })),
    buildings,
    junctions: net.junctions.map((j) => ({ x: j.x, y: j.y })),
    droppedCount: net.dropped.length,
    carve: { roads, cities: cityRows },
  };
}
