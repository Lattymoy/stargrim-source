// ─────────────────────────────────────────────────────────────
// MATERIALS — the depth ratchet.
//
// Every body holds a FINITE deposit of one material, fixed by its type and
// quantified from its seed. Finite is the whole design: you cannot farm one
// planet to cap a weapon, so how far you can UPGRADE is a function of how far
// you can TRAVEL. That makes "how deep can you get" the actual progression
// curve rather than flavour on top of one.
//
// Seeded, not stored. The deposit is derived from `bodyRenderSeed` -- the same
// seed the body's own appearance comes from -- so a planet holds the same amount
// every visit for free, with no save state. What IS stored is only what you have
// already taken, which is a small number per body rather than a world.
//
// THE LADDER. One material per landable body type, richest to thinnest:
// moon, barren, scorched, ice, temperate. gas_giant is excluded on purpose -- it
// has no surface, so it cannot be mined the way the others are.
//
// A NOTE ON THE ORIGINAL RATIONALE, corrected 2026-07-19. The first version of
// this file said barren was "the generator's default type ... so it is the
// commonest body by a wide margin". That does not hold: `let type = 'barren'` is
// only the INITIALISER before a weighted roll that reassigns it in every orbital
// band. Measured across 400 systems, barren runs 0.78 bodies per system against
// ice 0.82 and moons 2.15. Being the initialiser says nothing about frequency.
// ─────────────────────────────────────────────────────────────
import { bodyRenderSeed } from '../space/biomePalettes.js';

/**
 * Body type -> the material it holds. One per landable type; gas_giant is absent
 * on purpose (no surface to mine).
 *
 * `gas_giant` is excluded on purpose -- it has no surface (it is an atmosphere
 * dive), so it cannot be mined the way the others are and needs its own
 * extraction before it can carry a material.
 */
export const MATERIAL_BY_TYPE = {
  moon: 'mat2',
  barren: 'iso14',
  scorched: 'fo26',
  ice: 'dex38',
  temperate: 'mint50',
};

/** Deposit size band per material: [min, max] units on a body that has it. */
export const DEPOSIT_BAND = {
  mat2: [6, 18],
  iso14: [5, 14],
  fo26: [4, 12],
  dex38: [3, 10],
  mint50: [2, 7],
};

/**
 * What this body holds, and how much, before anything has been taken.
 * @returns {null | { id: string, total: number }}
 */
export function depositFor(systemSeed, bodyId, bodyType) {
  const mat = MATERIAL_BY_TYPE[bodyType];
  if (!mat) return null;
  const band = DEPOSIT_BAND[mat];
  if (!band) return null;
  // a second hash pass off the render seed, so deposit size does not correlate
  // with the body's colour variant (which reads the same seed directly)
  let h = bodyRenderSeed(systemSeed, bodyId) >>> 0;
  h ^= h >>> 13;
  h = Math.imul(h, 0x5bd1e995) >>> 0;
  const span = band[1] - band[0] + 1;
  return { id: mat, total: band[0] + (h % span) };
}

/** The per-body extraction ledger, on the game state. */
function ledger(game) {
  if (!game.mined) game.mined = {};
  return game.mined;
}

const key = (systemSeed, bodyId) => `${systemSeed >>> 0}|${bodyId}`;

/** How much of this body's deposit is still in the ground. */
export function remaining(game, systemSeed, bodyId, bodyType) {
  const dep = depositFor(systemSeed, bodyId, bodyType);
  if (!dep) return 0;
  const taken = (game && game.mined && game.mined[key(systemSeed, bodyId)]) || 0;
  return Math.max(0, dep.total - taken);
}

/**
 * Take up to `want` units. Returns what was actually extracted, which is capped
 * by what is left -- a worked-out body yields nothing and stays worked out,
 * because that is what forces you outward.
 *
 * @returns {{ id: string, got: number } | null}
 */
export function extract(game, systemSeed, bodyId, bodyType, want = 1) {
  const dep = depositFor(systemSeed, bodyId, bodyType);
  if (!dep || !(want > 0)) return null;
  const left = remaining(game, systemSeed, bodyId, bodyType);
  const got = Math.min(left, Math.floor(want));
  if (got <= 0) return { id: dep.id, got: 0 };
  const L = ledger(game);
  const k = key(systemSeed, bodyId);
  L[k] = (L[k] || 0) + got;
  return { id: dep.id, got };
}
