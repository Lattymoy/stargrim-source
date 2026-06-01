// ─────────────────────────────────────────────────────────────
// Galaxy generator (data layer, pure)
//
// galaxySeed -> a deterministic galaxy: a TYPE (the real morphologies)
// shaping the layout of navigable system-nodes inside a unit disc,
// structural params shared with the renderer (arms, bulge, bar, ring,
// clumps, ellipticity), and a central black hole for all but some
// irregulars. Each node carries the systemSeed it descends into and
// the star class generateSystem() will pick for it (via the shared
// pickStarClass), so the node sprite matches the real system.
//
// Navigable nodes only - the dense decorative star-dust of the galaxy
// body is a render-time concern that reuses these same params.
// See [[Space Map Arc]].
// ─────────────────────────────────────────────────────────────

import { makeRng, childSeed } from './cosmosSeeds.js';
import { pickStarClass } from '../systemGenerator.js';
// galaxyDensity is a pure fn of {type, params, orientation}. galaxyRender imports
// this module, so this is a cycle — safe because it's only called inside functions
// (generateGalaxy), never at module-eval time.
import { galaxyDensity } from './galaxyRender.js';

/** The real galaxy morphologies the map can represent. */
export const GALAXY_TYPES = ['spiral', 'barred', 'elliptical', 'lenticular', 'irregular', 'ring'];

// Spirals + ellipticals dominate the real universe; rings are rare.
const TYPE_WEIGHTS = {
  spiral: 0.26,
  barred: 0.24,
  elliptical: 0.18,
  lenticular: 0.12,
  irregular: 0.12,
  ring: 0.08,
};

function pickType(rng) {
  const r = rng();
  let c = 0;
  for (const [t, w] of Object.entries(TYPE_WEIGHTS)) {
    c += w;
    if (r < c) return t;
  }
  return 'spiral';
}

// Standard-normal sample from two uniforms (deterministic Box-Muller).
function gauss(rng) {
  let u = 0;
  let v = 0;
  while (u === 0) u = rng();
  while (v === 0) v = rng();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

function clampDisc(x, y) {
  const r = Math.hypot(x, y);
  if (r <= 0.92) return [x, y];
  // Soft-compress the outer band so overflow spreads through [0.92, 1.0)
  // by how far it overshot, instead of hard-pinning a false rim at r=1.
  const r2 = 0.92 + 0.08 * (1 - Math.exp(-(r - 0.92) * 3));
  const k = r2 / r;
  return [x * k, y * k];
}

function baseCount(type, rng) {
  const r = rng();
  switch (type) {
    case 'spiral':
      return Math.round(110 + r * 80);
    case 'barred':
      return Math.round(100 + r * 80);
    case 'elliptical':
      return Math.round(130 + r * 90);
    case 'lenticular':
      return Math.round(85 + r * 60);
    case 'irregular':
      return Math.round(50 + r * 55);
    case 'ring':
      return Math.round(75 + r * 55);
    default:
      return 120;
  }
}

function buildParams(type, rng) {
  const armCount = type === 'barred' ? 2 : type === 'spiral' ? 2 + Math.floor(rng() * 3) : 0;
  const armTwist = 2.5 + rng() * 3;
  const coreRadius = type === 'elliptical' ? 0 : 0.1 + rng() * 0.1;
  const barLength = type === 'barred' ? 0.22 + rng() * 0.2 : 0;
  const ellipticity =
    type === 'elliptical' ? 0.45 + rng() * 0.5 : type === 'lenticular' ? 0.9 + rng() * 0.1 : 1;
  const ringRadius = type === 'ring' ? 0.5 + rng() * 0.25 : 0;
  const clumps = [];
  if (type === 'irregular') {
    const n = 2 + Math.floor(rng() * 4);
    for (let i = 0; i < n; i++) {
      clumps.push({
        cx: (rng() * 2 - 1) * 0.6,
        cy: (rng() * 2 - 1) * 0.6,
        spread: 0.12 + rng() * 0.22,
      });
    }
  }
  return { armCount, armTwist, coreRadius, barLength, ellipticity, ringRadius, clumps };
}

function placeNode(type, params, orientation, rng) {
  // Central bulge fraction (shared by disc morphologies).
  if ((type === 'spiral' || type === 'barred' || type === 'lenticular') && rng() < 0.18) {
    const br = Math.abs(gauss(rng)) * params.coreRadius;
    const ba = rng() * Math.PI * 2;
    return clampDisc(br * Math.cos(ba), br * Math.sin(ba));
  }

  if (type === 'spiral') {
    const arm = Math.floor(rng() * params.armCount);
    const t = Math.pow(rng(), 0.6);
    const armBase = orientation + arm * ((Math.PI * 2) / params.armCount);
    const theta = armBase + params.armTwist * t + gauss(rng) * ((1 - t) * 0.5 + 0.08);
    const r = Math.max(0, t + gauss(rng) * 0.03);
    return clampDisc(r * Math.cos(theta), r * Math.sin(theta));
  }

  if (type === 'barred') {
    const t = Math.pow(rng(), 0.6);
    if (t < params.barLength) {
      const along = (rng() * 2 - 1) * params.barLength;
      const across = gauss(rng) * 0.04;
      const x = along * Math.cos(orientation) - across * Math.sin(orientation);
      const y = along * Math.sin(orientation) + across * Math.cos(orientation);
      return clampDisc(x, y);
    }
    const end = rng() < 0.5 ? 1 : -1;
    const armBase = orientation + (end < 0 ? Math.PI : 0);
    const bx = end * params.barLength * Math.cos(orientation);
    const by = end * params.barLength * Math.sin(orientation);
    const theta =
      armBase + params.armTwist * (t - params.barLength) + gauss(rng) * ((1 - t) * 0.45 + 0.08);
    const r = t - params.barLength;
    return clampDisc(bx + r * Math.cos(theta), by + r * Math.sin(theta));
  }

  if (type === 'elliptical' || type === 'lenticular') {
    const r = Math.pow(rng(), type === 'elliptical' ? 1.6 : 1.0);
    const a = rng() * Math.PI * 2;
    const px = r * Math.cos(a);
    const py = r * Math.sin(a);
    // Squash the minor axis in the galaxy frame.
    const fx = px * Math.cos(-orientation) - py * Math.sin(-orientation);
    const fy = (px * Math.sin(-orientation) + py * Math.cos(-orientation)) * params.ellipticity;
    return clampDisc(
      fx * Math.cos(orientation) - fy * Math.sin(orientation),
      fx * Math.sin(orientation) + fy * Math.cos(orientation),
    );
  }

  if (type === 'irregular') {
    const cl = params.clumps[Math.floor(rng() * params.clumps.length)];
    return clampDisc(cl.cx + gauss(rng) * cl.spread, cl.cy + gauss(rng) * cl.spread);
  }

  // ring
  if (rng() < 0.12) {
    const br = Math.abs(gauss(rng)) * 0.1;
    const ba = rng() * Math.PI * 2;
    return clampDisc(br * Math.cos(ba), br * Math.sin(ba));
  }
  const a = rng() * Math.PI * 2;
  const rr = params.ringRadius + gauss(rng) * 0.08;
  return clampDisc(rr * Math.cos(a), rr * Math.sin(a));
}

function clamp01(v) {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

// Minimum radius a regular system may sit from the galaxy centre (keeps systems
// off the core; the single core node owns the centre). Scales with the bulge.
function coreKeepout(type, params) {
  const cr = params.coreRadius || 0;
  if (type === 'elliptical') return 0.14;
  if (type === 'ring') return Math.max(0.16, params.ringRadius - 0.18);
  return Math.max(0.13, cr * 1.6);
}

// Place a node that (a) sits on actual galaxy structure (density above a
// threshold — never in empty inter-arm/off-sprite space) and (b) is outside the
// core keep-out. Rejection-samples placeNode (which follows arms/clumps nicely);
// if those attempts can't clear the structure threshold (placeNode geometry can
// diverge from the density field for some bar/twist combos), falls back to a
// density-driven disc sample so the node is guaranteed on-structure.
function placeNodeOnStructure(type, params, orientation, rng) {
  const gShape = { type, params, orientation };
  const keepout = coreKeepout(type, params);
  const thresh = type === 'irregular' || type === 'ring' ? 0.16 : 0.12;
  let best = null;
  let bestD = -1;
  for (let attempt = 0; attempt < 20; attempt++) {
    const [x, y] = placeNode(type, params, orientation, rng);
    const r = Math.hypot(x, y);
    if (r < keepout) continue;
    const d = galaxyDensity(x, y, gShape);
    if (d > bestD) {
      bestD = d;
      best = [x, y];
    }
    if (d >= thresh) return [x, y];
  }
  // Fallback: sample the disc directly and keep the densest on-structure point.
  // Guarantees the node lands on real galaxy material regardless of placeNode
  // geometry quirks (e.g. barred arm parameterization vs the density field).
  for (let attempt = 0; attempt < 40; attempt++) {
    const rad = keepout + rng() * (1 - keepout);
    const ang = rng() * Math.PI * 2;
    const x = rad * Math.cos(ang);
    const y = rad * Math.sin(ang);
    const d = galaxyDensity(x, y, gShape);
    if (d > bestD) {
      bestD = d;
      best = [x, y];
    }
    if (d >= thresh) return clampDisc(x, y);
  }
  return best ? clampDisc(best[0], best[1]) : [keepout + 0.05, 0];
}

/**
 * The galaxy type a seed yields, without generating its nodes. Matches
 * generateGalaxy(seed).type exactly (same first rng draw). Cheap enough
 * to label every universe node with its galaxy's morphology.
 * @param {number} seed
 * @returns {string}
 */
export function galaxyTypeOf(seed) {
  return pickType(makeRng(seed >>> 0));
}

// Shared prefix: type, orientation, params, black-hole - identical rng
// order for both the full and lite generators (so a lite sprite matches
// the real galaxy exactly).
function galaxyShape(galaxySeed, forceType) {
  const seed = galaxySeed >>> 0;
  const rng = makeRng(seed);
  let type = pickType(rng);
  if (forceType && GALAXY_TYPES.includes(forceType)) type = forceType;
  const orientation = rng() * Math.PI * 2;
  const params = buildParams(type, rng);
  const hasBlackHole = type === 'irregular' ? rng() < 0.5 : true;
  return { seed, rng, type, orientation, params, hasBlackHole };
}

/**
 * Galaxy WITHOUT its system nodes (params/type/orientation/black-hole
 * only). For drawing a galaxy as a small sprite, where the navigable
 * nodes are never shown - skips generating hundreds of nodes per sprite.
 * Identical type/params/orientation to generateGalaxy for the same seed.
 * @param {number} galaxySeed
 * @param {string|null} forceType
 * @returns {object}
 */
export function generateGalaxyLite(galaxySeed, forceType = null) {
  const { seed, type, orientation, params, hasBlackHole } = galaxyShape(galaxySeed, forceType);
  return {
    seed,
    name: `PCG-${seed.toString(36).toUpperCase()}`,
    type,
    orientation,
    hasBlackHole,
    params,
  };
}

/**
 * Generate a deterministic galaxy from a seed.
 * @param {number} galaxySeed
 * @param {string|null} forceType  optional: override the rolled type (tuning)
 * @returns {{
 *   seed: number, name: string, type: string, orientation: number,
 *   hasBlackHole: boolean, params: object, nodeCount: number,
 *   nodes: Array<{ x: number, y: number, systemSeed: number, starClass: string, mag: number }>
 * }}
 */
export function generateGalaxy(galaxySeed, forceType = null) {
  const { seed, rng, type, orientation, params, hasBlackHole } = galaxyShape(galaxySeed, forceType);
  const nodeCount = baseCount(type, rng);

  const nodes = [];

  // Galactic-core system: a single node at the centre (a real, selectable system —
  // NOT the black-hole sprite). Tagged core:true so the map can mark it.
  const coreSeed = childSeed(seed, 0xc04e);
  nodes.push({
    x: 0,
    y: 0,
    systemSeed: coreSeed,
    starClass: pickStarClass(makeRng(coreSeed)),
    mag: 1,
    core: true,
  });

  for (let i = 0; i < nodeCount; i++) {
    const [x, y] = placeNodeOnStructure(type, params, orientation, rng);
    const systemSeed = childSeed(seed, i + 1);
    const starClass = pickStarClass(makeRng(systemSeed));
    const r = Math.hypot(x, y);
    const mag = clamp01(1 - r * 0.55 + (rng() - 0.5) * 0.3);
    nodes.push({ x, y, systemSeed, starClass, mag });
  }

  return {
    seed,
    name: `PCG-${seed.toString(36).toUpperCase()}`,
    type,
    orientation,
    hasBlackHole,
    params,
    nodeCount: nodes.length,
    nodes,
  };
}
