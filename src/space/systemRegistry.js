// ─────────────────────────────────────────────────────────────
// SystemRegistry
//
// Resolves a seed to a generated system. Scenes receive a seed via
// transition data and resolve it here; generation is memoized so the
// same seed returns the same object instance within a session (and
// the same VALUE across sessions, since generation is deterministic).
//
// This is the seam for a multi-system galaxy later: a galaxy map
// hands out seeds, the registry turns them into systems on demand.
//
// Adapted from project-starfire data/SystemRegistry.js, which looked
// up hand-authored systems by string id. Pace generates by seed.
// ─────────────────────────────────────────────────────────────

import { generateSystem } from './systemGenerator.js';

const _cache = new Map();

// Default starting system. 77777 was Starfire's authored Trihorn
// seed - kept as a nod, though the system it generates here differs.
const DEFAULT_SEED = 77777;

/**
 * Get the system for a seed, generating + caching on first request.
 * @param {number} seed
 * @returns {object} system definition
 */
export function getSystem(seed) {
  const key = seed >>> 0;
  let sys = _cache.get(key);
  if (!sys) {
    sys = generateSystem(key);
    _cache.set(key, sys);
  }
  return sys;
}

/** Default seed for a new game. @returns {number} */
export function getDefaultSeed() {
  return DEFAULT_SEED;
}

/** Drop cached systems (e.g. on new game / load). */
export function clearSystemCache() {
  _cache.clear();
}
