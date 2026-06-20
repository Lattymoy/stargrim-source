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
// Kinds: weapon | melee | suit | backpack | ammo | consumable | material.
// ─────────────────────────────────────────────────────────────

/**
 * @typedef {'weapon'|'melee'|'suit'|'backpack'|'ammo'|'consumable'|'material'} Kind
 */

// Authoring list. Built into the keyed + frozen ITEMS map below.
const LIST = [
  // ── ranged weapons (mirror combat-prototype WEAPONS) ──
  {
    id: 'rifle',
    name: 'Rifle',
    kind: 'weapon',
    w: 5,
    h: 2,
    stack: 1,
    value: 40,
    damage: 8,
    fireRate: 6.0,
    range: 200,
    magSize: 30,
    ammoType: 'heavy',
    slotClass: 'firearm',
  },

  // ── melee ──
  {
    id: 'machete',
    name: 'Machete',
    kind: 'melee',
    w: 1,
    h: 3,
    stack: 1,
    value: 14,
    damage: 26,
    swingSpeed: 2.2,
    range: 34,
  },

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

  // ── ammo (itemized, stacks high; ammoType links to a weapon) ──
  {
    id: 'ammo_light',
    name: 'Light Rounds',
    kind: 'ammo',
    w: 1,
    h: 1,
    stack: 60,
    value: 1,
    ammoType: 'light',
  },
  {
    id: 'ammo_heavy',
    name: 'Heavy Rounds',
    kind: 'ammo',
    w: 1,
    h: 1,
    stack: 60,
    value: 2,
    ammoType: 'heavy',
  },

  // ── suit (environmental + on-foot defense + small built-in grid) ──
  {
    id: 'scout_suit',
    name: 'Scout Suit',
    kind: 'suit',
    w: 3,
    h: 3,
    stack: 1,
    value: 45,
    envRating: 1,
    defense: 5,
    gridW: 2,
    gridH: 2,
  },

  // ── backpacks (provide the carry grid) ──
  {
    id: 'satchel',
    name: 'Satchel',
    kind: 'backpack',
    w: 3,
    h: 3,
    stack: 1,
    value: 14,
    gridW: 6,
    gridH: 5,
  },
  {
    id: 'rucksack',
    name: 'Rucksack',
    kind: 'backpack',
    w: 4,
    h: 4,
    stack: 1,
    value: 32,
    gridW: 10,
    gridH: 8,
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

/**
 * Ammo item ids whose ammoType matches a given weapon's ammoType.
 * @returns {string[]} empty if the weapon is melee / unknown / typeless.
 */
export function ammoForWeapon(weaponId) {
  const w = ITEMS[weaponId];
  if (!w || !w.ammoType) return [];
  return allItems()
    .filter((it) => it.kind === 'ammo' && it.ammoType === w.ammoType)
    .map((it) => it.id);
}
