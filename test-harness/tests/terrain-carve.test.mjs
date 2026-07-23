// TERRAIN CARVE (Settlement Arc integration, S1). The kernel is the ONE choke
// point where settlement ground reshaping happens -- elevAt and roverGroundH
// must carve identically or the terrain cache's gh == wz identity splits
// off-ice, and every consumer (live raster, cache bake, both workers) must
// inherit the same ground. These are the laws of that choke point.
import { readFileSync } from 'node:fs';
import { harness, stripCode, allOf } from '../lib/harness.mjs';
import {
  configure,
  elevAt,
  roverGroundH,
  setSurfaceCarve,
  getSurfaceCarve,
  carveHeight,
  carveMatAt,
  SETTLE_MAT,
} from '../../src/space/terrainKernel.js';
import { bakeChunk } from '../../src/space/terrainCache.js';
import { rasterTerrain } from '../../src/space/terrainKernel.js';
import * as cacheMod from '../../src/space/terrainCache.js';

const t = harness('terrain-carve');
const BARREN = { craterAmt: 0, barrenAmt: 1, iceAmt: 0, lavaAmt: 0, tempAmt: 0 };
configure(BARREN);
setSurfaceCarve(null);

const probeGrid = [];
for (let x = -900; x <= 900; x += 180)
  for (let y = -900; y <= 900; y += 180) probeGrid.push([x, y, elevAt(x, y)]);

t.ok('no carve is a strict no-op -- the golden path reads untouched ground', () => {
  setSurfaceCarve({ roads: new Float32Array(0), cities: null });
  const same = allOf(probeGrid, ([x, y, z]) => elevAt(x, y) === z);
  setSurfaceCarve(null);
  return same;
});

// one road sample lifted 12 above ground at the origin area
const g0 = elevAt(0, 0);
const ROAD = new Float32Array([0, 0, g0 + 12, 26, 40, 60]); // stride 6: pavedHalf 26

t.ok('inside the corridor the ground IS the road, exactly (f32 -- the carve stores Float32 for clone weight)', () => {
  setSurfaceCarve({ roads: ROAD, cities: null });
  const pts = [
    [0, 0],
    [25, 0],
    [0, -39],
    [-28, 28],
  ];
  const ok = allOf(pts, ([x, y]) => elevAt(x, y) === Math.fround(g0 + 12));
  setSurfaceCarve(null);
  return ok;
});
t.ok('the skirt eases monotonically back to ground and beyond it nothing moved', () => {
  const naturals = [70, 85, 99].map((d) => elevAt(d, 0));
  const beyond = elevAt(140, 0);
  setSurfaceCarve({ roads: ROAD, cities: null });
  const zs = [70, 85, 99].map((d) => elevAt(d, 0));
  const deltas = zs.map((z, i) => Math.abs(z - naturals[i]));
  const monotone = deltas[0] >= deltas[1] && deltas[1] >= deltas[2];
  const untouched = elevAt(140, 0) === beyond;
  setSurfaceCarve(null);
  return monotone && untouched;
});
t.ok('THE IDENTITY: roverGroundH carves exactly as elevAt at every probe, carve on', () => {
  setSurfaceCarve({ roads: ROAD, cities: null });
  const ok = allOf(probeGrid, ([x, y]) => roverGroundH(x, y) === elevAt(x, y));
  setSurfaceCarve(null);
  return ok;
});
t.ok('a corridor spanning a hash-cell boundary carves on BOTH sides of the line', () => {
  // CARVE_CELL is 256: a sample AT the boundary influences cells either side
  const gz = elevAt(256, 0);
  setSurfaceCarve({ roads: new Float32Array([256, 0, gz + 9, 26, 40, 60]), cities: null });
  const left = elevAt(256 - 20, 0) === Math.fround(gz + 9);
  const right = elevAt(256 + 20, 0) === Math.fround(gz + 9);
  setSurfaceCarve(null);
  return left && right;
});
t.ok('a city platform owns its rect outright and wins over a road inside it', () => {
  const pz = 30;
  setSurfaceCarve({
    roads: new Float32Array([500, 500, 99, 26, 40, 60]), // a road sample INSIDE the rect
    cities: new Float32Array([500, 500, 200, 200, pz, 46]),
  });
  const inside = elevAt(500, 500) === pz && elevAt(620, 560) === pz;
  const natural = elevAt(500 + 200 + 46 + 60, 500);
  setSurfaceCarve(null);
  const untouchedBeyond = Math.abs(elevAt(500 + 200 + 46 + 60, 500) - natural) < 1e-9;
  return inside && untouchedBeyond;
});
t.ok('overlapping roads resolve nearest-centreline-first', () => {
  const gz = elevAt(-500, -500);
  setSurfaceCarve({
    roads: new Float32Array([-500, -500, gz + 20, 26, 40, 60, -430, -500, gz + 5, 26, 40, 60]),
    cities: null,
  });
  // a point 30u from the first sample, 40u from the second: the first wins
  const z = elevAt(-470, -500);
  setSurfaceCarve(null);
  return z === Math.fround(gz + 20);
});
t.ok('the cache bakes CARVED ground -- a chunk under carve reads the carved height', () => {
  setSurfaceCarve({ roads: ROAD, cities: null });
  const c = bakeChunk(-64, -64, 16, 8); // 16x16 cells at 8u covering the corridor
  // find the baked wz channel value at the origin cell and compare to elevAt
  const ci = 8,
    cj = 8; // (0,0) in chunk-local cells
  const wz = c.wz ? c.wz[cj * 16 + ci] : null;
  const ok = wz !== null && Math.abs(wz - elevAt(-64 + ci * 8, -64 + cj * 8)) < 1e-5;
  setSurfaceCarve(null);
  return ok;
});
t.ok('setSurfaceCarve bumps the version every call -- the worker ship gate', () => {
  const v0 = getSurfaceCarve().v;
  setSurfaceCarve({ roads: ROAD, cities: null });
  const v1 = getSurfaceCarve().v;
  setSurfaceCarve(null);
  const v2 = getSurfaceCarve().v;
  return v1 === v0 + 1 && v2 === v1 + 1;
});
t.ok('carveHeight is single-homed in the kernel; the network layer re-exports it', () => {
  const rn = stripCode(
    readFileSync(new URL('../../src/space/roadNetwork.js', import.meta.url), 'utf8'),
  );
  const kn = stripCode(
    readFileSync(new URL('../../src/space/terrainKernel.js', import.meta.url), 'utf8'),
  );
  return (
    /export \{ carveHeight \} from '\.\/terrainKernel\.js';/.test(rn) &&
    !/function carveHeight/.test(rn) &&
    /export function carveHeight/.test(kn) &&
    carveHeight({ roadZ: 10, corridor: 5, skirt: 10 }, 3, 0) === 10
  );
});
t.ok('the carve reaches both workers AND the cache knows its era, end to end', () => {
  // the original tie checked only the workers' CONSUMPTION and missed that
  // the bake job never carried the carve at all -- supply, echo, stamp, sweep
  // and refuse are all tied now
  const bake = stripCode(
    readFileSync(new URL('../../src/space/terrainBakeWorker.js', import.meta.url), 'utf8'),
  );
  const rast = stripCode(
    readFileSync(new URL('../../src/space/terrainWorker.js', import.meta.url), 'utf8'),
  );
  const host = stripCode(
    readFileSync(new URL('../../src/space/terrainWorkerHost.js', import.meta.url), 'utf8'),
  );
  const surf = stripCode(
    readFileSync(new URL('../../src/space/surfaceWorld.js', import.meta.url), 'utf8'),
  );
  const cache = stripCode(
    readFileSync(new URL('../../src/space/terrainCache.js', import.meta.url), 'utf8'),
  );
  return (
    /carve: getSurfaceCarve\(\)/.test(surf) && // the JOB carries it
    /setSurfaceCarve\(m\.carve &&/.test(bake) && // the worker always resolves from the job
    /carveV: m\.carve \? m\.carve\.v : 0/.test(bake) && // and echoes MAIN's era
    /carveV: msg\.carveV/.test(cache) && // attachBaked stamps the chunk
    /g\.slots\[i\]\.carveV !== cv\) g\.slots\[i\] = null/.test(cache) && // the sweep
    /c\.carveV !== undefined && c\.carveV !== getSurfaceCarve\(\)\.v\) return g\.baked/.test(cache) && // the refuse
    /if \(m\.carve !== undefined\) setSurfaceCarve\(/.test(rast) &&
    /cv\.v !== carveSentV \? \{ carve: cv \}/.test(host)
  );
});
t.ok('a chunk baked BEFORE a carve lands is swept and the rebake reads carved ground', () => {
  configure(BARREN);
  setSurfaceCarve(null);
  const { createGrid, gridWant, gridPublish, gridChunkAt } = cacheMod;
  const g = createGrid(16, 8);
  const want = gridWant(g, 0, 0);
  gridPublish(g, bakeChunk(want.x0, want.y0, want.n, want.step));
  const before = gridChunkAt(g, 4, 4);
  if (!before) return false;
  // the settlement bake lands: version moves
  const gz = elevAt(4, 4);
  setSurfaceCarve({ roads: new Float32Array([4, 4, gz + 11, 26, 40, 60]), cities: null });
  const swept = gridWant(g, 0, 0); // the sweep runs here; the slot is empty again
  const gone = gridChunkAt(g, 4, 4) === null && swept !== null;
  gridPublish(g, bakeChunk(swept.x0, swept.y0, swept.n, swept.step));
  const after = gridChunkAt(g, 4, 4);
  const carved = after && after.wz && Math.abs(after.wz[0] - elevAt(want.x0, want.y0)) < 1e-4;
  setSurfaceCarve(null);
  return gone && carved !== false && after !== null;
});
t.ok('a publish from an older carve era is refused', () => {
  configure(BARREN);
  setSurfaceCarve(null);
  const { createGrid, gridWant, gridPublish, gridResident } = cacheMod;
  const g = createGrid(16, 8);
  const want = gridWant(g, 0, 0);
  const stale = bakeChunk(want.x0, want.y0, want.n, want.step); // era v
  setSurfaceCarve({ roads: new Float32Array([1, 1, 9, 26, 40, 60]), cities: null }); // era v+1
  gridPublish(g, stale);
  const refused = gridResident(g) === 0;
  setSurfaceCarve(null);
  return refused;
});

t.ok('the material verdicts: paved band, shoulder, skirt-is-ground, platform', () => {
  setSurfaceCarve({
    roads: ROAD, // pavedHalf 26, corridor 40, skirt 60 at the origin
    cities: new Float32Array([2000, 2000, 150, 150, 40, 46]),
  });
  const ok =
    carveMatAt(10, 0) === SETTLE_MAT.PAVED &&
    carveMatAt(33, 0) === SETTLE_MAT.SHOULDER &&
    carveMatAt(70, 0) === SETTLE_MAT.NONE && // the skirt wears the biome's ground
    carveMatAt(2000, 2050) === SETTLE_MAT.PLATFORM &&
    carveMatAt(2000, 2160) === SETTLE_MAT.NONE && // the city skirt likewise
    carveMatAt(5000, 5000) === SETTLE_MAT.NONE;
  setSurfaceCarve(null);
  return ok;
});
t.ok('the raster consults the material and paving silences the rock texture', () => {
  const kn = stripCode(
    readFileSync(new URL('../../src/space/terrainKernel.js', import.meta.url), 'utf8'),
  );
  return (
    /settleMat = carveMatAt\(wx, wy\);/.test(kn) &&
    /if \(settleMat === 0 && barrenAmt > 0\) \{/.test(kn) &&
    /SETTLE_PAVED\[0\]/.test(kn)
  );
});

t.ok('a carve landing MID-BAKE abandons the wip -- no half-era frankenstein chunk', () => {
  configure(BARREN);
  setSurfaceCarve(null);
  const { createGrid, gridEnsure, gridResident, gridChunkAt } = cacheMod;
  const g = createGrid(64, 8);
  gridEnsure(g, 4, 4, 0, 0, 8); // 8 rows of 64: a wip forms, nothing publishes
  if (gridResident(g) !== 0) return false;
  const gz = elevAt(4, 4);
  setSurfaceCarve({ roads: new Float32Array([4, 4, gz + 11, 26, 40, 60]), cities: null });
  gridEnsure(g, 4, 4, 0, 0, 8); // the abandon runs here; still nothing published
  const abandoned = gridResident(g) === 0;
  // let the ring rebake to completion under the new era
  for (let i = 0; i < 40 && gridResident(g) === 0; i++) gridEnsure(g, 4, 4, 0, 0, 64);
  const c = gridChunkAt(g, 4, 4);
  const carved = c !== null && Math.abs(c.wz[0] - elevAt(c.x0, c.y0)) < 1e-4;
  setSurfaceCarve(null);
  return abandoned && carved;
});

t.ok('THE COVERAGE LAW, headless: a landed carve MOVES raster bytes; clearing restores them', () => {
  // the standalone golden-coverage prover runs this same truth in a browser;
  // this is the harness-independent version -- rasterTerrain on plain typed
  // arrays, identical ctx, carve on vs off
  configure(BARREN);
  setSurfaceCarve(null);
  const W = 96,
    H = 128;
  const mk = () => ({
    cam: { x: 0, y: 0 },
    camZ: 40,
    camVert: 0,
    camShX: 0,
    nowT: 1000,
    RS: 2,
    ZV: 1,
    HORIZON: 40,
    T_CT: 0.5,
    T_HS: 1,
    BH: H,
    pRamp: [
      [70, 62, 58],
      [92, 82, 74],
      [112, 100, 90],
      [132, 120, 108],
      [152, 140, 126],
      [172, 160, 144],
    ],
    W_SHALLOW: [40, 90, 110],
    W_DEEP: [16, 40, 60],
    W_FOAM: [220, 228, 232],
    SAND: [180, 164, 130],
    GRASS: [78, 110, 60],
    DIRT: [110, 92, 70],
    LAVA_BASE: [120, 30, 10],
    LAVA_HOT: [255, 200, 90],
    terBuf: { width: W, height: H },
    terData32: new Uint32Array(W * H),
    depthBuf: new Float32Array(W * H),
    heightBuf: new Float32Array(W * H),
  });
  const a = mk();
  rasterTerrain(a);
  const clean = a.terData32.slice();
  const gz = elevAt(0, 20);
  setSurfaceCarve({
    roads: new Float32Array([0, 20, gz + 2, 26, 40, 60, 0, 60, gz + 2, 26, 40, 60]),
    cities: null,
  });
  const b = mk();
  rasterTerrain(b);
  let moved = 0;
  for (let i = 0; i < clean.length; i++) if (b.terData32[i] !== clean[i]) moved++;
  setSurfaceCarve(null);
  const c = mk();
  rasterTerrain(c);
  let restored = 0;
  for (let i = 0; i < clean.length; i++) if (c.terData32[i] !== clean[i]) restored++;
  return moved > 100 && restored === 0;
});

t.done();
