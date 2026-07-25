// ─────────────────────────────────────────────────────────────
// CODEX ENTRIES — what the player is told about a thing (Codex Arc S1).
//
// Every fact here is DERIVED from the tables the simulation actually runs on:
// where a material is found comes from MATERIAL_BY_TYPE, how much a deposit
// holds from DEPOSIT_BAND, what refining costs from the ladder's REFINE_RATIO
// and REFINE_TOP_TIER. Nothing is retyped, so the codex cannot drift into
// telling the player something the game does not do -- the failure mode of
// every hand-written lore table.
// ─────────────────────────────────────────────────────────────

import { MATERIAL_BY_TYPE, DEPOSIT_BAND } from './materials.js';
import { REFINED_ID, RAW_IDS } from './refining.js';
import { MATERIAL_TIER, REFINE_TOP_TIER, REFINE_RATIO, LADDER } from '../grade/ladder.js';
import { getItem } from './items.js';

/** Body types are keys; the codex wants them readable. */
const BODY_LABEL = Object.freeze({
  moon: 'moons',
  barren: 'barren worlds',
  scorched: 'scorched worlds',
  ice: 'ice worlds',
  temperate: 'temperate worlds',
});

/** The currency and the cores sit alongside the materials in this tab. */
export const CODEX_CURRENCY_IDS = Object.freeze(['glint', 'warpcore']);

/** Every id the MATERIALS tab lists, in the order it lists them. */
export function codexMaterialIds() {
  const refined = RAW_IDS.map((id) => REFINED_ID[id]);
  return [...CODEX_CURRENCY_IDS, ...RAW_IDS, ...refined];
}

/** Which body types yield this raw material, as readable labels. */
export function foundOn(rawId) {
  return Object.entries(MATERIAL_BY_TYPE)
    .filter(([, mat]) => mat === rawId)
    .map(([body]) => BODY_LABEL[body] || body);
}

/** The lowest WORKSHOP grade that can refine this tier, or null if none can. */
export function refinableFrom(rawId) {
  const tier = MATERIAL_TIER[rawId] || 0;
  if (!tier) return null;
  for (const g of LADDER) {
    if ((REFINE_TOP_TIER[g] || 0) >= tier) return g;
  }
  return null;
}

/**
 * The full codex entry for an id: what it is, where it comes from, and what
 * can be done with it. Returns null for an id the codex does not cover.
 * @returns {{id, name, kind, tier, lines: string[]}|null}
 */
export function codexEntry(id) {
  const item = getItem(id);
  if (!item) return null;
  const lines = [];
  const tier = MATERIAL_TIER[id] || 0;

  if (id === 'glint') {
    lines.push('THE CURRENCY. Crew wages and hire fees.');
    lines.push('FOUND: salvage, and sold cargo.');
    lines.push('A GALLEY discounts every glint cost it touches.');
  } else if (id === 'warpcore') {
    lines.push('Spent to cross between systems: one core per jump.');
    lines.push('FOUND: salvage and wreck holds.');
    lines.push('A REACTOR can make a jump cost nothing at all.');
  } else if (RAW_IDS.includes(id)) {
    const where = foundOn(id);
    const band = DEPOSIT_BAND[id];
    lines.push('RAW MATERIAL, TIER ' + tier + '.');
    lines.push('FOUND ON: ' + (where.length ? where.join(', ') : 'nowhere yet'));
    if (band) lines.push('A DEPOSIT HOLDS ' + band[0] + '-' + band[1] + ' UNITS.');
    const need = refinableFrom(id);
    lines.push(
      need
        ? 'REFINES AT A ' + need + '-GRADE WORKSHOP OR BETTER.'
        : 'NO WORKSHOP CAN REFINE THIS YET.',
    );
    lines.push('SHIP UPGRADES ARE PAID IN RAW MATERIAL.');
  } else {
    const raw = RAW_IDS.find((r) => REFINED_ID[r] === id);
    if (raw) {
      const ratios = LADDER.filter((g) => (REFINE_TOP_TIER[g] || 0) >= (MATERIAL_TIER[raw] || 99))
        .map((g) => g + ' ' + REFINE_RATIO[g] + ':1')
        .join('   ');
      lines.push('REFINED MATERIAL, TIER ' + (MATERIAL_TIER[raw] || '?') + '.');
      lines.push('MADE AT THE WORKSHOP FROM ' + (getItem(raw) || { name: raw }).name + '.');
      if (ratios) lines.push('RATIO BY WORKSHOP GRADE: ' + ratios);
      lines.push('THE FORGE SPENDS THIS TO RAISE A WEAPON.');
    } else {
      lines.push(String(item.kind || 'item').toUpperCase() + '.');
    }
  }

  return { id, name: item.name, kind: item.kind, tier, lines };
}
