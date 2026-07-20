// A CAVERN FROM A SEED (Cavern Integration Arc, Phase A).
// The generator moved out of the prototype's editor so the game can build a cavern from a
// mouth's `cavernSeed`. What matters is that it is a pure function of that number.
import { layoutFromSeed, roomPool } from '../../src/dungeon/cavernLayout.js';
import { bakeComposite } from '../../src/dungeon/composite.js';

let pass = 0,
  fail = 0;
function assert(ok, what, got) {
  if (ok) pass++;
  else {
    fail++;
    console.log('  FAIL:', what, got !== undefined ? '-- ' + got : '');
  }
}

const key = (o) => JSON.stringify([o.instances.map((i) => [i.block.name, i.x, i.y, i.hub]), o.connectors]);

// ── a seed is the whole place ──
{
  let same = 0;
  for (let s = 1; s <= 60; s++) if (key(layoutFromSeed(s)) === key(layoutFromSeed(s))) same++;
  assert(same === 60, 'layout: the same seed always builds the same cavern', `${same}/60`);
  let differ = 0;
  for (let s = 1; s <= 60; s++) if (key(layoutFromSeed(s)) !== key(layoutFromSeed(s + 1000))) differ++;
  assert(differ === 60, 'layout: a different seed builds a different cavern', `${differ}/60`);
}

// ── the shape of what it returns ──
{
  let bad = 0,
    rooms = 0;
  for (let s = 1; s <= 60; s++) {
    const o = layoutFromSeed(s);
    rooms += o.instances.length;
    if (o.instances.length < 4) bad++;
    for (const i of o.instances) {
      if (!i.block || !i.block.ports || !Number.isFinite(i.x) || !Number.isFinite(i.y)) bad++;
    }
    for (const c of o.connectors) {
      if (!(c.ai >= 0 && c.ai < o.instances.length)) bad++;
      if (!(c.bi >= 0 && c.bi < o.instances.length)) bad++;
      if (c.ap < 0 || c.bp < 0) bad++; // an unresolved port index is a broken connector
    }
    if (!(o.biomeRoll >= 0 && o.biomeRoll < 1)) bad++;
    if (!(o.variantRoll >= 0 && o.variantRoll < 1)) bad++;
  }
  assert(bad === 0, 'layout: every instance and connector is well formed', String(bad));
  assert(rooms / 60 >= 4, 'layout: caverns are worth walking through', `${(rooms / 60).toFixed(1)} rooms mean`);
}

// ── A HUB SLOT HOLDS A HUB ──
// The original test asked whether a block carried L or R ports, which discriminated while
// only `hub` did -- and stopped meaning anything the day every room opened on all four edges.
// After that it was true of every room: the hub slot placed whichever came first in the pool.
{
  const kinds = {};
  for (let s = 1; s <= 60; s++)
    for (const i of layoutFromSeed(s).instances.filter((x) => x.hub))
      kinds[i.block.name] = (kinds[i.block.name] || 0) + 1;
  const names = Object.keys(kinds);
  assert(names.length > 0, 'layout: some seeds place a hub at all', JSON.stringify(kinds));
  assert(
    names.every((n) => n === 'hub'),
    'layout: a hub slot only ever holds the junction room',
    JSON.stringify(kinds),
  );
}

// ── the library is fixed; the seed varies the arrangement ──
{
  const a = roomPool(),
    b = roomPool();
  assert(
    a.map((r) => r.name).join() === b.map((r) => r.name).join(),
    'layout: the room library is the same six rooms every time',
  );
  assert(
    JSON.stringify(a[0].cells) === JSON.stringify(b[0].cells),
    'layout: and the same room, cell for cell -- a cavern varies its ARRANGEMENT',
  );
}

// ── it bakes: the whole point is that this feeds the assembler ──
{
  let baked = 0;
  for (const s of [1, 2, 3, 42326501]) {
    const o = layoutFromSeed(s);
    const comp = bakeComposite(o.instances, o.connectors, -13, false);
    if (comp.GW > 0 && comp.GH > 0 && comp.cells.length === comp.GW * comp.GH) baked++;
    // and a baked cavern has somewhere to come in
    if (!comp.openings.length) console.log('      (seed ' + s + ' baked with no openings)');
  }
  assert(baked === 4, 'layout: what it returns bakes into a composite', `${baked}/4`);
}

console.log(`\ncavern-layout: ${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
