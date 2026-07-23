// SETTLEMENT BAKE (Settlement Arc integration, S2). The pure bake is the
// worker's body and the sync fallback's body -- one function, so these laws
// hold for every transport. The anchor law is the arc's promise made real: a
// road meets its city platform at plinth height, not at a step.
import { readFileSync } from 'node:fs';
import { harness, stripCode, allOf } from '../lib/harness.mjs';
import {
  bakeSettlementLayout,
  CITY_PLINTH_H,
} from '../../src/space/settlementBake.js';
import { configure, elevAt, setSurfaceCarve } from '../../src/space/terrainKernel.js';
import {
  SETTLEMENTS_ENABLED,
  clearSettlements,
  settlementSeed,
} from '../../src/space/settlementWorld.js';

const t = harness('settlement-bake');
const BARREN = { craterAmt: 0, barrenAmt: 1, iceAmt: 0, lavaAmt: 0, tempAmt: 0 };
const LAVA = { craterAmt: 0, barrenAmt: 0, iceAmt: 0, lavaAmt: 1, tempAmt: 0 };

const bake = bakeSettlementLayout(41, BARREN);

t.ok('the bake is deterministic: same seed and amounts, identical carve and layout', () => {
  const b2 = bakeSettlementLayout(41, BARREN);
  const arrEq = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);
  return (
    arrEq([...bake.carve.roads], [...b2.carve.roads]) &&
    arrEq([...bake.carve.cities], [...b2.carve.cities]) &&
    bake.links.length === b2.links.length &&
    bake.junctions.length === b2.junctions.length
  );
});
t.ok('every city carries four world-space ports translated from its REAL gates', () => {
  const cityNodes = bake.nodes.filter((n) => n.kind === 'city');
  return (
    cityNodes.length > 0 &&
    allOf(cityNodes, (n) => {
      if (!n.ports || n.ports.length !== 4) return false;
      const sides = new Set(n.ports.map((p) => p.nx + ',' + p.ny));
      // each port sits ON its wall plane relative to the node centre
      return (
        sides.size === 4 &&
        allOf(n.ports, (p) =>
          p.nx !== 0 ? Math.abs(p.y - n.y) < 400 : Math.abs(p.x - n.x) < 400,
        )
      );
    })
  );
});
t.ok('platformZ anchors to the local uncarved ground plus the plinth', () => {
  configure(BARREN);
  setSurfaceCarve(null);
  return allOf(bake.cities, (c) => Math.abs(c.platformZ - (elevAt(c.x, c.y) + CITY_PLINTH_H)) < 1e-9);
});
t.ok('THE ANCHOR LAW: every anchored link end sits AT its platform height, exactly', () => {
  // anchors are the bake's own record (a.platformZ / b.platformZ), not a
  // proximity guess -- the first cut of this assertion flagged a junction
  // spur landing 42u outside a wall as a broken anchor
  const anchored = bake.links.filter((l) => l.anchorA !== null || l.anchorB !== null);
  if (!anchored.length) return false;
  return allOf(anchored, (l) => {
    const okA =
      l.anchorA === null || Math.abs(l.samples[0].roadZ - l.anchorA) < 1e-6;
    const okB =
      l.anchorB === null ||
      Math.abs(l.samples[l.samples.length - 1].roadZ - l.anchorB) < 1e-6;
    return okA && okB;
  });
});
t.ok('the carve round-trips through the kernel: city centres read platformZ, road samples read roadZ', () => {
  configure(BARREN);
  setSurfaceCarve(bake.carve);
  const cityOk = allOf(bake.cities, (c) => elevAt(c.x, c.y) === Math.fround(c.platformZ));
  const l = bake.links[0];
  const mid = l.samples[(l.samples.length / 2) | 0];
  const roadOk = elevAt(mid.x, mid.y) === Math.fround(mid.roadZ);
  setSurfaceCarve(null);
  return cityOk && roadOk;
});
t.ok('carve arrays are well-formed: strides exact, every value finite', () => {
  return (
    bake.carve.roads.length % 6 === 0 &&
    bake.carve.cities.length % 6 === 0 &&
    bake.carve.roads.every(Number.isFinite) &&
    bake.carve.cities.every(Number.isFinite)
  );
});
t.ok('the bake probes UNCARVED ground -- a poison carve left by a prior surface changes nothing', () => {
  configure(BARREN);
  // poison: a fat carve across the bake region, as if a previous surface's
  // layout was never cleared
  const poison = new Float32Array(200 * 6);
  for (let i = 0; i < 200; i++) {
    poison[i * 6] = -9000 + i * 90;
    poison[i * 6 + 1] = 0;
    poison[i * 6 + 2] = 500; // absurd height: any probe through it screams
    poison[i * 6 + 3] = 60;
    poison[i * 6 + 4] = 120;
    poison[i * 6 + 5] = 120;
  }
  setSurfaceCarve({ roads: poison, cities: null });
  const b = bakeSettlementLayout(41, BARREN);
  setSurfaceCarve(null);
  return (
    b.cities.length === bake.cities.length &&
    allOf(b.cities, (c, i) => Math.abs(c.platformZ - bake.cities[i].platformZ) < 1e-9)
  );
});
t.ok('a lava world bakes sparse but valid -- drops reported, no lava-touching links', () => {
  const lv = bakeSettlementLayout(41, LAVA);
  return (
    lv.droppedCount >= 0 &&
    allOf(
      lv.links.length ? lv.links : [{ samples: [{ kind: 'grade' }] }],
      (l) => l.samples.every((sm) => sm.kind !== 'lava'),
    )
  );
});
t.ok('the seed is stable in what determines the surface', () => {
  return (
    settlementSeed('peaks', 'a') === settlementSeed('peaks', 'a') &&
    settlementSeed('peaks', 'a') !== settlementSeed('peaks', 'b') &&
    settlementSeed('peaks', 'a') !== settlementSeed('lava', 'a')
  );
});
t.ok('the switch is OFF until S5 and clearSettlements clears the kernel', () => {
  configure(BARREN);
  const z0 = elevAt(7, 7);
  setSurfaceCarve({ roads: new Float32Array([7, 7, z0 + 5, 26, 40, 60]), cities: null });
  clearSettlements();
  return SETTLEMENTS_ENABLED === false && elevAt(7, 7) === z0;
});
t.ok('the host contracts hold in source: stale-generation drop, watchdog, dynamic fallback import', () => {
  const host = stripCode(
    readFileSync(new URL('../../src/space/settlementWorld.js', import.meta.url), 'utf8'),
  );
  const surf = stripCode(
    readFileSync(new URL('../../src/space/surfaceWorld.js', import.meta.url), 'utf8'),
  );
  return (
    /if \(e\.data\.id !== gen\) return;/.test(host) &&
    /if \(myGen !== gen\) return;/.test(host) &&
    /WATCHDOG_MS/.test(host) &&
    /import\('\.\/settlementBake\.js'\)/.test(host) &&
    /initSettlements\(settlementSeed\(feature/.test(surf)
  );
});

t.done();
