// ── THE SAVE LAYER (Persistence Arc S1, Mac 2026-07-23) ─────────────────────────────────
// Before this, NOTHING survived a page refresh: not the roster, not the modules, not
// discovery -- only graphics settings persisted. Every session-scoped compromise in the
// morph-swap arc (forfeited hulls vanishing, claimed flags resetting) traced here.
//
// The game tree is pure JSON by construction -- probed, not assumed: no functions, Sets,
// Maps or typed arrays anywhere in createGameState's output, ~2KB fresh, ~3.7KB per rolled
// spec in the roster. So the format IS the tree, wrapped in a version envelope.
//
// RESTORE FORWARD-FILLS: the saved tree is deep-merged OVER a fresh createGameState built
// from the saved rootSeed, saved values winning, arrays replacing wholesale. A field added
// to the game after a save was written therefore restores to its fresh default instead of
// undefined -- old saves keep working across development without a migration per field.
// A version MISMATCH refuses loudly (returns null) rather than guessing: the envelope
// version only moves when the merge rule itself can no longer bridge the shapes.
import { createGameState } from './gameState.js';
import { gameClock } from '../space/gameClock.js';
import { sanitizeStarfarer } from '../starfarer/generator.js';
import { hydrateSpecGrade } from '../morph/morphgen.js';
import { hydrateModuleGrades, hydrateUnlocks, syncPlacedGrades } from '../vessel/moduleEffects.js';

export const SAVE_VERSION = 1;
export const SAVE_KEY = 'stargrim-save-v1';

/** saved wins; objects merge deep; arrays and scalars replace. */
function merge(base, saved) {
  if (Array.isArray(saved) || typeof saved !== 'object' || saved === null) return saved;
  if (typeof base !== 'object' || base === null || Array.isArray(base)) base = {};
  const out = { ...base };
  for (const k of Object.keys(saved)) out[k] = merge(base[k], saved[k]);
  return out;
}

export function serializeGame(game) {
  return JSON.stringify({ v: SAVE_VERSION, at: Date.now(), game });
}

/** @returns {object|null} a full game tree, or null for anything unusable */
export function restoreGame(json) {
  let env;
  try {
    env = JSON.parse(json);
  } catch {
    return null; // corrupt text is not a save
  }
  if (!env || env.v !== SAVE_VERSION) return null; // wrong era: refuse loudly, never guess
  const g = env.game;
  if (!g || typeof g.rootSeed !== 'number' || !g.morphs || !Array.isArray(g.morphs.slots))
    return null; // the spine of the tree must be present to call it a game
  const out = merge(createGameState(g.rootSeed >>> 0), g);
  // ── GRADE HYDRATION (Grade Arc S2, 2026-07-24) ── a save from before the
  // Grade System gains its grade fields HERE, the one load seam every path
  // crosses. Both hydrations are deterministic from the record's own seed, so
  // an old save comes up exactly as a fresh roll of the same seeds would --
  // no version bump, the merge rule still bridges the shapes.
  if (out.crew && Array.isArray(out.crew.starfarers))
    out.crew.starfarers.forEach(sanitizeStarfarer);
  if (out.morphs && Array.isArray(out.morphs.slots))
    out.morphs.slots.forEach((sp) => sp && hydrateSpecGrade(sp));
  if (out.ship) {
    hydrateModuleGrades(out.ship.modules); // placed modules gain the E floor (S5)
    out.ship.unlocks = hydrateUnlocks(out.ship.unlocks, out.ship.modules);
    // ...then the ledger stamps them back, so a save can never load a module
    // wearing a different grade than the run owns.
    syncPlacedGrades(out.ship.unlocks, out.ship.modules);
  }
  // The station BOOKS carry starfarer records too (the S8 pool freeze + the
  // dismissed `left`): they ride the same shape hydration as the crew, or a
  // shape change would rot every remembered recruit while the roster healed.
  if (out.stations) {
    for (const k of Object.keys(out.stations)) {
      const b = out.stations[k];
      if (b && Array.isArray(b.pool)) b.pool.forEach(sanitizeStarfarer);
      if (b && Array.isArray(b.left)) b.left.forEach(sanitizeStarfarer);
    }
  }
  return out;
}

const storage = () =>
  typeof window !== 'undefined' && window.localStorage ? window.localStorage : null;

export function saveToStorage(game) {
  const st = storage();
  if (!st) return false;
  try {
    // the travel clock is module state, not tree state: snapshot it at the save moment (S2)
    game.clock = gameClock.getElapsed();
    st.setItem(SAVE_KEY, serializeGame(game));
    return true;
  } catch {
    return false; // quota or privacy mode: the run continues unsaved rather than crashing
  }
}

export function loadFromStorage() {
  const st = storage();
  if (!st) return null;
  return restoreGame(st.getItem(SAVE_KEY) || '');
}

export function clearSave() {
  const st = storage();
  if (st) st.removeItem(SAVE_KEY);
}
