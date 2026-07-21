// ── WHAT A WRECK YIELDS ──────────────────────────────────────────────────────
//
// [[Morph Design]] Q6 splits a site three ways, and the split is the point: the state you
// read on approach is a promise about what walking over there is worth.
//
//   FUNCTIONAL   you take the MACHINE. Nothing to loot -- the prize is the morph, and
//                claiming it goes through the roster, not through this.
//   CRITICAL     "not device-extractable, the chassis is gone" -- so you recover what it
//                was CARRYING. This is where stats.storage stops being a number on a
//                sheet and becomes the size of a pile on the ground.
//   HUSK         picked over and long dead. Salvage only, and the least of it.
//
// Pure and deterministic in the site seed, like everything else about a site: nothing is
// stored, and the same wreck offers the same pile every time until it is taken.
//
// The COMPOSITION carries the story rather than just the quantity. A husk gives scrap --
// the stuff nobody bothered to strip. A critical wreck gives what a working machine had
// aboard, which is better and includes what it had mined.
import { DEPOSIT_BAND, MATERIAL_BY_TYPE } from '../inventory/materials.js';

// A CRITICAL wreck spills what its hold was carrying. stats.storage runs 0..1, so this
// is the unit ceiling a full Magnum hold represents. Sized against DEPOSIT_BAND (a body
// yields 2-18 per extraction) so a good wreck is worth roughly a seam, not a shipment:
// finding one should feel like a windfall, not like skipping the loop that earns it.
export const SPILL_MAX = 14;

// Salvage by state. A husk has been stripped; a critical wreck is fresher and still
// carries its working parts.
const SALVAGE = {
  HUSK: [
    ['scrap', 2, 6],
    ['alloy', 0, 2],
  ],
  CRITICAL: [
    ['scrap', 3, 8],
    ['alloy', 1, 4],
    ['power_cell', 0, 2],
  ],
  FUNCTIONAL: [],
};

// A data chip is the rare one: intact records off a machine that still had power.
const CHIP_CHANCE = { HUSK: 0.04, CRITICAL: 0.12, FUNCTIONAL: 0 };

function rnd(seed, k) {
  let h = Math.imul((seed ^ (k * 0x9e3779b1)) >>> 0, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

/**
 * What looting this site gives. Deterministic in (site, spec).
 *
 * `spec` is the morph the wreck was, so a CRITICAL spill scales with the machine's own
 * Storage -- a downed Magnum is worth crossing the map for and a downed Bantam is not.
 * That is the whole reason the stat exists on a wreck rather than only on the player.
 *
 * Returns { stacks: [{id, qty}], spill, materialId } -- `spill` is broken out so the
 * caller can say what it was, since "you recovered its cargo" reads differently from
 * "you found some scrap".
 */
export function wreckYield(site, spec, bodyType) {
  const state = site.state;
  const seed = site.wreckSeed >>> 0;
  const stacks = [];

  for (const [id, lo, hi] of SALVAGE[state] || []) {
    const n = lo + Math.floor(rnd(seed, id.length * 31 + 7) * (hi - lo + 1));
    if (n > 0) stacks.push({ id, qty: n });
  }
  if (rnd(seed, 101) < (CHIP_CHANCE[state] || 0)) stacks.push({ id: 'data_chip', qty: 1 });

  // THE SPILL. Only a CRITICAL wreck has a hold worth opening: a husk's was emptied long
  // ago, and a functional one leaves with you.
  let spill = 0;
  let materialId = null;
  if (state === 'CRITICAL' && spec && spec.stats) {
    materialId = MATERIAL_BY_TYPE[bodyType] || null;
    if (materialId) {
      const band = DEPOSIT_BAND[materialId];
      // storage decides the SIZE of the hold; the body decides what was in it. A rich
      // world's wreck carries more of a richer material, which keeps the ladder's
      // meaning intact instead of making wrecks a way around it.
      const ceiling = Math.min(SPILL_MAX, band ? band[1] : SPILL_MAX);
      spill = Math.round(spec.stats.storage * ceiling * (0.55 + 0.45 * rnd(seed, 202)));
    }
  }

  return { stacks, spill, materialId };
}

/** Nothing to take: a functional find is claimed, not looted. */
export function isLootable(site) {
  return site.state !== 'FUNCTIONAL';
}
