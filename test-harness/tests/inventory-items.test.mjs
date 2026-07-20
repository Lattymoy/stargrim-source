// Item catalog conformance harness. Run: node test-harness/tests/inventory-items.test.mjs
import { ITEMS, getItem, allItems, itemsByKind } from '../../src/inventory/items.js';
// allOf is .every() that cannot pass on an empty list. Stubbing itemsByKind to return
// [] used to leave this file at 17 passed / 1 failed: five assertions below were
// checking nothing and reporting green.
import { createGameState } from '../../src/game/gameState.js';
import { createGrid, place, maxStack } from '../../src/inventory/grid.js';
import { allOf } from '../lib/harness.mjs';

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

const KINDS = ['weapon', 'consumable', 'material', 'warpcore', 'glint'];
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

// ── the retired pre-pivot schema stays gone ──
// Bible 03-Systems/Inventory.md: the morph-combat pivot retired the Primary/Sidearm
// firearm schema — "no ammo kind and no magazine economy", `melee` folds into `weapon`,
// `suit`/`backpack` retired (Survivability is a Starfarer stat; carry is morph Storage).
// The catalog cleanup landed 2026-07-19. This is the guard against it creeping back.
const RETIRED_KINDS = ['melee', 'ammo', 'suit', 'backpack'];
const RETIRED_FIELDS = [
  'fireRate',
  'magSize',
  'ammoType',
  'slotClass',
  'swingSpeed',
  'envRating',
  'defense',
  'gridW',
  'gridH',
];

ok('no item carries a retired kind', () => RETIRED_KINDS.every((k) => itemsByKind(k).length === 0));

ok('no item carries a retired pre-pivot field', () =>
  items.every((i) => RETIRED_FIELDS.every((f) => i[f] === undefined)),
);

// ── per-kind required fields ──
// As-built: a weapon carries damage + range. The weapons are the greatsword + heavy bolt
// the cargo panel swaps; melee is a weapon *type* now, not a kind.
ok('weapons carry damage/range', () =>
  allOf(
    itemsByKind('weapon'),
    (w) => isNum(w.damage) && w.damage > 0 && isNum(w.range) && w.range > 0,
  ),
);

ok('consumables carry an effect', () => allOf(itemsByKind('consumable'), (c) => isStr(c.effect)));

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
  return allOf(itemsByKind('material'), (m) => extra.every((k) => !(k in m)));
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
  return allOf(itemsByKind('warpcore'), (m) => extra.every((k) => !(k in m)));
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
  return allOf(itemsByKind('glint'), (m) => extra.every((k) => !(k in m)));
});

// ── cross-references ──
// The retired "every weapon ammoType is served by an ammo item" check is gone with the
// ammo economy (bible: "No ammo"). The live invariant is loadout integrity: the starting
// cargo and the default equipped weapon must resolve in the catalog, and the equipped id
// must be a `kind: 'weapon'` item, since cargoPanelController gates the equip tap on that
// kind and surfaceScene seeds combat from `ship.weapon` on landing.
ok('the starting loadout and default equip resolve as live catalog items', () => {
  const start = createGameState(1).ship;
  const cargoOk = start.cargo.every((e) => {
    const it = getItem(e.id);
    return !!it && Number.isInteger(e.qty) && e.qty > 0;
  });
  const equipped = getItem(start.weapon);
  return (
    cargoOk &&
    !!equipped &&
    equipped.kind === 'weapon' &&
    start.cargo.some((e) => e.id === start.weapon)
  );
});

// ── lookups ──
ok(
  'getItem returns the template or undefined',
  () => getItem('greatsword')?.id === 'greatsword' && getItem('nope') === undefined,
);

ok('itemsByKind partitions the catalog exactly', () => {
  const total = KINDS.reduce((n, k) => n + itemsByKind(k).length, 0);
  return total === items.length;
});

// ── combat parity (catalog mirrors live combat numbers) ──
ok('the live weapons match their combat stats', () => {
  const g = getItem('greatsword');
  const h = getItem('heavybolt');
  return g.damage === 32 && g.range === 36 && h.damage === 26 && h.range === 95;
});

// ── integration with the grid core ──
ok('every template places into a grid sized to its footprint', () =>
  items.every((it) => {
    const g = createGrid(Math.max(12, it.w), Math.max(12, it.h));
    return place(g, it, 0, 0, 0, maxStack(it)) !== null;
  }),
);

ok('a full-stack placement round-trips its count', () => {
  // glint is the deep-stacking item now that the ammo kind is retired.
  const glint = getItem('glint');
  const g = createGrid(4, 4);
  const pl = place(g, glint, 0, 0, 0, maxStack(glint));
  return pl.count === glint.stack && pl.item.id === 'glint';
});

console.log(`inventory-items: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
