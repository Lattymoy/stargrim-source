// Item catalog conformance harness. Run: node test-harness/tests/inventory-items.test.mjs
import { ITEMS, getItem, allItems, itemsByKind, ammoForWeapon } from '../../src/inventory/items.js';
import { createGrid, place, maxStack } from '../../src/inventory/grid.js';

let pass = 0;
let fail = 0;
function ok(name, fn) {
  let r = false;
  try {
    r = fn();
  } catch (e) {
    r = false;
    if (process.env.VERBOSE) console.error(name, e);
  }
  if (r) pass++;
  else {
    fail++;
    console.log('FAIL:', name);
  }
}

const KINDS = [
  'weapon',
  'melee',
  'suit',
  'backpack',
  'ammo',
  'consumable',
  'material',
  'warpcore',
  'glint',
];
const isPosInt = (n) => Number.isInteger(n) && n > 0;
const isNum = (n) => typeof n === 'number' && Number.isFinite(n);
const isStr = (s) => typeof s === 'string' && s.length > 0;
const items = allItems();

// ── universal block: every item, every kind ──
ok('catalog is non-empty', () => items.length >= 10);

ok('map key matches each template id', () => Object.entries(ITEMS).every(([k, v]) => k === v.id));

ok('ids are unique', () => new Set(items.map((i) => i.id)).size === items.length);

ok('every item has the universal block with valid types', () =>
  items.every(
    (i) =>
      isStr(i.id) &&
      isStr(i.name) &&
      KINDS.includes(i.kind) &&
      isPosInt(i.w) &&
      isPosInt(i.h) &&
      isPosInt(i.stack) &&
      isNum(i.value) &&
      i.value >= 0,
  ),
);

ok('templates are frozen (immutable catalog)', () => items.every((i) => Object.isFrozen(i)));

// ── per-kind required fields ──
ok('weapons carry damage/fireRate/range/magSize/ammoType/slotClass', () =>
  itemsByKind('weapon').every(
    (w) =>
      isNum(w.damage) &&
      w.damage > 0 &&
      isNum(w.fireRate) &&
      w.fireRate > 0 &&
      isNum(w.range) &&
      w.range > 0 &&
      isPosInt(w.magSize) &&
      isStr(w.ammoType) &&
      w.slotClass === 'firearm',
  ),
);

ok('melee carry damage/swingSpeed/range', () =>
  itemsByKind('melee').every(
    (m) =>
      isNum(m.damage) &&
      m.damage > 0 &&
      isNum(m.swingSpeed) &&
      m.swingSpeed > 0 &&
      isNum(m.range) &&
      m.range > 0,
  ),
);

ok('suits carry envRating/defense/gridW/gridH', () =>
  itemsByKind('suit').every(
    (s) =>
      isNum(s.envRating) &&
      isNum(s.defense) &&
      s.defense >= 0 &&
      isPosInt(s.gridW) &&
      isPosInt(s.gridH),
  ),
);

ok('backpacks carry gridW/gridH', () =>
  itemsByKind('backpack').every((b) => isPosInt(b.gridW) && isPosInt(b.gridH)),
);

ok('ammo carries ammoType and is stackable', () =>
  itemsByKind('ammo').every((a) => isStr(a.ammoType) && a.stack > 1),
);

ok('consumables carry an effect', () => itemsByKind('consumable').every((c) => isStr(c.effect)));

ok('materials carry only the universal block (no kind-specific fields)', () => {
  const extra = [
    'damage',
    'fireRate',
    'range',
    'magSize',
    'ammoType',
    'slotClass',
    'swingSpeed',
    'envRating',
    'defense',
    'gridW',
    'gridH',
    'effect',
  ];
  return itemsByKind('material').every((m) => extra.every((k) => !(k in m)));
});

ok('warp cores carry only the universal block (no kind-specific fields)', () => {
  const extra = [
    'damage',
    'fireRate',
    'range',
    'magSize',
    'ammoType',
    'slotClass',
    'swingSpeed',
    'envRating',
    'defense',
    'gridW',
    'gridH',
    'effect',
  ];
  return itemsByKind('warpcore').every((m) => extra.every((k) => !(k in m)));
});

ok('glint carries only the universal block (no kind-specific fields)', () => {
  const extra = [
    'damage',
    'fireRate',
    'range',
    'magSize',
    'ammoType',
    'slotClass',
    'swingSpeed',
    'envRating',
    'defense',
    'gridW',
    'gridH',
    'effect',
  ];
  return itemsByKind('glint').every((m) => extra.every((k) => !(k in m)));
});

// ── cross-references ──
ok('every weapon ammoType is served by at least one ammo item', () =>
  itemsByKind('weapon').every((w) => ammoForWeapon(w.id).length >= 1),
);

ok('ammoForWeapon resolves the right ammo and is empty for melee', () => {
  const rifleAmmo = ammoForWeapon('rifle');
  const macheteAmmo = ammoForWeapon('machete');
  return (
    rifleAmmo.includes('ammo_heavy') &&
    !rifleAmmo.includes('ammo_light') &&
    macheteAmmo.length === 0
  );
});

// ── lookups ──
ok(
  'getItem returns the template or undefined',
  () => getItem('rifle')?.id === 'rifle' && getItem('nope') === undefined,
);

ok('itemsByKind partitions the catalog exactly', () => {
  const total = KINDS.reduce((n, k) => n + itemsByKind(k).length, 0);
  return total === items.length;
});

// ── combat parity (catalog mirrors live combat numbers) ──
ok('rifle/machete match combat-prototype stats', () => {
  const r = getItem('rifle');
  const m = getItem('machete');
  return (
    r.damage === 8 &&
    r.fireRate === 6.0 &&
    r.magSize === 30 &&
    r.range === 200 &&
    m.damage === 26 &&
    m.swingSpeed === 2.2 &&
    m.range === 34
  );
});

// ── integration with the grid core ──
ok('every template places into a grid sized to its footprint', () =>
  items.every((it) => {
    const g = createGrid(Math.max(12, it.w), Math.max(12, it.h));
    return place(g, it, 0, 0, 0, maxStack(it)) !== null;
  }),
);

ok('a full-stack ammo placement round-trips its count', () => {
  const ammo = getItem('ammo_light');
  const g = createGrid(4, 4);
  const pl = place(g, ammo, 0, 0, 0, maxStack(ammo));
  return pl.count === ammo.stack && pl.item.id === 'ammo_light';
});

ok('the rucksack advertises the prototype carry grid (10x8)', () => {
  const ruck = getItem('rucksack');
  return ruck.gridW === 10 && ruck.gridH === 8;
});

console.log(`inventory-items: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
