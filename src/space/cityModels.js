// -------------------------------------------------------------
// CITY BASE -- the graded foundation a CITY sits on.
//
// This is the terrain PREPARED for a city, not the buildings and not a small
// settlement: a raised plinth graded flat at the city level, divided into a GRID
// of raised block PADS (the lots buildings sit on) separated by STREET corridors
// (where the road/highway carves through). Its perimeter is a RETAINING wall with
// a graded earth SKIRT that blends the platform back down into the surrounding
// ground, so -- like the roads -- it reads as part of the surface, terrain that
// has been cut and filled, not a slab dropped on top.
//
// It exposes the structure the next step needs: CITY_PLOTS (block lots, for
// placing buildings) and CITY_STREETS (corridors, for routing roads).
//
// SURFACE-INTEGRATION NOTE: authored on a nominal ground plane (z = 0). On real
// terrain the footprint samples elevAt; the platform grades to a chosen city
// level and the retaining/skirt spans from that level down to the surrounding
// heightfield (cut where the land is high, fill + retain where it drops away).
//
// Same oblique/palette sprite pipeline as the roads; materials come from
// roadPalette (concrete foundation, dark seam/wall EDGE, earthy DIRT skirt).
// -------------------------------------------------------------

import { ROAD_SLOT } from './roadPalette.js';
import { cellEdge, fbm, ss, ihash } from './terrainKernel.js';

/** Graded earth skirt width beyond the retaining wall -- exported because the
 *  settlement bake writes it into the kernel's city carve rows. */
export const CITY_SKIRT_W = 46;

/** Emitted faces of the last-built city base. */
export const cityFaces = [];
/** Block lots for placing buildings: { cx, cy, w, d, z }. */
export let cityPlots = [];
/** Street corridors for routing roads: { x0, y0, x1, y1, w }. */
export let cityStreets = [];
/** Outskirts RING road path (closed loop of points) around the city edge. */
export let cityRing = [];
/** Wall gateways: { x, y, nx, ny, w } -- the city's entry/exit points. */
export let cityGates = [];
/** Approach roads leading from each gate out of the city: [ [x,y], ... ]. */
export let cityApproaches = [];

const clampStep = (s) => Math.max(1, Math.min(5, s));

/** Quad with an explicit normal. */
function face(pts, n, slot, step) {
  cityFaces.push({ p: pts, n, slot, step });
}
/** Flat (up-facing) quad. */
function top(a, b, c, d, slot, step) {
  face([a, b, c, d], [0, 0, 1], slot, step);
}

// ── foundation surface detail, world-aligned, reusing the terrain primitives ──
/** Worn, DARKER concrete of the streets/margins (reads recessed vs the pads):
 *  big expansion-joint slabs + mottle. */
function foundationMat(wx, wy) {
  const crack = 1 - ss(0, 3.5, cellEdge(wx, wy, 48, 3));
  if (crack > 0.55) return [ROAD_SLOT.EDGE, 1];
  const agg = fbm(wx * 0.35, wy * 0.35, 5);
  return [ROAD_SLOT.PAVED, clampStep(2 + Math.round((agg - 0.5) * 1.6))];
}
/** Cleaner, LIGHTER pad-top foundation the buildings stand on. */
function padMat(wx, wy) {
  const crack = 1 - ss(0, 2.4, cellEdge(wx, wy, 62, 9));
  if (crack > 0.75) return [ROAD_SLOT.EDGE, 2];
  const agg = fbm(wx * 0.3, wy * 0.3, 15);
  return [ROAD_SLOT.PAVED, clampStep(4 + Math.round((agg - 0.5) * 1.4))];
}
/** Graded earth skirt at the perimeter. */
function skirtMat(wx, wy) {
  const d = fbm(wx * 0.3, wy * 0.3, 27);
  return [ROAD_SLOT.DIRT, clampStep(2 + Math.round((d - 0.5) * 3))];
}

/** Tessellate a rectangle [x0,x1]x[y0,y1] at height z with a per-tile material
 *  fn, skipping tiles whose centre falls inside any rect in `holes`. */
function tessRect(x0, x1, y0, y1, z, tile, matFn, holes) {
  const nx = Math.max(1, Math.round((x1 - x0) / tile));
  const ny = Math.max(1, Math.round((y1 - y0) / tile));
  const dx = (x1 - x0) / nx,
    dy = (y1 - y0) / ny;
  for (let ix = 0; ix < nx; ix++) {
    for (let iy = 0; iy < ny; iy++) {
      const ax = x0 + ix * dx,
        bx = ax + dx;
      const ay = y0 + iy * dy,
        by = ay + dy;
      const cx = (ax + bx) / 2,
        cy = (ay + by) / 2;
      if (holes && holes.some((h) => cx > h.x0 && cx < h.x1 && cy > h.y0 && cy < h.y1)) continue;
      const m = matFn(cx, cy);
      top([ax, ay, z], [bx, ay, z], [bx, by, z], [ax, by, z], m[0], m[1]);
    }
  }
}

/**
 * Build a city base into cityFaces.
 * @param {object} opts
 *   blocksX/blocksY  grid of city blocks (default 3x3)
 *   blockW/blockD    block lot size (default 340 -- fits the largest building)
 *   streetW          street corridor width (default 110 -- room for the highway)
 *   plinthH          platform height above the surrounding ground (default 26)
 *   padH             block pad height above street level (default 9)
 *   margin           platform edge beyond the outer blocks (default 44)
 */
export function buildCityBase(opts = {}) {
  cityFaces.length = 0;
  cityPlots = [];
  cityStreets = [];
  cityRing = [];
  cityGates = [];
  cityApproaches = [];

  const bx = opts.blocksX ?? 3,
    by = opts.blocksY ?? 3;
  const bw = opts.blockW ?? 340,
    bd = opts.blockD ?? 340;
  const sw = opts.streetW ?? 110;
  const plinthH = opts.plinthH ?? 26;
  const padH = opts.padH ?? 14;
  const margin = opts.margin ?? 210;

  const seed = (opts.seed ?? 1) >>> 0;
  const vary = opts.varyBlocks ?? 0.42; // block-size jitter (+/- fraction)

  // IRREGULAR GRID: per-column widths, per-row depths, varied street gaps -- the
  // uniform grid was what made a city read as a spreadsheet.
  const colW = [],
    rowD = [],
    colS = [],
    rowS = [];
  for (let i = 0; i < bx; i++)
    colW.push(Math.round(bw * (1 + (ihash(i, 7, seed) - 0.5) * 2 * vary)));
  for (let j = 0; j < by; j++)
    rowD.push(Math.round(bd * (1 + (ihash(9, j, seed + 3) - 0.5) * 2 * vary)));
  for (let i = 0; i < bx - 1; i++) colS.push(Math.round(sw * (0.8 + ihash(i, 21, seed) * 0.5)));
  for (let j = 0; j < by - 1; j++) rowS.push(Math.round(sw * (0.8 + ihash(31, j, seed) * 0.5)));

  const innerW = colW.reduce((a, b) => a + b, 0) + colS.reduce((a, b) => a + b, 0);
  const innerD = rowD.reduce((a, b) => a + b, 0) + rowS.reduce((a, b) => a + b, 0);
  const hx = innerW / 2 + margin,
    hy = innerD / 2 + margin;
  const STREET_Z = plinthH; // platform / street level
  const SKIRT_W = CITY_SKIRT_W; // graded earth skirt width beyond the retaining wall

  // block left/top edges (cumulative)
  const colX = [];
  let cxAcc = -innerW / 2;
  for (let i = 0; i < bx; i++) {
    colX.push(cxAcc);
    cxAcc += colW[i] + (colS[i] || 0);
  }
  const rowY = [];
  let cyAcc = -innerD / 2;
  for (let j = 0; j < by; j++) {
    rowY.push(cyAcc);
    cyAcc += rowD[j] + (rowS[j] || 0);
  }

  const blocks = [];
  for (let i = 0; i < bx; i++)
    for (let j = 0; j < by; j++) {
      const x0 = colX[i],
        x1 = colX[i] + colW[i],
        y0 = rowY[j],
        y1 = rowY[j] + rowD[j];
      const padZ = plinthH + padH * (0.55 + ihash(i, j, seed + 11) * 0.9); // varied pad height
      const cx = (x0 + x1) / 2,
        cy = (y0 + y1) / 2;
      blocks.push({ x0, x1, y0, y1, cx, cy, padZ });
      cityPlots.push({ cx, cy, w: colW[i], d: rowD[j], z: padZ });
    }

  // street corridors (record centre lines for road routing)
  for (let i = 0; i < bx - 1; i++) {
    const x = colX[i] + colW[i] + (colS[i] || 0) / 2;
    cityStreets.push({ x0: x, y0: -hy, x1: x, y1: hy, w: colS[i] });
  }
  for (let j = 0; j < by - 1; j++) {
    const y = rowY[j] + rowD[j] + (rowS[j] || 0) / 2;
    cityStreets.push({ x0: -hx, y0: y, x1: hx, y1: y, w: rowS[j] });
  }

  // 1) platform floor at street level (streets + margins); pads are cut out
  tessRect(-hx, hx, -hy, hy, STREET_Z, 24, foundationMat, blocks);

  // 2) block pads: raised tops (each at its own height) + short edge walls
  for (const b of blocks) {
    tessRect(b.x0, b.x1, b.y0, b.y1, b.padZ, 22, padMat, null);
    const wall = (wx, wy, wx2, wy2, n) =>
      face(
        [
          [wx, wy, b.padZ],
          [wx2, wy2, b.padZ],
          [wx2, wy2, STREET_Z],
          [wx, wy, STREET_Z],
        ],
        n,
        ROAD_SLOT.EDGE,
        1,
      );
    wall(b.x0, b.y0, b.x1, b.y0, [0, -1, 0]);
    wall(b.x1, b.y1, b.x0, b.y1, [0, 1, 0]);
    wall(b.x0, b.y1, b.x0, b.y0, [-1, 0, 0]);
    wall(b.x1, b.y0, b.x1, b.y1, [1, 0, 0]);
  }

  // 3) OUTSKIRTS RING ROAD path -- a rounded loop just inside the wall, linking
  //    every street corridor and carrying traffic around to the gates.
  const WALL_H = opts.wallH ?? 36;
  const WALL_T = 14;
  const RING_OFF = 66; // ring centre-line inset from the wall's inner face
  const rx = hx - WALL_T - RING_OFF,
    ry = hy - WALL_T - RING_OFF;
  const RR = Math.min(110, rx * 0.5, ry * 0.5); // corner radius
  for (let k = 0; k < 4; k++) {
    // corner arc, then run to the next corner (rounded rectangle)
    const sx = k === 0 || k === 3 ? -1 : 1,
      sy = k < 2 ? -1 : 1;
    const ccx = sx * (rx - RR),
      ccy = sy * (ry - RR);
    const a0 = k === 0 ? Math.PI : k === 1 ? -Math.PI / 2 : k === 2 ? 0 : Math.PI / 2;
    for (let s = 0; s <= 4; s++) {
      const a = a0 + (Math.PI / 2) * (s / 4);
      cityRing.push([ccx + Math.cos(a) * RR, ccy + Math.sin(a) * RR]);
    }
  }

  // 4) GATES -- the entry and exit points, one per side, each aligned to a
  //    street corridor of the matching kind so the grid genuinely feeds it:
  //    vertical streets feed the north/south walls, horizontal streets feed
  //    east/west. Before this only the +/-y walls opened (both onto ONE
  //    vertical street) and a trunk arriving from the east routed around the
  //    city to reach a north gate. The best corridor per side is the most
  //    central one -- the widest reach into the grid.
  const gateW = opts.gateW ?? 130;
  const vStreets = cityStreets.filter((s) => s.x0 === s.x1);
  const hStreets = cityStreets.filter((s) => s.y0 === s.y1);
  const gx = vStreets.length
    ? vStreets.reduce((b, s) => (Math.abs(s.x0) < Math.abs(b.x0) ? s : b)).x0
    : null;
  const gy = hStreets.length
    ? hStreets.reduce((b, s) => (Math.abs(s.y0) < Math.abs(b.y0) ? s : b)).y0
    : null;
  cityGates = [];
  if (gx !== null) {
    cityGates.push({ x: gx, y: -hy, nx: 0, ny: -1, w: gateW });
    cityGates.push({ x: gx, y: hy, nx: 0, ny: 1, w: gateW });
  }
  if (gy !== null) {
    cityGates.push({ x: -hx, y: gy, nx: -1, ny: 0, w: gateW });
    cityGates.push({ x: hx, y: gy, nx: 1, ny: 0, w: gateW });
  }
  // approach roads: from the ring, out through the gateway, away from the city
  const OUT = SKIRT_W + 260;
  for (const g of cityGates) {
    cityApproaches.push([
      [g.x - g.nx * (RING_OFF + WALL_T + 40), g.y - g.ny * (RING_OFF + WALL_T + 40)],
      [g.x, g.y],
      [g.x + g.nx * OUT, g.y + g.ny * OUT],
    ]);
  }

  // 5) CITY WALL -- a slab around the platform edge, broken at each gateway.
  const wallSlab = (x0, x1, y0, y1) => {
    const z0 = STREET_Z,
      z1 = STREET_Z + WALL_H;
    top([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], ROAD_SLOT.EDGE, 3);
    face(
      [
        [x0, y0, z0],
        [x1, y0, z0],
        [x1, y0, z1],
        [x0, y0, z1],
      ],
      [0, -1, 0],
      ROAD_SLOT.EDGE,
      2,
    );
    face(
      [
        [x0, y1, z0],
        [x0, y1, z1],
        [x1, y1, z1],
        [x1, y1, z0],
      ],
      [0, 1, 0],
      ROAD_SLOT.EDGE,
      1,
    );
    face(
      [
        [x0, y0, z0],
        [x0, y0, z1],
        [x0, y1, z1],
        [x0, y1, z0],
      ],
      [-1, 0, 0],
      ROAD_SLOT.EDGE,
      2,
    );
    face(
      [
        [x1, y0, z0],
        [x1, y1, z0],
        [x1, y1, z1],
        [x1, y0, z1],
      ],
      [1, 0, 0],
      ROAD_SLOT.EDGE,
      1,
    );
  };
  // runs along -y and +y edges, split around the gate openings
  for (const sgn of [-1, 1]) {
    const yIn = sgn < 0 ? -hy : hy - WALL_T,
      yOut = sgn < 0 ? -hy + WALL_T : hy;
    const g = cityGates.find((q) => q.ny === sgn);
    const cuts = g ? [g.x - g.w / 2, g.x + g.w / 2] : [];
    const spans = g
      ? [
          [-hx, cuts[0]],
          [cuts[1], hx],
        ]
      : [[-hx, hx]];
    for (const [a, b] of spans) if (b > a) wallSlab(a, b, yIn, yOut);
  }
  // runs along -x and +x edges, likewise split around their gates
  for (const sgn of [-1, 1]) {
    const xIn = sgn < 0 ? -hx : hx - WALL_T,
      xOut = sgn < 0 ? -hx + WALL_T : hx;
    const g = cityGates.find((q) => q.nx === sgn);
    const cuts = g ? [g.y - g.w / 2, g.y + g.w / 2] : [];
    const spans = g
      ? [
          [-hy + WALL_T, cuts[0]],
          [cuts[1], hy - WALL_T],
        ]
      : [[-hy + WALL_T, hy - WALL_T]];
    for (const [a, b] of spans) if (b > a) wallSlab(xIn, xOut, a, b);
  }

  // 6) GATEWAY over each opening -- flanking towers + a lintel spanning the gap,
  //    so a road passes UNDER the structure on the way in or out. Built in
  //    gate-local ALONG/ACROSS coordinates and mapped per gate axis, so the
  //    same structure stands over an east gate as over a north one.
  for (const g of cityGates) {
    const TOWER_W = 34,
      TOWER_H = WALL_H + 30,
      LINTEL_H = 20;
    const horiz = g.ny !== 0; // wall runs along x; ALONG is x, ACROSS is y
    const alongC = horiz ? g.x : g.y;
    const wallPos = horiz ? g.y : g.x; // outer wall plane on the across axis
    const inPos = wallPos - (horiz ? g.ny : g.nx) * WALL_T;
    const c0 = Math.min(wallPos, inPos),
      c1 = Math.max(wallPos, inPos);
    // map an along/across rect to world x/y
    const pt = (a, c, z) => (horiz ? [a, c, z] : [c, a, z]);
    const nAcross = (sgn) => (horiz ? [0, sgn, 0] : [sgn, 0, 0]);
    const nAlong = (sgn) => (horiz ? [sgn, 0, 0] : [0, sgn, 0]);
    const gwBox = (a0, a1, ca, cb, z0, z1, sideSlotAlong) => {
      top(pt(a0, ca, z1), pt(a1, ca, z1), pt(a1, cb, z1), pt(a0, cb, z1), ROAD_SLOT.PAVED, 3);
      face(
        [pt(a0, ca, z0), pt(a1, ca, z0), pt(a1, ca, z1), pt(a0, ca, z1)],
        nAcross(-1),
        ROAD_SLOT.PAVED,
        2,
      );
      face(
        [pt(a0, cb, z0), pt(a0, cb, z1), pt(a1, cb, z1), pt(a1, cb, z0)],
        nAcross(1),
        ROAD_SLOT.PAVED,
        2,
      );
      face(
        [pt(a0, ca, z0), pt(a0, ca, z1), pt(a0, cb, z1), pt(a0, cb, z0)],
        nAlong(-1),
        sideSlotAlong,
        2,
      );
      face(
        [pt(a1, ca, z0), pt(a1, cb, z0), pt(a1, cb, z1), pt(a1, ca, z1)],
        nAlong(1),
        sideSlotAlong,
        2,
      );
    };
    // towers flank the opening, standing 6u proud of both wall faces
    gwBox(
      alongC - g.w / 2 - TOWER_W,
      alongC - g.w / 2,
      c0 - 6,
      c1 + 6,
      STREET_Z,
      STREET_Z + TOWER_H,
      ROAD_SLOT.EDGE,
    );
    gwBox(
      alongC + g.w / 2,
      alongC + g.w / 2 + TOWER_W,
      c0 - 6,
      c1 + 6,
      STREET_Z,
      STREET_Z + TOWER_H,
      ROAD_SLOT.EDGE,
    );
    // lintel spanning the opening, its underside high enough to drive under
    const lz0 = STREET_Z + WALL_H,
      lz1 = lz0 + LINTEL_H;
    gwBox(alongC - g.w / 2, alongC + g.w / 2, c0, c1, lz0, lz1, ROAD_SLOT.PAVED);
    face(
      [
        pt(alongC - g.w / 2, c0, lz0),
        pt(alongC - g.w / 2, c1, lz0),
        pt(alongC + g.w / 2, c1, lz0),
        pt(alongC + g.w / 2, c0, lz0),
      ],
      [0, 0, -1],
      ROAD_SLOT.EDGE,
      0,
    );
  }

  // 7) perimeter retaining wall (STREET_Z -> ground) + graded earth skirt
  const corners = [
    [-hx, -hy],
    [hx, -hy],
    [hx, hy],
    [-hx, hy],
  ];
  const outN = [
    [0, -1, 0],
    [1, 0, 0],
    [0, 1, 0],
    [-1, 0, 0],
  ];
  for (let e = 0; e < 4; e++) {
    const [ax, ay] = corners[e],
      [bx2, by2] = corners[(e + 1) % 4];
    const n = outN[e];
    // retaining wall face
    face(
      [
        [ax, ay, STREET_Z],
        [bx2, by2, STREET_Z],
        [bx2, by2, 0],
        [ax, ay, 0],
      ],
      n,
      ROAD_SLOT.EDGE,
      0,
    );
    // graded skirt sloping out to the surrounding ground
    const sax = ax + n[0] * SKIRT_W,
      say = ay + n[1] * SKIRT_W;
    const sbx = bx2 + n[0] * SKIRT_W,
      sby = by2 + n[1] * SKIRT_W;
    const mm = skirtMat((ax + sbx) / 2, (ay + sby) / 2);
    face(
      [
        [ax, ay, 0],
        [bx2, by2, 0],
        [sbx, sby, -4],
        [sax, say, -4],
      ],
      [n[0] * 0.3, n[1] * 0.3, 0.95],
      mm[0],
      mm[1],
    );
  }

  return cityFaces;
}

// ── BUILDING PLACEMENT -- the policy that decides what stands on each lot.
// Extracted from the city tuner so the game can consume it; the tuner now
// imports THIS. Nothing here draws: it returns placement data.

import { buildBuilding, structureBBox, buildingFootprint } from './structureModels.js';
import { STRUCTURE_SCHEMES } from './structurePalette.js';

/** Downtown tier tables (tall core -> lower edges). One home, so faction or
 *  biome variants later edit a table, not a tuner. */
export const BUILDING_TIERS = {
  TALL: ['spire', 'cooling', 'crystal', 'tower', 'stack', 'silo', 'reactor'],
  MID: ['ziggurat', 'gate', 'dome', 'ring', 'pod'],
  LOW: ['hangar', 'bunker', 'sawtooth', 'pad'],
};

/**
 * Decide a building for every lot of the LAST-BUILT city base (cityPlots).
 * Deterministic in the seed. ~15% of lots stay open plazas; central lots draw
 * from the tall tier (downtown gradient); each building sits off-centre in its
 * lot. Returns [{ i, type, seed, scheme, x, y, z, sx, sy, sz }] -- position,
 * measured footprint and height included so a consumer (massing proxy, sprite
 * placement) need not rebuild to know the size.
 */
export function placeBuildings(seed = 1, opts = {}) {
  const plazaChance = opts.plazaChance ?? 0.15;
  const tallCut = opts.tallCut ?? 0.6;
  const midCut = opts.midCut ?? 0.3;
  const offCentre = opts.offCentre ?? 0.7;
  const out = [];
  let maxR = 1;
  for (const p of cityPlots) maxR = Math.max(maxR, Math.hypot(p.cx, p.cy));
  cityPlots.forEach((plot, i) => {
    const h1 = ihash(i, 3, seed),
      h2 = ihash(i, 17, seed),
      h3 = ihash(i, 29, seed),
      h4 = ihash(i, 41, seed);
    if (h2 < plazaChance) return; // open plaza -- leave the lot empty
    const central = 1 - Math.hypot(plot.cx, plot.cy) / maxR + (h1 - 0.5) * 0.5;
    const order =
      central > tallCut
        ? [BUILDING_TIERS.TALL, BUILDING_TIERS.MID, BUILDING_TIERS.LOW]
        : central > midCut
          ? [BUILDING_TIERS.MID, BUILDING_TIERS.LOW]
          : [BUILDING_TIERS.LOW];
    // a tier choice that ignores the lot puts a hangar overhanging a small
    // jittered block -- filter to what FITS, stepping down a tier if needed;
    // a lot too small for even the LOW tier stays open ground
    let fit = [];
    for (const tierList of order) {
      fit = tierList.filter((ty) => {
        const fp = buildingFootprint(ty);
        return fp.w <= plot.w && fp.d <= plot.d;
      });
      if (fit.length) break;
    }
    if (!fit.length) return;
    const type = fit[Math.floor(h3 * fit.length) % fit.length];
    const bSeed = (seed + i * 13) >>> 0;
    buildBuilding(type, bSeed);
    const bb = structureBBox();
    if (!bb) return; // pruneFloating ate a bad sculpt -- never place a ghost
    const slackX = Math.max(0, plot.w - bb.sx) / 2,
      slackY = Math.max(0, plot.d - bb.sy) / 2;
    out.push({
      i,
      type,
      seed: bSeed,
      scheme:
        STRUCTURE_SCHEMES[Math.floor(h3 * STRUCTURE_SCHEMES.length) % STRUCTURE_SCHEMES.length],
      x: plot.cx + slackX * (h1 * 2 - 1) * offCentre,
      y: plot.cy + slackY * (h4 * 2 - 1) * offCentre,
      z: plot.z,
      sx: bb.sx,
      sy: bb.sy,
      sz: bb.sz,
    });
  });
  return out;
}

/** World-space bounding box of the current cityFaces. */
export function cityBBox() {
  if (!cityFaces.length) return null;
  let mnx = 1e9,
    mny = 1e9,
    mnz = 1e9,
    mxx = -1e9,
    mxy = -1e9,
    mxz = -1e9;
  for (const f of cityFaces)
    for (const p of f.p) {
      if (p[0] < mnx) mnx = p[0];
      if (p[0] > mxx) mxx = p[0];
      if (p[1] < mny) mny = p[1];
      if (p[1] > mxy) mxy = p[1];
      if (p[2] < mnz) mnz = p[2];
      if (p[2] > mxz) mxz = p[2];
    }
  return { mnx, mny, mnz, mxx, mxy, mxz, sx: mxx - mnx, sy: mxy - mny, sz: mxz - mnz };
}
