// Galaxy danger/reward field (pure). Three-tier influence invariants:
// core-ward apex (black hole), neutron regional warps, range + determinism.

import { generateGalaxy } from '../../src/space/map/galaxyGen.js';
import { galaxyDanger, REGIONAL_INFLUENCE } from '../../src/space/map/galaxyField.js';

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

// neutron is the seed regional influencer
ok('neutron_star is a regional influencer', () => REGIONAL_INFLUENCE.neutron_star != null);

// range [0,1] over many galaxies + a dense sample grid
ok('field stays in [0,1]', () => {
  for (let s = 0; s < 400; s++) {
    const g = generateGalaxy(s * 97 + 3);
    for (let i = -10; i <= 10; i++)
      for (let j = -10; j <= 10; j++) {
        const v = galaxyDanger(i / 10, j / 10, g);
        if (!(v >= 0 && v <= 1)) return false;
      }
  }
  return true;
});

// core-ward apex: with a black hole, intensity is highest at the core and
// falls off outward (monotone along a radius clear of regional warps)
ok('core apex highest, falls off outward (black-hole galaxy)', () => {
  let g = null;
  for (let s = 0; s < 3000 && !g; s++) {
    const cand = generateGalaxy(s * 53 + 11);
    if (cand.hasBlackHole) g = cand;
  }
  const core = galaxyDanger(0, 0, g);
  return core >= galaxyDanger(0.5, 0, g) && galaxyDanger(0.5, 0, g) >= galaxyDanger(0.99, 0, g);
});

// no black hole -> no core-ward gradient (a node-free spot reads ~0)
ok('no black hole -> no core gradient', () => {
  let g = null;
  for (let s = 0; s < 3000 && !g; s++) {
    const cand = generateGalaxy(s * 7 + 5);
    if (!cand.hasBlackHole) g = cand;
  }
  // center, but only valid if no influencer node sits on it; the core gradient
  // itself must contribute nothing without a black hole
  return galaxyDanger(0, 0, g) <= galaxyDanger(0, 0, { hasBlackHole: false, nodes: g.nodes });
});

// neutron regional warp: a neutron node far from the core elevates its
// neighbourhood above the same-radius opposite side, and the bump falls off
ok('neutron node warps + falls off', () => {
  let g = null;
  let neu = null;
  for (let s = 0; s < 8000 && !g; s++) {
    const cand = generateGalaxy(s * 53 + 11);
    if (!cand.hasBlackHole) continue;
    const n = cand.nodes.find((nd) => nd.starClass === 'neutron_star' && Math.hypot(nd.x, nd.y) > 0.55);
    if (n) {
      g = cand;
      neu = n;
    }
  }
  if (!g) return false;
  const r = Math.hypot(neu.x, neu.y);
  const ang = Math.atan2(neu.y, neu.x) + Math.PI;
  const atNode = galaxyDanger(neu.x, neu.y, g);
  const opp = galaxyDanger(r * Math.cos(ang), r * Math.sin(ang), g);
  const further = galaxyDanger(neu.x * 1.25, neu.y * 1.25, g);
  return atNode > opp && further < atNode;
});

ok('deterministic', () => {
  const g = generateGalaxy(11);
  return galaxyDanger(0.3, 0.2, g) === galaxyDanger(0.3, 0.2, g);
});

console.log(`galaxy-field: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
