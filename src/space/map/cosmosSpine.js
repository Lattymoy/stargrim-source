// ─────────────────────────────────────────────────────────────
// Cosmos spine — the single source of truth for the seed hierarchy
// that every scene (map, flight, ground) derives the cosmos from.
//
// The cosmos is one deterministic tree, derived DOWNWARD from a root:
//
//   universeSeed
//     -> universeChunk(cx,cy)            (universeGen)
//        -> galaxySeed = childSeed(chunkSeed, i+1)   (a universe node)
//           -> generateGalaxy(galaxySeed)            (galaxyGen)
//              -> systemSeed = childSeed(galaxySeed, j+1)  (a galaxy node)
//                 -> generateSystem(systemSeed)            (systemGenerator)
//                    -> bodyId                             (a system body)
//
// The direction is load-bearing: a systemSeed is a CHILD of a galaxySeed,
// which is a CHILD of a chunk of the universe. You can derive downward
// deterministically, but you can NOT invert a child back to its parent.
//
// The old flight prototype faked a galaxy with `childSeed(systemSeed, 0x5a1)`
// — inventing a parent from a child. That galaxy could never be a real
// universe node (wrong direction), which is why the map and flight disagreed
// about the cosmos. The fix is to never re-derive upward: carry the whole
// CosmosLocation { universeSeed, galaxySeed, systemSeed?, bodyId? } together,
// so each scene reads the real parent instead of guessing it.
//
// This module is pure (no DOM, no rendering). It re-exports the seed
// primitives and the generator entry points so a scene pulls its whole
// cosmos contract from one import. See [[Shell Arc]], [[Space Map Arc]].
// ─────────────────────────────────────────────────────────────

import { mixSeed, childSeed } from './cosmosSeeds.js';

/** The canonical default root seed for the cosmos (the universe field seed
 *  the map renders). Kept here so every scene agrees on the same universe. */
export const DEFAULT_UNIVERSE_SEED = 0x5eed;

/** Salt used to derive a galaxy node's systemSeed from its galaxySeed.
 *  Mirrors galaxyGen's per-node derivation (childSeed(galaxySeed, index)).
 *  Index is 1-based; the core node uses index 0's coreSeed in galaxyGen. */
// (galaxyGen owns the exact node→systemSeed derivation; the spine does not
//  duplicate it — it carries the systemSeed a node already exposes.)

/**
 * @typedef {object} CosmosLocation
 * @property {number} universeSeed  the root (which universe)
 * @property {number} [galaxySeed]  a real universe node's galaxy seed
 * @property {number} [systemSeed]  a galaxy node's system seed
 * @property {string} [bodyId]      a system body id (planet/moon/station id)
 * @property {number} [galaxyX]     the galaxy's universe x (cached so a re-entry skips the node search)
 * @property {number} [galaxyY]     the galaxy's universe y
 */

/**
 * Build a location at the universe tier.
 * @param {number} [universeSeed]
 * @returns {CosmosLocation}
 */
export function universeLocation(universeSeed = DEFAULT_UNIVERSE_SEED) {
  return { universeSeed: universeSeed >>> 0 };
}

/**
 * Descend a location to a specific galaxy (a real universe node's seed).
 * @param {CosmosLocation} loc
 * @param {number} galaxySeed  taken from a universe node (node.galaxySeed)
 * @param {number} [galaxyX]   the node's universe x (stashed so a re-entry skips the search)
 * @param {number} [galaxyY]   the node's universe y
 * @returns {CosmosLocation}
 */
export function withGalaxy(loc, galaxySeed, galaxyX, galaxyY) {
  const out = { universeSeed: loc.universeSeed >>> 0, galaxySeed: galaxySeed >>> 0 };
  if (galaxyX != null && galaxyY != null) {
    out.galaxyX = galaxyX;
    out.galaxyY = galaxyY;
  }
  return out;
}

/**
 * Descend a location to a specific system (a galaxy node's seed).
 * Requires a galaxySeed already set — the real parent, never re-derived.
 * @param {CosmosLocation} loc  must carry galaxySeed
 * @param {number} systemSeed   taken from a galaxy node (node.systemSeed)
 * @returns {CosmosLocation}
 */
export function withSystem(loc, systemSeed) {
  if (loc.galaxySeed == null) {
    throw new Error('withSystem: location has no galaxySeed (a system is a child of a galaxy)');
  }
  const out = {
    universeSeed: loc.universeSeed >>> 0,
    galaxySeed: loc.galaxySeed >>> 0,
    systemSeed: systemSeed >>> 0,
  };
  if (loc.galaxyX != null && loc.galaxyY != null) {
    out.galaxyX = loc.galaxyX;
    out.galaxyY = loc.galaxyY;
  }
  return out;
}

/**
 * Descend a location to a specific body within the system.
 * @param {CosmosLocation} loc  must carry systemSeed
 * @param {string} bodyId
 * @returns {CosmosLocation}
 */
export function withBody(loc, bodyId) {
  if (loc.systemSeed == null) {
    throw new Error('withBody: location has no systemSeed (a body is part of a system)');
  }
  const out = {
    universeSeed: loc.universeSeed >>> 0,
    galaxySeed: loc.galaxySeed >>> 0,
    systemSeed: loc.systemSeed >>> 0,
    bodyId,
  };
  if (loc.galaxyX != null && loc.galaxyY != null) {
    out.galaxyX = loc.galaxyX;
    out.galaxyY = loc.galaxyY;
  }
  return out;
}

/**
 * Serialize a location to URL query params (the page-per-scene handoff still
 * uses this until the runtime shell lands; afterwards it's how a deep-link or
 * a save references a place). Only the set tiers are written.
 * @param {CosmosLocation} loc
 * @returns {string} e.g. "u=24301&g=...&s=...&b=planet-2"
 */
export function locationToParams(loc) {
  const parts = [`u=${loc.universeSeed >>> 0}`];
  if (loc.galaxySeed != null) parts.push(`g=${loc.galaxySeed >>> 0}`);
  if (loc.systemSeed != null) parts.push(`s=${loc.systemSeed >>> 0}`);
  if (loc.bodyId != null) parts.push(`b=${encodeURIComponent(loc.bodyId)}`);
  return parts.join('&');
}

/**
 * Parse a location from a URL query string (with or without a leading '?').
 * Missing universe falls back to the default. Numeric tiers are coerced to
 * uint32. Pure string parsing (no URLSearchParams dependency).
 * @param {string} query
 * @returns {CosmosLocation}
 */
export function locationFromParams(query) {
  const q = typeof query === 'string' ? query.replace(/^\?/, '') : '';
  const map = {};
  for (const pair of q.split('&')) {
    if (!pair) continue;
    const eq = pair.indexOf('=');
    if (eq < 0) continue;
    map[pair.slice(0, eq)] = decodeURIComponent(pair.slice(eq + 1));
  }
  const loc = { universeSeed: (map.u != null ? Number(map.u) : DEFAULT_UNIVERSE_SEED) >>> 0 };
  if (map.g != null) loc.galaxySeed = Number(map.g) >>> 0;
  if (map.s != null) loc.systemSeed = Number(map.s) >>> 0;
  if (map.b != null) loc.bodyId = map.b;
  return loc;
}

export { mixSeed, childSeed };
