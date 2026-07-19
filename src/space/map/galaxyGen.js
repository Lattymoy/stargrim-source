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

// Salt for the galactic-core system seed (the centre node). Shared so the core
// node here and the in-system / schematic core detection all agree on one value.
export const CORE_SALT = 0xc04e;
import { starClassFor } from '../systemGenerator.js';
import { buildLinkGraph } from './linkGraph.js';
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

// Place a system so it is organized within the design: it must sit on real galaxy
// structure (high density) AND outside the core keep-out. The galaxy DENSITY FIELD
// is the source of truth for "where the galaxy is", so we sample it directly with
// density-weighted, AREA-UNIFORM rejection (r = sqrt(u) so the disc isn't over-
// sampled near the centre — avoids a pile-up ring at the keep-out). This makes
// nodes trace exactly what is drawn, for every morphology (placeNode's per-type
// arm parameterisation diverged from the field for barred, scattering systems
// off the arms — this removes that whole class of bug).
function placeNodeOnStructure(type, params, orientation, rng) {
  const gShape = { type, params, orientation };
  const keepout = coreKeepout(type, params);
  // peak density (roughly) per morphology, to normalise the acceptance probability
  const peak = type === 'ring' ? 1.0 : type === 'irregular' ? 1.2 : 1.0;
  let best = null;
  let bestD = -1;
  for (let attempt = 0; attempt < 30; attempt++) {
    // area-uniform point in the annulus [keepout, ~1.0]
    const u = rng();
    const rad = Math.sqrt(keepout * keepout + u * (1 - keepout * keepout));
    const ang = rng() * Math.PI * 2;
    const x = rad * Math.cos(ang);
    const y = rad * Math.sin(ang);
    const d = galaxyDensity(x, y, gShape);
    if (d > bestD) {
      bestD = d;
      best = [x, y];
    }
    // density-weighted acceptance with a gentler (sqrt) curve so moderate-density
    // structure is accepted readily — keeps systems concentrated on bright
    // structure while keeping attempt counts (and generation time) low. The 0.06
    // floor matches the on-structure definition; re-check on the CLAMPED coords
    // (clampDisc compresses the outer band, which can drop density) so the stored
    // node is never left in near-empty space.
    if (d > 0.06 && rng() < Math.sqrt(d / peak)) {
      const [cxp, cyp] = clampDisc(x, y);
      if (galaxyDensity(cxp, cyp, gShape) >= 0.06) return [cxp, cyp];
    }
  }
  // Fallback (no attempt cleared the floor — rare, sparse outer disc): pull inward
  // along the best angle to denser structure so the node is guaranteed on-structure
  // and never left in near-empty space or in the clampDisc compression band.
  const ang = best ? Math.atan2(best[1], best[0]) : rng() * Math.PI * 2;
  for (let r = keepout + 0.05; r <= 0.7; r += 0.06) {
    const x = r * Math.cos(ang);
    const y = r * Math.sin(ang);
    if (galaxyDensity(x, y, gShape) >= 0.06) return clampDisc(x, y);
  }
  // last resort: the densest point on a coarse ring inside the disc
  let fx = keepout + 0.1;
  let fy = 0;
  let fd = -1;
  for (let k = 0; k < 16; k++) {
    const a = (k / 16) * Math.PI * 2;
    const x = 0.45 * Math.cos(a);
    const y = 0.45 * Math.sin(a);
    const d = galaxyDensity(x, y, gShape);
    if (d > fd) {
      fd = d;
      fx = x;
      fy = y;
    }
  }
  return clampDisc(fx, fy);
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
  // Every galaxy carries a central black hole (the core is the galaxy-exit gate
  // you descend through, so it should always be the dramatic one). The irregular
  // roll is still DRAWN (not removed) so the downstream rng sequence — node
  // count, placement, classes, links — stays byte-identical for irregular
  // galaxies; only the black-hole presence is forced on.
  if (type === 'irregular') rng();
  const hasBlackHole = true;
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
 * Is this system the galaxy's core black hole? True only when the system seed
 * matches the core node's deterministic seed (childSeed(galaxySeed, CORE_SALT))
 * AND the galaxy actually carries a black hole. Single source of truth for core
 * detection: the in-system render, the schematic static, and the map all call this.
 * @param {number} galaxySeed
 * @param {number} systemSeed
 * @returns {boolean}
 */
export function isCoreSystem(galaxySeed, systemSeed) {
  if (galaxySeed == null || systemSeed == null) return false;
  if (childSeed(galaxySeed >>> 0, CORE_SALT) >>> 0 !== systemSeed >>> 0) return false;
  return !!generateGalaxyLite(galaxySeed >>> 0).hasBlackHole;
}

/**
 * Generate a deterministic galaxy from a seed.
 * @param {number} galaxySeed
 * @param {string|null} forceType  optional: override the rolled type (tuning)
 * @returns {{
 *   seed: number, name: string, type: string, orientation: number,
 *   hasBlackHole: boolean, params: object, nodeCount: number,
 *   nodes: Array<{ x: number, y: number, systemSeed: number, starClass: string, mag: number }>,
 *   edges: Array<[number, number]>, adj: number[][]
 * }}
 */
export function generateGalaxy(galaxySeed, forceType = null) {
  const { seed, rng, type, orientation, params, hasBlackHole } = galaxyShape(galaxySeed, forceType);
  const nodeCount = baseCount(type, rng);

  const nodes = [];

  // Galactic-core system: a single node at the centre (a real, selectable system —
  // NOT the black-hole sprite). Tagged core:true so the map can mark it.
  const coreSeed = childSeed(seed, CORE_SALT);
  nodes.push({
    x: 0,
    y: 0,
    systemSeed: coreSeed,
    starClass: starClassFor(coreSeed), // NEUTRON GATES: the shared derivation -- neutron is never generated terrain
    mag: 1,
    core: true,
  });

  for (let i = 0; i < nodeCount; i++) {
    const [x, y] = placeNodeOnStructure(type, params, orientation, rng);
    const systemSeed = childSeed(seed, i + 1);
    const starClass = starClassFor(systemSeed); // NEUTRON GATES: same derivation the system itself uses
    const r = Math.hypot(x, y);
    const mag = clamp01(1 - r * 0.55 + (rng() - 0.5) * 0.3);
    nodes.push({ x, y, systemSeed, starClass, mag });
  }

  // The warp route network over the systems: an MST backbone (every system
  // reachable) + a few loops, and a few spokes into the core. See linkGraph.js.
  const graph = buildLinkGraph(nodes, { coreSpokes: 4 });

  return {
    seed,
    name: `PCG-${seed.toString(36).toUpperCase()}`,
    type,
    orientation,
    hasBlackHole,
    params,
    nodeCount: nodes.length,
    nodes,
    edges: graph.edges,
    adj: graph.adj,
  };
}
