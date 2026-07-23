// ── CAVERN PROGRESS ──────────────────────────────────────────────────────────────────────
// The serialisable cavern slice. Geometry, pairing and biome still derive from seeds; only
// player-discovered and player-completed facts are stored. The project-wide save layer owns
// whether this object survives a browser restart -- this module owns only its stable shape.

/** @returns {{found: string[], cleared: string[], inside: object|null}} */
export function createCavernState() {
  return {
    found: [],
    cleared: [],
    inside: null,
  };
}

export function mouthKey(body, ci, cj) {
  return `${body}:${ci}:${cj}`;
}

export function cavernKey(body, seed) {
  return `${body}:${seed >>> 0}`;
}

export function markFound(state, body, mouth) {
  const key = mouthKey(body, mouth.ci, mouth.cj);
  if (!state.found.includes(key)) state.found.push(key);
  return key;
}

export function hasFound(state, body, mouth) {
  return state.found.includes(mouthKey(body, mouth.ci, mouth.cj));
}

export function markCleared(state, body, seed) {
  const key = cavernKey(body, seed);
  if (!state.cleared.includes(key)) state.cleared.push(key);
  return key;
}

export function isCleared(state, body, seed) {
  return state.cleared.includes(cavernKey(body, seed));
}

/** Enter with the canonical cavern seed. Route metadata is bound immediately after resolution. */
export function enterCavern(state, body, mouth, seed) {
  state.inside = { body, ci: mouth.ci, cj: mouth.cj, seed: seed >>> 0 };
  markFound(state, body, mouth);
  return state.inside;
}

/**
 * Bind the canonical endpoint contract to the active cavern address. This is still derived
 * data, but retaining it while inside makes an in-memory runtime restart resume through the
 * same end and preserves the correct surface destinations without re-querying the surface.
 */
export function bindCavernRoute(state, entryKind, ends) {
  if (!state || !state.inside || !ends) return null;
  const kind = entryKind === 'exit' ? 'exit' : 'entrance';
  const copy = (mouth) =>
    mouth
      ? {
          ci: Number.isFinite(mouth.ci) ? mouth.ci | 0 : null,
          cj: Number.isFinite(mouth.cj) ? mouth.cj | 0 : null,
          x: Number(mouth.x) || 0,
          y: Number(mouth.y) || 0,
          w: Number(mouth.w) || 100,
        }
      : null;
  state.inside.entryKind = kind;
  state.inside.ends = {
    entrance: copy(ends.entrance),
    exit: copy(ends.exit),
  };
  return state.inside;
}

export function leaveCavern(state) {
  state.inside = null;
}

export function sanitizeCavernState(raw) {
  const state = createCavernState();
  if (!raw || typeof raw !== 'object') return state;
  if (Array.isArray(raw.found)) state.found = raw.found.filter((key) => typeof key === 'string');
  if (Array.isArray(raw.cleared))
    state.cleared = raw.cleared.filter((key) => typeof key === 'string');
  const inside = raw.inside;
  if (
    inside &&
    typeof inside === 'object' &&
    Number.isFinite(inside.ci) &&
    Number.isFinite(inside.cj)
  ) {
    state.inside = {
      body: String(inside.body ?? ''),
      ci: inside.ci | 0,
      cj: inside.cj | 0,
      seed: inside.seed >>> 0,
    };
    if (inside.ends && typeof inside.ends === 'object')
      bindCavernRoute(state, inside.entryKind, inside.ends);
  }
  return state;
}
