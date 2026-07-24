// ─────────────────────────────────────────────────────────────
// Item catalog (Stargrim) — the registry of item templates
//
// Every concrete item the game can spawn, conforming to the LOCKED schema in
// docs/bible/03-Systems/Inventory.md. The grid core (src/inventory/grid.js) is
// schema-agnostic and reads only id/w/h/stack off these; combat + economy read
// the per-kind fields. This module is the single source of truth for item data.
//
// Templates are FROZEN — consumers hold references (the grid stores the template
// on each placement) and must never mutate the catalog. Spawn an instance by
// reading fields off the template, not by editing it.
//
// SCHEMA NOTE: weapon + melee carry a `range` field (world px) NOT in the
// original locked list. It is real combat data the prototype already uses
// (combat-prototype.html WEAPONS) — leaving it off would orphan it. Weapon
// damage / fireRate / magSize / range MIRROR the live combat values so the
// catalog can later drive that weapon directly. All other numbers (envRating,
// defense, values, grid sizes) are PROPOSED placeholders — tune freely.
//
// Kinds: weapon | consumable | material | warpcore | glint.
// ─────────────────────────────────────────────────────────────

/**
 * @typedef {'weapon'|'consumable'|'material'|'warpcore'|'glint'} Kind
 */

// Authoring list. Built into the keyed + frozen ITEMS map below.
const LIST = [
  // ── current combat weapons (the greatsword + heavy bolt the cargo panel swaps) ──
  {
    id: 'greatsword',
    name: 'Greatsword',
    kind: 'weapon',
    w: 1,
    h: 1,
    stack: 1,
    value: 30,
    damage: 32,
    range: 36,
  },
  {
    id: 'heavybolt',
    name: 'Heavy Bolt',
    kind: 'weapon',
    w: 1,
    h: 1,
    stack: 1,
    value: 40,
    damage: 26,
    range: 95,
  },

  // ── resources ──
  {
    id: 'warpcore',
    name: 'Warp Core',
    kind: 'warpcore',
    w: 1,
    h: 1,
    stack: 9999,
    value: 0,
  },
  {
    id: 'glint',
    name: 'Glint',
    kind: 'glint',
    w: 1,
    h: 1,
    stack: 9999,
    value: 1,
  },
  // MATERIAL. Mined from barren worlds in finite quantity (see
  // src/inventory/materials.js) -- the first of the per-system upgrade materials.
  {
    id: 'mat2',
    name: 'Mat-2',
    kind: 'material',
    w: 1,
    h: 1,
    stack: 9999,
    value: 0,
  },
  {
    id: 'iso14',
    name: 'Iso-14',
    kind: 'material',
    w: 1,
    h: 1,
    stack: 9999,
    value: 0,
  },
  {
    id: 'fo26',
    name: 'Fo-26',
    kind: 'material',
    w: 1,
    h: 1,
    stack: 9999,
    value: 0,
  },
  {
    id: 'dex38',
    name: 'Dex-38',
    kind: 'material',
    w: 1,
    h: 1,
    stack: 9999,
    value: 0,
  },
  {
    id: 'mint50',
    name: 'Mint-50',
    kind: 'material',
    w: 1,
    h: 1,
    stack: 9999,
    value: 0,
  },
  // Refined Mat-2 (Grade Arc S6): the WORKSHOP's output -- what the forge
  // spends. Raw:refined ratio rides the workshop's grade.
  {
    id: 'mat2r',
    name: 'Refined Mat-2',
    kind: 'material',
    w: 1,
    h: 1,
    stack: 9999,
    value: 0,
  },
  // Refined Iso-14 (Grade Arc S6): the WORKSHOP's output -- what the forge
  // spends. Raw:refined ratio rides the workshop's grade.
  {
    id: 'iso14r',
    name: 'Refined Iso-14',
    kind: 'material',
    w: 1,
    h: 1,
    stack: 9999,
    value: 0,
  },
  // Refined Fo-26 (Grade Arc S6): the WORKSHOP's output -- what the forge
  // spends. Raw:refined ratio rides the workshop's grade.
  {
    id: 'fo26r',
    name: 'Refined Fo-26',
    kind: 'material',
    w: 1,
    h: 1,
    stack: 9999,
    value: 0,
  },
  // Refined Dex-38 (Grade Arc S6): the WORKSHOP's output -- what the forge
  // spends. Raw:refined ratio rides the workshop's grade.
  {
    id: 'dex38r',
    name: 'Refined Dex-38',
    kind: 'material',
    w: 1,
    h: 1,
    stack: 9999,
    value: 0,
  },
  // Refined Mint-50 (Grade Arc S6): the WORKSHOP's output -- what the forge
  // spends. Raw:refined ratio rides the workshop's grade.
  {
    id: 'mint50r',
    name: 'Refined Mint-50',
    kind: 'material',
    w: 1,
    h: 1,
    stack: 9999,
    value: 0,
  },

  // ── consumables ──
  {
    id: 'medkit',
    name: 'Medkit',
    kind: 'consumable',
    w: 2,
    h: 2,
    stack: 1,
    value: 15,
    effect: 'heal',
  },
  {
    id: 'bandage',
    name: 'Bandage',
    kind: 'consumable',
    w: 1,
    h: 1,
    stack: 5,
    value: 4,
    effect: 'patch',
  },
  { id: 'stim', name: 'Stim', kind: 'consumable', w: 1, h: 1, stack: 5, value: 8, effect: 'boost' },

  // ── materials / loot (universal fields only — pure haul) ──
  { id: 'scrap', name: 'Scrap', kind: 'material', w: 1, h: 1, stack: 20, value: 1 },
  { id: 'alloy', name: 'Alloy', kind: 'material', w: 1, h: 2, stack: 10, value: 5 },
  { id: 'power_cell', name: 'Power Cell', kind: 'material', w: 1, h: 2, stack: 5, value: 9 },
  { id: 'data_chip', name: 'Data Chip', kind: 'material', w: 1, h: 1, stack: 1, value: 25 },
];

/** All item templates, keyed by id and frozen. @type {Readonly<Record<string, Readonly<object>>>} */
export const ITEMS = Object.freeze(
  Object.fromEntries(LIST.map((it) => [it.id, Object.freeze(it)])),
);

/** Look up a template by id. @returns {Readonly<object>|undefined} */
export function getItem(id) {
  return ITEMS[id];
}

/** All templates as an array. */
export function allItems() {
  return Object.values(ITEMS);
}

/** Templates of one kind. */
export function itemsByKind(kind) {
  return allItems().filter((it) => it.kind === kind);
}
