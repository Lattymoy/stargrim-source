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
} from '../../src/space/terrainKernel.js';
import { bakeChunk } from '../../src/space/terrainCache.js';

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
const ROAD = new Float32Array([0, 0, g0 + 12, 40, 60]);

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
  setSurfaceCarve({ roads: new Float32Array([256, 0, gz + 9, 40, 60]), cities: null });
  const left = elevAt(256 - 20, 0) === Math.fround(gz + 9);
  const right = elevAt(256 + 20, 0) === Math.fround(gz + 9);
  setSurfaceCarve(null);
  return left && right;
});
t.ok('a city platform owns its rect outright and wins over a road inside it', () => {
  const pz = 30;
  setSurfaceCarve({
    roads: new Float32Array([500, 500, 99, 40, 60]), // a road sample INSIDE the rect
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
    roads: new Float32Array([-500, -500, gz + 20, 40, 60, -430, -500, gz + 5, 40, 60]),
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
t.ok('both workers receive the carve: bake per job, raster once per version', () => {
  const bake = stripCode(
    readFileSync(new URL('../../src/space/terrainBakeWorker.js', import.meta.url), 'utf8'),
  );
  const rast = stripCode(
    readFileSync(new URL('../../src/space/terrainWorker.js', import.meta.url), 'utf8'),
  );
  const host = stripCode(
    readFileSync(new URL('../../src/space/terrainWorkerHost.js', import.meta.url), 'utf8'),
  );
  return (
    /if \(m\.carve\) setSurfaceCarve\(m\.carve\);/.test(bake) &&
    /if \(m\.carve !== undefined\) setSurfaceCarve\(/.test(rast) &&
    /carveSentV/.test(host) &&
    /cv\.v !== carveSentV \? \{ carve: cv \}/.test(host)
  );
});

t.done();
