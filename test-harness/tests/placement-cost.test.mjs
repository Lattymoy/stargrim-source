// PER-FRAME PLACEMENT COST. Run: node test-harness/tests/placement-cost.test.mjs
//
// This is the repo's first gate on AFFORDABILITY rather than correctness, and it exists
// because a change of mine got through everything else. The zone-separation work put two
// pure placement functions in the per-frame path -- depositsNear runs every frame from two
// call sites, zonesNear from three -- and never measured them:
//
//   depositsNear reach 2    0.7 us -> 3,922 us
//   depositsNear reach 1     29 us -> 1,585 us
//   zonesNear reach 8        14 us ->   109 us
//
// About a third of a 60fps frame, spent recomputing an answer that cannot change within a
// surface. It passed 62 suites and a parity golden, because every assertion in this repo
// answered "is it right" and none answered "is it affordable".
//
// WALL CLOCK IS NOT THE ASSERTION. Timing is flaky in CI and would either be so loose it
// catches nothing or so tight it fails on a busy runner. The number that actually matters
// is deterministic: how many times the expensive path runs. placementStats counts cache
// misses, so a cache that silently stops working shows up as misses that never stop
// climbing -- which is precisely the shape of what got through.
import {
  zonesNear,
  depositsNear,
  clearZoneCaches,
  placementStats,
  DEPOSIT_CELL,
} from '../../src/space/encounterZones.js';
import { propsNear } from '../../src/space/propScatter.js';
import { wrecksNear, WRECK_CELL } from '../../src/space/wreckSites.js';
import { mouthsNear, MOUTH_CELL } from '../../src/space/caveMouths.js';

let pass = 0;
let fail = 0;
function ok(name, fn) {
  let r = false;
  let err = null;
  try {
    r = fn();
  } catch (e) {
    err = e;
  }
  if (r === true) pass++;
  else {
    fail++;
    console.log(`  FAIL ${name}${err ? ' -- ' + err.message : ''}`);
  }
}

const SEED = 1; // surfaceWorld's zone-placement seed
const ZC = 480; // surfaceWorld's ZONE_CELL
const walk = () => true;

// A frame's worth of the real call sites, at the real reaches.
function oneFrame(x, y) {
  zonesNear(x, y, ZC, SEED, walk, 8); // confine
  zonesNear(x, y, ZC, SEED, null, 3); // render
  zonesNear(x, y, ZC, SEED, walk, 1); // seal check
  depositsNear(x, y, DEPOSIT_CELL, SEED, 1, ZC);
  depositsNear(x, y, DEPOSIT_CELL, SEED, 2, ZC);
}

ok('a stationary frame costs nothing after the first', () => {
  clearZoneCaches();
  oneFrame(0, 0);
  const after = placementStats.zoneMiss + placementStats.seamMiss;
  if (after === 0) throw new Error('the first frame did no work — the gate would be vacuous');
  for (let i = 0; i < 120; i++) oneFrame(0, 0); // two seconds of standing still
  const grew = placementStats.zoneMiss + placementStats.seamMiss - after;
  if (grew) console.log(`       ${grew} recomputes across 120 identical frames`);
  return grew === 0;
});

ok('driving pays once per cell entered, not once per frame', () => {
  clearZoneCaches();
  // creep across roughly two zone cells at a realistic step, sampling many frames per cell
  const STEP = 8;
  const FRAMES = Math.round((ZC * 2) / STEP);
  for (let i = 0; i < FRAMES; i++) oneFrame(i * STEP, 0);
  const total = placementStats.zoneMiss;
  // the strip walked is 2 cells wide plus the reach-8 halo either side: an upper bound on
  // the cells that can legitimately be visited, and far below one lookup set per frame
  const cells = (2 + 17) * 17;
  if (total > cells)
    console.log(`       ${total} zone recomputes over ${FRAMES} frames (bound ${cells})`);
  return total <= cells;
});

ok('a surface change drops the caches', () => {
  clearZoneCaches();
  oneFrame(0, 0);
  const warm = placementStats.zoneMiss;
  clearZoneCaches();
  if (placementStats.zoneMiss !== 0) return false;
  oneFrame(0, 0);
  // the same work again, because the world may be a different one
  return placementStats.zoneMiss === warm && warm > 0;
});

// The cache is unbounded within a surface and SEED is a constant, so nothing expires on
// its own. If the clear is ever unwired, a long session grows a map entry for every cell
// the player drove past — this is what says the clear is still connected.
ok('clearing actually empties, it does not just reset the counter', () => {
  clearZoneCaches();
  for (let i = 0; i < 40; i++) oneFrame(i * ZC, 0); // 40 distinct cells
  const spread = placementStats.zoneMiss;
  clearZoneCaches();
  for (let i = 0; i < 40; i++) oneFrame(i * ZC, 0);
  return placementStats.zoneMiss === spread && spread > 40;
});

// ── THE UNCACHED PER-FRAME LOOKUPS ──────────────────────────────────────────
// zones and seams are cached, so their cost is proven above by miss-counting. props,
// wrecks and mouths are UNCACHED by design -- they are cheap grid scans, ~30 us/call --
// so miss-counting cannot see them, and the 2026-07-22b audit flagged that the cost gate
// therefore watched 5 of 14 per-frame placement lookups. Wall-clock would be flaky, but
// the thing that would make any of them expensive is DENSITY: the per-frame cost is the
// scan times the number of items in view, and that count is deterministic. So this bounds
// the count instead of the clock. If prop/tree density or mouth chance is raised past
// what a frame can afford, the worst-case in-view count climbs through these ceilings and
// the gate fires -- which is the density-growth regression the miss-counters cannot catch.
{
  const env = { groundH: () => 0, waterLevel: null, biome: 'temperate' };
  const variants = { landmark: 6, middle: 6, clutter: 6 };
  let maxProps = 0,
    maxWrecks = 0,
    maxMouths = 0;
  // sample the map broadly; the worst cell, not the average, is what a frame must survive
  for (let k = 0; k < 400; k++) {
    const x = ((k * 2654435761) % 60000) - 30000;
    const y = ((k * 40503) % 60000) - 30000;
    maxProps = Math.max(maxProps, propsNear(x, y, SEED, env, {}, variants).length);
    maxWrecks = Math.max(maxWrecks, wrecksNear(x, y, WRECK_CELL, SEED, null, 6).length);
    maxMouths = Math.max(maxMouths, mouthsNear(x, y, MOUTH_CELL, SEED, null, 2).length);
  }
  // ceilings ~2x the measured worst case (props 61, wrecks 32, mouths 9), so a normal
  // retune has headroom but a runaway does not
  ok('props in view stay within the per-frame budget', () => {
    if (maxProps > 130) console.log(`       worst-case ${maxProps} props in view`);
    return maxProps <= 130;
  });
  ok('wrecks in view stay within the per-frame budget', () => {
    if (maxWrecks > 70) console.log(`       worst-case ${maxWrecks} wrecks in view`);
    return maxWrecks <= 70;
  });
  ok('cave mouths in view stay within the per-frame budget', () => {
    if (maxMouths > 24) console.log(`       worst-case ${maxMouths} mouths in view`);
    return maxMouths <= 24;
  });
}

console.log(`placement-cost: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
