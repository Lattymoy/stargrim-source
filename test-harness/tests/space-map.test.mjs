// Space Map Arc - Phase 1 data layer (pure). Determinism, galaxy
// morphologies, nested-seed integrity, node/system class consistency.

import { mixSeed, childSeed, makeRng } from '../../src/space/map/cosmosSeeds.js';
import { generateGalaxy, GALAXY_TYPES } from '../../src/space/map/galaxyGen.js';
import { generateSystem, getStarClassIds } from '../../src/space/systemGenerator.js';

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

// ── cosmos seeds ──
ok('mixSeed deterministic', mixSeed(1, 2, 3) === mixSeed(1, 2, 3));
ok(
  'mixSeed uint32',
  (() => {
    for (let i = 0; i < 1000; i++) {
      const h = mixSeed(i, i * 7, i * 131);
      if (!Number.isInteger(h) || h < 0 || h > 0xffffffff) return false;
    }
    return true;
  })(),
);
ok('mixSeed order-sensitive', mixSeed(1, 2) !== mixSeed(2, 1));
ok(
  'mixSeed input-sensitive (low collisions)',
  (() => {
    const seen = new Set();
    for (let i = 0; i < 5000; i++) seen.add(mixSeed(99, i));
    return seen.size > 4990;
  })(),
);
ok(
  'childSeed deterministic + per-salt distinct',
  (() => {
    if (childSeed(5, 9) !== childSeed(5, 9)) return false;
    const s = new Set();
    for (let i = 0; i < 2000; i++) s.add(childSeed(42, i));
    return s.size === 2000;
  })(),
);
ok(
  'makeRng deterministic + ranged',
  (() => {
    const a = makeRng(123);
    const b = makeRng(123);
    let sum = 0;
    for (let i = 0; i < 10000; i++) {
      const x = a();
      const y = b();
      if (x !== y || x < 0 || x >= 1) return false;
      sum += x;
    }
    const mean = sum / 10000;
    return mean > 0.46 && mean < 0.54;
  })(),
);

// ── galaxy generation ──
ok(
  'generateGalaxy fully deterministic',
  (() => {
    for (const seed of [0, 1, 77777, 999999, 31337]) {
      if (JSON.stringify(generateGalaxy(seed)) !== JSON.stringify(generateGalaxy(seed)))
        return false;
    }
    return true;
  })(),
);
ok(
  'all six types appear over seeds',
  (() => {
    const seen = new Set();
    for (let s = 0; s < 4000; s++) seen.add(generateGalaxy(s * 97 + 3).type);
    return GALAXY_TYPES.every((t) => seen.has(t));
  })(),
);

const STAR_CLASSES = getStarClassIds(); // stays in sync with the source (no drift)

ok(
  'every galaxy: valid bounded nodes',
  (() => {
    for (let s = 0; s < 1500; s++) {
      const g = generateGalaxy(s * 53 + 11);
      if (!GALAXY_TYPES.includes(g.type)) return false;
      if (g.nodeCount <= 0 || g.nodes.length !== g.nodeCount) return false;
      for (const n of g.nodes) {
        if (!Number.isFinite(n.x) || !Number.isFinite(n.y)) return false;
        if (Math.hypot(n.x, n.y) > 1.0001) return false;
        if (!Number.isInteger(n.systemSeed) || n.systemSeed < 0 || n.systemSeed > 0xffffffff)
          return false;
        if (!STAR_CLASSES.includes(n.starClass)) return false;
        if (n.mag < 0 || n.mag > 1) return false;
      }
    }
    return true;
  })(),
);

ok(
  'every galaxy has exactly one core node at the origin',
  (() => {
    for (let s = 0; s < 1500; s++) {
      const g = generateGalaxy(s * 53 + 11);
      const cores = g.nodes.filter((n) => n.core);
      if (cores.length !== 1) return false;
      if (cores[0].x !== 0 || cores[0].y !== 0) return false;
    }
    return true;
  })(),
);

ok(
  'regular systems sit outside the core keep-out (never crowd the centre)',
  (() => {
    const keepout = (type, p) => {
      const cr = p.coreRadius || 0;
      if (type === 'elliptical') return 0.14;
      if (type === 'ring') return Math.max(0.16, p.ringRadius - 0.18);
      return Math.max(0.13, cr * 1.6);
    };
    for (let s = 0; s < 1500; s++) {
      const g = generateGalaxy(s * 53 + 11);
      const ko = keepout(g.type, g.params);
      for (const n of g.nodes) {
        if (n.core) continue;
        if (Math.hypot(n.x, n.y) < ko - 1e-9) return false;
      }
    }
    return true;
  })(),
);

ok(
  'every system sits on galaxy structure (never off the sprite / in empty space)',
  (() => {
    for (let s = 0; s < 1500; s++) {
      const g = generateGalaxy(s * 53 + 11);
      const gShape = { type: g.type, params: g.params, orientation: g.orientation };
      for (const n of g.nodes) {
        if (n.core) continue;
        if (galaxyDensity(n.x, n.y, gShape) < 0.05) return false;
      }
    }
    return true;
  })(),
);

ok(
  'node systemSeeds unique within a galaxy',
  (() => {
    for (const seed of [1, 1234, 77777, 424242]) {
      const g = generateGalaxy(seed);
      if (new Set(g.nodes.map((n) => n.systemSeed)).size !== g.nodes.length) return false;
    }
    return true;
  })(),
);

ok(
  'hasBlackHole: bool, always for non-irregular',
  (() => {
    for (let s = 0; s < 3000; s++) {
      const g = generateGalaxy(s * 17 + 1);
      if (typeof g.hasBlackHole !== 'boolean') return false;
      if (g.type !== 'irregular' && g.hasBlackHole !== true) return false;
    }
    return true;
  })(),
);

ok(
  'different galaxy seeds -> different cosmos',
  (() => {
    const a = generateGalaxy(100);
    const b = generateGalaxy(101);
    return JSON.stringify(a.nodes[0]) !== JSON.stringify(b.nodes[0]);
  })(),
);

// ── the consistency invariant ──
ok(
  'node.starClass === the system its seed generates',
  (() => {
    let checked = 0;
    for (const seed of [7, 555, 77777, 31337, 909090]) {
      const g = generateGalaxy(seed);
      for (let i = 0; i < g.nodes.length; i += 17) {
        const n = g.nodes[i];
        if (generateSystem(n.systemSeed).center.class !== n.starClass) return false;
        checked++;
      }
    }
    return checked > 30;
  })(),
);

// ── per-type structural sanity ──
ok(
  'spiral/barred have arms, elliptical has none',
  (() => {
    let sp = 0;
    let el = 0;
    for (let s = 0; s < 4000 && (sp < 5 || el < 5); s++) {
      const g = generateGalaxy(s * 29 + 5);
      if (g.type === 'spiral') {
        if (g.params.armCount < 2) return false;
        sp++;
      }
      if (g.type === 'elliptical') {
        if (g.params.armCount !== 0 || g.params.ellipticity <= 0 || g.params.ellipticity > 1)
          return false;
        el++;
      }
    }
    return sp >= 5 && el >= 5;
  })(),
);
ok(
  'ring galaxies place a populated annulus',
  (() => {
    for (let s = 0; s < 6000; s++) {
      const g = generateGalaxy(s * 13 + 2);
      if (g.type !== 'ring') continue;
      if (g.params.ringRadius < 0.4) return false;
      const inRing = g.nodes.filter(
        (n) => Math.abs(Math.hypot(n.x, n.y) - g.params.ringRadius) < 0.18,
      ).length;
      return inRing > g.nodeCount * 0.4;
    }
    return false;
  })(),
);

// ── audit guards ──
ok(
  'aggregate star-class distribution matches weights',
  (() => {
    const want = {
      yellow_dwarf: 0.34,
      red_dwarf: 0.3,
      white_dwarf: 0.16,
      blue_giant: 0.12,
      red_giant: 0.08,
    };
    const cnt = {};
    let n = 0;
    for (let s = 0; s < 1500; s++) {
      for (const node of generateGalaxy(s * 53 + 11).nodes) {
        cnt[node.starClass] = (cnt[node.starClass] || 0) + 1;
        n++;
      }
    }
    for (const k of Object.keys(want)) {
      if (Math.abs((cnt[k] || 0) / n - want[k]) > 0.02) return false;
    }
    return true;
  })(),
);

ok(
  'no node escapes the unit disc (rim soft-clamp holds)',
  (() => {
    let maxR = 0;
    for (let s = 0; s < 2000; s++) {
      for (const node of generateGalaxy(s * 131 + 9).nodes) {
        const r = Math.hypot(node.x, node.y);
        if (r > maxR) maxR = r;
      }
    }
    return maxR < 1.0;
  })(),
);

ok(
  'per-type params stay in range',
  (() => {
    const seen = new Set();
    for (let s = 0; s < 6000 && seen.size < 6; s++) {
      const g = generateGalaxy(s * 29 + 5);
      const p = g.params;
      if (p.armTwist < 2.5 || p.armTwist > 5.5) return false;
      if (g.type === 'spiral' && (p.armCount < 2 || p.armCount > 4)) return false;
      if (g.type === 'barred' && (p.armCount !== 2 || p.barLength < 0.22 || p.barLength > 0.42))
        return false;
      if (g.type !== 'barred' && p.barLength !== 0) return false;
      if (g.type === 'ring' && (p.ringRadius < 0.5 || p.ringRadius > 0.75)) return false;
      if (g.type !== 'ring' && p.ringRadius !== 0) return false;
      if (
        g.type === 'elliptical' &&
        (p.coreRadius !== 0 || p.ellipticity < 0.45 || p.ellipticity > 0.95)
      )
        return false;
      if (g.type === 'lenticular' && (p.ellipticity < 0.9 || p.ellipticity > 1.0)) return false;
      if (g.type === 'irregular' && (p.clumps.length < 2 || p.clumps.length > 5)) return false;
      if (g.type !== 'irregular' && p.clumps.length !== 0) return false;
      seen.add(g.type);
    }
    return seen.size === 6;
  })(),
);

ok(
  'galaxy names unique per seed (base36)',
  (() => {
    const names = new Set();
    for (let s = 0; s < 5000; s++) names.add(generateGalaxy(s * 7 + 1).name);
    return names.size === 5000;
  })(),
);

// ── galaxy density field (Phase 2 renderer core) ──
import { galaxyDensity } from '../../src/space/map/galaxyRender.js';

ok('galaxyDensity finite, >=0, zero outside the disc (all types)', () => {
  for (const t of GALAXY_TYPES) {
    let g = null;
    for (let s = 0; s < 9999 && !g; s++) {
      const c = generateGalaxy(s, t);
      if (c.type === t) g = c;
    }
    if (!g) return false;
    for (let i = 0; i < 3000; i++) {
      const a = (i / 3000) * Math.PI * 2;
      const rad = ((i * 7) % 130) / 100; // 0..1.3
      const d = galaxyDensity(rad * Math.cos(a), rad * Math.sin(a), g);
      if (!Number.isFinite(d) || d < 0) return false;
      if (rad > 1.05 && d !== 0) return false;
    }
  }
  return true;
});

ok('galaxyDensity: disc cores bright, ring core dim vs annulus', () => {
  const get = (t) => {
    for (let s = 0; s < 9999; s++) {
      const c = generateGalaxy(s, t);
      if (c.type === t) return c;
    }
    return null;
  };
  const sp = get('spiral');
  if (galaxyDensity(0, 0, sp) < 0.5) return false;
  const el = get('elliptical');
  if (galaxyDensity(0, 0, el) < 0.5) return false;
  const ring = get('ring');
  const centerD = galaxyDensity(0, 0, ring);
  // sample the annulus at ringRadius
  let annMax = 0;
  for (let a = 0; a < Math.PI * 2; a += 0.2) {
    annMax = Math.max(
      annMax,
      galaxyDensity(
        ring.params.ringRadius * Math.cos(a),
        ring.params.ringRadius * Math.sin(a),
        ring,
      ),
    );
  }
  return annMax > centerD;
});

ok('galaxyDensity deterministic', () => {
  const g = generateGalaxy(77777, 'barred');
  return galaxyDensity(0.3, -0.4, g) === galaxyDensity(0.3, -0.4, g);
});

// ── universe field (Phase 3) ──
import { universeChunk, queryUniverse, CHUNK } from '../../src/space/map/universeGen.js';
import { galaxyTypeOf } from '../../src/space/map/galaxyGen.js';

ok('galaxyTypeOf matches generateGalaxy.type', () => {
  for (let s = 0; s < 4000; s++) {
    if (galaxyTypeOf(s * 131 + 7) !== generateGalaxy(s * 131 + 7).type) return false;
  }
  return true;
});

ok('universeChunk deterministic + valid (incl negative coords)', () => {
  for (const [cx, cy] of [
    [0, 0],
    [3, -2],
    [-5, -7],
    [99, 4],
  ]) {
    const a = universeChunk(42, cx, cy);
    const b = universeChunk(42, cx, cy);
    if (JSON.stringify(a) !== JSON.stringify(b)) return false;
    if (a.length < 1 || a.length > 3) return false;
    for (const n of a) {
      if (!Number.isInteger(n.galaxySeed) || n.galaxySeed < 0 || n.galaxySeed > 0xffffffff)
        return false;
      if (!GALAXY_TYPES.includes(n.type)) return false;
      if (n.x < cx * CHUNK || n.x > (cx + 1) * CHUNK) return false;
      if (n.y < cy * CHUNK || n.y > (cy + 1) * CHUNK) return false;
      if (n.radius <= 0 || n.mag < 0 || n.mag > 1) return false;
    }
  }
  return true;
});

ok('queryUniverse returns in-bounds, non-trivial, reproducible', () => {
  const a = queryUniverse(42, -6, -6, 6, 6);
  const b = queryUniverse(42, -6, -6, 6, 6);
  if (a.length !== b.length || a.length < 10) return false;
  return a.every((n) => n.x >= -6.5 && n.x <= 6.5 && n.y >= -6.5 && n.y <= 6.5);
});

ok('different universe seeds -> different fields', () => {
  return JSON.stringify(universeChunk(1, 0, 0)) !== JSON.stringify(universeChunk(2, 0, 0));
});

console.log(`space-map: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
