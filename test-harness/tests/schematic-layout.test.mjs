// System schematic layout (pure geometry) + the ecosystem band model.
// Determinism, orbital-order placement, no-overlap, moon sub-columns, gate
// terminus, band contiguity + spatial consistency with orbit classification,
// bounds containment, and forward-proofing to dense systems.
// See docs/bible/02-Roadmap/System Schematic Arc.md (Piece 2).

import { generateSystem } from '../../src/space/systemGenerator.js';
import { layoutSystem, LAYOUT_DEFAULTS } from '../../src/space/map/schematicLayout.js';
import { habitableBand, classifyOrbit, hasHabitableBand } from '../../src/space/ecosystem.js';
import {
  fitView,
  hitTest,
  describeBody,
  findBodyById,
  focusPanX,
  clampPanX,
  panLimitsX,
} from '../../src/space/map/schematicRender.js';

let pass = 0;
let fail = 0;
const ok = (n, c) => {
  if (typeof c === 'function') c = c();
  if (c) pass++;
  else {
    fail++;
    console.error('FAIL:', n);
  }
};
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// ── ecosystem ──
ok('habitableBand scales with reach', () => {
  const a = habitableBand('yellow_dwarf', 1000);
  return a && Math.abs(a.inner - 450) < 1e-6 && Math.abs(a.outer - 720) < 1e-6;
});
ok('red dwarf band tighter + closer than yellow', () => {
  const r = habitableBand('red_dwarf', 1000);
  const y = habitableBand('yellow_dwarf', 1000);
  return r.inner < y.inner && r.outer < y.outer;
});
ok(
  'neutron star has no band -> hostile',
  () =>
    habitableBand('neutron_star', 1000) === null &&
    !hasHabitableBand('neutron_star') &&
    classifyOrbit(500, 'neutron_star', 1000) === 'hostile',
);
ok('classifyOrbit zones', () => {
  const ref = 1000; // yellow band [450,720]
  return (
    classifyOrbit(200, 'yellow_dwarf', ref) === 'scorched' &&
    classifyOrbit(600, 'yellow_dwarf', ref) === 'habitable' &&
    classifyOrbit(900, 'yellow_dwarf', ref) === 'frozen'
  );
});
ok('unknown class falls back to a band', () => habitableBand('weird_class', 1000) !== null);

// ── layout determinism ──
ok('layout deterministic', () =>
  eq(layoutSystem(generateSystem(7)), layoutSystem(generateSystem(7))),
);

// ── orbital order + no horizontal overlap ──
ok('nodes in orbital order, x strictly increasing', () => {
  for (let s = 0; s < 300; s++) {
    const L = layoutSystem(generateSystem(s));
    for (let i = 1; i < L.nodes.length; i++) {
      if (L.nodes[i].orbitRadius < L.nodes[i - 1].orbitRadius) return false;
      if (L.nodes[i].x <= L.nodes[i - 1].x) return false;
    }
  }
  return true;
});
ok('adjacent nodes never overlap horizontally', () => {
  for (let s = 0; s < 300; s++) {
    const L = layoutSystem(generateSystem(s));
    for (let i = 1; i < L.nodes.length; i++) {
      const gap = L.nodes[i].x - L.nodes[i - 1].x;
      if (gap < L.nodes[i].r + L.nodes[i - 1].r) return false;
    }
    // star vs first node
    if (L.nodes.length) {
      const gap = L.nodes[0].x - L.star.x;
      if (gap < L.nodes[0].r + L.star.r) return false;
    }
  }
  return true;
});

// ── moon sub-columns ──
ok('moons hang below spine in parent column, stacked, stems consistent', () => {
  for (let s = 0; s < 400; s++) {
    const L = layoutSystem(generateSystem(s));
    for (const n of L.nodes) {
      let prevBottom = n.y + n.r;
      for (const m of n.moons) {
        if (m.x !== n.x) return false; // same column
        if (m.y - m.r <= n.y) return false; // below the spine/parent
        if (m.stemFromY !== n.y + n.r) return false; // stem from parent edge
        if (Math.abs(m.stemToY - (m.y - m.r)) > 1e-6) return false; // stem to moon top
        if (m.y - m.r < prevBottom - 1e-6) return false; // no overlap with previous
        prevBottom = m.y + m.r;
      }
    }
  }
  return true;
});

// ── gate terminus ──
ok('gate sits at the far right of the spine', () => {
  for (let s = 0; s < 200; s++) {
    const L = layoutSystem(generateSystem(s));
    if (!L.gate) continue;
    const lastX = L.nodes.length ? L.nodes[L.nodes.length - 1].x : L.star.x;
    if (L.gate.x <= lastX) return false;
  }
  return true;
});

// ── bands: contiguous, ordered, cover [minX,maxX] ──
ok('bands tile [minX,maxX] contiguously', () => {
  for (let s = 0; s < 300; s++) {
    const L = layoutSystem(generateSystem(s));
    if (!L.bands.length) return false;
    if (Math.abs(L.bands[0].xFrom - L.bounds.minX) > 1e-6) return false;
    if (Math.abs(L.bands[L.bands.length - 1].xTo - L.bounds.maxX) > 1e-6) return false;
    for (let i = 1; i < L.bands.length; i++) {
      if (Math.abs(L.bands[i].xFrom - L.bands[i - 1].xTo) > 1e-6) return false; // contiguous
    }
    for (const b of L.bands) if (b.xTo < b.xFrom - 1e-6) return false; // non-negative width
  }
  return true;
});

// ── band <-> orbit classification spatial consistency ──
ok('each node sits in the band matching its orbit classification', () => {
  for (let s = 0; s < 300; s++) {
    const sys = generateSystem(s);
    const L = layoutSystem(sys);
    const cls = sys.center.class;
    for (const n of L.nodes) {
      const zone = classifyOrbit(n.orbitRadius, cls, L.refRadius);
      // find the band containing n.x (inclusive)
      const band = L.bands.find((b) => n.x >= b.xFrom - 1e-6 && n.x <= b.xTo + 1e-6);
      if (!band) return false;
      // habitable nodes must land in the habitable band; scorched/frozen likewise.
      // (boundary nodes can touch two bands; require the matching kind to be one of them)
      const touching = L.bands
        .filter((b) => n.x >= b.xFrom - 1e-3 && n.x <= b.xTo + 1e-3)
        .map((b) => b.kind);
      if (!touching.includes(zone)) {
        console.error('  seed', s, 'node', n.name, 'zone', zone, 'bands', touching);
        return false;
      }
    }
  }
  return true;
});

// ── bounds containment ──
ok('all elements fit within bounds', () => {
  for (let s = 0; s < 300; s++) {
    const L = layoutSystem(generateSystem(s));
    const within = (x, y, r) =>
      x - r >= L.bounds.minX - 1e-6 &&
      x + r <= L.bounds.maxX + 1e-6 &&
      y - r >= L.bounds.minY - 1e-6 &&
      y + r <= L.bounds.maxY + 1e-6;
    if (!within(L.star.x, L.star.y, L.star.r)) return false;
    for (const n of L.nodes) {
      if (!within(n.x, n.y, n.r)) return false;
      for (const m of n.moons) if (!within(m.x, m.y, m.r)) return false;
    }
    if (L.gate && !within(L.gate.x, L.gate.y, L.gate.r)) return false;
    if (L.belt && !within(L.belt.x, L.belt.y, L.belt.r)) return false;
  }
  return true;
});

// ── sparse system (1 planet, no moon, no gate) ──
ok('sparse system lays out cleanly', () => {
  const sys = {
    seed: 1,
    name: 'SOLO-1',
    center: { id: 'star_1', class: 'yellow_dwarf', size: 60, color: [240, 220, 100] },
    planets: [
      {
        id: 'planet_0',
        name: 'Lone',
        type: 'barren',
        typeName: 'Barren',
        size: 70,
        color: [110, 100, 90],
        orbitRadius: 300,
      },
    ],
  };
  const L = layoutSystem(sys);
  return L.nodes.length === 1 && L.gate === null && L.bands.length >= 1 && L.bounds.w > 0;
});

// ── empty system (star only) ──
ok('star-only system lays out cleanly', () => {
  const L = layoutSystem({
    seed: 2,
    name: 'EMPTY',
    center: { class: 'red_dwarf', size: 40, color: [255, 120, 90] },
    planets: [],
  });
  return L.nodes.length === 0 && L.bands.length >= 1 && L.bounds.w > 0;
});

// ── forward-proof: dense system, multi-moon ──
ok('dense system (10 planets, multi-moon) lays out without overlap', () => {
  const planets = [];
  for (let i = 0; i < 10; i++) {
    const moons = [];
    const nm = i % 3; // 0,1,2 moons
    for (let j = 0; j < nm; j++)
      moons.push({
        id: `moon_${i}_${j}`,
        name: `M${i}${j}`,
        size: 25 + j * 5,
        color: [120, 120, 110],
        orbitRadius: 20 + j * 10,
      });
    planets.push({
      id: `planet_${i}`,
      name: `P${i}`,
      type: 'barren',
      typeName: 'Barren',
      size: 40 + i * 8,
      color: [120, 110, 100],
      orbitRadius: 150 + i * 90,
      moons,
    });
  }
  const sys = {
    seed: 99,
    name: 'DENSE',
    center: { id: 'star_99', class: 'blue_giant', size: 68, color: [150, 180, 255] },
    planets,
    stargate: { id: 'gate_99', name: 'DENSE Bridge', x: 0, y: 1100 },
  };
  let threw = false;
  let L;
  try {
    L = layoutSystem(sys);
  } catch {
    threw = true;
  }
  if (threw || !L) return false;
  if (L.nodes.length !== 10) return false;
  for (let i = 1; i < L.nodes.length; i++)
    if (L.nodes[i].x - L.nodes[i - 1].x < L.nodes[i].r + L.nodes[i - 1].r) return false;
  // total moons == 0+1+2+0+1+2+0+1+2+0 = 9
  const totalMoons = L.nodes.reduce((s, n) => s + n.moons.length, 0);
  return totalMoons === 9 && L.gate && L.gate.x > L.nodes[9].x;
});

// ── belt placement (between correct neighbors via radius->x) ──
ok('belt lands between the nodes bracketing its orbit', () => {
  const sys = {
    seed: 3,
    name: 'BELTSYS',
    center: { id: 'star_3', class: 'yellow_dwarf', size: 60, color: [240, 220, 100] },
    planets: [
      {
        id: 'planet_0',
        name: 'In',
        type: 'scorched',
        typeName: 'Scorched',
        size: 60,
        color: [190, 90, 55],
        orbitRadius: 200,
      },
      {
        id: 'planet_1',
        name: 'Out',
        type: 'ice',
        typeName: 'Ice',
        size: 70,
        color: [150, 200, 230],
        orbitRadius: 800,
      },
    ],
    asteroidBelt: { orbitRadius: 500, width: 60, density: 30 },
  };
  const L = layoutSystem(sys);
  if (!L.belt) return false;
  // belt orbit 500 is between planet orbits 200 and 800 -> belt.x between their x
  return L.belt.x > L.nodes[0].x && L.belt.x < L.nodes[1].x;
});

// ── fitView (pure view transform) ──
ok('fitView left-anchor places minX at pad', () => {
  const b = { minX: 0, minY: 0, maxX: 400, maxY: 100, w: 400, h: 100 };
  return fitView(b, 200, 120, { zoom: 2, align: 'left', pad: 8 }).toX(0) === 8;
});
ok('fitView fit mode picks the smaller axis ratio', () => {
  const b = { minX: 0, minY: 0, maxX: 400, maxY: 100, w: 400, h: 100 };
  const v = fitView(b, 200, 120, { pad: 0 });
  return Math.abs(v.zoom - Math.min(200 / 400, 120 / 100)) < 1e-6;
});
ok('fitView panPxX shifts horizontally', () => {
  const b = { minX: 0, minY: 0, maxX: 400, maxY: 100, w: 400, h: 100 };
  const a = fitView(b, 200, 120, { zoom: 2, align: 'left', pad: 8, panPxX: 0 }).toX(0);
  const c = fitView(b, 200, 120, { zoom: 2, align: 'left', pad: 8, panPxX: -50 }).toX(0);
  return c - a === -50;
});
ok('fitView toX/toY are linear in zoom', () => {
  const b = { minX: 10, minY: 5, maxX: 110, maxY: 55, w: 100, h: 50 };
  const v = fitView(b, 300, 200, { zoom: 3, align: 'left' });
  return (
    Math.abs(v.toX(20) - (v.toX(10) + 10 * 3)) < 1e-6 &&
    Math.abs(v.toY(15) - (v.toY(5) + 10 * 3)) < 1e-6
  );
});

// ── station docking (in the satellite sub-column below the spine) ──
ok('station hangs below its parent, same column, stem from parent bottom', () => {
  for (let s = 0; s < 400; s++) {
    const sys = generateSystem(s);
    if (!sys.station) continue;
    const L = layoutSystem(sys);
    if (!L.station) return false;
    const parent = L.nodes.find((n) => n.id === L.station.parentId);
    if (!parent) return false;
    if (L.station.x !== parent.x) return false; // same column
    if (L.station.y - L.station.r <= parent.y + parent.r) return false; // below the planet
    if (L.station.stemFromY !== parent.y + parent.r) return false; // stem from parent bottom
    if (Math.abs(L.station.stemToY - (L.station.y - L.station.r)) > 1e-6) return false;
    if (parent.stationId !== L.station.id) return false; // back-reference
  }
  return true;
});
ok('station + moons share the column without overlapping', () => {
  for (let s = 0; s < 400; s++) {
    const sys = generateSystem(s);
    if (!sys.station) continue;
    const L = layoutSystem(sys);
    if (!L.station) continue;
    const parent = L.nodes.find((n) => n.id === L.station.parentId);
    if (!parent || !parent.moons.length) continue;
    // station is placed first (nearest the planet); each moon sits below it
    for (const m of parent.moons) {
      if (m.y - m.r < L.station.y + L.station.r - 1e-6) return false;
    }
  }
  return true;
});
ok('station fits within bottom bounds', () => {
  for (let s = 0; s < 400; s++) {
    const sys = generateSystem(s);
    if (!sys.station) continue;
    const L = layoutSystem(sys);
    if (!L.station) continue;
    if (L.station.y + L.station.r > L.bounds.maxY + 1e-6) return false;
  }
  return true;
});
ok('no station -> layout.station is null', () => {
  const L = layoutSystem({
    seed: 5,
    name: 'NO',
    center: { class: 'yellow_dwarf', size: 60, color: [240, 220, 100] },
    planets: [
      {
        id: 'planet_0',
        name: 'A',
        type: 'barren',
        typeName: 'Barren',
        size: 60,
        color: [120, 110, 100],
        orbitRadius: 300,
      },
    ],
  });
  return L.station === null;
});

// ── selection: hitTest + describeBody + findBodyById ──
ok('findBodyById finds star, planet, moon, station, gate', () => {
  for (let s = 0; s < 200; s++) {
    const sys = generateSystem(s);
    const L = layoutSystem(sys);
    if (findBodyById(L, L.star.id) !== L.star) return false;
    for (const n of L.nodes) {
      if (findBodyById(L, n.id) !== n) return false;
      for (const m of n.moons) if (findBodyById(L, m.id) !== m) return false;
    }
    if (L.station && findBodyById(L, L.station.id) !== L.station) return false;
    if (L.gate && findBodyById(L, L.gate.id) !== L.gate) return false;
    if (findBodyById(L, 'nope') !== null) return false;
  }
  return true;
});
ok('hitTest hits a planet at its center, misses far away', () => {
  const L = layoutSystem(generateSystem(7));
  const W = 400;
  const H = 200;
  const view = fitView(L.bounds, W, H, { zoom: 2, align: 'left', pad: 8 });
  const n = L.nodes[1];
  const cx = view.toX(n.x);
  const cy = view.toY(n.y);
  const hit = hitTest(L, view, cx, cy);
  if (!hit || hit.id !== n.id) return false;
  // a point far below the spine hits nothing
  return hitTest(L, view, cx, cy + 9999) === null;
});
ok('hitTest returns the closest body when two are near', () => {
  const L = layoutSystem(generateSystem(7));
  const view = fitView(L.bounds, 400, 200, { zoom: 2, align: 'left', pad: 8 });
  const a = L.nodes[0];
  const cx = view.toX(a.x);
  const cy = view.toY(a.y);
  const hit = hitTest(L, view, cx + 1, cy + 1);
  return hit && hit.id === a.id;
});
ok('hitTest gives tiny moons a minimum touch radius', () => {
  // find a system with a moon, tap a few px off the moon center — should still hit
  for (let s = 0; s < 200; s++) {
    const L = layoutSystem(generateSystem(s));
    const moon = L.nodes.flatMap((n) => n.moons)[0];
    if (!moon) continue;
    const view = fitView(L.bounds, 400, 300, { zoom: 2, align: 'left', pad: 8 });
    const cx = view.toX(moon.x);
    const cy = view.toY(moon.y);
    const hit = hitTest(L, view, cx + 10, cy); // 10px off, within minTouch 14
    return hit && hit.id === moon.id;
  }
  return true; // no moon found in range — vacuously ok
});
ok('describeBody planet reports zone verdict from orbit (not type)', () => {
  for (let s = 0; s < 200; s++) {
    const sys = generateSystem(s);
    const L = layoutSystem(sys);
    for (const n of L.nodes) {
      const d = describeBody(n, L, sys);
      if (!d || d.kind !== 'planet') return false;
      const zoneRow = d.rows.find((r) => r.k === 'ZONE');
      if (!zoneRow) return false;
      const expected = classifyOrbit(n.orbitRadius, sys.center.class, L.refRadius);
      // verdict label must match the orbit's zone, regardless of planet type
      const map = {
        scorched: 'SCORCHED ZONE',
        habitable: 'HABITABLE ZONE',
        frozen: 'FROZEN ZONE',
        hostile: 'HOSTILE SYSTEM',
      };
      if (zoneRow.v !== map[expected]) return false;
    }
  }
  return true;
});
ok('describeBody covers star / moon / station / gate', () => {
  const sys = generateSystem(6); // has a station
  const L = layoutSystem(sys);
  const star = describeBody(L.star, L, sys);
  if (!star || star.kind !== 'star') return false;
  const moon = L.nodes.flatMap((n) => n.moons)[0];
  if (moon && describeBody(moon, L, sys).kind !== 'moon') return false;
  if (L.station && describeBody(L.station, L, sys).kind !== 'station') return false;
  if (L.gate && describeBody(L.gate, L, sys).kind !== 'stargate') return false;
  return describeBody(null, L, sys) === null;
});

// ── pan / focus-centring math ──
ok('clampPanX keeps pan within [minPan, 0]', () => {
  const L = layoutSystem(generateSystem(7));
  const W = 300;
  const z = 2;
  const { minPan } = panLimitsX(L.bounds, W, z);
  return (
    clampPanX(5, L.bounds, W, z) === 0 &&
    clampPanX(minPan - 999, L.bounds, W, z) === minPan &&
    clampPanX(minPan / 2, L.bounds, W, z) === minPan / 2
  );
});
ok('focusPanX centres a body when interior (within clamp)', () => {
  const L = layoutSystem(generateSystem(7));
  const W = 300;
  const z = 2;
  const pad = 8;
  // pick a middle body so the centred target is inside the clamp range
  const n = L.nodes[Math.floor(L.nodes.length / 2)];
  const pan = focusPanX(L.bounds, n.x, W, z, { focusFrac: 0.5, pad });
  const { minPan, maxPan } = panLimitsX(L.bounds, W, z);
  if (pan < minPan - 1e-6 || pan > maxPan + 1e-6) return false;
  // if not clamped, the body lands at ~W/2
  if (pan > minPan + 1e-6 && pan < maxPan - 1e-6) {
    const screenX = pad - L.bounds.minX * z + pan + n.x * z;
    if (Math.abs(screenX - W / 2) > 1) return false;
  }
  return true;
});
ok('focusPanX result is always within pan limits', () => {
  for (let s = 0; s < 200; s++) {
    const L = layoutSystem(generateSystem(s));
    const W = 280;
    const z = 2.0;
    const { minPan, maxPan } = panLimitsX(L.bounds, W, z);
    for (const n of L.nodes) {
      const pan = focusPanX(L.bounds, n.x, W, z);
      if (pan < minPan - 1e-6 || pan > maxPan + 1e-6) return false;
    }
    // star + gate too
    if (L.gate && focusPanX(L.bounds, L.gate.x, W, z) < minPan - 1e-6) return false;
  }
  return true;
});

// ── belt selection (Piece 6 audit: belt is now visible, so it must be tappable) ──
ok('belt has an id + is found by findBodyById', () => {
  for (let s = 0; s < 200; s++) {
    const L = layoutSystem(generateSystem(s));
    if (!L.belt) continue;
    if (!L.belt.id) return false;
    if (findBodyById(L, L.belt.id) !== L.belt) return false;
  }
  return true;
});
ok('hitTest hits the belt along its span on the spine', () => {
  for (let s = 0; s < 200; s++) {
    const sys = generateSystem(s);
    const L = layoutSystem(sys);
    if (!L.belt) continue;
    const view = fitView(L.bounds, 400, 200, { zoom: 2, align: 'left', pad: 8 });
    const midX = view.toX((L.belt.xFrom + L.belt.xTo) / 2);
    const spineY = view.toY(L.belt.y);
    const hit = hitTest(L, view, midX, spineY);
    // a planet could be nearer if the belt span overlaps it; accept belt OR a body, but
    // the belt midpoint sits between planets so it should be the belt
    return hit && hit.kind === 'belt';
  }
  return true;
});
ok('describeBody belt reports ASTEROID BELT + orbit', () => {
  for (let s = 0; s < 200; s++) {
    const L = layoutSystem(generateSystem(s));
    if (!L.belt) continue;
    const d = describeBody(L.belt, L, generateSystem(s));
    if (!d || d.kind !== 'belt') return false;
    if (!d.rows.find((r) => r.v === 'ASTEROID BELT')) return false;
    return true;
  }
  return true;
});

console.log(`\nschematic-layout: ${pass} passed, ${fail} failed`);
if (fail > 0) process.exit(1);
