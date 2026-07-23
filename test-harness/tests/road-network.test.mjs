// ROAD NETWORK: terrain-aware routing (Settlement Arc). The lava verdict, the
// grade law, water clearance, gate ports, trunk-through-settlement capture and
// junction spurs are all behavioural contracts here -- measured against the
// REAL kernel, not a copy of it.
import { readFileSync } from 'node:fs';
import { harness, stripCode, allOf } from '../lib/harness.mjs';
import { configure, riverDist, WATER_LVL, RV_LAVA, RV_OUT } from '../../src/space/terrainKernel.js';
import {
  probeTerrain,
  planRoute,
  profileRoute,
  buildNetwork,
  scatterNodes,
  ROAD_CLASSES,
  GROUND,
} from '../../src/space/roadNetwork.js';
import { buildRoadFromProfile } from '../../src/space/roadModels.js';

const t = harness('road-network');
const LAVA_CFG = { craterAmt: 0, barrenAmt: 0, iceAmt: 0, lavaAmt: 1, tempAmt: 0 };
const BARREN_CFG = { craterAmt: 0, barrenAmt: 1, iceAmt: 0, lavaAmt: 0, tempAmt: 0 };
const TEMP_CFG = { craterAmt: 0, barrenAmt: 0, iceAmt: 0, lavaAmt: 0, tempAmt: 1 };

// ── the lava verdict ────────────────────────────────────────────────────────
configure(LAVA_CFG);
let chan = null,
  levee = null,
  clear = null;
for (let x = -8000; x < 8000 && !(chan && levee && clear); x += 55)
  for (let y = -8000; y < 8000 && !(chan && levee && clear); y += 55) {
    const d = riverDist(x, y);
    if (!chan && d < RV_LAVA * 0.5) chan = [x, y];
    if (!levee && d > RV_LAVA + 4 && d < RV_OUT - 4) levee = [x, y];
    if (!clear && d > RV_OUT * 3) clear = [x, y];
  }
t.ok('a lava world holds all three probe classes of ground', () => !!(chan && levee && clear));
t.ok('the lava channel is GROUND.LAVA, not water and not land', () => {
  return probeTerrain(chan[0], chan[1], ROAD_CLASSES.highway).kind === GROUND.LAVA;
});
t.ok(
  'the levee takes the same verdict -- a road cut through the wall holding a river back is the cave-mouth mistake',
  () => {
    return probeTerrain(levee[0], levee[1], ROAD_CLASSES.highway).kind === GROUND.LAVA;
  },
);
t.ok('past the levee foot the ground is LAND again', () => {
  return probeTerrain(clear[0], clear[1], ROAD_CLASSES.highway).kind === GROUND.LAND;
});
t.ok('the profile sees lava at 26u even where the plan lattice could jump it', () => {
  const prof = profileRoute(
    [
      [chan[0] - 400, chan[1]],
      [chan[0] + 400, chan[1]],
    ],
    ROAD_CLASSES.highway,
  );
  return prof.stats.lavaHits > 0 && prof.samples.some((s) => s.kind === 'lava');
});
t.ok(
  'a network never emits a lava-touching link, even where the coarse lattice jumps the corridor',
  () => {
    // MEASURED jump case, pinned: at channel point (-6600,-4500) a route along
    // +y with the lattice FORCED to its 220u ceiling steps clean-cell to
    // clean-cell across the 104u corridor. The plan is legal; the profile
    // backstop is the only thing standing between that jump and a paved lava
    // river. The `jumped` precondition keeps this assertion honest -- it can
    // never again sit green on a scenario the backstop was not exercised by
    // (two earlier cuts did exactly that: a short route plans at the 45u
    // floor and cannot jump).
    const nodes = [
      { x: -6600, y: -4500 - 1600, kind: 'city' },
      { x: -6600, y: -4500 + 1600, kind: 'city' },
    ];
    const jump = planRoute(nodes[0].x, nodes[0].y, nodes[1].x, nodes[1].y, ROAD_CLASSES.highway, {
      cell: 220,
      pad: 900,
    });
    const jumped = jump.ok && profileRoute(jump.points, ROAD_CLASSES.highway).stats.lavaHits > 0;
    const net = buildNetwork(nodes, { cell: 220, pad: 900 });
    const clean = allOf(net.links, (l) => l.profile.stats.lavaHits === 0);
    const droppedNamed =
      net.links.length > 0 || allOf(net.dropped, (d) => d.why === 'lava' || d.why === 'no-route');
    return jumped && (net.links.length === 0 || clean) && droppedNamed;
  },
);
t.ok('scatterNodes refuses lava ground the way it refuses water', () => {
  const nodes = scatterNodes({ seed: 3, radius: 5000, cities: 2, settlements: 4, buildings: 4 });
  return (
    nodes.length > 0 &&
    allOf(nodes, (n) => probeTerrain(n.x, n.y, ROAD_CLASSES.road).kind === GROUND.LAND)
  );
});

// ── the phantom guard: riverDist is raw noise off lava worlds ───────────────
configure(BARREN_CFG);
t.ok(
  'the SAME channel coordinates on barren are LAND -- the verdict is gated on the live biome',
  () => {
    return probeTerrain(chan[0], chan[1], ROAD_CLASSES.highway).kind !== GROUND.LAVA;
  },
);

// ── the grade law + determinism ─────────────────────────────────────────────
const r1 = planRoute(-1200, -300, 1400, 500, ROAD_CLASSES.road);
const r2 = planRoute(-1200, -300, 1400, 500, ROAD_CLASSES.road);
t.ok('a barren route plans', () => r1.ok === true);
t.ok('planning is deterministic -- same points twice', () => {
  return JSON.stringify(r1.points) === JSON.stringify(r2.points);
});
t.ok('the profile honours the class grade limit', () => {
  const prof = profileRoute(r1.points, ROAD_CLASSES.road);
  return prof.stats.maxGrade <= ROAD_CLASSES.road.maxGrade * 1.02;
});

// ── water clearance holds through the envelope ──────────────────────────────
configure(TEMP_CFG);
let wet = null;
for (let x = -9000; x < 9000 && !wet; x += 65)
  for (let y = -9000; y < 9000 && !wet; y += 65)
    if (probeTerrain(x, y, ROAD_CLASSES.highway).kind === GROUND.RIVER) wet = [x, y];
t.ok('temperate holds a bridgeable river', () => !!wet);
t.ok('every bridge sample clears the water by the class clearance, ramped legally', () => {
  const prof = profileRoute(
    [
      [wet[0] - 900, wet[1]],
      [wet[0] + 900, wet[1]],
    ],
    ROAD_CLASSES.highway,
  );
  const decks = prof.samples.filter((s) => s.kind === 'bridge');
  return (
    decks.length > 0 &&
    allOf(decks, (s) => s.roadZ >= WATER_LVL + 12 - 0.01) &&
    prof.stats.maxGrade <= ROAD_CLASSES.highway.maxGrade * 1.02
  );
});
t.ok('the clearance literal above is tied to the source', () => {
  const code = stripCode(
    readFileSync(new URL('../../src/space/roadNetwork.js', import.meta.url), 'utf8'),
  );
  return /CLEARANCE\s*=\s*12/.test(code);
});

// ── gate ports: terminate AT the gate, enter along its normal ───────────────
configure(BARREN_CFG);
t.ok('a link to a ported city ends at the gate and enters perpendicular through it', () => {
  const A = { x: -1800, y: 40, kind: 'city' };
  const B = { x: 1800, y: 0, kind: 'city', ports: [{ x: 1800, y: -420, nx: 0, ny: -1 }] };
  const net = buildNetwork([A, B], {});
  if (net.links.length !== 1) return false;
  const pts = net.links[0].points;
  const last = pts[pts.length - 1],
    pre = pts[pts.length - 2];
  if (Math.hypot(last[0] - 1800, last[1] - -420) > 0.5) return false;
  const dx = last[0] - pre[0],
    dy = last[1] - pre[1];
  const L = Math.hypot(dx, dy) || 1;
  // travel direction into the gate is MINUS the outward normal
  return (dx / L) * 0 + (dy / L) * -1 < -0.98;
});

// ── trunk THROUGH settlements; the stranded spur to a junction ──────────────
t.ok(
  'a settlement beside the trunk is captured as a via point and the road runs through it',
  () => {
    const a = { x: -2600, y: 0, kind: 'city' };
    const b = { x: 2600, y: 0, kind: 'city' };
    const s = { x: 0, y: 320, kind: 'settlement' };
    const net = buildNetwork([a, b, s], {});
    const trunk = net.links.find((l) => l.cls === ROAD_CLASSES.highway);
    if (!trunk || !trunk.via.includes(s)) return false;
    return trunk.points.some((p) => Math.hypot(p[0] - s.x, p[1] - s.y) < 1);
  },
);
t.ok(
  'a settlement FAR from the trunk spurs to the nearest point ON it, not to a city centre',
  () => {
    const a = { x: -2600, y: 0, kind: 'city' };
    const b = { x: 2600, y: 0, kind: 'city' };
    const s = { x: 300, y: 2600, kind: 'settlement' };
    const net = buildNetwork([a, b, s], {});
    if (net.junctions.length !== 1) return false;
    const j = net.junctions[0];
    const trunk = net.links.find((l) => l.cls === ROAD_CLASSES.highway);
    const onTrunk = trunk.profile.samples.some((q) => Math.hypot(q.x - j.x, q.y - j.y) < 30);
    const spurToJ = j.spur.b.kind === 'junction';
    const shorter =
      j.spur.profile.stats.length <
      Math.min(Math.hypot(s.x - a.x, s.y - a.y), Math.hypot(s.x - b.x, s.y - b.y));
    return onTrunk && spurToJ && shorter;
  },
);
t.ok('every emitted link obeys its own class grade law', () => {
  const nodes = scatterNodes({ seed: 5, radius: 6000, cities: 3, settlements: 5, buildings: 2 });
  const net = buildNetwork(nodes, {});
  return (
    net.links.length > 0 &&
    allOf(net.links, (l) => l.profile.stats.maxGrade <= l.cls.maxGrade * 1.05)
  );
});
t.ok(
  'redundant links are geometric and deduped -- 3 cities, 1 extra, exactly 3 distinct highway pairs',
  () => {
    const cs = [
      { x: -2400, y: -1400, kind: 'city' },
      { x: 2400, y: -1400, kind: 'city' },
      { x: 0, y: 2200, kind: 'city' },
    ];
    const net = buildNetwork(cs, { extraLinks: 1 });
    const hw = net.links.filter((l) => l.cls === ROAD_CLASSES.highway);
    const key = (l) => [cs.indexOf(l.a), cs.indexOf(l.b)].sort().join('-');
    return hw.length === 3 && new Set(hw.map(key)).size === 3;
  },
);

// ── the profile-to-ribbon join ──────────────────────────────────────────────
t.ok('buildRoadFromProfile raises a real deck where the profile fills', () => {
  const mk = (x, ground, road, kind) => ({
    x,
    y: 0,
    s: x + 600,
    groundZ: ground,
    roadZ: road,
    cut: Math.max(0, ground - road),
    fill: Math.max(0, road - ground),
    kind,
    corridor: 36,
    skirt: 46,
  });
  const samples = [];
  for (let x = -600; x <= 600; x += 26) {
    const rel = Math.max(0, 24 * (1 - Math.abs(x) / 300));
    samples.push(mk(x, 0, rel, rel > 5 ? 'bridge' : 'grade'));
  }
  const profile = { samples, spans: [], stats: {} };
  const faces = buildRoadFromProfile(profile, ROAD_CLASSES.road);
  const topZ = Math.max(...faces.flatMap((f) => f.p.map((p) => p[2])));
  const belowDeck = faces.some((f) => f.p.every((p) => p[2] < 0)); // pillars/underside reach down
  return faces.length > 200 && topZ > 20 && belowDeck;
});
t.ok(
  'span boundaries are pinned as control points so a bridge start is never smoothed away',
  () => {
    const code = stripCode(
      readFileSync(new URL('../../src/space/roadModels.js', import.meta.url), 'utf8'),
    );
    const at = code.indexOf('function buildRoadFromProfile');
    const block = at < 0 ? '' : code.slice(at, at + 1200);
    return /kind !== S\[i - 1\]\.kind/.test(block);
  },
);

// ── the trunk tree runs on ROUTED cost, not the crow's ────────────────────
configure(TEMP_CFG);
t.ok('the tree avoids the doomed nearest pair -- a bay between the crow-closest cities', () => {
  // MEASURED bay, pinned: A and B sit 2400u apart across water that cannot be
  // routed at pad 500; C is farther from each than they are from each other,
  // so straight-line Prim picks A-B first (a drop + a reconnect), while
  // routed-cost Prim prices A-B Infinity and builds A-C, C-B with no drops.
  const A = { x: 3350, y: -7600, kind: 'city' };
  const B = { x: 5750, y: -7600, kind: 'city' };
  const C = { x: 4550, y: -4400, kind: 'city' };
  const net = buildNetwork([A, B, C], { pad: 500 });
  if (net.dropped.length !== 0) return false;
  const hw = net.links.filter((l) => l.cls === ROAD_CLASSES.highway);
  const pair = (l) => [l.a, l.b];
  const hasEdge = (u, v) => hw.some((l) => (l.a === u && l.b === v) || (l.a === v && l.b === u));
  return hw.length === 2 && hasEdge(A, C) && hasEdge(C, B) && !hasEdge(A, B);
});

// ── endpoint anchors: a gate meets its platform, not a step ────────────────
configure(BARREN_CFG);
t.ok('an anchored endpoint is exact and the profile ramps from it legally', () => {
  const r = planRoute(-900, 200, 900, -200, ROAD_CLASSES.road);
  if (!r.ok) return false;
  const g0 = probeTerrain(r.points[0][0], r.points[0][1], ROAD_CLASSES.road).z;
  const anchorA = g0 + 30;
  const prof = profileRoute(r.points, ROAD_CLASSES.road, { anchorA });
  const s0 = prof.samples[0];
  return (
    Math.abs(s0.roadZ - anchorA) < 1e-6 &&
    prof.stats.maxGrade <= ROAD_CLASSES.road.maxGrade * 1.02
  );
});
configure(TEMP_CFG);
t.ok('the water envelope still wins over a low anchor -- the approach ramps, the deck clears', () => {
  const prof = profileRoute(
    [
      [wet[0] - 700, wet[1]],
      [wet[0] + 700, wet[1]],
    ],
    ROAD_CLASSES.highway,
    { anchorA: WATER_LVL - 25 },
  );
  const decks = prof.samples.filter((q) => q.kind === 'bridge');
  return (
    decks.length > 0 &&
    allOf(decks, (q) => q.roadZ >= WATER_LVL + 12 - 0.01) &&
    prof.stats.maxGrade <= ROAD_CLASSES.highway.maxGrade * 1.02
  );
});

// ── the bank march covers eight axes ───────────────────────────────────────
t.ok('the far-bank march runs eight axes, tied to the source', () => {
  const code = stripCode(
    readFileSync(new URL('../../src/space/roadNetwork.js', import.meta.url), 'utf8'),
  );
  const at = code.indexOf('export function probeTerrain');
  const block = at < 0 ? '' : code.slice(at, at + 1600);
  return (block.match(/\[0\.9239, 0\.3827\]|\[0\.3827, 0\.9239\]|\[-0\.3827, 0\.9239\]|\[-0\.9239, 0\.3827\]/g) || []).length === 4;
});

t.done();
