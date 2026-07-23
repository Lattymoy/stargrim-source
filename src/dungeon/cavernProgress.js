// ── CAVERN PROGRESS ──────────────────────────────────────────────────────────────────────
// Cavern Integration Arc, Phase D. What a cavern leaves behind on `game`, in the shape the
// gates already use: a small state object, stable string keys, and helpers that own the
// key-building so nobody writes one by hand.
//
// WHAT IS DELIBERATELY NOT STORED. Where mouths are, what a cavern's rooms look like, which
// two mouths pair, what biome it wears -- all of it derives from a planet's seed and the
// mouth's own cell, so storing any of it would create a second answer that can disagree with
// the first. The arc has been bitten by exactly that four times (a flinch constant, a room
// size, an entry radius, a hub test). Only what the player DID is written down:
//
//   found    mouths the player has stood at -- a map can draw them, and a mouth you have
//            never seen should not be on it
//   cleared  caverns whose fights are done, so a cleared cavern stays cleared in game state
//   inside   the address of the cavern the player is in, so a future save layer can resume it
//
// This module defines the serialisable slice; it does not itself write browser storage. Until
// the project-wide save layer owns `game`, these values persist for the live runtime session.
// The address is a planet plus a CELL, never a position: a cell is the same fact on every
// device and at every scale, where a position is a float that a later change to placement
// would silently invalidate.

/** @returns {{found: string[], cleared: string[], inside: object|null}} */
export function createCavernState() {
  return {
    found: [], // mouth keys the player has stood at
    cleared: [], // cavern keys whose encounters are all done
    inside: null, // { body, ci, cj, seed } while the player is underground
  };
}

/**
 * A mouth's address: the planet it is on, and the cell it sits in. `body` is whatever the
 * location spine calls the world -- the caller passes it, because this module has no opinion
 * about how a planet is named.
 */
export function mouthKey(body, ci, cj) {
  return `${body}:${ci}:${cj}`;
}

/** A cavern's address: its seed, which the mouth PAIR already decides (Phase C). */
export function cavernKey(body, seed) {
  return `${body}:${seed >>> 0}`;
}

export function markFound(state, body, mouth) {
  const k = mouthKey(body, mouth.ci, mouth.cj);
  if (!state.found.includes(k)) state.found.push(k);
  return k;
}

export function hasFound(state, body, mouth) {
  return state.found.includes(mouthKey(body, mouth.ci, mouth.cj));
}

export function markCleared(state, body, seed) {
  const k = cavernKey(body, seed);
  if (!state.cleared.includes(k)) state.cleared.push(k);
  return k;
}

export function isCleared(state, body, seed) {
  return state.cleared.includes(cavernKey(body, seed));
}

/**
 * Going under. Records the deterministic resume address. A project-wide save layer can
 * serialise this slice later; during the current runtime it is the authoritative in-memory
 * location.
 */
export function enterCavern(state, body, mouth, seed) {
  state.inside = { body, ci: mouth.ci, cj: mouth.cj, seed: seed >>> 0 };
  markFound(state, body, mouth);
  return state.inside;
}

/** Coming up. */
export function leaveCavern(state) {
  state.inside = null;
}

/**
 * Fold a loaded or in-memory state into a fresh shape, so an older state without this slice
 * still boots and a newer one keeps what it had.
 */
export function sanitizeCavernState(raw) {
  const s = createCavernState();
  if (!raw || typeof raw !== 'object') return s;
  if (Array.isArray(raw.found)) s.found = raw.found.filter((k) => typeof k === 'string');
  if (Array.isArray(raw.cleared)) s.cleared = raw.cleared.filter((k) => typeof k === 'string');
  const i = raw.inside;
  if (i && typeof i === 'object' && Number.isFinite(i.ci) && Number.isFinite(i.cj)) {
    s.inside = { body: String(i.body ?? ''), ci: i.ci | 0, cj: i.cj | 0, seed: i.seed >>> 0 };
  }
  return s;
}
