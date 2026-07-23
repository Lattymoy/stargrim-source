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
import { project, spriteBounds, shelfPack, paintFaces, shadeStep as shadeStepRef, DEPTH_K, HEIGHT_K } from '../../src/space/obliquePaint.js';
import { buildBuilding } from '../../src/space/structureModels.js';
import { structurePalette } from '../../src/space/structurePalette.js';
import { configure, elevAt, setSurfaceCarve } from '../../src/space/terrainKernel.js';
import {
  clearSettlements,
  settlementSeed,
  initSettlements,
  settlementLayout,
  settlementPresenceRoll,
  SETTLEMENT_CHANCE,
} from '../../src/space/settlementWorld.js';
import { RENDER_FEATURES } from '../../src/space/renderFeatures.js';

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
t.ok('the carve round-trips through the kernel: pads, streets, and roads all read true', () => {
  configure(BARREN);
  setSurfaceCarve(bake.carve);
  const c = bake.cities[0];
  // a pad point reads the PAD height (pads carve before their platform --
  // first hit wins), and a street point between pads reads the platform
  const pad = c.pads[0];
  const padOk = elevAt(pad.x, pad.y) === Math.fround(pad.z);
  let streetOk = false;
  for (let dx = -c.hx + 10; dx < c.hx && !streetOk; dx += 7) {
    const px = c.x + dx,
      py = c.y;
    if (c.pads.some((q) => Math.abs(px - q.x) <= q.hx + 4 && Math.abs(py - q.y) <= q.hy + 4))
      continue; // inside or on a pad skirt
    streetOk = elevAt(px, py) === Math.fround(c.platformZ);
  }
  const l = bake.links[0];
  const mid = l.samples[(l.samples.length / 2) | 0];
  const roadOk = elevAt(mid.x, mid.y) === Math.fround(mid.roadZ);
  setSurfaceCarve(null);
  return padOk && streetOk && roadOk;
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
t.ok('S5: the registry flag is ON, consulted at BOTH the bake and the draw, and clear clears', () => {
  configure(BARREN);
  const z0 = elevAt(7, 7);
  setSurfaceCarve({ roads: new Float32Array([7, 7, z0 + 5, 26, 40, 60]), cities: null });
  clearSettlements();
  const cleared = elevAt(7, 7) === z0;
  const host = stripCode(
    readFileSync(new URL('../../src/space/settlementWorld.js', import.meta.url), 'utf8'),
  );
  const rend = stripCode(
    readFileSync(new URL('../../src/space/settlementRender.js', import.meta.url), 'utf8'),
  );
  return (
    RENDER_FEATURES.settlements === true &&
    cleared &&
    /if \(!RENDER_FEATURES\.settlements\) return;/.test(host) &&
    /if \(!RENDER_FEATURES\.settlements\) return;/.test(rend)
  );
});
t.ok('the FULL ON flow lands synchronously headless: initSettlements carves the world', () => {
  configure(BARREN);
  const c0 = bake.cities[0];
  clearSettlements();
  const before = elevAt(c0.x, c0.y); // natural ground at the future city
  initSettlements(41, BARREN);
  // no Worker in node: the sync path ran inline; the carve is live NOW.
  // the centre reads its PAD (three-level law), exactly at f32
  const after = elevAt(c0.x, c0.y);
  const pad = c0.pads.find(
    (pd) => Math.abs(c0.x - pd.x) <= pd.hx && Math.abs(c0.y - pd.y) <= pd.hy,
  );
  const carved = pad !== undefined && after !== before && after === Math.fround(pad.z);
  clearSettlements();
  return carved;
});
t.ok('the host contracts hold in source: stale-generation drop, watchdog, the sync bake body', () => {
  const host = stripCode(
    readFileSync(new URL('../../src/space/settlementWorld.js', import.meta.url), 'utf8'),
  );
  const surf = stripCode(
    readFileSync(new URL('../../src/space/surfaceWorld.js', import.meta.url), 'utf8'),
  );
  return (
    /if \(e\.data\.id !== gen\) return;/.test(host) &&
    /WATCHDOG_MS/.test(host) &&
    /bakeSettlementLayout\(seed, amounts, opts\)/.test(host) &&
    /initSettlements\(settlementSeed\(feature/.test(surf)
  );
});

// ── S4: placement, pads, painter, packer, and the render seam ──────────────
t.ok('every placed building stands INSIDE its city platform on a real pad height', () => {
  if (!bake.buildings.length) return false;
  return allOf(bake.buildings, (b) => {
    const c = bake.cities[b.city];
    const inPlat = Math.abs(b.x - c.x) <= c.hx && Math.abs(b.y - c.y) <= c.hy;
    const onPad = c.pads.some(
      (pd) =>
        Math.abs(b.x - pd.x) <= pd.hx + 0.5 &&
        Math.abs(b.y - pd.y) <= pd.hy + 0.5 &&
        Math.abs(b.z - pd.z) < 1e-6,
    );
    return inPlat && onPad;
  });
});
t.ok('the oblique constants are single-homed and match the sprite pipeline', () => {
  if (DEPTH_K !== 0.6 || HEIGHT_K !== 0.86) return false;
  const tuner = stripCode(
    readFileSync(new URL('../../prototypes/building-builder.html', import.meta.url), 'utf8'),
  );
  // the tuner still shows the same math -- either by import or by the exact constants
  return /DEPTH_K = 0\.6/.test(tuner) || /from '\.\.\/src\/space\/obliquePaint\.js'/.test(tuner);
});
t.ok('the painter draws back-to-front -- the RECORDED fill sequence matches depth order', () => {
  // the first cut asserted a trivially-true property of a recomputed sort and
  // sat green over a gutted painter -- this one records what actually painted
  const faces = buildBuilding('house', 3);
  const pal = structurePalette('graphite');
  const rec = [];
  const stub = {
    imageSmoothingEnabled: false,
    _fs: '',
    set fillStyle(v) {
      this._fs = v;
    },
    get fillStyle() {
      return this._fs;
    },
    strokeStyle: '',
    lineWidth: 1,
    beginPath() {},
    moveTo() {},
    lineTo() {},
    closePath() {},
    fill() {
      rec.push(this._fs);
    },
    stroke() {},
  };
  const painted = paintFaces(stub, faces, pal, {});
  const meanDepth = (f) => f.p.reduce((m, v) => m + project(v).depth, 0) / f.p.length;
  const colOf = (f) => {
    const c = pal[f.slot][shadeStepRef(f)];
    return `rgb(${c[0]},${c[1]},${c[2]})`;
  };
  const expected = faces
    .slice()
    .sort((a, b) => meanDepth(a) - meanDepth(b))
    .map(colOf);
  return (
    painted === faces.length &&
    rec.length === faces.length &&
    rec.every((v, i) => v === expected[i])
  );
});
t.ok('the shelf packer overlaps nothing and loses nothing', () => {
  const sizes = [];
  let h = 2166136261 >>> 0;
  for (let i = 0; i < 40; i++) {
    h = (h * 16777619) >>> 0;
    sizes.push({ w: 8 + (h % 90), h: 8 + ((h >> 8) % 120) });
  }
  const pk = shelfPack(sizes, 256, 1);
  if (pk.at.length !== sizes.length) return false;
  for (let i = 0; i < sizes.length; i++)
    for (let j = i + 1; j < sizes.length; j++) {
      const a = { ...pk.at[i], ...sizes[i] },
        b = { ...pk.at[j], ...sizes[j] };
      if (a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h) return false;
    }
  return allOf(pk.at, (q, i) => q.x + sizes[i].w <= pk.w && q.y + sizes[i].h <= pk.h);
});
t.ok('spriteBounds anchors the base point inside the sprite', () => {
  const faces = buildBuilding('tower', 1);
  const bb = spriteBounds(faces);
  return (
    bb.anchorX >= 0 &&
    bb.anchorX <= bb.maxX - bb.minX &&
    bb.anchorY >= 0 &&
    bb.anchorY <= bb.maxY - bb.minY
  );
});
t.ok('the render seam holds in source: worker sprites, host atlas, slice gates, surfaceWorld lines', () => {
  const wk = stripCode(
    readFileSync(new URL('../../src/space/settlementBakeWorker.js', import.meta.url), 'utf8'),
  );
  const host = stripCode(
    readFileSync(new URL('../../src/space/settlementWorld.js', import.meta.url), 'utf8'),
  );
  const rend = stripCode(
    readFileSync(new URL('../../src/space/settlementRender.js', import.meta.url), 'utf8'),
  );
  const surf = stripCode(
    readFileSync(new URL('../../src/space/surfaceWorld.js', import.meta.url), 'utf8'),
  );
  return (
    /bakeBuildingAtlas/.test(wk) &&
    /import \{ bakeBuildingAtlas \} from '\.\/settlementSprites\.js'/.test(wk) &&
    /settlementSprites/.test(host) &&
    /window\['__settleSync'\]/.test(host) &&
    /if \(!RENDER_FEATURES\.settlements\) return;/.test(rend) &&
    /transferToImageBitmap\(\)/.test(
      stripCode(readFileSync(new URL('../../src/space/settlementSprites.js', import.meta.url), 'utf8')),
    ) &&
    /order\.sort\(\(a, q\) => a\.b\.y - q\.b\.y\);/.test(rend) &&
    /renderSettlements\(\);/.test(surf) &&
    /initSettlementRender\(\{ projX, projY \}\);/.test(surf)
  );
});

// ── presence policy (Mac, 2026-07-23): which worlds have settlements at all ─
t.ok('the chance table speaks the policy: temperate highest, moons/barren mid, ice rare, scorched NONE', () => {
  return (
    SETTLEMENT_CHANCE.temperate > SETTLEMENT_CHANCE.craters &&
    SETTLEMENT_CHANCE.craters === SETTLEMENT_CHANCE.peaks &&
    SETTLEMENT_CHANCE.peaks > SETTLEMENT_CHANCE.ice &&
    SETTLEMENT_CHANCE.ice > 0 &&
    SETTLEMENT_CHANCE.lava === 0
  );
});
t.ok('a scorched world NEVER settles -- the F6 severance question dissolves by design', () => {
  configure(LAVA);
  clearSettlements();
  const z0 = elevAt(100, 100);
  initSettlements(41, LAVA); // sync path in node; would bake if allowed
  const none = settlementLayout() === null && elevAt(100, 100) === z0;
  clearSettlements();
  return none;
});
t.ok('the presence roll is deterministic and spreads', () => {
  const a = settlementPresenceRoll(41);
  return (
    a === settlementPresenceRoll(41) &&
    a >= 0 &&
    a < 1 &&
    settlementPresenceRoll(42) !== a &&
    a < SETTLEMENT_CHANCE.peaks // seed 41 rolls 0.152: the suite's barren bakes stay real
  );
});
t.ok('ice is rare, not never: the roll admits ice settlements in principle', () => {
  for (let sd = 0; sd < 5000; sd++)
    if (settlementPresenceRoll(sd) < SETTLEMENT_CHANCE.ice) return true;
  return false;
});
t.ok('the presence gate sits BEFORE both transports in the host', () => {
  const host = stripCode(
    readFileSync(new URL('../../src/space/settlementWorld.js', import.meta.url), 'utf8'),
  );
  const gate = host.indexOf('settlementPresenceRoll(seed) >= SETTLEMENT_CHANCE');
  const sync = host.indexOf("window['__settleSync']");
  const wk = host.indexOf('new Worker(');
  return gate > 0 && sync > 0 && wk > 0 && gate < sync && gate < wk;
});

t.done();
