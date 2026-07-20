// The cavern FIELD: a baked composite plus the four questions the renderer asks of it.
// Extracted from the walk view in the Cavern Integration Arc, Phase 0 slice 4 -- the frame
// oracle proves the pixels did not move, and this proves the contract holds on its own.
import { bakeComposite, CELL, ROCK } from '../../src/dungeon/composite.js';
import { WALK_T } from '../../src/dungeon/dungeonNav.js';
import { createCavernField } from '../../src/dungeon/cavernField.js';
import { genModuleRoom, FLOOR } from '../../prototypes/dungeonModules.js';

let pass = 0,
  fail = 0;
function assert(ok, what, got) {
  if (ok) pass++;
  else {
    fail++;
    console.log('  FAIL:', what, got !== undefined ? '-- ' + got : '');
  }
}

const a = genModuleRoom('cave', 40, 0.4, undefined, 11);
const b = genModuleRoom('hall', 40, 0.4, undefined, 12);
const instances = [
  { x: 0, y: 0, block: a },
  { x: 0, y: 420, block: b },
];
const comp = bakeComposite(instances, [{ ai: 0, ap: 1, bi: 1, bp: 0 }], FLOOR, false);

const F = createCavernField();
assert(F.hfAt(0, 0) === ROCK, 'field: an unbaked field answers ROCK everywhere');
F.setComposite(comp);

// the bounds come across whole
assert(
  F.WXMIN === comp.WXMIN && F.WYMAX === comp.WYMAX && F.GW === comp.GW && F.GH === comp.GH,
  'field: setComposite takes the bake wholesale',
);

// off the grid is ROCK -- this is what closes the view beyond the play space
assert(F.hfAt(comp.WXMIN - 500, 0) === ROCK, 'field: off the grid answers ROCK (west)');
assert(F.hfAt(0, comp.WYMAX + 500) === ROCK, 'field: off the grid answers ROCK (south)');

// hfAt is bilinear over the grid: sampling between two cells lands between their values
{
  const gx = (F.GW >> 1) | 0,
    gy = (F.GH >> 1) | 0;
  const wx = F.WXMIN + gx * CELL,
    wy = F.WYMIN + gy * CELL;
  const h0 = F.hfAt(wx, wy),
    h1 = F.hfAt(wx + CELL, wy);
  const mid = F.hfAt(wx + CELL / 2, wy);
  assert(
    mid >= Math.min(h0, h1) - 1e-9 && mid <= Math.max(h0, h1) + 1e-9,
    'field: hfAt interpolates between its cells',
    `${h0} .. ${mid} .. ${h1}`,
  );
}

// elev is hfAt plus a bounded, WORLD-ANCHORED jitter: same point, same answer, always
{
  let maxDev = 0;
  for (let i = 0; i < 400; i++) {
    const wx = F.WXMIN + ((i * 37) % (F.GW * CELL)),
      wy = F.WYMIN + ((i * 53) % (F.GH * CELL));
    const dev = Math.abs(F.elev(wx, wy) - F.hfAt(wx, wy));
    if (dev > maxDev) maxDev = dev;
    assert(F.elev(wx, wy) === F.elev(wx, wy), 'field: elev is stable for a world point');
  }
  assert(maxDev <= 0.45 + 1e-9, 'field: the elev jitter stays inside its half-amplitude', maxDev);
}

// walkable is hfAt < WALK_T, inside an inset border
{
  let floorFound = false;
  for (let gy = 2; gy < F.GH - 2 && !floorFound; gy++)
    for (let gx = 2; gx < F.GW - 2 && !floorFound; gx++) {
      const wx = F.WXMIN + gx * CELL,
        wy = F.WYMIN + gy * CELL;
      if (F.hfAt(wx, wy) < WALK_T) {
        floorFound = true;
        assert(F.walkable(wx, wy), 'field: floor under WALK_T is walkable');
      }
    }
  assert(floorFound, 'field: the fixture has floor at all');
  assert(!F.walkable(F.WXMIN + 1, 0), 'field: the border inset is not walkable');
  assert(!F.walkable(F.WXMIN - 900, 0), 'field: outside the grid is not walkable');
}

// combatAt reads the mask, and answers 0 off the grid
assert(F.combatAt(F.WXMIN - 900, 0) === 0, 'field: combatAt is 0 off the grid');
{
  let seen = 0;
  for (let i = 0; i < comp.combat.length; i++) if (comp.combat[i]) seen++;
  const gx = 0,
    gy = 0;
  assert(
    F.combatAt(F.WXMIN + gx * CELL, F.WYMIN + gy * CELL) === comp.combat[gy * F.GW + gx],
    'field: combatAt returns the mask cell under the point',
  );
  assert(seen > 0, 'field: the fixture has a combat mask to read');
}

console.log(`\ncavern-field: ${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
